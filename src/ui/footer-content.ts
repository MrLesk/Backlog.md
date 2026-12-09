import { stripBlessedTags, visibleWidth } from "neo-neo-bblessed";

/**
 * Footer shortcut hints for the two task views.
 *
 * Letters are uppercase key indicators, not Shift chords: `[T]` means "press the T key".
 * The bound key is the lowercase letter (some actions also bind an explicit `S-` variant,
 * which is how Shift+letter is delivered). Filter letters are listed in the same order the
 * filter header renders its controls (status, type, priority, milestone, labels).
 */
export function getBoardFooterContent(
	options: { hasRepoSwitcher?: boolean; hasStats?: boolean; tabHint?: string } = {},
): string {
	const tabLabel = options.tabHint ?? "View";
	const repoPart = options.hasRepoSwitcher ? " | {cyan-fg}[R]{/} Project" : "";
	const statsPart = options.hasStats ? " | {cyan-fg}[S]{/} Stats" : "";
	return ` {cyan-fg}[Tab]{/} ${tabLabel}${repoPart}${statsPart} | {cyan-fg}[N]{/} New | {cyan-fg}[/]{/} Search | {cyan-fg}[T/P/I/F/U]{/} Filter | {cyan-fg}[←→/↑↓]{/} Nav | {cyan-fg}[Enter]{/} Details | {cyan-fg}[E/M/A]{/} Edit/Move/Arch | {cyan-fg}[Y]{/} Yank | {cyan-fg}[?]{/} Help | {cyan-fg}[q]{/} Quit`;
}

export function getTaskListFooterContent(options: { hasRepoSwitcher?: boolean; tabHint?: string } = {}): string {
	const tabLabel = options.tabHint ?? "View";
	const repoPart = options.hasRepoSwitcher ? " | {cyan-fg}[R]{/} Project" : "";
	return ` {cyan-fg}[Tab]{/} ${tabLabel}${repoPart} | {cyan-fg}[/]{/} Search | {cyan-fg}[S/T/P/I/L]{/} Filter | {cyan-fg}[U]{/} Needs feedback | {cyan-fg}[W]{/} Questions | {cyan-fg}[↑↓]{/} Nav | {cyan-fg}[E/A]{/} Edit/Arch | {cyan-fg}[Y]{/} Yank | {cyan-fg}[?]{/} Help | {cyan-fg}[q]{/} Quit`;
}

export interface FooterHitZone {
	row: number;
	startCol: number;
	endCol: number;
	keyToken: string;
	segment: string;
}

function appendSegmentZones(zones: FooterHitZone[], row: number, col: number, segWidth: number, plain: string): void {
	const bracketMatch = /\[([^\]]+)\]/.exec(plain);
	if (!bracketMatch?.[1]) return;
	const subKeys = bracketMatch[1]
		.split("/")
		.map((k) => k.trim())
		.filter((k) => k.length > 0);
	if (subKeys.length <= 1) {
		zones.push({
			row,
			startCol: col,
			endCol: col + segWidth,
			keyToken: subKeys[0] ?? bracketMatch[1],
			segment: plain,
		});
		return;
	}
	for (let kIdx = 0; kIdx < subKeys.length; kIdx += 1) {
		const subStart = col + Math.floor((kIdx * segWidth) / subKeys.length);
		const subEnd =
			kIdx === subKeys.length - 1 ? col + segWidth : col + Math.floor(((kIdx + 1) * segWidth) / subKeys.length);
		zones.push({
			row,
			startCol: subStart,
			endCol: Math.max(subStart + 1, subEnd),
			keyToken: subKeys[kIdx] ?? "",
			segment: plain,
		});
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

function visibleLength(value: string): number {
	return visibleWidth(value);
}

function joinSegments(segments: string[], leadingSpace: boolean): string {
	const joined = segments.join(" | ");
	return leadingSpace ? ` ${joined}` : joined;
}

export function formatFooterContent(
	content: string,
	terminalWidth: number,
): {
	content: string;
	height: 1 | 2;
} {
	const trimmed = content.trim();
	if (!trimmed) {
		return { content: "", height: 1 };
	}

	const segments = trimmed.split(/\s+\|\s+/).filter((segment) => segment.length > 0);
	if (segments.length <= 1) {
		return { content, height: 1 };
	}

	const availableWidth = Math.max(20, terminalWidth - 1);
	const leadingSpace = content.startsWith(" ");
	const singleLine = joinSegments(segments, leadingSpace);

	if (visibleLength(singleLine) <= availableWidth) {
		return { content: singleLine, height: 1 };
	}

	// Progressive wrapping: keep extending line 1 until adding the next section
	// would overflow available width, then place all remaining sections on line 2.
	let splitAt = 1;
	let firstLine = joinSegments(segments.slice(0, splitAt), leadingSpace);
	for (let index = 1; index < segments.length; index += 1) {
		const candidate = joinSegments(segments.slice(0, index + 1), leadingSpace);
		if (visibleLength(candidate) > availableWidth) {
			break;
		}
		splitAt = index + 1;
		firstLine = candidate;
	}

	if (splitAt >= segments.length) {
		return { content: firstLine, height: 1 };
	}

	const secondLine = joinSegments(segments.slice(splitAt), leadingSpace);
	return { content: `${firstLine}\n${secondLine}`, height: 2 };
}
