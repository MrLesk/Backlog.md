import { useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/api";

/** Why a file did not open in the editor, and the path the person can copy to open it another way. */
interface EditorFailure {
	message: string;
	path?: string;
}

/**
 * The state of one Open in editor control: the file rows of a panel, the head of the file viewer, or the head of a
 * document or a decision. Every request starts an editor, so it sends one request at a time. It keeps the reason of
 * the last failure, shown next to the control, until it is dismissed or the next request starts.
 *
 * `owner` is what the control opens when it is used on a page that can change what it shows: the file of the viewer,
 * the ID of a document or a decision. A failure belongs to the owner it was asked for, and is not shown once the page
 * shows another file or record.
 */
export function useOpenInEditor(owner = "") {
	const requestRunning = useRef(false);
	const [pending, setPending] = useState(false);
	const [failure, setFailure] = useState<(EditorFailure & { owner: string }) | null>(null);

	const open = async (request: () => Promise<void>) => {
		if (requestRunning.current) return;
		const requestOwner = owner;
		requestRunning.current = true;
		setPending(true);
		setFailure(null);
		try {
			await request();
		} catch (error) {
			setFailure({ ...editorFailureOf(error), owner: requestOwner });
		} finally {
			requestRunning.current = false;
			setPending(false);
		}
	};

	return { open, pending, failure: failure?.owner === owner ? failure : null, dismiss: () => setFailure(null) };
}

/** The server's reason, and the path it names to copy, from a failed Open in editor request. */
function editorFailureOf(error: unknown): EditorFailure {
	const message = error instanceof Error ? error.message : String(error);
	const data = error instanceof ApiError ? (error.data as { path?: unknown } | undefined) : undefined;
	return { message, path: typeof data?.path === "string" ? data.path : undefined };
}

/** Why a file did not open in the editor, with its path to copy, next to the control that was used. */
export function EditorFailureNotice({ failure, onDismiss }: { failure: EditorFailure; onDismiss: () => void }) {
	return (
		<div role="alert" className="flex flex-col gap-2 rounded-control bg-surface-2 px-3 py-2.5 text-[13px] leading-snug text-ink-2">
			<p className="wrap-anywhere">{failure.message}</p>
			<div className="flex items-center gap-1.5">
				{failure.path && (
					<>
						<code className="min-w-0 flex-1 font-mono text-[11.5px] text-ink wrap-anywhere select-all">{failure.path}</code>
						<CopyPathButton path={failure.path} />
					</>
				)}
				<button
					type="button"
					onClick={onDismiss}
					className="ml-auto inline-flex compact-control shrink-0 items-center px-2 text-xs font-medium text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring"
				>
					Dismiss
				</button>
			</div>
		</div>
	);
}

/**
 * Open in editor in the head of a document or a decision page, styled like the Edit button beside it until those pages
 * are restyled (BACK-832, BACK-833).
 */
export function RecordEditorButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:ring-offset-2 dark:focus:ring-offset-gray-900 transition-colors duration-200 disabled:opacity-50"
		>
			<EditorIcon className="w-4 h-4 mr-2" />
			Open in editor
		</button>
	);
}

/** Why a document or a decision did not open in the editor, under the head of its page, where a refused archive shows. */
export function RecordEditorFailure({ failure, onDismiss }: { failure: EditorFailure; onDismiss: () => void }) {
	return (
		<div className="max-w-4xl mx-auto px-8 pb-4">
			<EditorFailureNotice failure={failure} onDismiss={onDismiss} />
		</div>
	);
}

/**
 * Copies a file path to the clipboard and confirms it for a moment. The browser offers the clipboard only on a
 * secure page, such as the default local address; elsewhere the button is left out and the path stays selectable.
 */
export function CopyPathButton({ path }: { path: string }) {
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), 1500);
		return () => clearTimeout(timer);
	}, [copied]);

	if (!navigator.clipboard) return null;
	const label = copied ? "Path copied" : "Copy path";
	return (
		<button
			type="button"
			// When the browser refuses the copy, the path stays on screen to copy by hand.
			onClick={() => void navigator.clipboard.writeText(path).then(() => setCopied(true), () => undefined)}
			aria-label={label}
			title={label}
			className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring"
		>
			<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
				{copied ? (
					<path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
				) : (
					<path
						d="M5.5 5.5h8v8h-8zM10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.4"
						strokeLinejoin="round"
					/>
				)}
			</svg>
		</button>
	);
}

/** The mark of Open in editor: angle brackets around a slash, as drawn. */
export function EditorIcon({ className = "size-3.5" }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" className={className} aria-hidden="true">
			<path
				d="m5.5 5-3 3 3 3M10.5 5l3 3-3 3M9 3.5 7 12.5"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}
