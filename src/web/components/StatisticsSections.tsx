import { type ReactNode, useId, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
	formatDurationHoursOrDays,
	type MilestoneStatisticsRow,
	type PortfolioOwnOpenTasks,
	type ProjectArchetype,
	type StatisticsSnapshot,
	type StatisticsTaskRef,
	type UnblockerItem,
	type UnblockerState,
	type WorkspacePortfolioNode,
} from "../../core/statistics";
import {
	filterAndSortPortfolioNodes,
	type PortfolioFilterKey,
	portfolioFilters,
	portfolioOpenTaskTiles,
	type PortfolioSortKey,
} from "../../core/statistics-portfolio";
import type { Task } from "../../types";
import { formatPriorityLabel } from "../../utils/priority-config";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useI18n } from "../contexts/I18nContext";
import { taskLinkTarget } from "../lib/task-links";
import { projectPageBase, WORKSPACE_PAGE_ROUTERS, workspacePageAddress } from "../lib/workspace";
import {
	DonutChart,
	type DonutSliceItem,
	GaugeRing,
	HistogramChart,
	Sparkline,
	StackedBar,
	StackedMatrixChart,
	type StackedMatrixRow,
	TreemapChart,
	type TreemapTileItem,
} from "./charts";
import OpenQuestionsMark from "./OpenQuestionsMark";
import PriorityBars from "./PriorityBars";
import { ProjectMark } from "./ProjectMark";
import StatusMark from "./StatusMark";
import TaskLink, { isTaskOpeningClick } from "./TaskLink";

export const SECTION_PAIR = "grid @4xl:grid-cols-2 @4xl:divide-x @4xl:divide-line-soft";

export interface StatisticsRouteScope {
	workspaceMode?: boolean;
	scopeId?: string;
}

export interface StatisticsCrossFilter {
	kind: "assignee" | "label" | "milestone" | "project";
	value: string;
}

export function statisticsTasksHref(
	params: Record<string, string | readonly string[] | undefined>,
	scope?: StatisticsRouteScope,
): string {
	const base = scope?.workspaceMode ? workspacePageAddress("/tasks", scope.scopeId) : "/tasks";
	const search = new URLSearchParams();
	for (const [key, raw] of Object.entries(params)) {
		if (raw === undefined || raw === "") continue;
		if (typeof raw === "string") {
			search.set(key, raw);
		} else {
			for (const item of raw) {
				if (item) search.append(key, item);
			}
		}
	}
	const query = search.toString();
	return query ? `${base}?${query}` : base;
}

/** Where a Statistics link leads, as the props of a router `Link`. */
export interface StatisticsLinkTarget {
	to: string;
	/** The browser loads the page, because another router shows it. */
	reloadDocument?: boolean;
}

/**
 * A link to the drafts, documents or decisions of the project or workspace scope. In a workspace, Statistics is a page
 * of the Overview router, and the records router shows documents and decisions (WORKSPACE_PAGE_ROUTERS). A workspace
 * has no drafts page: its Overview lists the drafts waiting in each project.
 */
export function statisticsRecordLink(
	recordPage: "/drafts" | "/decisions" | "/documentation",
	scope?: StatisticsRouteScope,
): StatisticsLinkTarget {
	if (!scope?.workspaceMode) return { to: recordPage };
	const page = recordPage === "/drafts" ? "/" : recordPage;
	return { to: workspacePageAddress(page, scope.scopeId), reloadDocument: WORKSPACE_PAGE_ROUTERS[page] !== "overview" };
}

/** A link to the tasks of a milestone, on the page of the project that has it. */
export function statisticsMilestoneLink(
	{ id, projectId = "." }: Pick<MilestoneStatisticsRow, "id" | "projectId">,
	scope?: StatisticsRouteScope,
): StatisticsLinkTarget {
	const isInScope = !scope?.workspaceMode || projectId === (scope.scopeId ?? ".");
	if (isInScope) return { to: statisticsTasksHref({ milestone: id }, scope) };
	return { to: statisticsTasksHref({ milestone: id }, { ...scope, scopeId: projectId }), reloadDocument: true };
}

/** A link to the decisions that wait for a review: the decision list filtered by status (`DecisionLog` reads it). */
export function statisticsProposedDecisionsLink(scope?: StatisticsRouteScope): StatisticsLinkTarget {
	const decisions = statisticsRecordLink("/decisions", scope);
	return { ...decisions, to: `${decisions.to}?status=proposed` };
}

export function matchesStatisticsCrossFilter(
	ref: Pick<StatisticsTaskRef, "assignees" | "labels" | "milestone" | "projectId">,
	filter: StatisticsCrossFilter | null,
): boolean {
	if (!filter) return true;
	const target = filter.value.toLowerCase();
	switch (filter.kind) {
		case "assignee":
			return ref.assignees.some((a) => a.toLowerCase() === target);
		case "label":
			return ref.labels.some((l) => l.toLowerCase() === target);
		case "milestone":
			return (ref.milestone ?? "").toLowerCase() === target;
		case "project":
			return (ref.projectId ?? ".").toLowerCase() === target;
	}
}

function RecordCountChips({ counts, sortByCount = false }: { counts: Record<string, number>; sortByCount?: boolean }) {
	const entries = Object.entries(counts).filter(([, count]) => count > 0);
	if (entries.length === 0) return null;
	if (sortByCount) entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	return (
		<div className="mt-1.5 flex flex-wrap gap-1.5">
			{entries.map(([key, count]) => (
				<span
					key={key}
					className="rounded-chip border border-line bg-surface px-2 py-0.5 font-mono text-xs text-ink-2"
				>
					{key}: <strong className="text-ink">{count}</strong>
				</span>
			))}
		</div>
	);
}

export function Section({
	title,
	badge,
	children,
}: {
	title: string;
	badge?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="min-w-0 border-t border-line-soft pt-5 pb-4">
			<div className="flex flex-wrap items-center justify-between gap-2 panel-gutter pb-3">
				<h2 className="section-caption">{title}</h2>
				{badge}
			</div>
			{children}
		</section>
	);
}

