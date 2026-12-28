import { getPriorityRank } from "./priority-config.ts";
import { parseStoredUtcDate } from "./utc-timestamp.ts";

/**
 * Parse a task ID into its numeric components for proper sorting.
 * Handles both simple IDs (task-5) and decimal IDs (task-5.2.1).
 * Works with any prefix pattern (task-, draft-, JIRA-, etc.)
 */
export function parseTaskId(taskId: string): number[] {
	// Remove any prefix pattern (letters followed by dash) - handles task-, draft-, JIRA-, etc.
	const numericPart = taskId.replace(/^[a-zA-Z]+-/i, "");

	// Try to extract numeric parts from the ID
	// First check if it's a standard numeric ID (e.g., "1", "1.2", etc.)
	const dotParts = numericPart.split(".");
	const numericParts = dotParts.map((part) => {
		const num = Number.parseInt(part, 10);
		return Number.isNaN(num) ? null : num;
	});

	// If all parts are numeric, return them
	if (numericParts.every((n) => n !== null)) {
		return numericParts as number[];
	}

	// Otherwise, try to extract trailing number (e.g., "draft2" -> 2)
	const trailingNumberMatch = numericPart.match(/(\d+)$/);
	if (trailingNumberMatch) {
		const [, num] = trailingNumberMatch;
		return [Number.parseInt(num ?? "0", 10)];
	}

	// No numeric parts found, return 0 for consistent sorting
	return [0];
}

/**
 * Compare two task IDs numerically.
 * Returns negative if a < b, positive if a > b, 0 if equal.
 *
 * Examples:
 * - task-2 comes before task-10
 * - task-2 comes before task-2.1
 * - task-2.1 comes before task-2.2
 * - task-2.2 comes before task-2.10
 */
export function compareTaskIds(a: string, b: string): number {
	return compareParsedIds(a, parseTaskId(a), b, parseTaskId(b));
}

function compareParsedIds(a: string, aParts: number[], b: string, bParts: number[]): number {
	// Compare each numeric part
	const maxLength = Math.max(aParts.length, bParts.length);

	for (let i = 0; i < maxLength; i++) {
		const aNum = aParts[i] ?? 0;
		const bNum = bParts[i] ?? 0;

		if (aNum !== bNum) {
			return aNum - bNum;
		}
	}

	// All numeric parts are equal; use the original ID as a deterministic fallback.
	return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
}

/**
 * Sort an array of objects by their task ID property numerically.
 * Returns a new sorted array without mutating the original.
 */
export function sortByTaskId<T extends { id: string }>(items: T[]): T[] {
	// A directory scan can return thousands of unordered files. Parse each ID once per sort.
	return items
		.map((item) => ({ item, parts: parseTaskId(item.id) }))
		.sort((a, b) => compareParsedIds(a.item.id, a.parts, b.item.id, b.parts))
		.map(({ item }) => item);
}

/**
 * Sort an array of tasks by their priority property.
 * Priority order defaults to high > medium > low > undefined.
 * Tasks with the same priority are sorted by task ID.
 */
export function sortByPriority<T extends { id: string; priority?: string }>(
	items: T[],
	priorityOrder?: readonly string[],
): T[] {
	return [...items].sort((a, b) => {
		const aWeight = getPriorityRank(a.priority, priorityOrder);
		const bWeight = getPriorityRank(b.priority, priorityOrder);

		// First sort by priority (higher weight = higher priority)
		if (aWeight !== bWeight) {
			return bWeight - aWeight;
		}

		// If priorities are the same, sort by task ID
		return compareTaskIds(a.id, b.id);
	});
}

/**
 * Sort an array of tasks by their ordinal property, then by task ID.
 * Tasks with ordinal values come before tasks without.
 * Equal ordinals fall back to task ID. The terminal board lists completed roots newest ID first.
 */
export function sortByOrdinal<T extends { id: string; ordinal?: number }>(
	items: readonly T[],
	idOrder: "ascending" | "descending" = "ascending",
): T[] {
	return [...items].sort((a, b) => {
		const left = a.ordinal ?? Number.POSITIVE_INFINITY;
		const right = b.ordinal ?? Number.POSITIVE_INFINITY;
		if (left !== right) return left - right;
		return idOrder === "descending" ? compareTaskIds(b.id, a.id) : compareTaskIds(a.id, b.id);
	});
}

/**
 * Sort an array of tasks considering ordinal first, then priority, then ID.
 * This is the default order of a task list.
 */
