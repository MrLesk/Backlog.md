import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { computeProjectStatistics, formatDurationHoursOrDays, type StatisticsSnapshot } from "../../core/statistics";
import type { Task } from "../../types";
import { isInitialStatus, isTerminalStatus } from "../../utils/terminal-status";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { BrowserStatistics } from "../lib/api.ts";
import { APP_PAGES, localizedAppPage } from "../lib/app-pages";
import { taskLinkLabel } from "../lib/task-links.ts";
import {
	ActivityHeatmap,
	Sparkline,
	StackedBar,
	StackedMatrixChart,
	type StackedMatrixRow,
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
	matchesStatisticsCrossFilter,
	PortfolioTabView,
	RefTaskList,
	SECTION_PAIR,
	Section,
	type StatisticsCrossFilter,
	type StatisticsLinkTarget,
	type StatisticsRouteScope,
	statisticsProposedDecisionsLink,
	statisticsRecordLink,
	statisticsTasksHref,
	WorkloadAndHotspotsTabView,
} from "./StatisticsSections";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import TaskLastChange from "./TaskLastChange";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";

export interface StatisticsProps {
	statuses: string[];
	priorities?: string[];
	isLoading?: boolean;
	dateFormat?: string;
	workspaceMode?: boolean;
	scopeId?: string;
	headerTitle?: string;
	headerCount?: string | number;
}

type StatsTabId = "portfolio" | "pulse" | "bottlenecks" | "delivery" | "workload";
type WindowOption = 14 | 30 | 90 | "all";

const WINDOW_OPTIONS: readonly WindowOption[] = [14, 30, 90, "all"];
const VALID_TABS: readonly StatsTabId[] = ["portfolio", "pulse", "bottlenecks", "delivery", "workload"];

function parseUrlWindow(raw: string | null): WindowOption {
	if (raw === "14") return 14;
	if (raw === "30") return 30;
	if (raw === "90") return 90;
	return "all";
}

function parseUrlTab(raw: string | null, workspaceMode: boolean): StatsTabId {
	if (raw && (VALID_TABS as readonly string[]).includes(raw)) {
		return raw as StatsTabId;
	}
	return workspaceMode ? "portfolio" : "pulse";
}

function parseUrlCrossFilter(params: URLSearchParams): StatisticsCrossFilter | null {
	for (const kind of ["assignee", "label", "milestone", "project"] as const) {
		const val = params.get(kind)?.trim();
		if (val) return { kind, value: val };
	}
	return null;
}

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

	const base = computeProjectStatistics({ tasks: [...seen.values()], statuses, priorities });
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