export function EmptyLine({ text }: { text: string }) {
	return <p className="panel-gutter py-3 text-[13px] text-ink-3">{text}</p>;
}

function refToMinimalTask(ref: StatisticsTaskRef): Task {
	return {
		id: ref.id,
		title: ref.title,
		status: ref.status,
		assignee: ref.assignees,
		labels: ref.labels,
		dependencies: ref.blockingDependencies,
		createdDate: ref.createdDate,
		updatedDate: ref.updatedDate ?? undefined,
		dueDate: ref.dueDate ?? undefined,
		priority: ref.priority ?? undefined,
		type: ref.type ?? undefined,
		milestone: ref.milestone ?? undefined,
		questions: ref.needsFeedback ? [{ index: 1, body: "", createdDate: ref.createdDate, answers: [] }] : undefined,
	};
}

function ProjectChip({ id, name }: { id: string; name?: string }) {
	return (
		<span className="inline-flex shrink-0 items-center gap-1 rounded-chip bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">
			{id !== "." && <ProjectMark id={id} />}
			<span>{name ?? id}</span>
		</span>
	);
}

export function RefTaskList({
	items,
	statuses,
	priorities,
	workspaceMode,
	rightLabel,
	labelledBy,
}: {
	items: readonly StatisticsTaskRef[];
	statuses: string[];
	priorities?: string[];
	workspaceMode?: boolean;
	rightLabel?: (item: StatisticsTaskRef) => ReactNode;
	/** Id of the visible caption that names the list for screen readers. */
	labelledBy?: string;
}) {
	const navigate = useNavigate();
	const addressLocation = useAddressBarLocation();
	if (items.length === 0) return null;
	const idWidth = `${Math.max(4, ...items.map((t) => t.id.length))}ch`;

	const renderRow = (item: StatisticsTaskRef) => {
		const taskObj = refToMinimalTask(item);
		const overviewProject = workspaceMode ? (item.projectId ?? ".") : undefined;
		const showProjectChip = Boolean(workspaceMode && item.projectId && item.projectId !== ".");
		return (
			<li key={`${item.projectId ?? "."}:${item.id}`}>
				<div
					onClick={(event) => {
						if (!isTaskOpeningClick(event)) return;
						const target = taskLinkTarget(taskObj, addressLocation, overviewProject);
						navigate(target.to, { state: target.state, replace: target.replace });
					}}
					className="grid cursor-pointer grid-cols-[14px_auto_14px_minmax(0,1fr)_auto] items-center gap-x-2.5 panel-gutter py-2 transition-colors duration-150 hover:bg-hover"
				>
					<PriorityBars priority={item.priority ?? undefined} priorities={priorities} />
					<span className="font-mono text-xs font-medium text-ink-3" style={{ width: idWidth }}>
						{item.id}
					</span>
					<StatusMark status={item.status} statuses={statuses} />
					<span className="flex min-w-0 items-center gap-2">
						{showProjectChip && <ProjectChip id={item.projectId!} name={item.projectName} />}
						<TaskLink
							task={taskObj}
							overviewProject={overviewProject}
							title={item.title}
							className="min-w-0 truncate rounded-[4px] text-sm font-medium text-ink focus-ring lg:text-[0.8125rem]/5"
						>
							{item.title}
						</TaskLink>
						<OpenQuestionsMark task={taskObj} />
					</span>
					<span className="whitespace-nowrap font-mono text-xs text-ink-3">
						{rightLabel ? rightLabel(item) : `${item.ageDays}d`}
					</span>
				</div>
			</li>
		);
	};

	return (
		<ul role="list" aria-labelledby={labelledBy} className="divide-y divide-line-soft border-t border-line-soft">
			{items.map(renderRow)}
		</ul>
	);
}

function archetypeMeta(
	archetype: ProjectArchetype,
	t: ReturnType<typeof useI18n>["t"],
): { label: string; chipClass: string; tileColor: string } {
	switch (archetype) {
		case "jammed":
			return {
				label: t("stats.archetypeJammed"),
				chipClass: "bg-blocked-bg text-blocked",
				tileColor: "var(--color-blocked)",
			};
		case "starved":
			return {
				label: t("stats.archetypeStarved"),
				chipClass: "bg-you-bg text-you",
				tileColor: "var(--color-you)",
			};
		case "dormant":
			return {
				label: t("stats.archetypeDormant"),
				chipClass: "bg-surface-2 text-ink-3",
				tileColor: "var(--color-ink-3)",
			};
		case "complete":
			return {
				label: t("stats.archetypeComplete"),
				chipClass: "bg-surface-2 text-ink",
				tileColor: "var(--color-ink-2)",
			};
		case "empty":
			return {
				label: t("stats.noTasks"),
				chipClass: "bg-surface-2 text-ink-3",
				tileColor: "var(--color-ink-3)",
			};
		case "healthy":
			return {
				label: t("stats.archetypeHealthy"),
				chipClass: "bg-surface-2 text-accent-text",
				tileColor: "var(--color-accent-text)",
			};
	}
}

// main.tsx mounts a router for one project at a time. Portfolio links use native anchors to switch projects.
// The workspace root's own project (id ".") lives under /projects/@root, like every other project.
function portfolioProjectHref(id: string, page: "statistics" | "tasks") {
	return `${projectPageBase(id)}/${page}`;
}

