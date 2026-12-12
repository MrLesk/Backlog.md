import { Core } from "../core/backlog.ts";
import { loadReadableScopes } from "../core/superproject-queries.ts";
import { buildTaskFlow } from "../core/task-flow.ts";
import { readCheckoutTaskList } from "../core/workspace.ts";
import { formatFlow } from "../formatters/task-flow.ts";
import { createMilestoneFilterValueResolver } from "../utils/milestone-filter.ts";
import { applyTaskFilters } from "../utils/task-search.ts";

export async function runTaskFlow(
	root: string,
	workspace: boolean,
	json: boolean,
	milestone?: string,
	preview?: string[],
) {
	if (workspace && preview?.length)
		throw new Error("Choose one project with --project <key> before previewing completion.");
	const scopes = workspace
		? await loadReadableScopes(root)
		: [{ id: process.env.BACKLOG_ACTIVE_SUBPROJECT ?? ".", root }];
	const projects = [];
	for (const scope of scopes) {
		const core = new Core(scope.root);
		const { config, tasks } = await readCheckoutTaskList(core);
		const matching = milestone
			? applyTaskFilters(tasks, {
					milestone,
					resolveMilestoneLabel: createMilestoneFilterValueResolver([
						...(await core.filesystem.listMilestones()),
						...(await core.filesystem.listArchivedMilestones()),
					]),
				})
			: tasks;
		const flow = buildTaskFlow(tasks, new Set(matching.map((task) => task.id)), config.priorities, preview);
		projects.push({ project: scope.id, name: config.projectName, ...flow });
	}
	if (json) {
		console.log(JSON.stringify({ schemaVersion: 1, kind: "task-flow", projects }));
		return;
	}
	console.log(
		projects.map((flow) => (workspace ? `${flow.name} [${flow.project}]\n` : "") + formatFlow(flow)).join("\n\n"),
	);
}
