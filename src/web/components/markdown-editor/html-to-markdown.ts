const RICH_HTML_TAG = /<(h[1-6]|strong|b|em|i|del|s|code|pre|a|img|ul|ol|li|blockquote|table|hr)\b/i;
const SCRIPT_LINK_SCHEME = /^(?:javascript|data|vbscript):/i;

const IGNORED_TAGS = new Set(["script", "style", "noscript"]);
const BLOCK_PARAGRAPH_TAGS = new Set(["p", "div", "section", "article"]);
const INLINE_MARKERS: Readonly<Record<string, string>> = {
	strong: "**",
	b: "**",
	em: "*",
	i: "*",
	del: "~~",
	s: "~~",
	strike: "~~",
};
const STATIC_TAGS: Readonly<Record<string, string>> = {
	br: "\n",
	hr: "\n\n---\n\n",
};

export function isRichClipboardHtml(html: string): boolean {
	return Boolean(html && RICH_HTML_TAG.test(html));
}

function cleanInlineText(text: string): string {
	return text.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ");
}

function wrapInlineMarker(content: string, marker: string): string {
	const trimmed = content.trim();
	if (!trimmed) return "";
	const leading = /^\s/.test(content) ? " " : "";
	const trailing = /\s$/.test(content) ? " " : "";
	return `${leading}${marker}${trimmed}${marker}${trailing}`;
}

function detectCodeLanguage(pre: Element): string {
	const code = pre.querySelector("code");
	const classes = `${pre.className} ${code?.className ?? ""}`;
	const match = /(?:language|lang)-([a-z0-9_+-]+)/i.exec(classes);
	return match?.[1]?.toLowerCase() ?? "";
}