function sortByOrdinalAndPriority<T extends { id: string; ordinal?: number; priority?: string }>(
	items: T[],
	priorityOrder?: readonly string[],
): T[] {
	return [...items].sort((a, b) => {
		// Tasks with ordinal come before tasks without
		if (a.ordinal !== undefined && b.ordinal === undefined) {
			return -1;
		}
		if (a.ordinal === undefined && b.ordinal !== undefined) {
			return 1;
		}

		// Both have ordinals - sort by ordinal value
		if (a.ordinal !== undefined && b.ordinal !== undefined) {
			if (a.ordinal !== b.ordinal) {
				return a.ordinal - b.ordinal;
			}
		}

		// Same ordinal (or both undefined) - sort by priority
		const aWeight = getPriorityRank(a.priority, priorityOrder);
		const bWeight = getPriorityRank(b.priority, priorityOrder);

		if (aWeight !== bWeight) {
			return bWeight - aWeight;
		}

		// Same priority - sort by task ID
		return compareTaskIds(a.id, b.id);
	});
}

interface SortableTask {
	id: string;
	priority?: string;
	ordinal?: number;
	createdDate?: string;
	dueDate?: string;
}

const DATE_SORTS = ["newest", "due-date"] as const;
export const TASK_VIEW_SORTS = ["default", ...DATE_SORTS] as const;
export type TaskViewSort = (typeof TASK_VIEW_SORTS)[number];
export type TaskDateSort = (typeof DATE_SORTS)[number];

/** Unknown or absent preferences keep the normal order of the current view. */
export function taskViewSort(value: string | null | undefined): TaskViewSort {
	return TASK_VIEW_SORTS.find((option) => option === value) ?? "default";
}

/** Dates without a time are calendar days. Legacy creation times without a zone are UTC. */
export function compareTaskDates(a: SortableTask, b: SortableTask, order: TaskDateSort | "oldest"): number {
	const dateOf = (task: SortableTask) =>
		order === "due-date" ? task.dueDate?.trim() || null : (parseStoredUtcDate(task.createdDate)?.getTime() ?? null);
	const left = dateOf(a);
	const right = dateOf(b);
	if (left === right) return compareTaskIds(a.id, b.id);
	if (left === null) return 1;
	if (right === null) return -1;
	const ascending = left < right ? -1 : 1;
	return order === "newest" ? -ascending : ascending;
}

type TaskSorter = <T extends SortableTask>(items: T[], priorityOrder?: readonly string[]) => T[];

/** Draft and task lists share the original field orders. */
const FIELD_SORTERS = new Map<string, TaskSorter>([
	["priority", sortByPriority],
	["id", sortByTaskId],
	["ordinal", (items) => sortByOrdinal(items)],
]);

export const DRAFT_SORT_FIELDS = [...FIELD_SORTERS.keys()];
export const TASK_SORT_FIELDS = [...DRAFT_SORT_FIELDS, ...DATE_SORTS];

/**
 * Orders a task list for the CLI, terminal and browser. Each board keeps its own default column order.
 *
 * `sortField` is one of TASK_SORT_FIELDS in any letter case. Without one the list is in its
 * default order: ordinal, then priority, then ID. A name that is not in TASK_SORT_FIELDS also
 * gives the default order; the CLI rejects such a name before it reads any task.
 */
export function sortTasks<T extends SortableTask>(
	items: T[],
	sortField?: string,
	priorityOrder?: readonly string[],
): T[] {
	const field = sortField?.toLowerCase() ?? "";
	const date = taskViewSort(field);
	if (date !== "default") return items.toSorted((a, b) => compareTaskDates(a, b, date));
	const sorter = FIELD_SORTERS.get(field) ?? sortByOrdinalAndPriority;
	return sorter(items, priorityOrder);
}

/**
 * Splits an ordered task list into the sections the plain, MCP, TUI and browser lists show it in.
 *
 * A list with an explicit `priority` sort is flat: one section whose status is null. Every other
 * order, the default included, has one section per status: configured statuses first, then any
 * other status, each section keeping the order of `tasks`.
 */
export function sectionTasks<T extends { status: string }>(
	tasks: T[],
	sortField: string | undefined,
	statuses: string[],
): Array<{ status: string | null; tasks: T[] }> {
	if (sortField?.toLowerCase() === "priority") {
		return [{ status: null, tasks }];
	}

	const canonicalByLower = new Map<string, string>();
	for (const status of statuses) {
		canonicalByLower.set(status.toLowerCase(), status);
	}

	const groups = new Map<string, T[]>();
	for (const task of tasks) {
		const rawStatus = (task.status || "").trim();
		const canonicalStatus = canonicalByLower.get(rawStatus.toLowerCase()) || rawStatus;
		const list = groups.get(canonicalStatus) || [];
		list.push(task);
		groups.set(canonicalStatus, list);
	}

	const orderedStatuses = [
		...statuses.filter((status) => groups.has(status)),
		...Array.from(groups.keys()).filter((status) => !statuses.includes(status)),
	];
	return orderedStatuses.map((status) => ({ status, tasks: groups.get(status) ?? [] }));
}
