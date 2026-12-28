import {
	type KeyboardEvent,
	type ReactNode,
	type Ref,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { POPOVER_ITEM, POPOVER_MENU, SELECT_TRIGGER } from "./controls";
import { SpinnerIcon } from "./icons";
import { usePresence } from "./motion";

export interface SelectChoice {
	value: string;
	label: string;
	/** Optional mono detail at the trailing edge of the row, such as a locale code ("DE", "JA"). */
	badge?: string;
	/** Optional leading mark inside the option row. */
	icon?: ReactNode;
	/** Draws a subtle hairline divider below this option (for example below "Auto"). */
	dividerAfter?: boolean;
	/** Keeps a stale value resolvable without offering it in the open menu. */
	hidden?: boolean;
}

export interface SelectPopoverProps {
	id?: string;
	/** Accessible name of the combobox trigger. */
	label: string;
	/** Visible tooltip on hover when the trigger is icon-only or compact. */
	title?: string;
	value: string;
	choices: readonly SelectChoice[];
	onChange: (value: string) => void;
	disabled?: boolean;
	/** Dims the trigger with aria-disabled while keeping keyboard focus during an in-flight save. */
	saving?: boolean;
	describedBy?: string;
	invalid?: boolean;
	/** Classes applied to the outer relative wrapper. */
	wrapperClassName?: string;
	/** Classes applied to the trigger button itself. */
	triggerClassName?: string;
	/** Classes applied to the open listbox menu (width/max-height overrides). */
	menuClassName?: string;
	/** Preferred vertical opening direction; "auto" flips upward near the bottom of the viewport. */
	side?: "bottom" | "top" | "auto";
	/** On a wrapping toolbar, "auto" opens towards the side with more room. */
	align?: "start" | "end" | "auto";
	/** Whether to draw a trailing chevron inside the trigger automatically. */
	showCaret?: boolean;
	ref?: Ref<HTMLButtonElement>;
	/** Custom trigger face; defaults to the selected choice's label. */
	children?: ReactNode;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
	if (!ref) return;
	if (typeof ref === "function") ref(value);
	else (ref as { current: T | null }).current = value;
}

const POPOVER_ORIGIN: Record<"bottom" | "top", Record<"start" | "end", string>> = {
	bottom: { start: "origin-top-left", end: "origin-top-right" },
	top: { start: "origin-bottom-left", end: "origin-bottom-right" },
};

interface MenuPlacement {
	align: "start" | "end";
	side: "bottom" | "top";
	maxHeight?: number;
}

function menuPlacement(
	side: "bottom" | "top" | "auto",
	edge: "start" | "end" | "auto",
	button: HTMLButtonElement | null,
): MenuPlacement {
	const rect = button?.getBoundingClientRect();
	const moreRoomOnLeft = rect && rect.left > window.innerWidth - rect.right;
	const align = edge === "auto" ? (moreRoomOnLeft ? "end" : "start") : edge;
	if (side !== "auto" || !button || !rect) return { side: side === "top" ? "top" : "bottom", align };
	const panel = button.closest("[data-panel-scroll-body]")?.getBoundingClientRect();
	const below = (panel?.bottom ?? window.innerHeight) - rect.bottom;
	const above = rect.top - (panel?.top ?? 0);
	const openAbove = below < 220 && above > below;
	const space = openAbove ? above : below;
	return {
		align,
		side: openAbove ? "top" : "bottom",
		// In short panels keep the list scrollable inside the same area as its trigger.
		maxHeight: panel && space < 256 ? Math.max(0, space - 4) : undefined,
	};
}

export default function SelectPopover({
	id,
	label,
	title,
	value,
	choices,
	onChange,
	disabled = false,
	saving = false,
	describedBy,
	invalid = false,
	wrapperClassName = "relative inline-flex min-w-0",
	triggerClassName = `${SELECT_TRIGGER} w-full justify-between`,
	menuClassName = "min-w-44 max-w-72 max-h-64",
	side = "auto",
	align = "start",
	showCaret = false,
	ref,
	children,
}: SelectPopoverProps) {
	const [isOpen, setIsOpen] = useState(false);
	const [placement, setPlacement] = useState<MenuPlacement>({ side: "bottom", align: "start" });
	const [activeIndex, setActiveIndex] = useState(0);
	const wrapperRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement | null>(null);
	const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
	const listboxId = useId();

	const visibleChoices = useMemo(() => choices.filter((choice) => !choice.hidden), [choices]);
	const selectedIndex = useMemo(() => {
		const index = visibleChoices.findIndex((choice) => choice.value === value);
		return index >= 0 ? index : 0;
	}, [visibleChoices, value]);
	const selectedChoice = choices.find((choice) => choice.value === value);

	const openMenu = (initialIndex = selectedIndex) => {
		if (disabled || saving || visibleChoices.length === 0) return;
		// WebKit can leave focus on the task after a click. The open combobox must receive Escape and arrow keys.
		buttonRef.current?.focus({ preventScroll: true });
		setPlacement(menuPlacement(side, align, buttonRef.current));
		setActiveIndex(Math.max(0, Math.min(initialIndex, visibleChoices.length - 1)));
		setIsOpen(true);
	};

	const closeMenu = (restoreFocus = false) => {
		setIsOpen(false);
		if (restoreFocus) buttonRef.current?.focus();
	};

	const commitChoice = (choice: SelectChoice) => {
		setIsOpen(false);
		buttonRef.current?.focus();
		if (choice.value !== value) {
			onChange(choice.value);
		}
	};

	useEffect(() => {
		if (!isOpen) return;
		const closeOnOutsideMouseDown = (event: MouseEvent) => {
			if (!wrapperRef.current?.contains(event.target as Node)) {
				setIsOpen(false);
			}
		};
		document.addEventListener("mousedown", closeOnOutsideMouseDown);
		return () => document.removeEventListener("mousedown", closeOnOutsideMouseDown);
	}, [isOpen]);

	useEffect(() => {
		if (!isOpen) return;
		optionRefs.current[activeIndex]?.scrollIntoView?.({ block: "nearest" });
	}, [isOpen, activeIndex]);

	const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (disabled || saving) return;

		if (event.key === "Escape") {
			if (!isOpen) return;
			event.preventDefault();
			event.stopPropagation();
			closeMenu(true);
			return;
		}

		if (event.key === "Tab") {
			if (isOpen) setIsOpen(false);
			return;
		}

		if (event.key === "ArrowDown") {
			event.preventDefault();
			if (!isOpen) {
				openMenu(selectedIndex);
			} else if (visibleChoices.length > 0) {
				setActiveIndex((prev) => (prev + 1) % visibleChoices.length);
			}
			return;
		}

		if (event.key === "ArrowUp") {
			event.preventDefault();
			if (!isOpen) {
				openMenu(selectedIndex);
			} else if (visibleChoices.length > 0) {
				setActiveIndex((prev) => (prev - 1 + visibleChoices.length) % visibleChoices.length);
			}
			return;
		}

		if (event.key === "Home" && isOpen) {
			event.preventDefault();
			setActiveIndex(0);
			return;
		}

		if (event.key === "End" && isOpen) {
			event.preventDefault();
			setActiveIndex(Math.max(0, visibleChoices.length - 1));
			return;
		}

		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			if (!isOpen) {
				openMenu(selectedIndex);
			} else {
				const chosen = visibleChoices[activeIndex];
				if (chosen) commitChoice(chosen);
			}
			return;
		}

		if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			const typed = event.key.toLowerCase();
			const startFrom = isOpen ? (activeIndex + 1) % Math.max(1, visibleChoices.length) : 0;
			const ordered = [...visibleChoices.slice(startFrom), ...visibleChoices.slice(0, startFrom)];
			const match = ordered.find((choice) => choice.label.trim().toLowerCase().startsWith(typed));
			if (!match) return;
			const matchIndex = visibleChoices.indexOf(match);
			if (isOpen) {
				setActiveIndex(matchIndex);
			} else {
				commitChoice(match);
			}
		}
	};

	const placementClasses = `${placement.side === "top" ? "bottom-full mb-1" : "top-full mt-1"} ${
		placement.align === "end" ? "right-0" : "left-0"
	}`;
	const originClass = POPOVER_ORIGIN[placement.side][placement.align];
	const menuPresence = usePresence<HTMLDivElement>(isOpen, 150);
	const activeChoice = isOpen ? visibleChoices[activeIndex] : undefined;

	return (
		<div ref={wrapperRef} className={wrapperClassName}>
			<button
				ref={(node) => {
					buttonRef.current = node;
					assignRef(ref, node);
				}}
				id={id}
				type="button"
				role="combobox"
				data-value={value}
				aria-label={label}
				title={title}
				aria-haspopup="listbox"
				aria-expanded={isOpen}
				aria-controls={isOpen ? listboxId : undefined}
				aria-activedescendant={activeChoice ? `${listboxId}-opt-${activeIndex}` : undefined}
				aria-disabled={saving || undefined}
				aria-busy={saving || undefined}
				aria-describedby={describedBy}
				aria-invalid={invalid || undefined}
				disabled={disabled}
				onClick={() => {
					if (isOpen) closeMenu(false);
					else openMenu(selectedIndex);
				}}
				onKeyDown={handleKeyDown}
				className={triggerClassName}
			>
				{children !== undefined ? (
					children
				) : (
					<span className="min-w-0 truncate">{selectedChoice?.label ?? value}</span>
				)}
				{saving ? (
					<SpinnerIcon className="ml-auto size-3 shrink-0 text-ink-3" />
				) : (
					showCaret && (
						<svg
							viewBox="0 0 16 16"
							className={`size-3.5 shrink-0 text-ink-3 transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<path d="m4 6 4 4 4-4" />
						</svg>
					)
				)}
			</button>

			{menuPresence.isPresent && (
				<div
					ref={menuPresence.ref}
					data-state={menuPresence.state}
					id={listboxId}
					style={{ maxHeight: placement.maxHeight }}
					role="listbox"
					aria-label={label}
					className={`absolute ${placementClasses} ${originClass} ${POPOVER_MENU} ${menuClassName}`}
				>
					{visibleChoices.map((choice, index) => {
						const isSelected = choice.value === value;
						const isActive = index === activeIndex;
						return (
							<div key={`${index}-${choice.value}`}>
								{/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard selection is handled on the combobox trigger via aria-activedescendant. */}
								<div
									ref={(node) => {
										optionRefs.current[index] = node;
									}}
									id={`${listboxId}-opt-${index}`}
									role="option"
									data-value={choice.value}
									data-label={choice.label}
									aria-selected={isSelected}
									onMouseEnter={() => setActiveIndex(index)}
									onMouseDown={(event) => event.preventDefault()}
									onClick={() => commitChoice(choice)}
									className={`${POPOVER_ITEM} ${isActive ? "bg-hover" : ""} ${isSelected ? "font-medium" : ""}`}
								>
									<span className="flex size-3.5 shrink-0 items-center justify-center text-accent-text" aria-hidden="true">
										{isSelected && (
											<svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
												<path d="m3.5 8.5 3 3 6-7" />
											</svg>
										)}
									</span>
									{choice.icon && <span className="flex shrink-0 items-center">{choice.icon}</span>}
									<span className="min-w-0 flex-1 truncate">{choice.label}</span>
									{choice.badge && (
										<span className="max-w-1/2 shrink-0 truncate font-mono text-[11px] font-normal text-ink-3">{choice.badge}</span>
									)}
								</div>
								{choice.dividerAfter && <div className="my-1 border-t border-line-soft" role="separator" />}
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
