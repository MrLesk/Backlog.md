import { rename as moveFile } from "node:fs/promises";
import { resolveSubprojectTree, type WorkspaceProject } from "../file-system/workspace.ts";
import type { Milestone, Task } from "../types/index.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import { findLinkedProject, findTreePathOwner } from "../utils/milestone-projects.ts";
import { formatVacatedIdCleanupMessage, type VacatedIdCleanupReport } from "../utils/task-links.ts";
import { formatUtcDateForDisplay } from "../utils/utc-date-display.ts";
import { Core } from "./backlog.ts";
import {
	buildTaskMatchKeysForMilestone,
	findActiveMilestoneByAlias,
	findMilestoneAliasConflict,
	hasMilestoneTitleAliasCollision,
	milestoneKey,
	normalizeMilestoneName,
} from "./milestone-lifecycle.ts";
import {
	formatMilestoneLink,
	parseMilestoneLink,
	readMilestoneLinks,
	uniqueMilestoneLinks,
} from "./milestone-links.ts";
import { findWorkspaceProject, requireWorkspaceProject } from "./workspace.ts";

export {
	buildMilestoneBuckets,
	buildMilestoneMatchKeys,
	buildMilestoneRecordMatchKeys,
	buildMilestoneSummary,
	buildTaskMatchKeysForMilestone,
	canonicalMilestoneId,
	collectArchivedMilestoneKeys,
	collectMilestoneIds,
	collectMilestoneLookupKeys,
	findActiveMilestoneByAlias,
	findMilestoneAliasConflict,
	findMilestoneByAlias,
	findMilestoneByIdAlias,
	findMilestoneRestoreConflict,
	getMilestoneLabel,
	hasMilestoneTitleAliasCollision,
	listsNoMilestoneBucket,
	type MilestoneCapabilities,
	type MilestoneRef,
	milestoneKey,
	normalizeMilestoneName,
	resolveMilestoneCapabilities,
	resolveMilestoneId,
	resolveMilestoneLabel,
	resolveMilestoneStorageValue,
	summarizeMilestoneTasks,
	validateMilestoneName,
} from "./milestone-lifecycle.ts";

export type MilestoneErrorCode = "VALIDATION_ERROR" | "NOT_FOUND" | "INTERNAL_ERROR";
/** Why the project refuses a change to its own milestone. An error in a linked project has no reason. */
export type MilestoneErrorReason = "alias-conflict" | "active-milestone";

export class MilestoneOperationError extends Error {
	constructor(
		message: string,
		public readonly code: MilestoneErrorCode,
		public readonly reason?: MilestoneErrorReason,
	) {
		super(message);
		this.name = "MilestoneOperationError";
	}
}

export type MilestoneAddArgs = {
	name: string;
	description?: string;
	dueDate?: string;
	/** Projects of this workspace to link, named as `--project` names them. */
	linkProjects?: string[];
};

export type MilestoneLinkArgs = {
	name: string;
	/** Named as `--project` names them. */
	projects: string[];
};

export type MilestoneRenameArgs = {
	from: string;
	to: string;
	updateTasks?: boolean;
	dueDate?: string | null;
};

export type MilestoneEditArgs = MilestoneRenameArgs & {
	/**
	 * Every project the milestone is linked to after the edit, named as `--project` names them. Without this list the
	 * links stay as they are.
	 */
	linkedProjects?: string[];
};

export type MilestoneRemoveArgs = {
	name: string;
	taskHandling?: "clear" | "keep" | "reassign";
	reassignTo?: string;
};

export type MilestoneArchiveArgs = {
	name: string;
};

export type MilestoneRestoreArgs = {
	name: string;
};

export type MilestoneDeleteArgs = {
	name: string;
};

export interface MilestoneAddResult {
	milestone: Milestone;
	message: string;
}

export interface MilestoneRenameResult {
	milestone: Milestone;
	previousTitle: string;
	updatedTaskIds: string[];
	changed: boolean;
	message: string;
}

export type MilestoneEditResult = Pick<MilestoneRenameResult, "milestone" | "updatedTaskIds" | "message">;

export interface MilestoneRemoveResult {
	milestone: Milestone;
	taskHandling: "clear" | "keep" | "reassign";
	reassignedTo?: Milestone;
	updatedTaskIds: string[];
	message: string;
}

export interface MilestoneLifecycleResult {
	milestone: Milestone;
	message: string;
}

/** A rename in one project that passed its checks and can be written. */
interface RenamePlan {
	source: Milestone;
	title: string;
	dueDate?: string;
	titleChanged: boolean;
	dueDateChanged: boolean;
	/** Every way a task can name the milestone. */
	taskKeys: Set<string>;
	updateTasks: boolean;
}

/** What a rename does to one linked milestone. `write` is missing when the linked milestone stays as it is. */
interface LinkedRename {
	treePath: string;
	message: string;
	write?: () => Promise<unknown>;
}

