import { useState } from "react";
import type { DuplicateRepairPlan } from "../../core/duplicate-task-repair";
import { useI18n } from "../contexts/I18nContext";
import { DuplicateIdRepairModal } from "./DuplicateIdRepairModal";

interface DuplicateIdWarningProps {
	plan: DuplicateRepairPlan | null;
	onRepaired: () => Promise<void>;
}

export function DuplicateIdWarning({ plan, onRepaired }: DuplicateIdWarningProps) {
	const { t, tPlural } = useI18n();
	const [dismissed, setDismissed] = useState(false);
	const [isRepairOpen, setIsRepairOpen] = useState(false);

	const taskGroups = Array.isArray(plan?.groups) ? plan.groups : [];
	const contentGroups = Array.isArray(plan?.contentGroups) ? plan.contentGroups : [];
	const totalGroups = taskGroups.length + contentGroups.length;

	if (!plan || totalGroups === 0 || dismissed) return null;

	const duplicateTaskCount = taskGroups.reduce((count, group) => count + group.tasks.length, 0);
	const duplicateContentCount = contentGroups.reduce((count, group) => count + group.records.length, 0);
	const totalDuplicateFiles = duplicateTaskCount + duplicateContentCount;
	const hasContentDuplicates = contentGroups.length > 0;
	const headingKey = hasContentDuplicates ? "duplicates.bannerRecordHeading" : "duplicates.bannerHeading";
	const summaryOneKey = hasContentDuplicates ? "duplicates.bannerRecordSummaryOne" : "duplicates.bannerSummaryOne";
	const summaryOtherKey = hasContentDuplicates
		? "duplicates.bannerRecordSummaryOther"
		: "duplicates.bannerSummaryOther";

	return (
		<>
			<section
				className="border-b border-you bg-you-bg px-3 py-2 text-you sm:px-6 lg:px-5"
				aria-live="polite"
			>
				<div className="flex min-h-9 flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-4">
					<div className="flex min-w-0 items-center gap-3">
						<svg className="h-5 w-5 shrink-0 text-you" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
							<path
								fillRule="evenodd"
								d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.515 2.625H3.72c-1.345 0-2.188-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 7a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
								clipRule="evenodd"
							/>
						</svg>
						<p className="truncate text-sm">
							<span className="font-semibold">{t(headingKey)}</span>{" "}
							{tPlural(totalGroups, summaryOneKey, summaryOtherKey, {
								groups: totalGroups,
								files: totalDuplicateFiles,
							})}
						</p>
					</div>
					<div className="ml-auto flex shrink-0 items-center gap-2">
						<button
							type="button"
							onClick={() => setIsRepairOpen(true)}
							className="rounded-control bg-ink px-3 py-1.5 text-xs font-semibold text-on-ink hover:opacity-90 focus-ring"
						>
							{t("duplicates.reviewRepair")}
						</button>
						<button
							type="button"
							onClick={() => setDismissed(true)}
							className="inline-flex h-8 w-8 items-center justify-center rounded-control text-you hover:bg-hover focus-ring"
							aria-label={t("duplicates.dismissWarning")}
						>
							<span aria-hidden="true" className="text-xl leading-none">×</span>
						</button>
					</div>
				</div>
			</section>
			<DuplicateIdRepairModal
				isOpen={isRepairOpen}
				plan={plan}
				onClose={() => setIsRepairOpen(false)}
				onRepaired={onRepaired}
			/>
		</>
	);
}
