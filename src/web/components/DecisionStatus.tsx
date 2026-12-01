import { Link } from "react-router-dom";
import { createRecordUrlPath } from "../utils/urlHelpers";

const standardStatuses = new Map([
	["proposed", { label: "Proposed", badge: "border-you/30 bg-you-bg text-you" }],
	["accepted", { label: "Accepted", badge: "border-line bg-surface-2 text-ink" }],
	["rejected", { label: "Rejected", badge: "border-transparent bg-blocked-bg text-blocked" }],
	["superseded", { label: "Superseded", badge: "border-dashed border-line bg-surface text-ink-3" }],
]);

export function isStandardDecisionStatus(status: string): boolean {
	return standardStatuses.has(status.toLowerCase());
}

export function decisionStatusLabel(status: string): string {
	return standardStatuses.get(status)?.label ?? status;
}

/**
 * With a caret, the badge is the face of the Status control that changes the status. It is then as tall as the other
 * faces of property fields (20px), so the field's frame keeps a gap around it on hover and focus.
 */
export function DecisionStatusBadge({ status, caret = false }: { status: string; caret?: boolean }) {
	const badge = standardStatuses.get(status.toLowerCase())?.badge ?? "border-line text-ink-2";
	return (
		<span
			className={`inline-flex ${caret ? "min-h-5" : "min-h-6"} items-center gap-1.5 rounded-[7px] border px-[9px] text-xs font-medium ${badge}`}
		>
			{decisionStatusLabel(status)}
			{caret && (
				<svg
					viewBox="0 0 16 16"
					className="size-3.5 shrink-0"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.5"
					strokeLinecap="round"
					strokeLinejoin="round"
					aria-hidden="true"
				>
					<path d="m4 6 4 4 4-4" />
				</svg>
			)}
		</span>
	);
}

/** The small shapes distinguish the four standard decision statuses even when the label column does not fit. */
export function DecisionStatusMark({ status }: { status: string }) {
	const kind = status.toLowerCase();
	const label = kind === "proposed" ? "Proposed, waiting for a decision" : decisionStatusLabel(status);
	return (
		<svg width="12" height="12" viewBox="0 0 12 12" fill="none" role="img" aria-label={label}>
			<title>{label}</title>
			{kind === "proposed" ? (
				<path d="m6 .7 5.3 5.3L6 11.3.7 6z" stroke="currentColor" strokeLinejoin="round" className="text-you" />
			) : (
				<>
					<circle
						cx="6"
						cy="6"
						r="5.25"
						stroke="currentColor"
						strokeWidth="1.3"
						strokeDasharray={kind === "superseded" ? "2 2" : undefined}
						className={kind === "accepted" ? "fill-ink text-ink" : kind === "rejected" ? "text-blocked" : "text-ink-3"}
					/>
					{kind === "accepted" && (
						<path d="m3.2 6 1.7 1.7L8.7 4" strokeWidth="1.2" strokeLinecap="round" className="stroke-surface" />
					)}
					{kind === "rejected" && (
						<path d="m4 4 4 4m0-4L4 8" strokeWidth="1.3" strokeLinecap="round" className="stroke-blocked" />
					)}
				</>
			)}
		</svg>
	);
}

/** The identity-only URL works for archived replacements that are no longer in the log. */
export function ReplacementDecisionLink({ id, indexSearch }: { id: string; indexSearch?: string }) {
	return (
		<Link
			className="relative font-mono text-xs text-ink-2 underline-offset-2 hover:underline focus-ring"
			to={createRecordUrlPath("/decisions", { id, title: "" })}
			state={{ indexSearch }}
		>
			{id}
		</Link>
	);
}