/** A project to link: `linkedId` when the milestone already has a link there, otherwise the milestone found there. */
interface PlannedLink {
	project: WorkspaceProject;
	linkedId?: string;
	existing?: Milestone;
}

/** Runs one step of a change over several projects and adds the project to its error message. */
async function withProjectInError<T>(treePath: string, step: () => Promise<T>, errorHint = ""): Promise<T> {
	try {
		return await step();
	} catch (error) {
		const message = `[${treePath}] ${error instanceof Error ? error.message : String(error)}${errorHint}`;
		throw new MilestoneOperationError(message, errorCodeOf(error));
	}
}

/** For an error while the projects are written. Trying again leaves the finished ones as they are. */
const FINISH_HINT = " Other projects may already be changed. Try again to finish.";

/** Adds the hint to an error that does not have it from {@link withProjectInError}. */
function addFinishHint(error: unknown): MilestoneOperationError {
	const message = error instanceof Error ? error.message : String(error);
	return new MilestoneOperationError(
		message.endsWith(FINISH_HINT) ? message : message + FINISH_HINT,
		errorCodeOf(error),
	);
}

function errorCodeOf(error: unknown): MilestoneErrorCode {
	return error instanceof MilestoneOperationError ? error.code : "INTERNAL_ERROR";
}

/** The project that `selector` names. Refuses one whose tree path belongs to another project. */
function requireProjectToLink(projects: WorkspaceProject[], selector: string, workspaceRoot: string): WorkspaceProject {
	try {
		const project = requireWorkspaceProject(projects, selector, workspaceRoot);
		const owner = findTreePathOwner(projects, project.treePath ?? project.id);
		if (owner && owner !== project) {
			throw new Error(
				`Cannot link ${project.relativePath}: in this workspace, the name "${owner.treePath}" belongs to ${owner.relativePath}, which cannot be read. If ${owner.relativePath} is no longer needed, take it out of "projects" in the workspace configuration.`,
			);
		}
		return project;
	} catch (error) {
		throw new MilestoneOperationError(error instanceof Error ? error.message : String(error), "VALIDATION_ERROR");
	}
}

/**
 * The links to the project that `selector` names. The tree path in a link goes first: it is the only name of a project
 * that left the workspace, and another project can be called the same.
 */
function linksToProject(
	references: string[],
	projects: WorkspaceProject[],
	selector: string,
	workspaceRoot: string,
): string[] {
	const treePathOf = (reference: string) => parseMilestoneLink(reference).treePathInOwner;
	const withThisTreePath = references.filter((reference) => treePathOf(reference) === selector.toLowerCase());
	if (withThisTreePath.length > 0) return withThisTreePath;

	const project = findWorkspaceProject(projects, selector, workspaceRoot);
	if (!project) return [];
	return references.filter((reference) => findLinkedProject(projects, treePathOf(reference)) === project);
}

function formatTaskIdList(taskIds: string[], limit = 20): string {
	if (taskIds.length === 0) return "";
	const shown = taskIds.slice(0, limit);
	const suffix = taskIds.length > limit ? ` (and ${taskIds.length - limit} more)` : "";
	return `${shown.join(", ")}${suffix}`;
}

/** Says what a linked milestone takes over from the rename `plan` and what it keeps. */
function describeLinkedRename(plan: RenamePlan, linkedPlan: RenamePlan): string {
	const { source, titleChanged, dueDateChanged } = linkedPlan;
	const outcomes: string[] = [];
	if (plan.titleChanged) {
		outcomes.push(titleChanged ? `renamed to "${linkedPlan.title}"` : `keeps its title "${source.title}"`);
	}
	if (plan.dueDateChanged) {
		const dueDate = linkedPlan.dueDate ? formatUtcDateForDisplay(linkedPlan.dueDate) : "none";
		outcomes.push(dueDateChanged ? `due date changed to ${dueDate}` : `keeps its due date (${dueDate})`);
	}
	return `${outcomes.join(", ")}.`;
}

function formatRollbackSuffix(details: string[]): string {
	return details.length > 0 ? ` (${details.join("; ")})` : "";
}

function resolveRequestedMilestoneDueDate(
	dueDate: string | null | undefined,
	currentDueDate?: string,
): string | undefined {
	if (dueDate === undefined) return currentDueDate;
	if (dueDate === null) return undefined;
	return normalizeDueDate(dueDate, "Due date");
}

export class MilestoneHandlers {
	constructor(private readonly core: Core) {}

	private async listLocalTasks(): Promise<Task[]> {
		return await this.core.filesystem.listTasks();
	}

	private async listFileMilestones(): Promise<Milestone[]> {
		return await this.core.filesystem.listMilestones();
	}

	private async listArchivedMilestones(): Promise<Milestone[]> {
		return await this.core.filesystem.listArchivedMilestones();
	}

