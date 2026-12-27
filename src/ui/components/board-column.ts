/**
 * One column of a terminal board. The Kanban of a project (board.ts) and the Kanban of a workspace
 * (views/workspace-board-view.ts) draw their columns and order their tasks with this file. The Kanban with milestone
 * lanes (board-lanes.ts) uses the same frames, but has one list of rows for all columns.
 */

import { box, list, visibleWidth } from "neo-neo-bblessed";
import type { Task } from "../../types/index.ts";
import { sortByOrdinal } from "../../utils/task-sorting.ts";
import { createTaskHierarchy, findTopLevelTasks } from "../../utils/task-subtasks.ts";
import { getStatusIcon } from "../status-icon.ts";
import { clipTitle } from "../task-row.ts";
import { getTuiTheme, ROUNDED_BORDER } from "../theme.ts";
import type { BoxInterface, ElementInterface, ListInterface, ListSelectedStyle } from "../tui.ts";
import { stripBlessedFgTags } from "../utils/strip-tags.ts";

/** The tasks of one project in one column from top to bottom. Subtasks follow their parent. */
export function orderColumnTasks(tasks: Task[], completed: boolean): Task[] {
	const hierarchy = createTaskHierarchy(tasks);
	const roots = findTopLevelTasks(tasks, hierarchy);
	const pending = sortByOrdinal(roots, completed ? "descending" : "ascending").reverse();
	const ordered: Task[] = [];
	const shown = new Set<Task>();

	// Visit each parent before its children, even when hand-edited links form a cycle.
	for (let task = pending.pop(); task; task = pending.pop()) {
		if (shown.has(task)) continue;
		shown.add(task);
		ordered.push(task);
		pending.push(...sortByOrdinal(hierarchy.subtasksOf(task)).reverse());
	}
	return ordered;
}

/** The columns on the screen, from left to right. A board can have more columns than fit. */
export interface ShownColumns {
	/** The position of the leftmost one among all columns of the board. */
	first: number;
	count: number;
}

/**
 * The columns that fit, among them the selected one. The board scrolls sideways only as far as needed to show the
 * selected column, and leaves no empty space on the right.
 */
export function fitColumns(
	shown: ShownColumns,
	{
		boardWidth,
		minColumnWidth,
		columnCount,
		selected,
	}: { boardWidth: number; minColumnWidth: number; columnCount: number; selected: number },
): ShownColumns {
	// Before the first task is loaded, a board has no columns.
	if (columnCount === 0) return { first: 0, count: 0 };
	const count = Math.min(columnCount, Math.max(1, Math.floor(boardWidth / minColumnWidth)));
	const first = Math.max(selected - count + 1, Math.min(shown.first, selected, columnCount - count));
	return { first, count };
}

/** Where a column stands on the screen. The last one takes the rest of the width. */
export function columnBounds(place: number, count: number, boardWidth: number): { left: number; width: number } {
	const width = Math.floor(boardWidth / count);
	const left = place * width;
	return { left, width: place === count - 1 ? boardWidth - left : width };
}

/** The frame of a column. The keys act on the column with the active frame. */
export function createColumnFrame(options: {
	parent: ElementInterface;
	left: number | string;
	width: number | string;
	mouse: boolean;
	active: boolean;
}): BoxInterface {
	const theme = getTuiTheme();
	return box({
		parent: options.parent,
		left: options.left,
		top: 0,
		width: options.width,
		height: "100%",
		mouse: options.mouse,
		border: ROUNDED_BORDER,
		style: { bg: "default", border: { fg: options.active ? theme.borderFocus : theme.borderMuted } },
	}) as BoxInterface;
}

/** Writes the status icon, the title and the number of tasks on a frame. A title that is too long is cut. */
export function setColumnTitle(frame: BoxInterface, title: string, taskCount: number, completed: boolean): void {
	const icon = `\u00A0${getStatusIcon(title, completed)} `;
	const count = ` (${taskCount})\u00A0`;
	// Blessed starts the text in the third cell. The last cell is the corner of the frame.
	const room = Number(frame.width) - 3 - visibleWidth(icon + count);
	frame.setLabel?.(icon + clipTitle(title || "No Status", room) + count);
}