function convertPreElement(pre: Element): string {
	const lang = detectCodeLanguage(pre);
	const raw = (pre.textContent ?? "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
	const fence = raw.includes("```") ? "~~~~" : "```";
	return `\n\n${fence}${lang}\n${raw}\n${fence}\n\n`;
}

function formatTableCell(cell: Element): string {
	const raw = convertChildren(cell, { listDepth: 0 });
	// A pipe ends the cell unless it is escaped. Backslashes already in front of it are doubled so they stay visible.
	// `(?<!\\)` starts each match at the first backslash; without it, a long run of backslashes freezes the editor.
	return raw
		.replace(/\s*\n+\s*/g, " ")
		.replace(/(?<!\\)(\\*)\|/g, "$1$1\\|")
		.trim();
}

function convertTableElement(table: Element): string {
	const rows = Array.from(table.querySelectorAll("tr"))
		.map((tr) => Array.from(tr.querySelectorAll("th, td")).map(formatTableCell))
		.filter((cells) => cells.length > 0);
	if (rows.length === 0) return "";

	const colCount = Math.max(...rows.map((cells) => cells.length));
	const padRow = (cells: string[]) =>
		`| ${Array.from({ length: colCount }, (_, idx) => cells[idx] ?? "").join(" | ")} |`;
	const header = padRow(rows[0] ?? []);
	const divider = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
	const body = rows.slice(1).map(padRow);
	return `\n\n${[header, divider, ...body].join("\n")}\n\n`;
}

function convertListElement(list: Element, ordered: boolean, depth: number): string {
	const items = Array.from(list.children).filter((el) => el.tagName.toLowerCase() === "li");
	const lines = items.map((li, idx) => convertListItem(li, ordered ? `${idx + 1}.` : "-", depth));
	return depth === 0 ? `\n\n${lines.join("\n")}\n\n` : `\n${lines.join("\n")}`;
}

function convertListItem(li: Element, marker: string, depth: number): string {
	const indent = "  ".repeat(depth);
	const checkbox = li.querySelector(":scope > input[type='checkbox']") as HTMLInputElement | null;
	const checkPrefix = checkbox ? (checkbox.checked ? "[x] " : "[ ] ") : "";
	const parts: string[] = [];
	const nested: string[] = [];

	for (const child of Array.from(li.childNodes)) {
		if (child === checkbox) continue;
		const childTag = child.nodeType === 1 ? (child as Element).tagName.toLowerCase() : "";
		if (childTag === "ul" || childTag === "ol") {
			nested.push(convertListElement(child as Element, childTag === "ol", depth + 1));
			continue;
		}
		parts.push(convertNode(child, { listDepth: depth + 1 }));
	}

	const text = parts.join("").replace(/\n+/g, " ").trim();
	return `${indent}${marker} ${checkPrefix}${text}${nested.join("")}`;
}

interface ConvertContext {
	listDepth: number;
}

function convertChildren(parent: Node, ctx: ConvertContext): string {
	return Array.from(parent.childNodes)
		.map((child) => convertNode(child, ctx))
		.join("");
}

function convertImage(el: Element): string {
	const src = el.getAttribute("src")?.trim() ?? "";
	if (!src) return "";
	const alt = el.getAttribute("alt")?.trim() ?? "";
	return `![${alt}](${src})`;
}

function convertAnchor(el: Element, ctx: ConvertContext): string {
	const href = el.getAttribute("href")?.trim() ?? "";
	const text = convertChildren(el, ctx).trim();
	if (!href || SCRIPT_LINK_SCHEME.test(href)) return text;
	return `[${text || href}](${href})`;
}

function convertBlockquote(inner: string): string {
	const trimmed = inner.trim();
	if (!trimmed) return "";
	const quoted = trimmed
		.split("\n")
		.map((line) => `> ${line}`)
		.join("\n");
	return `\n\n${quoted}\n\n`;
}

type ElementHandler = (el: Element, ctx: ConvertContext) => string;

const SPECIAL_HANDLERS: Readonly<Record<string, ElementHandler>> = {
	pre: (el) => convertPreElement(el),
	table: (el) => convertTableElement(el),
	ul: (el, ctx) => convertListElement(el, false, ctx.listDepth),
	ol: (el, ctx) => convertListElement(el, true, ctx.listDepth),
	img: (el) => convertImage(el),
	a: (el, ctx) => convertAnchor(el, ctx),
	code: (el) => `\`${(el.textContent ?? "").trim()}\``,
	blockquote: (el, ctx) => convertBlockquote(convertChildren(el, ctx)),
};

function convertElement(el: Element, ctx: ConvertContext): string {
	const tag = el.tagName.toLowerCase();
	if (IGNORED_TAGS.has(tag)) return "";
	if (tag in STATIC_TAGS) return STATIC_TAGS[tag] ?? "";

	const special = SPECIAL_HANDLERS[tag];
	if (special) return special(el, ctx);

	if (/^h[1-6]$/.test(tag)) {
		const hashes = "#".repeat(Number(tag[1]));
		const heading = convertChildren(el, ctx)
			.replace(/\s*\n+\s*/g, " ")
			.trim();
		return heading ? `\n\n${hashes} ${heading}\n\n` : "";
	}

	const inner = convertChildren(el, ctx);
	const marker = INLINE_MARKERS[tag];
	if (marker) return wrapInlineMarker(inner, marker);
	if (BLOCK_PARAGRAPH_TAGS.has(tag)) {
		const block = inner.trim();
		return block ? `\n\n${block}\n\n` : "";
	}
	return inner;
}

function convertNode(node: Node, ctx: ConvertContext): string {
	if (node.nodeType === 3) return cleanInlineText(node.nodeValue ?? "");
	if (node.nodeType === 1) return convertElement(node as Element, ctx);
	return "";
}

/**
 * Convert a pasted HTML fragment into clean GitHub-Flavored Markdown without touching
 * surrounding document text.
 */
export function htmlToMarkdown(html: string): string {
	if (typeof DOMParser === "undefined") return "";
	const doc = new DOMParser().parseFromString(html, "text/html");
	const raw = convertChildren(doc.body, { listDepth: 0 });
	return raw
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}
