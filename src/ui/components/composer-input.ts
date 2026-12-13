import type { ScreenInterface, TextboxInterface } from "../tui.ts";

/** The widget's wrapped lines (`real`), the logical lines they belong to, and how many there are. */
export type CaretLines = {
	real: readonly string[];
	rtof: readonly number[];
	fakeCount: number;
	displayWidth?: (value: string) => number;
};

// Blessed inserts this zero-width marker after double-width characters while wrapping.
// It is not part of the input value, so caret calculations must ignore it.
const WIDE_CHARACTER_PLACEHOLDER = "\x03";

// An astral character such as an emoji is two UTF-16 units, and splitting them leaves an
// unpaired surrogate that renders as a replacement character and corrupts the saved task file.
const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

const visibleLineText = (value: string): string => value.replaceAll(WIDE_CHARACTER_PLACEHOLDER, "");
const codePointWidth = (value: string): number => Array.from(value).length;

function safeCodePointBoundary(value: string, index: number): number {
	const clamped = Math.min(value.length, Math.max(0, index));
	if (isLowSurrogate(value.charCodeAt(clamped)) && isHighSurrogate(value.charCodeAt(clamped - 1))) {
		return clamped - 1;
	}
	return clamped;
}

function indexAtDisplayColumn(value: string, column: number, displayWidth: (value: string) => number): number {
	const target = Math.max(0, column);
	let index = 0;
	let width = 0;
	for (const character of value) {
		const nextWidth = width + Math.max(0, displayWidth(character));
		if (target < nextWidth) return index;
		width = nextWidth;
		index += character.length;
	}
	return value.length;
}

/**
 * The input widgets report the caret as a negative offset from the end of its wrapped line
 * rather than as an index, so count everything that follows the caret to place it in the value.
 */
export function caretIndexFromCursor(value: string, cursor: { x: number; y: number }, lines: CaretLines): number {
	if (lines.real.length === 0) return value.length;
	const lastLine = lines.real.length - 1;
	const currentLine = Math.min(lastLine, Math.max(0, lastLine + cursor.y));
	const displayWidth = lines.displayWidth ?? codePointWidth;
	const currentText = visibleLineText(lines.real[currentLine] ?? "");
	const caretColumn = displayWidth(currentText) + Math.min(0, cursor.x);
	const lineIndex = indexAtDisplayColumn(currentText, caretColumn, displayWidth);
	let after = currentText.length - lineIndex;
	for (let line = currentLine + 1; line <= lastLine; line += 1) {
		after += visibleLineText(lines.real[line] ?? "").length;
	}
	// Wrapped lines share a logical line; only logical breaks add a newline character.
	after += Math.max(0, lines.fakeCount - 1 - (lines.rtof[currentLine] ?? 0));
	return safeCodePointBoundary(value, value.length - after);
}

/** Cursor offsets placing the caret at `caretIndex`; the inverse of {@link caretIndexFromCursor}. */
export function cursorFromCaretIndex(value: string, caretIndex: number, lines: CaretLines): { x: number; y: number } {
	const lastLine = lines.real.length - 1;
	if (lastLine < 0) return { x: 0, y: 0 };
	const displayWidth = lines.displayWidth ?? codePointWidth;
	const after = value.length - safeCodePointBoundary(value, caretIndex);
	let trailing = 0;
	for (let line = lastLine; line >= 0; line -= 1) {
		const lineText = visibleLineText(lines.real[line] ?? "");
		const newlines = Math.max(0, lines.fakeCount - 1 - (lines.rtof[line] ?? 0));
		const trailingCodeUnits = after - trailing - newlines;
		if (trailingCodeUnits >= 0 && trailingCodeUnits <= lineText.length) {
			return {
				x: -displayWidth(lineText.slice(lineText.length - trailingCodeUnits)),
				y: line === lastLine ? 0 : -(lastLine - line),
			};
		}
		trailing += lineText.length;
	}
	return { x: 0, y: -lastLine };
}

