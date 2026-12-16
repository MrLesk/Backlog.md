import { Core } from "../core/backlog.ts";
import { loadReadableScopes } from "../core/superproject-queries.ts";
import { buildTaskFlow } from "../core/task-flow.ts";
import { readProjectTaskList } from "../core/workspace.ts";
import { JSON_SCHEMA_VERSION, printJson } from "../formatters/json-output.ts";
import { formatFlow } from "../formatters/task-flow.ts";
import { createMilestoneFilterValueResolver } from "../utils/milestone-filter.ts";
import { applyTaskFilters } from "../utils/task-search.ts";
import { commandWorkspaceRead } from "./subproject-read.ts";

export async function runTaskFlow(root: string, workspace: boolean, json: boolean, milestone?: string) {
	const scopes = workspace
		? await loadReadableScopes(commandWorkspaceRead(root))
		: [{ id: process.env.BACKLOG_ACTIVE_SUBPROJECT ?? ".", root }];
	const projects = [];
	for (const scope of scopes) {
		const core = new Core(scope.root);
		const { config, tasks } = await readProjectTaskList(core);
		const matching = milestone
			? applyTaskFilters(tasks, {
					milestone,
					resolveMilestoneLabel: createMilestoneFilterValueResolver([
						...(await core.filesystem.listMilestones()),
						...(await core.filesystem.listArchivedMilestones()),
					]),
				})
			: tasks;
		const flow = buildTaskFlow(tasks, new Set(matching.map((task) => task.id)), config.priorities);
		projects.push({ project: scope.id, name: config.projectName, ...flow });
	}
	if (json) {
		printJson({ schemaVersion: JSON_SCHEMA_VERSION, kind: "task-flow", projects });
		return;
	}
	console.log(
		projects.map((flow) => (workspace ? `${flow.name} [${flow.project}]\n` : "") + formatFlow(flow)).join("\n\n"),
	);
}
