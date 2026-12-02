import { type ReactNode, useEffect, useState } from "react";
import type { TaskStatistics } from "../../core/statistics";
import type { Task } from "../../types";
import { formatPriorityLabel } from "../../utils/priority-config";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { taskLinkLabel } from "../lib/task-links.ts";
import LoadingSpinner from "./LoadingSpinner";
import OpenQuestionsMark from "./OpenQuestionsMark";
import { PageHeader } from "./PageHeader";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";

/** The statistics as the API sends them: getTaskStatistics, with its two maps turned into objects for JSON. */
interface StatisticsData extends Omit<TaskStatistics, "statusCounts" | "priorityCounts"> {
	statusCounts: Record<string, number>;
	priorityCounts: Record<string, number>;
}

interface StatisticsProps {
	/** The configured statuses in workflow order. */
	statuses: string[];
	/** The configured priorities, highest first. */
	priorities?: string[];
	/** Whether the app is still loading its tasks. */
	isLoading?: boolean;
	dateFormat?: string;
}

// Shown one after another while the statistics load, so a slow load does not look stuck. A timer moves them on; they do
// not follow the server's actual steps.
const LOADING_MESSAGES = [
	"Building statistics…",
	"Loading local tasks…",
	"Loading archived tasks…",
	"Merging tasks…",
	"Checking task states across branches…",
	"Loading drafts…",
	"Calculating statistics…",
] as const;

/** Two sections side by side on a wide page, with a hairline between them, and one under the other on a narrow page. */
const SECTION_PAIR = "grid @4xl:grid-cols-2 @4xl:divide-x @4xl:divide-line-soft";

/**
 * The Statistics page of a project: its totals, its tasks by status and by priority, the tasks created and changed in
 * the last 7 days, and its health. Every number comes from getTaskStatistics (src/core/statistics.ts), which the server
 * runs for /api/statistics; the page only adds the remaining count and the share of all tasks in each breakdown row.
 */
export default function Statistics({ statuses, priorities, isLoading, dateFormat }: StatisticsProps) {
	const { apiClient } = useBrowserAccess();
	const [statistics, setStatistics] = useState<StatisticsData | null>(null);
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const [loadingMessage, setLoadingMessage] = useState<string>(LOADING_MESSAGES[0]);

	// Loads once, when the page opens.
	useEffect(() => {
		let isMounted = true;
		let messageIndex = 0;
		// 800ms, so a person can read each message. The last one stays until the statistics arrive.
		const messageTimer = setInterval(() => {
			messageIndex += 1;
			const message = LOADING_MESSAGES[messageIndex];
			if (message) setLoadingMessage(message);
			else clearInterval(messageTimer);
		}, 800);

		apiClient
			.fetchStatistics()
			.then((data) => {
				if (isMounted) setStatistics(data);
			})
			.catch((error) => {
				if (!isMounted) return;
				console.error("Failed to fetch statistics:", error);
				setFailed(true);
			})
			.finally(() => {
				clearInterval(messageTimer);
				if (isMounted) setLoading(false);
			});

		return () => {
			isMounted = false;
			clearInterval(messageTimer);
		};
	}, []);

	return (
		<>
			<PageHeader title={APP_PAGES.statistics.label} />
			{loading || isLoading ? (
				<LoadingSpinner text={loading ? loadingMessage : "Loading statistics…"} className="panel-gutter py-16" />
			) : failed ? (
				<p role="alert" className="panel-gutter py-10 text-center text-sm text-blocked">
					Failed to load statistics
				</p>
			) : statistics ? (
				<StatisticsReport statistics={statistics} statuses={statuses} priorities={priorities} dateFormat={dateFormat} />
			) : (
				<p className="panel-gutter py-10 text-center text-sm text-ink-2">No statistics available</p>
			)}
		</>
	);
}

interface StatisticsReportProps {
	statistics: StatisticsData;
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
	const { totalTasks, completedTasks, completionPercentage, recentActivity, projectHealth } = statistics;
	const { staleTasks, blockedTasks } = projectHealth;
	const rowContext = { statuses, priorities, dateFormat };

