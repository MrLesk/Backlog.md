import type { EditorView } from "@codemirror/view";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import type { ResolvedRecordLink } from "../../lib/record-panel";
import {
	adjustLineIndent,
	applyBlockStyle,
	applyInlineFormat,
	applyLinePrefix,
	type BlockStyleKey,
	buildCalloutBlock,
	buildCodeBlock,
	buildMarkdownTable,
	type CalloutKind,
	insertBlockSnippet,
	insertMarkdownLink,
	insertRecordToken,
	readSelectedText,
	runEditorRedo,
	runEditorUndo,
} from "./commands";
import type { EditorToolbarLabels } from "./labels";

type OpenMenu = "style" | "link" | "record" | "table" | "callout" | "code" | null;

const BLOCK_STYLE_OPTIONS: ReadonlyArray<{
	key: BlockStyleKey;
	sampleClass: string;
	syntax: string;
}> = [
	{ key: "p", sampleClass: "text-[14px] font-normal text-ink", syntax: "14px" },
	{ key: "h1", sampleClass: "text-[19px] font-bold leading-tight text-ink", syntax: "#" },
	{ key: "h2", sampleClass: "text-[16.5px] font-semibold leading-tight text-ink", syntax: "##" },
	{ key: "h3", sampleClass: "text-[14.5px] font-semibold text-ink", syntax: "###" },
	{ key: "h4", sampleClass: "text-[13.5px] font-semibold text-ink", syntax: "####" },
	{ key: "h5", sampleClass: "text-[12px] font-semibold uppercase tracking-wider text-ink-2", syntax: "#####" },
	{ key: "h6", sampleClass: "text-[12px] font-normal text-ink-3", syntax: "######" },
];

const CALLOUT_OPTIONS: ReadonlyArray<{ kind: CalloutKind; label: string; dotClass: string }> = [
	{ kind: "NOTE", label: "Note", dotClass: "bg-accent-strong" },
	{ kind: "TIP", label: "Tip", dotClass: "bg-syntax-string" },
	{ kind: "IMPORTANT", label: "Important", dotClass: "bg-ink" },
	{ kind: "WARNING", label: "Warning", dotClass: "bg-you" },
	{ kind: "CAUTION", label: "Caution", dotClass: "bg-blocked" },
];

const CODE_OPTIONS: ReadonlyArray<{ lang: string; label: string; accent?: boolean }> = [
	{ lang: "ts", label: "TypeScript" },
	{ lang: "bash", label: "Shell / Bash" },
	{ lang: "json", label: "JSON" },
	{ lang: "sql", label: "SQL" },
	{ lang: "diff", label: "Diff" },
	{ lang: "mermaid", label: "Mermaid Diagram", accent: true },
];

const TABLE_CELLS = Array.from({ length: 25 }, (_, index) => ({
	row: Math.floor(index / 5) + 1,
	col: (index % 5) + 1,
}));

function ChevronIcon() {
	return (
		<svg className="size-2.5 shrink-0 opacity-65" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
			<path d="m3 4.5 3 3 3-3" />
		</svg>
	);
}

/** The toolbar can wrap at any button when a task changes width. Keep each menu under its button and inside the toolbar edges. */
function positionToolbarMenu(menu: HTMLDivElement | null) {
	const anchor = menu?.parentElement;
	const toolbar = menu?.closest<HTMLElement>('[role="toolbar"]');
	if (!menu || !anchor || !toolbar) return;

	const position = () => {
		const width = toolbar.clientWidth;
		menu.style.maxWidth = `${width}px`;
		const roomOnRight = width - anchor.offsetLeft;
		menu.style.left = `${Math.min(0, roomOnRight - menu.offsetWidth)}px`;
	};

	position();
	if (typeof ResizeObserver === "undefined") return;
	const observer = new ResizeObserver(position);
	observer.observe(toolbar);
	return () => observer.disconnect();
}

function ToolbarMenu({ className, children }: { className: string; children: ReactNode }) {
	return (
		<div
			ref={positionToolbarMenu}
			className={`absolute top-full z-40 mt-1 rounded-[9px] border border-line bg-surface shadow-lg ${className}`}
		>
			{children}
		</div>
	);
}

