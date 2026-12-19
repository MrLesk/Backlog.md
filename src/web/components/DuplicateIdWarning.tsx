import { useState } from "react";
import type { DuplicateRepairPlan } from "../../core/duplicate-task-repair";
import type { TaskListItem } from "../../core/task-detail";
import { useI18n } from "../contexts/I18nContext";
import { DuplicateIdRepairModal } from "./DuplicateIdRepairModal";
import { Button, CloseIcon, IconButton } from "./ui";

interface DuplicateIdWarningProps {
	plan: DuplicateRepairPlan | null;
	tasks?: readonly Pick<TaskListItem, "id" | "flow">[];
	onRepaired: () => Promise<void>;
}

export function DuplicateIdWarning({ plan, tasks = [], onRepaired }: DuplicateIdWarningProps) {
	const { t, tPlural } = useI18n();
	const [dismissed, setDismissed] = useState(false);
	const [isRepairOpen, setIsRepairOpen] = useState(false);

	const taskGroups = Array.isArray(plan?.groups) ? plan.groups : [];
	const contentGroups = Array.isArray(plan?.contentGroups) ? plan.contentGroups : [];
	const totalGroups = taskGroups.length + contentGroups.length;

	if (dismissed) return null;
	if (!plan || totalGroups === 0) {
		// A conflict between branches has no local repair. Use the same verdict as Flow and Ready.
		const ids = tasks.filter((task) => task.flow?.ambiguous).map((task) => task.id);
		if (!ids.length) return null;
		return (
			<section className="flex items-center gap-2 border-b border-you bg-you-bg px-3 py-2 text-sm text-you sm:px-6 lg:px-5" aria-live="polite">
				<strong>{t("flow.ambiguous")}</strong>
				<span className="truncate">{ids.join(", ")}</span>
				<code className="ml-auto shrink-0">backlog doctor</code>
				<IconButton label={t("duplicates.dismissWarning")} size="sm" onClick={() => setDismissed(true)}>
					<CloseIcon className="size-3.5" />
				</IconButton>
			</section>
		);
	}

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
						<Button variant="primary" size="sm" onClick={() => setIsRepairOpen(true)}>
							{t("duplicates.reviewRepair")}
						</Button>
						<IconButton
							label={t("duplicates.dismissWarning")}
							size="sm"
							className="text-you hover:text-you"
							onClick={() => setDismissed(true)}
						>
							<CloseIcon className="size-3.5 shrink-0" />
						</IconButton>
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
