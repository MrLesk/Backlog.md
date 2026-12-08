import { type ReactNode, useEffect, useState } from "react";
import type { Task } from "../../types";
import { formatPriorityLabel } from "../../utils/priority-config";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { type TranslateFn, useI18n } from "../contexts/I18nContext";
import type { BrowserStatistics } from "../lib/api.ts";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import { taskLinkLabel } from "../lib/task-links.ts";
import OpenQuestionsMark from "./OpenQuestionsMark";
import { PageHeader } from "./PageHeader";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import TaskLastChange from "./TaskLastChange";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";

interface StatisticsProps {
	/** The configured statuses in workflow order. */
	statuses: string[];
	/** The configured priorities, highest first. */
	priorities?: string[];
	/** Whether the app's first load still runs: until it ends, the configured statuses and priorities are not known. */
	isLoading?: boolean;
	dateFormat?: string;
}

/** Two sections side by side on a wide page, with a hairline between them, and one under the other on a narrow page. */
const SECTION_PAIR = "grid @4xl:grid-cols-2 @4xl:divide-x @4xl:divide-line-soft";

/** How many stale and how many blocked tasks Project health lists before "+N more". */
const HEALTH_LIST_LENGTH = 3;

/**
 * The Statistics page of a project: its totals, its tasks by status and by priority, the tasks created and changed in
 * the last 7 days, and its health. Every number comes from getTaskStatistics (src/core/statistics.ts): the server runs
 * it for /api/statistics, and in a static export fetchStatistics (src/web/lib/api.ts) runs it in the browser. The page
 * only adds the remaining count and the share of all tasks in each breakdown row.
 */
export default function Statistics({ statuses, priorities, isLoading, dateFormat }: StatisticsProps) {
	const { apiClient } = useBrowserAccess();
	const { t } = useI18n();
	const [statistics, setStatistics] = useState<BrowserStatistics | null>(null);
	const [failed, setFailed] = useState(false);
	// One request when the page opens, and one more for each Retry.
	const [request, setRequest] = useState(0);

	useEffect(() => {
		let isMounted = true;
		apiClient
			.fetchStatistics()
			.then((data) => {
				if (isMounted) setStatistics(data);
			})
			.catch((error) => {
				if (!isMounted) return;
				console.error("Failed to fetch statistics:", error);
				setFailed(true);
			});
		return () => {
			isMounted = false;
		};
	}, [apiClient, request]);

	const retry = () => {
		setFailed(false);
		setRequest((count) => count + 1);
	};

	return (
		<>
			<PageHeader title={localizedAppPage(APP_PAGES.statistics, t).label} />
			{failed ? (
				<div role="alert" className="panel-gutter py-10 text-center text-sm text-ink-2">
					<p>{t("stats.failedToLoad")}</p>
					<button
						type="button"
						onClick={retry}
						className="mt-3 rounded-control border border-line px-3 py-1.5 text-ink hover:bg-hover focus-ring"
					>
						{t("common.retry")}
					</button>
				</div>
			) : statistics && !isLoading ? (
				<StatisticsReport statistics={statistics} statuses={statuses} priorities={priorities} dateFormat={dateFormat} />
			) : (
				<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
					{t("stats.loadingStats")}
				</p>
			)}
		</>
	);
}

interface StatisticsReportProps {
	statistics: BrowserStatistics;
	statuses: string[];
	priorities?: string[];
	dateFormat?: string;
}

/**
 * The page once its statistics have loaded: the totals, the breakdowns by status and by priority, the recent tasks and
 * the project's health. The pieces below are defined outside it, so a render of the page keeps their elements: a task
 * opened from one of its links returns focus to that link when it closes.
 */