/** How a board marks the selected row. During a move it has the accent colors. */
export function selectedRowStyle(isMoving: boolean): ListSelectedStyle {
	const theme = getTuiTheme();
	if (isMoving) return { inverse: true, bold: false, bg: theme.accentPillBg, fg: theme.accentPillFg };
	return { inverse: true, bold: true };
}

/** The frame of a column and the list of its rows. */
export interface BoardColumn {
	readonly box: BoxInterface;
	readonly list: ListInterface;
	setTitle(title: string, taskCount: number, completed: boolean): void;
	/**
	 * Replaces the rows and keeps the scroll position. Each row is tagged text of `rowHeight` lines. A heading row names
	 * the rows below it, so it stays in view together with the first of them.
	 */
	setRows(rows: string[], headingRows?: ReadonlySet<number>): void;
	/** Shows whether the keys act on this column, and marks its selected row if they do. Call it after each selection. */
	setActive(active: boolean, selectedStyle?: ListSelectedStyle): void;
	/** How many rows PageUp and PageDown move. */
	pageSize(): number;
}

export function createBoardColumn(options: {
	parent: ElementInterface;
	left: number | string;
	width: number | string;
	/** One or two lines. */
	rowHeight: number;
	/** The number of blank lines above the first row. */
	topPadding: number;
}): BoardColumn {
	const { rowHeight, topPadding } = options;
	const linesAroundRows = 2 + topPadding; // The border has two lines.
	const { parent, left, width } = options;
	const frame = createColumnFrame({ parent, left, width, mouse: true, active: false });
	const rowList = list({
		parent: frame,
		top: topPadding,
		left: 1,
		width: "100%-4",
		height: `100%-${linesAroundRows}`,
		keys: false,
		mouse: true,
		scrollable: true,
		tags: true,
		// Blessed would strip the colors of the selected row in every column. markRow does it only in the active one.
		invertSelected: false,
		style: { bg: "default", selected: {}, item: { height: rowHeight } },
	}) as ListInterface;

	let rows: string[] = [];
	let headings: ReadonlySet<number> = new Set();
	let markedRow: number | undefined;
	const selectedRow = () => Math.max(0, Math.min(rowList.selected ?? 0, rows.length - 1));

	// Blessed scrolls by item index, even with two-line items. End the list on a whole
	// row and scroll by whole rows, after Blessed has handled selection and resizing.
	if (rowHeight === 2) {
		let first = 0;
		rowList.on("prerender", () => {
			const height = Number(frame.height) - linesAroundRows;
			rowList.height = Math.max(rowHeight, height - (height % rowHeight));
			const visible = Math.max(1, Math.floor(Number(rowList.height) / rowHeight));
			const selected = selectedRow();
			const top = headings.has(selected - 1) ? selected - 1 : selected;
			first = Math.max(0, Math.min(first, top, rows.length - visible));
			first = Math.max(first, selected - visible + 1);
			rowList.childBase = first * rowHeight;
		});
	}

	const markRow = (row: number | undefined) => {
		if (markedRow !== undefined && markedRow !== row) rowList.setItem?.(markedRow, rows[markedRow] ?? "");
		// The mark inverts the row, so the row must not bring its own colors.
		if (row !== undefined) rowList.setItem?.(row, stripBlessedFgTags(rows[row] ?? ""));
		markedRow = row;
	};

	return {
		box: frame,
		list: rowList,
		setTitle: (title, taskCount, completed) => setColumnTitle(frame, title, taskCount, completed),
		setRows(nextRows, headingRows = new Set()) {
			rows = nextRows;
			headings = headingRows;
			markedRow = undefined;
			rowList.setItems(rows);
			// Blessed keeps drawing the old rows after the last new one. Hide them until they are used again.
			for (const [row, item] of rowList.items.entries()) item.hidden = row >= rows.length;
		},
		setActive(active, selectedStyle = selectedRowStyle(false)) {
			const theme = getTuiTheme();
			const unmarked = { inverse: false, bold: false, bg: undefined, fg: undefined };
			Object.assign(rowList.style.selected ?? {}, unmarked, active ? selectedStyle : undefined);
			if (frame.style.border) frame.style.border.fg = active ? theme.borderFocus : theme.borderMuted;
			markRow(active && rows.length > 0 ? selectedRow() : undefined);
		},
		pageSize: () => Math.max(1, Math.floor(Number(rowList.height) / rowHeight) - 1),
	};
}
