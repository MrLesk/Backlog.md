import { isDeepStrictEqual } from "node:util";
import { fromMarkdown } from "mdast-util-from-markdown";
import { toString as markdownText } from "mdast-util-to-string";
import { CST, isMap, isNode, isScalar, parseDocument as parseYaml } from "yaml";
import type { MarkdownDocumentFile } from "../types/index.ts";
import {
	FrontmatterReferenceError,
	normalizeYamlOpeningLine,
	parseFrontmatter,
	preprocessFrontmatter,
	stringifyFrontmatter,
} from "./frontmatter.ts";

/** Two thematic breaks delimit metadata only when they enclose YAML fields or an empty header. */
export function markdownHeader(source: string): string {
	normalizeYamlOpeningLine(source);
	const match = source.match(
		/^\uFEFF?---(?:[ \t]*(ya?ml))?[ \t]*\r?\n((?:[^\n]*\n)*?)---(?:[ \t]+#[^\r\n]*)?[ \t]*(?:\r?\n|$)/i,
	);
	if (!match) return "";
	const [header, language, fields] = match;
	if (language) return header;
	const root = parseYaml(fields ?? "").contents;
	// A malformed mapping is still metadata: the normal document parser must report its error.
	return root === null || isMap(root) ? header : "";
}

export function readMarkdownFile(body: string, path: string, frontmatterTitle: string): MarkdownDocumentFile {
	const heading =
		!frontmatterTitle && fromMarkdown(body).children.find((node) => node.type === "heading" && node.depth === 1);
	const filename = path.slice(path.lastIndexOf("/") + 1);
	const title = frontmatterTitle || (heading && markdownText(heading)) || filename.replace(/\.md$/i, "");
	return { kind: "file", id: "", path, title, rawContent: body, type: "other", createdDate: "" };
}

/** Edit the original YAML at its parsed offsets so adjacent fields keep their exact source. */
function writeTitleField(source: string, title: string, newline: string): string {
	const root = parseYaml(source, { keepSourceTokens: true }).contents;
	const mapping = isMap(root) ? root : undefined;
	const indent = " ".repeat(mapping?.srcToken?.indent ?? 0);
	const pair = mapping?.items.find((entry) => isScalar(entry.key) && entry.key.value === "title");
	const node = pair?.value;
	const value = JSON.stringify(title);
	if (isNode(node) && node.range) {
		const [start, end] = node.range;
		const token = node.srcToken;
		let replacement = value;
		if (token?.type === "block-scalar") {
			// Keep the comment and line ending after the | or > indicator.
			replacement += token.props.slice(1).map(CST.stringify).join("");
		} else if (start === end) {
			// A colon with no value, possibly followed by a comment.
			const before = /\s/.test(source[start - 1] ?? "") ? "" : " ";
			const after = source[start] === "#" ? " " : "";
			replacement = before + value + after;
		} else if (source[end - 1] === "\n") {
			// A block collection's value range includes its final line ending.
			replacement += source[end - 2] === "\r" ? "\r\n" : "\n";
		}
		return source.slice(0, start) + replacement + source.slice(end);
	}
	if (isScalar(pair?.key) && pair.key.range) {
		// A key without a colon, such as `{title, tags: []}`.
		const at = pair.key.range[1];
		const separator = mapping?.flow ? ": " : `${newline}${indent}: `;
		return source.slice(0, at) + separator + value + source.slice(at);
	}
	if (mapping?.flow && mapping.range) {
		const at = mapping.range[0] + 1;
		const comma = mapping.items.length ? ", " : "";
		return `${source.slice(0, at)}title: ${value}${comma}${source.slice(at)}`;
	}
	return `${source}${indent}title: ${value}${newline}`;
}

function updateTitleHeader(header: string, title: string): string {
	const original = parseFrontmatter(preprocessFrontmatter(header)).data;
	if (original.title === title) return header;
	const start = header.indexOf("\n") + 1;
	const end = header.lastIndexOf("\n---") + 1;
	const newline = header[start - 2] === "\r" ? "\r\n" : "\n";
	const fields = writeTitleField(header.slice(start, end), title, newline);
	const updated = header.slice(0, start) + fields + header.slice(end);
	try {
		if (isDeepStrictEqual(parseFrontmatter(preprocessFrontmatter(updated)).data, { ...original, title }))
			return updated;
	} catch {
		// Changing a title with an anchor can also invalidate a reference in another field.
	}
	throw new FrontmatterReferenceError(
		"document title",
		"the change would alter other metadata or break a YAML reference",
	);
}

/** A body can begin with front matter, even with a language the document reader would refuse. */
function needsBodyDelimiter(body: string): boolean {
	try {
		return Boolean(markdownHeader(body));
	} catch {
		return true;
	}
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
			? updateTitleHeader(header, changes.title)
			: bom + markdownHeader(stringifyFrontmatter("", { title: changes.title })).replace(/\r?\n/g, newline);
	}
	// A user can paste another Markdown file as the body. Keep its leading YAML in the body.
	if (!header && changes.title === undefined && changes.content !== undefined && needsBodyDelimiter(body)) {
		prefix += `---${newline}---${newline}`;
	}
	if (header && body && !prefix.endsWith("\n")) prefix += newline;
	return prefix + body;
}
