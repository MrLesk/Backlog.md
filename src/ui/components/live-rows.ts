import type { ElementInterface, ListInterface } from "../tui.ts";

/** A row of a list. */
export interface LiveRow<Value> {
	/** Tagged text of one line. */
	text: string;
	/** What the row stands for. A heading or a message stands for nothing, so it cannot be selected. */
	value?: Value;
}

export interface LiveRows<Value> {
	/** Replaces the rows and keeps the selection. When its value is gone, the one that takes its place is selected. */
	show(rows: LiveRow<Value>[]): void;
	selectFirst(): void;
	selected(): Value | undefined;
	/** What an item of the list stands for, for example the one that was clicked. */
	valueOf(item: ElementInterface): Value | undefined;
}

interface LiveRowsOptions<Value> {
	isSame: (a: Value, b: Value) => boolean;
	/** The person selected another row with a key, a click or the wheel. */
	onSelect?: () => void;
}

/**
 * The rows of a list that can change while the person uses it. Blessed selects by row number and by text. This selects
 * by what a row stands for, so the selection and the scroll position stay when rows come and go.
 */
export function createLiveRows<Value>(
	list: ListInterface,
	{ isSame, onSelect }: LiveRowsOptions<Value>,
): LiveRows<Value> {
	let rows: LiveRow<Value>[] = [];
	let selectedRow = 0;
	let isChangingList = false;

	/** The row to select when `row` was asked for: the closest one with a value, first in the direction of the move. */
	const closestRow = (row: number, isMovingUp = false) => {
		const above = rows.findLastIndex(({ value }, index) => index <= row && value !== undefined);
		const below = rows.findIndex(({ value }, index) => index >= row && value !== undefined);
		const [first, second] = isMovingUp ? [above, below] : [below, above];
		return Math.max(0, first === -1 ? second : first);
	};

	const select = (row: number) => {
		selectedRow = row;
		isChangingList = true;
		list.select(row);
		isChangingList = false;
	};

	list.on("select item", (_item: ElementInterface, row: number) => {
		if (isChangingList) return;
		const previousRow = selectedRow;
		select(closestRow(row, row < previousRow));
		if (selectedRow !== previousRow) onSelect?.();
	});

	// Blessed scrolls to the first row when the rows are replaced, so the scroll position is kept here.
	let firstVisible = 0;
	list.on("prerender", () => {
		const height = Math.max(1, Number(list.height));
		// The heading above the selected row stays in view.
		const hasHeading = selectedRow > 0 && rows[selectedRow - 1]?.value === undefined;
		const top = hasHeading ? selectedRow - 1 : selectedRow;
		firstVisible = Math.max(0, Math.min(firstVisible, top, rows.length - height));
		firstVisible = Math.max(firstVisible, selectedRow - height + 1);
		list.childBase = firstVisible;
	});

	return {
		show(nextRows) {
			const previous = rows[selectedRow]?.value;
			rows = nextRows;
			isChangingList = true;
			list.setItems(rows.map(({ text }) => text));
			isChangingList = false;
			// Blessed keeps drawing the old rows after the last new one. Hide them until they are used again.
			for (const [row, item] of list.items.entries()) item.hidden = row >= rows.length;
			const sameRow = rows.findIndex(
				({ value }) => value !== undefined && previous !== undefined && isSame(value, previous),
			);
			select(sameRow === -1 ? closestRow(selectedRow) : sameRow);
		},
		selectFirst: () => select(closestRow(0)),
		selected: () => rows[selectedRow]?.value,
		valueOf: (item) => rows[list.items.indexOf(item)]?.value,
	};
}
