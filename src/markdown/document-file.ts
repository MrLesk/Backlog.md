import { isDeepStrictEqual } from "node:util";
import { fromMarkdown } from "mdast-util-from-markdown";
import { toString as markdownText } from "mdast-util-to-string";
import { CST, isMap, isNode, isScalar, parseDocument as parseYaml } from "yaml";
import type { MarkdownDocumentFile } from "../types/index.ts";
import {
	FrontmatterReferenceError,
	normalizeYamlOpeningLine,
	parseFrontmatter,
	patchFrontmatter,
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
	const title = frontmatterTitle || (heading && markdownText(heading)) || filename.replace(/\.md$/i, "") || filename;
	return { kind: "file", id: "", path, title, rawContent: body, createdDate: "" };
}

/** Add only the ID by default. Keep the existing Markdown byte for byte,
 * including its BOM, comments, line endings and any relative links. */
export function addDocumentIdentity(
	source: string,
	id: string,
	edits: { title?: string; labels?: string[] } = {},
): string {
	const header = markdownHeader(source);
	const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
	const newline = source.includes("\r\n") ? "\r\n" : "\n";
	const body = source.slice((header || bom).length);
	if (!header && /^---(?:[ \t]*ya?ml)?[ \t]*\r?\n(?:[ \t]*#.*\r?\n)*[ \t]*[\w-]+\s*:/i.test(body)) {
		throw new Error("Check the unfinished YAML header before adding a document ID.");
	}
	const original = header ? parseFrontmatter(preprocessFrontmatter(header)).data : {};
	if (Object.hasOwn(original, "id"))
		throw new Error("An ID entry already exists. Review the document before assigning an ID.");
	const start = header.indexOf("\n") + 1;
	const end = header.lastIndexOf("\n---") + 1;
	const fields = header.slice(start, end);
	const root = parseYaml(fields, { keepSourceTokens: true }).contents;
	let updated: string;
	if (!header) updated = `${bom}---${newline}id: ${id}${newline}---${newline}`;
	else if (isMap(root) && root.flow && root.range) {
		const at = start + root.range[0] + 1;
		updated = `${header.slice(0, at)}id: ${id}${root.items.length ? ", " : ""}${header.slice(at)}`;
	} else {
		const indent = " ".repeat(root?.srcToken?.indent ?? 0);
		updated = `${header.slice(0, start)}${indent}id: ${id}${newline}${header.slice(start)}`;
	}
	if (!isDeepStrictEqual(parseFrontmatter(preprocessFrontmatter(updated)).data, { ...original, id })) {
		throw new FrontmatterReferenceError(id, "adding an ID would change other metadata");
	}
	if (edits.title !== undefined) updated = updateTitleHeader(updated, edits.title);
	if (edits.labels !== undefined) updated = patchFrontmatter(updated, { labels: edits.labels });
	return updated + body;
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
		// A key without a colon, such as `{title, labels: []}`.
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

/** Preserve the displayed title on the first save, even when only the body is edited. */
export function updateMarkdownFile(
	source: string,
	currentTitle: string,
	changes: { title?: string; content?: string },
): string {
	const header = markdownHeader(source);
	const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
	const body = changes.content ?? source.slice((header || bom).length);
	const newline = source.includes("\r\n") ? "\r\n" : "\n";
	let prefix = header;
	if (!header) {
		const title = changes.title ?? currentTitle;
		prefix = bom + markdownHeader(stringifyFrontmatter("", { title })).replace(/\r?\n/g, newline);
	} else if (changes.title !== undefined) {
		prefix = updateTitleHeader(header, changes.title);
	}
	if (body && !prefix.endsWith("\n")) prefix += newline;
	return prefix + body;
}
