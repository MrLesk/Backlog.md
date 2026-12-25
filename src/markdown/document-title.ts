import { fromMarkdown } from "mdast-util-from-markdown";
import { toString as markdownText } from "mdast-util-to-string";
import type { Document } from "../types/index.ts";

/** A reader already showing the record title may omit only an identical first H1. */
export function repeatedDocumentTitle(tree: ReturnType<typeof fromMarkdown>, title: string) {
	const first = tree.children[0];
	return first?.type === "heading" && first.depth === 1 && markdownText(first).trim() === title.trim()
		? first
		: undefined;
}

export function documentBodyForDisplay({ rawContent, title }: Pick<Document, "rawContent" | "title">): string {
	const blankLines = /^(?:[ \t]*\r?\n)+/;
	const body = rawContent.replace(blankLines, "");
	// A heading ends before the first blank line. Only a link in it can need definitions from later in the file.
	const firstBlock = body.split(/\r?\n[ \t]*\r?\n/, 1)[0] ?? "";
	const source = firstBlock.includes("[") ? body : firstBlock;
	const end = repeatedDocumentTitle(fromMarkdown(source), title)?.position?.end.offset;
	return end === undefined ? rawContent : body.slice(end).replace(blankLines, "");
}