	/**
	 * Write back what the tasks stored before. This replaces the whole task instead of editing it, because an edit
	 * stores milestone IDs only, and an old task can store a title.
	 */
	private async rollbackTaskMilestones(previousMilestones: Map<string, string | undefined>): Promise<string[]> {
		const failedTaskIds: string[] = [];
		for (const [taskId, milestone] of previousMilestones.entries()) {
			try {
				const task = await this.core.filesystem.loadTask(taskId);
				if (!task) throw new Error(`Task not found: ${taskId}`);
				await this.core.updateTask({ ...task, milestone }, false);
			} catch {
				failedTaskIds.push(taskId);
			}
		}
		return failedTaskIds.sort((a, b) => a.localeCompare(b));
	}

	private async updateMatchingTasks(
		matches: Task[],
		nextMilestone: string | null,
	): Promise<{
		updatedTaskIds: string[];
		updatedTaskFilePaths: Set<string>;
		previousMilestones: Map<string, string | undefined>;
	}> {
		const previousMilestones = new Map<string, string | undefined>();
		const updatedTaskFilePaths = new Set<string>();
		const updatedTaskIds: string[] = [];

		for (const task of matches) {
			previousMilestones.set(task.id, task.milestone);
			const updatedTask = await this.core.editTask(task.id, { milestone: nextMilestone }, false);
			const taskFilePath = updatedTask.filePath ?? task.filePath;
			if (taskFilePath) {
				updatedTaskFilePaths.add(taskFilePath);
			}
			updatedTaskIds.push(task.id);
		}

		updatedTaskIds.sort((a, b) => a.localeCompare(b));
		return { updatedTaskIds, updatedTaskFilePaths, previousMilestones };
	}

	private async rollbackRenamedMilestone(
		sourceMilestone: Milestone,
		previousMilestones: Map<string, string | undefined>,
	): Promise<string> {
		const rollbackTaskFailures = await this.rollbackTaskMilestones(previousMilestones);
		const rollbackRenameResult = await this.core.renameMilestone(
			sourceMilestone.id,
			sourceMilestone.title,
			false,
			sourceMilestone.dueDate ?? null,
		);
		const details: string[] = [];
		if (!rollbackRenameResult.success) {
			details.push("failed to rollback milestone file rename");
		}
		if (rollbackTaskFailures.length > 0) {
			details.push(`failed to rollback task milestones for: ${rollbackTaskFailures.join(", ")}`);
		}
		return formatRollbackSuffix(details);
	}

	private async commitMilestoneMutation(
		commitMessage: string,
		options: {
			sourcePath?: string;
			targetPath?: string;
			taskFilePaths?: Iterable<string>;
		},
	): Promise<void> {
		if (!(await this.core.shouldAutoCommit())) {
			return;
		}

		let repoRoot: string | null = null;
		const commitPaths: string[] = [];
		if (options.sourcePath && options.targetPath) {
			repoRoot = await this.core.git.stageFileMove(options.sourcePath, options.targetPath);
			commitPaths.push(options.sourcePath, options.targetPath);
		}
		for (const filePath of options.taskFilePaths ?? []) {
			await this.core.git.addFile(filePath);
			commitPaths.push(filePath);
		}
		try {
			await this.core.git.commitFiles(commitMessage, commitPaths, repoRoot);
		} catch (error) {
			await this.core.git.resetPaths(commitPaths, repoRoot);
			throw error;
		}
	}

