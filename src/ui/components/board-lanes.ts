/**
 * The Kanban of a project with milestone lanes. board.ts shows it in place of its columns while the lanes are on.
 *
 * The rows and the ways through them are in lane-rows.ts. Which lanes there are and which of them are open is decided
 * in core/milestone-lanes.ts. This file keeps the selected place in the rows and draws the rows that fit on the screen.
 * A move of tasks belongs to board.ts: it asks this file about the lanes, and gets the mouse from it.
 */

import blessed, { box, visibleWidth } from "neo-neo-bblessed";
import {
	arrangeLanes,
	buildMilestoneLanes,
	COMPLETED_GROUP_KEY,
	createLaneKeyResolver,
	followLanes,
	forgetFilterFolds,
	type MilestoneLane,
	NEW_LANE_VISIT,
	setLaneOpen,
} from "../../core/milestone-lanes.ts";
import type { Milestone, Task } from "../../types/index.ts";
import { createTaskHierarchy } from "../../utils/task-subtasks.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { clipTitle, createTaskRowFormatter } from "../task-row.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { BoxInterface, ElementInterface, MouseEventData } from "../tui.ts";
import { stripBlessedFgTags } from "../utils/strip-tags.ts";
import { createColumnFrame, selectedRowStyle, setColumnTitle } from "./board-column.ts";
import {
	buildLaneRows,
	findTask,
	findTaskBeside,
	type LaneLine,
	type LaneRow,
	listOpenLanes,
	listStops,
	type Place,
} from "./lane-rows.ts";
import type { TaskOutline } from "./task-outline.ts";

const PROGRESS_BAR_WIDTH = 10;

/** Where a task stands on the Kanban, or where a move puts it. */
export interface TaskPosition {
	/** The column. */
	readonly status: string;
	/** Missing without milestone lanes. */
	readonly lane?: MilestoneLane;
	/** Counts the tasks of the column, or only those of the lane in that column. */
	readonly index: number;
}

/** What the keys of the Kanban act on. The columns in board.ts and the lanes both offer it, so each key works in both. */
export interface BoardView {
	/** There is none in an empty column and on a lane line. */
	getSelectedTask(): Task | undefined;
	/** The position of the selected task. */
	getSelectedPosition(): TaskPosition | undefined;
	/** The places where Up and Down stop. */
	getStops(): { selected: number; total: number };
	/** An index outside of the stops selects the first or last one. */
	selectStop(index: number): void;
	/** For PageUp and PageDown. */
	selectPage(direction: -1 | 1): void;
	/** For Left and Right. */
	selectBeside(direction: -1 | 1): void;
	/** Gives the keys to the board. Selects the task with this ID if the board shows it. */
	focus(taskId?: string): void;
	/** Hides the selection while the filters have the keys. */
	blur(): void;
}

export interface LaneBoardContent {
	/** All tasks of the project. They decide the progress of a milestone, also during a search or filter. */
	tasks: Task[];
	/** The columns of the board without lanes, with the tasks that match the search and filters. */
	columns: { status: string; tasks: Task[] }[];
	/** The same tasks as in the columns before a move. They decide which lanes are shown, so a move takes no lane away. */
	savedColumnTasks: Task[];
	/** The tasks that a move marks. Empty without a move. */
	movingIds: ReadonlySet<string>;
	outline: TaskOutline;
	/** Changes with the search and filters. Empty without them. */
	filterKey: string;
	/** Whether the filters ask for one milestone. */
	focusMilestone: boolean;
	/** The number of lines of a task. */
	cardHeight: number;
}

export interface LaneBoard extends BoardView {
	readonly box: BoxInterface;
	/** Shows new content. Selects the task with this ID, or keeps the selection. */
	update(content: LaneBoardContent, taskId?: string): void;
	getSelectedLine(): LaneLine | undefined;
	/** Opens or folds the selected lane line. Returns false when a task is selected. */
	toggleSelectedLine(): boolean;
	/** The task to select when the lanes are turned off, also while a lane line is selected. */
	getLastSelectedTaskId(): string | undefined;
	laneKeyOf(task: Task): string;
	/** Whether the board shows the tasks of a lane. */
	isLaneOpen(lane: MilestoneLane): boolean;
	/** The next open lane above or below an open lane. */
	findOpenLaneBeside(lane: MilestoneLane, direction: -1 | 1): MilestoneLane | undefined;
}

