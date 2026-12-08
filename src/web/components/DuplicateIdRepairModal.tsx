import { useEffect, useRef, useState } from "react";
import type { DuplicateRepairPlan } from "../../core/duplicate-task-repair";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import Modal from "./Modal";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./ui/controls";

interface DuplicateIdRepairModalProps {
	isOpen: boolean;
	plan: DuplicateRepairPlan;
	onClose: () => void;
	onRepaired: () => Promise<void>;
}

export function DuplicateIdRepairModal({ isOpen, plan, onClose, onRepaired }: DuplicateIdRepairModalProps) {
	const { apiClient } = useBrowserAccess();
	const { t, tPlural } = useI18n();
	const [showConfirmation, setShowConfirmation] = useState(false);
	const [isRepairing, setIsRepairing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const cancelButtonRef = useRef<HTMLButtonElement>(null);
	const repairButtonRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (isOpen && showConfirmation) repairButtonRef.current?.focus();
	}, [isOpen, showConfirmation]);

	const handleClose = () => {
		if (isRepairing) return;
		setShowConfirmation(false);
		setError(null);
		onClose();
	};

	const handleRepair = async () => {
		setIsRepairing(true);
		setError(null);
		try {
			await apiClient.repairDuplicateTaskIds(plan.fingerprint);
			await onRepaired();
			handleClose();
		} catch (repairError) {
			setError(repairError instanceof Error ? repairError.message : "Duplicate task ID repair failed.");
		} finally {
			setIsRepairing(false);
		}
	};

	const contentGroups = Array.isArray(plan.contentGroups) ? plan.contentGroups : [];
	const totalGroupCount = plan.groups.length + contentGroups.length;
	const hasContentDuplicates = contentGroups.length > 0;
	const modalTitleKey = hasContentDuplicates ? "duplicates.modalRecordTitle" : "duplicates.modalTitle";
	const confirmRenameOneKey = hasContentDuplicates
		? "duplicates.confirmRenameRecordOne"
		: "duplicates.confirmRenameOne";
	const confirmRenameOtherKey = hasContentDuplicates
		? "duplicates.confirmRenameRecordOther"
		: "duplicates.confirmRenameOther";

	return (
		<Modal
			isOpen={isOpen}
			onClose={handleClose}
			title={t(modalTitleKey)}
			maxWidthClass="max-w-4xl"
			disableEscapeClose={isRepairing}
			initialFocusRef={cancelButtonRef}
		>
			<div className="space-y-5">
				<p className="text-sm text-ink-2">
					{tPlural(totalGroupCount, "duplicates.modalIntroOne", "duplicates.modalIntroOther")}
				</p>

				<div>
					<h3 className="mb-2 text-sm font-semibold text-ink">{t("duplicates.filesToRename")}</h3>
					<div className="max-h-64 overflow-y-auto rounded-control border border-line">
						<ul className="divide-y divide-line-soft">
							{plan.changes.map((change) => (
								<li key={change.sourcePath} className="space-y-1 px-4 py-3">
									<div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-ink">
										<span className="break-all font-mono">{change.oldId}</span>
										<span aria-hidden="true">→</span>
										<span className="break-all font-mono text-accent-text">{change.newId}</span>
										<span className="truncate text-ink-2">{change.title}</span>
									</div>
									<p className="break-all font-mono text-xs text-ink-3">{change.sourcePath}</p>
									<p className="break-all font-mono text-xs text-ink-3">{change.targetPath}</p>
								</li>
							))}
						</ul>
					</div>
				</div>

				<div className="rounded-control border border-you bg-you-bg p-4">
					<h3 className="text-sm font-semibold text-you">
						{plan.referenceScanComplete
							? t("duplicates.referencesRequiringReview", { count: plan.references.length })
							: t("duplicates.referenceScanIncomplete")}
					</h3>
					<p className="mt-1 text-sm text-you">
						{plan.referenceScanComplete
							? t("duplicates.referencesExplanation")
							: t("duplicates.scanIncompleteExplanation")}
					</p>
					{plan.references.length > 0 && (
						<ul className="mt-3 max-h-40 space-y-2 overflow-y-auto text-xs text-you">
							{plan.references.map((reference) => (
								<li key={`${reference.path}:${reference.line}`}>
									<p className="font-mono">{reference.path}:{reference.line}</p>
									{reference.text && <p className="truncate text-you">{reference.text}</p>}
								</li>
							))}
						</ul>
					)}
				</div>

				{plan.blockedReasons.length > 0 && (
					<div className="rounded-control border border-blocked bg-blocked-bg p-4">
						<h3 className="text-sm font-semibold text-blocked">{t("duplicates.repairBlocked")}</h3>
						<ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-blocked">
							{plan.blockedReasons.map((reason) => (
								<li key={reason}>{reason}</li>
							))}
						</ul>
					</div>
				)}

				{showConfirmation && plan.repairable && (
					<div className="rounded-control border border-you bg-you-bg p-4">
						<h3 className="text-sm font-semibold text-you">{t("duplicates.confirmRepair")}</h3>
						<p className="mt-1 text-sm text-you">
							{tPlural(plan.changes.length, confirmRenameOneKey, confirmRenameOtherKey)}
						</p>
					</div>
				)}

				{error && (
					<div role="alert" className="rounded-control bg-blocked-bg p-3 text-sm text-blocked">
						{error}
					</div>
				)}

				<div className="flex flex-wrap justify-end gap-2">
					<button
						ref={cancelButtonRef}
						type="button"
						onClick={handleClose}
						disabled={isRepairing}
						className={SECONDARY_BUTTON}
					>
						{t("common.cancel")}
					</button>
					{plan.repairable && !showConfirmation && (
						<button
							type="button"
							onClick={() => setShowConfirmation(true)}
							className={PRIMARY_BUTTON}
						>
							{t("common.continue")}
						</button>
					)}
					{plan.repairable && showConfirmation && (
						<button
							ref={repairButtonRef}
							type="button"
							onClick={handleRepair}
							disabled={isRepairing}
							className={PRIMARY_BUTTON}
						>
							{isRepairing
								? t("duplicates.repairing")
								: tPlural(plan.changes.length, "duplicates.repairFilesOne", "duplicates.repairFilesOther")}
						</button>
					)}
				</div>
			</div>
		</Modal>
	);
}