function PortfolioRow({ node, sortKey }: { node: WorkspacePortfolioNode; sortKey: PortfolioSortKey }) {
	const { t, tPlural } = useI18n();
	const meta = archetypeMeta(node.archetype, t);
	const depth = sortKey === "tree" && node.treePath ? node.treePath.split("/").length - 1 : 0;
	const statsHref = portfolioProjectHref(node.id, "statistics");
	const tasksHref = portfolioProjectHref(node.id, "tasks");
	const openLabel = tPlural(node.openTasks, "stats.openOne", "stats.openOther");

	return (
		<li className="panel-gutter py-2.5 transition-colors hover:bg-hover">
			<div className="grid grid-cols-1 items-center gap-3 @3xl:grid-cols-[minmax(190px,1.4fr)_auto_minmax(140px,1fr)_auto_auto]">
				<div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: depth * 14 }}>
					{node.id !== "." && <ProjectMark id={node.id} />}
					<a href={statsHref} className="truncate text-[13.5px] font-semibold text-ink hover:underline focus-ring">
						{node.name}
					</a>
					{node.isSuperproject && (
						<span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-ink-2">
							{node.repoCount}
						</span>
					)}
					{!node.isSuperproject && !node.error && (
						<span
							title={node.archetypeReason}
							className={`rounded-chip px-1.5 py-0.5 text-[11px] font-medium ${meta.chipClass}`}
						>
							{meta.label}
						</span>
					)}
					{node.error && (
						<span
							title={node.error}
							className="rounded-chip bg-blocked-bg px-1.5 py-0.5 font-mono text-[10.5px] text-blocked"
						>
							Error
						</span>
					)}
				</div>

				<a
					href={tasksHref}
					className="flex items-center gap-1.5 rounded-control font-mono text-xs text-ink-2 hover:text-ink hover:underline focus-ring"
				>
					<span>{`${node.openTasks}/${node.totalTasks} ${openLabel}`}</span>
					<span className="text-ink-3">· {t("stats.percentDone", { percent: node.completionPercentage })}</span>
				</a>

				<StackedBar
					heightClass="h-2"
					segments={[
						{
							key: "active",
							label: t("stats.inProgress"),
							value: node.stages.inProgress,
							color: "var(--color-accent-strong)",
						},
						{ key: "ready", label: t("stats.readyNow"), value: node.stages.ready, color: "var(--color-syntax-string)" },
						{ key: "blocked", label: t("stats.blocked"), value: node.stages.blocked, color: "var(--color-blocked)" },
						{ key: "done", label: t("stats.completed"), value: node.stages.done, color: "var(--color-ink)" },
					]}
				/>

				<Sparkline values={node.weeklyCompletedSeries} width={72} height={20} />

				<div className="flex items-center justify-end gap-2 font-mono text-xs text-ink-3">
					{node.waitingCount > 0 && (
						<a
							href={`${tasksHref}?needsFeedback=true`}
							title={t("stats.waitingOnYou")}
							aria-label={`${t("stats.waitingOnYou")} ${node.waitingCount}`}
							className="rounded-chip bg-you-bg px-1.5 py-0.5 font-medium text-you hover:underline focus-ring"
						>
							{`? ${node.waitingCount}`}
						</a>
					)}
					<span title={t("stats.medianLeadTime")}>
						<span className="sr-only">{`${t("stats.medianLeadTime")} `}</span>
						{t("stats.daysShort", { days: node.medianLeadTimeDays })}
					</span>
				</div>
			</div>
		</li>
	);
}

function PortfolioTreemap({ tiles }: { tiles: readonly PortfolioOwnOpenTasks[] }) {
	const { t, tPlural } = useI18n();
	const label = t("stats.portfolioTreemap");
	const items: TreemapTileItem[] = tiles.map((tile) => {
		const meta = archetypeMeta(tile.archetype, t);
		const openLabel = tPlural(tile.openTasks, "stats.openOne", "stats.openOther");
		const ready = tPlural(tile.stages.ready, "stats.readyCountOne", "stats.readyCountOther");
		const completed = t("common.percentCompleted", {
			percent: tile.completionPercentage,
			done: tile.completedTasks,
			total: tile.totalTasks,
		});
		return {
			id: tile.id,
			value: tile.openTasks,
			title: tile.name,
			valueLabel: openLabel,
			subtitle: ready,
			status: meta.label,
			color: meta.tileColor,
			description: [tile.lineage, `${tile.openTasks} ${openLabel}`, ready, meta.label, completed].join(" · "),
			href: portfolioProjectHref(tile.id, "statistics"),
		};
	});

	return (
		<Section title={label}>
			<div className="panel-gutter">
				<TreemapChart items={items} label={label} emptyLabel={t("stats.noOpenTasks")} />
			</div>
		</Section>
	);
}

export function PortfolioTabView({ snapshot }: { snapshot: StatisticsSnapshot }) {
	const { t } = useI18n();
	const [archetypeFilter, setArchetypeFilter] = useState<PortfolioFilterKey>("all");
	const [sortKey, setSortKey] = useState<PortfolioSortKey>("tree");
	const visibleNodes = useMemo(
		() => filterAndSortPortfolioNodes(snapshot, archetypeFilter, sortKey),
		[snapshot, archetypeFilter, sortKey],
	);
	if (!snapshot.portfolio?.nodes.length) return <EmptyLine text={t("stats.noTasks")} />;

	const filterPills = portfolioFilters(snapshot, archetypeFilter);
	const sortOptions: Array<{ key: PortfolioSortKey; label: string }> = [
		{ key: "tree", label: "Hierarchy" },
		{ key: "open", label: "Open" },
		{ key: "blocked", label: t("stats.blocked") },
		{ key: "waiting", label: "Waiting" },
		{ key: "friction", label: "Friction" },
	];

	return (
		<div>
			<Section
				title={t("stats.portfolioMatrix")}
				badge={
					<div className="flex flex-wrap items-center gap-2">
						<div className="flex flex-wrap items-center gap-1">
							{filterPills.map((pill) => (
								<button
									key={pill.key}
									type="button"
									aria-pressed={archetypeFilter === pill.key}
									onClick={() => setArchetypeFilter(pill.key)}
									className={`cursor-pointer rounded-chip px-2 py-0.5 font-mono text-[11px] transition-colors focus-ring ${
										archetypeFilter === pill.key
											? "bg-ink text-on-ink"
											: "bg-surface-2 text-ink-2 hover:bg-hover hover:text-ink"
									}`}
								>
									{`${pill.key === "all" ? t("stats.windowAll") : archetypeMeta(pill.key, t).label} ${pill.count}`}
								</button>
							))}
						</div>
						<div className="flex flex-wrap items-center gap-1 border-l border-line-soft pl-2">
							{sortOptions.map((opt) => (
								<button
									key={opt.key}
									type="button"
									aria-pressed={sortKey === opt.key}
									onClick={() => setSortKey(opt.key)}
									className={`cursor-pointer rounded-chip px-1.5 py-0.5 font-mono text-[10.5px] transition-colors focus-ring ${
										sortKey === opt.key ? "bg-surface text-ink ring-1 ring-inset ring-line" : "text-ink-3 hover:text-ink"
									}`}
								>
									{opt.label}
								</button>
							))}
						</div>
					</div>
				}
			>
				<ul role="list" className="divide-y divide-line-soft border-t border-line-soft">
					{visibleNodes.map((node) => (
						<PortfolioRow key={node.id} node={node} sortKey={sortKey} />
					))}
				</ul>
			</Section>

			<PortfolioTreemap tiles={portfolioOpenTaskTiles(snapshot, archetypeFilter)} />
		</div>
	);
}

