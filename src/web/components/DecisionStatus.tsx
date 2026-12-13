import { type Ref, useEffect, useState } from "react";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { type TranslateFn, useI18n } from "../contexts/I18nContext";
import type { TranslationKey } from "../i18n";
import type { ProjectRecordScope } from "../lib/api";
import { createRecordUrlPath } from "../utils/urlHelpers";
import PropertySelect from "./PropertySelect";
import { RecordIndexLink, RecordLink } from "./RecordProjects";

const standardStatuses = new Map<string, { label: string; labelKey: TranslationKey; badge: string }>([
	["proposed", { label: "Proposed", labelKey: "decisions.statusProposed", badge: "border-you/30 bg-you-bg text-you" }],
	["accepted", { label: "Accepted", labelKey: "decisions.statusAccepted", badge: "border-line bg-surface-2 text-ink" }],
	["rejected", { label: "Rejected", labelKey: "decisions.statusRejected", badge: "border-transparent bg-blocked-bg text-blocked" }],
	["superseded", { label: "Superseded", labelKey: "decisions.statusSuperseded", badge: "border-dashed border-line bg-surface text-ink-3" }],
]);

export function isStandardDecisionStatus(status: string): boolean {
	return standardStatuses.has(status.toLowerCase());
}

export function decisionStatusLabel(status: string, t?: TranslateFn): string {
	const entry = standardStatuses.get(status.toLowerCase());
	if (!entry) return status;
	return t ? t(entry.labelKey) : entry.label;
}

/**
 * A status in the spelling the project configures, or as given when the configuration does not list it. Projects match
 * their statuses without regard to letter case, as the CLI does.
 */
export function configuredDecisionStatus(status: string, statuses: string[]): string {
	return statuses.find((configured) => configured.toLowerCase() === status.toLowerCase()) ?? status;
}

/** The decision statuses the project or workspace configures. A page that cannot change a status reads none. */
export function useDecisionStatuses(enabled = true): { statuses: string[]; error: string } {
	const { apiClient } = useBrowserAccess();
	const [statuses, setStatuses] = useState<string[]>([]);
	const [error, setError] = useState("");
	useEffect(() => {
		if (!enabled) return;
		let current = true;
		apiClient.getDecisionStatuses().then(
			(values) => {
				if (current) setStatuses(values);
			},
			(cause) => {
				if (current) setError(cause instanceof Error ? cause.message : "Could not load decision statuses.");
			},
		);
		return () => {
			current = false;
		};
	}, [apiClient, enabled]);
	return { statuses, error };
}

interface DecisionStatusSelectProps {
	/**
	 * The status the decision has on file. It stays a choice when the configuration does not list it. A new decision has
	 * none (""): its first choice is the default of the project or workspace, which sends no status, so Core picks it.
	 */
	stored: string;
	/** The status chosen while editing. The reading page shows the stored one. */
	value?: string;
	/** The configured statuses, from useDecisionStatuses. */
	statuses: string[];
	/** Why the configured statuses could not be read, shown below the control. */
	loadError: string;
	onChange: (status: string) => void;
	/** While the reading page saves the chosen status. */
	saving?: boolean;
	describedBy?: string;
	invalid?: boolean;
	ref?: Ref<HTMLButtonElement>;
}

/**
 * The Status control of the decision page, the same while reading and editing: the status's badge over a native select
 * of the configured statuses by label (PropertySelect).
 */
export function DecisionStatusSelect({
	stored,
	value = stored,
	statuses,
	loadError,
	onChange,
	saving,
	describedBy,
	invalid,
	ref,
}: DecisionStatusSelectProps) {
	const { workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const defaultLabel = workspaceRecords ? t("decisions.workspaceDefault") : t("decisions.projectDefault");
	const choiceLabel = (status: string) => (status ? decisionStatusLabel(status, t) : defaultLabel);
	// Listed once, in its configured spelling when the configuration has it.
	const storedChoice = configuredDecisionStatus(stored, statuses);
	const choices = statuses.includes(storedChoice) ? statuses : [storedChoice, ...statuses];
	return (
		<>
			<PropertySelect
				ref={ref}
				label={t("decisions.decisionStatus")}
				value={configuredDecisionStatus(value, statuses)}
				choices={choices.map((status) => ({ value: status, label: choiceLabel(status) }))}
				onChange={onChange}
				saving={saving}
				describedBy={describedBy}
				invalid={invalid}
			>
				<DecisionStatusBadge status={value} label={choiceLabel(value)} caret />
			</PropertySelect>
			{loadError && (
				<p role="alert" className="basis-full text-xs text-blocked">
					{loadError}
				</p>
			)}
		</>
	);
}

/**
 * With a caret, the badge is the face of the Status control that changes the status. It is then as tall as the other
 * faces of property fields (20px), so the field's frame keeps a gap around it on hover and focus. A label replaces the
 * status's own only on the choice that has no status, a new decision's default.
 */
export function DecisionStatusBadge({
	status,
	label,
	caret = false,
}: {
	status: string;
	label?: string;
	caret?: boolean;
}) {
	const { t } = useI18n();
	const resolvedLabel = label ?? decisionStatusLabel(status, t);
	const badge = standardStatuses.get(status.toLowerCase())?.badge ?? "border-line text-ink-2";
	return (
		<span
			className={`inline-flex ${caret ? "min-h-5" : "min-h-6"} items-center gap-1.5 rounded-[7px] border px-[9px] text-xs font-medium ${badge}`}
		>
			{resolvedLabel}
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
	const { t } = useI18n();
	const kind = status.toLowerCase();
	const label = kind === "proposed" ? t("decisions.proposedWaiting") : decisionStatusLabel(status, t);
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
export function ReplacementDecisionLink({
	id,
	indexSearch,
	project,
}: {
	id: string;
	indexSearch?: string;
	project?: ProjectRecordScope;
}) {
	const className = "relative font-mono text-xs text-ink-2 underline-offset-2 hover:underline focus-ring";
	if (!project) {
		return (
			<RecordLink base="/decisions" record={{ id, title: "" }} indexSearch={indexSearch} className={className}>
				{id}
			</RecordLink>
		);
	}
	return (
		<RecordIndexLink
			project={project}
			className={className}
			path={createRecordUrlPath("/decisions", { id, title: "" })}
			indexSearch={indexSearch}
		>
			{id}
		</RecordIndexLink>
	);
}