	async addMilestone(args: MilestoneAddArgs): Promise<MilestoneAddResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}
		let dueDate: string | undefined;
		try {
			dueDate = normalizeDueDate(args.dueDate, "Due date");
		} catch (error) {
			throw new MilestoneOperationError(error instanceof Error ? error.message : String(error), "VALIDATION_ERROR");
		}

		const existing = await this.listFileMilestones();
		const duplicate = findMilestoneAliasConflict(name, existing);
		if (duplicate) {
			throw new MilestoneOperationError(
				`Milestone alias conflict: "${name}" matches existing milestone "${duplicate.title}" (${duplicate.id}).`,
				"VALIDATION_ERROR",
				"alias-conflict",
			);
		}

		await this.core.ensureConfigLoaded();

		// The projects come first. When one of them fails, this milestone does not exist yet, so the same command
		// can run again and links what the first run created.
		const plannedLinks = args.linkProjects?.length
			? await this.planLinks(await this.requireWorkspaceProjects(), { title: name }, args.linkProjects)
			: [];
		const { references, messages } = await this.writeLinkedMilestones(plannedLinks, { title: name, dueDate });
		const milestone = await this.core.createMilestone(name, args.description, dueDate, references);
		const milestonePath = await this.core.filesystem.getMilestoneFilePath(milestone.id);
		await this.commitMilestoneMutation(`backlog: Add milestone ${milestone.id}`, {
			taskFilePaths: milestonePath ? [milestonePath] : [],
		});

		const summaryLines = [`Created milestone "${milestone.title}" (${milestone.id}).`];
		if (milestone.dueDate) summaryLines.push(`Due: ${formatUtcDateForDisplay(milestone.dueDate)}`);
		return { milestone, message: [...summaryLines, ...messages].join("\n") };
	}

	/** Links a milestone of this workspace to the milestone with the same title in each project, creating missing ones. */
	async linkMilestone(args: MilestoneLinkArgs): Promise<{ message: string }> {
		const projects = await this.requireWorkspaceProjects();
		const milestone = await this.requireActiveMilestone(args.name);
		const plannedLinks = await this.planLinks(projects, milestone, args.projects);
		const { references, messages } = await this.writeLinkedMilestones(plannedLinks, milestone);
		if (references.length > 0) {
			await this.changeLinks(milestone, "Link", (current) => [...new Set([...current, ...references])]);
		}
		return { message: messages.join("\n") };
	}

	/** Removes the links to the projects. A project that left the workspace is named by the tree path in the link. */
	async unlinkMilestone(args: MilestoneLinkArgs): Promise<{ message: string }> {
		const milestone = await this.requireActiveMilestone(args.name);
		const root = this.core.filesystem.rootDir;
		const projects = await resolveSubprojectTree(root);
		const removed = new Set<string>();
		const messages: string[] = [];
		for (const selector of args.projects) {
			const references = linksToProject(milestone.projectMilestones ?? [], projects, selector, root);
			if (references.length === 0) {
				// Refuses a name that is neither linked nor a project of the workspace.
				requireWorkspaceProject(projects, selector, root);
				messages.push(`${selector} is not linked.`);
			}
			for (const reference of references) {
				const { treePathInOwner, milestoneId } = parseMilestoneLink(reference);
				removed.add(reference);
				messages.push(`Unlinked ${treePathInOwner}: milestone ${milestoneId}. The project itself is not changed.`);
			}
		}
		if (removed.size > 0) {
			await this.changeLinks(milestone, "Unlink", (current) => current.filter((link) => !removed.has(link)));
		}
		return { message: messages.join("\n") };
	}

	private async requireActiveMilestone(value: string): Promise<Milestone> {
		const name = normalizeMilestoneName(value);
		const milestone = findActiveMilestoneByAlias(name, await this.listFileMilestones());
		if (!milestone) throw new MilestoneOperationError(`Milestone not found: "${name}"`, "NOT_FOUND");
		return milestone;
	}

	private async requireWorkspaceProjects(): Promise<WorkspaceProject[]> {
		const projects = await resolveSubprojectTree(this.core.filesystem.rootDir);
		if (projects.length > 0) return projects;
		throw new MilestoneOperationError(
			"Only a milestone of a workspace can be linked, and this project is not a workspace. Run 'backlog workspace add <path>' to add projects to it.",
			"VALIDATION_ERROR",
		);
	}

	/** Checks every project before anything is written, so a refused project leaves all of them unchanged. */
	private async planLinks(
		projects: WorkspaceProject[],
		milestone: Pick<Milestone, "title" | "projectMilestones">,
		selectors: string[],
	): Promise<PlannedLink[]> {
		const root = this.core.filesystem.rootDir;
		const selected = new Set(selectors.map((selector) => requireProjectToLink(projects, selector, root)));
		const links = (milestone.projectMilestones ?? []).map(parseMilestoneLink);
		const plannedLinks: PlannedLink[] = [];
		for (const project of selected) {
			const link = links.find(({ treePathInOwner }) => findLinkedProject(projects, treePathInOwner) === project);
			const linkedId = link?.milestoneId;
			const existing = linkedId ? undefined : await this.findMilestoneToLink(project, milestone.title);
			plannedLinks.push({ project, linkedId, existing });
		}
		return plannedLinks;
	}

	/** The project's active milestone with this title, or undefined when it can be created there. */
	private async findMilestoneToLink(project: WorkspaceProject, title: string): Promise<Milestone | undefined> {
		const milestones = await new Core(project.path).filesystem.listMilestones();
		const matches = milestones.filter((milestone) => milestoneKey(milestone.title) === milestoneKey(title));
		if (matches.length === 1) return matches[0];
		const conflict = findMilestoneAliasConflict(title, milestones);
		if (!conflict) return undefined;
		const reason =
			matches.length > 1
				? `Several milestones have the title "${title}": ${matches.map(({ id }) => id).join(", ")}. Rename all but one first.`
				: `Milestone alias conflict: "${title}" matches existing milestone "${conflict.title}" (${conflict.id}).`;
		throw new MilestoneOperationError(`[${project.treePath ?? project.id}] ${reason}`, "VALIDATION_ERROR");
	}

	/** Creates the missing milestones in their projects and returns the links to store in this workspace. */
	private async writeLinkedMilestones(
		plannedLinks: PlannedLink[],
		{ title, dueDate }: Pick<Milestone, "title" | "dueDate">,
	): Promise<{ references: string[]; messages: string[] }> {
		const references: string[] = [];
		const messages: string[] = [];
		for (const { project, linkedId, existing } of plannedLinks) {
			const treePath = project.treePath ?? project.id;
			if (linkedId) {
				messages.push(`${treePath} is already linked: milestone ${linkedId}.`);
				continue;
			}
			const create = async () =>
				(await new MilestoneHandlers(new Core(project.path)).addMilestone({ name: title, dueDate })).milestone;
			const milestone = existing ?? (await withProjectInError(treePath, create, FINISH_HINT));
			references.push(formatMilestoneLink(treePath, milestone));
			messages.push(`Linked ${treePath}: ${existing ? "existing" : "created"} milestone ${milestone.id}.`);
		}
		return { references, messages };
	}

	private async changeLinks(
		milestone: Milestone,
		action: "Link" | "Unlink",
		change: (references: string[]) => string[],
	): Promise<void> {
		const filePath = await this.core.filesystem.updateMilestoneLinks(milestone.id, change);
		await this.commitMilestoneMutation(`backlog: ${action} milestone ${milestone.id}`, { taskFilePaths: [filePath] });
	}

	/**
	 * Renames a milestone or changes its due date. The milestones it is linked to follow where they still have the old
	 * title or the old date. All projects are checked before the first one is written, and this milestone is written
	 * last, so after a failure the same command can run again.
	 */
	async renameMilestone(args: MilestoneRenameArgs): Promise<MilestoneRenameResult> {
		const plan = await this.planRename(args);
		const { source } = plan;
		if (!plan.titleChanged && !plan.dueDateChanged) {
			return {
				milestone: source,
				previousTitle: source.title,
				updatedTaskIds: [],
				changed: false,
				message: `Milestone "${source.title}" (${source.id}) is already named "${source.title}". No changes made.`,
			};
		}
		const linkedRenames = await this.planLinkedRenames(plan);
		for (const { treePath, write } of linkedRenames) {
			if (write) await withProjectInError(treePath, write, FINISH_HINT);
		}
		const result = await this.writeRename(plan);
		return { ...result, message: [result.message, ...linkedRenames.map(({ message }) => message)].join("\n") };
	}

	/**
	 * Changes the title, the due date and the linked projects in one step, for an interface that edits them in one form.
	 * All of it is checked before the first write. A project that is unlinked keeps its milestone as it is, so this
	 * happens before the rename. A project that is linked gets a milestone with the new title, so this happens after it.
	 */
	async editMilestone({ linkedProjects, ...rename }: MilestoneEditArgs): Promise<MilestoneEditResult> {
		if (!linkedProjects) return await this.renameMilestone(rename);

		const plan = await this.planRename(rename);
		const { id, projectMilestones = [] } = plan.source;
		const { kept, unlinked, added } = await this.compareLinks(projectMilestones, linkedProjects);
		if (unlinked.length === 0 && added.length === 0) return await this.renameMilestone(rename);

		// These two only check: they throw when a project refuses the edit. The steps below plan again.
		await this.planLinkedRenames({ ...plan, source: { ...plan.source, projectMilestones: kept } });
		if (added.length > 0) {
			const target = { title: plan.title, projectMilestones: kept };
			await this.planLinks(await this.requireWorkspaceProjects(), target, added);
		}

		const messages: string[] = [];
		try {
			if (unlinked.length > 0) messages.push((await this.unlinkMilestone({ name: id, projects: unlinked })).message);
			const { updatedTaskIds, changed, message } = await this.renameMilestone({ ...rename, from: id });
			if (changed) messages.push(message);
			if (added.length > 0) messages.push((await this.linkMilestone({ name: id, projects: added })).message);
			return { milestone: await this.requireActiveMilestone(id), updatedTaskIds, message: messages.join("\n") };
		} catch (error) {
			throw addFinishHint(error);
		}
	}

	/**
	 * Compares the links of a milestone with the projects it should have. `kept` are the links to keep, `unlinked` the
	 * tree paths of the other links, and `added` the selectors of the projects that have no link yet.
	 */
	private async compareLinks(references: string[], selectors: string[]) {
		const root = this.core.filesystem.rootDir;
		const projects = await resolveSubprojectTree(root);
		const kept = new Set<string>();
		const added: string[] = [];
		for (const selector of selectors) {
			const links = linksToProject(references, projects, selector, root);
			if (links.length === 0) added.push(selector);
			for (const link of links) kept.add(link);
		}
		const removed = references.filter((reference) => !kept.has(reference));
		return {
			kept: [...kept],
			unlinked: removed.map((reference) => parseMilestoneLink(reference).treePathInOwner),
			added,
		};
	}

	private async planLinkedRenames(plan: RenamePlan): Promise<LinkedRename[]> {
		const linkedRenames: LinkedRename[] = [];
		const links = await readMilestoneLinks(this.core.filesystem.rootDir, plan.source);
		for (const link of uniqueMilestoneLinks(links)) {
			const { treePath, target } = link;
			const label = `[${treePath}] ${link.milestoneId}:`;
			if ("error" in target) {
				linkedRenames.push({ treePath, message: `${label} not changed. ${target.error}` });
				continue;
			}
			if (target.archived) {
				linkedRenames.push({ treePath, message: `${label} not changed, because it is archived.` });
				continue;
			}
			const { milestone } = target;
			const hasOldTitle = milestoneKey(milestone.title) === milestoneKey(plan.source.title);
			const hasOldDueDate = milestone.dueDate === plan.source.dueDate;
			const handlers = new MilestoneHandlers(new Core(target.root));
			const linkedPlan = await withProjectInError(treePath, () =>
				handlers.planRename({
					from: milestone.id,
					to: plan.titleChanged && hasOldTitle ? plan.title : milestone.title,
					dueDate: hasOldDueDate ? (plan.dueDate ?? null) : undefined,
					updateTasks: plan.updateTasks,
				}),
			);
			const changes = linkedPlan.titleChanged || linkedPlan.dueDateChanged;
			linkedRenames.push({
				treePath,
				message: `${label} ${describeLinkedRename(plan, linkedPlan)}`,
				write: changes ? () => handlers.writeRename(linkedPlan) : undefined,
			});
		}
		return linkedRenames;
	}

	/** Makes every check of a rename in this project. */
	private async planRename(args: MilestoneRenameArgs): Promise<RenamePlan> {
		const fromName = normalizeMilestoneName(args.from);
		const toName = normalizeMilestoneName(args.to);
		if (!fromName || !toName) {
			throw new MilestoneOperationError("Both 'from' and 'to' milestone names are required.", "VALIDATION_ERROR");
		}

		const [fileMilestones, archivedMilestones] = await Promise.all([
			this.listFileMilestones(),
			this.listArchivedMilestones(),
		]);
		const sourceMilestone = findActiveMilestoneByAlias(fromName, fileMilestones);
		if (!sourceMilestone) {
			throw new MilestoneOperationError(`Milestone not found: "${fromName}"`, "NOT_FOUND");
		}

		let requestedDueDate: string | undefined;
		try {
			requestedDueDate = resolveRequestedMilestoneDueDate(args.dueDate, sourceMilestone.dueDate);
		} catch (error) {
			throw new MilestoneOperationError(error instanceof Error ? error.message : String(error), "VALIDATION_ERROR");
		}

		const titleChanged = toName !== sourceMilestone.title.trim();
		const dueDateChanged = requestedDueDate !== sourceMilestone.dueDate;
		const aliasConflict =
			titleChanged || dueDateChanged
				? findMilestoneAliasConflict(toName, fileMilestones, sourceMilestone.id)
				: undefined;
		if (aliasConflict) {
			throw new MilestoneOperationError(
				`Milestone alias conflict: "${toName}" matches existing milestone "${aliasConflict.title}" (${aliasConflict.id}).`,
				"VALIDATION_ERROR",
				"alias-conflict",
			);
		}

		const hasTitleCollision = hasMilestoneTitleAliasCollision(sourceMilestone, [
			...fileMilestones,
			...archivedMilestones,
		]);
		return {
			source: sourceMilestone,
			title: toName,
			dueDate: requestedDueDate,
			titleChanged,
			dueDateChanged,
			taskKeys: buildTaskMatchKeysForMilestone(fromName, sourceMilestone, !hasTitleCollision),
			updateTasks: args.updateTasks ?? true,
		};
	}

	/** Writes and commits a planned rename in this project, with the tasks that name the milestone. */
	private async writeRename(plan: RenamePlan): Promise<MilestoneRenameResult> {
		const { source: sourceMilestone, titleChanged, dueDateChanged } = plan;
		const shouldUpdateTasks = titleChanged && plan.updateTasks;
		const tasks = shouldUpdateTasks ? await this.listLocalTasks() : [];
		const matches = tasks.filter((task) => plan.taskKeys.has(milestoneKey(task.milestone ?? "")));

		const renameResult = await this.core.renameMilestone(
			sourceMilestone.id,
			plan.title,
			false,
			dueDateChanged ? (plan.dueDate ?? null) : undefined,
		);
		if (!renameResult.success || !renameResult.milestone) {
			throw new MilestoneOperationError(`Failed to rename milestone "${sourceMilestone.title}".`, "INTERNAL_ERROR");
		}

		const renamedMilestone = renameResult.milestone;
		let updatedTaskIds: string[] = [];
		let updatedTaskFilePaths = new Set<string>();
		let previousMilestones = new Map<string, string | undefined>();

		if (shouldUpdateTasks) {
			try {
				const updateResult = await this.updateMatchingTasks(matches, sourceMilestone.id);
				updatedTaskIds = updateResult.updatedTaskIds;
				updatedTaskFilePaths = updateResult.updatedTaskFilePaths;
				previousMilestones = updateResult.previousMilestones;
			} catch {
				const detailSuffix = await this.rollbackRenamedMilestone(sourceMilestone, previousMilestones);
				throw new MilestoneOperationError(
					`Failed to update task milestones after renaming "${sourceMilestone.title}"${detailSuffix}.`,
					"INTERNAL_ERROR",
				);
			}
		}

		try {
			const commitAction = titleChanged ? "Rename" : "Update";
			await this.commitMilestoneMutation(`backlog: ${commitAction} milestone ${sourceMilestone.id}`, {
				sourcePath: renameResult.sourcePath,
				targetPath: renameResult.targetPath,
				taskFilePaths: updatedTaskFilePaths,
			});
		} catch {
			const detailSuffix = await this.rollbackRenamedMilestone(sourceMilestone, previousMilestones);
			throw new MilestoneOperationError(
				`Failed while finalizing milestone rename "${sourceMilestone.title}"${detailSuffix}.`,
				"INTERNAL_ERROR",
			);
		}

		const summaryLines: string[] = [];
		if (titleChanged) {
			summaryLines.push(
				`Renamed milestone "${sourceMilestone.title}" (${sourceMilestone.id}) → "${renamedMilestone.title}" (${renamedMilestone.id}).`,
			);
		}
		if (dueDateChanged) {
			summaryLines.push(
				renamedMilestone.dueDate
					? `Due: ${formatUtcDateForDisplay(renamedMilestone.dueDate)}`
					: "Cleared milestone due date.",
			);
		}
		if (shouldUpdateTasks) {
			summaryLines.push(
				`Updated ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		} else if (titleChanged) {
			summaryLines.push("Skipped updating tasks (updateTasks=false).");
		}
		if (renameResult.sourcePath && renameResult.targetPath && renameResult.sourcePath !== renameResult.targetPath) {
			summaryLines.push(`Renamed milestone file: ${renameResult.sourcePath} -> ${renameResult.targetPath}`);
		}

		return {
			milestone: renamedMilestone,
			previousTitle: sourceMilestone.title,
			updatedTaskIds,
			changed: true,
			message: summaryLines.join("\n"),
		};
	}

	async removeMilestone(args: MilestoneRemoveArgs): Promise<MilestoneRemoveResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const [fileMilestones, archivedMilestones] = await Promise.all([
			this.listFileMilestones(),
			this.listArchivedMilestones(),
		]);
		const sourceMilestone = findActiveMilestoneByAlias(name, fileMilestones);
		if (!sourceMilestone) {
			throw new MilestoneOperationError(`Milestone not found: "${name}"`, "NOT_FOUND");
		}

		const taskHandling = args.taskHandling ?? "clear";
		const reassignTo = normalizeMilestoneName(args.reassignTo ?? "");
		const targetMilestone =
			taskHandling === "reassign" ? findActiveMilestoneByAlias(reassignTo, fileMilestones) : undefined;

		if (taskHandling === "reassign") {
			if (!reassignTo) {
				throw new MilestoneOperationError("reassignTo is required when taskHandling is reassign.", "VALIDATION_ERROR");
			}
			if (!targetMilestone) {
				throw new MilestoneOperationError(`Target milestone not found: "${reassignTo}"`, "VALIDATION_ERROR");
			}
			if (milestoneKey(targetMilestone.id) === milestoneKey(sourceMilestone.id)) {
				throw new MilestoneOperationError(
					"reassignTo must be different from the removed milestone.",
					"VALIDATION_ERROR",
				);
			}
		}

		const hasTitleCollision = hasMilestoneTitleAliasCollision(sourceMilestone, [
			...fileMilestones,
			...archivedMilestones,
		]);
		const removeKeys = buildTaskMatchKeysForMilestone(name, sourceMilestone, !hasTitleCollision);
		const tasks = taskHandling !== "keep" ? await this.listLocalTasks() : [];
		const matches =
			taskHandling !== "keep" ? tasks.filter((task) => removeKeys.has(milestoneKey(task.milestone ?? ""))) : [];

		let updatedTaskIds: string[] = [];
		let updatedTaskFilePaths = new Set<string>();
		let previousMilestones = new Map<string, string | undefined>();
		if (taskHandling !== "keep") {
			try {
				const updateResult = await this.updateMatchingTasks(
					matches,
					taskHandling === "reassign" ? (targetMilestone?.id ?? "") : null,
				);
				updatedTaskIds = updateResult.updatedTaskIds;
				updatedTaskFilePaths = updateResult.updatedTaskFilePaths;
				previousMilestones = updateResult.previousMilestones;
			} catch {
				const rollbackFailures = await this.rollbackTaskMilestones(previousMilestones);
				const detailSuffix =
					rollbackFailures.length > 0 ? ` (failed rollback for: ${rollbackFailures.join(", ")})` : "";
				throw new MilestoneOperationError(
					`Failed while updating tasks for milestone removal "${sourceMilestone.title}"${detailSuffix}.`,
					"INTERNAL_ERROR",
				);
			}
		}

		const archiveResult = await this.core.archiveMilestone(sourceMilestone.id, false);
		if (!archiveResult.success) {
			const rollbackFailures = taskHandling !== "keep" ? await this.rollbackTaskMilestones(previousMilestones) : [];
			const detailSuffix = rollbackFailures.length > 0 ? ` (failed rollback for: ${rollbackFailures.join(", ")})` : "";
			throw new MilestoneOperationError(
				`Failed to archive milestone "${sourceMilestone.title}" before removal.${detailSuffix}`,
				"INTERNAL_ERROR",
			);
		}

		try {
			await this.commitMilestoneMutation(`backlog: Remove milestone ${sourceMilestone.id}`, {
				sourcePath: archiveResult.sourcePath,
				targetPath: archiveResult.targetPath,
				taskFilePaths: updatedTaskFilePaths,
			});
		} catch {
			const rollbackDetails: string[] = [];
			if (archiveResult.sourcePath && archiveResult.targetPath) {
				try {
					await moveFile(archiveResult.targetPath, archiveResult.sourcePath);
				} catch {
					rollbackDetails.push("failed to rollback milestone archive");
				}
			}
			if (taskHandling !== "keep") {
				const rollbackFailures = await this.rollbackTaskMilestones(previousMilestones);
				if (rollbackFailures.length > 0) {
					rollbackDetails.push(`failed rollback for: ${rollbackFailures.join(", ")}`);
				}
			}
			throw new MilestoneOperationError(
				`Failed while finalizing milestone removal "${sourceMilestone.title}"${formatRollbackSuffix(rollbackDetails)}.`,
				"INTERNAL_ERROR",
			);
		}

		const summaryLines: string[] = [`Removed milestone "${sourceMilestone.title}" (${sourceMilestone.id}).`];
		if (taskHandling === "keep") {
			summaryLines.push("Kept task milestone values unchanged (taskHandling=keep).");
		} else if (taskHandling === "reassign" && targetMilestone) {
			const targetSummary = `"${targetMilestone.title}" (${targetMilestone.id})`;
			summaryLines.push(
				`Reassigned ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"} to ${targetSummary}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		} else {
			summaryLines.push(
				`Cleared milestone for ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		}

		return {
			milestone: sourceMilestone,
			taskHandling,
			reassignedTo: targetMilestone,
			updatedTaskIds,
			message: summaryLines.join("\n"),
		};
	}

	async archiveMilestone(args: MilestoneArchiveArgs): Promise<MilestoneLifecycleResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const result = await this.core.archiveMilestone(name);
		if (!result.success || !result.milestone) {
			throw new MilestoneOperationError(`Milestone not found: "${name}"`, "NOT_FOUND");
		}

		return {
			milestone: result.milestone,
			message: `Archived milestone "${result.milestone.title}" (${result.milestone.id}).`,
		};
	}

	async restoreMilestone(args: MilestoneRestoreArgs): Promise<MilestoneLifecycleResult> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const result = await this.core.restoreMilestone(name);
		if (!result.success || !result.milestone) {
			if (result.conflict && result.milestone) {
				throw new MilestoneOperationError(
					`Milestone alias conflict: cannot restore "${result.milestone.title}" (${result.milestone.id}) because active milestone "${result.conflict.title}" (${result.conflict.id}) uses the same ID or title.`,
					"VALIDATION_ERROR",
					"alias-conflict",
				);
			}
			if (result.targetExists && result.milestone) {
				throw new MilestoneOperationError(
					`Cannot restore milestone "${result.milestone.title}" (${result.milestone.id}): active milestone file already exists.`,
					"VALIDATION_ERROR",
				);
			}
			throw new MilestoneOperationError(`Archived milestone not found: "${name}"`, "NOT_FOUND");
		}

		return {
			milestone: result.milestone,
			message: `Restored milestone "${result.milestone.title}" (${result.milestone.id}).`,
		};
	}

	async deleteMilestone(args: MilestoneDeleteArgs): Promise<MilestoneLifecycleResult & VacatedIdCleanupReport> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const result = await this.core.deleteArchivedMilestone(name);
		if (!result.success || !result.milestone) {
			if (result.isActive && result.milestone) {
				throw new MilestoneOperationError(
					`Milestone "${result.milestone.title}" (${result.milestone.id}) is active; archive it before deleting.`,
					"VALIDATION_ERROR",
					"active-milestone",
				);
			}
			throw new MilestoneOperationError(`Archived milestone not found: "${name}"`, "NOT_FOUND");
		}

		const { milestone, cleanedRecordIds, notCleaned } = result;
		const deleted = `Deleted archived milestone "${milestone.title}" (${milestone.id}).`;
		const cleanup = formatVacatedIdCleanupMessage(milestone.id, result);
		return { milestone, cleanedRecordIds, notCleaned, message: cleanup ? `${deleted}\n${cleanup}` : deleted };
	}
}