function StatisticsHeaderControls({
	tabs,
	effectiveTab,
	windowDays,
	windowLabel,
	onSelectTab,
	onSelectWindow,
}: {
	tabs: ReadonlyArray<{ id: StatsTabId; label: string; badge?: number }>;
	effectiveTab: StatsTabId;
	windowDays: WindowOption;
	windowLabel: (opt: WindowOption) => string;
	onSelectTab: (tab: StatsTabId) => void;
	onSelectWindow: (opt: WindowOption) => void;
}) {
	return (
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
							onClick={() => onSelectTab(tab.id)}
							className={`inline-flex cursor-pointer items-center gap-1.5 rounded-control px-2.5 py-1 text-[13px] font-medium transition-colors focus-ring ${
								selected ? "bg-surface text-ink ring-1 ring-inset ring-line" : "text-ink-2 hover:bg-hover hover:text-ink"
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
				{WINDOW_OPTIONS.map((opt) => (
					<button
						key={opt}
						type="button"
						onClick={() => onSelectWindow(opt)}
						className={`cursor-pointer rounded-[5px] px-2 py-0.5 font-mono text-xs transition-colors focus-ring ${
							windowDays === opt ? "bg-ink font-medium text-on-ink" : "text-ink-2 hover:text-ink"
						}`}
					>
						{windowLabel(opt)}
					</button>
				))}
			</div>
		</div>
	);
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
	const [searchParams, setSearchParams] = useSearchParams();
	const [rawStatistics, setRawStatistics] = useState<BrowserStatistics | null>(null);
	const [failed, setFailed] = useState(false);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [request, setRequest] = useState(0);
	const [loadedWindowDays, setLoadedWindowDays] = useState<WindowOption>(() =>
		parseUrlWindow(searchParams.get("days")),
	);

	const windowDays = parseUrlWindow(searchParams.get("days"));
	const activeTab = parseUrlTab(searchParams.get("tab"), workspaceMode);
	const crossFilter = useMemo(() => parseUrlCrossFilter(searchParams), [searchParams]);

	const setWindowDays = (nextWindow: WindowOption) => {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				if (nextWindow === "all") next.delete("days");
				else next.set("days", String(nextWindow));
				return next;
			},
			{ replace: true },
		);
	};

	const setActiveTab = (nextTab: StatsTabId) => {
		const defaultTab: StatsTabId = workspaceMode ? "portfolio" : "pulse";
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				if (nextTab === defaultTab) next.delete("tab");
				else next.set("tab", nextTab);
				return next;
			},
			{ replace: true },
		);
	};

	const clearCrossFilter = () => {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				for (const key of ["assignee", "label", "milestone", "project"]) next.delete(key);
				return next;
			},
			{ replace: true },
		);
	};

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
				setLoadedWindowDays(windowDays);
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
	const routeScope: StatisticsRouteScope = { workspaceMode, scopeId };

	const retry = () => {
		setFailed(false);
		setRequest((count) => count + 1);
	};

	const tabs: Array<{ id: StatsTabId; label: string; badge?: number }> = [
		...(hasPortfolio
			? [{ id: "portfolio" as const, label: t("stats.tabPortfolio"), badge: snapshot?.scope.projectCount }]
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

	const windowLabel = (opt: WindowOption): string => (opt === "all" ? t("stats.windowAll") : `${opt}d`);

	const renderActiveTab = (snap: StatisticsSnapshot): ReactNode => {
		if (effectiveTab === "portfolio") return <PortfolioTabView snapshot={snap} />;
		if (effectiveTab === "bottlenecks") {
			return (
				<BottlenecksTabView
					snapshot={snap}
					statuses={statuses}
					priorities={priorities}
					workspaceMode={workspaceMode}
					scopeId={scopeId}
					crossFilter={crossFilter}
				/>
			);
		}
		if (effectiveTab === "delivery") {
			return (
				<DeliveryAndRigorTabView
					snapshot={snap}
					statuses={statuses}
					priorities={priorities}
					workspaceMode={workspaceMode}
					scopeId={scopeId}
				/>
			);
		}
		if (effectiveTab === "workload") {
			return <WorkloadAndHotspotsTabView snapshot={snap} workspaceMode={workspaceMode} scopeId={scopeId} />;
		}
		return (
			<PulseTabView
				snapshot={snap}
				statuses={statuses}
				priorities={priorities}
				dateFormat={dateFormat}
				workspaceMode={workspaceMode}
				scopeId={scopeId}
				crossFilter={crossFilter}
				onOpenBottlenecks={() => setActiveTab("bottlenecks")}
			/>
		);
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
				<StatisticsHeaderControls
					tabs={tabs}
					effectiveTab={effectiveTab}
					windowDays={windowDays}
					windowLabel={windowLabel}
					onSelectTab={setActiveTab}
					onSelectWindow={setWindowDays}
				/>
			</PageHeader>

			{failed && snapshot && (
				<div
					role="alert"
					className="flex flex-wrap items-center justify-between gap-3 border-b border-blocked/30 bg-blocked-bg/50 panel-gutter py-2.5 text-xs text-ink"
				>
					<span>{`${t("stats.failedToLoad")} (showing ${windowLabel(loadedWindowDays)})`}</span>
					<button
						type="button"
						onClick={retry}
						className="cursor-pointer rounded-control border border-line bg-surface px-2.5 py-1 font-medium text-ink hover:bg-hover focus-ring"
					>
						{t("common.retry")}
					</button>
				</div>
			)}

			{crossFilter && (
				<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft bg-surface-2/60 panel-gutter py-2 text-xs">
					<span className="font-mono text-ink-2">{`Filter: ${crossFilter.kind}=${crossFilter.value}`}</span>
					<div className="flex items-center gap-2">
						{crossFilter.kind !== "project" && (
							<Link
								to={statisticsTasksHref({ [crossFilter.kind]: crossFilter.value }, routeScope)}
								className="font-medium text-accent-text hover:underline focus-ring"
							>
								Open in Tasks
							</Link>
						)}
						<button
							type="button"
							onClick={clearCrossFilter}
							className="cursor-pointer rounded-chip border border-line bg-surface px-2 py-0.5 text-ink-2 hover:bg-hover hover:text-ink focus-ring"
						>
							Clear
						</button>
					</div>
				</div>
			)}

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
					{renderActiveTab(snapshot)}
				</div>
			) : (
				<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
					{t("stats.loadingStats")}
				</p>
			)}
		</>
	);
}

function LiveCard({
	title,
	count,
	meta,
	tone = "default",
	link,
	onClick,
}: {
	title: string;
	count: number;
	meta: string;
	tone?: "default" | "accent" | "blocked" | "you";
	link?: StatisticsLinkTarget;
	onClick?: () => void;
}) {
	const countColor =
		tone === "you"
			? "text-you"
			: tone === "blocked"
				? "text-blocked"
				: tone === "accent"
					? "text-accent-text"
					: "text-ink";
	const inner = (
		<>
			<div className="flex items-baseline justify-between gap-2">
				<span className="text-xs font-medium text-ink-2">{title}</span>
				<span className={`font-mono text-xl font-semibold ${countColor}`}>{count}</span>
			</div>
			<p className="mt-1.5 font-mono text-[11px] text-ink-3">{meta}</p>
		</>
	);
	const cardClass =
		"flex flex-col justify-between rounded-control border border-line bg-surface p-3 text-left transition-colors hover:bg-hover focus-ring";

	if (link) {
		return (
			<Link {...link} className={cardClass}>
				{inner}
			</Link>
		);
	}
	return (
		<button type="button" onClick={onClick} className={`cursor-pointer ${cardClass}`}>
			{inner}
		</button>
	);
}

function CollapsibleDraftsSection({
	snapshot,
	routeScope,
}: {
	snapshot: StatisticsSnapshot;
	routeScope: StatisticsRouteScope;
}) {
	const { t, tPlural } = useI18n();
	const [open, setOpen] = useState(false);
	const { waiting } = snapshot;

	return (
		<div className="mt-3 rounded-control border border-line-soft bg-surface-2/50">
			<div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
				<button
					type="button"
					aria-expanded={open}
					onClick={() => setOpen((prev) => !prev)}
					className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink hover:underline focus-ring"
				>
					<span className="font-mono text-ink-3">{open ? "▾" : "▸"}</span>
					<span>{tPlural(waiting.draftCount, "stats.draftsToTriageOne", "stats.draftsToTriageOther")}</span>
					<span className="font-mono text-ink-3">{t("stats.oldestDraftAge", { days: waiting.oldestDraftDays })}</span>
				</button>
				<Link
					{...statisticsRecordLink("/drafts", routeScope)}
					className="font-mono text-[11px] text-accent-text hover:underline focus-ring"
				>
					{t("stats.openDrafts")}
				</Link>
			</div>
			{open && (
				<ul role="list" className="divide-y divide-line-soft border-t border-line-soft px-3 py-1 text-xs">
					{waiting.drafts.slice(0, 8).map((draft) => (
						<li key={`${draft.projectId ?? "."}:${draft.id}`} className="flex items-center justify-between gap-2 py-1.5">
							<span className="min-w-0 truncate text-ink">{`${draft.id}  ${draft.title}`}</span>
							<span className="shrink-0 font-mono text-ink-3">{t("stats.daysShort", { days: draft.ageDays })}</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function LiveActionCards({
	snapshot,
	statuses,
	routeScope,
	onOpenBottlenecks,
}: {
	snapshot: StatisticsSnapshot;
	statuses: string[];
	routeScope: StatisticsRouteScope;
	onOpenBottlenecks: () => void;
}) {
	const { t, tPlural } = useI18n();
	const { summary, waiting, bottlenecks, rigor } = snapshot;
	const activeStatuses = statuses.filter((s) => !isInitialStatus(s, statuses) && !isTerminalStatus(s, statuses));

	const riskTotal = rigor.collisionPairs.length + bottlenecks.stalledWipTasks.total + summary.overdueCount;
	const needsYouLink =
		waiting.openQuestionsCount === 0 && waiting.proposedDecisionsCount > 0
			? statisticsProposedDecisionsLink(routeScope)
			: { to: statisticsTasksHref({ needsFeedback: "true" }, routeScope) };

	const blockedParts = [
		tPlural(bottlenecks.blockedByWorkCount, "stats.blockedByWorkCountOne", "stats.blockedByWorkCountOther"),
	];
	if (bottlenecks.blockedByUnknownCount > 0) {
		blockedParts.push(
			tPlural(bottlenecks.blockedByUnknownCount, "stats.blockedByUnknownCountOne", "stats.blockedByUnknownCountOther"),
		);
	}
	if (bottlenecks.blockedByAbandonedCount > 0) {
		blockedParts.push(
			tPlural(
				bottlenecks.blockedByAbandonedCount,
				"stats.blockedByAbandonedCountOne",
				"stats.blockedByAbandonedCountOther",
			),
		);
	}

	return (
		<div className="border-b border-line-soft panel-gutter py-4">
			<div className="mb-2.5 flex items-center justify-between gap-2">
				<h2 className="section-caption">{t("stats.now")}</h2>
				<span className="font-mono text-[11px] text-ink-3">{t("stats.liveBoardQueue")}</span>
			</div>

			<div className="grid gap-2.5 sm:grid-cols-2 @3xl:grid-cols-4">
				<LiveCard
					title={t("stats.waitingOnYou")}
					count={summary.waitingOnHumanCount}
					meta={[
						tPlural(waiting.openQuestionsCount, "stats.questionCountOne", "stats.questionCountOther"),
						tPlural(waiting.proposedDecisionsCount, "stats.decisionCountOne", "stats.decisionCountOther"),
						tPlural(waiting.draftCount, "overview.draftOne", "overview.draftOther"),
					].join(" · ")}
					tone={summary.waitingOnHumanCount > 0 ? "you" : "default"}
					link={needsYouLink}
				/>
				<LiveCard
					title={t("stats.blocked")}
					count={summary.blockedCount}
					meta={blockedParts.join(" · ")}
					tone={summary.blockedCount > 0 ? "blocked" : "default"}
					onClick={onOpenBottlenecks}
				/>
				<LiveCard
					title={t("stats.executionRisk")}
					count={riskTotal}
					meta={[
						tPlural(rigor.collisionPairs.length, "stats.collisionCountOne", "stats.collisionCountOther"),
						tPlural(bottlenecks.stalledWipTasks.total, "stats.staleWipCountOne", "stats.staleWipCountOther"),
						tPlural(summary.overdueCount, "stats.overdueCountOne", "stats.overdueCountOther"),
					].join(" · ")}
					tone={riskTotal > 0 ? "blocked" : "default"}
					link={{
						to: statisticsTasksHref(activeStatuses.length > 0 ? { status: activeStatuses } : { type: "bug" }, routeScope),
					}}
				/>
				<LiveCard
					title={t("stats.readyNow")}
					count={summary.readyCount}
					meta={[
						tPlural(summary.unassignedReadyCount, "stats.unassignedCountOne", "stats.unassignedCountOther"),
						tPlural(summary.inProgressCount, "stats.inProgressCountOne", "stats.inProgressCountOther"),
					].join(" · ")}
					tone={summary.readyCount > 0 ? "accent" : "default"}
					link={{ to: statisticsTasksHref({ ready: "true" }, routeScope) }}
				/>
			</div>

			{waiting.draftCount > 0 && <CollapsibleDraftsSection snapshot={snapshot} routeScope={routeScope} />}
		</div>
	);
}

interface PulseTabViewProps {
	snapshot: StatisticsSnapshot;
	statuses: string[];
	priorities?: string[];
	dateFormat?: string;
	workspaceMode: boolean;
	scopeId?: string;
	crossFilter: StatisticsCrossFilter | null;
	onOpenBottlenecks: () => void;
}

function PulseTabView({
	snapshot,
	statuses,
	priorities,
	dateFormat,
	workspaceMode,
	scopeId,
	crossFilter,
	onOpenBottlenecks,
}: PulseTabViewProps) {
	const { t } = useI18n();
	const navigate = useNavigate();
	const { summary, trends, timings, distributions, recentActivity, recentRefs } = snapshot;
	const routeScope: StatisticsRouteScope = { workspaceMode, scopeId };

	const terminalStatuses = statuses.filter((s) => isTerminalStatus(s, statuses));
	const activeStatuses = statuses.filter((s) => !isInitialStatus(s, statuses) && !isTerminalStatus(s, statuses));

	const priorityMatrixRows = buildPriorityMatrixRows(snapshot, priorities, t, (priority) =>
		navigate(statisticsTasksHref({ priority }, routeScope)),
	);
	const unconfigured = Object.keys(snapshot.statusCounts).filter((s) => !statuses.includes(s));
	const orderedStatuses = [...statuses, ...unconfigured];
	const statusMatrixRows: StackedMatrixRow[] = orderedStatuses.map((status) => {
		const count = snapshot.statusCounts[status] ?? 0;
		const isDone = isTerminalStatus(status, statuses);
		const isTodo = isInitialStatus(status, statuses);
		const color = isDone
			? "var(--color-ink)"
			: isTodo
				? "var(--color-syntax-string)"
				: "var(--color-accent-strong)";
		return {
			key: `status:${status}`,
			label: status,
			mark: <StatusMark status={status} statuses={statuses} decorative />,
			total: count,
			onClick: () =>
				navigate(
					isDone ? statisticsTasksHref({ state: "completed" }, routeScope) : statisticsTasksHref({ status }, routeScope),
				),
			segments: [{ key: "count", label: status, value: count, color }],
		};
	});

	const stageLegend = [
		{ key: "active", label: t("stats.inProgress"), color: "var(--color-accent-strong)" },
		{ key: "ready", label: t("stats.readyNow"), color: "var(--color-syntax-string)" },
		{ key: "blocked", label: t("stats.blocked"), color: "var(--color-blocked)" },
		{ key: "done", label: t("stats.completed"), color: "var(--color-ink)" },
	];

	const weeklyCompletedValues = trends.weeklySeries.map((w) => w.completed);
	const trendPoints: TrendComboPoint[] = trends.weeklySeries.map((w) => ({
		key: w.weekStart,
		label: w.label,
		created: w.created,
		completed: w.completed,
		cumulativeOpen: w.cumulativeOpen,
	}));

	const leadTimeDisplay = formatDurationHoursOrDays(timings.leadTime.medianHours, timings.leadTime.medianDays);
	const periodLabel = trends.windowDays === null ? t("stats.windowAll") : `${trends.windowDays}d`;
	const heatmapHeading =
		trends.dailyActivity.length === 112
			? t("stats.activityRhythm")
			: `${t("stats.activityRhythm").replace(/\s*\([^)]*\)/, "")} (${trends.dailyActivity.length}d)`;

	const filteredCreatedRefs = recentRefs.created.filter((item) => matchesStatisticsCrossFilter(item, crossFilter));
	const filteredUpdatedRefs = recentRefs.updated.filter((item) => matchesStatisticsCrossFilter(item, crossFilter));
	const emptyRecentText = snapshot.scope.windowDays === null ? t("stats.noneLast7Days") : t("stats.noTasks");

	const shownTasks = [...recentActivity.created, ...recentActivity.updated];
	const idWidth = `${Math.max(4, ...shownTasks.map((task) => task.id.length))}ch`;
	const rowContext = { idWidth, statuses, priorities, dateFormat };

	const renderRecentList = (
		refs: typeof filteredCreatedRefs,
		rawTasks: Task[],
		dateMode: "created" | "lastChange",
	): ReactNode => {
		if (workspaceMode || crossFilter) {
			if (refs.length === 0) return <EmptyLine text={emptyRecentText} />;
			return (
				<RefTaskList
					items={refs}
					statuses={statuses}
					priorities={priorities}
					workspaceMode={workspaceMode}
					rightLabel={(item) =>
						dateMode === "created" ? item.createdDate.slice(0, 10) : (item.updatedDate ?? item.createdDate).slice(0, 10)
					}
				/>
			);
		}
		if (rawTasks.length === 0) return <EmptyLine text={emptyRecentText} />;
		return <TaskRows tasks={rawTasks} date={dateMode} {...rowContext} />;
	};

	return (
		<div>
			<LiveActionCards
				snapshot={snapshot}
				statuses={statuses}
				routeScope={routeScope}
				onOpenBottlenecks={onOpenBottlenecks}
			/>

			<div className="border-b border-line-soft panel-gutter py-4">
				<div className="mb-3 flex items-center justify-between gap-2">
					<h2 className="section-caption">{`Selected period (${periodLabel})`}</h2>
					<span className="font-mono text-xs text-ink-3">
						{`Trailing 8w median: ${t("stats.perWeek", { value: trends.trailingPace.medianPerWeek })}`}
					</span>
				</div>

				<div className="flex flex-wrap items-start gap-x-8 gap-y-3">
					<KpiMetric value={summary.totalTasks} label={t("stats.totalTasks")} href={statisticsTasksHref({}, routeScope)} />
					<KpiMetric
						value={`${summary.completedTasks} (${summary.completionPercentage}%)`}
						label={t("stats.completed")}
						href={statisticsTasksHref({ state: "completed" }, routeScope)}
					/>
					<KpiMetric
						value={summary.openTasks}
						label={t("stats.remaining")}
						href={statisticsTasksHref(terminalStatuses.length > 0 ? { excludeStatus: terminalStatuses } : {}, routeScope)}
					/>
					<KpiMetric
						value={summary.inProgressCount}
						label={t("stats.inProgress")}
						tone={summary.inProgressCount > 0 ? "accent" : "default"}
						href={statisticsTasksHref(activeStatuses.length > 0 ? { status: activeStatuses } : {}, routeScope)}
					/>
					<div className="flex items-center gap-2.5">
						<KpiMetric value={t("stats.perWeek", { value: trends.avgCompletedPerWeek })} label={t("stats.weeklyVelocity")} />
						<Sparkline values={weeklyCompletedValues} width={68} height={22} />
					</div>
					<KpiMetric value={leadTimeDisplay} label={t("stats.medianLeadTime")} />
				</div>

				<div className="mt-4">
					<StackedBar
						heightClass="h-2"
						showLegend
						segments={[
							{
								key: "active",
								label: t("stats.inProgress"),
								value: distributions.stages.inProgress,
								color: "var(--color-accent-strong)",
								onClick:
									activeStatuses.length > 0
										? () => navigate(statisticsTasksHref({ status: activeStatuses }, routeScope))
										: undefined,
							},
							{
								key: "ready",
								label: t("stats.readyNow"),
								value: distributions.stages.ready,
								color: "var(--color-syntax-string)",
								onClick: () => navigate(statisticsTasksHref({ ready: "true" }, routeScope)),
							},
							{
								key: "blocked",
								label: t("stats.blocked"),
								value: distributions.stages.blocked,
								color: "var(--color-blocked)",
								onClick: onOpenBottlenecks,
							},
							{
								key: "done",
								label: t("stats.completed"),
								value: distributions.stages.done,
								color: "var(--color-ink)",
								onClick: () => navigate(statisticsTasksHref({ state: "completed" }, routeScope)),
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
							{`+${trends.createdInWindow} / -${trends.completedInWindow} (${periodLabel})`}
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
					title={heatmapHeading}
					badge={<span className="font-mono text-xs text-ink-3">{`${trends.dailyActivity.length}d`}</span>}
				>
					<div className="panel-gutter">
						<ActivityHeatmap days={trends.dailyActivity} lessLabel={t("stats.less")} moreLabel={t("stats.more")} />
					</div>
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.priorityByStage")}>
					<div className="panel-gutter">
						<StackedMatrixChart rows={priorityMatrixRows} legend={stageLegend} emptyLabel={t("stats.noTasks")} />
					</div>
				</Section>

				<Section title={t("stats.statusDistribution")}>
					<div className="panel-gutter">
						<StackedMatrixChart rows={statusMatrixRows} emptyLabel={t("stats.noTasks")} />
					</div>
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.recentlyCreated")}>
					{renderRecentList(filteredCreatedRefs, recentActivity.created, "created")}
				</Section>
				<Section title={t("stats.recentlyUpdated")}>
					{renderRecentList(filteredUpdatedRefs, recentActivity.updated, "lastChange")}
				</Section>
			</div>
		</div>
	);
}

function KpiMetric({
	value,
	label,
	tone = "default",
	href,
}: {
	value: number | string;
	label: string;
	tone?: "default" | "accent" | "blocked" | "you";
	href?: string;
}) {
	const valueClass =
		tone === "blocked"
			? "text-blocked"
			: tone === "you"
				? "text-you"
				: tone === "accent"
					? "text-accent-text"
					: "text-ink";
	const content = (
		<>
			<p className={`font-mono text-lg font-semibold leading-tight ${valueClass}`}>{value}</p>
			<p className="text-[12px] text-ink-2">{label}</p>
		</>
	);
	if (href) {
		return (
			<Link to={href} className="rounded-control px-1 -mx-1 transition-colors hover:bg-hover focus-ring">
				{content}
			</Link>
		);
	}
	return <div>{content}</div>;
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
							<span className="sr-only">{`${t("common.created")} `}</span>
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