function UnblockerRow({
	item,
	maxImpact,
	workspaceMode,
}: {
	item: UnblockerItem;
	maxImpact: number;
	workspaceMode: boolean;
}) {
	const { t } = useI18n();
	const pct = Math.max(4, Math.round((item.transitiveDependentsCount / maxImpact) * 100));
	const taskObj = refToMinimalTask(item);
	const overviewProject = workspaceMode ? (item.projectId ?? ".") : undefined;
	const stateLabels: Record<UnblockerState, string> = {
		"waiting-on-answer": t("stats.waitingOnYou"),
		"in-progress": item.status,
		ready: t("stats.readyNow"),
		blocked: t("stats.blocked"),
	};
	const milestoneSuffix = item.gatedMilestones.length > 0 ? ` · ${item.gatedMilestones.join(", ")}` : "";

	return (
		<li className="space-y-1.5 panel-gutter py-2.5">
			<div className="flex items-center justify-between gap-2 text-[13px]">
				<span className="flex min-w-0 items-center gap-2">
					{workspaceMode && item.projectId && item.projectId !== "." && <ProjectMark id={item.projectId} />}
					<span className="font-mono text-xs text-ink-3">{item.id}</span>
					<TaskLink
						task={taskObj}
						overviewProject={overviewProject}
						className="truncate font-medium text-ink hover:underline focus-ring"
					>
						{item.title}
					</TaskLink>
				</span>
				<span className="flex shrink-0 items-center gap-1.5">
					{item.immediateReadyCount > 0 && (
						<span className="rounded-chip bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-accent-text">
							{`${item.immediateReadyCount} ready next`}
						</span>
					)}
					<span className="rounded-chip bg-blocked-bg px-1.5 py-0.5 font-mono text-[11px] font-medium text-blocked">
						{t("stats.unblocksCount", { count: item.transitiveDependentsCount })}
					</span>
				</span>
			</div>
			<div className="flex items-center gap-2">
				<div className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-surface-2">
					<div
						className="h-full rounded-[3px]"
						style={{
							width: `${pct}%`,
							backgroundColor: item.state === "blocked" ? "var(--color-blocked)" : "var(--color-accent-strong)",
						}}
					/>
				</div>
				<span className="font-mono text-[11px] text-ink-3">{`${stateLabels[item.state]}${milestoneSuffix}`}</span>
			</div>
		</li>
	);
}

