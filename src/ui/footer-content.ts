import { stripBlessedTags, visibleWidth } from "neo-neo-bblessed";
import { type BacklogTuiTheme, getTuiTheme, tuiFg, tuiPill } from "./theme.ts";

/**
 * Footer shortcut hints for the terminal tabs.
 *
 * Letters are uppercase key indicators, not Shift chords: `[T]` means "press the T key".
 * The bound key is the lowercase letter (some actions also bind an explicit `S-` variant,
 * which is how Shift+letter is delivered).
 */
interface TaskFooterOptions {
	sortLabel: string;
	hasRepoSwitcher: boolean;
	hasSelection: boolean;
	/** The number of tasks with open questions, whatever the filters show. */
	waitingCount: number;
	isWaitingFilterOn: boolean;
}

/**
 * The hint of the U key, which shows only the tasks with open questions. It is a pill while this filter is on. When no
 * task waits and the filter is off, the key has nothing to show and the hint is empty.
 */
export function formatWaitingHint(waitingCount: number, isWaitingFilterOn: boolean): string {
	if (waitingCount === 0 && !isWaitingFilterOn) return "";
	const theme = getTuiTheme();
	const label = `${waitingCount} waiting for you`;
	if (isWaitingFilterOn) return tuiPill(`[U]${label}`, true, theme);
	return tuiFg("[U]", theme.accentText) + tuiFg(label, theme.waiting, { bold: true });
}

export function getBoardFooterContent(
	options: TaskFooterOptions & { hasStats: boolean; hasOutline?: boolean; hasLaneLine: boolean },
): string {
	const repoPart = options.hasRepoSwitcher ? " | {cyan-fg}[R]{/}Project" : "";
	const statsPart = options.hasStats ? " | {cyan-fg}[S]{/}Stats" : "";
	const outline = options.hasOutline ? " | {cyan-fg}[O]{/}Outline" : "";
	const taskActions = options.hasSelection
		? " | {cyan-fg}[Enter]{/}Details | {cyan-fg}[E]{/}Edit | {cyan-fg}[M]{/}Move | {cyan-fg}[A]{/}Archive | {cyan-fg}[Y]{/}Yank"
		: "";
	const waitingHint = formatWaitingHint(options.waitingCount, options.isWaitingFilterOn);
	const waiting = waitingHint ? ` | ${waitingHint}` : "";
	const laneActions = options.hasLaneLine ? " | {cyan-fg}[Enter]{/}Open/Fold" : "";
	return ` {cyan-fg}[Tab]{/}View${repoPart}${statsPart} | {cyan-fg}[N]{/}New | {cyan-fg}[V]{/}Flow | {cyan-fg}[G]{/}Lanes | {cyan-fg}[/]{/}Search | {cyan-fg}[Z]{/}${options.sortLabel} | {cyan-fg}[T/P/I/F]{/}Filter${waiting} | {cyan-fg}[←→/↑↓]{/}Nav${taskActions}${laneActions}${outline} | {cyan-fg}[?]{/}Help | {cyan-fg}[q]{/}Quit`;
}

export function getTaskListFooterContent(options: TaskFooterOptions): string {
	const repoPart = options.hasRepoSwitcher ? " | {cyan-fg}[R]{/}Project" : "";
	const taskActions = options.hasSelection
		? " | {cyan-fg}[W]{/}Questions | {cyan-fg}[↑↓]{/}Nav | {cyan-fg}[E]{/}Edit | {cyan-fg}[A]{/}Archive | {cyan-fg}[Y]{/}Yank"
		: " | {cyan-fg}[N]{/}New";
	const waitingHint = formatWaitingHint(options.waitingCount, options.isWaitingFilterOn);
	const waiting = waitingHint ? ` | ${waitingHint}` : "";
	return ` {cyan-fg}[Tab]{/}View${repoPart} | {cyan-fg}[V]{/}Flow | {cyan-fg}[/]{/}Search | {cyan-fg}[Z]{/}${options.sortLabel} | {cyan-fg}[S/T/P/I/L]{/}Filter${waiting}${taskActions} | {cyan-fg}[?]{/}Help | {cyan-fg}[q]{/}Quit`;
}

/**
 * The two hints that end the footer of every view whose ? and q keys the app shell handles (app-shell.ts). The Kanban
 * and Tasks of a project bind these keys themselves (bindsHelpAndQuit), and their footers above end with the same two hints.
 */
export function formatShellKeyHints(theme: BacklogTuiTheme): string {
	return `${tuiFg("[?]", theme.accentText)}Help | ${tuiFg("[q]", theme.accentText)}Quit`;
}

