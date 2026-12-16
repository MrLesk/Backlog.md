import React, { useEffect, useRef } from "react";
import { useI18n } from "../contexts/I18nContext";
import { CloseIcon, IconButton, mergeRefs, usePresence } from "./ui";

// The open list handles the first Escape before a dialog or edit session closes.
export function isExpandedCombobox(target: EventTarget | null): boolean {
	return Boolean((target as Element | null)?.closest?.(
		'[role="combobox"][aria-expanded="true"], [role="listbox"], textarea[aria-autocomplete="list"][aria-controls]',
	));
}

interface ModalProps {
	isOpen: boolean;
	onClose: () => void;
	title: string;
	children: React.ReactNode;
	maxWidthClass?: string; // e.g., "max-w-4xl"
	disableEscapeClose?: boolean; // when true, Escape and backdrop click won't close (child can handle it)
	actions?: React.ReactNode; // optional actions rendered in header before close
	headerNotice?: React.ReactNode;
	/** When present, only the body scrolls between the header and these actions. */
	footer?: React.ReactNode;
	initialFocusRef?: React.RefObject<HTMLElement | null>;
	/**
	 * Where the dialog opens: in the middle of the screen, or at the top for a dialog that grows and shrinks while it is
	 * open, such as search. At the top its first controls stay where they are, and its body takes the height left below
	 * the title, so a list in it can scroll on its own.
	 */
	placement?: "center" | "top";
}

// The overlay's alignment, the dialog's layout and height limit, and the body's layout for each placement. On a wide
// screen a dialog at the top starts 12vh below the edge, and its height limit keeps the overlay's 1rem margin below it.
// Its body is a column that may shrink to the height left: a child with min-h-0 and its own scrolling (the results of
// search) takes that height, and children marked shrink-0 (the search field) keep theirs.
const PLACEMENT_CLASSES = {
	center: { overlay: "items-center", dialog: "sm:max-h-[94vh]", body: "" },
	top: {
		overlay: "items-start sm:pt-[12vh]",
		dialog: "flex flex-col sm:max-h-[calc(88vh-1rem)]",
		body: "flex min-h-0 flex-col",
	},
};

const Modal: React.FC<ModalProps> = ({
	isOpen,
	onClose,
	title,
	children,
	maxWidthClass = "max-w-2xl",
	disableEscapeClose,
	actions,
	headerNotice,
	footer,
	initialFocusRef,
	placement = "center",
}) => {
	const { t } = useI18n();
	const dialogRef = useRef<HTMLDivElement | null>(null);
	const onCloseRef = useRef(onClose);
	const disableEscapeCloseRef = useRef(disableEscapeClose);
	const initialFocusRefRef = useRef(initialFocusRef);
	onCloseRef.current = onClose;
	disableEscapeCloseRef.current = disableEscapeClose;
	initialFocusRefRef.current = initialFocusRef;

	useEffect(() => {
		if (!isOpen) {
			return;
		}

		const dialog = dialogRef.current;
		if (!dialog) {
			return;
		}

		const ownerDocument = dialog.ownerDocument;
		const activeElement = ownerDocument.activeElement;
		const previouslyFocused = activeElement && "focus" in activeElement ? (activeElement as HTMLElement) : null;
		const previousOverflow = ownerDocument.body.style.overflow;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				if (isExpandedCombobox(event.target) || dialog.querySelector('[role="toolbar"] [aria-expanded="true"]')) return;
				event.preventDefault();
				event.stopPropagation();
				if (!disableEscapeCloseRef.current) {
					onCloseRef.current();
				}
				return;
			}

			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				event.stopPropagation();
				if (!dialog.contains(ownerDocument.activeElement)) {
					dialog.focus();
				}
				return;
			}

			if (event.key !== "Tab") {
				return;
			}

			// Tab wraps over the controls it reaches. A control taken out of the tab order (tabindex -1), such as a result
			// of the search dialog that the arrow keys choose, is not one of them.
			const focusable = Array.from(
				dialog.querySelectorAll<HTMLElement>(
					'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]',
				),
			).filter((element) => element.tabIndex >= 0);
			const first = focusable[0];
			const last = focusable.at(-1);
			if (!first || !last) {
				event.preventDefault();
				dialog.focus();
				return;
			}
			if (!dialog.contains(ownerDocument.activeElement)) {
				event.preventDefault();
				event.stopPropagation();
				(event.shiftKey ? last : first).focus();
			} else if (event.shiftKey && (ownerDocument.activeElement === first || ownerDocument.activeElement === dialog)) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && ownerDocument.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};

		ownerDocument.addEventListener("keydown", handleKeyDown, true);
		ownerDocument.body.style.overflow = "hidden";
		(initialFocusRefRef.current?.current ?? dialog).focus();

		return () => {
			ownerDocument.removeEventListener("keydown", handleKeyDown, true);
			ownerDocument.body.style.overflow = previousOverflow;
			if (previouslyFocused?.isConnected) {
				previouslyFocused.focus();
			}
		};
	}, [isOpen]);

	const presence = usePresence<HTMLDivElement>(isOpen, 220);

	if (!presence.isPresent) return null;

	return (
		<div
			data-state={presence.state}
			className={`ui-backdrop fixed inset-0 bg-black/40 dark:bg-black/60 flex ${PLACEMENT_CLASSES[placement].overlay} justify-center z-50 p-2 sm:p-4`}
			onClick={disableEscapeClose || presence.state === "closed" ? undefined : onClose}
			role="presentation"
		>
			<div
				ref={mergeRefs(presence.ref, dialogRef)}
				data-state={presence.state}
				inert={presence.state === "closed" || undefined}
				className={`ui-dialog bg-surface text-ink rounded-panel border border-line shadow-2xl ${maxWidthClass} w-full max-h-[96dvh] ${footer ? "flex flex-col overflow-hidden" : "overflow-y-auto"} overscroll-contain outline-none ${PLACEMENT_CLASSES[placement].dialog} transition-colors duration-200`}
				onClick={(event) => event.stopPropagation()}
				role="dialog"
				tabIndex={-1}
				aria-modal="true"
				aria-labelledby="modal-title"
			>
				<div className={`sticky top-0 z-10 flex flex-wrap gap-2 px-4 py-3 sm:gap-3 sm:px-6 sm:pt-4 border-b border-line-soft bg-surface ${footer ? "shrink-0 items-center" : "items-start"}`}>
					<h2 id="modal-title" className={`min-w-0 flex-1 wrap-anywhere text-base font-semibold text-ink ${actions ? "basis-full sm:basis-auto" : ""}`}>
						{title}
					</h2>
					<div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
						{actions}
						<IconButton
							label={t("common.closeModal")}
							disabled={disableEscapeClose}
							onClick={onClose}
						>
							<CloseIcon />
						</IconButton>
					</div>
					{headerNotice && <div className="w-full">{headerNotice}</div>}
				</div>
				<div className={`px-4 pt-3 pb-4 sm:px-6 sm:pt-4 sm:pb-6 ${footer ? "min-h-0 overflow-y-auto overscroll-contain" : PLACEMENT_CLASSES[placement].body}`}>{children}</div>
				{footer && (
					<div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line-soft px-4 py-3 sm:px-6">
						{footer}
					</div>
				)}
			</div>
		</div>
	);
};

export default Modal;