export function BottlenecksTabView({
	snapshot,
	statuses,
	priorities,
	workspaceMode,
	scopeId,
	crossFilter,
}: {
	snapshot: StatisticsSnapshot;
	statuses: string[];
	priorities?: string[];
	workspaceMode: boolean;
	scopeId?: string;
	crossFilter?: StatisticsCrossFilter | null;
}) {
	const { t } = useI18n();
	const { bottlenecks, waiting, timings } = snapshot;
	const [healthSlice, setHealthSlice] = useState<"blocked" | "stalled" | "stale" | "overdue">("blocked");
	const routeScope: StatisticsRouteScope = { workspaceMode, scopeId };

	const unblockers = bottlenecks.unblockers.items
		.filter((u) => matchesStatisticsCrossFilter(u, crossFilter ?? null))
		.slice(0, 10);
	const maxImpact = Math.max(1, ...unblockers.map((u) => Math.max(u.immediateReadyCount, u.transitiveDependentsCount)));

	const healthGroups = {
		blocked: bottlenecks.blockedTasks,
		stalled: bottlenecks.stalledWipTasks,
		stale: bottlenecks.staleBacklogTasks,
		overdue: bottlenecks.overdueTasks,
	};
	const filteredHealthItems = healthGroups[healthSlice].items.filter((item) =>
		matchesStatisticsCrossFilter(item, crossFilter ?? null),
	);

	const responseStats = waiting.humanResponseTime;
	const responseDisplay =
		responseStats.answeredCount > 0
			? formatDurationHoursOrDays(responseStats.medianHours, Math.round(responseStats.medianHours / 24))
			: "n/a";

	const healthRightLabel = (item: StatisticsTaskRef) => {
		if (healthSlice === "blocked" && item.blockerSummary) return item.blockerSummary;
		if (healthSlice === "overdue" && item.dueDate) return item.dueDate;
		return `${item.daysSinceUpdate}d`;
	};

	return (
		<div>
			<div className={SECTION_PAIR}>
				<Section
					title={t("stats.topUnblockers")}
					badge={<span className="font-mono text-xs text-ink-3">{bottlenecks.unblockers.total}</span>}
				>
					{unblockers.length === 0 ? (
						<EmptyLine text={t("stats.noBlockers")} />
					) : (
						<ul role="list" className="divide-y divide-line-soft border-t border-line-soft">
							{unblockers.map((u) => (
								<UnblockerRow
									key={`${u.projectId ?? "."}:${u.id}`}
									item={u}
									maxImpact={maxImpact}
									workspaceMode={workspaceMode}
								/>
							))}
						</ul>
					)}
				</Section>

				<Section
					title={t("stats.humanBottlenecks")}
					badge={<span className="font-mono text-xs text-you">{waiting.total}</span>}
				>
					<div className="space-y-3 panel-gutter">
						<div className="grid grid-cols-3 gap-2.5">
							<Link
								to={statisticsTasksHref({ needsFeedback: "true" }, routeScope)}
								className="rounded-control border border-line bg-surface p-2.5 transition-colors hover:bg-hover focus-ring"
							>
								<p className="font-mono text-base font-semibold text-you">{waiting.openQuestionsCount}</p>
								<p className="text-xs text-ink-2">Questions</p>
								{waiting.downstreamBlockedByQuestionsCount > 0 && (
									<p className="mt-1 font-mono text-[11px] text-blocked">
										{t("stats.downstreamHeld", { count: waiting.downstreamBlockedByQuestionsCount })}
									</p>
								)}
							</Link>
							<Link
								{...statisticsProposedDecisionsLink(routeScope)}
								className="rounded-control border border-line bg-surface p-2.5 transition-colors hover:bg-hover focus-ring"
							>
								<p className="font-mono text-base font-semibold text-ink">{waiting.proposedDecisionsCount}</p>
								<p className="text-xs text-ink-2">Proposed decisions</p>
							</Link>
							<div className="rounded-control border border-line bg-surface p-2.5">
								<p className="font-mono text-base font-semibold text-ink">{responseDisplay}</p>
								<p className="text-xs text-ink-2">Median answer time</p>
							</div>
						</div>

						{waiting.questions.length > 0 && (
							<ul role="list" className="divide-y divide-line-soft border-t border-line-soft pt-1">
								{waiting.questions.slice(0, 6).map((q) => {
									const taskObj = refToMinimalTask(q.task);
									const overviewProject = workspaceMode ? (q.task.projectId ?? ".") : undefined;
									return (
										<li
											key={`${q.task.projectId ?? "."}:${q.task.id}:${q.questionIndex}`}
											className="flex items-center justify-between gap-2 py-2 text-[13px]"
										>
											<span className="flex min-w-0 items-center gap-2">
												<span className="font-mono text-xs text-you">{q.task.id}</span>
												<TaskLink
													task={taskObj}
													overviewProject={overviewProject}
													questionIndex={q.questionIndex}
													className="truncate text-ink hover:underline focus-ring"
												>
													{q.questionBody}
												</TaskLink>
											</span>
											<span className="shrink-0 font-mono text-xs text-ink-3">
												{`${q.additionalQuestions > 0 ? `+${q.additionalQuestions} · ` : ""}${q.waitingDays}d`}
											</span>
										</li>
									);
								})}
							</ul>
						)}
					</div>
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.leadTimeDistribution")}>
					<div className="panel-gutter">
						<HistogramChart
							distribution={timings.leadTime}
							medianLabel={t("stats.median")}
							p85Label="P85"
							emptyLabel={t("stats.noTasks")}
							accentColor="var(--color-accent-strong)"
						/>
					</div>
				</Section>
				<Section title={t("stats.activeWipAging")}>
					<div className="panel-gutter">
						<HistogramChart
							distribution={timings.activeWipAge}
							medianLabel={t("stats.median")}
							p85Label="P85"
							emptyLabel={t("stats.noTasks")}
							accentColor="var(--color-ink)"
							warnFromBucketIndex={3}
						/>
					</div>
				</Section>
			</div>

			<Section
				title={t("stats.projectHealth")}
				badge={
					<div className="flex flex-wrap items-center gap-1">
						{(
							[
								["blocked", t("stats.blockedTasks"), bottlenecks.blockedTasks.total],
								["stalled", t("stats.stalledWip"), bottlenecks.stalledWipTasks.total],
								["stale", t("stats.staleTasks"), bottlenecks.staleBacklogTasks.total],
								["overdue", t("stats.overdueTasks"), bottlenecks.overdueTasks.total],
							] as const
						).map(([key, label, count]) => (
							<button
								key={key}
								type="button"
								onClick={() => setHealthSlice(key)}
								className={`cursor-pointer rounded-chip px-2 py-0.5 font-mono text-[11px] transition-colors focus-ring ${
									healthSlice === key
										? "bg-ink text-on-ink"
										: "bg-surface-2 text-ink-2 hover:bg-hover hover:text-ink"
								}`}
							>
								{`${label} (${count})`}
							</button>
						))}
					</div>
				}
			>
				{healthSlice === "blocked" && bottlenecks.blockedTasks.total > 0 && (
					<div className="flex flex-wrap items-center gap-2 border-t border-line-soft panel-gutter py-2 font-mono text-xs text-ink-2">
						<span>{`${bottlenecks.blockedByWorkCount} on open work`}</span>
						{bottlenecks.blockedByUnknownCount > 0 && (
							<span className="rounded-chip bg-blocked-bg px-1.5 py-0.5 text-blocked">
								{`${bottlenecks.blockedByUnknownCount} unknown ID`}
							</span>
						)}
						{bottlenecks.blockedByAbandonedCount > 0 && (
							<span className="rounded-chip bg-you-bg px-1.5 py-0.5 text-you">
								{`${bottlenecks.blockedByAbandonedCount} archived unfinished`}
							</span>
						)}
					</div>
				)}
				{filteredHealthItems.length > 0 ? (
					<RefTaskList
						items={filteredHealthItems.slice(0, 25)}
						statuses={statuses}
						priorities={priorities}
						workspaceMode={workspaceMode}
						rightLabel={healthRightLabel}
					/>
				) : (
					<EmptyLine text={t("stats.noTasks")} />
				)}
			</Section>
		</div>
	);
}

const TYPE_PALETTE = [
	"var(--color-accent-strong)",
	"var(--color-blocked)",
	"var(--color-syntax-keyword)",
	"var(--color-you)",
	"var(--color-syntax-string)",
	"var(--color-ink-2)",
];

