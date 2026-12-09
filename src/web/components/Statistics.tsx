import { useEffect, useMemo, useState } from "react";
import {
	computeProjectStatistics,
	type StatisticsSnapshot,
} from "../../core/statistics";
import type { Task } from "../../types";
import { isInitialStatus, isTerminalStatus } from "../../utils/terminal-status";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { BrowserStatistics } from "../lib/api.ts";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import { taskLinkLabel } from "../lib/task-links.ts";
import {
	ActivityHeatmap,
	DonutChart,
	type DonutSliceItem,
	GaugeRing,
	Sparkline,
	StackedBar,
	StackedMatrixChart,
	TrendComboChart,
	type TrendComboPoint,
} from "./charts";
import OpenQuestionsMark from "./OpenQuestionsMark";
import { PageHeader } from "./PageHeader";
import PriorityBars from "./PriorityBars";
import {
	BottlenecksTabView,
	buildPriorityMatrixRows,
	DeliveryAndRigorTabView,
	EmptyLine,
	PortfolioTabView,
	RefTaskList,
	SECTION_PAIR,
	Section,
	WorkloadAndHotspotsTabView,
} from "./StatisticsSections";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import TaskLastChange from "./TaskLastChange";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";

export interface StatisticsProps {
	/** The configured statuses in workflow order. */
	statuses: string[];
	/** The configured priorities, highest first. */
	priorities?: string[];
	/** Whether the app's first load still runs: until it ends, the configured statuses and priorities are not known. */
	isLoading?: boolean;
	dateFormat?: string;
	/** Workspace mode queries `/workspace/api/statistics` (or scoped superproject statistics) and enables Portfolio view. */
	workspaceMode?: boolean;
	/** Optional nested superproject scope ID when in workspace mode. */
	scopeId?: string;
	/** Optional override title for workspace or scoped domain statistics headers. */
	headerTitle?: string;
	/** Optional count badge for workspace headers. */
	headerCount?: string | number;
}

type StatsTabId = "portfolio" | "pulse" | "bottlenecks" | "delivery" | "workload";
type WindowOption = 14 | 30 | 90 | "all";

const WINDOW_OPTIONS: readonly WindowOption[] = [14, 30, 90, "all"];

const EXTRA_STATUS_COLORS = [
	"var(--color-syntax-keyword)",
	"var(--color-you)",
	"var(--color-syntax-string)",
	"var(--color-blocked)",
];

/**
 * Normalizes a `BrowserStatistics` payload into a complete 2.0 `StatisticsSnapshot`.
 * Live 2.0 API responses and `computeBrowserSnapshotStatistics` already include `summary`;
 * legacy 1.x mocked payloads in tests are upgraded cleanly while preserving their exact totals and counts.
 */
function normalizeStatisticsSnapshot(
	raw: BrowserStatistics,
	statuses: string[],
	priorities?: string[],
): StatisticsSnapshot {
	if ("summary" in raw && raw.summary && raw.trends && raw.distributions) {
		return raw as StatisticsSnapshot;
	}

	const seen = new Map<string, Task>();
	const addList = (list: readonly Task[]) => {
		for (const item of list) {
			if (!seen.has(item.id)) seen.set(item.id, item);
		}
	};
	addList(raw.recentActivity.created);
	addList(raw.recentActivity.updated);
	addList(raw.projectHealth.staleTasks);
	addList(raw.projectHealth.blockedTasks);

	const base = computeProjectStatistics({
		tasks: [...seen.values()],
		statuses,
		priorities,
	});

	const unconfigured = Object.keys(raw.statusCounts).filter((s) => !statuses.includes(s));
	const orderedStatuses = [...statuses, ...unconfigured];
	const openTasks = Math.max(0, raw.totalTasks - raw.completedTasks);

	return {
		...base,
		statusCounts: raw.statusCounts,
		priorityCounts: raw.priorityCounts,
		noPriorityCount: raw.noPriorityCount,
		totalTasks: raw.totalTasks,
		completedTasks: raw.completedTasks,
		completionPercentage: raw.completionPercentage,
		draftCount: raw.draftCount,
		recentActivity: raw.recentActivity,
		projectHealth: raw.projectHealth,
		summary: {
			...base.summary,
			totalTasks: raw.totalTasks,
			completedTasks: raw.completedTasks,
			openTasks,
			completionPercentage: raw.completionPercentage,
			draftCount: raw.draftCount,
		},
		distributions: {
			...base.distributions,
			statusOrder: orderedStatuses,
			statusCounts: raw.statusCounts,
			priorityCounts: raw.priorityCounts,
			noPriorityCount: raw.noPriorityCount,
		},
	};
}

