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

export const DOCUMENT_EXCLUSION_FIELD = "exclude-from-backlog";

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

function titleFromHeading(body: string): string | undefined {
	// A leading ATX heading stands alone unless a link or image can refer to a definition later in the file.
	const leading = /^(?:[ \t]*\r?\n)* {0,3}#(?=[ \t\r\n]|$)[^\r\n]*/.exec(body)?.[0];
	const source = leading && !leading.includes("[") ? leading : body;
	const heading = fromMarkdown(source).children.find((node) => node.type === "heading" && node.depth === 1);
	return heading && markdownText(heading);
}

export function readMarkdownFile(body: string, path: string, frontmatterTitle: string): MarkdownDocumentFile {
	const filename = path.slice(path.lastIndexOf("/") + 1);
	const title = frontmatterTitle || titleFromHeading(body) || filename.replace(/\.md$/i, "");
	return { kind: "file", id: "", path, title, rawContent: body, createdDate: "" };
}

function splitDocumentSource(source: string) {
	const header = markdownHeader(source);
	const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
	const body = source.slice((header || bom).length);
	const newline = source.includes("\r\n") ? "\r\n" : "\n";
	return { header, bom, body, newline };
}

function headerFields(header: string) {
	const start = header.indexOf("\n") + 1;
	const end = header.lastIndexOf("\n---") + 1;
	return { start, end, fields: header.slice(start, end) };
}

/** Set only the opt-out field. A file without metadata keeps its original body and line endings. */
export function setDocumentExclusion(source: string, excluded: boolean): string {
	const { header, bom, body, newline } = splitDocumentSource(source);
	const marker = `${DOCUMENT_EXCLUSION_FIELD}: true${newline}`;
	if (!header) return excluded ? `${bom}---${newline}${marker}---${newline}${body}` : source;

	if (excluded) {
		// A header made up of comments has no YAML entries for patchFrontmatter to preserve.
		const { start, fields } = headerFields(header);
		if (parseYaml(fields).contents === null) return source.slice(0, start) + marker + source.slice(start);
		return patchFrontmatter(header, { [DOCUMENT_EXCLUSION_FIELD]: true }) + body;
	}

	// Removing a standalone entry by itself also keeps any comments directly above it.
	const markerStart = header.indexOf(`\n${marker}`) + 1;
	const updated =
		markerStart > 0
			? header.slice(0, markerStart) + header.slice(markerStart + marker.length)
			: patchFrontmatter(header, { [DOCUMENT_EXCLUSION_FIELD]: undefined });
	// Keep the delimiters when removing them would turn a Markdown example into metadata.
	const needsHeader = body.startsWith("---") || !/^\uFEFF?---\r?\n\s*---\s*$/.test(updated);
	return (needsHeader ? updated : bom) + body;
}

/** Add only the ID by default. Keep the existing Markdown byte for byte,
 * including its BOM, comments, line endings and any relative links. */
export function addDocumentIdentity(
	source: string,
	id: string,
	edits: { title?: string; labels?: string[] } = {},
): string {
	const { header, bom, body, newline } = splitDocumentSource(source);
	if (!header && /^---(?:[ \t]*ya?ml)?[ \t]*\r?\n(?:[ \t]*#.*\r?\n)*[ \t]*[\w-]+\s*:/i.test(body)) {
		throw new Error("Check the unfinished YAML header before adding a document ID.");
	}
	const original = header ? parseFrontmatter(preprocessFrontmatter(header)).data : {};
	if (Object.hasOwn(original, "id"))
		throw new Error("An ID entry already exists. Review the document before assigning an ID.");
	const { start, fields } = headerFields(header);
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
	const { start, end, fields } = headerFields(header);
	const newline = header[start - 2] === "\r" ? "\r\n" : "\n";
	const updated = header.slice(0, start) + writeTitleField(fields, title, newline) + header.slice(end);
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
	const { header, bom, body: originalBody, newline } = splitDocumentSource(source);
	const body = changes.content ?? originalBody;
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