function MilestoneProgressItem({ row, routeScope }: { row: MilestoneStatisticsRow; routeScope: StatisticsRouteScope }) {
	const { t } = useI18n();
	const riskBadge = row.isOverdue ? (
		<span className="rounded-chip bg-blocked-bg px-1.5 py-0.5 text-blocked">OVERDUE</span>
	) : row.atRisk ? (
		<span className="rounded-chip bg-you-bg px-1.5 py-0.5 text-you">AT RISK</span>
	) : null;

	return (
		<li className="space-y-2 panel-gutter py-3">
			<div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
				<span className="flex min-w-0 items-center gap-2">
					{routeScope.workspaceMode && row.projectId && <ProjectChip id={row.projectId} name={row.projectName} />}
					<Link
						{...statisticsMilestoneLink(row, routeScope)}
						className="font-medium text-ink hover:underline focus-ring"
					>
						{row.title} <span className="font-mono text-xs text-ink-3">{`(${row.done}/${row.total})`}</span>
					</Link>
				</span>
				<span className="flex items-center gap-2 font-mono text-xs">
					{row.dueDate && <span className="text-ink-3">{row.dueDate}</span>}
					{row.projectedWeeksRemaining !== null && row.projectedWeeksRemaining > 0 && (
						<span className="text-ink-3">{`~${row.projectedWeeksRemaining}w`}</span>
					)}
					{riskBadge}
					<span className="font-semibold text-ink">{`${row.progressPercentage}%`}</span>
				</span>
			</div>
			<StackedBar
				heightClass="h-2"
				segments={[
					{ key: "done", label: t("stats.completed"), value: row.done, color: "var(--color-ink)" },
					{ key: "active", label: t("stats.inProgress"), value: row.inProgress, color: "var(--color-accent-strong)" },
					{ key: "ready", label: t("stats.readyNow"), value: row.ready, color: "var(--color-syntax-string)" },
					{ key: "blocked", label: t("stats.blocked"), value: row.blocked, color: "var(--color-blocked)" },
				]}
			/>
		</li>
	);
}

function RigorGauge({
	percent,
	color,
	label,
	detail,
}: {
	percent: number;
	color: string;
	label: string;
	detail: string;
}) {
	return (
		<div className="flex items-center gap-3">
			<GaugeRing percent={percent} size={56} color={color} />
			<div>
				<p className="text-xs font-medium text-ink">{label}</p>
				<p className="font-mono text-xs text-ink-3">{detail}</p>
			</div>
		</div>
	);
}