function StyleMenu({
	activeStyle,
	labels,
	onPick,
}: {
	activeStyle: BlockStyleKey;
	labels: EditorToolbarLabels;
	onPick: (style: BlockStyleKey) => void;
}) {
	return (
		<ToolbarMenu className="w-60 p-1">
			{BLOCK_STYLE_OPTIONS.map((opt) => (
				<button
					key={opt.key}
					type="button"
					aria-label={labels.styles[opt.key]}
					onClick={() => onPick(opt.key)}
					className={`flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left hover:bg-hover ${
						activeStyle === opt.key ? "bg-surface-2" : ""
					}`}
				>
					<span className={opt.sampleClass}>{labels.styles[opt.key]}</span>
					<span className="font-mono text-xs text-ink-3">{opt.syntax}</span>
				</button>
			))}
		</ToolbarMenu>
	);
}

function LinkMenu({
	initialText,
	labels,
	onInsert,
}: {
	initialText: string;
	labels: EditorToolbarLabels;
	onInsert: (text: string, url: string) => void;
}) {
	const [text, setText] = useState(initialText);
	const [url, setUrl] = useState("https://");
	const inputRef = useRef<HTMLInputElement | null>(null);

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	return (
		<ToolbarMenu className="w-64 space-y-2 p-2.5">
			<div className="text-xs font-semibold text-ink">{labels.insertLink}</div>
			<input
				ref={inputRef}
				type="text"
				value={text}
				onChange={(event) => setText(event.currentTarget.value)}
				placeholder={labels.linkText}
				className="w-full rounded-[6px] border border-line bg-surface px-2 py-1 text-xs text-ink outline-none focus-ring"
			/>
			<input
				type="url"
				value={url}
				onChange={(event) => setUrl(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter") {
						event.preventDefault();
						onInsert(text, url);
					}
				}}
				placeholder={labels.linkUrl}
				className="w-full rounded-[6px] border border-line bg-surface px-2 py-1 font-mono text-xs text-ink outline-none focus-ring"
			/>
			<div className="flex justify-end">
				<button
					type="button"
					onClick={() => onInsert(text, url)}
					className="rounded-[6px] bg-ink px-2.5 py-1 text-xs font-medium text-on-ink hover:opacity-90 focus-ring"
				>
					{labels.insert}
				</button>
			</div>
		</ToolbarMenu>
	);
}

function RecordPickerItem({
	item,
	onPick,
}: {
	item: ResolvedRecordLink;
	onPick: (id: string) => void;
}) {
	const meta = item.status ? `${item.kind} · ${item.status}` : item.kind;
	return (
		<button
			type="button"
			onClick={() => onPick(item.id)}
			className="flex w-full flex-col gap-0.5 rounded-[6px] px-2 py-1.5 text-left text-xs hover:bg-hover"
		>
			<div className="flex items-center justify-between gap-2">
				<span className="font-mono font-semibold text-accent-text">{item.id}</span>
				<span className="text-ink-3">{meta}</span>
			</div>
			<span className="truncate text-ink-2">{item.title}</span>
		</button>
	);
}

function RecordPickerMenu({
	records,
	labels,
	onPick,
}: {
	records: readonly ResolvedRecordLink[];
	labels: EditorToolbarLabels;
	onPick: (id: string) => void;
}) {
	const [query, setQuery] = useState("");
	const inputRef = useRef<HTMLInputElement | null>(null);

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	const needle = query.trim().toLowerCase();
	const filtered = records
		.filter((item) => !needle || item.id.toLowerCase().includes(needle) || item.title.toLowerCase().includes(needle))
		.slice(0, 40);

	return (
		<ToolbarMenu className="w-72 p-1.5">
			<input
				ref={inputRef}
				type="search"
				value={query}
				onChange={(event) => setQuery(event.currentTarget.value)}
				placeholder={labels.filterRecords}
				className="mb-1 w-full rounded-[6px] border border-line bg-surface px-2 py-1 text-xs text-ink outline-none focus-ring"
			/>
			<div className="max-h-52 space-y-0.5 overflow-y-auto">
				{filtered.length === 0 ? (
					<div className="px-2 py-2 text-xs text-ink-3">{labels.noMatchingRecords}</div>
				) : (
					filtered.map((item) => <RecordPickerItem key={`${item.kind}:${item.id}`} item={item} onPick={onPick} />)
				)}
			</div>
		</ToolbarMenu>
	);
}

