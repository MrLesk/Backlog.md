/**
 * The Kanban with milestone lanes. The Kanban of a project (board.ts) and the Kanban of a workspace
 * (views/workspace-board-view.ts) show it in place of their columns while the lanes are on.
 *
 * The rows and the ways through them are in lane-rows.ts. Which lanes are open is decided in core/milestone-lanes.ts.
 * This file keeps the selected place in the rows and draws the rows that fit on the screen. The board that uses it
 * decides which lanes there are, which cards stand in them and how a card is written.
 */

import blessed, { box, visibleWidth } from "neo-neo-bblessed";
import {
	arrangeLanes,
	COMPLETED_GROUP_KEY,
	followLanes,
	forgetFilterFolds,
	type MilestoneLane,
	NEW_LANE_VISIT,
	setLaneOpen,
} from "../../core/milestone-lanes.ts";
import { fitMilestoneTitle, type ProjectNames } from "../milestone-title.ts";
import { formatProjectHeading } from "../task-row.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { BoxInterface, ElementInterface, MouseEventData } from "../tui.ts";
import { stripBlessedFgTags } from "../utils/strip-tags.ts";
import {
	columnBounds,
	createColumnFrame,
	fitColumns,
	type ShownColumns,
	selectedRowStyle,
	setColumnTitle,
} from "./board-column.ts";
import {
	buildLaneRows,
	type CardGroup,
	findCard,
	findCardBeside,
	getCard,
	type LaneLine,
	type LaneRow,
	listOpenLanes,
	listStops,
	type Place,
} from "./lane-rows.ts";

const PROGRESS_BAR_WIDTH = 10;

/**
 * What the keys of a Kanban act on. A board offers it twice, for its columns and for its lanes, so each key is bound
 * once and works in both.
 */
export interface BoardView<Card> {
	/** There is none in an empty column and on a lane line. */
	getSelectedCard(): Card | undefined;
	/** The places where Up and Down stop. */
	getStops(): { selected: number; total: number };
	/** An index outside of the stops selects the first or last one. */
	selectStop(index: number): void;
	/** For PageUp and PageDown. */
	selectPage(direction: -1 | 1): void;
	/** For Left and Right. */
	selectBeside(direction: -1 | 1): void;
	/** Gives the keys to the board. */
	focus(): void;
	/** Hides the selection while the filters have the keys. */
	blur(): void;
}

/** Where a task stands on the Kanban of a project, or where a move puts it. */
export interface TaskPosition {
	/** The column. */
	readonly status: string;
	/** Missing without milestone lanes. */
	readonly lane?: MilestoneLane;
	/** Counts the tasks of the column, or only those of the lane in that column. */
	readonly index: number;
}

/** A move of cards that is going on. It takes the mouse. */
export interface LaneMove<Card> {
	/** The cards that the board marks. */
	ids: ReadonlySet<string>;
	/** A click on a card or an empty cell. A click on a lane line does nothing during a move. */
	onClick: (position: TaskPosition, card: Card | undefined) => void;
	onWheel: (direction: -1 | 1) => void;
}

export interface LaneBoardColumn<Card> {
	/** The status of the column, or the joined statuses of several projects. */
	title: string;
	/** Whether its tasks are finished. */
	completed: boolean;
	/** The number after the title. */
	cardCount: number;
	/** The cards that match the search and filters, by lane key. */
	lanes: ReadonlyMap<string, CardGroup<Card>[]>;
	/** Returns how the column writes a card as tagged text of this width. */
	createFormatter: (width: number) => (card: Card, isMoving: boolean) => string;
}