export function DeliveryAndRigorTabView({
	snapshot,
	statuses,
	priorities,
	workspaceMode,
	scopeId,
}: {
	snapshot: StatisticsSnapshot;
	statuses: string[];
	priorities?: string[];
	workspaceMode: boolean;
	scopeId?: string;
}) {
	const { t } = useI18n();
	const navigate = useNavigate();
	const unplannedCaptionId = useId();
	const { delivery, distributions, rigor, records, summary } = snapshot;
	const routeScope: StatisticsRouteScope = { workspaceMode, scopeId };

	const typeSlices: DonutSliceItem[] = distributions.types.map((row, idx) => ({
		key: row.type,
		label: row.type,
		value: row.total,
		color: row.type.toLowerCase() === "bug" ? "var(--color-blocked)" : TYPE_PALETTE[idx % TYPE_PALETTE.length]!,
		onClick: row.type !== "untyped" ? () => navigate(statisticsTasksHref({ type: row.type }, routeScope)) : undefined,
	}));

	const populatedMilestones = delivery.milestones.filter((m) => m.total > 0);
	const emptyMilestones = delivery.milestones.filter((m) => m.total === 0);
	const emptyMilestoneName = (m: MilestoneStatisticsRow) =>
		`${workspaceMode ? `[${m.projectName}] ` : ""}${m.title} (${m.id})`;
	const audit = rigor.finishedCoreLoopAudit;

	return (
		<div>
			<div className={SECTION_PAIR}>
				<Section title={t("stats.milestonesProgress")}>
					{delivery.milestones.length === 0 ? (
						<EmptyLine text={t("milestones.noMilestones")} />
					) : (
						<>
							<ul role="list" className="divide-y divide-line-soft border-t border-line-soft">
								{populatedMilestones.map((m) => (
									<MilestoneProgressItem key={`${m.projectId ?? "."}:${m.id}`} row={m} routeScope={routeScope} />
								))}
							</ul>
							{emptyMilestones.length > 0 && (
								<p className="border-t border-line-soft panel-gutter py-2.5 text-xs text-ink-3">
									{`No assigned tasks: ${emptyMilestones.map(emptyMilestoneName).join(", ")}`}
								</p>
							)}
						</>
					)}
				</Section>

				<Section title={t("stats.typeBreakdown")}>
					<div className="panel-gutter">
						<DonutChart
							slices={typeSlices}
							centerValue={summary.totalTasks}
							centerLabel={t("stats.totalTasks")}
							emptyLabel={t("stats.noTasks")}
						/>
					</div>
				</Section>
			</div>

			<div className={SECTION_PAIR}>
				<Section title={t("stats.coreLoopRigor")}>
					<div className="space-y-4 panel-gutter">
						<div className="flex flex-wrap items-center gap-6">
							<RigorGauge
								percent={rigor.activeWipAcceptanceCriteria.percentage}
								color="var(--color-accent-strong)"
								label={`${t("stats.acceptanceCriteria")} (WIP)`}
								detail={`${rigor.activeWipAcceptanceCriteria.checked}/${rigor.activeWipAcceptanceCriteria.total}`}
							/>
							<RigorGauge
								percent={rigor.activeWipDefinitionOfDone.percentage}
								color="var(--color-ink)"
								label={`${t("stats.definitionOfDone")} (WIP)`}
								detail={`${rigor.activeWipDefinitionOfDone.checked}/${rigor.activeWipDefinitionOfDone.total}`}
							/>
							<RigorGauge
								percent={audit.fullLoopPercentage}
								color="var(--color-syntax-string)"
								label="Finished full Core Loop"
								detail={`${audit.fullLoopCount}/${audit.totalDone} done`}
							/>
						</div>

						<div className="grid grid-cols-3 gap-2 font-mono text-xs">
							<div className="rounded-control bg-surface-2 p-2.5">
								<p className="text-sm font-semibold text-ink">{rigor.unplannedInProgressTasks.total}</p>
								<p className="font-sans text-ink-2">{t("stats.unplannedWip")}</p>
							</div>
							<div className="rounded-control bg-surface-2 p-2.5">
								<p className="text-sm font-semibold text-ink">{summary.boardDoneCount}</p>
								<p className="font-sans text-ink-2">{t("stats.onBoardCleanup", { count: summary.boardDoneCount })}</p>
							</div>
							<div className="rounded-control bg-surface-2 p-2.5">
								<p className="text-sm font-semibold text-ink">{rigor.readyToCloseParents.length}</p>
								<p className="font-sans text-ink-2">Parents ready to close</p>
							</div>
						</div>
					</div>
					{rigor.unplannedInProgressTasks.items.length > 0 && (
						<div className="mt-4">
							<p id={unplannedCaptionId} className="mb-2 panel-gutter text-xs font-medium text-ink-2">
								{t("stats.unplannedWip")}
							</p>
							<RefTaskList
								labelledBy={unplannedCaptionId}
								items={rigor.unplannedInProgressTasks.items.slice(0, 6)}
								statuses={statuses}
								priorities={priorities}
								workspaceMode={workspaceMode}
							/>
						</div>
					)}
				</Section>

				<Section title={t("stats.recordsFootprint")}>
					<div className="space-y-4 panel-gutter">
						<div>
							<div className="flex items-center justify-between text-xs">
								<Link
									{...statisticsRecordLink("/documentation", routeScope)}
									className="font-medium text-ink hover:underline focus-ring"
								>
									{t("nav.docs")}
								</Link>
								<span className="font-mono text-ink-2">
									{`${records.documents.active} active · ${records.documents.archived} archived`}
								</span>
							</div>
							<RecordCountChips counts={records.documents.byLabel} sortByCount />
						</div>

						<div>
							<div className="flex items-center justify-between text-xs">
								<Link
									{...statisticsRecordLink("/decisions", routeScope)}
									className="font-medium text-ink hover:underline focus-ring"
								>
									{t("nav.decisions")}
								</Link>
								<span className="font-mono text-ink-2">
									{`${records.decisions.active} active · ${records.decisions.archived} archived`}
								</span>
							</div>
							<RecordCountChips counts={records.decisions.byStatus} />
						</div>

						{delivery.epics.length > 0 && (
							<div className="border-t border-line-soft pt-3">
								<p className="mb-2 text-xs font-medium text-ink-2">{t("stats.epicsProgress")}</p>
								<ul role="list" className="space-y-2">
									{delivery.epics.slice(0, 5).map((epic) => (
										<li key={`${epic.projectId ?? "."}:${epic.id}`} className="text-xs">
											<div className="mb-1 flex items-center justify-between gap-2">
												<span className="truncate font-medium text-ink">{`${epic.id} ${epic.title}`}</span>
												<span className="font-mono text-ink-2">{`${epic.completedSubtasks}/${epic.totalSubtasks}`}</span>
											</div>
											<StackedBar
												heightClass="h-1.5"
												segments={[
													{
														key: "done",
														label: t("stats.completed"),
														value: epic.completedSubtasks,
														color: "var(--color-ink)",
													},
													{
														key: "active",
														label: t("stats.inProgress"),
														value: epic.inProgressSubtasks,
														color: "var(--color-accent-strong)",
													},
													{
														key: "rem",
														label: t("stats.remaining"),
														value: Math.max(0, epic.totalSubtasks - epic.completedSubtasks - epic.inProgressSubtasks),
														color: "var(--color-ink-3)",
													},
												]}
											/>
										</li>
									))}
								</ul>
							</div>
						)}
					</div>
				</Section>
			</div>
		</div>
	);
}