export interface FooterHitZone {
	row: number;
	startCol: number;
	endCol: number;
	keyToken: string;
}

function appendSegmentZones(zones: FooterHitZone[], row: number, col: number, segWidth: number, plain: string): void {
	const bracketMatch = /\[([^\]]+)\]/.exec(plain);
	if (!bracketMatch?.[1]) return;
	const shortcut = bracketMatch[1];
	const arrows = [...shortcut.matchAll(/[←→↑↓]/gu)];
	const keys = arrows.length ? arrows : [...shortcut.matchAll(/[^/]+/g)];
	if (keys.length <= 1 || shortcut === "Enter/Click" || shortcut === "Enter/Space") {
		zones.push({ row, startCol: col, endCol: col + segWidth, keyToken: keys[0]?.[0] ?? shortcut });
		return;
	}

	// A grouped hint can name unrelated actions. Each key owns its printed cells.
	const keyStart = col + visibleWidth(plain.slice(0, bracketMatch.index + 1));
	const modifier = shortcut.startsWith("Shift+") ? "Shift+" : "";
	for (const match of keys) {
		const startCol = keyStart + visibleWidth(shortcut.slice(0, match.index));
		zones.push({ row, startCol, endCol: startCol + visibleWidth(match[0]), keyToken: modifier + match[0] });
	}
}

export function parseFooterHitZones(formattedContent: string): FooterHitZone[] {
	const zones: FooterHitZone[] = [];
	const lines = formattedContent.split("\n");
	for (let row = 0; row < lines.length; row += 1) {
		const rawLine = lines[row] ?? "";
		const segments = rawLine
			.trim()
			.split(/\s+\|\s+/)
			.filter((s) => s.length > 0);
		let col = rawLine.startsWith(" ") ? 1 : 0;
		for (const seg of segments) {
			const segWidth = visibleWidth(seg);
			appendSegmentZones(zones, row, col, segWidth, stripBlessedTags(seg));
			col += segWidth + 3;
		}
	}
	return zones;
}

/**
 * Lays footer text out for the terminal width. Segments separated by " | " share a line while
 * they fit; a segment that does not fit starts a new line. A segment wider than the footer, or one
 * with line breaks, is wrapped here, so `height` counts every row and the footer box shows all of
 * it. Left to blessed, the extra rows would fall outside the box.
 */
export function formatFooterContent(content: string, terminalWidth: number): { content: string; height: number } {
	const segments = content.trim().split(/\s+\|\s+/);
	const indent = content.startsWith(" ") ? " " : "";
	const maxWidth = terminalWidth - 1;
	const lines: string[] = [];
	let line = "";
	for (const segment of segments) {
		const candidate = line ? `${line} | ${segment}` : indent + segment;
		if (line && visibleWidth(candidate) > maxWidth) {
			lines.push(line);
			line = indent + segment;
		} else {
			line = candidate;
		}
	}
	lines.push(line);
	const rows = lines.flatMap((packed) =>
		wrapTaggedLines(packed.slice(indent.length), maxWidth - indent.length).map((row) => indent + row),
	);
	return { content: rows.join("\n"), height: rows.length };
}

/**
 * Breaks tagged terminal text into rows no wider than `width`: at its line breaks, then between
 * words, and inside a word only when the word alone is wider. A part that fits stays as it is,
 * and so does every part when no column is left for text (a screen only one column wide).
 */
export function wrapTaggedLines(text: string, width: number): string[] {
	return text.split("\n").flatMap((part) => {
		if (width < 1 || visibleWidth(part) <= width) return [part];
		const rows: string[] = [];
		let row = "";
		for (const word of part.split(" ")) {
			const candidate = row ? `${row} ${word}` : word;
			if (visibleWidth(candidate) <= width) {
				row = candidate;
				continue;
			}
			if (row) rows.push(row);
			const pieces = splitWordToWidth(word, width);
			row = pieces.pop() ?? "";
			rows.push(...pieces);
		}
		rows.push(row);
		return rows;
	});
}

/** A blessed tag such as `{red-fg}` takes no columns, so a word is cut between characters, never inside a tag. */
const TAG_OR_CHARACTER = /\{[^{}]*\}|[\s\S]/gu;

function splitWordToWidth(word: string, width: number): string[] {
	const pieces: string[] = [];
	let piece = "";
	for (const token of word.match(TAG_OR_CHARACTER) ?? []) {
		if (piece && visibleWidth(piece + token) > width) {
			pieces.push(piece);
			piece = "";
		}
		piece += token;
	}
	pieces.push(piece);
	return pieces;
}