export default function Statistics({
	statuses,
	priorities,
	isLoading,
	dateFormat,
	workspaceMode = false,
	scopeId,
	headerTitle,
	headerCount,
}: StatisticsProps) {
	const { apiClient } = useBrowserAccess();
	const { t } = useI18n();
	const [rawStatistics, setRawStatistics] = useState<BrowserStatistics | null>(null);
	const [failed, setFailed] = useState(false);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [request, setRequest] = useState(0);
	const [windowDays, setWindowDays] = useState<WindowOption>("all");
	const [activeTab, setActiveTab] = useState<StatsTabId>(() => (workspaceMode ? "portfolio" : "pulse"));

	useEffect(() => {
		let isMounted = true;
		setIsRefreshing(true);
		const requestedDays = windowDays === "all" ? null : windowDays;
		const promise = workspaceMode
			? apiClient.fetchWorkspaceStatistics({ scopeId, windowDays: requestedDays })
			: requestedDays === null
				? apiClient.fetchStatistics()
				: apiClient.fetchStatistics(requestedDays);

		promise
			.then((data) => {
				if (!isMounted) return;
				setFailed(false);
				setRawStatistics(data);
				setIsRefreshing(false);
			})
			.catch((error) => {
				if (!isMounted) return;
				console.error("Failed to fetch statistics:", error);
				setFailed(true);
				setIsRefreshing(false);
			});

		return () => {
			isMounted = false;
		};
	}, [apiClient, workspaceMode, scopeId, windowDays, request]);

	const snapshot = useMemo(
		() => (rawStatistics ? normalizeStatisticsSnapshot(rawStatistics, statuses, priorities) : null),
		[rawStatistics, statuses, priorities],
	);

	const hasPortfolio = Boolean(workspaceMode && snapshot?.portfolio && snapshot.portfolio.nodes.length > 0);
	const effectiveTab: StatsTabId = activeTab === "portfolio" && !hasPortfolio ? "pulse" : activeTab;

	const retry = () => {
		setFailed(false);
		setRequest((count) => count + 1);
	};

	const tabs: Array<{ id: StatsTabId; label: string; badge?: number }> = [
		...(hasPortfolio
			? [
					{
						id: "portfolio" as const,
						label: t("stats.tabPortfolio"),
						badge: snapshot?.scope.projectCount,
					},
				]
			: []),
		{ id: "pulse", label: t("stats.tabPulse") },
		{
			id: "bottlenecks",
			label: t("stats.tabBottlenecks"),
			badge: snapshot ? snapshot.summary.blockedCount + snapshot.waiting.total : undefined,
		},
		{ id: "delivery", label: t("stats.tabDelivery") },
		{ id: "workload", label: t("stats.tabWorkload") },
	];

	const windowLabel = (opt: WindowOption): string => {
		if (opt === 14) return "14d";
		if (opt === 30) return "30d";
		if (opt === 90) return "90d";
		return t("stats.windowAll");
	};

	return (
		<>
			<PageHeader
				title={headerTitle ?? localizedAppPage(APP_PAGES.statistics, t).label}
				count={headerCount}
				progress={
					snapshot ? { done: snapshot.summary.completedTasks, total: snapshot.summary.totalTasks } : undefined
				}
			>
				<div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
					<div role="tablist" className="flex flex-wrap items-center gap-1">
						{tabs.map((tab) => {
							const selected = effectiveTab === tab.id;
							return (
								<button
									key={tab.id}
									type="button"
									role="tab"
									aria-selected={selected}
									onClick={() => setActiveTab(tab.id)}
									className={`inline-flex cursor-pointer items-center gap-1.5 rounded-control px-2.5 py-1 text-[13px] font-medium transition-colors focus-ring ${
										selected
											? "bg-surface text-ink ring-1 ring-inset ring-line"
											: "text-ink-2 hover:bg-hover hover:text-ink"
									}`}
								>
									<span>{tab.label}</span>
									{tab.badge !== undefined && tab.badge > 0 && (
										<span className="rounded-chip bg-surface-2 px-1.5 py-px font-mono text-[11px] text-ink-3">
											{tab.badge}
										</span>
									)}
								</button>
							);
						})}
					</div>

					<div className="inline-flex items-center rounded-control border border-line bg-surface p-0.5">
						{WINDOW_OPTIONS.map((opt) => {
							const active = windowDays === opt;
							return (
								<button
									key={opt}
									type="button"
									onClick={() => setWindowDays(opt)}
									className={`cursor-pointer rounded-[5px] px-2 py-0.5 font-mono text-xs transition-colors focus-ring ${
										active ? "bg-ink font-medium text-on-ink" : "text-ink-2 hover:text-ink"
									}`}
								>
									{windowLabel(opt)}
								</button>
							);
						})}
					</div>
				</div>
			</PageHeader>

			{failed && !snapshot ? (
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
			) : snapshot && !isLoading ? (
				<div
					aria-busy={isRefreshing || undefined}
					className={`relative @container pb-10 transition-opacity duration-150 ${isRefreshing ? "opacity-65" : "opacity-100"}`}
				>
					{effectiveTab === "portfolio" && <PortfolioTabView snapshot={snapshot} />}
					{effectiveTab === "pulse" && (
						<PulseTabView
							snapshot={snapshot}
							statuses={statuses}
							priorities={priorities}
							dateFormat={dateFormat}
							workspaceMode={workspaceMode}
						/>
					)}
					{effectiveTab === "bottlenecks" && (
						<BottlenecksTabView
							snapshot={snapshot}
							statuses={statuses}
							priorities={priorities}
							workspaceMode={workspaceMode}
						/>
					)}
					{effectiveTab === "delivery" && (
						<DeliveryAndRigorTabView
							snapshot={snapshot}
							statuses={statuses}
							priorities={priorities}
							workspaceMode={workspaceMode}
						/>
					)}
					{effectiveTab === "workload" && <WorkloadAndHotspotsTabView snapshot={snapshot} />}
				</div>
			) : (
				<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
					{t("stats.loadingStats")}
				</p>
			)}
		</>
	);
}

