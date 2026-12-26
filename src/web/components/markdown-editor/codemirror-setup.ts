import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState, type Extension, RangeSetBuilder } from "@codemirror/state";
import {
	placeholder as cmPlaceholder,
	Decoration,
	type DecorationSet,
	EditorView,
	keymap,
	ViewPlugin,
	type ViewUpdate,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { GFM } from "@lezer/markdown";
import { type ResolvedRecordLink, resolveRecordFromIndices } from "../../lib/record-panel";
import type { RecordLinkIndices } from "../../utils/task-id-links";
import { applyInlineFormat, type BlockStyleKey, detectActiveBlockStyle, readCursorPosition } from "./commands";
import { htmlToMarkdown, isRichClipboardHtml } from "./html-to-markdown";

const CANDIDATE_RE = /[A-Za-z]+-[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*/g;
const PRECEDING_REJECT = /[\p{L}\p{N}\p{M}_\-/\\.]$/u;
const FOLLOWING_REJECT = /^[\p{L}\p{N}\p{M}_-]|^\.[\p{L}\p{N}\p{M}]/u;

const HEADING_LINE_CLASSES: Readonly<Record<number, string>> = {
	1: "cm-md-h1",
	2: "cm-md-h2",
	3: "cm-md-h3",
	4: "cm-md-h4",
	5: "cm-md-h5",
	6: "cm-md-h6",
};

export function ensureDomRangeRects(host?: HTMLElement | null): void {
	const win = host?.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : undefined);
	if (win) {
		if (typeof globalThis.MutationObserver === "undefined" && win.MutationObserver) {
			globalThis.MutationObserver = win.MutationObserver;
		}
		if (typeof (globalThis as { Window?: unknown }).Window === "undefined" && (win as { Window?: unknown }).Window) {
			(globalThis as { Window?: unknown }).Window = (win as { Window?: unknown }).Window;
		}
		if (typeof win.requestAnimationFrame !== "function") {
			win.requestAnimationFrame = (cb: FrameRequestCallback) => win.setTimeout(() => cb(Date.now()), 0);
		}
		if (typeof win.cancelAnimationFrame !== "function") {
			win.cancelAnimationFrame = (id: number) => win.clearTimeout(id);
		}
	}
	const RangeCtor = win?.Range ?? (typeof Range !== "undefined" ? Range : undefined);
	if (!RangeCtor) return;
	const proto = RangeCtor.prototype as Range & {
		getClientRects?: () => DOMRectList;
		getBoundingClientRect?: () => DOMRect;
	};
	if (typeof proto.getClientRects !== "function") {
		proto.getClientRects = () => Object.assign([] as DOMRect[], { item: () => null }) as unknown as DOMRectList;
	}
	if (typeof proto.getBoundingClientRect !== "function") {
		proto.getBoundingClientRect = () =>
			({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect;
	}
}

const backlogHighlightStyle = HighlightStyle.define([
	{ tag: tags.strong, fontWeight: "600" },
	{ tag: tags.emphasis, fontStyle: "italic" },
	{ tag: tags.strikethrough, textDecoration: "line-through" },
	{ tag: tags.monospace, class: "cm-md-inline-code" },
	{ tag: [tags.link, tags.url], class: "cm-md-url" },
	{ tag: [tags.processingInstruction, tags.meta, tags.punctuation], class: "cm-md-punct" },
	{ tag: [tags.keyword, tags.bool], color: "var(--color-syntax-keyword)" },
	{ tag: tags.string, color: "var(--color-syntax-string)" },
	{ tag: tags.number, color: "var(--color-syntax-number)" },
	{ tag: tags.comment, color: "var(--color-ink-3)", fontStyle: "italic" },
]);

export interface RecordResolverContext {
	indices: RecordLinkIndices;
	projectId?: string;
	workspaceRecords?: boolean;
}

function classifyMarkdownLine(text: string, inFence: boolean): { className: string | null; togglesFence: boolean } {
	if (/^\s*```/.test(text)) {
		return { className: "cm-md-code-line", togglesFence: true };
	}
	if (inFence) {
		return { className: "cm-md-code-line", togglesFence: false };
	}
	const heading = /^(#{1,6})\s+/.exec(text);
	if (heading) {
		return { className: HEADING_LINE_CLASSES[heading[1]?.length ?? 0] ?? null, togglesFence: false };
	}
	if (/^\s*\|/.test(text)) {
		return { className: "cm-md-table-line", togglesFence: false };
	}
	if (/^\s*>/.test(text)) {
		return { className: "cm-md-quote-line", togglesFence: false };
	}
	return { className: null, togglesFence: false };
}

function collectLineRecordMarks(
	lineFrom: number,
	text: string,
	ctx: RecordResolverContext,
	builder: RangeSetBuilder<Decoration>,
): void {
	CANDIDATE_RE.lastIndex = 0;
	let match = CANDIDATE_RE.exec(text);
	while (match) {
		const token = match[0];
		const start = match.index;
		const end = start + token.length;
		const before = text.slice(Math.max(0, start - 2), start);
		const after = text.slice(end, end + 3);
		// In `web::doc-1`, the ID belongs to the project `web`, so it is not a link to a record of this project.
		if (before !== "::" && !PRECEDING_REJECT.test(before) && !FOLLOWING_REJECT.test(after)) {
			const resolved = resolveRecordFromIndices(token, ctx.indices, ctx.projectId, ctx.workspaceRecords);
			if (resolved) {
				builder.add(
					lineFrom + start,
					lineFrom + end,
					Decoration.mark({
						class: "cm-record-link",
						attributes: {
							"data-record-id": resolved.id,
							"data-record-kind": resolved.kind,
							"data-record-href": resolved.href,
						},
					}),
				);
			}
		}
		match = CANDIDATE_RE.exec(text);
	}
}

function buildMarkdownDecorations(view: EditorView, getContext: () => RecordResolverContext): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const ctx = getContext();
	const doc = view.state.doc;
	let inFence = false;

	for (let num = 1; num <= doc.lines; num++) {
		const line = doc.line(num);
		const { className, togglesFence } = classifyMarkdownLine(line.text, inFence);
		if (className) {
			builder.add(line.from, line.from, Decoration.line({ class: className }));
		}
		if (!inFence && !togglesFence) {
			collectLineRecordMarks(line.from, line.text, ctx, builder);
		}
		if (togglesFence) inFence = !inFence;
	}
	return builder.finish();
}

function createMarkdownDecorationPlugin(getContext: () => RecordResolverContext): Extension {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = buildMarkdownDecorations(view, getContext);
			}
			update(update: ViewUpdate) {
				if (update.docChanged || update.viewportChanged) {
					this.decorations = buildMarkdownDecorations(update.view, getContext);
				}
			}
		},
		{ decorations: (plugin) => plugin.decorations },
	);
}

export interface HoverRecordPayload {
	record: ResolvedRecordLink;
	rect: DOMRect;
}

export interface CodeMirrorCallbacks {
	onDocChange: (next: string) => void;
	onCursorUpdate: (style: BlockStyleKey, pos: { line: number; col: number }) => void;
	onOpenLinkDialog: () => void;
	onPasteFiles: (data: DataTransfer | null) => boolean;
	onHoverRecord: (payload: HoverRecordPayload | null) => void;
	getRecordContext: () => RecordResolverContext;
}

export interface EditorCompartments {
	readOnly: Compartment;
	placeholder: Compartment;
	ariaLabel: Compartment;
	decorations: Compartment;
}

export function createEditorCompartments(): EditorCompartments {
	return {
		readOnly: new Compartment(),
		placeholder: new Compartment(),
		ariaLabel: new Compartment(),
		decorations: new Compartment(),
	};
}

export function createMarkdownEditorState(options: {
	initialDoc: string;
	canWrite: boolean;
	label?: string;
	placeholder?: string;
	compartments: EditorCompartments;
	callbacksRef: { current: CodeMirrorCallbacks };
}): EditorState {
	const { initialDoc, canWrite, label, placeholder, compartments, callbacksRef } = options;

	const formattingKeymap = keymap.of([
		{
			key: "Mod-b",
			run: (view) => {
				applyInlineFormat(view, "bold");
				return true;
			},
		},
		{
			key: "Mod-i",
			run: (view) => {
				applyInlineFormat(view, "italic");
				return true;
			},
		},
		{
			key: "Mod-Shift-x",
			run: (view) => {
				applyInlineFormat(view, "strike");
				return true;
			},
		},
		{
			key: "Mod-e",
			run: (view) => {
				applyInlineFormat(view, "code");
				return true;
			},
		},
		{
			key: "Mod-k",
			run: () => {
				callbacksRef.current.onOpenLinkDialog();
				return true;
			},
		},
	]);

	const domHandlers = EditorView.domEventHandlers({
		paste(event, view) {
			if (!view.state.facet(EditorState.readOnly)) {
				if (callbacksRef.current.onPasteFiles(event.clipboardData)) {
					event.preventDefault();
					return true;
				}
				const html = event.clipboardData?.getData("text/html") ?? "";
				if (isRichClipboardHtml(html)) {
					const converted = htmlToMarkdown(html);
					if (converted) {
						event.preventDefault();
						const { from, to } = view.state.selection.main;
						view.dispatch({
							changes: { from, to, insert: converted },
							selection: { anchor: from + converted.length },
						});
						return true;
					}
				}
			}
			return false;
		},
		click(event) {
			if (!(event.metaKey || event.ctrlKey)) return false;
			const target = (event.target as Element | null)?.closest?.("[data-record-href]");
			const href = target?.getAttribute("data-record-href");
			if (!href) return false;
			event.preventDefault();
			window.open(href, "_blank", "noopener,noreferrer");
			return true;
		},
		mouseover(event) {
			const target = (event.target as Element | null)?.closest?.("[data-record-id]") as HTMLElement | null;
			const id = target?.getAttribute("data-record-id");
			if (!target || !id) return false;
			const ctx = callbacksRef.current.getRecordContext();
			const record = resolveRecordFromIndices(id, ctx.indices, ctx.projectId, ctx.workspaceRecords);
			if (record) {
				callbacksRef.current.onHoverRecord({ record, rect: target.getBoundingClientRect() });
			}
			return false;
		},
		mouseout(event) {
			const target = (event.target as Element | null)?.closest?.("[data-record-id]");
			if (target) callbacksRef.current.onHoverRecord(null);
			return false;
		},
	});

	return EditorState.create({
		doc: initialDoc,
		extensions: [
			history(),
			formattingKeymap,
			keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
			markdown({ extensions: [GFM] }),
			syntaxHighlighting(backlogHighlightStyle),
			EditorView.lineWrapping,
			domHandlers,
			compartments.readOnly.of([EditorState.readOnly.of(!canWrite), EditorView.editable.of(canWrite)]),
			compartments.placeholder.of(placeholder ? cmPlaceholder(placeholder) : []),
			compartments.ariaLabel.of(EditorView.contentAttributes.of({ "aria-label": label ?? "Markdown editor" })),
			compartments.decorations.of(createMarkdownDecorationPlugin(() => callbacksRef.current.getRecordContext())),
			EditorView.updateListener.of((update) => {
				if (update.docChanged) {
					callbacksRef.current.onDocChange(update.state.doc.toString());
				}
				if (update.docChanged || update.selectionSet) {
					callbacksRef.current.onCursorUpdate(detectActiveBlockStyle(update.view), readCursorPosition(update.view));
				}
			}),
		],
	});
}

export function refreshEditorDecorations(
	view: EditorView | null,
	compartments: EditorCompartments,
	getContext: () => RecordResolverContext,
): void {
	if (!view) return;
	view.dispatch({
		effects: compartments.decorations.reconfigure(createMarkdownDecorationPlugin(getContext)),
	});
}