function StatisticsReport({ statistics, statuses, priorities, dateFormat }: StatisticsReportProps) {
	const { t } = useI18n();
	const { totalTasks, completedTasks, completionPercentage, recentActivity, projectHealth } = statistics;
	const { averageTaskAge, staleTasks, blockedTasks } = projectHealth;
	const shownStale = staleTasks.slice(0, HEALTH_LIST_LENGTH);
	const shownBlocked = blockedTasks.slice(0, HEALTH_LIST_LENGTH);
	// IDs are drawn in the mono face, so one width in ch, that of the longest ID on the page, lines up the titles of every
	// list, as TaskList lines up its groups.
	const shownTasks = [...recentActivity.created, ...recentActivity.updated, ...shownStale, ...shownBlocked];
	const idWidth = `${Math.max(0, ...shownTasks.map((task) => task.id.length))}ch`;
	const rowContext = { idWidth, statuses, priorities, dateFormat };

	// relative keeps the rows' screen-reader-only labels inside the report. Without it they are placed against the page
	// and stretch it, which gives the window a second scroll bar.
	return (
		<div className="relative @container pb-8">
			<div className="border-b border-line-soft panel-gutter py-5">
				{/* As wide as the figures, so the completion bar reads as theirs. */}
				<div className="w-fit">
					<div className="flex flex-wrap gap-x-10 gap-y-4">
						<Figure value={totalTasks} label={t("stats.totalTasks")} />
						<Figure value={completedTasks} label={t("stats.completed")} />
						<Figure value={totalTasks - completedTasks} label={t("stats.remaining")} />
						<Figure value={`${completionPercentage}%`} label={t("stats.completion")} />
						<Figure value={statistics.draftCount} label={t("stats.drafts")} />
					</div>
					<ShareBar percent={completionPercentage} className="mt-4" />
				</div>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.statusDistribution")}>
					<ShareList rows={statusRows(statistics.statusCounts, statuses)} total={totalTasks} />
				</Section>
				<Section title={t("stats.priorityDistribution")}>
					<ShareList rows={priorityRows(statistics, priorities, t)} total={totalTasks} />
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.recentlyCreated")}>
					{recentActivity.created.length > 0 ? (
						<TaskRows tasks={recentActivity.created} date="created" {...rowContext} />
					) : (
						<EmptyLine text={t("stats.noneLast7Days")} />
					)}
				</Section>
				<Section title={t("stats.recentlyUpdated")}>
					{recentActivity.updated.length > 0 ? (
						<TaskRows tasks={recentActivity.updated} date="lastChange" {...rowContext} />
					) : (
						<EmptyLine text={t("stats.noneLast7Days")} />
					)}
				</Section>
			</div>

			<Section title={t("stats.projectHealth")}>
				{/* getTaskStatistics keeps at most five stale and five blocked tasks, so these counts stop at five: never
				    present them as totals. */}
				<p className="panel-gutter font-mono text-xs text-ink-2">
					{t("stats.averageAge", { days: averageTaskAge })} · {t("stats.staleCount", { count: staleTasks.length })} ·{" "}
					<span className={blockedTasks.length > 0 ? "text-blocked" : undefined}>
						{t("stats.blockedCount", { count: blockedTasks.length })}
					</span>
				</p>
				<div className={SECTION_PAIR}>
					<HealthList
						title={t("stats.staleTasks")}
						titleColor="text-ink-2"
						tasks={shownStale}
						more={staleTasks.length - shownStale.length}
						{...rowContext}
					/>
					<HealthList
						title={t("stats.blockedTasks")}
						titleColor="text-blocked"
						tasks={shownBlocked}
						more={blockedTasks.length - shownBlocked.length}
						{...rowContext}
					/>
				</div>
			</Section>
		</div>
	);
}

/** One of the totals: the number in mono over what it counts. */
function Figure({ value, label }: { value: number | string; label: string }) {
	return (
		<div>
			<p className="font-mono text-lg font-semibold text-ink">{value}</p>
			<p className="text-[12.5px] text-ink-2">{label}</p>
		</div>
	);
}

/** A share drawn as a bar, `percent` of its width in ink. Hidden from screen readers, which read the number instead. */
function ShareBar({ percent, className }: { percent: number; className: string }) {
	return (
		<span aria-hidden="true" className={`block h-1.5 overflow-hidden rounded-[3px] bg-surface-2 ${className}`}>
			<span className="block h-full bg-ink" style={{ width: `${percent}%` }} />
		</span>
	);
}

/** A part of the page: its title in the small caption style of the Overview, then its rows on the page gutters. */
function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="min-w-0 pt-6">
			<h2 className="section-caption panel-gutter pb-2">{title}</h2>
			{children}
		</section>
	);
}

/** The one line a list shows when it has nothing to list. */
function EmptyLine({ text }: { text: string }) {
	return <p className="border-t border-line-soft panel-gutter py-2 text-[13px] text-ink-3">{text}</p>;
}

/** One row of a breakdown: the tasks with one status, or with one priority. */
interface ShareRow {
	key: string;
	mark: ReactNode;
	label: string;
	count: number;
}

/**
 * The status rows in workflow order: the configured statuses, then any status a task has that the configuration does
 * not list, as the Tasks list orders its groups. The order of the object's keys is not used, because JSON puts
 * number-like keys first.
 */
function statusRows(statusCounts: Record<string, number>, statuses: string[]): ShareRow[] {
	const unconfigured = Object.keys(statusCounts).filter((status) => !statuses.includes(status));
	return [...statuses, ...unconfigured].map((status) => ({
		key: status,
		// Decorative: the row prints the status name beside it.
		mark: <StatusMark status={status} statuses={statuses} decorative />,
		label: status,
		count: statusCounts[status] ?? 0,
	}));
}

/** The priority rows in the order of the statistics, highest first, then the tasks without a priority. */
function priorityRows({ priorityCounts, noPriorityCount }: BrowserStatistics, priorities: string[] | undefined, t: TranslateFn): ShareRow[] {
	// Hidden from screen readers, as the status mark is: the row prints the priority name beside it.
	const bars = (priority?: string) => (
		<span aria-hidden="true" className="inline-flex">
			<PriorityBars priority={priority} priorities={priorities} />
		</span>
	);
	return [
		...Object.entries(priorityCounts).map(([priority, count]) => ({
			key: `priority:${priority}`,
			mark: bars(priority),
			label: formatPriorityLabel(priority, priorities),
			count,
		})),
		{ key: "no-priority", mark: bars(), label: t("tasks.noPriority"), count: noPriorityCount },
	];
}

