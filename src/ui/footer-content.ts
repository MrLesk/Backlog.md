import { stripBlessedTags, visibleWidth } from "neo-neo-bblessed";

/**
 * Footer shortcut hints for the two task views.
 *
 * Letters are uppercase key indicators, not Shift chords: `[T]` means "press the T key".
 * The bound key is the lowercase letter (some actions also bind an explicit `S-` variant,
 * which is how Shift+letter is delivered).
 */
interface TaskFooterOptions {
	hasRepoSwitcher: boolean;
	hasSelection: boolean;
}

export function getBoardFooterContent(options: TaskFooterOptions & { hasStats: boolean }): string {
	const repoPart = options.hasRepoSwitcher ? " | {cyan-fg}[R]{/}Project" : "";
	const statsPart = options.hasStats ? " | {cyan-fg}[S]{/}Stats" : "";
	const taskActions = options.hasSelection
		? " | {cyan-fg}[Enter]{/}Details | {cyan-fg}[E]{/}Edit | {cyan-fg}[M]{/}Move | {cyan-fg}[A]{/}Archive | {cyan-fg}[Y]{/}Yank"
		: "";
	return ` {cyan-fg}[Tab]{/}View${repoPart}${statsPart} | {cyan-fg}[N]{/}New | {cyan-fg}[V]{/}Flow | {cyan-fg}[/]{/}Search | {cyan-fg}[T/P/I/F/U]{/}Filter | {cyan-fg}[←→/↑↓]{/}Nav${taskActions} | {cyan-fg}[?]{/}Help | {cyan-fg}[q]{/}Quit`;
}

export function getTaskListFooterContent(options: TaskFooterOptions): string {
	const repoPart = options.hasRepoSwitcher ? " | {cyan-fg}[R]{/}Project" : "";
	const taskActions = options.hasSelection
		? " | {cyan-fg}[W]{/}Questions | {cyan-fg}[↑↓]{/}Nav | {cyan-fg}[E]{/}Edit | {cyan-fg}[A]{/}Archive | {cyan-fg}[Y]{/}Yank"
		: " | {cyan-fg}[N]{/}New";
	return ` {cyan-fg}[Tab]{/}View${repoPart} | {cyan-fg}[V]{/}Flow | {cyan-fg}[/]{/}Search | {cyan-fg}[S/T/P/I/L]{/}Filter | {cyan-fg}[U]{/}Needs feedback${taskActions} | {cyan-fg}[?]{/}Help | {cyan-fg}[q]{/}Quit`;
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

export function formatFooterContent(content: string, terminalWidth: number): { content: string; height: number } {
	const segments = content.trim().split(/\s+\|\s+/);
	const indent = content.startsWith(" ") ? " " : "";
	const lines: string[] = [];
	let line = "";
	for (const segment of segments) {
		const candidate = line ? `${line} | ${segment}` : indent + segment;
		if (line && visibleWidth(candidate) > terminalWidth - 1) {
			lines.push(line);
			line = indent + segment;
		} else {
			line = candidate;
		}
	}
	lines.push(line);
	return { content: lines.join("\n"), height: lines.length };
}
