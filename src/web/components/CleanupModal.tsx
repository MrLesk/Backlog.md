import React, { useEffect, useRef, useState } from "react";
import { CLEANUP_AGE_OPTIONS } from "../../utils/cleanup-age";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { TranslationKey } from "../i18n";
import Modal from "./Modal";
import StoredDate from "./StoredDate";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./ui/controls";

interface CleanupModalProps {
	isOpen: boolean;
	onClose: () => void;
	onSuccess: (message: string) => void;
	dateFormat?: string;
}

interface TaskPreview {
	id: string;
	title: string;
	updatedDate?: string;
	createdDate: string;
}

type CleanupSelection =
	| { phase: "choose" }
	| { phase: "loading"; age: number }
	| { phase: "preview" | "confirm" | "executing"; age: number; tasks: TaskPreview[] };

const CLEANUP_AGE_KEYS: Record<number, TranslationKey> = {
	1: "cleanup.age1",
	7: "cleanup.age7",
	14: "cleanup.age14",
	21: "cleanup.age21",
	30: "cleanup.age30",
	90: "cleanup.age90",
	365: "cleanup.age365",
	0: "cleanup.age0",
};

const CleanupModal: React.FC<CleanupModalProps> = ({ isOpen, onClose, onSuccess, dateFormat }) => {
	const { apiClient } = useBrowserAccess();
	const { t, tPlural } = useI18n();
	const [selection, setSelection] = useState<CleanupSelection>({ phase: "choose" });
	const [error, setError] = useState<string | null>(null);
	const requestId = useRef(0);
	const executing = useRef(false);
	const selectedAge = "age" in selection ? selection.age : null;
	const previewTasks = "tasks" in selection ? selection.tasks : [];
	const previewCount = previewTasks.length;
	const isLoadingPreview = selection.phase === "loading";
	const isExecuting = selection.phase === "executing";
	const showConfirmation = selection.phase === "confirm" || isExecuting;

	useEffect(() => {
		if (!isOpen) {
			setSelection({ phase: "choose" });
			setError(null);
		}
		return () => {
			// Closing, reopening or unmounting makes earlier responses irrelevant.
			requestId.current++;
			executing.current = false;
		};
	}, [isOpen]);

	const handleAgeSelect = async (age: number) => {
		if (executing.current) return;
		const request = ++requestId.current;
		setSelection({ phase: "loading", age });
		setError(null);

		try {
			const preview = await apiClient.getCleanupPreview(age);
			if (request !== requestId.current) return;
			setSelection({ phase: "preview", age, tasks: preview.tasks });
		} catch (err) {
			if (request !== requestId.current) return;
			setError(err instanceof Error ? err.message : "Failed to load preview");
			setSelection({ phase: "choose" });
		}
	};

	const handleExecuteCleanup = async () => {
		if (selection.phase !== "confirm" || !selection.tasks.length || executing.current) return;

		executing.current = true;
		const request = ++requestId.current;
		setSelection({ ...selection, phase: "executing" });
		setError(null);

		try {
			// Only the tasks the preview showed, not whatever matches the age by now.
			const result = await apiClient.executeCleanup(selection.tasks.map((task) => task.id));
			if (request !== requestId.current) return;

			// A task that could not be archived is shown as an error, not in the success toast.
			if (result.success && !result.failedTasks?.length) {
				onSuccess(result.message);
				handleClose();
			} else {
				setError(result.message || "Cleanup failed");
			}
		} catch (err) {
			if (request !== requestId.current) return;
			setError(err instanceof Error ? err.message : "Failed to execute cleanup");
		} finally {
			if (request === requestId.current) {
				executing.current = false;
				setSelection({ ...selection, phase: "confirm" });
			}
		}
	};

	const handleClose = () => {
		requestId.current++;
		executing.current = false;
		setSelection({ phase: "choose" });
		setError(null);
		onClose();
	};

	return (
		<Modal
			isOpen={isOpen}
			onClose={handleClose}
			disableEscapeClose={isExecuting}
			title={t("cleanup.modalTitle")}
			maxWidthClass="max-w-3xl"
		>
			<div className="space-y-6">
				{/* Age Selector */}
				<div>
					<label className="block text-sm font-medium text-ink-2 mb-3">
						{t("cleanup.minAge")}
					</label>
					<div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
						{CLEANUP_AGE_OPTIONS.map((option) => {
							const ageKey = CLEANUP_AGE_KEYS[option.value];
							return (
								<button
									key={option.value}
									type="button"
									onClick={() => handleAgeSelect(option.value)}
									disabled={isExecuting}
									className={`focus-ring rounded-control border px-3 py-2 text-[13px] font-medium transition-colors duration-200 ${
										selectedAge === option.value
											? "border-accent-strong bg-surface-2 text-ink"
											: "border-line bg-surface text-ink-2 hover:bg-hover hover:text-ink"
									} disabled:opacity-50`}
								>
									{ageKey ? t(ageKey) : option.label}
								</button>
							);
						})}
					</div>
				</div>

				{/* Error Message */}
				{error && (
					<div className="rounded-control bg-blocked-bg p-3">
						<p className="text-sm text-blocked whitespace-pre-line">{error}</p>
					</div>
				)}

				{/* Loading Preview */}
				{isLoadingPreview && (
					<div className="text-center py-4">
						<div className="text-ink-2">{t("cleanup.loadingPreview")}</div>
					</div>
				)}

				{/* Preview Section */}
				{selection.phase === "preview" && (
					<div>
						{previewCount === 0 ? (
							<div className="text-center py-8 text-ink-3">
								{t("cleanup.noFinishedTasks")}
							</div>
						) : (
							<>
								<h3 className="text-sm font-medium text-ink-2 mb-3">
									{tPlural(previewCount, "cleanup.foundOne", "cleanup.foundOther")}
								</h3>
								<div className="max-h-64 overflow-y-auto border border-line rounded-control">
									<ul className="divide-y divide-line-soft">
										{previewTasks.slice(0, 10).map((task) => (
											<li
												key={task.id}
												className="px-4 py-3 hover:bg-hover transition-colors duration-200"
											>
												<div className="flex justify-between items-start">
													<div className="flex-1 min-w-0">
														<p className="text-sm font-medium text-ink truncate">
															{task.title}
														</p>
														<p className="text-xs text-ink-3">
															<span className="font-mono">{task.id}</span> •{" "}
															<StoredDate value={task.updatedDate || task.createdDate} dateFormat={dateFormat} />
														</p>
													</div>
												</div>
											</li>
										))}
										{previewCount > 10 && (
											<li className="px-4 py-3 text-sm text-ink-3 italic">
												{t("cleanup.andMore", { count: previewCount - 10 })}
											</li>
										)}
									</ul>
								</div>
							</>
						)}
					</div>
				)}

				{/* Confirmation Section */}
				{showConfirmation && previewCount > 0 && (
					<div className="rounded-control bg-you-bg border border-you p-4">
						<h3 className="text-sm font-medium text-you mb-2">{t("cleanup.confirmTitle")}</h3>
						<p className="text-sm text-you">
							{tPlural(previewCount, "cleanup.confirmOne", "cleanup.confirmOther")}
						</p>
					</div>
				)}

				{/* Action Buttons */}
				<div className="flex justify-end gap-2">
					<button
						type="button"
						onClick={handleClose}
						disabled={isExecuting}
						className={SECONDARY_BUTTON}
					>
						{t("common.cancel")}
					</button>

					{selectedAge !== null && previewCount > 0 && (
						<>
							{!showConfirmation ? (
								<button
									type="button"
									onClick={() => {
										if (selection.phase === "preview") setSelection({ ...selection, phase: "confirm" });
									}}
									disabled={isLoadingPreview || isExecuting}
									className={PRIMARY_BUTTON}
								>
									{t("common.continue")}
								</button>
							) : (
								<button
									type="button"
									onClick={handleExecuteCleanup}
									disabled={isExecuting}
									className={PRIMARY_BUTTON}
								>
									{isExecuting
										? t("cleanup.archiving")
										: tPlural(previewCount, "cleanup.archiveOne", "cleanup.archiveOther")}
								</button>
							)}
						</>
					)}
				</div>
			</div>
		</Modal>
	);
};

export default CleanupModal;
