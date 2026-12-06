import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import {
	DECISION_SECTION_KEYS,
	decisionSectionTitle,
	getAdditionalDecisionMarkdown,
} from "../../markdown/structured-sections";
import type { Decision } from "../../types";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useTheme } from "../contexts/ThemeContext";
import { collectReadingSections } from "../utils/reading-markdown";
import DecisionPageLayout from "./DecisionPageLayout";
import {
	configuredDecisionStatus,
	DecisionStatusBadge,
	DecisionStatusMark,
	DecisionStatusSelect,
	useDecisionStatuses,
} from "./DecisionStatus";
import MermaidMarkdown from "./MermaidMarkdown";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";

/** The two places that change the status: the bar of a proposed decision and the Status property. */
type StatusPlace = "bar" | "property";

interface DecisionReaderProps {
	record: Decision;
	actions?: ReactNode;
	notice?: ReactNode;
	dateFormat?: string;
	/**
	 * Called after a status change, to reread the page. Pass it only when the decision can be changed: it turns on
	 * Accept, Reject and the Status control.
	 */
	onStatusSaved?: () => void;
}

/** The decision page while it is read. DecisionEditor is the same page while the decision is edited. */
export default function DecisionReader({ record, actions, notice, dateFormat, onStatusSaved }: DecisionReaderProps) {
	const { theme } = useTheme();
	const { apiClient } = useBrowserAccess();
	const markdown = useMemo(
		() =>
			collectReadingSections([
				...DECISION_SECTION_KEYS.map((key) => ({
					title: decisionSectionTitle(key),
					body: record[key]?.trim() || "Not recorded",
				})),
				{ body: getAdditionalDecisionMarkdown(record.rawContent) },
			]),
		[record],
	);

	const canChangeStatus = onStatusSaved !== undefined;
	const { statuses, error: statusListError } = useDecisionStatuses(canChangeStatus);
	const [saving, setSaving] = useState(false);
	// A failed change shows only at the place it was made.
	const [saveFailure, setSaveFailure] = useState<{ place: StatusPlace; message: string } | null>(null);
	// A ref as well as the state: two activations in one render both see the state as it was.
	const saveInFlight = useRef(false);
	const statusControl = useRef<HTMLSelectElement>(null);
	const propertyFailureId = useId();

	// Projects configure their own statuses, and the CLI matches them without regard to letter case. A button saves
	// only a status the project has, in its configured spelling.
	const accepted = statuses.find((status) => status.toLowerCase() === "accepted");
	const rejected = statuses.find((status) => status.toLowerCase() === "rejected");
	const currentStatus = configuredDecisionStatus(record.status, statuses);

	/** Accept, Reject and the Status control all save here, with the update the decision editor sends for a status. */
	async function saveStatus(status: string, place: StatusPlace) {
		if (!onStatusSaved || status === currentStatus || saveInFlight.current) return;
		saveInFlight.current = true;
		setSaving(true);
		setSaveFailure(null);
		try {
			await apiClient.updateDecision(record.id, { status });
			// Accept and Reject disappear with the bar, so keyboard focus moves to the Status control.
			statusControl.current?.focus({ preventScroll: true });
			onStatusSaved();
		} catch (error) {
			setSaveFailure({ place, message: error instanceof Error ? error.message : "Could not save the status." });
		} finally {
			saveInFlight.current = false;
			setSaving(false);
		}
	}

	const barFailure = saveFailure?.place === "bar" ? saveFailure.message : "";
	const propertyFailure = saveFailure?.place === "property" ? saveFailure.message : "";
	const statusProperty = canChangeStatus ? (
		<>
			<DecisionStatusSelect
				ref={statusControl}
				stored={record.status}
				statuses={statuses}
				loadError={statusListError}
				onChange={(status) => void saveStatus(status, "property")}
				saving={saving}
				describedBy={propertyFailure ? propertyFailureId : undefined}
				invalid={Boolean(propertyFailure)}
			/>
			{propertyFailure && (
				<p id={propertyFailureId} role="alert" className="basis-full text-xs text-blocked">
					{propertyFailure}
				</p>
			)}
		</>
	) : (
		<DecisionStatusBadge status={record.status} />
	);

	return (
		<DecisionPageLayout
			record={record}
			dateFormat={dateFormat}
			actions={actions}
			title={<h1 className="record-title">{record.title}</h1>}
			status={statusProperty}
			outlineKey={markdown.source}
		>
			{notice}
			{record.status.toLowerCase() === "proposed" && (
				<>
					<div className="flex min-h-12 flex-wrap items-center gap-2.5 rounded-[10px] border border-you/30 bg-you-bg py-2.5 pr-2.5 pl-3.5 text-sm font-medium text-you">
						<DecisionStatusMark status={record.status} /> Proposed, not decided yet
						{/* The statuses stay loaded when the decision is archived while open, so check canChangeStatus too. */}
						{canChangeStatus && (accepted || rejected) && (
							<div className="ml-auto flex gap-1.5">
								{/* aria-disabled, not disabled: the pressed button keeps keyboard focus while the save runs. */}
								{accepted && (
									<button
										type="button"
										aria-disabled={saving || undefined}
										className={`${PRIMARY_BUTTON} gap-1.5`}
										onClick={() => void saveStatus(accepted, "bar")}
									>
										<svg
											viewBox="0 0 16 16"
											className="size-3.5"
											fill="none"
											stroke="currentColor"
											strokeWidth="1.5"
											strokeLinecap="round"
											strokeLinejoin="round"
											aria-hidden="true"
										>
											<path d="m3.5 8.5 3 3 6-7" />
										</svg>
										Accept
									</button>
								)}
								{rejected && (
									<button
										type="button"
										aria-disabled={saving || undefined}
										className={SECONDARY_BUTTON}
										onClick={() => void saveStatus(rejected, "bar")}
									>
										Reject
									</button>
								)}
							</div>
						)}
					</div>
					{barFailure && (
						<p role="alert" className="text-sm text-blocked">
							{barFailure}
						</p>
					)}
				</>
			)}
			<div className="record-markdown task-markdown" data-color-mode={theme} data-record-prose>
				<MermaidMarkdown source={markdown.source} sectionHeadings={markdown.headings} theme={theme} />
			</div>
		</DecisionPageLayout>
	);
}