interface PulseTabViewProps {
	snapshot: StatisticsSnapshot;
	statuses: string[];
	priorities?: string[];
	dateFormat?: string;
	workspaceMode: boolean;
}

function statusColorFor(status: string, statuses: string[], extraIndex: number): string {
	if (isTerminalStatus(status, statuses)) return "var(--color-ink)";
	if (isInitialStatus(status, statuses)) return "var(--color-ink-3)";
	if (statuses.includes(status)) return "var(--color-accent-strong)";
	return EXTRA_STATUS_COLORS[extraIndex % EXTRA_STATUS_COLORS.length]!;
}

function PulseTabView({ snapshot, statuses, priorities, dateFormat, workspaceMode }: PulseTabViewProps) {
	const { t } = useI18n();
	const { summary, trends, timings, distributions, recentActivity, recentRefs } = snapshot;

	const unconfigured = Object.keys(snapshot.statusCounts).filter((status) => !statuses.includes(status));
	const orderedStatuses = [...statuses, ...unconfigured];
	const statusSlices: DonutSliceItem[] = orderedStatuses.map((status, index) => ({
		key: status,
		label: status,
		value: snapshot.statusCounts[status] ?? 0,
		color: statusColorFor(status, statuses, index),
		mark: <StatusMark status={status} statuses={statuses} decorative />,
	}));

	const priorityMatrixRows = buildPriorityMatrixRows(snapshot, priorities, t);
	const weeklyCompletedValues = trends.weeklySeries.map((w) => w.completed);
	const trendPoints: TrendComboPoint[] = trends.weeklySeries.map((w) => ({
		key: w.weekStart,
		label: w.label,
		created: w.created,
		completed: w.completed,
		cumulativeOpen: w.cumulativeOpen,
	}));

	const shownTasks = [...recentActivity.created, ...recentActivity.updated];
	const idWidth = `${Math.max(4, ...shownTasks.map((task) => task.id.length))}ch`;
	const rowContext = { idWidth, statuses, priorities, dateFormat };

	return (
		<div>
			<div className="border-b border-line-soft panel-gutter py-5">
				<div className="flex flex-wrap items-center gap-6">
					<GaugeRing percent={summary.completionPercentage} size={68} color="var(--color-accent-strong)" />

					<div className="flex flex-1 flex-wrap items-start gap-x-8 gap-y-3">
						<KpiMetric value={summary.totalTasks} label={t("stats.totalTasks")} />
						<KpiMetric value={summary.completedTasks} label={t("stats.completed")} />
						<KpiMetric value={summary.openTasks} label={t("stats.remaining")} />
						<KpiMetric
							value={summary.inProgressCount}
							label={t("stats.inProgress")}
							tone={summary.inProgressCount > 0 ? "accent" : "default"}
						/>
						<KpiMetric value={summary.readyCount} label={t("stats.readyNow")} />
						<KpiMetric
							value={summary.blockedCount}
							label={t("stats.blocked")}
							tone={summary.blockedCount > 0 ? "blocked" : "default"}
						/>
						<KpiMetric
							value={summary.waitingOnHumanCount}
							label={t("stats.waitingOnYou")}
							tone={summary.waitingOnHumanCount > 0 ? "you" : "default"}
						/>
						<div className="flex items-center gap-2.5">
							<KpiMetric
								value={t("stats.perWeek", { value: trends.avgCompletedPerWeek })}
								label={t("stats.weeklyVelocity")}
							/>
							<Sparkline values={weeklyCompletedValues} width={68} height={22} />
						</div>
						<KpiMetric
							value={t("stats.daysShort", { days: timings.leadTime.medianDays })}
							label={t("stats.medianLeadTime")}
						/>
						<KpiMetric value={summary.draftCount} label={t("stats.drafts")} />
					</div>
				</div>

				<div className="mt-4">
					<StackedBar
						heightClass="h-2"
						showLegend
						segments={[
							{
								key: "done",
								label: t("stats.completed"),
								value: distributions.stages.done,
								color: "var(--color-ink)",
							},
							{
								key: "active",
								label: t("stats.inProgress"),
								value: distributions.stages.inProgress,
								color: "var(--color-accent-strong)",
							},
							{
								key: "ready",
								label: t("stats.readyNow"),
								value: distributions.stages.ready,
								color: "var(--color-syntax-string)",
							},
							{
								key: "blocked",
								label: t("stats.blocked"),
								value: distributions.stages.blocked,
								color: "var(--color-blocked)",
							},
						]}
					/>
				</div>
			</div>

			<div className={SECTION_PAIR}>
				<Section
					title={t("stats.throughputAndBurnup")}
					badge={
						<span className="font-mono text-xs text-ink-3">
							+{trends.createdInWindow} / -{trends.completedInWindow} (
							{trends.windowDays === null ? t("stats.windowAll") : `${trends.windowDays}d`})
						</span>
					}
				>
					<div className="panel-gutter">
						<TrendComboChart
							points={trendPoints}
							createdLabel={t("stats.created")}
							completedLabel={t("stats.completed")}
							openScopeLabel={t("stats.openScope")}
							emptyLabel={t("stats.noTasks")}
						/>
					</div>
				</Section>

				<Section
					title={t("stats.activityRhythm")}
					badge={<span className="font-mono text-xs text-ink-3">{trends.dailyActivity.length}d</span>}
				>
					<div className="panel-gutter">
						<ActivityHeatmap
							days={trends.dailyActivity}
							lessLabel={t("stats.less")}
							moreLabel={t("stats.more")}
						/>
					</div>
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.statusDistribution")}>
					<div className="panel-gutter">
						<DonutChart
							slices={statusSlices}
							centerValue={snapshot.totalTasks}
							centerLabel={t("stats.totalTasks")}
							emptyLabel={t("stats.noTasks")}
						/>
					</div>
				</Section>

				<Section title={t("stats.priorityByStage")}>
					<div className="panel-gutter">
						<StackedMatrixChart
							rows={priorityMatrixRows}
							legend={[
								{ key: "active", label: t("stats.inProgress"), color: "var(--color-accent-strong)" },
								{ key: "ready", label: t("stats.readyNow"), color: "var(--color-syntax-string)" },
								{ key: "blocked", label: t("stats.blocked"), color: "var(--color-blocked)" },
								{ key: "done", label: t("stats.completed"), color: "var(--color-ink)" },
							]}
							emptyLabel={t("stats.noTasks")}
						/>
					</div>
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.recentlyCreated")}>
					{workspaceMode ? (
						recentRefs.created.length > 0 ? (
							<RefTaskList
								items={recentRefs.created}
								statuses={statuses}
								priorities={priorities}
								workspaceMode
								rightLabel={(item) => item.createdDate.slice(0, 10)}
							/>
						) : (
							<EmptyLine text={snapshot.scope.windowDays === null ? t("stats.noneLast7Days") : t("stats.noTasks")} />
						)
					) : recentActivity.created.length > 0 ? (
						<TaskRows tasks={recentActivity.created} date="created" {...rowContext} />
					) : (
						<EmptyLine text={snapshot.scope.windowDays === null ? t("stats.noneLast7Days") : t("stats.noTasks")} />
					)}
				</Section>

				<Section title={t("stats.recentlyUpdated")}>
					{workspaceMode ? (
						recentRefs.updated.length > 0 ? (
							<RefTaskList
								items={recentRefs.updated}
								statuses={statuses}
								priorities={priorities}
								workspaceMode
								rightLabel={(item) => (item.updatedDate ?? item.createdDate).slice(0, 10)}
							/>
						) : (
							<EmptyLine text={snapshot.scope.windowDays === null ? t("stats.noneLast7Days") : t("stats.noTasks")} />
						)
					) : recentActivity.updated.length > 0 ? (
						<TaskRows tasks={recentActivity.updated} date="lastChange" {...rowContext} />
					) : (
						<EmptyLine text={snapshot.scope.windowDays === null ? t("stats.noneLast7Days") : t("stats.noTasks")} />
					)}
				</Section>
			</div>
		</div>
	);
}

function KpiMetric({
	value,
	label,
	tone = "default",
}: {
	value: number | string;
	label: string;
	tone?: "default" | "accent" | "blocked" | "you";
}) {
	const valueClass =
		tone === "blocked"
			? "text-blocked"
			: tone === "you"
				? "text-you"
				: tone === "accent"
					? "text-accent-text"
					: "text-ink";
	return (
		<div>
			<p className={`font-mono text-lg font-semibold leading-tight ${valueClass}`}>{value}</p>
			<p className="text-[12px] text-ink-2">{label}</p>
		</div>
	);
}

interface TaskRowsProps extends Omit<TaskRowProps, "task"> {
	tasks: Task[];
	more?: number;
}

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
	date: "created" | "lastChange";
	idWidth: string;
	statuses: string[];
	priorities?: string[];
	dateFormat?: string;
}

function TaskRow({ task, date, idWidth, statuses, priorities, dateFormat }: TaskRowProps) {
	const { t } = useI18n();
	const openTask = useOpenTask();
	return (
		<li>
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
