import type { StatisticsSnapshot } from "../core/statistics-model.ts";
import type { Task } from "../types/index.ts";
import type { DuplicateGroup } from "../utils/duplicate-detection.ts";

/**
 * A task or draft as the browser server returns it in every response that carries several of them: lists, search,
 * the project overview, board moves, statistics and duplicate groups. A row keeps the parsed fields and leaves out
 * `rawContent`, the Markdown source of the whole file. The full task comes from reading that one task
 * (`GET /api/tasks/:id`).
 */
export function taskRow<T extends Task>({ rawContent: _rawContent, ...row }: T) {
	return row;
}

/** Statistics name a few tasks in their recent-activity and project-health lists. */
export function statisticsWithTaskRows(snapshot: StatisticsSnapshot) {
	const { recentActivity, projectHealth } = snapshot;
	return {
		...snapshot,
		recentActivity: { created: recentActivity.created.map(taskRow), updated: recentActivity.updated.map(taskRow) },
		projectHealth: {
			...projectHealth,
			staleTasks: projectHealth.staleTasks.map(taskRow),
			blockedTasks: projectHealth.blockedTasks.map(taskRow),
		},
	};
}

/** A duplicate-ID group lists every task that claims the same ID. */
export function duplicateGroupRows(groups: DuplicateGroup[]) {
	return groups.map((group) => ({ ...group, tasks: group.tasks.map(taskRow) }));
}
