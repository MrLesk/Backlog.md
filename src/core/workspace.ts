import { DEFAULT_STATUSES } from "../constants/index.ts";
import type { WorkspaceProject } from "../file-system/workspace.ts";
import { type BacklogConfig, type Decision, EntityType, type Task } from "../types/index.ts";
import { getPrefixForType } from "../utils/prefix-config.ts";
import { countTasksByStatus } from "../utils/terminal-status.ts";
import { Core } from "./backlog.ts";

export interface WorkspaceProjectData {
	config: BacklogConfig;
	tasks: Task[];
	branch: string | null;
	decisions: Decision[];
	drafts: Task[];
}

/** Workspace reads must work on a config-only checkout without creating any directories or starting the editor's services. */
export async function readWorkspaceProjectData(core: Core, withRecords: boolean): Promise<WorkspaceProjectData> {
	const config = await core.filesystem.loadConfig({ useCache: false });
	if (!config) throw new Error("No readable Backlog project configuration found.");
	const tasks = await core.loadWorkingCopyTasks();
	if (!withRecords) return { config, tasks, branch: null, decisions: [], drafts: [] };

	const [branch, decisions, drafts] = await Promise.all([
		config.filesystemOnly ? null : core.git.getCurrentBranch(),
		core.filesystem.listDecisions(),
		core.filesystem.listDrafts(),
	]);
	return { config, tasks, branch: branch || null, decisions, drafts };
}

/** Count the active tasks in the named checkout. Loading other branches can fetch remote refs. */
export async function readWorkspaceProjectSummary(project: WorkspaceProject) {
	const { id, path } = project;
	let name = project.name ?? id;
	if (project.error) return { id, name, path, error: project.error };

	try {
		const { config, tasks } = await readWorkspaceProjectData(new Core(path), false);
		name = project.name ?? config.projectName ?? id;
		const statuses = config.statuses ?? DEFAULT_STATUSES;

		return {
			id,
			name,
			path,
			taskPrefix: getPrefixForType(EntityType.Task, config),
			statusCounts: countTasksByStatus(tasks, statuses),
		};
	} catch (error) {
		return { id, name, path, error: error instanceof Error ? error.message : String(error) };
	}
}
