import { useEffect, useRef, useState } from "react";
import { useI18n } from "../contexts/I18nContext";

interface BranchIndexingIndicatorProps {
	message?: string | null;
	/** How long the loading message must persist before the indicator appears. */
	appearDelayMs?: number;
	/** Fade-out duration before the indicator unmounts. */
	exitDurationMs?: number;
}

/**
 * Shell-level indicator for cross-branch indexing, drawn over the page area (Layout's main): a compact status chip at its
 * bottom left, away from the notices at the top of the window and, from 640px up, from the task side panel on the right,
 * and a hairline sweep bar along its top edge. Neither takes space, so the page does not move when they come and go, and
 * clicks pass through the chip to whatever it covers, such as a full-width side panel on a phone.
 * Appears only after the indexing state persists (no flash on fast completion)
 * and fades out cleanly when indexing finishes.
 */
export function BranchIndexingIndicator({
	message,
	appearDelayMs = 250,
	exitDurationMs = 200,
}: BranchIndexingIndicatorProps) {
	const { t } = useI18n();
	const [mounted, setMounted] = useState(false);
	const [active, setActive] = useState(false);
	const lastMessageRef = useRef<string | null>(null);
	if (message) lastMessageRef.current = message;

	useEffect(() => {
		if (message) {
			if (mounted) {
				// Runs post-paint, so the first activation still transitions from the
				// hidden state the chip mounted with.
				setActive(true);
				return;
			}
			const timer = window.setTimeout(() => setMounted(true), appearDelayMs);
			return () => window.clearTimeout(timer);
		}
		if (!mounted) return;
		setActive(false);
		const timer = window.setTimeout(() => setMounted(false), exitDurationMs);
		return () => window.clearTimeout(timer);
	}, [message, mounted, appearDelayMs, exitDurationMs]);

	if (!mounted) return null;

	const detail = lastMessageRef.current ?? undefined;
	return (
		<>
			<div
				role="status"
				className={`pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-chip border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-accent-text shadow-sm transition-all duration-200 ${
					active ? "translate-y-0 opacity-100" : "translate-y-0.5 opacity-0"
				}`}
			>
				<span
					className="h-3 w-3 shrink-0 animate-spin rounded-circle border-2 border-line border-t-accent-strong motion-reduce:animate-none"
					aria-hidden="true"
				/>
				<span aria-hidden="true">{t("nav.indexingBranches")}</span>
				<span className="sr-only">{detail ?? t("nav.indexingBranches")}</span>
			</div>
			<div
				aria-hidden="true"
				className={`pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden transition-opacity duration-200 motion-reduce:hidden ${
					active ? "opacity-100" : "opacity-0"
				}`}
			>
				<div className="animate-indexing-sweep h-full w-2/5 bg-gradient-to-r from-transparent via-accent-strong to-transparent" />
			</div>
		</>
	);
}
