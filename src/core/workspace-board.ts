import { compareTaskDates, type TaskViewSort } from "../utils/task-sorting.ts";
import { isInitialStatus, isTerminalStatus, normalizeStatusForComparison } from "../utils/terminal-status.ts";
import type { WorkspaceTask } from "./workspace-milestone-lanes.ts";

/** Order the whole column or list section, keeping each task with its project, even when IDs match. */
export function sortWorkspaceRows<T extends WorkspaceTask>(rows: T[], sort: TaskViewSort): T[] {
	return sort === "default" ? rows : rows.toSorted((a, b) => compareTaskDates(a.task, b.task, sort));
}

/** A date order may return to a project after cards from another one. Keep those groups separate. */
export function groupAdjacentProjects<T extends WorkspaceTask>(cards: T[]) {
	const groups: { project: T["project"]; cards: [T, ...T[]] }[] = [];
	for (const card of cards) {
		const last = groups.at(-1);
		if (last && last.project === card.project) last.cards.push(card);
		else groups.push({ project: card.project, cards: [card] });
	}
	return groups;
}

/** The columns of one board for the tasks of several projects, which can use different statuses. */
export interface WorkspaceBoardColumns {
	/** The column titles from left to right. */
	titles: string[];
	/**
	 * The position in `titles` of the column for a task, from its status and the statuses of its own project. Null when
	 * the project does not configure the status: a shared board does not show such a task. The project's own board does
	 * not show it in the browser either, but in the terminal it gets an extra column.
	 */
	columnOf(status: string, projectStatuses: readonly string[]): number | null;
	/** The status of a project that belongs in a column of `titles`. Null when the project has no status there. */
	statusIn(column: number, projectStatuses: readonly string[]): string | null;
}

/**
 * Merges the statuses of several projects into shared columns. Each workflow is the ordered status list of one project,
 * and the workflows come in the order of the projects.
 *
 * - The first column takes the first status of every project and the last column the last one, whatever their names are.
 *   So the last column only holds finished tasks, also when another project uses the same name for a middle status.
 * - The statuses in between share a column when their names match.
 *
 * Example: a,b,c,d,e with a,c,f,g,h gives the columns a, b, c, d, f, g, e/h.
 */
export function mergeWorkspaceBoardColumns(workflows: ReadonlyArray<readonly string[]>): WorkspaceBoardColumns {
	const middle = mergeMiddleStatuses(workflows);
	const isMiddle = (status: string) => indexOfStatus(middle, status) !== -1;
	const isNotMiddle = (status: string) => !isMiddle(status);

	// The only status of a project is its last one (isTerminalStatus), so it adds nothing to the first column.
	const first = uniqueStatuses(workflows.flatMap((statuses) => (statuses.length > 1 ? statuses.slice(0, 1) : [])));
	const last = uniqueStatuses(workflows.flatMap((statuses) => statuses.slice(-1)));

	// In a joined title, a name that is also a middle column stands on the side of the middle columns.
	const firstTitle = [...first.filter(isNotMiddle), ...first.filter(isMiddle)].join("/");
	const lastTitle = [...last.filter(isMiddle), ...last.filter(isNotMiddle)].join("/");
	const titles = [firstTitle, ...middle, lastTitle].filter((title) => title !== "");

	const columnOf: WorkspaceBoardColumns["columnOf"] = (status, projectStatuses) => {
		if (isTerminalStatus(status, projectStatuses)) return titles.length - 1;
		if (isInitialStatus(status, projectStatuses)) return 0;
		if (indexOfStatus(projectStatuses, status) === -1) return null;
		// A project with a middle status also has a first one, so the first column is always there.
		return 1 + indexOfStatus(middle, status);
	};

	return {
		titles,
		columnOf,
		statusIn: (column, projectStatuses) =>
			projectStatuses.find((status) => columnOf(status, projectStatuses) === column) ?? null,
	};
}

/**
 * The statuses between the first and the last one of every project, each name once. A new name goes before the next
 * status of its own project that already has a column, or to the end, so earlier projects decide the order.
 */
function mergeMiddleStatuses(workflows: ReadonlyArray<readonly string[]>): string[] {
	const merged: string[] = [];
	for (const statuses of workflows) {
		const middle = statuses.slice(1, -1);
		for (const [position, status] of middle.entries()) {
			if (indexOfStatus(merged, status) !== -1) continue;
			const nextWithColumn = middle.slice(position + 1).find((later) => indexOfStatus(merged, later) !== -1);
			const insertAt = nextWithColumn === undefined ? merged.length : indexOfStatus(merged, nextWithColumn);
			merged.splice(insertAt, 0, status);
		}
	}
	return merged;
}

function uniqueStatuses(statuses: readonly string[]): string[] {
	return statuses.filter((status, index) => indexOfStatus(statuses, status) === index);
}

function indexOfStatus(statuses: readonly string[], status: string): number {
	const name = normalizeStatusForComparison(status);
	return statuses.findIndex((candidate) => normalizeStatusForComparison(candidate) === name);
}
