/**
 * The rows of a Kanban with milestone lanes, and where the keys go in them. All columns scroll as one, so the board is a
 * single list of rows: a lane line, or one cell per column. board-lanes.ts draws them and keeps the selected place.
 */

import {
	COMPLETED_GROUP_KEY,
	type LaneArrangement,
	type MilestoneLane,
	type ShownLane,
} from "../../core/milestone-lanes.ts";
import { NO_MILESTONE_FILTER_LABEL } from "../../utils/milestone-filter.ts";
import type { ProjectNames } from "../milestone-title.ts";

/** Cards of one lane that stand together in a column. */
export interface CardGroup<Card> {
	/** The project of the cards, on a board with several projects. It stands above them. */
	projectName?: string;
	cards: Card[];
}

/** The line across all columns that names a lane or the group of completed milestones. */
export interface LaneLine {
	kind: "line";
	key: string;
	label: string;
	/** The project of the milestone, on a board with the milestones of several projects. */
	project?: ProjectNames;
	/** The visible tasks of a lane, or the milestones of the group. */
	count: number;
	/** The group has no progress of its own. */
	progress?: number;
	isOpen: boolean;
	isInCompletedGroup: boolean;
}

/** A card, or the project name above the cards of a group. The keys and the mouse never select a project name. */
type Cell<Card> = { kind: "card"; card: Card } | { kind: "project"; name: string };

/** What stands side by side in one lane: one cell per column. */
export interface CellRow<Card> {
	kind: "cells";
	lane: MilestoneLane;
	/** The first row below the lane line has the index 0. */
	index: number;
	cells: (Cell<Card> | undefined)[];
}

export type LaneRow<Card> = LaneLine | CellRow<Card>;

/** On a lane line, the column is the one in which Up and Down go on. */
export interface Place {
	row: number;
	column: number;
}

/**
 * The rows from top to bottom. `columns` has, for each column, its visible cards by lane key. An open lane always has a
 * row, also when a move took its only card out of it, so that the card can be put back there. `projectOf` names the
 * project of a milestone, if the line should.
 */
export function buildLaneRows<Card>(
	arrangement: LaneArrangement,
	columns: ReadonlyMap<string, CardGroup<Card>[]>[],
	projectOf: (milestoneId: string) => ProjectNames | undefined = () => undefined,
): LaneRow<Card>[] {
	const { active, completed, isCompletedGroupOpen } = arrangement;
	const rowsOf = (lane: ShownLane, isInCompletedGroup: boolean): LaneRow<Card>[] => {
		const { key, milestone, progress, isOpen, visibleCount: count } = lane;
		const label = milestone?.title ?? NO_MILESTONE_FILTER_LABEL;
		const project = milestone && projectOf(milestone.id);
		const line: LaneLine = { kind: "line", key, label, project, count, progress, isOpen, isInCompletedGroup };
		if (!isOpen) return [line];
		const cellsOfColumns = columns.map((column) => (column.get(key) ?? []).flatMap(cellsOf));
		const height = Math.max(1, ...cellsOfColumns.map((cells) => cells.length));
		const cellRows = Array.from({ length: height }, (_, index): CellRow<Card> => {
			return { kind: "cells", lane, index, cells: cellsOfColumns.map((cells) => cells[index]) };
		});
		return [line, ...cellRows];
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

function cellsOf<Card>({ projectName, cards }: CardGroup<Card>): Cell<Card>[] {
	const cells = cards.map((card): Cell<Card> => ({ kind: "card", card }));
	return projectName === undefined ? cells : [{ kind: "project", name: projectName }, ...cells];
}

/** The lanes that show their cards, from top to bottom. */
export function listOpenLanes<Card>(rows: LaneRow<Card>[]): MilestoneLane[] {
	return rows.flatMap((row) => (row.kind === "cells" && row.index === 0 ? [row.lane] : []));
}

export function getCard<Card>(rows: LaneRow<Card>[], { row, column }: Place): Card | undefined {
	const content = rows[row];
	const cell = content?.kind === "cells" ? content.cells[column] : undefined;
	return cell?.kind === "card" ? cell.card : undefined;
}

/** The place of a card. A card can be in two lanes, so the lane with `laneKey` goes first. */
export function findCard<Card>(
	rows: LaneRow<Card>[],
	isWanted: (card: Card) => boolean,
	laneKey?: string,
): Place | undefined {
	const places = rows.flatMap((content, row) => {
		if (content.kind === "line") return [];
		const column = content.cells.findIndex((cell) => cell?.kind === "card" && isWanted(cell.card));
		return column === -1 ? [] : [{ row, column, isInLane: content.lane.key === laneKey }];
	});
	const place = places.find(({ isInLane }) => isInLane) ?? places[0];
	return place && { row: place.row, column: place.column };
}

/** The filled cell of a row that is closest to a column. */
function closestCell<Card>(row: LaneRow<Card> | undefined, column: number): number | undefined {
	if (row?.kind !== "cells") return undefined;
	const filled = [...row.cells.keys()].filter((cell) => row.cells[cell]);
	return filled.sort((a, b) => Math.abs(a - column) - Math.abs(b - column))[0];
}

/**
 * Where Up and Down stop: on every lane line and on the cards of one column. In a lane without a card in that column,
 * they stop on the cards of its closest column, so that every lane can be reached.
 */
export function listStops<Card>(rows: LaneRow<Card>[], column: number): Place[] {
	const stops: Place[] = [];
	let laneColumn = column;
	for (const [row, content] of rows.entries()) {
		if (content.kind === "line") {
			stops.push({ row, column });
			// Every column that has cards in this lane has a cell in its first row.
			laneColumn = closestCell(rows[row + 1], column) ?? column;
		} else if (content.cells[laneColumn]?.kind === "card") {
			stops.push({ row, column: laneColumn });
		}
	}
	return stops;
}

/** Left and Right go to the closest card on that side: in the same lane if it has one there, or else on the whole board. */
export function findCardBeside<Card>(rows: LaneRow<Card>[], from: Place, direction: -1 | 1): Place | undefined {
	const current = rows[from.row];
	if (current?.kind !== "cells") return undefined;
	const beside = rows.flatMap((content, row) => {
		if (content.kind === "line") return [];
		return content.cells.flatMap((cell, column) => {
			const columnsAway = (column - from.column) * direction;
			if (cell?.kind !== "card" || columnsAway <= 0) return [];
			return [{ row, column, columnsAway, rowsAway: Math.abs(row - from.row), laneKey: content.lane.key }];
		});
	});
	const inSameLane = beside.filter(({ laneKey }) => laneKey === current.lane.key);
	const candidates = inSameLane.length > 0 ? inSameLane : beside;
	const [closest] = candidates.sort((a, b) => a.columnsAway - b.columnsAway || a.rowsAway - b.rowsAway);
	return closest && { row: closest.row, column: closest.column };
}
