import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { type CodeToken, codeLines, type TokenKind } from "../lib/code-tokens";
import { CopyPathButton, EditorFailureNotice, EditorIcon, useOpenInEditor } from "./OpenInEditor";
import { FileIcon } from "./TaskFileList";
import { Button } from "./ui";

interface TaskFileViewerProps {
	/** The file, by its path from the project root, as the task lists it. */
	path: string;
	/** Back to the task text. */
	onBack: () => void;
}

/** The URL keeps the task's path. Git may have moved the file since the task was written. */
type FileRead = { recordedPath: string; file: { path: string; content: string } } | { recordedPath: string; error: string };

const TOKEN_CLASS: Record<TokenKind, string> = {
	keyword: "text-syntax-keyword",
	string: "text-syntax-string",
	number: "text-syntax-number",
	comment: "italic text-ink-3",
};

/**
 * A file of the task, read-only, in place of the task text: Back, the path, the line count, Open in editor and Copy
 * path, then the numbered lines with light syntax coloring, or the server's reason when it does not show the file
 * (outside the project, missing, binary, too large). It reads the file again whenever its path changes. Borrowed from
 * Groma's source viewer.
 */
export default function TaskFileViewer({ path, onBack }: TaskFileViewerProps) {
	const { apiClient } = useBrowserAccess();
	const { t, tPlural } = useI18n();
	const [read, setRead] = useState<FileRead | null>(null);
	const editor = useOpenInEditor(path);

	useEffect(() => {
		// The answer for a file that is no longer shown is dropped, so a slow read cannot replace a newer one.
		let isShown = true;
		apiClient.fetchProjectFile(path).then(
			(file) => {
				if (isShown) setRead({ recordedPath: path, file });
			},
			(error: unknown) => {
				if (isShown) setRead({ recordedPath: path, error: error instanceof Error ? error.message : String(error) });
			},
		);
		return () => {
			isShown = false;
		};
	}, [apiClient, path]);

	// Until the answer for this path arrives, the file is loading; an answer for the previous file is not shown.
	const current = read?.recordedPath === path ? read : null;
	const file = current && "file" in current ? current.file : null;
	const currentPath = file?.path ?? path;
	const openInEditor = () => void editor.open(() => apiClient.openProjectFileInEditor(currentPath));
	const lines = useMemo(() => (file ? tokenizedLines(file.content, file.path) : null), [file]);

	return (
		<section aria-label={t("taskDetails.fileViewer")} className="min-w-0 overflow-hidden rounded-[10px] border border-line">
			<div className="flex min-h-[46px] flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-line-soft px-2 py-1.5">
				<Button
					variant="secondary"
					size="sm"
					onClick={onBack}
					leadingIcon={
						<svg viewBox="0 0 16 16" className="size-3.5 shrink-0" aria-hidden="true">
							<path d="M13 8H3.5M7 4 3 8l4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
						</svg>
					}
				>
					{t("common.back")}
				</Button>
				<span className="flex min-w-0 items-center gap-[7px] font-mono text-[12.5px] leading-[1.3] font-medium text-ink wrap-anywhere">
					<span className="flex shrink-0 text-ink-3">
						<FileIcon />
					</span>
					<span className="min-w-0">
						{currentPath !== path && <span className="text-ink-3">{path} → </span>}
						{currentPath}
					</span>
				</span>
				{lines && (
					<span className="font-mono text-xs whitespace-nowrap text-ink-3">
						{tPlural(lines.length, "taskDetails.lineOne", "taskDetails.lineOther")}
					</span>
				)}
				<span className="ml-auto flex items-center gap-1">
					<Button
						variant="secondary"
						size="sm"
						leadingIcon={<EditorIcon />}
						onClick={openInEditor}
						disabled={editor.pending}
					>
						{t("taskDetails.openInEditor")}
					</Button>
					{current && <CopyPathButton path={currentPath} />}
				</span>
			</div>
			{editor.failure && (
				<div className="border-b border-line-soft p-2">
					<EditorFailureNotice failure={editor.failure} onDismiss={editor.dismiss} />
				</div>
			)}
			{lines ? (
				<ol
					aria-label={currentPath}
					// The list scrolls sideways for long lines, so it takes keyboard focus to scroll with the arrow keys.
					tabIndex={0}
					// The line numbers' column fits the longest number.
					style={{ "--line-number-width": `${String(lines.length).length + 2}ch`, tabSize: 4 } as CSSProperties}
					className="overflow-x-auto pt-3 pb-4 font-mono text-[12.5px] leading-[1.72] focus-ring focus-visible:-outline-offset-2"
				>
					{lines.map((tokens, index) => (
						// The lines of a file never move, so the line number is their identity.
						<li key={index} className="grid min-w-max grid-cols-[var(--line-number-width)_minmax(0,1fr)] pr-[18px] pl-1.5 hover:bg-hover">
							{/* Line numbers are not read out and not copied with the code. */}
							<span aria-hidden="true" className="pr-[1.5ch] text-right text-ink-3 select-none">
								{index + 1}
							</span>
							<code className="whitespace-pre text-ink">
								{tokens.map((token, tokenIndex) =>
									token.kind ? (
										<span key={tokenIndex} className={TOKEN_CLASS[token.kind]}>
											{token.text}
										</span>
									) : (
										token.text
									),
								)}
							</code>
						</li>
					))}
				</ol>
			) : (
				<p role="status" className="px-4 py-3 text-sm text-ink-2">
					{current && "error" in current ? current.error : t("common.loadingEllipsis")}
				</p>
			)}
		</section>
	);
}

/**
 * The lines of a file, each as its tokens: colored for the kinds of file the viewer colors, one plain token otherwise.
 * A final line break does not start another line, as editors count lines.
 */
function tokenizedLines(content: string, path: string): CodeToken[][] {
	const lines = content.replace(/\r\n/g, "\n").split("\n");
	if (lines.at(-1) === "") lines.pop();
	return codeLines(path, lines);
}
