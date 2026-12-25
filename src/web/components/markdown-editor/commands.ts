import { redo, undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";

export type BlockStyleKey = "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
export type InlineFormatKey = "bold" | "italic" | "strike" | "code";
export type LinePrefixKey = "ul" | "ol" | "task" | "quote";
export type CalloutKind = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

const BLOCK_PREFIXES: Readonly<Record<BlockStyleKey, string>> = {
	p: "",
	h1: "# ",
	h2: "## ",
	h3: "### ",
	h4: "#### ",
	h5: "##### ",
	h6: "###### ",
};

const HEADING_STYLES: Readonly<Record<number, BlockStyleKey>> = {
	1: "h1",
	2: "h2",
	3: "h3",
	4: "h4",
	5: "h5",
	6: "h6",
};

const INLINE_WRAPPERS: Readonly<Record<InlineFormatKey, { marker: string; fallback: string }>> = {
	bold: { marker: "**", fallback: "bold text" },
	italic: { marker: "*", fallback: "italic text" },
	strike: { marker: "~~", fallback: "strikethrough" },
	code: { marker: "`", fallback: "code" },
};

const CODE_TEMPLATES: Readonly<Record<string, string[]>> = {
	mermaid: ["```mermaid", "flowchart LR", "  Capture[Capture] --> Review[Review] --> Done[Done]", "```"],
	bash: ["```bash", "backlog task list --plain", "```"],
	json: ["```json", "{", '  "ready": true', "}", "```"],
	diff: ["```diff", "- previous line", "+ updated line", "```"],
};

export function runEditorUndo(view: EditorView | null): void {
	if (!view) return;
	undo(view);
	view.focus();
}

export function runEditorRedo(view: EditorView | null): void {
	if (!view) return;
	redo(view);
	view.focus();
}

export function detectActiveBlockStyle(view: EditorView): BlockStyleKey {
	const head = view.state.selection.main.head;
	const lineText = view.state.doc.lineAt(head).text;
	const match = /^(#{1,6})\s+/.exec(lineText);
	if (!match) return "p";
	return HEADING_STYLES[match[1]?.length ?? 0] ?? "p";
}

export function readCursorPosition(view: EditorView): { line: number; col: number } {
	const head = view.state.selection.main.head;
	const line = view.state.doc.lineAt(head);
	return { line: line.number, col: head - line.from + 1 };
}

export function readSelectedText(view: EditorView): string {
	const { from, to } = view.state.selection.main;
	return from < to ? view.state.sliceDoc(from, to) : "";
}

function selectedLineRange(view: EditorView): { firstLine: number; lastLine: number } {
	const { from, to } = view.state.selection.main;
	const firstLine = view.state.doc.lineAt(from).number;
	const endPos = to > from ? to - 1 : to;
	const lastLine = Math.max(firstLine, view.state.doc.lineAt(endPos).number);
	return { firstLine, lastLine };
}

export function applyBlockStyle(view: EditorView | null, style: BlockStyleKey): void {
	if (!view) return;
	const prefix = BLOCK_PREFIXES[style];
	const { firstLine, lastLine } = selectedLineRange(view);
	const startLine = view.state.doc.line(firstLine);
	const endLine = view.state.doc.line(lastLine);

	const updatedLines: string[] = [];
	for (let num = firstLine; num <= lastLine; num++) {
		const raw = view.state.doc.line(num).text;
		updatedLines.push(prefix + raw.replace(/^#{1,6}\s+/, ""));
	}

	const insert = updatedLines.join("\n");
	view.dispatch({
		changes: { from: startLine.from, to: endLine.to, insert },
		selection: { anchor: startLine.from + insert.length },
	});
	view.focus();
}

export function applyInlineFormat(view: EditorView | null, kind: InlineFormatKey): void {
	if (!view) return;
	const spec = INLINE_WRAPPERS[kind];
	const { from, to } = view.state.selection.main;
	const selected = from < to ? view.state.sliceDoc(from, to) : "";
	const mLen = spec.marker.length;

	if (selected.length >= mLen * 2 && selected.startsWith(spec.marker) && selected.endsWith(spec.marker)) {
		const unwrapped = selected.slice(mLen, selected.length - mLen);
		view.dispatch({
			changes: { from, to, insert: unwrapped },
			selection: { anchor: from, head: from + unwrapped.length },
		});
		view.focus();
		return;
	}

	const inner = selected || spec.fallback;
	const wrapped = `${spec.marker}${inner}${spec.marker}`;
	view.dispatch({
		changes: { from, to, insert: wrapped },
		selection: { anchor: from + mLen, head: from + mLen + inner.length },
	});
	view.focus();
}

function formatPrefixedLine(raw: string, kind: LinePrefixKey, index: number): string {
	const clean = raw.replace(/^\s*(?:[-*]\s+\[[ xX]\]|[-*]|\d+\.|>)\s*/, "");
	const prefixes: Record<LinePrefixKey, string> = {
		ul: "- ",
		ol: `${index + 1}. `,
		task: "- [ ] ",
		quote: "> ",
	};
	return `${prefixes[kind]}${clean}`;
}

export function applyLinePrefix(view: EditorView | null, kind: LinePrefixKey): void {
	if (!view) return;
	const { firstLine, lastLine } = selectedLineRange(view);
	const startLine = view.state.doc.line(firstLine);
	const endLine = view.state.doc.line(lastLine);

	const updated: string[] = [];
	for (let num = firstLine; num <= lastLine; num++) {
		const raw = view.state.doc.line(num).text;
		updated.push(formatPrefixedLine(raw, kind, num - firstLine));
	}

	const insert = updated.join("\n");
	view.dispatch({
		changes: { from: startLine.from, to: endLine.to, insert },
		selection: { anchor: startLine.from + insert.length },
	});
	view.focus();
}

export function adjustLineIndent(view: EditorView | null, direction: "in" | "out"): void {
	if (!view) return;
	const { firstLine, lastLine } = selectedLineRange(view);
	const startLine = view.state.doc.line(firstLine);
	const endLine = view.state.doc.line(lastLine);

	const updated: string[] = [];
	for (let num = firstLine; num <= lastLine; num++) {
		const raw = view.state.doc.line(num).text;
		if (direction === "in") updated.push(`  ${raw}`);
		else updated.push(raw.replace(/^ {1,2}/, ""));
	}

	const insert = updated.join("\n");
	view.dispatch({
		changes: { from: startLine.from, to: endLine.to, insert },
		selection: { anchor: startLine.from + insert.length },
	});
	view.focus();
}

export function insertMarkdownLink(view: EditorView | null, label: string, url: string): void {
	if (!view) return;
	const { from, to } = view.state.selection.main;
	const safeLabel = label.trim() || "link";
	const safeUrl = url.trim() || "https://";
	const md = `[${safeLabel}](${safeUrl})`;
	view.dispatch({
		changes: { from, to, insert: md },
		selection: { anchor: from + md.length },
	});
	view.focus();
}

export function insertRecordToken(view: EditorView | null, id: string): void {
	if (!view) return;
	const { from, to } = view.state.selection.main;
	const prevChar = from > 0 ? view.state.sliceDoc(from - 1, from) : "";
	const leading = prevChar && !/\s/.test(prevChar) ? " " : "";
	const insert = `${leading}${id}`;
	view.dispatch({
		changes: { from, to, insert },
		selection: { anchor: from + insert.length },
	});
	view.focus();
}

export function insertBlockSnippet(view: EditorView | null, blockLines: string[]): void {
	if (!view) return;
	const { to } = view.state.selection.main;
	const line = view.state.doc.lineAt(to);
	const prefix = line.text.trim().length > 0 ? "\n\n" : "";
	const body = blockLines.join("\n");
	const insert = `${prefix}${body}`;
	view.dispatch({
		changes: { from: line.to, to: line.to, insert },
		selection: { anchor: line.to + insert.length },
	});
	view.focus();
}

export function buildMarkdownTable(rows: number, cols: number): string[] {
	const safeCols = Math.max(1, Math.min(8, cols));
	const safeRows = Math.max(2, Math.min(10, rows));
	const header = `| ${Array.from({ length: safeCols }, (_, idx) => `Column ${idx + 1}`).join(" | ")} |`;
	const sep = `| ${Array.from({ length: safeCols }, () => "---").join(" | ")} |`;
	const body = Array.from({ length: safeRows - 1 }, () => {
		return `| ${Array.from({ length: safeCols }, () => "Cell").join(" | ")} |`;
	});
	return [header, sep, ...body];
}

export function buildCalloutBlock(kind: CalloutKind): string[] {
	return [`> [!${kind}]`, "> "];
}

export function buildCodeBlock(lang: string): string[] {
	return CODE_TEMPLATES[lang] ?? [`\`\`\`${lang}`, "", "```"];
}
