import { type WorkspaceProject, workspaceRecordLocation } from "../file-system/workspace.ts";
import type { Decision } from "../types/index.ts";
import { decisionIdsEqual } from "../utils/decision-id.ts";
import { generateNextDecisionId } from "../utils/id-generators.ts";
import { Core, RecordRefusedError } from "./backlog.ts";
import { requireWorkspaceProject } from "./workspace.ts";

class WorkspaceRecords extends Core {
	constructor(
		root: string,
		recordsDirectory: string,
		private readonly projects: readonly WorkspaceProject[],
	) {
		super(root, { workspaceRecordsDirectory: recordsDirectory });
	}

	protected override decisionQuestionOrigin(decision: Decision) {
		// Numeric IDs can be released independently after moving a decision out of a project.
		if (!decision.sourceProject || !decision.sourceDecisionId || !decision.promotionId) return null;
		try {
			const member = requireWorkspaceProject(this.projects, decision.sourceProject);
			return { project: new Core(member.path), decisionId: decision.sourceDecisionId };
		} catch {
			// The source can leave the workspace or become ambiguous while the decision remains readable.
			return null;
		}
	}
}

/** A records-only store uses the manifest as its configuration. Opening it does not initialize a project. */
export async function openWorkspaceRecords(workspaceFile: string): Promise<Core> {
	const { root, recordsDirectory, projects } = await workspaceRecordLocation(workspaceFile);
	return new WorkspaceRecords(root, recordsDirectory, projects);
}

/** The project key and the workspace ID namespace are explicit on both sides of this move. */
export async function promoteWorkspaceDecision(
	workspaceFile: string,
	projectId: string,
	decisionId: string,
	expectedProjectPath?: string,
): Promise<Decision> {
	const { root, recordsDirectory, projects } = await workspaceRecordLocation(workspaceFile);
	const entry = requireWorkspaceProject(projects, projectId);
	if (expectedProjectPath !== undefined && expectedProjectPath !== entry.path)
		throw new RecordRefusedError(
			`Project ${projectId} now points to a different checkout. Reopen the workspace before moving its decision.`,
		);
	const project = new Core(entry.path);
	const workspace = new Core(root, { workspaceRecordsDirectory: recordsDirectory });
	return await project.withCreateLock(() =>
		project.filesystem.withContentRecordLock("decision", decisionId, async () => {
			const source = await project.getDecision(decisionId);
			if (source?.archived) throw new RecordRefusedError(`No active decision ${decisionId} in ${projectId}.`);
			if (source?.supersededBy)
				throw new RecordRefusedError(
					`Project decision ${source.id} names ${source.supersededBy} as its replacement. In project ${projectId}, clear its link with backlog decision edit <id> --superseded-by "". If both decisions move to this workspace, link them again using their workspace IDs.`,
				);
			if (source?.sourceQuestion) {
				const { taskId, index } = source.sourceQuestion;
				const task = await project.loadTaskById(taskId, { includeCrossBranch: false });
				const pendingId = task?.questions?.find((question) => question.index === index)?.pendingDecisionId;
				if (pendingId && decisionIdsEqual(pendingId, source.id))
					throw new RecordRefusedError(
						`Finish promoting ${taskId} Q${index} to its project decision before moving ${source.id} to the workspace.`,
					);
			}
			const referring = [
				...(await project.listDecisions()),
				...(await project.filesystem.listArchivedDecisions()),
			].find((decision) => decision.supersededBy && decisionIdsEqual(decision.supersededBy, decisionId));
			if (referring)
				throw new RecordRefusedError(
					`Project decision ${referring.id} names ${decisionId} as its replacement. ${referring.archived ? "Restore the archived decision, then clear or change" : "Clear or change"} its superseded_by before moving ${decisionId}.`,
				);
			const commitRemoval = await project.shouldAutoCommit();
			return await workspace.withCreateLock(async () => {
				// A process can stop after publication, including after the source has been consumed or staged.
				const receipts = (await workspace.listDecisions()).filter(
					(decision) =>
						decision.sourceProject === projectId &&
						decision.pendingPromotion &&
						decisionIdsEqual(decision.sourceDecisionId ?? "", decisionId),
				);
				if (receipts.length > 1)
					throw new RecordRefusedError(
						`Multiple workspace files claim an unfinished promotion of ${projectId}/${decisionId}. Review the files before continuing.`,
					);
				const pending = receipts[0];
				if (!source && !pending) throw new RecordRefusedError(`No active decision ${decisionId} in ${projectId}.`);
				const id = pending?.id ?? (await generateNextDecisionId(workspace));
				return await workspace.filesystem.withContentRecordLock("decision", id, async () => {
					const moved = await project.filesystem.moveDecisionToWorkspace(
						source,
						workspace.filesystem,
						id,
						projectId,
						pending,
					);
					if (commitRemoval && moved.pendingPromotion) {
						const oldPath = project.filesystem.contentRecordFilePath("decision", {
							...moved,
							path: moved.pendingPromotion.sourceFile,
						});
						try {
							if ((await project.gitOps.getIndexEntries(oldPath)).length > 0) await project.gitOps.addFile(oldPath);
							await project.gitOps.commitFiles(`backlog: Move ${decisionId} to workspace as ${moved.id}`, [oldPath]);
						} catch (error) {
							throw new Error(
								`Moved ${decisionId} to workspace ${moved.id}, but its deletion could not be committed in ${projectId}. Retry the promotion to finish.`,
								{ cause: error },
							);
						}
					}
					return await workspace.filesystem.finishDecisionPromotion(moved);
				});
			});
		}),
	);
}
