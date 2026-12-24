/**
 * The rows of the Kanban with milestone lanes, and where the keys go in them. All columns scroll as one, so the board is
 * a single list of rows: a lane line, or one task per column. board-lanes.ts draws them and keeps the selected place.
 */

import {
	COMPLETED_GROUP_KEY,
	type LaneArrangement,
	type MilestoneLane,
	type ShownLane,
} from "../../core/milestone-lanes.ts";
import type { Task } from "../../types/index.ts";
import { NO_MILESTONE_FILTER_LABEL } from "../../utils/milestone-filter.ts";

/** The line across all columns that names a lane or the group of completed milestones. */
export interface LaneLine {
	kind: "line";
	key: string;
	label: string;
	/** The visible tasks of a lane, or the milestones of the group. */
	count: number;
	/** The group has no progress of its own. */
	progress?: number;
	isOpen: boolean;
	isInCompletedGroup: boolean;
}

/** Tasks of one lane that stand side by side: one cell per column. */
interface TaskRow {
	kind: "tasks";
	lane: MilestoneLane;
	/** The first row below the lane line has the index 0. */
	index: number;
	cells: (Task | undefined)[];
}

export type LaneRow = LaneLine | TaskRow;

/** On a lane line, the column is the one in which Up and Down go on. */
export interface Place {
	row: number;
	column: number;
}

/**
 * The rows from top to bottom. `columns` has, for each column, its visible tasks by lane key. An open lane always has a
 * row, also when a move took its only task out of it, so that the task can be put back there.
 */
export function buildLaneRows(arrangement: LaneArrangement, columns: Map<string, Task[]>[]): LaneRow[] {
	const { active, completed, isCompletedGroupOpen } = arrangement;
	const rowsOf = (lane: ShownLane, isInCompletedGroup: boolean): LaneRow[] => {
		const { key, progress, isOpen, visibleCount: count } = lane;
		const label = lane.milestone?.title ?? NO_MILESTONE_FILTER_LABEL;
		const line: LaneLine = { kind: "line", key, label, count, progress, isOpen, isInCompletedGroup };
		if (!isOpen) return [line];
		const tasks = columns.map((column) => column.get(key) ?? []);
		const height = Math.max(1, ...tasks.map((cells) => cells.length));
		const taskRows = Array.from({ length: height }, (_, index): TaskRow => {
			return { kind: "tasks", lane, index, cells: tasks.map((cells) => cells[index]) };
		});
		return [line, ...taskRows];
	};

	const rows = active.flatMap((lane) => rowsOf(lane, false));
	if (completed.length === 0) return rows;
	const group: LaneLine = {
		kind: "line",
		key: COMPLETED_GROUP_KEY,
		label: "Completed milestones",
		count: completed.length,
		isOpen: isCompletedGroupOpen,
		isInCompletedGroup: false,
	};
	return [...rows, group, ...(isCompletedGroupOpen ? completed.flatMap((lane) => rowsOf(lane, true)) : [])];
}

/** The lanes that show their tasks, from top to bottom. */
export function listOpenLanes(rows: LaneRow[]): MilestoneLane[] {
	return rows.flatMap((row) => (row.kind === "tasks" && row.index === 0 ? [row.lane] : []));
}

export function findTask(rows: LaneRow[], taskId: string): Place | undefined {
	for (const [row, content] of rows.entries()) {
		const column = content.kind === "tasks" ? content.cells.findIndex((task) => task?.id === taskId) : -1;
		if (column !== -1) return { row, column };
	}
	return undefined;
}

/** The filled cell of a row that is closest to a column. */
function closestCell(row: LaneRow | undefined, column: number): number | undefined {
	if (row?.kind !== "tasks") return undefined;
	const filled = [...row.cells.keys()].filter((cell) => row.cells[cell]);
	return filled.sort((a, b) => Math.abs(a - column) - Math.abs(b - column))[0];
}

/**
 * Where Up and Down stop: on every lane line and on the tasks of one column. In a lane without a task in that column,
 * they stop on the tasks of its closest column, so that every lane can be reached.
 */
export function listStops(rows: LaneRow[], column: number): Place[] {
	const stops: Place[] = [];
	let laneColumn = column;
	for (const [row, content] of rows.entries()) {
		if (content.kind === "line") {
			stops.push({ row, column });
			// Every column that has tasks in this lane has one in its first row.
			laneColumn = closestCell(rows[row + 1], column) ?? column;
		} else if (content.cells[laneColumn]) {
			stops.push({ row, column: laneColumn });
		}
	}
	return stops;
}

/** Left and Right go to the closest task on that side: in the same lane if it has one there, or else on the whole board. */
export function findTaskBeside(rows: LaneRow[], from: Place, direction: -1 | 1): Place | undefined {
	const current = rows[from.row];
	if (current?.kind !== "tasks") return undefined;
	const beside = rows.flatMap((content, row) => {
		if (content.kind === "line") return [];
		return content.cells.flatMap((task, column) => {
			const columnsAway = (column - from.column) * direction;
			if (!task || columnsAway <= 0) return [];
			return [{ row, column, columnsAway, rowsAway: Math.abs(row - from.row), laneKey: content.lane.key }];
		});
	});
	const inSameLane = beside.filter(({ laneKey }) => laneKey === current.lane.key);
	const candidates = inSameLane.length > 0 ? inSameLane : beside;
	const [closest] = candidates.sort((a, b) => a.columnsAway - b.columnsAway || a.rowsAway - b.rowsAway);
	return closest && { row: closest.row, column: closest.column };
}
