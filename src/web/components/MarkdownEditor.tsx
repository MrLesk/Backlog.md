import { EditorState } from "@codemirror/state";
import { EditorView, placeholder as cmPlaceholder } from "@codemirror/view";
import {
	type ClipboardEvent,
	type DragEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useRecordLinkIndices } from "../contexts/TaskIdIndexContext";
import { useTheme } from "../contexts/ThemeContext";
import {
	buildOpenPanelNavigation,
	listAllLinkableRecords,
	type ResolvedRecordLink,
} from "../lib/record-panel";
import MermaidMarkdown from "./MermaidMarkdown";
import {
	createEditorCompartments,
	createMarkdownEditorState,
	ensureDomRangeRects,
	type HoverRecordPayload,
	refreshEditorDecorations,
} from "./markdown-editor/codemirror-setup";
import type { BlockStyleKey } from "./markdown-editor/commands";
import EditorToolbar from "./markdown-editor/EditorToolbar";
import { type EditorToolbarLabels, getEditorToolbarLabels } from "./markdown-editor/labels";
import { ChevronDownIcon, CloseIcon, IconButton, SegmentedControl } from "./ui";

export type MarkdownEditorViewMode = "write" | "split" | "preview";

const EDITOR_MODE_STORAGE_KEY = "backlog.markdownEditorMode";

function readPersistedEditorMode(fallback: MarkdownEditorViewMode): MarkdownEditorViewMode {
	if (typeof window === "undefined") return fallback;
	try {
		const saved = window.localStorage?.getItem(EDITOR_MODE_STORAGE_KEY);
		if (saved === "write" || saved === "split" || saved === "preview") return saved;
	} catch {
		// Storage unavailable
	}
	return fallback;
}

function writePersistedEditorMode(mode: MarkdownEditorViewMode): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage?.setItem(EDITOR_MODE_STORAGE_KEY, mode);
	} catch {
		// Storage unavailable
	}
}

interface MarkdownEditorProps {
	value: string;
	onChange: (value: string) => void;
	/** In pixels, or a CSS length such as "65vh". */
	height: number | string;
	/** The accessible name of the text, such as "Context". Without one, defaults to "Markdown editor". */
	label?: string;
	placeholder?: string;
	/** Explicit dirty flag; defaults to comparing `value` against the initial value when mounted. */
	dirty?: boolean;
	defaultMode?: MarkdownEditorViewMode;
	/** Put attachments and a formatting toggle beside the view switch in a short form. */
	compact?: boolean;
}

const SUPPORTED_ASSET_EXTENSIONS = /\.(png|jpe?g|gif|webp|svg|avif|pdf)$/i;

function isUploadableAsset(file: File): boolean {
	if (file.type.startsWith("image/") || file.type === "application/pdf") return true;
	return SUPPORTED_ASSET_EXTENSIONS.test(file.name);
}

function extractClipboardFiles(data: DataTransfer | null): File[] {
	if (!data) return [];
	const direct = Array.from(data.files ?? []).filter(isUploadableAsset);
	if (direct.length > 0) return direct;
	const fromItems: File[] = [];
	for (const item of Array.from(data.items ?? [])) {
		if (item.kind !== "file") continue;
		const file = item.getAsFile();
		if (file && isUploadableAsset(file)) fromItems.push(file);
	}
	return fromItems;
}

function cssHeight(height: number | string): string {
	return typeof height === "number" ? `${height}px` : height;
}

function RecordHoverCard({
	record,
	top,
	left,
	labels,
	onOpenPanel,
	onMouseEnter,
	onMouseLeave,
}: {
	record: ResolvedRecordLink;
	top: number;
	left: number;
	labels: EditorToolbarLabels;
	/** Absent where no side panel can show the record: the card then offers only the new tab. */
	onOpenPanel?: () => void;
	onMouseEnter: () => void;
	onMouseLeave: () => void;
}) {
	return (
		<div
			onMouseEnter={onMouseEnter}
			onMouseLeave={onMouseLeave}
			style={{ top: `${top}px`, left: `${left}px` }}
			className="absolute z-50 w-72 rounded-[9px] border border-line bg-surface p-2.5 text-xs shadow-xl"
		>
			<div className="mb-1 flex items-center justify-between gap-2">
				<span className="font-mono font-semibold text-accent-text">
					{record.id} · {record.kind}
				</span>
				{record.status && (
					<span className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-ink-2">
						{record.status}
					</span>
				)}
			</div>
			<div className="mb-2 line-clamp-2 font-medium text-ink">{record.title}</div>
			<div className="flex items-center justify-between gap-2 border-t border-line-soft pt-1.5">
				{onOpenPanel && (
					<a
						href={record.href}
						onClick={(event) => {
							if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
							event.preventDefault();
							onOpenPanel();
						}}
						className="font-medium text-accent-text hover:underline focus-ring"
					>
						{labels.openInPanel}
					</a>
				)}
				<a
					href={record.href}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex items-center gap-1 font-medium text-ink-2 hover:text-ink hover:underline focus-ring"
				>
					<span>{labels.openInNewTab}</span>
					<span aria-hidden="true">&#8599;</span>
				</a>
			</div>
		</div>
	);
}

