/** The columns of the Kanban of a workspace without milestone lanes. Every column scrolls on its own. */

import {
	type BoardColumn,
	columnBounds,
	createBoardColumn,
	fitColumns,
	type ShownColumns,
} from "../components/board-column.ts";
import type { BoardView } from "../components/board-lanes.ts";
import { formatProjectHeading } from "../task-row.ts";
import type { BoxInterface, ElementInterface } from "../tui.ts";
import {
	CARD_HEIGHT,
	type Card,
	type CardColumn,
	cardId,
	createCardFormatter,
	MIN_COLUMN_WIDTH,
	projectHeadingGroups,
} from "./workspace-board-cards.ts";

/** Column rows alternate between project headings and the cards under each heading. */
interface ColumnRows {
	/** The text of every row. */
	texts: string[];
	/** The rows that are project names. */
	headingRows: Set<number>;
	/** The row of every card, in the order of the cards. */
	cardRows: number[];
}

/** A column on the screen. */
interface DrawnColumn {
	column: BoardColumn;
	cardRows: number[];
}

export interface CardColumnsContent {
	columns: CardColumn[];
	/** Changes with the search and filters. */
	filterKey: string;
}

export interface CardColumnsView extends BoardView<Card> {
	/** Shows new content. Selects the card with this ID, or keeps the selection. */
	update(content: CardColumnsContent, selectedId?: string): void;
	getShownColumns(): ShownColumns;
	/** Takes the columns off the screen. The next update draws them again. */
	clear(): void;
}

/** The one place that decides which row a card has. Clicks, the wheel and the selection use its `cardRows`. */
function formatRows(cards: Card[], width: number): ColumnRows {
	const texts: string[] = [];
	const headingRows = new Set<number>();
	const cardRows: number[] = [];
	const formatCard = createCardFormatter(cards, width);
	for (const group of projectHeadingGroups(cards)) {
		headingRows.add(texts.length);
		// A row has as many lines as a card, so a blank line stands above the name.
		texts.push(`\n${formatProjectHeading(group.projectName, width)}`);
		for (const card of group.cards) {
			cardRows.push(texts.length);
			texts.push(formatCard(card));
		}
	}
	return { texts, headingRows, cardRows };
}

/** The place of a card in new columns, after its task moved or other tasks came and went. */
function findCard(columns: CardColumn[], id: string): { column: number; card: number } | undefined {
	for (const [column, { cards }] of columns.entries()) {
		const card = cards.findIndex((candidate) => cardId(candidate) === id);
		if (card !== -1) return { column, card };
	}
	return undefined;
}

/** The column with tasks that is closest to a column, or that column itself when no column has tasks. */
function closestColumnWithCards(columns: CardColumn[], from: number): number {
	const candidates = [...columns.keys()].filter((column) => columns[column]?.cards.length);
	return candidates.sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0] ?? from;
}