/** First index Backspace (one character) or Ctrl+W (one word) should remove, counting back from the caret. */
export function deletionStart(value: string, caretIndex: number, unit: "char" | "word"): number {
	if (caretIndex <= 0) return caretIndex;
	if (unit === "char") {
		const pairedBack =
			isLowSurrogate(value.charCodeAt(caretIndex - 1)) && isHighSurrogate(value.charCodeAt(caretIndex - 2));
		return caretIndex - (pairedBack ? 2 : 1);
	}
	let start = caretIndex;
	while (start > 0 && /\s/.test(value[start - 1] ?? "")) start -= 1;
	while (start > 0 && !/\s/.test(value[start - 1] ?? "")) start -= 1;
	return start;
}

/** Last index Delete should remove, counting forward from the caret. */
export function deletionEnd(value: string, caretIndex: number): number {
	if (caretIndex >= value.length) return caretIndex;
	const pairedForward =
		isHighSurrogate(value.charCodeAt(caretIndex)) && isLowSurrogate(value.charCodeAt(caretIndex + 1));
	return caretIndex + (pairedForward ? 2 : 1);
}

export type ComposerInput = TextboxInterface & {
	_listener?: (ch: string, key: { name?: string }) => void;
	_clines?: { length: number; real?: string[]; rtof?: number[]; fake?: string[] };
	getCursor?: () => { x: number; y: number };
	setCursor?: (x: number, y: number) => void;
	setScroll?: (offset: number) => void;
	strWidth?: (value: string) => number;
	_updateCursor?: () => void;
};
const readCaretLines = (input: ComposerInput, value: string): CaretLines => ({
	real: input._clines?.real ?? [value],
	rtof: input._clines?.rtof ?? [0],
	fakeCount: input._clines?.fake?.length ?? 1,
	displayWidth: input.strWidth?.bind(input),
});

/** Both composers own Tab and text edits. The widgets otherwise insert Tab and mix display widths with UTF-16 offsets. */
export function bindComposerInput(input: ComposerInput, screen: ScreenInterface, onChange?: () => void) {
	const setTextAtCaret = (value: string, caret: number) => {
		// Changing a line can invalidate the widget's current negative row offset. Park the
		// caret on the last line first, which is valid for any replacement value.
		input.setCursor?.(0, 0);
		input.setValue(value);
		onChange?.();
		const lines = readCaretLines(input, value);
		const cursor = cursorFromCaretIndex(value, caret, lines);
		input.setCursor?.(cursor.x, cursor.y);
		// setValue() scrolls to the last line while the caret is parked at (0, 0). Restore
		// the caret's line so an edit near the top of a long description stays visible.
		input.setScroll?.(Math.max(0, lines.real.length - 1 + cursor.y));
		input._updateCursor?.();
		screen.render();
	};

	const insertText = (inserted: string) => {
		const value = input.getValue();
		const cursor = input.getCursor?.() ?? { x: 0, y: 0 };
		const caret = caretIndexFromCursor(value, cursor, readCaretLines(input, value));
		setTextAtCaret(value.slice(0, caret) + inserted + value.slice(caret), caret + inserted.length);
	};

	const deleteText = (unit: "char" | "word" | "forward") => {
		const value = input.getValue();
		const cursor = input.getCursor?.() ?? { x: 0, y: 0 };
		const caret = caretIndexFromCursor(value, cursor, readCaretLines(input, value));
		const start = unit === "forward" ? caret : deletionStart(value, caret, unit);
		const end = unit === "forward" ? deletionEnd(value, caret) : caret;
		if (start >= end) return;
		setTextAtCaret(value.slice(0, start) + value.slice(end), start);
	};

	const listener = input._listener?.bind(input);
	if (!listener) return;
	input._listener = (ch, key) => {
		if (key.name === "tab" || ch === "\t" || key.name === "backspace" || key.name === "delete") return;
		if (ch && (ch.length > 1 || (ch.charCodeAt(0) > 0x1f && ch.charCodeAt(0) !== 0x7f))) {
			insertText(ch);
			return;
		}
		listener(ch, key);
	};
	input.key(["backspace"], () => {
		deleteText("char");
		return false;
	});
	input.key(["delete"], () => {
		deleteText("forward");
		return false;
	});
	input.key(["C-w"], () => {
		deleteText("word");
		return false;
	});
}
