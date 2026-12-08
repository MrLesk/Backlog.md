import { basename, resolve } from "node:path";
import { DEFAULT_STATUSES } from "../constants/index.ts";
import {
	normalizeSubprojectSelector,
	readWorkspaceProjects,
	resolveSuperprojectRoot,
	type WorkspaceProject,
} from "../file-system/workspace.ts";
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

/** Count the active tasks in the named checkout without fetching remote refs. */
export async function readWorkspaceProjectSummary(project: WorkspaceProject) {
	const { id, path, relativePath, treePath, parentId, domainName, ancestors, children, isSuperproject, hasOwnRecords } =
		project;
	const metadata = {
		...(relativePath ? { relativePath } : {}),
		...(treePath ? { treePath } : {}),
		...(parentId ? { parentId } : {}),
		...(domainName ? { domainName } : {}),
		...(ancestors?.length ? { ancestors } : {}),
		...(children?.length ? { children } : {}),
		...(isSuperproject ? { isSuperproject } : {}),
		...(hasOwnRecords !== undefined ? { hasOwnRecords } : {}),
	};
	let name = project.name ?? id;
	if (project.error) return { id, name, path, ...metadata, error: project.error };

	try {
		const { config, statusCounts, openTasks } = await readCheckoutTasks(new Core(path));
		name = project.name ?? config.projectName ?? id;

		return {
			id,
			name,
			path,
			...metadata,
			openTasks,
			taskPrefix: getPrefixForType(EntityType.Task, config),
			statusCounts,
		};
	} catch (error) {
		return { id, name, path, ...metadata, error: error instanceof Error ? error.message : String(error) };
	}
}

export async function selectWorkspaceProject(rootOrConfigPath: string, selector: string): Promise<WorkspaceProject> {
	const rootDir = resolveSuperprojectRoot(rootOrConfigPath);
	return requireWorkspaceProject(await readWorkspaceProjects(rootDir), selector, rootDir);
}

export function requireWorkspaceProject(
	projects: readonly WorkspaceProject[],
	selector: string,
	superprojectRoot?: string,
): WorkspaceProject {
	const cleaned = normalizeSubprojectSelector(selector);
	const exact = projects.find(
		(entry) =>
			entry.id === cleaned ||
			entry.treePath === cleaned ||
			(entry.relativePath && normalizeSubprojectSelector(entry.relativePath) === cleaned),
	);
	let project = exact;
	if (!project && superprojectRoot) {
		const resolvedCandidate = resolve(superprojectRoot, selector);
		project = projects.find((entry) => resolve(entry.path) === resolvedCandidate);
	}
	if (!project) {
		const byName = projects.filter(
			(entry) =>
				basename(entry.path).toLowerCase() === cleaned.toLowerCase() ||
				(entry.name && entry.name.trim().toLowerCase() === cleaned.toLowerCase()),
		);
		if (byName.length > 1) {
			throw new Error(
				`Project "${selector}" is ambiguous (${byName.map((item) => item.id).join(", ")}). Pass an explicit project key to --project.`,
			);
		}
		project = byName[0];
	}
	if (!project) {
		throw new Error(`Unknown project "${selector}". Run backlog workspace list to see available projects.`);
	}
	if (project.error) throw new Error(`Project "${project.id}": ${project.error}`);
	if (!resolveBacklogDirectory(project.path).configPath) {
		throw new Error(`Project "${project.id}" has no Backlog project configuration at ${project.path}.`);
	}
	return project;
}
