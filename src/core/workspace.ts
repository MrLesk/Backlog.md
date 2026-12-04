import { DEFAULT_STATUSES } from "../constants/index.ts";
import type { WorkspaceProject } from "../file-system/workspace.ts";
import { EntityType } from "../types/index.ts";
import { getPrefixForType } from "../utils/prefix-config.ts";
import { countTasksByStatus } from "../utils/terminal-status.ts";
import { Core } from "./backlog.ts";

/** Count the active tasks in the named checkout. Loading other branches can fetch remote refs. */
export async function readWorkspaceProjectSummary(project: WorkspaceProject) {
	const { id, path } = project;
	let name = project.name ?? id;
	if (project.error) return { id, name, path, error: project.error };

	try {
		const core = new Core(path);
		const config = await core.filesystem.loadConfig();
		if (!config) return { id, name, path, error: "No readable Backlog project configuration found." };
		name = project.name ?? config.projectName ?? id;
		const statuses = config.statuses ?? DEFAULT_STATUSES;
		const tasks = await core.loadWorkingCopyTasks();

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