function TableGridMenu({
	labels,
	onPick,
}: {
	labels: EditorToolbarLabels;
	onPick: (rows: number, cols: number) => void;
}) {
	const [hover, setHover] = useState({ rows: 3, cols: 3 });
	return (
		<ToolbarMenu className="p-2.5">
			<div className="mb-1.5 font-mono text-xs text-ink-2">{labels.tableSize(hover.cols, hover.rows)}</div>
			<div className="grid w-28 grid-cols-5 gap-1">
				{TABLE_CELLS.map(({ row, col }) => {
					const active = row <= hover.rows && col <= hover.cols;
					return (
						<button
							key={`${row}x${col}`}
							type="button"
							aria-label={labels.tableSize(col, row)}
							onMouseEnter={() => setHover({ rows: row, cols: col })}
							onClick={() => onPick(row, col)}
							className={`size-4 rounded-[3px] border border-line transition-colors ${
								active ? "bg-accent-strong" : "bg-surface-2"
							}`}
						/>
					);
				})}
			</div>
		</ToolbarMenu>
	);
}

export interface EditorToolbarProps {
	viewRef: RefObject<EditorView | null>;
	activeStyle: BlockStyleKey;
	labels: EditorToolbarLabels;
	attachLabel: string;
	uploading: boolean;
	onTriggerAttach: () => void;
	records: readonly ResolvedRecordLink[];
	linkMenuRequestToken: number;
}