export interface LaneBoardContent<Card> {
	/** All lanes that have tasks, from top to bottom, also during a search or filter. */
	lanes: MilestoneLane[];
	/** How many tasks of a lane match the search and filters. The board hides a lane without any. */
	countVisible: (laneKey: string) => number;
	/** The project to name after the title of a milestone, on a board with the milestones of several projects. */
	projectOf?: (milestoneId: string) => ProjectNames | undefined;
	columns: LaneBoardColumn<Card>[];
	/** Changes with the search and filters. Empty without them. */
	filterKey: string;
	/** Whether the filters ask for one milestone. */
	focusMilestone: boolean;
	/** The number of lines of a card. */
	cardHeight: number;
	/** Missing on a board that only reads, and while no move is going on. */
	move?: LaneMove<Card>;
}

export interface LaneBoard<Card> extends BoardView<Card> {
	/** Hidden until the board that uses it turns the lanes on. */
	readonly box: BoxInterface;
	/** Shows new content. Selects the card with this ID, or keeps the selection. */
	update(content: LaneBoardContent<Card>, cardId?: string): void;
	getSelectedLine(): LaneLine | undefined;
	/** Opens or folds the selected lane line. Returns false when a card is selected. */
	toggleSelectedLine(): boolean;
	/** The card to select when the lanes are turned off, also while a lane line is selected. */
	getLastSelectedCardId(): string | undefined;
	getShownColumns(): ShownColumns;
	/** Gives the keys to the board. Selects the card with this ID if the board shows it. */
	focus(cardId?: string): void;
	/** The position of the selected card, from which a move starts. */
	getSelectedPosition(): TaskPosition | undefined;
	/** Whether the board shows the cards of a lane. */
	isLaneOpen(lane: MilestoneLane): boolean;
	/** The next open lane above or below an open lane. */
	findOpenLaneBeside(lane: MilestoneLane, direction: -1 | 1): MilestoneLane | undefined;
}

