import blessed, { stripBlessedTags, truncateTaggedText, visibleWidth } from "neo-neo-bblessed";
import { tuiFg } from "./theme.ts";

export type OverviewLabel =
	| string
	| { full: string; compact: string }
	| {
			prefix: string;
			title: string;
			note?: string;
			shortNote?: string;
			noteColor?: string;
	  };

function fitText(text: string, width: number): string {
	if (width <= 0) return "";
	if (blessed.unicode.stringDisplayWidth(text) <= width) return text;
	return `${blessed.unicode.sliceByDisplayWidth(text, width - 1).text.trimEnd()}…`;
}

export function plainOverviewLabel(label: OverviewLabel): string {
	if (typeof label === "string") return stripBlessedTags(label);
	if ("full" in label) return stripBlessedTags(label.full);
	const note = label.note ? `  (${label.note})` : "";
	return stripBlessedTags(label.prefix) + label.title + note;
}

/** Keep record IDs and their project or status visible before spending remaining columns on the title. */
export function formatOverviewLabel(label: OverviewLabel, width: number): string {
	if (typeof label === "string") return truncateTaggedText(label, width);
	if ("full" in label) {
		return visibleWidth(label.full) <= width ? label.full : truncateTaggedText(label.compact, width);
	}

	const { prefix, title, noteColor = "gray" } = label;
	const available = width - visibleWidth(prefix);
	const headline = title.split("\n", 1)[0] ?? "";
	const notePadding = 3; // A space and parentheses.
	const minTitleWidth = 3;
	let note = label.note ?? "";
	if (label.shortNote && blessed.unicode.stringDisplayWidth(headline + note) + notePadding > available) {
		note = label.shortNote;
	}
	const fittedNote = fitText(note, available - notePadding - minTitleWidth);
	const suffix = fittedNote ? tuiFg(` (${blessed.helpers.escape(fittedNote)})`, noteColor) : "";
	const fittedTitle = fitText(headline, available - visibleWidth(suffix));
	return prefix + blessed.helpers.escape(fittedTitle) + suffix;
}