/**
 * A breakdown of all tasks: per row its mark, its name, how many tasks it has and their share of all tasks, in numbers
 * and as a bar. Rows without tasks are left out.
 */
function ShareList({ rows, total }: { rows: ShareRow[]; total: number }) {
	const { t } = useI18n();
	const listed = rows.filter((row) => row.count > 0);
	if (listed.length === 0) return <EmptyLine text={t("stats.noTasks")} />;
	// role="list": Safari's VoiceOver drops the list semantics of a list without bullets.
	return (
		<ul role="list">
			{listed.map(({ key, mark, label, count }) => {
				const percent = Math.round((count / total) * 100);
				return (
					<li key={key} className="flex items-center gap-2.5 border-t border-line-soft panel-gutter py-2 text-[13px]">
						{mark}
						<span className="min-w-0 flex-1 truncate text-ink" title={label}>
							{label}
						</span>
						<span className="font-mono text-ink">{count}</span>
						<span className="w-10 text-right font-mono text-xs text-ink-3">{percent}%</span>
						<ShareBar percent={percent} className="w-16 shrink-0" />
					</li>
				);
			})}
		</ul>
	);
}

interface HealthListProps extends Omit<TaskRowsProps, "date"> {
	title: string;
	titleColor: "text-ink-2" | "text-blocked";
}

/**
 * The stale or the blocked tasks under Project health, each with when it last changed. Its title is a plain label under
 * the section's caption, as the fields of a Properties box are, so it reads as part of Project health rather than as a
 * section of its own. It keeps its column while it has no task, so stale stays at the left and blocked at the right.
 */
function HealthList({ title, titleColor, ...taskRows }: HealthListProps) {
	return (
		<div className="min-w-0">
			{taskRows.tasks.length > 0 && (
				<section className="pt-4">
					<h3 className={`panel-gutter pb-2 text-[12.5px] font-medium ${titleColor}`}>{title}</h3>
					<TaskRows {...taskRows} date="lastChange" />
				</section>
			)}
		</div>
	);
}

interface TaskRowsProps extends Omit<TaskRowProps, "task"> {
	tasks: Task[];
	/** How many more tasks there are after these, written under them as "+N more". */
	more?: number;
}

/** Tasks as rows in the look of the Tasks list. */
function TaskRows({ tasks, more = 0, ...rowProps }: TaskRowsProps) {
	const { t } = useI18n();
	return (
		<>
			<ul role="list">
				{tasks.map((task) => (
					<TaskRow key={task.id} task={task} {...rowProps} />
				))}
			</ul>
			{more > 0 && <p className="panel-gutter pt-1 pb-2 text-xs text-ink-3">{t("overview.plusMore", { count: more })}</p>}
		</>
	);
}

interface TaskRowProps {
	task: Task;
	/** The date at the right: when the task was created, or, as on the Tasks list, when it last changed. */
	date: "created" | "lastChange";
	/** The width of the ID column, the same for every list of the page so their titles line up. */
	idWidth: string;
	statuses: string[];
	priorities?: string[];
	dateFormat?: string;
}

/**
 * One task in the look of a top-level row of the Tasks list (TaskList.tsx): priority bars, ID, status mark, the title as
 * a link with its open questions, and the compact date. It opens the task as a Tasks list row does.
 */
function TaskRow({ task, date, idWidth, statuses, priorities, dateFormat }: TaskRowProps) {
	const { t } = useI18n();
	const openTask = useOpenTask();
	return (
		<li>
			{/* The title link is the keyboard and screen reader path to the task, and the way to open it in a new tab; a
			    plain click anywhere else on the row is a shortcut for the mouse. */}
			<div
				onClick={(event) => {
					if (isTaskOpeningClick(event)) openTask(task);
				}}
				className="grid cursor-pointer grid-cols-[14px_auto_14px_minmax(0,1fr)_auto] items-center gap-x-2.5 border-t border-line-soft panel-gutter py-2 transition-colors duration-200 hover:bg-hover"
			>
				<PriorityBars priority={task.priority} priorities={priorities} />
				<span className="font-mono text-xs font-medium text-ink-3" style={{ width: idWidth }}>
					{task.id}
				</span>
				<StatusMark status={task.status} statuses={statuses} />
				<span className="flex min-w-0 items-center gap-2">
					<TaskLink
						task={task}
						title={task.title}
						aria-label={taskLinkLabel(task, t)}
						className="min-w-0 truncate rounded-[4px] text-sm font-medium text-ink focus-ring lg:text-[0.8125rem]/5"
					>
						{task.title}
					</TaskLink>
					<OpenQuestionsMark task={task} />
				</span>
				<span className="whitespace-nowrap text-xs text-ink-3">
					{date === "created" ? (
						<>
							<span className="sr-only">{t("common.created")} </span>
							<StoredDate value={task.createdDate} dateFormat={dateFormat} compact />
						</>
					) : (
						<TaskLastChange task={task} dateFormat={dateFormat} />
					)}
				</span>
			</div>
		</li>
	);
}