export function createLaneBoard<Card>(options: {
	parent: ElementInterface;
	/** Identifies a card on the whole board. */
	idOf: (card: Card) => string;
	/** When not all columns fit at this width, the board shows as many as do. Without it, it always shows all of them. */
	minColumnWidth?: number;
	/** The mouse does nothing while a popup is open. */
	canUseMouse: () => boolean;
	/** Called after the keys or the mouse selected something. */
	onSelect: () => void;
	onCardClick: (card: Card) => void;
}): LaneBoard<Card> {
	const { idOf, minColumnWidth = 1, canUseMouse, onSelect, onCardClick } = options;

	let content: LaneBoardContent<Card> = {
		lanes: [],
		countVisible: () => 0,
		columns: [],
		filterKey: "",
		focusMilestone: false,
		cardHeight: 1,
	};
	let visit = NEW_LANE_VISIT;
	let rows: LaneRow<Card>[] = [];
	let place: Place = { row: 0, column: 0 };
	/** Up and Down go on in this column, also after a lane without a task there. */
	let upDownColumn = 0;
	/** The last selected card and its lane. It stays while a lane line is selected. */
	let lastSelected: { cardId: string; laneKey?: string } | undefined;
	let hasKeys = false;

	/** The rows on the screen. The first line below the column titles has the number 0. */
	let shownRows: { row: number; line: number; height: number }[] = [];
	let shownColumns: ShownColumns = { first: 0, count: 0 };
	/** The frames of the columns on the screen. */
	let frames: BoxInterface[] = [];

	const area = box({
		parent: options.parent,
		width: "100%",
		height: "100%",
		hidden: true,
		mouse: true,
		style: { bg: "default" },
	}) as BoxInterface;

	// The selection

	const getSelectedCard = () => getCard(rows, place);
	/** There is none on a lane line. */
	const positionOf = ({ row, column }: Place): TaskPosition | undefined => {
		const laneRow = rows[row];
		const status = content.columns[column]?.title;
		if (laneRow?.kind !== "cells" || status === undefined) return undefined;
		return { status, lane: laneRow.lane, index: laneRow.index };
	};
	const getSelectedLine = () => {
		const row = rows[place.row];
		return row?.kind === "line" ? row : undefined;
	};
	/** Up and Down go on from the selected column, unless they made the selection themselves and keep their own. */
	const select = (next: Place | undefined, nextUpDownColumn = next?.column) => {
		place = next ?? place;
		upDownColumn = nextUpDownColumn ?? upDownColumn;
		const card = getSelectedCard();
		const row = rows[place.row];
		if (card && row?.kind === "cells") lastSelected = { cardId: idOf(card), laneKey: row.lane.key };
	};
	const findPlaceOf = (cardId: string, laneKey?: string) => findCard(rows, (card) => idOf(card) === cardId, laneKey);
	const findLine = (key: string): Place | undefined => {
		const row = rows.findIndex((candidate) => candidate.kind === "line" && candidate.key === key);
		return row === -1 ? undefined : { row, column: Math.min(upDownColumn, content.columns.length - 1) };
	};

	/** The line of the folded lane that hides a card, or of the completed group when that is folded. */
	const findFoldedLineOf = (cardId: string): Place | undefined => {
		const lane = content.lanes.find(({ key }) =>
			content.columns.some(({ lanes }) =>
				lanes.get(key)?.some(({ cards }) => cards.some((card) => idOf(card) === cardId)),
			),
		);
		return lane && (findLine(lane.key) ?? findLine(COMPLETED_GROUP_KEY));
	};

	/** The card closest to the selected place, or the closest lane line when all lanes are folded. */
	const findClosestStop = (): Place | undefined => {
		const stops = listStops(rows, Math.min(upDownColumn, content.columns.length - 1));
		const cardStops = stops.filter(({ row }) => rows[row]?.kind === "cells");
		const candidates = cardStops.length > 0 ? cardStops : stops;
		return candidates.sort((a, b) => Math.abs(a.row - place.row) - Math.abs(b.row - place.row))[0];
	};

	/** Builds the rows again and selects the card with this ID, or the same card or lane line as before. */
	const rebuildRows = (cardId?: string) => {
		const selectedLine = getSelectedLine();
		const { lanes, countVisible, projectOf, columns, filterKey, focusMilestone } = content;
		visit = followLanes(visit, lanes);
		const arrangement = arrangeLanes(lanes, visit, {
			countVisible,
			isFiltering: filterKey !== "",
			focusMilestone,
		});
		rows = buildLaneRows(
			arrangement,
			columns.map((column) => column.lanes),
			projectOf,
		);

		const sameLine = selectedLine && !cardId ? findLine(selectedLine.key) : undefined;
		if (cardId) lastSelected = { cardId, laneKey: lastSelected?.laneKey };
		const sameCard = lastSelected
			? (findPlaceOf(lastSelected.cardId, lastSelected.laneKey) ?? findFoldedLineOf(lastSelected.cardId))
			: undefined;
		select(sameLine ?? sameCard ?? findClosestStop());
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

	const rowHeight = (row: number) => {
		const laneRow = rows[row];
		if (laneRow?.kind !== "cells") return 1;
		// The first row of a lane has project names in all its columns or in none. They stand directly below the lane line.
		const hasProjectNames = laneRow.cells.some((cell) => cell?.kind === "project");
		return laneRow.index === 0 && hasProjectNames ? 1 : content.cardHeight;
	};

	const getShownColumns = () => {
		shownColumns = fitColumns(shownColumns, {
			boardWidth: Number(area.width),
			minColumnWidth,
			columnCount: content.columns.length,
			selected: place.column,
		});
		return shownColumns;
	};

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
		// The first card of a project comes with the name of the project, and the first one of a lane with the lane line.
		let top = place.row;
		if (getSelectedCard() !== undefined) {
			const rowAbove = rows[top - 1];
			if (rowAbove?.kind === "cells" && rowAbove.cells[place.column]?.kind === "project") top -= 1;
			if (rows[top - 1]?.kind === "line") top -= 1;
		}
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

	const drawColumn = (column: LaneBoardColumn<Card>, index: number) => {
		const { move } = content;
		const active = hasKeys && index === place.column && getSelectedCard() !== undefined;
		const { first, count } = shownColumns;
		const { left, width: frameWidth } = columnBounds(index - first, count, Number(area.width));
		const frame = createColumnFrame({ parent: area, left, width: frameWidth, mouse: false, active });
		setColumnTitle(frame, column.title, column.cardCount, column.completed);

		const width = frameWidth - 4; // The border and one empty cell on each side.
		const formatCard = column.createFormatter(width);
		for (const { row, line, height } of shownRows) {
			const laneRow = rows[row];
			const cell = laneRow?.kind === "cells" ? laneRow.cells[index] : undefined;
			if (!cell) continue;
			const text =
				cell.kind === "card"
					? formatCard(cell.card, move?.ids.has(idOf(cell.card)) ?? false)
					: "\n".repeat(rowHeight(row) - 1) + formatProjectHeading(cell.name, width);
			const isSelected = active && row === place.row;
			box({
				parent: frame,
				top: line,
				left: 1,
				width,
				height,
				tags: true,
				// The selection inverts the card, so the card must not bring its own colors.
				content: isSelected ? stripBlessedFgTags(text) : text,
				style: { bg: "default", ...(isSelected ? selectedRowStyle(move !== undefined) : {}) },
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
		const fitted = fitMilestoneTitle(line.label, line.project, labelWidth);
		const label = blessed.helpers.escape(fitted.title);
		const project = blessed.helpers.escape(fitted.project);
		const text = isSelected
			? `{inverse}{bold}${mark}${label}${project}${count}{/}`
			: `${mark}{bold}${label}{/bold}${tuiFg(project, theme.accentText)}${tuiFg(count, theme.muted)}`;
		const rule = border("─".repeat(Number(area.width)));
		drawPart(border(left) + text + rule, { left: 0 }, "100%");
		drawPart(right, { right: 0 }, rightWidth);
	};

	// Drawing right before the screen is rendered makes the rows fit every size of the board.
	area.on("prerender", () => {
		for (const child of [...(area.children ?? [])]) child.destroy();
		if (area.hidden) return;
		scrollToSelection();
		const { first, count } = getShownColumns();
		frames = content.columns.slice(first, first + count).map((column, index) => drawColumn(column, first + index));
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
		const column = shownColumns.first + frames.findLastIndex((frame) => mouse.x >= Number(frame.aleft));
		const card = getCard(rows, { row, column });
		if (content.move) {
			onSelect();
			const position = positionOf({ row, column });
			if (position) content.move.onClick(position, card);
			return;
		}
		if (laneRow?.kind === "line") {
			select({ row, column: upDownColumn });
			toggleSelectedLine();
			return;
		}
		if (card) select({ row, column });
		onSelect();
		if (card) onCardClick(card);
	});
	const onWheel = (direction: -1 | 1) => () => {
		if (!canUseMouse()) return;
		takeKeys();
		if (content.move) {
			onSelect();
			content.move.onWheel(direction);
			return;
		}
		// Two stops, like the lists of the other views.
		selectStop(getStops().selected + 2 * direction);
	};
	area.on("wheelup", onWheel(-1));
	area.on("wheeldown", onWheel(1));

	return {
		box: area,
		update(next, cardId) {
			if (next.filterKey !== content.filterKey) visit = forgetFilterFolds(visit);
			content = next;
			rebuildRows(cardId);
		},
		getSelectedCard,
		getSelectedPosition: () => (getSelectedCard() ? positionOf(place) : undefined),
		getSelectedLine,
		getLastSelectedCardId: () => lastSelected?.cardId,
		getShownColumns,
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
			// The next stop can be more than one screen away, below the cards of a longer column.
			selectStop(target === selected ? selected + direction : target);
		},
		selectBeside(direction) {
			select(findCardBeside(rows, place, direction));
			onSelect();
		},
		focus(cardId) {
			if (cardId) select(findPlaceOf(cardId, lastSelected?.laneKey));
			takeKeys();
			onSelect();
		},
		blur() {
			hasKeys = false;
		},
	};
}