export function createCardColumnsView(options: {
	parent: BoxInterface;
	/** The mouse does nothing while a popup is open. */
	canUseMouse: () => boolean;
	/** Called after the keys or the mouse selected something. */
	onSelect: () => void;
	onCardClick: (card: Card) => void;
}): CardColumnsView {
	const { parent, canUseMouse, onSelect, onCardClick } = options;

	let columns: CardColumn[] = [];
	let filterKey = "";
	let hasKeys = false;

	// The selection is a column and a place in its cards, so a project name can never be selected.
	let selectedColumn = 0;
	let selectedCard = 0;
	const getSelectedCard = () => columns[selectedColumn]?.cards[selectedCard];

	// The columns on the screen: `drawn[0]` is `columns[shown.first]`.
	let shown: ShownColumns = { first: 0, count: 0 };
	let drawn: DrawnColumn[] = [];

	const setSelection = (column: number, card: number) => {
		selectedColumn = Math.max(0, Math.min(column, columns.length - 1));
		selectedCard = Math.max(0, Math.min(card, (columns[selectedColumn]?.cards.length ?? 0) - 1));
	};

	const select = (column: number, card: number) => {
		setSelection(column, card);
		if (selectedColumn < shown.first || selectedColumn >= shown.first + shown.count) drawColumns();
		showSelection();
		onSelect();
	};

	/** Draws the columns that fit, among them the selected one. */
	const drawColumns = () => {
		const boardWidth = Number(parent.width);
		const next = fitColumns(shown, {
			boardWidth,
			minColumnWidth: MIN_COLUMN_WIDTH,
			columnCount: columns.length,
			selected: selectedColumn,
		});
		// The same columns stay in place, so a live update does not scroll them.
		if (next.first !== shown.first || next.count !== drawn.length) {
			clear();
			for (let place = 0; place < next.count; place++) {
				const { left, width } = columnBounds(place, next.count, boardWidth);
				drawn.push(createColumn(next.first + place, left, width));
			}
		}
		shown = next;
		for (const [place, drawnColumn] of drawn.entries()) {
			const content = columns[shown.first + place];
			if (!content) continue;
			const { column } = drawnColumn;
			const { texts, headingRows, cardRows } = formatRows(content.cards, Number(column.list.width));
			column.setRows(texts, headingRows);
			column.setTitle(content.title, content.cards.length, content.completed);
			drawnColumn.cardRows = cardRows;
		}
	};

	const clear = () => {
		for (const { column } of drawn) column.box.destroy();
		drawn = [];
	};

	const createColumn = (index: number, left: number, width: number): DrawnColumn => {
		// The first row is the name of a project, which starts with a blank line.
		const column = createBoardColumn({ parent, left, width, rowHeight: CARD_HEIGHT, topPadding: 0 });
		const drawnColumn: DrawnColumn = { column, cardRows: [] };

		column.box.on("element click", (element: ElementInterface) => {
			if (!canUseMouse()) return;
			const clicked = drawnColumn.cardRows.findIndex((row) => column.list.items[row] === element);
			takeKeys();
			select(index, clicked === -1 ? selectedCard : clicked);
			const card = columns[index]?.cards[clicked];
			if (card) onCardClick(card);
		});

		// The list has already moved its own selection, maybe to the name of a project. Go on to the next card.
		const listRow = () => column.list.selected ?? 0;
		column.box.on("element wheelup", () => {
			if (!canUseMouse()) return;
			const previous = drawnColumn.cardRows.findLastIndex((row) => row <= listRow());
			select(index, previous);
		});
		column.box.on("element wheeldown", () => {
			if (!canUseMouse()) return;
			const next = drawnColumn.cardRows.findIndex((row) => row >= listRow());
			select(index, next === -1 ? drawnColumn.cardRows.length - 1 : next);
		});
		return drawnColumn;
	};

	const showSelection = () => {
		for (const [place, { column, cardRows }] of drawn.entries()) {
			const isSelected = shown.first + place === selectedColumn;
			const row = isSelected ? cardRows[selectedCard] : undefined;
			if (row !== undefined) column.list.select(row);
			column.setActive(isSelected && hasKeys);
		}
	};

	const takeKeys = () => {
		hasKeys = true;
		parent.focus();
	};

	return {
		update(content, selectedId) {
			const card = getSelectedCard();
			const wasInEmptyColumn = columns.length > 0 && !card;
			const isNewFilter = content.filterKey !== filterKey;
			({ columns, filterKey } = content);

			const wantedId = selectedId ?? (card && cardId(card));
			const found = wantedId === undefined ? undefined : findCard(columns, wantedId);
			if (found) {
				setSelection(found.column, found.card);
			} else {
				// When the selected task is gone, the one that takes its place is selected.
				const column =
					wasInEmptyColumn && !isNewFilter ? selectedColumn : closestColumnWithCards(columns, selectedColumn);
				setSelection(column, isNewFilter ? 0 : selectedCard);
			}
			// After the filters changed, every column starts at its first match.
			if (isNewFilter) clear();
			drawColumns();
			showSelection();
		},
		clear,
		getShownColumns: () => shown,
		getSelectedCard,
		getStops: () => ({ selected: selectedCard, total: columns[selectedColumn]?.cards.length ?? 0 }),
		selectStop: (index) => select(selectedColumn, index),
		selectPage(direction) {
			const pageSize = drawn[selectedColumn - shown.first]?.column.pageSize() ?? 0;
			select(selectedColumn, selectedCard + direction * pageSize);
		},
		selectBeside: (direction) => select(selectedColumn + direction, selectedCard),
		focus() {
			takeKeys();
			showSelection();
			onSelect();
		},
		blur() {
			hasKeys = false;
			showSelection();
		},
	};
}
