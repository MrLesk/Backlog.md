import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../contexts/I18nContext";
import { PlusIcon, SpinnerIcon } from "./ui";

interface ColumnQuickAddProps {
	status: string;
	isOpen: boolean;
	onOpen: () => void;
	onClose: () => void;
	/** Resolves to whether the task was created. The typed title stays when it was not. */
	onSubmit: (title: string) => Promise<boolean>;
}

/**
 * Inline zero-chrome task composer inside a Kanban column tray.
 * Pressing Enter submits a task directly into the column's status (and lane milestone when active);
 * pressing Escape dismisses the composer without leaving the board.
 */
export default function ColumnQuickAdd({ status, isOpen, onOpen, onClose, onSubmit }: ColumnQuickAddProps) {
	const { t } = useI18n();
	const [draftTitle, setDraftTitle] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		if (isOpen) {
			textareaRef.current?.focus();
		}
	}, [isOpen]);

	const commitDraft = async () => {
		const trimmed = draftTitle.trim();
		if (!trimmed || isSubmitting) return;
		// Clicking "Add task" moved the cursor to the button. Bring it back before the save, not after it:
		// by then the person may be typing somewhere else.
		textareaRef.current?.focus();
		setIsSubmitting(true);
		try {
			if (await onSubmit(trimmed)) setDraftTitle("");
		} catch {
			// Board displays the error alert; keep the draft text intact so nothing is lost.
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			if (!isSubmitting) {
				setDraftTitle("");
				onClose();
			}
			return;
		}
		if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
			event.preventDefault();
			if (!draftTitle.trim()) {
				onClose();
				return;
			}
			void commitDraft();
		}
	};

	if (!isOpen) {
		return (
			<button
				type="button"
				onClick={onOpen}
				className="flex h-7 w-full shrink-0 items-center gap-1.5 rounded-control px-2 text-xs font-medium text-ink-3 transition-colors duration-150 hover:bg-hover hover:text-ink focus-ring"
			>
				<PlusIcon />
				<span>{t("board.addTask")}</span>
			</button>
		);
	}

	return (
		<div className="ui-panel-swap rounded-[10px] border border-accent-strong bg-surface p-2.5 shadow-xs">
			<textarea
				ref={textareaRef}
				rows={2}
				value={draftTitle}
				// Not disabled while saving: a disabled field loses the cursor.
				readOnly={isSubmitting}
				onChange={(event) => setDraftTitle(event.target.value)}
				onKeyDown={handleKeyDown}
				aria-label={t("board.addTaskToColumn", { status })}
				placeholder={t("board.quickAddPlaceholder")}
				className="w-full resize-none bg-transparent text-[13px] leading-snug text-ink placeholder:text-ink-3 focus:outline-none read-only:opacity-60"
			/>
			<div className="mt-1.5 flex items-center justify-between gap-2 border-t border-line-soft pt-1.5">
				<span className="truncate text-[11px] text-ink-3">{t("board.quickAddHint")}</span>
				<div className="flex shrink-0 items-center gap-1">
					<button
						type="button"
						disabled={isSubmitting}
						onClick={() => {
							setDraftTitle("");
							onClose();
						}}
						className="rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink focus-ring disabled:opacity-50"
					>
						{t("common.cancel")}
					</button>
					<button
						type="button"
						disabled={!draftTitle.trim() || isSubmitting}
						aria-busy={isSubmitting || undefined}
						onClick={() => void commitDraft()}
						className="inline-flex items-center gap-1 rounded-[5px] bg-ink px-2 py-0.5 text-[11px] font-medium text-on-ink transition-opacity hover:opacity-90 focus-ring disabled:opacity-50"
					>
						{isSubmitting && <SpinnerIcon className="size-3 shrink-0" />}
						{t("board.addTask")}
					</button>
				</div>
			</div>
		</div>
	);
}