/**
 * The Markdown editor of the task, document and decision pages: CodeMirror 6 zero-shift Write surface,
 * Write / Split / Preview tabs persisted in localStorage, Jira/GitHub rich formatting toolbar, drag-and-drop and
 * clipboard image/PDF attachment into `backlog/assets/`, rich HTML paste-as-Markdown, Write-mode record hover cards,
 * and unsaved-changes tab unload protection.
 */
export default function MarkdownEditor({
	value: givenValue,
	onChange,
	height,
	label,
	placeholder,
	dirty,
	defaultMode,
	compact = false,
}: MarkdownEditorProps) {
	// CodeMirror turns every line ending into \n. Convert the text first, so that this alone does not count as an edit.
	const value = givenValue.replace(/\r\n?/g, "\n");
	const { theme } = useTheme();
	const { canWrite, apiClient, projectId, workspaceRecords } = useBrowserAccess();
	const { t, locale } = useI18n();
	const recordLinkIndices = useRecordLinkIndices();
	const location = useAddressBarLocation();
	const navigate = useNavigate();
	const toolbarLabels = useMemo(() => getEditorToolbarLabels(locale), [locale]);

	const [mode, setMode] = useState<MarkdownEditorViewMode>(() =>
		defaultMode ?? readPersistedEditorMode("write"),
	);
	const [activeStyle, setActiveStyle] = useState<BlockStyleKey>("p");
	const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
	const [linkMenuToken, setLinkMenuToken] = useState(0);
	const [showFormatting, setShowFormatting] = useState(true);
	const [isDraggingFiles, setIsDraggingFiles] = useState(false);
	const [uploadingCount, setUploadingCount] = useState(0);
	const [uploadError, setUploadError] = useState("");
	const [hoverCard, setHoverCard] = useState<{ record: ResolvedRecordLink; top: number; left: number } | null>(null);

	const containerRef = useRef<HTMLDivElement | null>(null);
	const cmHostRef = useRef<HTMLDivElement | null>(null);
	const cmViewRef = useRef<EditorView | null>(null);
	const compartmentsRef = useRef(createEditorCompartments());
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const hoverHideTimerRef = useRef<number | null>(null);
	const dragDepthRef = useRef(0);
	const uploadTokenCounterRef = useRef(0);
	const initialValueRef = useRef(value);
	const latestValueRef = useRef(value);
	latestValueRef.current = value;
	const fileInputId = useId();

	const linkableRecords = useMemo(
		() => listAllLinkableRecords(recordLinkIndices, projectId, workspaceRecords),
		[recordLinkIndices, projectId, workspaceRecords],
	);

	const hasUnsavedChanges = canWrite && (dirty ?? value !== initialValueRef.current);

	useEffect(() => {
		if (!hasUnsavedChanges) return;
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			event.preventDefault();
			event.returnValue = "";
		};
		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => window.removeEventListener("beforeunload", handleBeforeUnload);
	}, [hasUnsavedChanges]);

	function selectMode(nextMode: MarkdownEditorViewMode) {
		setMode(nextMode);
		if (!compact) writePersistedEditorMode(nextMode);
	}

	function applyNextValue(next: string) {
		// CodeMirror also reports text that came in through `value`. Only other text is an edit.
		if (next === latestValueRef.current) return;
		latestValueRef.current = next;
		onChange(next);
	}

	async function uploadFiles(files: File[]) {
		if (!canWrite || files.length === 0) return;
		setUploadError("");
		const view = cmViewRef.current;
		const current = latestValueRef.current;
		const start = view ? view.state.selection.main.from : current.length;
		const end = view ? view.state.selection.main.to : start;

		const jobs = files.map((file) => {
			uploadTokenCounterRef.current += 1;
			const name = file.name || `pasted-image-${uploadTokenCounterRef.current}.png`;
			const placeholderToken = `![${t("editor.uploading", { name })}](#uploading-${uploadTokenCounterRef.current})`;
			return { file, name, placeholderToken };
		});

		const block = jobs.map((job) => job.placeholderToken).join("\n");
		const before = current.slice(0, start);
		const after = current.slice(end);
		const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
		const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
		const inserted = `${before}${needsLeadingSpace ? "\n" : ""}${block}${needsTrailingSpace ? "\n" : ""}${after}`;
		applyNextValue(inserted);
		setUploadingCount((count) => count + jobs.length);

		for (const job of jobs) {
			try {
				const saved = await apiClient.uploadAsset(job.file, job.name);
				applyNextValue(latestValueRef.current.replace(job.placeholderToken, saved.markdown));
			} catch (error) {
				const cleaned = latestValueRef.current
					.replace(`\n${job.placeholderToken}`, "")
					.replace(job.placeholderToken, "");
				applyNextValue(cleaned);
				setUploadError(error instanceof Error ? error.message : String(error));
			} finally {
				setUploadingCount((count) => Math.max(0, count - 1));
			}
		}
	}

	const callbacksRef = useRef({
		onDocChange: (next: string) => applyNextValue(next),
		onCursorUpdate: (style: BlockStyleKey, pos: { line: number; col: number }) => {
			setActiveStyle(style);
			setCursorPos(pos);
		},
		onOpenLinkDialog: () => {
			setShowFormatting(true);
			setLinkMenuToken((token) => token + 1);
		},
		onPasteFiles: (data: DataTransfer | null) => {
			if (!canWrite) return false;
			const files = extractClipboardFiles(data);
			if (files.length === 0) return false;
			void uploadFiles(files);
			return true;
		},
		onHoverRecord: (payload: HoverRecordPayload | null) => {
			if (hoverHideTimerRef.current !== null) {
				window.clearTimeout(hoverHideTimerRef.current);
				hoverHideTimerRef.current = null;
			}
			if (!payload) {
				hoverHideTimerRef.current = window.setTimeout(() => setHoverCard(null), 180);
				return;
			}
			const shellRect = containerRef.current?.getBoundingClientRect();
			if (!shellRect) return;
			const top = Math.max(8, payload.rect.bottom - shellRect.top + 6);
			const left = Math.min(Math.max(8, shellRect.width - 296), Math.max(8, payload.rect.left - shellRect.left));
			setHoverCard({ record: payload.record, top, left });
		},
		getRecordContext: () => ({ indices: recordLinkIndices, projectId, workspaceRecords }),
	});
	callbacksRef.current.onDocChange = (next: string) => applyNextValue(next);
	callbacksRef.current.onPasteFiles = (data: DataTransfer | null) => {
		if (!canWrite) return false;
		const files = extractClipboardFiles(data);
		if (files.length === 0) return false;
		void uploadFiles(files);
		return true;
	};
	callbacksRef.current.getRecordContext = () => ({ indices: recordLinkIndices, projectId, workspaceRecords });

	// Mount / unmount CodeMirror 6 when Write or Split mode is visible
	const showWritePane = mode !== "preview";
	useEffect(() => {
		if (!showWritePane || !cmHostRef.current) return;
		ensureDomRangeRects(cmHostRef.current);
		const state = createMarkdownEditorState({
			initialDoc: latestValueRef.current,
			canWrite,
			label,
			placeholder,
			compartments: compartmentsRef.current,
			callbacksRef,
		});
		const view = new EditorView({ state, parent: cmHostRef.current });
		cmViewRef.current = view;
		return () => {
			view.destroy();
			cmViewRef.current = null;
		};
	}, [showWritePane]);

	// Sync external value updates into CodeMirror without disturbing in-flight edits
	useEffect(() => {
		const view = cmViewRef.current;
		if (!view) return;
		const currentDoc = view.state.doc.toString();
		if (currentDoc !== value) {
			const clampedAnchor = Math.min(view.state.selection.main.anchor, value.length);
			view.dispatch({
				changes: { from: 0, to: currentDoc.length, insert: value },
				selection: { anchor: clampedAnchor },
			});
		}
	}, [value]);

	// Reconfigure compartments when props or link indices change
	useEffect(() => {
		const view = cmViewRef.current;
		if (!view) return;
		const comp = compartmentsRef.current;
		view.dispatch({
			effects: [
				comp.readOnly.reconfigure([EditorState.readOnly.of(!canWrite), EditorView.editable.of(canWrite)]),
				comp.placeholder.reconfigure(placeholder ? cmPlaceholder(placeholder) : []),
				comp.ariaLabel.reconfigure(EditorView.contentAttributes.of({ "aria-label": label ?? "Markdown editor" })),
			],
		});
	}, [canWrite, label, placeholder]);

	useEffect(() => {
		refreshEditorDecorations(cmViewRef.current, compartmentsRef.current, () => ({
			indices: recordLinkIndices,
			projectId,
			workspaceRecords,
		}));
	}, [recordLinkIndices, projectId, workspaceRecords]);

	function handleContainerPaste(event: ClipboardEvent<HTMLDivElement>) {
		if (!canWrite || event.defaultPrevented) return;
		const files = extractClipboardFiles(event.clipboardData);
		if (files.length === 0) return;
		event.preventDefault();
		void uploadFiles(files);
	}

	function hasDraggedFiles(event: DragEvent<HTMLDivElement>): boolean {
		return Array.from(event.dataTransfer?.types ?? []).includes("Files");
	}

	function handleDragEnter(event: DragEvent<HTMLDivElement>) {
		if (!canWrite || !hasDraggedFiles(event)) return;
		event.preventDefault();
		dragDepthRef.current += 1;
		setIsDraggingFiles(true);
	}

	function handleDragOver(event: DragEvent<HTMLDivElement>) {
		if (!canWrite || !hasDraggedFiles(event)) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
		if (!isDraggingFiles) setIsDraggingFiles(true);
	}

	function handleDragLeave(event: DragEvent<HTMLDivElement>) {
		if (!canWrite || !hasDraggedFiles(event)) return;
		event.preventDefault();
		dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
		if (dragDepthRef.current === 0) setIsDraggingFiles(false);
	}

	function handleDrop(event: DragEvent<HTMLDivElement>) {
		if (!canWrite || !hasDraggedFiles(event)) return;
		event.preventDefault();
		dragDepthRef.current = 0;
		setIsDraggingFiles(false);
		const files = Array.from(event.dataTransfer?.files ?? []).filter(isUploadableAsset);
		if (files.length > 0) void uploadFiles(files);
	}

	const resolvedHeight = cssHeight(height);
	const attachButton = (
		<button
			type="button"
			disabled={uploadingCount > 0}
			onClick={() => fileInputRef.current?.click()}
			title={t("editor.attachFile")}
			aria-label={compact ? t("editor.attachFile") : undefined}
			className={compact ? "jr-toolbar-btn focus-ring disabled:opacity-50" : "inline-flex items-center gap-1.5 text-left text-ink-2 hover:text-ink hover:underline focus-ring disabled:opacity-50"}
		>
			<svg className="size-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
				<path d="M13.5 7.5 7.8 13.2a3.2 3.2 0 0 1-4.5-4.5l5.7-5.7a2.1 2.1 0 0 1 3 3L6.3 11.7a1 1 0 0 1-1.4-1.4L10 5.2" />
			</svg>
			{!compact && <span>{toolbarLabels.footerAttachHint}</span>}
		</button>
	);
	const bodyGridClass =
		mode === "split"
			? "grid grid-cols-1 divide-y divide-line-soft md:grid-cols-2 md:divide-x md:divide-y-0"
			: "grid grid-cols-1";
	const modeOptions: Array<{ key: MarkdownEditorViewMode; label: string }> = [
		{ key: "write", label: t("editor.write") },
		{ key: "split", label: t("editor.split") },
		{ key: "preview", label: t("editor.preview") },
	];

	return (
		<div
			ref={containerRef}
			onPaste={handleContainerPaste}
			onDragEnter={handleDragEnter}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onDrop={handleDrop}
			className={`task-markdown relative rounded-[10px] border bg-surface ${
				isDraggingFiles ? "border-accent-strong ring-2 ring-accent-strong/30" : "border-line"
			}`}
		>
			{/* Hidden file input shared by toolbar and footer */}
			<input
				ref={fileInputRef}
				id={fileInputId}
				type="file"
				accept="image/*,application/pdf"
				tabIndex={-1}
				multiple
				className="sr-only"
				onChange={(event) => {
					const selected = Array.from(event.currentTarget.files ?? []).filter(isUploadableAsset);
					event.currentTarget.value = "";
					if (selected.length > 0) void uploadFiles(selected);
				}}
			/>

			{/* Editor Header Mode Switch */}
			<div className="flex flex-wrap items-center justify-between gap-2 rounded-t-[10px] border-b border-line bg-surface-2/60 px-2.5 py-1.5">
				<SegmentedControl
					label={t("editor.modeLabel")}
					size="sm"
					options={modeOptions.map((option) => ({ value: option.key, label: option.label }))}
					value={mode}
					onChange={selectMode}
				/>
				{compact && canWrite && showWritePane && (
					<div className="flex items-center gap-1">
						{!showFormatting && attachButton}
						<button
							type="button"
							aria-label={`Aa · ${toolbarLabels.textStyle}`}
							title={toolbarLabels.textStyle}
							aria-expanded={showFormatting}
							onClick={() => {
								setLinkMenuToken(0);
								setShowFormatting(!showFormatting);
							}}
							className="jr-toolbar-btn gap-1 px-2 focus-ring"
						>
							Aa <ChevronDownIcon className={`size-3 ${showFormatting ? "rotate-180" : ""}`} />
						</button>
					</div>
				)}
			</div>

			{/* Jira-style Rich Formatting Toolbar */}
			{canWrite && showWritePane && showFormatting && (
				<EditorToolbar
					viewRef={cmViewRef}
					activeStyle={activeStyle}
					labels={toolbarLabels}
					attachLabel={t("editor.attachFile")}
					uploading={uploadingCount > 0}
					onTriggerAttach={() => fileInputRef.current?.click()}
					records={linkableRecords}
					linkMenuRequestToken={linkMenuToken}
				/>
			)}

			{uploadError && (
				<div role="alert" className="flex items-center justify-between gap-2 border-b border-blocked/40 bg-blocked-bg px-3 py-1.5 text-xs text-blocked">
					<span className="min-w-0 break-words">{uploadError}</span>
					<IconButton
						label={t("common.dismiss")}
						size="sm"
						onClick={() => setUploadError("")}
						className="text-blocked hover:text-blocked"
					>
						<CloseIcon className="size-3.5 shrink-0" />
					</IconButton>
				</div>
			)}

			{/* Editor & Preview Panes */}
			<div className={bodyGridClass}>
				{showWritePane && (
					<div
						ref={cmHostRef}
						className={compact ? "bl-cm-host min-w-0 overflow-hidden rounded-b-[9px]" : "bl-cm-host min-w-0"}
						style={{ height: resolvedHeight }}
					/>
				)}
				{mode !== "write" && (
					<div
						className="record-markdown min-w-0 overflow-auto p-4"
						style={mode === "split" ? { height: resolvedHeight } : { minHeight: resolvedHeight }}
						data-color-mode={theme}
					>
						{value.trim() ? (
							<MermaidMarkdown source={value} theme={theme} />
						) : (
							<p className="text-sm text-ink-3">{placeholder ?? ""}</p>
						)}
					</div>
				)}
			</div>

			{/* GitHub-style Footer Bar */}
			{!compact && canWrite && showWritePane && (
				<div className="flex flex-wrap items-center justify-between gap-2 rounded-b-[10px] border-t border-line-soft bg-surface-2 px-3 py-1.5 text-xs text-ink-3">
					{attachButton}
					<span className="font-mono">
						Ln {cursorPos.line}, Col {cursorPos.col}
					</span>
				</div>
			)}

			{/* Write-mode Record Hover Preview Card */}
			{hoverCard && (
				<RecordHoverCard
					record={hoverCard.record}
					top={hoverCard.top}
					left={hoverCard.left}
					labels={toolbarLabels}
					onMouseEnter={() => {
						if (hoverHideTimerRef.current !== null) {
							window.clearTimeout(hoverHideTimerRef.current);
							hoverHideTimerRef.current = null;
						}
					}}
					onMouseLeave={() => setHoverCard(null)}
					// The workspace's document and decision pages have no task panel.
					onOpenPanel={hoverCard.record.kind === "task" && workspaceRecords ? undefined : () => {
						const nav = buildOpenPanelNavigation(location, {
							kind: hoverCard.record.kind,
							id: hoverCard.record.id,
						}, containerRef.current?.closest<HTMLElement>("[data-panel-scroll-body]")?.scrollTop);
						setHoverCard(null);
						navigate(nav.to, { state: nav.state, replace: nav.replace });
					}}
				/>
			)}

			{isDraggingFiles && (
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[10px] bg-surface/80 backdrop-blur-[1px]"
				>
					<span className="rounded-control border border-accent-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink shadow-sm">
						{t("editor.dropToAttach")}
					</span>
				</div>
			)}
		</div>
	);
}
