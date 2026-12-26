import { readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { resolveSuperprojectRoot, type WorkspaceProject, workspaceRecordLocation } from "../file-system/workspace.ts";
import { type Decision, EntityType, type ManagedDocument } from "../types/index.ts";
import { decisionIdsEqual } from "../utils/decision-id.ts";
import { documentIdsEqual } from "../utils/document-id.ts";
import { findProjectByLinkName } from "../utils/record-reference.ts";
import { extractReferencedAssetFilenames, rewriteAssetFilenameReferences, writeAssetToDirectory } from "./assets.ts";
import { Core, RecordRefusedError } from "./backlog.ts";
import { requireWorkspaceProject } from "./workspace.ts";
import { prepareRecordMove } from "./workspace-links.ts";

/** Open the workspace's own Core for shared documents and decisions. */
export async function openWorkspaceRecords(rootOrConfigPath: string): Promise<Core> {
	const root = resolveSuperprojectRoot(rootOrConfigPath);
	return new Core(root, { workspaceRoot: root });
}

/**
 * The project that a record moves to or from. A move stores the name of the project in the record and in the links to
 * it. So a project is refused while this name belongs to another project, before the move changes anything.
 *
 * `selector` is what the user typed after `--project`. A demote without it uses the `source_project` of the record.
 * The browser sends the ID of an open project instead, and an earlier project that cannot be read can have the same ID.
 * So it also gives `expectedPath`, the folder it has open.
 */
function requireProjectForMove(
	projects: WorkspaceProject[],
	selector: string,
	root: string,
	expectedPath?: string,
): WorkspaceProject {
	const project = expectedPath
		? projects.find((entry) => !entry.error && entry.path === expectedPath)
		: requireWorkspaceProject(projects, selector, root);
	if (!project)
		throw new RecordRefusedError(
			`Project ${selector} now points to a different checkout. Reopen the workspace before moving its records.`,
		);
	const nameOwner = findProjectByLinkName(projects, project.id);
	if (nameOwner && nameOwner !== project)
		throw new RecordRefusedError(
			`Records cannot move to or from ${project.relativePath}. The name "${project.id}" belongs to ${nameOwner.relativePath}, which cannot be read. If ${nameOwner.relativePath} was moved to ${project.relativePath}, take ${nameOwner.relativePath} out of "projects" in the configuration of its workspace. Otherwise rename ${project.relativePath}.`,
		);
	return project;
}

/** Fetch at the destination before taking either lock. Re-read both records
 * under their project locks, in the same order for promotion and demotion. */
async function moveBetweenProjects<T>(
	from: Core,
	to: Core,
	kind: "document" | "decision",
	id: string,
	move: () => Promise<T>,
): Promise<T> {
	await to.prepareAllocation(kind === "document" ? EntityType.Document : EntityType.Decision);
	return from.fs.withProjectMoveLocks(to.fs, () => from.fs.withContentRecordLock(kind, id, move));
}

async function returningId(project: Core, type: EntityType.Document | EntityType.Decision, preferred?: string) {
	if (preferred) {
		const sameId = type === EntityType.Document ? documentIdsEqual : decisionIdsEqual;
		if (!(await project.getOccupiedIds(type)).some((id) => sameId(id, preferred))) return preferred;
	}
	return project.generateNextId(type);
}

/** On a retry the original may already be gone. The destination receipt still identifies its old ID and path. */
function promotionSource<T extends Decision | ManagedDocument>(
	record: T | null,
	pending: T | undefined,
	id: string,
): T {
	if (record) return pending ? { ...record, pendingPromotion: pending.pendingPromotion } : record;
	if (!pending?.pendingPromotion) throw new RecordRefusedError(`No record or pending promotion for ${id}.`);
	return { ...pending, id, path: pending.pendingPromotion.sourceFile };
}

/** Move a decision from a mounted project into the workspace's own decisions store. */
export async function promoteWorkspaceDecision(
	rootOrConfigPath: string,
	projectId: string,
	decisionId: string,
	expectedProjectPath?: string,
): Promise<Decision> {
	const { root, projects } = await workspaceRecordLocation(rootOrConfigPath);
	const entry = requireProjectForMove(projects, projectId, root, expectedProjectPath);
	const project = new Core(entry.path, { workspaceRoot: root });
	const workspace = new Core(root, { workspaceRoot: root });
	return moveBetweenProjects(project, workspace, "decision", decisionId, async () => {
		const source = await project.getDecision(decisionId, "edit");
		if (source?.archived) throw new RecordRefusedError(`No active decision ${decisionId} in ${projectId}.`);
		if (source?.supersededBy)
			throw new RecordRefusedError(
				`Project decision ${source.id} names ${source.supersededBy} as its replacement. In project ${projectId}, clear its link with backlog --project ${projectId} decision edit <id> --superseded-by "".`,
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
			...(await project.fs.listDecisions()),
			...(await project.filesystem.listArchivedDecisions()),
		].find((decision) => decision.supersededBy && decisionIdsEqual(decision.supersededBy, decisionId));
		if (referring)
			throw new RecordRefusedError(
				`Project decision ${referring.id} names ${decisionId} as its replacement. ${referring.archived ? "Restore the archived decision, then clear or change" : "Clear or change"} its superseded_by before moving ${decisionId}.`,
			);
		const commitRemoval = await project.shouldAutoCommit();

		const receipts = (await workspace.fs.listDecisions()).filter(
			(decision) =>
				decision.sourceProject === entry.id &&
				decision.pendingPromotion &&
				decisionIdsEqual(decision.sourceDecisionId ?? "", decisionId),
		);
		if (receipts.length > 1)
			throw new RecordRefusedError(
				`Multiple workspace files claim an unfinished promotion of ${entry.id}/${decisionId}. Review the files before continuing.`,
			);
		const pending = receipts[0];
		if (!source && !pending) throw new RecordRefusedError(`No active decision ${decisionId} in ${projectId}.`);
		const id = pending?.id ?? (await workspace.generateNextId(EntityType.Decision));
		return await workspace.filesystem.withContentRecordLock("decision", id, async () => {
			const move = await prepareRecordMove({
				from: project,
				to: workspace,
				kind: "decision",
				source: promotionSource(source, pending, decisionId),
				newId: id,
			});
			const moved = await project.filesystem.moveDecisionToWorkspace(
				source,
				workspace.filesystem,
				id,
				entry.id,
				move.links,
				pending,
			);
			if (commitRemoval && moved.pendingPromotion) {
				const oldPath = project.filesystem.contentRecordFilePath("decision", {
					...moved,
					path: moved.pendingPromotion.sourceFile,
				});
				try {
					await commitRemovedRecordPaths(
						project,
						[oldPath],
						`backlog: Move ${decisionId} to workspace as ${moved.id}`,
						move.changedPaths(project),
					);
				} catch (error) {
					throw new Error(
						`Moved ${decisionId} to workspace ${moved.id}, but its deletion could not be committed in ${entry.id}. Retry the promotion to finish.`,
						{ cause: error },
					);
				}
			}
			const finished = await workspace.filesystem.finishDecisionPromotion(moved);
			if (await workspace.shouldAutoCommit()) {
				await commitAddedRecordPaths(
					workspace,
					[workspace.fs.contentRecordFilePath("decision", finished), ...move.changedPaths(workspace)],
					`backlog: Promote ${entry.id}/${decisionId} as ${finished.id}`,
				);
			}
			await move.commitOtherProjects();
			return finished;
		});
	});
}

/** Move a decision from the workspace's own decisions store down into a mounted project. */
export async function demoteWorkspaceDecision(
	rootOrConfigPath: string,
	decisionId: string,
	targetProjectId?: string,
	expectedProjectPath?: string,
): Promise<{ decision: Decision; projectId: string }> {
	const { root, projects } = await workspaceRecordLocation(rootOrConfigPath);
	const workspace = new Core(root, { workspaceRoot: root });

	const loadSource = async () => {
		const source = await workspace.getDecision(decisionId, "edit");
		if (!source || source.archived) {
			throw new RecordRefusedError(`No active decision ${decisionId} in this workspace.`);
		}
		return source;
	};
	const current = await loadSource();
	const destination = targetProjectId?.trim() || current.sourceProject;
	if (!destination)
		throw new RecordRefusedError(
			`Workspace decision ${decisionId} has no recorded source project. Pass --project <project> to choose the destination project.`,
		);
	const entry = requireProjectForMove(projects, destination, root, expectedProjectPath);
	const project = new Core(entry.path, { workspaceRoot: root });
	return moveBetweenProjects(workspace, project, "decision", decisionId, async () => {
		const source = await loadSource();
		if (source.supersededBy) {
			throw new RecordRefusedError(
				`Workspace decision ${source.id} names ${source.supersededBy} as its replacement. Clear its link with backlog decision edit ${source.id} --superseded-by "" before demoting.`,
			);
		}
		const referring = [
			...(await workspace.fs.listDecisions()),
			...(await workspace.filesystem.listArchivedDecisions()),
		].find((decision) => decision.supersededBy && decisionIdsEqual(decision.supersededBy, decisionId));
		if (referring) {
			throw new RecordRefusedError(
				`Workspace decision ${referring.id} names ${decisionId} as its replacement. Clear or change its superseded_by before demoting ${decisionId}.`,
			);
		}

		if ((targetProjectId?.trim() || source.sourceProject) !== destination)
			throw new RecordRefusedError("The destination project changed. Review the decision and try again.");
		const commitWorkspaceRemoval = await workspace.shouldAutoCommit();
		const commitProjectAddition = await project.shouldAutoCommit();

		const destId = await returningId(
			project,
			EntityType.Decision,
			source.sourceProject === entry.id ? source.sourceDecisionId : undefined,
		);

		return await project.filesystem.withContentRecordLock("decision", destId, async () => {
			const workspaceOldPath = workspace.filesystem.contentRecordFilePath("decision", source);
			const move = await prepareRecordMove({ from: workspace, to: project, kind: "decision", source, newId: destId });
			const moved = await workspace.filesystem.moveDecisionFromWorkspace(
				source,
				project.filesystem,
				destId,
				move.links,
			);
			if (commitWorkspaceRemoval) {
				await commitRemovedRecordPaths(
					workspace,
					[workspaceOldPath],
					`backlog: Demote ${decisionId} to ${entry.id}/${moved.id}`,
					move.changedPaths(workspace),
				);
			}
			if (commitProjectAddition) {
				const projectNewPath = project.filesystem.contentRecordFilePath("decision", moved);
				await commitAddedRecordPaths(
					project,
					[projectNewPath, ...move.changedPaths(project)],
					`backlog: Receive ${moved.id} from workspace`,
				);
			}
			await move.commitOtherProjects();
			return { decision: moved, projectId: entry.id };
		});
	});
}

interface PreparedAssetTransfer {
	copiedSourceFiles: Map<string, string>;
	destAssetPaths: string[];
	renamedAssets: Map<string, string>;
}

async function copyReferencedAssetsToDestination(
	sourceCore: Core,
	destCore: Core,
	markdown: string,
): Promise<PreparedAssetTransfer> {
	const copiedSourceFiles = new Map<string, string>();
	const destAssetPaths: string[] = [];
	const renamedAssets = new Map<string, string>();
	const filenames = extractReferencedAssetFilenames(markdown);
	if (filenames.length === 0) {
		return { copiedSourceFiles, destAssetPaths, renamedAssets };
	}

	const sourceAssetsDir = join(sourceCore.filesystem.backlogDir, "assets");
	const destAssetsDir = join(destCore.filesystem.backlogDir, "assets");
	for (const filename of filenames) {
		const sourcePath = join(sourceAssetsDir, filename);
		let bytes: Buffer;
		try {
			bytes = await readFile(sourcePath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
			throw error;
		}
		const saved = await writeAssetToDirectory(destAssetsDir, { filename, bytes });
		copiedSourceFiles.set(filename, sourcePath);
		if (!saved.deduplicated) {
			destAssetPaths.push(saved.absolutePath);
		}
		if (saved.filename !== filename) {
			renamedAssets.set(filename, saved.filename);
		}
	}
	return { copiedSourceFiles, destAssetPaths, renamedAssets };
}

async function cleanupExclusivelyMovedAssets(
	sourceCore: Core,
	copiedSourceFiles: ReadonlyMap<string, string>,
): Promise<string[]> {
	if (copiedSourceFiles.size === 0) return [];
	const [tasks, archivedTasks, drafts, docs, decisions, archivedDecisions] = await Promise.all([
		sourceCore.filesystem.listTasks(),
		sourceCore.filesystem.listArchivedTasks(),
		sourceCore.filesystem.listDrafts(),
		sourceCore.filesystem.listStoredDocuments(),
		sourceCore.filesystem.listDecisions(),
		sourceCore.filesystem.listArchivedDecisions(),
	]);

	const stillReferenced = new Set<string>();
	const scanText = (text: string | undefined) => {
		if (!text) return;
		for (const asset of extractReferencedAssetFilenames(text)) {
			stillReferenced.add(asset);
		}
	};

	for (const task of [...tasks, ...archivedTasks, ...drafts]) {
		scanText(task.rawContent);
		scanText(task.description);
		scanText(task.implementationPlan);
		scanText(task.implementationNotes);
		scanText(task.finalSummary);
	}
	for (const doc of docs) {
		scanText(doc.rawContent);
	}
	for (const decision of [...decisions, ...archivedDecisions]) {
		scanText(decision.rawContent);
	}

	const removedPaths: string[] = [];
	for (const [filename, sourcePath] of copiedSourceFiles) {
		if (stillReferenced.has(filename)) continue;
		try {
			await unlink(sourcePath);
			removedPaths.push(sourcePath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		}
	}
	return removedPaths;
}

async function commitRemovedRecordPaths(core: Core, paths: string[], message: string, linked: string[]): Promise<void> {
	for (const path of paths) {
		if ((await core.gitOps.getIndexEntries(path)).length > 0) {
			await core.gitOps.addFile(path);
		}
	}
	if (linked.length) await core.gitOps.addFiles(linked);
	await core.gitOps.commitFiles(message, [...paths, ...linked]);
}

async function commitAddedRecordPaths(core: Core, paths: string[], message: string): Promise<void> {
	await core.gitOps.addFiles(paths);
	await core.gitOps.commitFiles(message, paths);
}

async function executeLockedDocumentPromotion(params: {
	project: Core;
	workspace: Core;
	source: ManagedDocument | null;
	pending: ManagedDocument | undefined;
	id: string;
	projectId: string;
	docId: string;
	commitProjectRemoval: boolean;
	commitWorkspaceAddition: boolean;
}): Promise<ManagedDocument> {
	const { project, workspace, source, pending, id, projectId, docId, commitProjectRemoval, commitWorkspaceAddition } =
		params;
	const assetTransfer = source
		? await copyReferencedAssetsToDestination(project, workspace, source.rawContent)
		: {
				copiedSourceFiles: new Map<string, string>(),
				destAssetPaths: [],
				renamedAssets: new Map<string, string>(),
			};
	const rewriteBody =
		assetTransfer.renamedAssets.size > 0
			? (body: string) => rewriteAssetFilenameReferences(body, assetTransfer.renamedAssets)
			: undefined;

	const move = await prepareRecordMove(
		{
			from: project,
			to: workspace,
			kind: "document",
			source: promotionSource(source, pending, docId),
			newId: id,
		},
		rewriteBody,
	);
	const moved = await project.filesystem.moveDocumentToWorkspace(
		source,
		workspace.filesystem,
		id,
		projectId,
		move.links,
		pending,
	);
	const removedAssets = await cleanupExclusivelyMovedAssets(project, assetTransfer.copiedSourceFiles);

	if (commitProjectRemoval && moved.pendingPromotion) {
		const oldPath = project.filesystem.contentRecordFilePath("document", {
			...moved,
			path: moved.pendingPromotion.sourceFile,
		});
		try {
			await commitRemovedRecordPaths(
				project,
				[oldPath, ...removedAssets],
				`backlog: Move ${docId} to workspace as ${moved.id}`,
				move.changedPaths(project),
			);
		} catch (error) {
			throw new Error(
				`Moved ${docId} to workspace ${moved.id}, but its deletion could not be committed in ${projectId}. Retry the promotion to finish.`,
				{ cause: error },
			);
		}
	}

	const finished = await workspace.filesystem.finishDocumentPromotion(moved);
	if (commitWorkspaceAddition) {
		const workspaceNewPath = workspace.filesystem.contentRecordFilePath("document", finished);
		await commitAddedRecordPaths(
			workspace,
			[workspaceNewPath, ...assetTransfer.destAssetPaths, ...move.changedPaths(workspace)],
			`backlog: Promote ${projectId}/${docId} as ${finished.id}`,
		);
	}
	await move.commitOtherProjects();
	return finished;
}

/** Move a managed document from a mounted project up into the workspace's own docs store. */
export async function promoteWorkspaceDocument(
	rootOrConfigPath: string,
	projectId: string,
	docId: string,
	expectedProjectPath?: string,
): Promise<ManagedDocument> {
	const { root, projects } = await workspaceRecordLocation(rootOrConfigPath);
	const entry = requireProjectForMove(projects, projectId, root, expectedProjectPath);
	const project = new Core(entry.path, { workspaceRoot: root });
	const workspace = new Core(root, { workspaceRoot: root });

	return moveBetweenProjects(project, workspace, "document", docId, async () => {
		const rawSource = await project.getDocument(docId, undefined, "edit");
		if (rawSource?.kind === "file") {
			throw new RecordRefusedError(
				`Ordinary Markdown file ./${rawSource.path} has no managed ID. Run backlog --project ${projectId} doc adopt ./${rawSource.path} before promoting it.`,
			);
		}
		const source = rawSource ?? null;
		if (source?.archived) {
			throw new RecordRefusedError(`No active document ${docId} in ${projectId}.`);
		}
		const commitProjectRemoval = await project.shouldAutoCommit();
		const commitWorkspaceAddition = await workspace.shouldAutoCommit();

		const receipts = (await workspace.fs.listDocuments()).filter(
			(doc): doc is ManagedDocument =>
				doc.kind !== "file" &&
				doc.sourceProject === entry.id &&
				Boolean(doc.pendingPromotion) &&
				documentIdsEqual(doc.sourceDocumentId ?? "", docId),
		);
		if (receipts.length > 1) {
			throw new RecordRefusedError(
				`Multiple workspace files claim an unfinished promotion of ${entry.id}/${docId}. Review the files before continuing.`,
			);
		}
		const pending = receipts[0];
		if (!source && !pending) {
			throw new RecordRefusedError(`No active document ${docId} in ${projectId}.`);
		}
		const id = pending?.id ?? (await workspace.generateNextId(EntityType.Document));
		return await workspace.filesystem.withContentRecordLock("document", id, () =>
			executeLockedDocumentPromotion({
				project,
				workspace,
				source,
				pending,
				id,
				projectId: entry.id,
				docId,
				commitProjectRemoval,
				commitWorkspaceAddition,
			}),
		);
	});
}

/** Move a managed document from the workspace's own docs store down into a mounted project. */
export async function demoteWorkspaceDocument(
	rootOrConfigPath: string,
	docId: string,
	targetProjectId?: string,
	expectedProjectPath?: string,
): Promise<{ document: ManagedDocument; projectId: string }> {
	const { root, projects } = await workspaceRecordLocation(rootOrConfigPath);
	const workspace = new Core(root, { workspaceRoot: root });

	const loadSource = async () => {
		const rawSource = await workspace.getDocument(docId, undefined, "edit");
		if (rawSource?.kind === "file") {
			throw new RecordRefusedError(
				`Ordinary Markdown file ./${rawSource.path} has no managed ID. Run backlog doc adopt ./${rawSource.path} before demoting it.`,
			);
		}
		const source = rawSource ?? null;
		if (!source || source.archived) {
			throw new RecordRefusedError(`No active document ${docId} in this workspace.`);
		}

		return source;
	};
	const current = await loadSource();
	const chosenProject = targetProjectId?.trim() || current.sourceProject;
	if (!chosenProject) {
		throw new RecordRefusedError(
			`Workspace document ${docId} has no recorded source project. Pass --project <project> to choose the destination project.`,
		);
	}
	const entry = requireProjectForMove(projects, chosenProject, root, expectedProjectPath);
	const project = new Core(entry.path, { workspaceRoot: root });
	return moveBetweenProjects(workspace, project, "document", docId, async () => {
		const source = await loadSource();
		if ((targetProjectId?.trim() || source.sourceProject) !== chosenProject)
			throw new RecordRefusedError("The destination project changed. Review the document and try again.");
		const commitWorkspaceRemoval = await workspace.shouldAutoCommit();
		const commitProjectAddition = await project.shouldAutoCommit();

		const destId = await returningId(
			project,
			EntityType.Document,
			source.sourceProject === entry.id ? source.sourceDocumentId : undefined,
		);

		return await project.filesystem.withContentRecordLock("document", destId, async () => {
			const workspaceOldPath = workspace.filesystem.contentRecordFilePath("document", source);
			const assetTransfer = await copyReferencedAssetsToDestination(workspace, project, source.rawContent);
			const rewriteBody =
				assetTransfer.renamedAssets.size > 0
					? (body: string) => rewriteAssetFilenameReferences(body, assetTransfer.renamedAssets)
					: undefined;

			const move = await prepareRecordMove(
				{ from: workspace, to: project, kind: "document", source, newId: destId },
				rewriteBody,
			);
			const moved = await workspace.filesystem.moveDocumentFromWorkspace(
				source,
				project.filesystem,
				destId,
				move.links,
			);
			const removedAssets = await cleanupExclusivelyMovedAssets(workspace, assetTransfer.copiedSourceFiles);

			if (commitWorkspaceRemoval) {
				await commitRemovedRecordPaths(
					workspace,
					[workspaceOldPath, ...removedAssets],
					`backlog: Demote ${docId} to ${entry.id}/${moved.id}`,
					move.changedPaths(workspace),
				);
			}
			if (commitProjectAddition) {
				const projectNewPath = project.filesystem.contentRecordFilePath("document", moved);
				await commitAddedRecordPaths(
					project,
					[projectNewPath, ...assetTransfer.destAssetPaths, ...move.changedPaths(project)],
					`backlog: Receive ${moved.id} from workspace`,
				);
			}
			await move.commitOtherProjects();
			return { document: moved, projectId: entry.id };
		});
	});
}
