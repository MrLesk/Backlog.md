import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { type ButtonVariant, type ControlSize, IconButton, MoreHorizontalIcon, POPOVER_ITEM, POPOVER_MENU, usePresence } from "./ui";

export interface MenuAction {
	label: string;
	onSelect: () => void;
	icon?: ReactNode;
}

interface ActionsMenuProps {
	/** The name of the button, such as "Column actions" or "More actions". */
	label: string;
	actions: MenuAction[];
	/**
	 * Where the open menu sits, as classes for an absolutely placed element. The menu is placed against the nearest
	 * positioned ancestor of the button, which the caller chooses.
	 */
	menuClassName: string;
	disabled?: boolean;
	size?: ControlSize;
	variant?: ButtonVariant;
}

/**
 * A button with three dots that opens a short menu of actions. A click outside closes it, Escape closes it and returns
 * focus to the button, and choosing an action closes it and returns focus to the button before the action runs, so a
 * confirmation the action asks for and the person cancels leaves focus on the button.
 */
export default function ActionsMenu({ label, actions, menuClassName, disabled = false, size = "sm", variant }: ActionsMenuProps) {
	const [isOpen, setIsOpen] = useState(false);
	const wrapperRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const menuId = useId();
	const menuPresence = usePresence<HTMLDivElement>(isOpen, 140);

	useEffect(() => {
		if (!isOpen) return;
		const closeOnOutsideClick = (event: MouseEvent) => {
			if (!wrapperRef.current?.contains(event.target as Node)) setIsOpen(false);
		};
		document.addEventListener("mousedown", closeOnOutsideClick);
		return () => document.removeEventListener("mousedown", closeOnOutsideClick);
	}, [isOpen]);

	// The key stops here, so whatever the menu sits in (a page that closes on Escape, say) does not see it too.
	const closeOnEscape = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !isOpen) return;
		event.preventDefault();
		event.stopPropagation();
		setIsOpen(false);
		buttonRef.current?.focus();
	};

	return (
		<div ref={wrapperRef} onKeyDown={closeOnEscape}>
			<IconButton
				ref={buttonRef}
				label={label}
				size={size}
				variant={variant}
				active={isOpen}
				onClick={() => setIsOpen((open) => !open)}
				disabled={disabled}
				aria-haspopup="menu"
				aria-expanded={isOpen}
				aria-controls={isOpen ? menuId : undefined}
			>
				<MoreHorizontalIcon className={size === "sm" ? "size-3.5 shrink-0" : "size-4 shrink-0"} />
			</IconButton>
			{menuPresence.isPresent && (
				<div
					ref={menuPresence.ref}
					data-state={menuPresence.state}
					id={menuId}
					role="menu"
					className={`origin-top-right ${POPOVER_MENU} ${menuClassName}`}
				>
					{actions.map((action) => (
						<button
							key={action.label}
							type="button"
							role="menuitem"
							onClick={() => {
								setIsOpen(false);
								buttonRef.current?.focus();
								action.onSelect();
							}}
							className={`${POPOVER_ITEM} focus-ring`}
						>
							{action.icon}
							{action.label}
						</button>
					))}
				</div>
			)}
		</div>
	);
}
