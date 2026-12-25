import { Core } from "../core/backlog.ts";
import { loadReadableScopes } from "../core/superproject-queries.ts";
import { buildTaskFlow } from "../core/task-flow.ts";
import { readProjectTaskList } from "../core/workspace.ts";
import { createWorkspaceMilestoneFilter } from "../core/workspace-milestone-filter.ts";
import { JSON_SCHEMA_VERSION, printJson } from "../formatters/json-output.ts";
import { formatFlow } from "../formatters/task-flow.ts";
import { commandWorkspaceRead } from "./subproject-read.ts";

export async function runTaskFlow(root: string, workspace: boolean, json: boolean, milestone?: string) {
	const scopes = workspace
		? await loadReadableScopes(commandWorkspaceRead(root))
		: [{ id: process.env.BACKLOG_ACTIVE_SUBPROJECT ?? ".", root }];
	const projects = [];
	for (const scope of scopes) {
		const core = new Core(scope.root);
		projects.push({ ...scope, core, ...(await readProjectTaskList(core)) });
	}
	const inMilestone = milestone?.trim() ? await createWorkspaceMilestoneFilter(milestone, projects) : () => true;
	const flows = projects.map(({ id, root, config, tasks }) => {
		const matching = tasks.filter((task) => inMilestone(root, task));
		const flow = buildTaskFlow(tasks, new Set(matching.map((task) => task.id)), config.priorities);
		return { project: id, name: config.projectName, ...flow };
	});
	if (json) {
		printJson({ schemaVersion: JSON_SCHEMA_VERSION, kind: "task-flow", projects: flows });
		return;
	}
	console.log(
		flows.map((flow) => (workspace ? `${flow.name} [${flow.project}]\n` : "") + formatFlow(flow)).join("\n\n"),
	);
}