export function WorkloadAndHotspotsTabView({
	snapshot,
	workspaceMode,
	scopeId,
}: {
	snapshot: StatisticsSnapshot;
	workspaceMode?: boolean;
	scopeId?: string;
}) {
	const { t, tPlural } = useI18n();
	const navigate = useNavigate();
	const { distributions, rigor, summary } = snapshot;
	const routeScope: StatisticsRouteScope = { workspaceMode, scopeId };

	const assigneeRows: StackedMatrixRow[] = distributions.assignees.slice(0, 14).map((a) => ({
		key: a.assignee,
		label: a.assignee,
		total: a.total,
		onClick: () => navigate(statisticsTasksHref({ assignee: a.assignee }, routeScope)),
		segments: [
			{ key: "active", label: t("stats.inProgress"), value: a.inProgress, color: "var(--color-accent-strong)" },
			{ key: "ready", label: t("stats.readyNow"), value: a.ready, color: "var(--color-syntax-string)" },
			{ key: "blocked", label: t("stats.blocked"), value: a.blocked, color: "var(--color-blocked)" },
			{ key: "done", label: t("stats.completed"), value: a.done, color: "var(--color-ink)" },
		],
	}));

	const labelRows: StackedMatrixRow[] = distributions.labels.slice(0, 12).map((lbl) => ({
		key: lbl.label,
		label: lbl.label,
		total: lbl.total,
		onClick: () => navigate(statisticsTasksHref({ label: lbl.label }, routeScope)),
		segments: [
			{ key: "open", label: t("stats.remaining"), value: lbl.open, color: "var(--color-accent-strong)" },
			{ key: "done", label: t("stats.completed"), value: lbl.done, color: "var(--color-ink)" },
		],
	}));

	const maxHotspot = Math.max(1, ...rigor.codeHotspots.map((h) => h.taskCount));

	return (
		<div>
			<div className={SECTION_PAIR}>
				<Section
					title={t("stats.assigneeWorkload")}
					badge={
						summary.unassignedReadyCount > 0 ? (
							<Link
								to={statisticsTasksHref({ assignee: "__unassigned__", ready: "true" }, routeScope)}
								className="rounded-chip bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-ink-2 hover:text-ink hover:underline focus-ring"
							>
								{tPlural(summary.unassignedReadyCount, "stats.unassignedCountOne", "stats.unassignedCountOther")}
							</Link>
						) : undefined
					}
				>
					<div className="panel-gutter">
						<StackedMatrixChart
							rows={assigneeRows}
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

				<Section title={t("stats.topLabels")}>
					<div className="panel-gutter">
						<StackedMatrixChart
							rows={labelRows}
							legend={[
								{ key: "open", label: t("stats.remaining"), color: "var(--color-accent-strong)" },
								{ key: "done", label: t("stats.completed"), color: "var(--color-ink)" },
							]}
							emptyLabel={t("stats.noTasks")}
						/>
					</div>
				</Section>
			</div>

			{(rigor.collisionPairs.length > 0 || rigor.predictedCollisions.length > 0) && (
				<Section
					title={t("stats.fileCollisions")}
					badge={
						<span className="flex items-center gap-1.5 font-mono text-xs">
							<span
								className={`rounded-chip px-2 py-0.5 ${rigor.collisionPairs.length > 0 ? "bg-blocked-bg text-blocked" : "bg-surface-2 text-ink-2"}`}
							>
								{tPlural(
									rigor.collisionPairs.length,
									"stats.activeCollisionCountOne",
									"stats.activeCollisionCountOther",
								)}
							</span>
							<span
								className={`rounded-chip px-2 py-0.5 ${rigor.predictedCollisions.length > 0 ? "bg-you-bg text-you" : "bg-surface-2 text-ink-2"}`}
							>
								{tPlural(
									rigor.predictedCollisions.length,
									"stats.predictedOverlapCountOne",
									"stats.predictedOverlapCountOther",
								)}
							</span>
						</span>
					}
				>
					<div className="grid gap-2.5 panel-gutter @2xl:grid-cols-2">
						{rigor.collisionPairs.map((pair) => (
							<div
								key={`${pair.projectId ?? "."}:${pair.taskA}:${pair.taskB}`}
								className="rounded-control border border-blocked/40 bg-blocked-bg/40 p-3"
							>
								<p className="font-mono text-xs font-semibold text-blocked">
									{`${pair.projectId && pair.projectId !== "." ? `[${pair.projectId}] ` : ""}${pair.taskA} <-> ${pair.taskB}`}
								</p>
								<p className="mt-1 font-mono text-xs text-ink">{pair.sharedFiles.join(", ")}</p>
							</div>
						))}
						{rigor.predictedCollisions.map((pred) => (
							<div
								key={`pred:${pred.readyTask.projectId ?? "."}:${pred.readyTask.id}`}
								className="rounded-control border border-you/40 bg-you-bg/40 p-3"
							>
								<p className="font-mono text-xs font-semibold text-you">
									{`Ready ${pred.readyTask.id} overlaps active ${pred.activeTaskIds.join(", ")}`}
								</p>
								<p className="mt-1 font-mono text-xs text-ink">{pred.overlappingFiles.join(", ")}</p>
							</div>
						))}
					</div>
				</Section>
			)}

			<Section title={t("stats.codeHotspots")}>
				{rigor.codeHotspots.length === 0 ? (
					<EmptyLine text={t("stats.noTasks")} />
				) : (
					<ul role="list" className="divide-y divide-line-soft border-t border-line-soft">
						{rigor.codeHotspots.slice(0, 12).map((h) => {
							const pct = Number(((h.taskCount / maxHotspot) * 100).toFixed(2));
							return (
								<li
									key={h.path}
									className="grid grid-cols-[minmax(140px,240px)_minmax(0,1fr)_auto] items-center gap-3 panel-gutter py-2 text-xs"
								>
									<span className="truncate font-mono font-medium text-ink" title={h.path}>
										{h.path}
									</span>
									<div className="h-2 overflow-hidden rounded-[3px] bg-surface-2">
										<div
											className="h-full rounded-[3px]"
											style={{
												width: `${pct}%`,
												minWidth: h.taskCount > 0 ? 4 : 0,
												backgroundColor:
													h.activeInProgressCount >= 2 ? "var(--color-blocked)" : "var(--color-accent-strong)",
											}}
										/>
									</div>
									<span className="font-mono text-ink-2">{`${h.openTaskCount} open / ${h.taskCount}`}</span>
								</li>
							);
						})}
					</ul>
				)}
			</Section>
		</div>
	);
}

export function buildPriorityMatrixRows(
	snapshot: StatisticsSnapshot,
	priorities: string[] | undefined,
	t: ReturnType<typeof useI18n>["t"],
	onSelectPriority?: (priority: string) => void,
): StackedMatrixRow[] {
	return snapshot.distributions.statusByPriority.map((row) => {
		const isUnprioritized = row.priority === "__unprioritized__";
		return {
			key: `prio:${row.priority}`,
			label: isUnprioritized ? t("tasks.noPriority") : formatPriorityLabel(row.priority, priorities),
			mark: (
				<span aria-hidden="true" className="inline-flex">
					<PriorityBars priority={isUnprioritized ? undefined : row.priority} priorities={priorities} />
				</span>
			),
			total: row.total,
			onClick: !isUnprioritized && onSelectPriority ? () => onSelectPriority(row.priority) : undefined,
			segments: [
				{ key: "active", label: t("stats.inProgress"), value: row.inProgress, color: "var(--color-accent-strong)" },
				{ key: "ready", label: t("stats.readyNow"), value: row.ready, color: "var(--color-syntax-string)" },
				{ key: "blocked", label: t("stats.blocked"), value: row.blocked, color: "var(--color-blocked)" },
				{ key: "done", label: t("stats.completed"), value: row.done, color: "var(--color-ink)" },
			],
		};
	});
}
