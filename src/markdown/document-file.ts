import { fromMarkdown } from "mdast-util-from-markdown";
import { toString as markdownText } from "mdast-util-to-string";
import type { MarkdownDocumentFile } from "../types/index.ts";
import { stringifyFrontmatter, updateRecordFrontmatter } from "./frontmatter.ts";

/** The complete YAML header, including its original delimiters and final newline. */
export function markdownHeader(source: string): string {
	return source.match(/^\uFEFF?---(?:[ \t]*ya?ml)?[ \t]*\r?\n(?:[^\n]*\n)*?---(?:[ \t]+#[^\r\n]*)?[ \t]*(?:\r?\n|$)/i)?.[0] ?? "";
}

export function readMarkdownFile(source: string, path: string, frontmatterTitle: string): MarkdownDocumentFile {
	const prefix = markdownHeader(source) || (source.startsWith("\uFEFF") ? "\uFEFF" : "");
	const body = source.slice(prefix.length);
	const heading =
		!frontmatterTitle && fromMarkdown(body).children.find((node) => node.type === "heading" && node.depth === 1);
	const filename = path.slice(path.lastIndexOf("/") + 1);
	const title = frontmatterTitle || (heading && markdownText(heading)) || filename.replace(/\.md$/i, "");
	return { kind: "file", id: "", path, title, rawContent: body, type: "other", createdDate: "" };
}

/** Changes only requested fields in the existing file, retaining unrelated YAML and untouched body bytes. */
export function updateMarkdownFile(source: string, changes: { title?: string; content?: string }): string {
	const header = markdownHeader(source);
	const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
	const body = changes.content ?? source.slice((header || bom).length);
	const newline = source.includes("\r\n") ? "\r\n" : "\n";
	let prefix = header || bom;
	if (changes.title !== undefined) {
		prefix = header
			? updateRecordFrontmatter(header, { title: changes.title })
			: bom + markdownHeader(stringifyFrontmatter("", { title: changes.title })).replace(/\r?\n/g, newline);
	}
	// A user can paste another Markdown file as the body. Keep its leading YAML in the body.
	if (!header && changes.title === undefined && changes.content !== undefined && /^\uFEFF?---(?!-)/.test(body)) {
		prefix += `---${newline}---${newline}`;
	}
	if (header && body && !prefix.endsWith("\n")) prefix += newline;
	return prefix + body;
}