export default function EditorToolbar({
	viewRef,
	activeStyle,
	labels,
	attachLabel,
	uploading,
	onTriggerAttach,
	records,
	linkMenuRequestToken,
}: EditorToolbarProps) {
	const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
	const [selectedTextSnapshot, setSelectedTextSnapshot] = useState("");
	const toolbarRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		if (linkMenuRequestToken === 0) return;
		setSelectedTextSnapshot(viewRef.current ? readSelectedText(viewRef.current) : "");
		setOpenMenu("link");
	}, [linkMenuRequestToken, viewRef]);

	useEffect(() => {
		if (!openMenu) return;
		const onMouseDown = (event: MouseEvent) => {
			if (!toolbarRef.current?.contains(event.target as Node)) setOpenMenu(null);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setOpenMenu(null);
		};
		window.addEventListener("mousedown", onMouseDown);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("mousedown", onMouseDown);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [openMenu]);

	function toggleMenu(next: Exclude<OpenMenu, null>) {
		if (openMenu === next) {
			setOpenMenu(null);
			return;
		}
		if (next === "link") {
			setSelectedTextSnapshot(viewRef.current ? readSelectedText(viewRef.current) : "");
		}
		setOpenMenu(next);
	}

	return (
		<div
			ref={toolbarRef}
			role="toolbar"
			aria-label={labels.textStyle}
			className="relative flex flex-wrap items-center gap-1 border-b border-line-soft bg-surface px-2.5 py-1.5"
		>
			<button type="button" onClick={() => runEditorUndo(viewRef.current)} title={`${labels.undo} (Cmd/Ctrl+Z)`} aria-label={labels.undo} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 6h6a3.5 3.5 0 1 1 0 7H6" /><path d="M6.5 3.5 4 6l2.5 2.5" /></svg>
			</button>
			<button type="button" onClick={() => runEditorRedo(viewRef.current)} title={`${labels.redo} (Cmd/Ctrl+Shift+Z)`} aria-label={labels.redo} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M12 6H6a3.5 3.5 0 1 0 0 7h4" /><path d="M9.5 3.5 12 6 9.5 8.5" /></svg>
			</button>

			<span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />

			{/* Fixed-width 140px Text Style Dropdown */}
			<div className="relative shrink-0">
				<button
					type="button"
					aria-label={labels.textStyle}
					aria-expanded={openMenu === "style"}
					onClick={() => toggleMenu("style")}
					style={{ width: "140px" }}
					className="jr-toolbar-btn shrink-0 justify-between border border-line-soft px-2.5"
				>
					<span className="min-w-0 flex-1 truncate text-left text-xs font-medium text-ink">{labels.styles[activeStyle]}</span>
					<ChevronIcon />
				</button>
				{openMenu === "style" && (
					<StyleMenu
						activeStyle={activeStyle}
						labels={labels}
						onPick={(style) => {
							applyBlockStyle(viewRef.current, style);
							setOpenMenu(null);
						}}
					/>
				)}
			</div>

			<span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />

			<button type="button" onClick={() => applyInlineFormat(viewRef.current, "bold")} title={`${labels.bold} (Cmd/Ctrl+B)`} aria-label={labels.bold} className="jr-toolbar-btn font-bold">B</button>
			<button type="button" onClick={() => applyInlineFormat(viewRef.current, "italic")} title={`${labels.italic} (Cmd/Ctrl+I)`} aria-label={labels.italic} className="jr-toolbar-btn font-serif italic">I</button>
			<button type="button" onClick={() => applyInlineFormat(viewRef.current, "strike")} title={`${labels.strikethrough} (Cmd/Ctrl+Shift+X)`} aria-label={labels.strikethrough} className="jr-toolbar-btn line-through">S</button>
			<button type="button" onClick={() => applyInlineFormat(viewRef.current, "code")} title={`${labels.inlineCode} (Cmd/Ctrl+E)`} aria-label={labels.inlineCode} className="jr-toolbar-btn font-mono text-xs">&lt;/&gt;</button>

			<span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />

			<button type="button" onClick={() => applyLinePrefix(viewRef.current, "ul")} title={labels.bulletList} aria-label={labels.bulletList} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="3" cy="4.5" r="1" fill="currentColor" /><circle cx="3" cy="8" r="1" fill="currentColor" /><circle cx="3" cy="11.5" r="1" fill="currentColor" /><path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5" /></svg>
			</button>
			<button type="button" onClick={() => applyLinePrefix(viewRef.current, "ol")} title={labels.numberedList} aria-label={labels.numberedList} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M2.5 3.5h1v3M2 6.5h2M2.2 9.5h1.6l-1.6 2.5h1.8" /><path d="M6.5 4.5h7M6.5 8h7M6.5 11.5h7" /></svg>
			</button>
			<button type="button" onClick={() => applyLinePrefix(viewRef.current, "task")} title={labels.checklist} aria-label={labels.checklist} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2.2" /><path d="m5.2 8.2 2 2 3.8-4" /></svg>
			</button>
			<button type="button" onClick={() => applyLinePrefix(viewRef.current, "quote")} title={labels.quote} aria-label={labels.quote} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3.5 4v8M7 5.5h6M7 8h4.5M7 10.5h5.5" /></svg>
			</button>
			<button type="button" onClick={() => adjustLineIndent(viewRef.current, "out")} title={`${labels.outdent} (Shift+Tab)`} aria-label={labels.outdent} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M13 4H7M13 8H7M13 12H7M4.5 6 2.5 8l2 2" /></svg>
			</button>
			<button type="button" onClick={() => adjustLineIndent(viewRef.current, "in")} title={`${labels.indent} (Tab)`} aria-label={labels.indent} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M13 4H7M13 8H7M13 12H7M2.5 6l2 2-2 2" /></svg>
			</button>

			<span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />

			<div className="relative">
				<button type="button" onClick={() => toggleMenu("link")} title={`${labels.insertLink} (Cmd/Ctrl+K)`} aria-label={labels.insertLink} aria-expanded={openMenu === "link"} className="jr-toolbar-btn">
					<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M6.8 9.2a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5l-1.1 1.1" /><path d="M9.2 6.8a2.5 2.5 0 0 0-3.5 0l-2 2a2.5 2.5 0 0 0 3.5 3.5l1.1-1.1" /></svg>
				</button>
				{openMenu === "link" && (
					<LinkMenu
						initialText={selectedTextSnapshot}
						labels={labels}
						onInsert={(text, url) => {
							insertMarkdownLink(viewRef.current, text, url);
							setOpenMenu(null);
						}}
					/>
				)}
			</div>

			<div className="relative">
				<button type="button" onClick={() => toggleMenu("record")} title={labels.linkRecord} aria-label={labels.linkRecord} aria-expanded={openMenu === "record"} className="jr-toolbar-btn px-2 font-mono text-xs font-semibold text-accent-text">
					@ID
				</button>
				{openMenu === "record" && (
					<RecordPickerMenu
						records={records}
						labels={labels}
						onPick={(id) => {
							insertRecordToken(viewRef.current, id);
							setOpenMenu(null);
						}}
					/>
				)}
			</div>

			<button type="button" disabled={uploading} onClick={onTriggerAttach} title={attachLabel} aria-label={attachLabel} className="jr-toolbar-btn disabled:opacity-50">
				<svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.5" /><circle cx="5.7" cy="6.2" r="1.1" /><path d="m3.2 11.6 3.3-3.1 2.4 2.2 1.8-1.6 2.1 2.5" /></svg>
			</button>

			<div className="relative">
				<button type="button" onClick={() => toggleMenu("table")} title={labels.insertTable} aria-label={labels.insertTable} aria-expanded={openMenu === "table"} className="jr-toolbar-btn">
					<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.5" /><path d="M2 6.2h12M2 9.8h12M6.2 6.2v7.3M10.2 6.2v7.3" /></svg>
				</button>
				{openMenu === "table" && (
					<TableGridMenu
						labels={labels}
						onPick={(rows, cols) => {
							insertBlockSnippet(viewRef.current, buildMarkdownTable(rows, cols));
							setOpenMenu(null);
						}}
					/>
				)}
			</div>

			<div className="relative">
				<button type="button" onClick={() => toggleMenu("callout")} title={labels.insertCallout} aria-label={labels.insertCallout} aria-expanded={openMenu === "callout"} className="jr-toolbar-btn px-1.5">
					<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="8" cy="8" r="5.8" /><path d="M8 7.2v3.6M8 4.9h.01" /></svg>
					<ChevronIcon />
				</button>
				{openMenu === "callout" && (
					<ToolbarMenu className="w-44 p-1">
						{CALLOUT_OPTIONS.map((opt) => (
							<button key={opt.kind} type="button" onClick={() => { insertBlockSnippet(viewRef.current, buildCalloutBlock(opt.kind)); setOpenMenu(null); }} className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-xs hover:bg-hover">
								<span className={`size-2 rounded-circle ${opt.dotClass}`} />
								<span className="font-medium text-ink">{opt.label}</span>
							</button>
						))}
					</ToolbarMenu>
				)}
			</div>

			<div className="relative">
				<button type="button" onClick={() => toggleMenu("code")} title={labels.insertCodeBlock} aria-label={labels.insertCodeBlock} aria-expanded={openMenu === "code"} className="jr-toolbar-btn px-1.5 font-mono text-xs">
					<span>{"{ }"}</span>
					<ChevronIcon />
				</button>
				{openMenu === "code" && (
					<ToolbarMenu className="w-44 p-1 text-xs">
						{CODE_OPTIONS.map((opt) => (
							<button key={opt.lang} type="button" onClick={() => { insertBlockSnippet(viewRef.current, buildCodeBlock(opt.lang)); setOpenMenu(null); }} className={`w-full rounded-[6px] px-2.5 py-1.5 text-left hover:bg-hover ${opt.accent ? "font-medium text-accent-text" : "text-ink"}`}>
								{opt.label}
							</button>
						))}
					</ToolbarMenu>
				)}
			</div>

			<button type="button" onClick={() => insertBlockSnippet(viewRef.current, ["---", ""])} title={labels.divider} aria-label={labels.divider} className="jr-toolbar-btn">
				<svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2.5 8h11" /></svg>
			</button>
		</div>
	);
}
