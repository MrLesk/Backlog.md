import type { KeyboardEvent, KeyboardEventHandler, ReactNode, Ref } from "react";
import { mergeRefs, usePresence } from "./motion";

export interface DrawerProps {
	open: boolean;
	onClose: () => void;
	label: string;
	side?: "right" | "left";
	position?: "fixed" | "absolute";
	as?: "aside" | "article";
	closeDisabled?: boolean;
	backdropClassName?: string;
	panelClassName?: string;
	panelRef?: Ref<HTMLElement>;
	tabIndex?: number;
	onKeyDown?: KeyboardEventHandler<HTMLElement>;
	children: ReactNode;
}

/**
 * Shared animated side-panel / drawer primitive with backdrop fade, GPU `translate3d` slide-in/out,
 * backdrop click dismissal, and Escape-to-close handling.
 */
export function Drawer(props: DrawerProps) {
	const presence = usePresence(props.open, 250);
	return <DrawerSurface {...props} presence={presence} />;
}

/** Use when the caller must also release its own state after the panel exits. */
export function DrawerSurface({
	presence: { isPresent, state, ref },
	onClose,
	label,
	side = "right",
	position = "fixed",
	as: PanelTag = "aside",
	closeDisabled = false,
	backdropClassName = "bg-black/[0.06] dark:bg-black/40",
	panelClassName = "w-full max-w-[640px] border-l border-line bg-surface shadow-2xl",
	panelRef,
	tabIndex = -1,
	onKeyDown,
	children,
}: Omit<DrawerProps, "open"> & { presence: ReturnType<typeof usePresence> }) {
	if (!isPresent) return null;

	const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		onKeyDown?.(event);
		if (event.key !== "Escape" || event.defaultPrevented || closeDisabled) return;
		event.preventDefault();
		event.stopPropagation();
		onClose();
	};

	return (
		<div
			data-state={state}
			className={[
				"ui-backdrop inset-0 z-30 isolate flex",
				position,
				side === "right" ? "justify-end" : "justify-start",
				backdropClassName,
			]
				.filter(Boolean)
				.join(" ")}
		>
			<button
				type="button"
				tabIndex={-1}
				aria-hidden="true"
				disabled={closeDisabled || state === "closed"}
				onMouseDown={(event) => event.preventDefault()}
				onClick={onClose}
				className="absolute inset-0"
			/>
			<PanelTag
				ref={mergeRefs(ref, panelRef)}
				data-state={state}
				aria-label={label}
				tabIndex={tabIndex}
				inert={state === "closed" || undefined}
				onKeyDown={handleKeyDown}
				className={[
					side === "right" ? "ui-sheet-right" : "ui-sheet-left",
					"relative flex h-full flex-col outline-none",
					panelClassName,
				]
					.filter(Boolean)
					.join(" ")}
			>
				{children}
			</PanelTag>
		</div>
	);
}

export default Drawer;
