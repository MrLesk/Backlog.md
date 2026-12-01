import { DEFAULT_STATUSES } from "../constants/index.ts";
import { readWorkspaceProjects, type WorkspaceProject } from "../file-system/workspace.ts";
import { type BacklogConfig, type Decision, EntityType, type Task } from "../types/index.ts";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";
import { getPrefixForType } from "../utils/prefix-config.ts";
import { createReadinessGraph, getTaskReadiness, type TaskReadiness } from "../utils/readiness.ts";
import { countTasksByStatus, getTerminalStatus } from "../utils/terminal-status.ts";
import { Core } from "./backlog.ts";

export interface WorkspaceProjectCounts {
	projectName: string;
	openTasks: number;
	draftCount?: number;
}

export type WorkspaceOverviewTask = Task & Pick<TaskReadiness, "isReady" | "isBlocked">;

export interface WorkspaceProjectData {
	config: BacklogConfig;
	openTasks: number;
	/** Pairs retain the configured order, including for numeric column names. */
	statusCounts: Array<[string, number]>;
	tasks: WorkspaceOverviewTask[];
	branch: string | null;
	decisions: Decision[];
	drafts: Task[];
}

/** Workspace reads must work on a config-only checkout without creating any directories or starting the editor's services. */
async function readCheckoutTasks(core: Core) {
	const config = await core.filesystem.loadConfig({ useCache: false });
	if (!config) throw new Error("No readable Backlog project configuration found.");
	const index = await core.loadWorkingCopyTaskIndex();
	const tasks = index.getTasks();
	const statuses = config.statuses ?? DEFAULT_STATUSES;
	const statusCounts = countTasksByStatus(tasks, statuses);
	const terminal = getTerminalStatus(statuses);
	const openTasks = tasks.length - (terminal ? (statusCounts.get(terminal) ?? 0) : 0);
	return { config, index, tasks, statusCounts, openTasks };
}

/** Project pages only need a display name and a count for each sidebar entry. */
export async function readWorkspaceProjectCounts(
	core: Core,
	includeDraftCount: boolean,
): Promise<WorkspaceProjectCounts> {
	const { config, openTasks } = await readCheckoutTasks(core);
	const counts = { projectName: config.projectName, openTasks };
	if (!includeDraftCount) return counts;
	return { ...counts, draftCount: (await core.filesystem.listDrafts()).length };
}

export async function readWorkspaceProjectData(core: Core): Promise<WorkspaceProjectData> {
	const { config, index, tasks, statusCounts, openTasks } = await readCheckoutTasks(core);
	const [branch, decisions, drafts] = await Promise.all([
		config.filesystemOnly ? null : core.git.getCurrentBranch(),
		core.filesystem.listDecisions(),
		core.filesystem.listDrafts(),
	]);
	const archivedTasks = index.getTasks(true).filter((task) => task.source === "archived");
	const graph = createReadinessGraph({
		tasks,
		archivedTasks,
		statuses: config.statuses,
		ambiguousIds: index.getContestedIds(),
	});
	return {
		config,
		tasks: tasks.map((task) => {
			const { isReady, isBlocked } = getTaskReadiness(task, graph);
			return { ...task, isReady, isBlocked };
		}),
		openTasks,
		statusCounts: [...statusCounts],
		branch: branch || null,
		decisions,
		drafts,
	};
}

/** A project of the workspace file that could not be read, and why. */
export interface UnreadableWorkspaceProject {
	id: string;
	name: string;
	path: string;
	error: string;
}

/** A project of the workspace file with the working copy read from its checkout. */
export type WorkspaceCheckout = { id: string; name: string; path: string; core: Core } & Awaited<
	ReturnType<typeof readCheckoutTasks>
>;

/**
 * Opens one project of the workspace file and reads its working copy. `workspace list` and
 * `workspace search` both read projects through it, so they name and report a project alike. Its
 * name is the one in the workspace file, else the configured project name, else its key. A project
 * the workspace file already marks, or one without a readable configuration, comes back with the
 * reason instead of throwing, so the caller can report it and go on with the other projects.
 */
export async function readWorkspaceCheckout(
	project: WorkspaceProject,
): Promise<WorkspaceCheckout | UnreadableWorkspaceProject> {
	const { id, path } = project;
	if (project.error) return { id, name: project.name ?? id, path, error: project.error };
	try {
		const core = new Core(path);
		const checkout = await readCheckoutTasks(core);
		return { id, name: project.name ?? checkout.config.projectName ?? id, path, core, ...checkout };
	} catch (error) {
		return { id, name: project.name ?? id, path, error: error instanceof Error ? error.message : String(error) };
	}
}

/** The task prefix and active task counts by status that `workspace list` shows, or why the project could not be read. */
export async function readWorkspaceProjectSummary(project: WorkspaceProject) {
	const checkout = await readWorkspaceCheckout(project);
	if ("error" in checkout) return checkout;
	const { id, name, path, config, statusCounts } = checkout;
	return { id, name, path, taskPrefix: getPrefixForType(EntityType.Task, config), statusCounts };
}

/** A workspace key selects exactly the checkout named in the manifest, never an ancestor or a display name. */
export async function selectWorkspaceProject(workspaceFile: string, projectId: string): Promise<WorkspaceProject> {
	return requireWorkspaceProject(await readWorkspaceProjects(workspaceFile), projectId);
}

export function requireWorkspaceProject(projects: readonly WorkspaceProject[], projectId: string): WorkspaceProject {
	const project = projects.find((entry) => entry.id === projectId);
	if (!project)
		throw new Error(`Unknown workspace project "${projectId}". Run backlog workspace list to see the project keys.`);
	if (project.error) throw new Error(`Workspace project "${projectId}": ${project.error}`);
	if (!resolveBacklogDirectory(project.path).configPath) {
		throw new Error(`Workspace project "${projectId}" has no Backlog project configuration at ${project.path}.`);
	}
	return project;
}
