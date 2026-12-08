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

function visibleLength(value: string): number {
	return value.replace(/\{[^{}]+\}/g, "").length;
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
