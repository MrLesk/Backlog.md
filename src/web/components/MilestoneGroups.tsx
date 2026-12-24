/**
 * What the Milestones page of a project (MilestonesPage) and the page All milestones of a workspace (WorkspaceMilestones)
 * show in the same way: the folded groups for completed and archived milestones, due dates, and the actions.
 */
import { type ReactNode, useId } from "react";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { EditableMilestone, MilestoneActions } from "../hooks/useMilestoneActions";
import type { MilestoneName } from "../lib/workspace-milestones";
import { resolveMilestoneCapabilities } from "../utils/milestones";
import ActionsMenu from "./ActionsMenu";
import { ProjectName } from "./ProjectMark";
import StoredDate from "./StoredDate";
import { QUIET_CONTROL } from "./TaskPageLayout";

export interface GroupBarProps {
	/** A milestone's title, "No milestone", or "Completed milestones". */
	name: string;
	count: number | string;
	isOpen: boolean;
	onToggle: () => void;
	/** The id of the element the bar opens and closes. */
	controls: string;
	/** A milestone's progress, counts per status and due date. */
	summary?: ReactNode;
	/** A milestone's task layout links and its More actions. */
	actions?: ReactNode;
}

/**
 * The bar of a group, in the look of a status group's bar in the Tasks list: a toggle with the name and the count. A
 * milestone's bar also holds its summary and, after a hairline, its actions. Below md the summary takes a line of its
 * own, starting under the name, so the name keeps its room.
 */
export function GroupBar({ name, count, isOpen, onToggle, controls, summary, actions }: GroupBarProps) {
	return (
		<div className="flex min-h-[34px] flex-wrap items-center gap-x-2 bg-surface-2 panel-gutter md:flex-nowrap">
			<h3 className="flex min-h-[34px] min-w-0 flex-1 self-stretch">
				<button
					type="button"
					aria-expanded={isOpen}
					aria-controls={controls}
					onClick={onToggle}
					className="flex w-full min-w-0 items-center gap-2 rounded-[6px] text-left text-sm font-semibold text-ink focus-ring"
				>
					<Chevron isOpen={isOpen} />
					<span className="truncate">{name}</span>
					<span className="font-mono text-[11.5px] font-medium text-ink-3">{count}</span>
				</button>
			</h3>
			{actions && (
				<div className="flex shrink-0 items-center gap-0.5 md:order-last md:ml-1 md:border-l md:border-line md:pl-2">
					{actions}
				</div>
			)}
			{/* 22px: the chevron and the gap before the name. */}
			{summary && <div className="w-full pb-2 pl-[22px] md:w-auto md:pb-0 md:pl-0">{summary}</div>}
		</div>
	);
}

function Chevron({ isOpen }: { isOpen: boolean }) {
	return (
		<svg
			viewBox="0 0 16 16"
			className={`size-3.5 shrink-0 text-ink-3 transition-transform ${isOpen ? "" : "-rotate-90"}`}
			aria-hidden="true"
		>
			<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

interface FoldedGroupProps extends Omit<GroupBarProps, "controls" | "summary" | "actions"> {
	children: ReactNode;
}

/** The completed or the archived milestones, below the active ones. */
export function FoldedGroup({ children, ...bar }: FoldedGroupProps) {
	const contentId = useId();
	return (
		<div className="border-t border-line-soft first:border-t-0">
			<GroupBar {...bar} controls={contentId} />
			{bar.isOpen && (
				<div id={contentId} className="border-t border-line-soft">
					{children}
				</div>
			)}
		</div>
	);
}

/** "Due" and the date, as a row of the Tasks list writes a task's due date. */
export function MilestoneDueDate({ dueDate, dateFormat }: { dueDate?: string; dateFormat?: string }) {
	const { t } = useI18n();
	if (!dueDate) return null;
	return (
		<span className="whitespace-nowrap text-xs text-ink-2">
			{t("common.due")} <StoredDate value={dueDate} dateFormat={dateFormat} />
		</span>
	);
}

interface MilestoneActionsMenuProps {
	milestone: EditableMilestone;
	actions: MilestoneActions;
	/** Opens the dialog, with the field "Projects" in a workspace. */
	onEdit: () => void;
}

/** Edit, Archive and Remove for an active milestone. */
export function MilestoneActionsMenu({ milestone, actions, onEdit }: MilestoneActionsMenuProps) {
	const { canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const { canEdit, canArchive, canRemove } = resolveMilestoneCapabilities({ archived: false, readOnly: !canWrite });
	if (!canEdit && !canArchive && !canRemove) return null;
	return (
		<div className="relative">
			<ActionsMenu
				label={t("common.moreActions")}
				disabled={actions.busyId === milestone.id}
				menuClassName="absolute right-0 top-full mt-1 w-max min-w-40"
				actions={[
					...(canEdit ? [{ label: t("common.edit"), onSelect: onEdit }] : []),
					...(canArchive ? [{ label: t("common.archive"), onSelect: () => void actions.archive(milestone) }] : []),
					...(canRemove ? [{ label: t("common.remove"), onSelect: () => actions.openRemove(milestone) }] : []),
				]}
			/>
		</div>
	);
}

interface ArchivedMilestoneRowProps {
	milestone: EditableMilestone;
	/** The project to name, for a milestone of another project than the page's own. */
	project?: MilestoneName["project"];
	/** Restore and Delete; absent for a milestone that is changed in its own project. */
	actions?: MilestoneActions;
	dateFormat?: string;
}

export function ArchivedMilestoneRow({ milestone, project, actions, dateFormat }: ArchivedMilestoneRowProps) {
	const { canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const { canRestore, canDelete } = resolveMilestoneCapabilities({ archived: true, readOnly: !canWrite || !actions });
	const isBusy = actions?.busyId === milestone.id;
	return (
		<li className="flex min-h-[36px] flex-wrap items-center justify-between gap-3 border-t border-line-soft panel-gutter py-1.5 first:border-t-0">
			<div className="flex min-w-0 items-center gap-2.5">
				<span className="font-mono text-xs text-ink-3">{milestone.id}</span>
				<span className="truncate text-sm font-medium text-ink">{milestone.title}</span>
				{project && <ProjectName project={project} />}
				<MilestoneDueDate dueDate={milestone.dueDate} dateFormat={dateFormat} />
			</div>
			{(canRestore || canDelete) && (
				<div className="flex shrink-0 items-center gap-1.5">
					{canRestore && (
						<button
							type="button"
							disabled={isBusy}
							onClick={() => void actions?.restore(milestone)}
							className={QUIET_CONTROL}
						>
							{t("common.restore")}
						</button>
					)}
					{canDelete && (
						<button
							type="button"
							disabled={isBusy}
							onClick={() => void actions?.deleteArchived(milestone)}
							className={`${QUIET_CONTROL} text-blocked`}
						>
							{t("common.delete")}
						</button>
					)}
				</div>
			)}
		</li>
	);
}
