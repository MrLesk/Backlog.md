import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import { resolveDecisionCapabilities } from "../../core/record-lifecycle";
import {
	DECISION_SECTION_KEYS,
	getAdditionalDecisionMarkdown,
} from "../../markdown/structured-sections";
import { decisionIdsEqual } from "../../utils/decision-id";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import type { TranslationKey } from "../i18n";
import type { DecisionWithDetail } from "../lib/api";
import { collectReadingSections } from "../utils/reading-markdown";
import DecisionPageLayout from "./DecisionPageLayout";
import {
	configuredDecisionStatus,
	DecisionStatusBadge,
	DecisionStatusMark,
	DecisionStatusSelect,
	ReplacementDecisionLink,
	useDecisionStatuses,
} from "./DecisionStatus";
import MermaidMarkdown from "./MermaidMarkdown";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";

/** The two places that change the status: the bar of a proposed decision and the Status property. */
type StatusPlace = "bar" | "property";

interface DecisionReaderProps {
	record: DecisionWithDetail;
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
	const { t } = useI18n();
	const { apiClient } = useBrowserAccess();
	const markdown = useMemo(
		() =>
			collectReadingSections([
				...DECISION_SECTION_KEYS.map((key) => ({
					title: t(`decisions.section.${key}` as TranslationKey),
					body: record[key]?.trim() || t("decisions.notRecorded"),
				})),
				{ body: getAdditionalDecisionMarkdown(record.rawContent) },
			]),
		[record, t],
	);

	const canChangeStatus = onStatusSaved !== undefined;
	const { statuses, error: statusListError } = useDecisionStatuses(canChangeStatus);
	const [saving, setSaving] = useState(false);
	// A failed change shows only at the place it was made.
	const [saveFailure, setSaveFailure] = useState<{ place: StatusPlace; message: string } | null>(null);
	// A ref as well as the state: two activations in one render both see the state as it was.
	const saveInFlight = useRef(false);
	const statusControl = useRef<HTMLButtonElement>(null);
	const propertyFailureId = useId();

	// Capabilities come from Core on live detail responses, or resolveDecisionCapabilities for plain mocks.
	const capabilities = useMemo(() => {
		if (!canChangeStatus) {
			return resolveDecisionCapabilities(record, statuses, true);
		}
		if (statuses.length > 0) {
			return resolveDecisionCapabilities(record, statuses, false);
		}
		return record.capabilities ?? resolveDecisionCapabilities(record, statuses, false);
	}, [canChangeStatus, record, statuses]);
	const accepted = capabilities.canAccept ? capabilities.acceptedStatus : undefined;
	const rejected = capabilities.canReject ? capabilities.rejectedStatus : undefined;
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
			{record.supersededBy && (
				<div className="flex min-h-11 flex-wrap items-center gap-2 rounded-[10px] border border-dashed border-line bg-surface-2/70 px-3.5 py-2.5 text-sm text-ink-2">
					<DecisionStatusMark status="superseded" />
					<span>{t("decisions.supersededBanner")}</span>
					<ReplacementDecisionLink id={record.supersededBy} />
					{record.lineage?.supersededBy && record.lineage.supersededBy.title !== record.supersededBy && (
						<span className="truncate font-medium text-ink">{record.lineage.supersededBy.title}</span>
					)}
					{record.lineage?.activeSuccessor &&
						!decisionIdsEqual(record.lineage.activeSuccessor.id, record.supersededBy) && (
							<span className="ml-auto flex flex-wrap items-center gap-1.5 text-xs text-ink">
								<span>{t("decisions.activeSuccessor")}</span>
								<ReplacementDecisionLink id={record.lineage.activeSuccessor.id} />
								<span className="font-medium">{record.lineage.activeSuccessor.title}</span>
							</span>
						)}
				</div>
			)}
			{record.status.toLowerCase() === "proposed" && (
				<>
					<div className="flex min-h-12 flex-wrap items-center gap-2.5 rounded-[10px] border border-you/30 bg-you-bg py-2.5 pr-2.5 pl-3.5 text-sm font-medium text-you">
						<DecisionStatusMark status={record.status} /> {t("decisions.proposedNotDecided")}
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
										{t("decisions.accept")}
									</button>
								)}
								{rejected && (
									<button
										type="button"
										aria-disabled={saving || undefined}
										className={SECONDARY_BUTTON}
										onClick={() => void saveStatus(rejected, "bar")}
									>
										{t("decisions.reject")}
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