export function createLaneBoard(options: {
	parent: ElementInterface;
	milestones: Milestone[];
	archivedMilestones: Milestone[];
	dateFormat?: string;
	/** The mouse does nothing while a popup is open. */
	canUseMouse: () => boolean;
	/** Called after the keys or the mouse selected something. */
	onSelect: () => void;
	onTaskClick: (task: Task) => void;
	/** A click on a task or an empty cell during a move. A click on a lane line does nothing then. */
	onMoveClick: (position: TaskPosition, task: Task | undefined) => void;
	onMoveWheel: (direction: -1 | 1) => void;
}): LaneBoard {
	const { milestones, archivedMilestones, canUseMouse, onSelect, onTaskClick, onMoveClick, onMoveWheel } = options;
	const laneKeyOf = createLaneKeyResolver(milestones, archivedMilestones);

	let content: LaneBoardContent = {
		tasks: [],
		columns: [],
		savedColumnTasks: [],
		movingIds: new Set(),
		outline: { hierarchy: createTaskHierarchy([]), statuses: [] },
		filterKey: "",
		focusMilestone: false,
		cardHeight: 1,
	};
	let visit = NEW_LANE_VISIT;
	let rows: LaneRow[] = [];
	let place: Place = { row: 0, column: 0 };
	/** Up and Down go on in this column, also after a lane without a task there. */
	let upDownColumn = 0;
	let lastSelectedTaskId: string | undefined;
	let hasKeys = false;

	/** The rows on the screen. The first line below the status names has the number 0. */
	let shownRows: { row: number; line: number; height: number }[] = [];
	let frames: BoxInterface[] = [];

	const area = box({
		parent: options.parent,
		width: "100%",
		height: "100%",
		mouse: true,
		style: { bg: "default" },
	}) as BoxInterface;

	// The selection

	const getTask = ({ row, column }: Place) => {
		const laneRow = rows[row];
		return laneRow?.kind === "tasks" ? laneRow.cells[column] : undefined;
	};
	const getSelectedTask = () => getTask(place);
	/** There is none on a lane line. */
	const positionOf = ({ row, column }: Place): TaskPosition | undefined => {
		const laneRow = rows[row];
		const status = content.columns[column]?.status;
		if (laneRow?.kind !== "tasks" || status === undefined) return undefined;
		return { status, lane: laneRow.lane, index: laneRow.index };
	};
	const isMoving = () => content.movingIds.size > 0;
	const getSelectedLine = () => {
		const row = rows[place.row];
		return row?.kind === "line" ? row : undefined;
	};
	/** Up and Down go on from the selected column, unless they made the selection themselves and keep their own. */
	const select = (next: Place | undefined, nextUpDownColumn = next?.column) => {
		place = next ?? place;
		upDownColumn = nextUpDownColumn ?? upDownColumn;
		lastSelectedTaskId = getSelectedTask()?.id ?? lastSelectedTaskId;
	};
	const findLine = (key: string): Place | undefined => {
		const row = rows.findIndex((candidate) => candidate.kind === "line" && candidate.key === key);
		return row === -1 ? undefined : { row, column: Math.min(upDownColumn, content.columns.length - 1) };
	};

	/** The line of the folded lane that hides a task, or of the completed group when that is folded. */
	const findFoldedLineOf = (taskId: string): Place | undefined => {
		const task = content.tasks.find(({ id }) => id === taskId);
		const lines = task ? [findLine(laneKeyOf(task)), findLine(COMPLETED_GROUP_KEY)] : [];
		return lines.find((line) => {
			const row = line && rows[line.row];
			return row?.kind === "line" && !row.isOpen;
		});
	};

	/** The task closest to the selected place, or the closest lane line when all lanes are folded. */
	const findClosestStop = (): Place | undefined => {
		const stops = listStops(rows, Math.min(upDownColumn, content.columns.length - 1));
		const taskStops = stops.filter(({ row }) => rows[row]?.kind === "tasks");
		const candidates = taskStops.length > 0 ? taskStops : stops;
		return candidates.sort((a, b) => Math.abs(a.row - place.row) - Math.abs(b.row - place.row))[0];
	};

	/** Builds the rows again and selects the task with this ID, or the same task or lane line as before. */
	const rebuildRows = (taskId?: string) => {
		const selectedLine = getSelectedLine();
		const columns = content.columns.map((column) => Map.groupBy(column.tasks, laneKeyOf));
		const savedTasks = Map.groupBy(content.savedColumnTasks, laneKeyOf);
		const lanes = buildMilestoneLanes(content.tasks, [...content.outline.statuses], milestones, archivedMilestones);
		visit = followLanes(visit, lanes);
		const arrangement = arrangeLanes(lanes, visit, {
			countVisible: (key) => savedTasks.get(key)?.length ?? 0,
			isFiltering: content.filterKey !== "",
			focusMilestone: content.focusMilestone,
		});
		rows = buildLaneRows(arrangement, columns);

		const sameLine = selectedLine && !taskId ? findLine(selectedLine.key) : undefined;
		lastSelectedTaskId = taskId ?? lastSelectedTaskId;
		const sameTask = lastSelectedTaskId
			? (findTask(rows, lastSelectedTaskId) ?? findFoldedLineOf(lastSelectedTaskId))
			: undefined;
		select(sameLine ?? sameTask ?? findClosestStop());
	};

	const toggleSelectedLine = () => {
		const line = getSelectedLine();
		if (!line) return false;
		visit = setLaneOpen(visit, line.key, !line.isOpen, content.filterKey !== "");
		rebuildRows();
		onSelect();
		return true;
	};

	const getStops = () => {
		const stops = listStops(rows, upDownColumn);
		const selected = stops.findIndex(({ row }) => row === place.row);
		return { stops, selected: Math.max(0, selected), total: stops.length };
	};
	const selectStop = (index: number) => {
		const { stops, total } = getStops();
		select(stops[Math.max(0, Math.min(index, total - 1))], upDownColumn);
		onSelect();
	};

	// Drawing

	const rowHeight = (row: number) => (rows[row]?.kind === "tasks" ? content.cardHeight : 1);

	/** Scrolls only as far as needed to show the selected row, and leaves no empty lines below the last row. */
	const scrollToSelection = () => {
		const lineCount = Math.max(0, Number(area.height) - 2); // The frames have two lines.
		const firstRowWhenLastIs = (last: number) => {
			let first = last;
			let used = rowHeight(last);
			while (first > 0 && used + rowHeight(first - 1) <= lineCount) {
				first -= 1;
				used += rowHeight(first);
			}
			return first;
		};
		// The first task of a lane comes with its lane line, which names the lane.
		const selected = rows[place.row];
		const top = selected?.kind === "tasks" && selected.index === 0 ? place.row - 1 : place.row;
		const highest = firstRowWhenLastIs(place.row);
		const lowest = Math.min(top, firstRowWhenLastIs(Math.max(0, rows.length - 1)));
		const first = Math.max(highest, Math.min(shownRows[0]?.row ?? 0, lowest));
		shownRows = [];
		for (let row = first, line = 0; row < rows.length && line < lineCount; row += 1) {
			const height = Math.min(rowHeight(row), lineCount - line);
			shownRows.push({ row, line, height });
			line += height;
		}
	};

	const drawColumn = (column: LaneBoardContent["columns"][number], index: number) => {
		const { outline, cardHeight, columns, movingIds } = content;
		const active = hasKeys && index === place.column && getSelectedTask() !== undefined;
		// The last column takes the rest of the width, so that its frame ends where the lane lines end.
		const columnWidth = Math.floor(Number(area.width) / columns.length);
		const left = index * columnWidth;
		const frameWidth = index === columns.length - 1 ? Number(area.width) - left : columnWidth;
		const frame = createColumnFrame({ parent: area, left, width: frameWidth, mouse: false, active });
		setColumnTitle(frame, column.status, column.tasks.length, isTerminalStatus(column.status, outline.statuses));

		const width = frameWidth - 4; // The border and one empty cell on each side.
		const { dateFormat } = options;
		const formatTask = createTaskRowFormatter(column.tasks, {
			view: "board",
			width,
			cardHeight,
			...outline,
			dateFormat,
		});
		for (const { row, line, height } of shownRows) {
			const laneRow = rows[row];
			const task = laneRow?.kind === "tasks" ? laneRow.cells[index] : undefined;
			if (!task) continue;
			const text = formatTask(task, movingIds.has(task.id));
			const isSelected = active && row === place.row;
			box({
				parent: frame,
				top: line,
				left: 1,
				width,
				height,
				tags: true,
				// The selection inverts the task, so the task must not bring its own colors.
				content: isSelected ? stripBlessedFgTags(text) : text,
				style: { bg: "default", ...(isSelected ? selectedRowStyle(isMoving()) : {}) },
			});
		}
		return frame;
	};

	const drawLaneLine = (line: LaneLine, top: number, isSelected: boolean) => {
		const theme = getTuiTheme();
		const border = (text: string) => tuiFg(text, theme.borderMuted);
		const drawPart = (text: string, position: { left: number } | { right: number }, width: number | string) =>
			box({ parent: area, top, ...position, width, height: 1, tags: true, wrap: false, content: text });

		let progress = "";
		if (line.progress !== undefined) {
			const filled = Math.floor((line.progress / 100) * PROGRESS_BAR_WIDTH);
			const bar = tuiFg("━".repeat(filled), theme.success) + border("╌".repeat(PROGRESS_BAR_WIDTH - filled));
			progress = ` ${bar} ${`${line.progress}%`.padStart(4)}`;
		}
		const right = progress + border("┤");
		const rightWidth = visibleWidth(right);

		const left = line.isInCompletedGroup ? "├──" : "├";
		const count = `  ${line.count} `;
		const mark = line.isOpen ? "▾ " : "▸ ";
		const labelWidth = Number(area.width) - visibleWidth(left + mark + count) - rightWidth;
		const label = blessed.helpers.escape(clipTitle(line.label, labelWidth));
		const text = isSelected
			? `{inverse}{bold}${mark}${label}${count}{/}`
			: `${mark}{bold}${label}{/bold}${tuiFg(count, theme.muted)}`;
		const rule = border("─".repeat(Number(area.width)));
		drawPart(border(left) + text + rule, { left: 0 }, "100%");
		drawPart(right, { right: 0 }, rightWidth);
	};

	// Drawing right before the screen is rendered makes the rows fit every size of the board.
	area.on("prerender", () => {
		for (const child of [...(area.children ?? [])]) child.destroy();
		if (area.hidden) return;
		scrollToSelection();
		frames = content.columns.map(drawColumn);
		for (const { row, line } of shownRows) {
			const laneRow = rows[row];
			if (laneRow?.kind === "line") drawLaneLine(laneRow, line + 1, hasKeys && row === place.row);
		}
	});

	const takeKeys = () => {
		hasKeys = true;
		area.focus();
	};

	// The mouse

	area.on("click", (mouse: MouseEventData) => {
		if (!canUseMouse()) return;
		takeKeys();
		const clickedLine = mouse.y - Number(area.atop) - 1;
		const row = shownRows.find(({ line, height }) => clickedLine >= line && clickedLine < line + height)?.row ?? -1;
		const laneRow = rows[row];
		const column = frames.findLastIndex((frame) => mouse.x >= Number(frame.aleft));
		if (isMoving()) {
			onSelect();
			const position = positionOf({ row, column });
			if (position) onMoveClick(position, getTask({ row, column }));
			return;
		}
		if (laneRow?.kind === "line") {
			select({ row, column: upDownColumn });
			toggleSelectedLine();
			return;
		}
		const task = getTask({ row, column });
		if (task) select({ row, column });
		onSelect();
		if (task) onTaskClick(task);
	});
	const onWheel = (direction: -1 | 1) => () => {
		if (!canUseMouse()) return;
		takeKeys();
		if (isMoving()) {
			onSelect();
			onMoveWheel(direction);
			return;
		}
		// Two stops, like the lists of the other views.
		selectStop(getStops().selected + 2 * direction);
	};
	area.on("wheelup", onWheel(-1));
	area.on("wheeldown", onWheel(1));

	return {
		box: area,
		update(next, taskId) {
			if (next.filterKey !== content.filterKey) visit = forgetFilterFolds(visit);
			content = next;
			rebuildRows(taskId);
		},
		getSelectedTask,
		getSelectedPosition: () => (getSelectedTask() ? positionOf(place) : undefined),
		getSelectedLine,
		getLastSelectedTaskId: () => lastSelectedTaskId,
		laneKeyOf,
		isLaneOpen: ({ key }) => listOpenLanes(rows).some((lane) => lane.key === key),
		findOpenLaneBeside({ key }, direction) {
			const lanes = listOpenLanes(rows);
			return lanes[lanes.findIndex((lane) => lane.key === key) + direction];
		},
		toggleSelectedLine,
		getStops,
		selectStop,
		selectPage(direction) {
			const { stops, selected } = getStops();
			const withinOneScreen = stops.filter(({ row }) => Math.abs(row - place.row) < shownRows.length);
			const farthest = withinOneScreen.at(direction === 1 ? -1 : 0);
			const target = farthest ? stops.indexOf(farthest) : selected;
			// The next stop can be more than one screen away, below the tasks of a longer column.
			selectStop(target === selected ? selected + direction : target);
		},
		selectBeside(direction) {
			select(findTaskBeside(rows, place, direction));
			onSelect();
		},
		focus(taskId) {
			if (taskId) select(findTask(rows, taskId));
			takeKeys();
			onSelect();
		},
		blur() {
			hasKeys = false;
		},
	};
}
