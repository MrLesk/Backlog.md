import { fromMarkdown, type Options } from "mdast-util-from-markdown";

/** Preview and checkbox matching treat literal HTML as text so code examples stay inert. */
export const literalHtml: NonNullable<Options["extensions"]>[number] = {
	disable: { null: ["htmlFlow", "htmlText"] },
};

interface KeptRange {
	start: number;
	end: number;
	visibleStart: number;
}

/**
 * Strip HTML prose comments (`<!-- ... -->`) while keeping an exact offset map back into `source`.
 * Comments inside code spans or fenced code blocks are left untouched.
 */
export function stripProseCommentsWithMap(source: string): {
	text: string;
	mapOffset: (visibleOffset: number) => number;
} {
	if (!source.includes("<!--")) {
		return { text: source, mapOffset: (visibleOffset) => visibleOffset };
	}

	const tree = fromMarkdown(source, { extensions: [literalHtml] });
	const ranges: KeptRange[] = [];
	let visible = "";
	let keepFrom = 0;
	let opening: number | undefined;

	function pushRange(start: number, end: number) {
		if (end <= start) return;
		ranges.push({ start, end, visibleStart: visible.length });
		visible += source.slice(start, end);
	}

	function visit(node: (typeof tree)["children"][number]) {
		if ("children" in node) node.children.forEach(visit);
		if (node.type !== "text") return;
		const start = node.position?.start.offset;
		const end = node.position?.end.offset;
		if (start === undefined || end === undefined) return;
		for (const match of source.slice(start, end).matchAll(/(?<!\\)<!--|--!?>/g)) {
			const offset = start + match.index;
			if (match[0] === "<!--") {
				opening ??= offset;
			} else if (opening !== undefined) {
				pushRange(keepFrom, opening);
				keepFrom = offset + match[0].length;
				opening = undefined;
			}
		}
	}

	tree.children.forEach(visit);
	pushRange(keepFrom, source.length);

	return {
		text: visible,
		mapOffset(visibleOffset: number): number {
			for (const range of ranges) {
				const length = range.end - range.start;
				if (visibleOffset >= range.visibleStart && visibleOffset < range.visibleStart + length) {
					return range.start + (visibleOffset - range.visibleStart);
				}
			}
			return source.length;
		},
	};
}

/**
 * A note can span links, formatting or several paragraphs. Locate both markers in prose
 * so a code example cannot start or finish a comment. Only the preview loses the marked range.
 */
export function withoutProseComments(source: string): string {
	return stripProseCommentsWithMap(source).text;
}
