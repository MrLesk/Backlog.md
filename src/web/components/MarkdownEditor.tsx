import MDEditor from "@uiw/react-md-editor";
import { type ClipboardEvent, type DragEvent, useEffect, useId, useRef, useState } from "react";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import MermaidMarkdown from "./MermaidMarkdown";

export type MarkdownEditorViewMode = "write" | "split" | "preview";

interface MarkdownEditorProps {
	value: string;
	onChange: (value: string) => void;
	/** In pixels, or a CSS length such as "65vh". The person can drag the editor taller. */
	height: number | string;
	/** The accessible name of the text, such as "Context". Without one, the library names it "Markdown editor". */
	label?: string;
	placeholder?: string;
	/** Explicit dirty flag; defaults to comparing `value` against the initial value when mounted. */
	dirty?: boolean;
	defaultMode?: MarkdownEditorViewMode;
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

/**
 * The Markdown editor of the task, document and decision pages: Write / Split / Preview modes, drag-and-drop and
 * clipboard image/PDF attachment into `backlog/assets/`, and unsaved-changes tab unload protection.
 */
export default function MarkdownEditor({
	value,
	onChange,
	height,
	label,
	placeholder,
	dirty,
	defaultMode = "write",
}: MarkdownEditorProps) {
	const { theme } = useTheme();
	const { canWrite, apiClient } = useBrowserAccess();
	const { t } = useI18n();
	const [mode, setMode] = useState<MarkdownEditorViewMode>(defaultMode);
	const [isDraggingFiles, setIsDraggingFiles] = useState(false);
	const [uploadingCount, setUploadingCount] = useState(0);
	const [uploadError, setUploadError] = useState("");
	const containerRef = useRef<HTMLDivElement | null>(null);
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const dragDepthRef = useRef(0);
	const uploadTokenCounterRef = useRef(0);
	const initialValueRef = useRef(value);
	const latestValueRef = useRef(value);
	latestValueRef.current = value;
	const fileInputId = useId();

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

	function applyNextValue(next: string) {
		latestValueRef.current = next;
		onChange(next);
	}

	async function uploadFiles(files: File[]) {
		if (!canWrite || files.length === 0) return;
		setUploadError("");
		const textarea = containerRef.current?.querySelector("textarea") ?? null;
		const current = latestValueRef.current;
		const start = textarea ? (textarea.selectionStart ?? current.length) : current.length;
		const end = textarea ? (textarea.selectionEnd ?? start) : start;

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

	function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
		if (!canWrite) return;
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
		if (files.length > 0) {
			void uploadFiles(files);
		}
	}

	const resolvedHeight = cssHeight(height);
	const modeOptions: Array<{ key: MarkdownEditorViewMode; label: string }> = [
		{ key: "write", label: t("editor.write") },
		{ key: "split", label: t("editor.split") },
		{ key: "preview", label: t("editor.preview") },
	];

	return (
		<div
			ref={containerRef}
			onPaste={handlePaste}
			onDragEnter={handleDragEnter}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onDrop={handleDrop}
			className={`task-markdown relative overflow-hidden rounded-control border bg-surface ${
				isDraggingFiles ? "border-accent-strong ring-2 ring-accent-strong/30" : "border-line"
			}`}
		>
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-surface-2/60 px-2.5 py-1.5">
				<div role="group" aria-label={t("editor.modeLabel")} className="inline-flex gap-0.5 rounded-[7px] bg-surface-2 p-0.5">
					{modeOptions.map((option) => (
						<button
							key={option.key}
							type="button"
							aria-pressed={mode === option.key}
							onClick={() => setMode(option.key)}
							className="rounded-[5px] px-2 py-0.5 text-xs font-medium text-ink-2 hover:text-ink focus-ring aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-line"
						>
							{option.label}
						</button>
					))}
				</div>
				{canWrite && (
					<AttachAssetButton
						inputId={fileInputId}
						inputRef={fileInputRef}
						disabled={uploadingCount > 0}
						label={t("editor.attachFile")}
						onFilesSelected={(selected) => void uploadFiles(selected)}
					/>
				)}
			</div>
			{uploadError && (
				<div role="alert" className="flex items-center justify-between gap-2 border-b border-blocked/40 bg-blocked-bg px-3 py-1.5 text-xs text-blocked">
					<span className="min-w-0 break-words">{uploadError}</span>
					<button
						type="button"
						aria-label={t("common.dismiss")}
						onClick={() => setUploadError("")}
						className="shrink-0 rounded px-1 hover:bg-hover focus-ring"
					>
						×
					</button>
				</div>
			)}
			{mode === "write" ? (
				<MDEditor
					value={value}
					onChange={(next) => applyNextValue(next ?? "")}
					preview="edit"
					height={height}
					data-color-mode={theme}
					textareaProps={{ "aria-label": label, placeholder }}
				/>
			) : mode === "split" ? (
				<div className="grid grid-cols-1 divide-y divide-line-soft md:grid-cols-2 md:divide-x md:divide-y-0">
					<div className="min-w-0">
						<MDEditor
							value={value}
							onChange={(next) => applyNextValue(next ?? "")}
							preview="edit"
							height={height}
							data-color-mode={theme}
							textareaProps={{ "aria-label": label, placeholder }}
						/>
					</div>
					<div
						className="record-markdown min-w-0 overflow-auto p-3.5"
						style={{ height: resolvedHeight }}
						data-color-mode={theme}
					>
						{value.trim() ? (
							<MermaidMarkdown source={value} theme={theme} />
						) : (
							<p className="text-sm text-ink-3">{placeholder ?? ""}</p>
						)}
					</div>
				</div>
			) : (
				<div
					className="record-markdown overflow-auto p-4"
					style={{ minHeight: resolvedHeight }}
					data-color-mode={theme}
				>
					{value.trim() ? (
						<MermaidMarkdown source={value} theme={theme} />
					) : (
						<p className="text-sm text-ink-3">{placeholder ?? ""}</p>
					)}
				</div>
			)}
			{isDraggingFiles && (
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-surface/80 backdrop-blur-[1px]"
				>
					<span className="rounded-control border border-accent-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink shadow-sm">
						{t("editor.dropToAttach")}
					</span>
				</div>
			)}
		</div>
	);
}

function AttachAssetButton({
	inputId,
	inputRef,
	disabled,
	label,
	onFilesSelected,
}: {
	inputId: string;
	inputRef: React.RefObject<HTMLInputElement | null>;
	disabled: boolean;
	label: string;
	onFilesSelected: (files: File[]) => void;
}) {
	return (
		<div className="flex items-center gap-2">
			<input
				ref={inputRef}
				id={inputId}
				type="file"
				accept="image/*,application/pdf"
				multiple
				className="sr-only"
				onChange={(event) => {
					const selected = Array.from(event.currentTarget.files ?? []).filter(isUploadableAsset);
					event.currentTarget.value = "";
					if (selected.length > 0) onFilesSelected(selected);
				}}
			/>
			<button
				type="button"
				disabled={disabled}
				onClick={() => inputRef.current?.click()}
				className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-2 py-1 text-xs font-medium text-ink-2 hover:bg-hover hover:text-ink focus-ring disabled:opacity-50"
			>
				<svg
					viewBox="0 0 16 16"
					className="size-3.5 shrink-0"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
					strokeLinejoin="round"
					aria-hidden="true"
				>
					<rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.5" />
					<circle cx="5.7" cy="6.2" r="1.1" />
					<path d="m3.2 11.6 3.3-3.1 2.4 2.2 1.8-1.6 2.1 2.5" />
				</svg>
				{label}
			</button>
		</div>
	);
}
