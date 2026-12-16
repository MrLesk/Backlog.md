import { type ReactNode, useEffect, useState } from "react";
import { supportsCssAnimationExit, usePresence } from "./motion";

export interface CollapsibleProps {
	id?: string;
	open: boolean;
	className?: string;
	innerClassName?: string;
	children: ReactNode;
}

/**
 * Animated disclosure container using `grid-template-rows: 0fr -> 1fr` + opacity.
 *
 * Clips overflow only while opening or closing so nested dropdown popovers (such as filter menus)
 * can extend outside the container once open, and unmounts its children completely after collapse.
 */
export function Collapsible({
	id,
	open,
	className,
	innerClassName,
	children,
}: CollapsibleProps) {
	const { isPresent, state, ref } = usePresence<HTMLDivElement>(open, 200);
	const [openSettled, setOpenSettled] = useState(() => open && !supportsCssAnimationExit());

	useEffect(() => {
		if (!open) {
			setOpenSettled(false);
			return;
		}
		if (!supportsCssAnimationExit()) {
			setOpenSettled(true);
			return;
		}
		const timer = window.setTimeout(() => setOpenSettled(true), 220);
		return () => window.clearTimeout(timer);
	}, [open]);

	if (!isPresent) return null;

	const shouldClip = state === "closed" || !openSettled;

	return (
		<div
			ref={ref}
			id={id}
			data-state={state}
			inert={state === "closed" || undefined}
			onAnimationEnd={(event) => {
				if (event.target === event.currentTarget && open) {
					setOpenSettled(true);
				}
			}}
			className={["ui-collapsible", className].filter(Boolean).join(" ")}
		>
			<div
				className={[
					"ui-collapsible-inner",
					shouldClip ? "overflow-hidden" : "overflow-visible",
					innerClassName,
				]
					.filter(Boolean)
					.join(" ")}
			>
				{children}
			</div>
		</div>
	);
}

export default Collapsible;
