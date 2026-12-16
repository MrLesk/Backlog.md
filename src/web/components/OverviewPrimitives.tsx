import { type ReactNode, useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { firstSummaryLine, type ProjectOverview } from "../../core/overview";
import type { WorkspaceOverviewTask } from "../../core/workspace";
import { useI18n } from "../contexts/I18nContext";
import AcceptanceCriteriaProgress from "./AcceptanceCriteriaProgress";
import { ProjectMark } from "./ProjectMark";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import TaskLink from "./TaskLink";

export const OVERVIEW_DRAFTS_COLLAPSED_KEY = "overviewDraftsCollapsed";

function readInitialDraftsCollapsed(): boolean {
	try {
		return globalThis.localStorage?.getItem(OVERVIEW_DRAFTS_COLLAPSED_KEY) === "true";
	} catch {
		return false;
	}
}

export function useOverviewDraftsCollapsed(): [boolean, () => void] {
	const [collapsed, setCollapsed] = useState(readInitialDraftsCollapsed);
	const toggle = useCallback(() => {
		setCollapsed((prev) => {
			const next = !prev;
			try {
				globalThis.localStorage?.setItem(OVERVIEW_DRAFTS_COLLAPSED_KEY, String(next));
			} catch {
				// Ignore storage errors in restricted environments.
			}
			return next;
		});
	}, []);
	return [collapsed, toggle];
}

export function DraftsToggleBar({
	count,
	collapsed,
	onToggle,
}: {
	count: number;
	collapsed: boolean;
	onToggle: () => void;
}) {
	const { t, tPlural } = useI18n();
	return (
		<button
			type="button"
			aria-expanded={!collapsed}
			onClick={onToggle}
			className="overview-drafts-toggle focus-ring"
		>
			<span
				aria-hidden="true"
				className="size-3.5 shrink-0 rounded-circle border-[1.5px] border-dashed border-ink-3"
			/>
			<span className="font-mono text-xs font-medium text-ink-2">
				{tPlural(count, "overview.draftOne", "overview.draftOther")}
			</span>
			<span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-ink-3">
				<span>{collapsed ? t("overview.showDrafts") : t("overview.hideDrafts")}</span>
				<svg
					aria-hidden="true"
					viewBox="0 0 12 12"
					className={`size-3 transition-transform ${collapsed ? "-rotate-90" : ""}`}
					fill="none"
					stroke="currentColor"
					strokeWidth="1.6"
				>
					<path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
				</svg>
			</span>
		</button>
	);
}

export function BranchIndicator({ branch }: { branch: string }) {
	const { t } = useI18n();
	return (
		<span className="inline-flex min-w-0 items-center gap-1 font-mono text-xs text-ink-2">
			<svg
				viewBox="0 0 16 16"
				aria-label={t("common.branch")}
				role="img"
				className="size-3.5 shrink-0 fill-none stroke-current"
				strokeWidth="1.5"
			>
				<circle cx="4.5" cy="4" r="1.5" />
				<circle cx="4.5" cy="12" r="1.5" />
				<circle cx="11.5" cy="5.5" r="1.5" />
				<path d="M4.5 5.5v5M11.5 7c0 2.5-3 2-5.5 3.2" />
			</svg>
			<span className="truncate">{branch}</span>
		</span>
	);
}

export function StatusCounts({ overview }: { overview: ProjectOverview }) {
	const counts = [...overview.statusCounts];
	const first = overview.workflow[0];
	const final = overview.workflow.at(-1);
	const caption = [
		...counts.filter(([status]) => status !== first && status !== final),
		...counts.filter(([status]) => status === first || status === final),
	];
	return (
		<div className="overview-counts">
			<span>{caption.map(([status, count]) => `${count} ${status.toLowerCase()}`).join(" · ")}</span>
			<span aria-hidden="true" className="flex h-1.5 w-[132px] shrink-0 gap-0.5 overflow-hidden rounded-[3px]">
				{counts
					.toReversed()
					.filter(([, count]) => count > 0)
					.map(([status, count]) => (
						<i
							key={status}
							className={
								status === final
									? "bg-ink"
									: status === overview.workflow[0]
										? "bg-ink-3 opacity-45"
										: "bg-accent-strong"
							}
							style={{ flexGrow: count, minWidth: 3 }}
						/>
					))}
			</span>
		</div>
	);
}

export function OverviewTaskColumn({
	heading,
	emptyLabel,
	tasks,
	totalCount,
	moreHref,
	moreTo,
	overviewProject,
	workflow,
}: {
	heading: string;
	emptyLabel: string;
	tasks: WorkspaceOverviewTask[];
	totalCount?: number;
	moreHref?: string;
	moreTo?: string;
	overviewProject?: string;
	workflow: string[];
}) {
	const { t } = useI18n();
	const extra = totalCount !== undefined && totalCount > tasks.length ? totalCount - tasks.length : 0;
	const moreClass = "font-mono text-[11px] font-medium text-ink-3 hover:text-ink hover:underline focus-ring";
	return (
		<div className="overview-task-column min-w-0 py-2.5">
			<div className="flex items-center justify-between px-3.5 pb-1.5">
				<h3 className="section-caption">{heading}</h3>
				{extra > 0 && moreTo && (
					<Link to={moreTo} className={moreClass}>
						{t("overview.plusMore", { count: extra })}
					</Link>
				)}
				{extra > 0 && !moreTo && moreHref && (
					<a href={moreHref} className={moreClass}>
						{t("overview.plusMore", { count: extra })}
					</a>
				)}
			</div>
			{tasks.map((task) => (
				<TaskLink
					task={task}
					overviewProject={overviewProject}
					key={task.id}
					className="overview-task focus-ring"
				>
					<StatusMark status={task.status} statuses={workflow} />
					<span className="truncate font-mono text-xs font-medium text-ink-3">{task.id}</span>
					<span className="truncate" title={task.title}>
						{task.title}
					</span>
					<span className="flex min-w-0 items-center gap-2.5">
						<AcceptanceCriteriaProgress task={task} density="list" />
						{task.isBlocked && (
							<span className="rounded-chip bg-blocked-bg px-1.5 py-0.5 text-[11.5px] font-medium text-blocked">
								{t("overview.blocked")}
							</span>
						)}
						{task.assignee.length > 0 && (
							<span className="max-w-24 truncate font-mono text-xs text-ink-2" title={task.assignee.join(", ")}>
								{task.assignee.join(", ")}
							</span>
						)}
					</span>
				</TaskLink>
			))}
			{!tasks.length && <p className="px-3.5 py-1.5 text-ink-3">{emptyLabel}</p>}
		</div>
	);
}

export function WaitingCells({
	mark,
	id,
	title,
	more,
	attribution,
	projectId,
	showProjectMark = false,
	dateLabel,
	date,
	dateFormat,
	action,
}: {
	mark: ReactNode;
	id: string;
	title: string;
	more?: number;
	attribution?: string;
	projectId?: string;
	showProjectMark?: boolean;
	dateLabel: string;
	date: string;
	dateFormat?: string;
	action: string;
}) {
	const { t } = useI18n();
	return (
		<>
			{mark}
			<span className="overview-id truncate font-mono text-xs font-medium text-ink-3">{id}</span>
			<span className="overview-title font-medium" title={title}>
				<span className="overview-title-text">{title}</span>
				{more ? (
					<>
						{" "}
						<span className="overview-more font-normal text-ink-2">{t("overview.andMore", { count: more })}</span>
					</>
				) : null}
			</span>
			{attribution !== undefined && (
				<span className="overview-attribution flex min-w-0 items-center gap-1.5 text-ink-2" title={attribution}>
					{showProjectMark && <ProjectMark id={projectId} />}
					<span className="truncate">{attribution}</span>
				</span>
			)}
			<span className="overview-date font-mono text-xs text-ink-3">
				{dateLabel} <StoredDate value={date} dateFormat={dateFormat} compact />
			</span>
			<span className="overview-action justify-self-end rounded-control border border-line px-2 py-1 text-xs font-medium">
				{action}
			</span>
		</>
	);
}

export function CompletedTaskRow({
	task,
	workflow,
	dateFormat,
	overviewProject,
	attribution,
	projectId,
}: {
	task: WorkspaceOverviewTask;
	workflow: string[];
	dateFormat?: string;
	overviewProject?: string;
	attribution?: string;
	projectId?: string;
}) {
	const summaryLine = task.rowSummary?.completionLine ?? firstSummaryLine(task.finalSummary);
	const stamp = task.updatedDate ?? task.createdDate;
	return (
		<TaskLink task={task} overviewProject={overviewProject} className="overview-completed focus-ring">
			<StatusMark status={task.status} statuses={workflow} />
			<span className="truncate font-mono text-xs font-medium text-ink-3">{task.id}</span>
			<span className="min-w-0 truncate" title={summaryLine ? `${task.title} - ${summaryLine}` : task.title}>
				<span className="font-medium text-ink">{task.title}</span>
				{summaryLine && <span className="ml-2 text-ink-3">{summaryLine}</span>}
			</span>
			<span className="flex min-w-0 items-center gap-2.5">
				{attribution && (
					<span className="hidden min-w-0 max-w-36 items-center gap-1.5 text-xs text-ink-2 sm:inline-flex" title={attribution}>
						{projectId !== "." && <ProjectMark id={projectId} />}
						<span className="truncate">{attribution}</span>
					</span>
				)}
				<AcceptanceCriteriaProgress task={task} density="list" />
				{stamp && (
					<span className="font-mono text-xs text-ink-3">
						<StoredDate value={stamp} dateFormat={dateFormat} compact />
					</span>
				)}
			</span>
		</TaskLink>
	);
}
