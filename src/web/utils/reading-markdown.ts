import { fromMarkdown, type Options } from "mdast-util-from-markdown";

/** The preview shows literal HTML as text. The section-boundary check must parse it the same way. */
export const literalHtml: NonNullable<Options["extensions"]>[number] = {
	disable: { null: ["htmlFlow", "htmlText"] },
};

/**
 * A note can span links, formatting or several paragraphs. Locate both markers in prose
 * so a code example cannot start or finish a comment. Only the preview loses the marked range.
 */
export function withoutProseComments(source: string): string {
	if (!source.includes("<!--")) return source;
	const tree = fromMarkdown(source, { extensions: [literalHtml] });
	let visible = "";
	let keepFrom = 0;
	let opening: number | undefined;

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
				visible += source.slice(keepFrom, opening);
				keepFrom = offset + match[0].length;
				opening = undefined;
			}
		}
	}

	tree.children.forEach(visit);
	return visible + source.slice(keepFrom);
}

interface ReadingSection {
	title?: string;
	body: string;
}

/**
 * A managed Markdown field ends at its file marker, even when it ends inside a code fence.
 * In a combined preview, close that fence at the field boundary so it cannot swallow the next field.
 * Leave closed fences, indented code and fenced code inside a list or quote to CommonMark.
 */
function closeFieldFence(body: string): string {
	if (!body.includes("```") && !body.includes("~~~")) return body;
	const probe = fromMarkdown(`${body}\n\n## End of field`, { extensions: [literalHtml] });
	const last = probe.children.at(-1);
	if (last?.type !== "code" || !last.position) return body;
	const opening = body.slice(last.position.start.offset).match(/^ {0,3}(`{3,}|~{3,})/);
	return opening ? `${body}\n${opening[1]}` : body;
}

/** Return a single Markdown document, so reference definitions resolve across all its fields. */
export function collectReadingSections(sections: ReadingSection[]) {
	let source = "";
	const headings = new Map<number, string>();
	for (const { title, body } of sections) {
		if (title) {
			headings.set(source.length, title);
			source += `## ${title}\n\n`;
		}
		source += `${closeFieldFence(withoutProseComments(body))}\n\n`;
	}
	return { source: source.trimEnd(), headings };
}

/** Only generated headings belong to the outline. A user can write another H2 with the same name. */
export function markReadingHeadings(headings: ReadonlyMap<number, string>) {
	return () => (tree: ReturnType<typeof fromMarkdown>) => {
		for (const node of tree.children) {
			const offset = node.position?.start.offset;
			if (node.type !== "heading" || offset === undefined) continue;
			const title = headings.get(offset);
			if (title) {
				node.data ??= {};
				node.data.hProperties = { ...node.data.hProperties, "data-record-section": title };
			}
		}
	};
}
