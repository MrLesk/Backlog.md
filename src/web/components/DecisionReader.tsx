import { type ReactNode, useId, useRef } from "react";
import { decisionIdsEqual } from "../../utils/decision-id";
import { useI18n } from "../contexts/I18nContext";
import type { DecisionWithDetail } from "../lib/api";
import { DecisionContent, useDecisionContent } from "./DecisionContent";
import DecisionPageLayout from "./DecisionPageLayout";
import { DecisionReviewActions, useDecisionReview } from "./DecisionReview";
import { DecisionStatusBadge, DecisionStatusMark, DecisionStatusSelect, ReplacementDecisionLink } from "./DecisionStatus";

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
	const { t } = useI18n();
	const content = useDecisionContent(record);
	const statusControl = useRef<HTMLButtonElement>(null);
	const propertyFailureId = useId();
	const review = useDecisionReview(
		record,
		onStatusSaved && (() => {
			statusControl.current?.focus({ preventScroll: true });
			onStatusSaved();
		}),
	);
	const propertyFailure = review.failure?.place === "property" ? review.failure.message : "";
	const statusProperty = review.capabilities.canEdit ? (
		<>
			<DecisionStatusSelect
				ref={statusControl}
				stored={record.status}
				statuses={review.statuses}
				loadError={review.loadError}
				onChange={(status) => void review.save(status, "property")}
				saving={Boolean(review.pending)}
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
			outlineKey={content.source}
			reviewActions={record.status.toLowerCase() === "proposed" && <DecisionReviewActions review={review} />}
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
			{review.failure?.place === "review" && <p role="alert" className="text-sm text-blocked">{review.failure.message}</p>}
			<DecisionContent content={content} />
		</DecisionPageLayout>
	);
}
