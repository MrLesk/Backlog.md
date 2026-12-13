import { useRef, useState } from "react";
import { resolveDecisionCapabilities } from "../../core/record-lifecycle";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { DecisionWithDetail } from "../lib/api";
import { configuredDecisionStatus, useDecisionStatuses } from "./DecisionStatus";
import { Button } from "./ui";

type StatusPlace = "review" | "property";

/** Every status change uses the same configured choices, duplicate-submit guard and error handling. */
export function useDecisionReview(record: DecisionWithDetail, onSaved?: () => void) {
	const { apiClient, canWrite } = useBrowserAccess();
	const editable = canWrite && Boolean(onSaved) && !record.archived && !record.recordSource;
	const { statuses, error: loadError } = useDecisionStatuses(editable);
	const [pending, setPending] = useState<string>();
	const [failure, setFailure] = useState<{ place: StatusPlace; message: string }>();
	const inFlight = useRef(false);
	const capabilities = resolveDecisionCapabilities(record, statuses, !editable);

	async function save(status: string, place: StatusPlace) {
		if (!editable || !onSaved || inFlight.current || status === configuredDecisionStatus(record.status, statuses)) return;
		inFlight.current = true;
		setPending(status);
		setFailure(undefined);
		try {
			await apiClient.updateDecision(record.id, { status });
			onSaved();
		} catch (error) {
			setFailure({ place, message: error instanceof Error ? error.message : String(error) });
		} finally {
			inFlight.current = false;
			setPending(undefined);
		}
	}

	return { capabilities, statuses, loadError, pending, failure, save };
}

export function DecisionReviewActions({ review }: { review: ReturnType<typeof useDecisionReview> }) {
	const { t } = useI18n();
	const { capabilities, pending, save } = review;
	const accept = capabilities.canAccept && capabilities.acceptedStatus;
	const reject = capabilities.canReject && capabilities.rejectedStatus;
	if (!accept && !reject) return null;
	// Keep focus on the pressed button until the save finishes.
	return (
		<div className="ml-auto flex items-center gap-2">
			{reject && (
				<Button aria-disabled={Boolean(pending)} aria-busy={pending === reject} onClick={() => void save(reject, "review")}>
					{pending === reject ? t("common.saving") : t("decisions.reject")}
				</Button>
			)}
			{accept && (
				<Button variant="primary" aria-disabled={Boolean(pending)} aria-busy={pending === accept} onClick={() => void save(accept, "review")}>
					{pending === accept ? t("common.saving") : t("decisions.accept")}
				</Button>
			)}
		</div>
	);
}