	// relative keeps the rows' screen-reader-only labels inside the report. Without it they are placed against the page
	// and stretch it, which gives the window a second scroll bar.
	return (
		<div className="relative @container pb-8">
			<div className="border-b border-line-soft panel-gutter py-5">
				<div className="flex flex-wrap gap-x-10 gap-y-4">
					<Figure value={totalTasks} label="Total tasks" />
					<Figure value={completedTasks} label="Completed" />
					<Figure value={totalTasks - completedTasks} label="Remaining" />
					<Figure value={`${completionPercentage}%`} label="Completion" />
					<Figure value={statistics.draftCount} label="Drafts" />
				</div>
				<ShareBar percent={completionPercentage} className="mt-4" />
			</div>

			<div className={SECTION_PAIR}>
				<Section title="Status distribution">
					<ShareList rows={statusRows(statistics.statusCounts, statuses)} total={totalTasks} />
				</Section>
				<Section title="Priority distribution">
					<ShareList rows={priorityRows(statistics, priorities)} total={totalTasks} />
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title="Recently created">
					{recentActivity.created.length > 0 ? (
						<TaskRows tasks={recentActivity.created} date="created" {...rowContext} />
					) : (
						<EmptyLine text="None in the last 7 days" />
					)}
				</Section>
				<Section title="Recently updated">
					{recentActivity.updated.length > 0 ? (
						<TaskRows tasks={recentActivity.updated} date="updated" {...rowContext} />
					) : (
						<EmptyLine text="None in the last 7 days" />
					)}
				</Section>
			</div>

			<Section title="Project health">
				{/* getTaskStatistics keeps at most five stale and five blocked tasks, so these counts stop at five: never
				    present them as totals. */}
				<p className="panel-gutter font-mono text-xs text-ink-2">
					{projectHealth.averageTaskAge}d average age ·{" "}
					<span className={staleTasks.length > 0 ? "text-you" : undefined}>{staleTasks.length} stale</span> ·{" "}
					<span className={blockedTasks.length > 0 ? "text-blocked" : undefined}>{blockedTasks.length} blocked</span>
				</p>
				<div className={SECTION_PAIR}>
					{staleTasks.length > 0 && (
						<Section title="Stale tasks (>30 days)" level={3} titleColor="text-you">
							<TaskRows tasks={staleTasks} limit={3} date="updated" {...rowContext} />
						</Section>
					)}
					{blockedTasks.length > 0 && (
						<Section title="Blocked tasks" level={3} titleColor="text-blocked">
							<TaskRows tasks={blockedTasks} limit={3} date="created" {...rowContext} />
						</Section>
					)}
				</div>
			</Section>
		</div>
	);
}

/** One of the totals: the number in mono over what it counts. */
function Figure({ value, label }: { value: number | string; label: string }) {
	return (
		<div>
			<p className="font-mono text-xl font-semibold leading-7 text-ink">{value}</p>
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

interface SectionProps {
	title: string;
	/** 2 for a part of the page, 3 for a list inside Project health. */
	level?: 2 | 3;
	/** The color of the title, where it is not the gray of a caption. */
	titleColor?: "text-you" | "text-blocked";
	children: ReactNode;
}

/** A part of the page: its title in the small caption style of the Overview, then its rows on the page gutters. */
function Section({ title, level = 2, titleColor, children }: SectionProps) {
	const Heading = level === 2 ? "h2" : "h3";
	return (
		<section className="min-w-0 pt-6">
			<Heading className={`section-caption panel-gutter pb-2 ${titleColor ?? ""}`}>{title}</Heading>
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
function priorityRows({ priorityCounts, noPriorityCount }: StatisticsData, priorities?: string[]): ShareRow[] {
	return [
		...Object.entries(priorityCounts).map(([priority, count]) => ({
			key: `priority:${priority}`,
			mark: <PriorityBars priority={priority} priorities={priorities} />,
			label: formatPriorityLabel(priority, priorities),
			count,
		})),
		{ key: "no-priority", mark: <PriorityBars priorities={priorities} />, label: "No priority", count: noPriorityCount },
	];
}

/**
 * A breakdown of all tasks: per row its mark, its name, how many tasks it has and their share of all tasks, in numbers
 * and as a bar. Rows without tasks are left out.
 */
function ShareList({ rows, total }: { rows: ShareRow[]; total: number }) {
	const listed = rows.filter((row) => row.count > 0);
	if (listed.length === 0) return <EmptyLine text="No tasks" />;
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

interface TaskRowsProps {
	tasks: Task[];
	/** The date each row shows: when its task was created, or when it last changed. */
	date: "created" | "updated";
	/** Shows only the first tasks, then how many more there are. */
	limit?: number;
	statuses: string[];
	priorities?: string[];
	dateFormat?: string;
}

/** Tasks as rows in the look of the Tasks list. */
function TaskRows({ tasks, date, limit, ...rowContext }: TaskRowsProps) {
	const shown = limit === undefined ? tasks : tasks.slice(0, limit);
	// IDs are drawn in the mono face, so a width in ch of the longest ID lines up the titles, as on the Tasks list.
	const idWidth = `${Math.max(...shown.map((task) => task.id.length))}ch`;
	return (
		<>
			<ul role="list">
				{shown.map((task) => (
					<TaskRow key={task.id} task={task} date={date} idWidth={idWidth} {...rowContext} />
				))}
			</ul>
			{tasks.length > shown.length && (
				<p className="panel-gutter pt-1 pb-2 text-xs text-ink-3">+{tasks.length - shown.length} more</p>
			)}
		</>
	);
}

interface TaskRowProps {
	task: Task;
	date: "created" | "updated";
	/** The width of the ID column: the longest ID of the list, in ch. */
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
						aria-label={taskLinkLabel(task)}
						className="min-w-0 truncate rounded-[4px] text-sm font-medium text-ink focus-ring lg:text-[0.8125rem]/5"
					>
						{task.title}
					</TaskLink>
					<OpenQuestionsMark task={task} />
				</span>
				<span className="whitespace-nowrap text-xs text-ink-3">
					<span className="sr-only">{date === "created" ? "Created " : "Updated "}</span>
					<StoredDate
						value={date === "created" ? task.createdDate : task.updatedDate || task.createdDate}
						dateFormat={dateFormat}
						compact
					/>
				</span>
			</div>
		</li>
	);
}
