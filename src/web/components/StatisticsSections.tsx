import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router-dom";
import type {
	ProjectArchetype,
	StatisticsSnapshot,
	StatisticsTaskRef,
	WorkspacePortfolioNode,
} from "../../core/statistics";
import type { Task } from "../../types";
import { formatPriorityLabel } from "../../utils/priority-config";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useI18n } from "../contexts/I18nContext";
import { taskLinkTarget } from "../lib/task-links";
import { projectPageBase } from "../lib/workspace";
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
			<div className="flex items-center justify-between gap-2 panel-gutter pb-3">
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
		questions: ref.needsFeedback ? [{ index: 1, body: "", createdDate: ref.createdDate }] : undefined,
	};
}

export function RefTaskList({
	items,
	statuses,
	priorities,
	workspaceMode,
	rightLabel,
}: {
	items: readonly StatisticsTaskRef[];
	statuses: string[];
	priorities?: string[];
	workspaceMode?: boolean;
	rightLabel?: (item: StatisticsTaskRef) => ReactNode;
}) {
	const navigate = useNavigate();
	const addressLocation = useAddressBarLocation();
	if (items.length === 0) return null;
	const idWidth = `${Math.max(4, ...items.map((t) => t.id.length))}ch`;

	return (
		<ul role="list" className="divide-y divide-line-soft border-t border-line-soft">
			{items.map((item) => {
				const taskObj = refToMinimalTask(item);
				const overviewProject = workspaceMode ? (item.projectId ?? ".") : undefined;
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
								{workspaceMode && item.projectId && item.projectId !== "." && (
									<span className="inline-flex shrink-0 items-center gap-1 rounded-chip bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">
										<ProjectMark id={item.projectId} />
										<span>{item.projectName ?? item.projectId}</span>
									</span>
								)}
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
			})}
		</ul>
	);
}

function archetypeMeta(
	archetype: ProjectArchetype,
	t: ReturnType<typeof useI18n>["t"],
): { label: string; chipClass: string; tileFill: string; borderColor: string } {
	switch (archetype) {
		case "jammed":
			return {
				label: t("stats.archetypeJammed"),
				chipClass: "bg-blocked-bg text-blocked",
				tileFill: "var(--color-blocked-bg)",
				borderColor: "var(--color-blocked)",
			};
		case "starved":
			return {
				label: t("stats.archetypeStarved"),
				chipClass: "bg-you-bg text-you",
				tileFill: "var(--color-you-bg)",
				borderColor: "var(--color-you)",
			};
		case "dormant":
			return {
				label: t("stats.archetypeDormant"),
				chipClass: "bg-surface-2 text-ink-3",
				tileFill: "var(--color-surface-2)",
				borderColor: "var(--color-line)",
			};
		case "complete":
			return {
				label: t("stats.archetypeComplete"),
				chipClass: "bg-surface-2 text-ink",
				tileFill: "var(--color-surface)",
				borderColor: "var(--color-ink-3)",
			};
		default:
			return {
				label: t("stats.archetypeHealthy"),
				chipClass: "bg-surface-2 text-accent-text",
				tileFill: "var(--color-surface)",
				borderColor: "var(--color-accent-strong)",
			};
	}
}

export function PortfolioTabView({ snapshot }: { snapshot: StatisticsSnapshot }) {
	const { t } = useI18n();
	const [archetypeFilter, setArchetypeFilter] = useState<ProjectArchetype | "all">("all");
	const portfolio = snapshot.portfolio;
	if (!portfolio || portfolio.nodes.length === 0) {
		return <EmptyLine text={t("stats.noTasks")} />;
	}

	const leafNodes = portfolio.nodes.filter((n) => !n.isSuperproject && !n.error);
	const treemapItems: TreemapTileItem[] = (leafNodes.length > 0 ? leafNodes : portfolio.nodes)
		.filter((n) => !n.error)
		.map((node) => {
			const meta = archetypeMeta(node.archetype, t);
			return {
				id: node.id,
				value: Math.max(1, node.openTasks || node.totalTasks),
				title: node.lineage,
				subtitle: `${node.openTasks} open / ${node.totalTasks} (${node.completionPercentage}%)`,
				badge: `${meta.label} · ${node.stages.ready} ready`,
				fill: meta.tileFill,
				borderColor: meta.borderColor,
				href: node.id === "." ? "/statistics" : `${projectPageBase(node.id)}/statistics`,
			};
		});

	const allFilterPills: Array<{ key: ProjectArchetype | "all"; label: string; count: number }> = [
		{ key: "all", label: t("stats.windowAll"), count: portfolio.nodes.length },
		{ key: "healthy", label: t("stats.archetypeHealthy"), count: portfolio.archetypeCounts.healthy },
		{ key: "jammed", label: t("stats.archetypeJammed"), count: portfolio.archetypeCounts.jammed },
		{ key: "starved", label: t("stats.archetypeStarved"), count: portfolio.archetypeCounts.starved },
		{ key: "dormant", label: t("stats.archetypeDormant"), count: portfolio.archetypeCounts.dormant },
		{ key: "complete", label: t("stats.archetypeComplete"), count: portfolio.archetypeCounts.complete },
	];
	const filterPills = allFilterPills.filter((item) => item.key === "all" || item.count > 0);

	const visibleNodes = portfolio.nodes.filter(
		(node) => archetypeFilter === "all" || node.archetype === archetypeFilter,
	);

	return (
		<div>
			<Section title={t("stats.portfolioTreemap")}>
				<div className="panel-gutter">
					<TreemapChart items={treemapItems} emptyLabel={t("stats.noTasks")} />
				</div>
			</Section>

			<Section
				title={t("stats.portfolioMatrix")}
				badge={
					<div className="flex flex-wrap items-center gap-1">
						{filterPills.map((pill) => (
							<button
								key={pill.key}
								type="button"
								onClick={() => setArchetypeFilter(pill.key)}
								className={`cursor-pointer rounded-chip px-2 py-0.5 font-mono text-[11px] transition-colors focus-ring ${
									archetypeFilter === pill.key
										? "bg-ink text-on-ink"
										: "bg-surface-2 text-ink-2 hover:bg-hover hover:text-ink"
								}`}
							>
								{pill.label} {pill.count}
							</button>
						))}
					</div>
				}
			>
				<ul role="list" className="divide-y divide-line-soft border-t border-line-soft">
					{visibleNodes.map((node: WorkspacePortfolioNode) => {
						const meta = archetypeMeta(node.archetype, t);
						const depth = node.treePath ? node.treePath.split("/").length - 1 : 0;
						const href = node.id === "." ? "/statistics" : `${projectPageBase(node.id)}/statistics`;
						return (
							<li key={node.id} className="panel-gutter py-2.5 transition-colors hover:bg-hover">
								<div className="grid grid-cols-1 items-center gap-3 @3xl:grid-cols-[minmax(180px,1.3fr)_auto_minmax(140px,1fr)_auto_auto]">
									<div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: depth * 14 }}>
										{node.id !== "." && <ProjectMark id={node.id} />}
										<a
											href={href}
											className="truncate text-[13.5px] font-semibold text-ink hover:underline focus-ring"
										>
											{node.name}
										</a>
										{node.isSuperproject && (
											<span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-ink-2">
												{node.repoCount}
											</span>
										)}
										{!node.isSuperproject && !node.error && (
											<span className={`rounded-chip px-1.5 py-0.5 text-[11px] font-medium ${meta.chipClass}`}>
												{meta.label}
											</span>
										)}
									</div>

									<div className="flex items-center gap-2 font-mono text-xs text-ink-2">
										<span>
											{node.openTasks} open / {node.totalTasks}
										</span>
										<span className="text-ink-3">({node.completionPercentage}%)</span>
									</div>

									<StackedBar
										heightClass="h-2"
										segments={[
											{ key: "done", label: t("stats.completed"), value: node.stages.done, color: "var(--color-ink)" },
											{
												key: "active",
												label: t("stats.inProgress"),
												value: node.stages.inProgress,
												color: "var(--color-accent-strong)",
											},
											{
												key: "ready",
												label: t("stats.readyNow"),
												value: node.stages.ready,
												color: "var(--color-syntax-string)",
											},
											{
												key: "blocked",
												label: t("stats.blocked"),
												value: node.stages.blocked,
												color: "var(--color-blocked)",
											},
										]}
									/>

									<Sparkline values={node.weeklyCompletedSeries} width={72} height={20} />

									<div className="flex items-center justify-end gap-2 font-mono text-xs text-ink-3">
										{node.waitingCount > 0 && (
											<span className="rounded-chip bg-you-bg px-1.5 py-0.5 font-medium text-you">
												? {node.waitingCount}
											</span>
										)}
										<span>{t("stats.daysShort", { days: node.medianLeadTimeDays })}</span>
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			</Section>
		</div>
	);
}

export function BottlenecksTabView({
	snapshot,
	statuses,
	priorities,
	workspaceMode,
}: {
	snapshot: StatisticsSnapshot;
	statuses: string[];
	priorities?: string[];
	workspaceMode: boolean;
}) {
	const { t } = useI18n();
	const { bottlenecks, waiting, timings } = snapshot;
	const [healthSlice, setHealthSlice] = useState<"blocked" | "stalled" | "stale" | "overdue">("blocked");

	const unblockers = bottlenecks.unblockers.items.slice(0, 10);
	const maxImpact = Math.max(1, ...unblockers.map((u) => u.transitiveDependentsCount));

	const healthGroups = {
		blocked: bottlenecks.blockedTasks,
		stalled: bottlenecks.stalledWipTasks,
		stale: bottlenecks.staleBacklogTasks,
		overdue: bottlenecks.overdueTasks,
	};
	const activeGroup = healthGroups[healthSlice];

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
							{unblockers.map((u) => {
								const pct = Math.max(12, Math.round((u.transitiveDependentsCount / maxImpact) * 100));
								const taskObj = refToMinimalTask(u);
								const overviewProject = workspaceMode ? (u.projectId ?? ".") : undefined;
								return (
									<li key={`${u.projectId ?? "."}:${u.id}`} className="space-y-1.5 panel-gutter py-2.5">
										<div className="flex items-center justify-between gap-2 text-[13px]">
											<span className="flex min-w-0 items-center gap-2">
												{workspaceMode && u.projectId && u.projectId !== "." && <ProjectMark id={u.projectId} />}
												<span className="font-mono text-xs text-ink-3">{u.id}</span>
												<TaskLink
													task={taskObj}
													overviewProject={overviewProject}
													className="truncate font-medium text-ink hover:underline focus-ring"
												>
													{u.title}
												</TaskLink>
											</span>
											<span className="shrink-0 rounded-chip bg-blocked-bg px-1.5 py-0.5 font-mono text-[11px] font-medium text-blocked">
												{t("stats.unblocksCount", { count: u.transitiveDependentsCount })}
											</span>
										</div>
										<div className="flex items-center gap-2">
											<div className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-surface-2">
												<div
													className="h-full rounded-[3px]"
													style={{
														width: `${pct}%`,
														backgroundColor: u.isReady ? "var(--color-accent-strong)" : "var(--color-blocked)",
													}}
												/>
											</div>
											<span className="font-mono text-[11px] text-ink-3">
												{u.needsFeedback ? t("stats.waitingOnYou") : u.isReady ? t("stats.readyNow") : u.status}
											</span>
										</div>
									</li>
								);
							})}
						</ul>
					)}
				</Section>

				<Section
					title={t("stats.humanBottlenecks")}
					badge={<span className="font-mono text-xs text-you">{waiting.total}</span>}
				>
					<div className="space-y-3 panel-gutter">
						<div className="grid grid-cols-3 gap-2.5">
							<div className="rounded-control border border-line bg-surface p-2.5">
								<p className="font-mono text-base font-semibold text-you">{waiting.openQuestionsCount}</p>
								<p className="text-xs text-ink-2">Questions</p>
								{waiting.downstreamBlockedByQuestionsCount > 0 && (
									<p className="mt-1 font-mono text-[11px] text-blocked">
										{t("stats.downstreamHeld", { count: waiting.downstreamBlockedByQuestionsCount })}
									</p>
								)}
							</div>
							<div className="rounded-control border border-line bg-surface p-2.5">
								<p className="font-mono text-base font-semibold text-ink">{waiting.proposedDecisionsCount}</p>
								<p className="text-xs text-ink-2">Decisions</p>
							</div>
							<div className="rounded-control border border-line bg-surface p-2.5">
								<p className="font-mono text-base font-semibold text-ink">{waiting.draftCount}</p>
								<p className="text-xs text-ink-2">{t("stats.drafts")}</p>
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
											<span className="shrink-0 font-mono text-xs text-ink-3">{q.waitingDays}d</span>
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
								{label} ({count})
							</button>
						))}
					</div>
				}
			>
				{activeGroup.items.length > 0 ? (
					<RefTaskList
						items={activeGroup.items.slice(0, 25)}
						statuses={statuses}
						priorities={priorities}
						workspaceMode={workspaceMode}
						rightLabel={(item) =>
							healthSlice === "overdue" && item.dueDate ? item.dueDate : `${item.daysSinceUpdate}d`
						}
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

export function DeliveryAndRigorTabView({
	snapshot,
	statuses,
	priorities,
	workspaceMode,
}: {
	snapshot: StatisticsSnapshot;
	statuses: string[];
	priorities?: string[];
	workspaceMode: boolean;
}) {
	const { t } = useI18n();
	const { delivery, distributions, rigor, records, summary } = snapshot;

	const typeSlices: DonutSliceItem[] = distributions.types.map((row, idx) => ({
		key: row.type,
		label: row.type,
		value: row.total,
		color: row.type.toLowerCase() === "bug" ? "var(--color-blocked)" : TYPE_PALETTE[idx % TYPE_PALETTE.length]!,
	}));

	return (
		<div>
			<div className={SECTION_PAIR}>
				<Section title={t("stats.milestonesProgress")}>
					{delivery.milestones.length === 0 ? (
						<EmptyLine text={t("milestones.noMilestones")} />
					) : (
						<ul role="list" className="divide-y divide-line-soft border-t border-line-soft">
							{delivery.milestones.map((m) => (
								<li key={`${m.projectId ?? "."}:${m.id}`} className="space-y-2 panel-gutter py-3">
									<div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
										<span className="font-medium text-ink">
											{m.title}{" "}
											<span className="font-mono text-xs text-ink-3">
												({m.done}/{m.total})
											</span>
										</span>
										<span className="flex items-center gap-2 font-mono text-xs">
											{m.dueDate && <span className="text-ink-3">{m.dueDate}</span>}
											{m.isOverdue ? (
												<span className="rounded-chip bg-blocked-bg px-1.5 py-0.5 text-blocked">OVERDUE</span>
											) : m.atRisk ? (
												<span className="rounded-chip bg-you-bg px-1.5 py-0.5 text-you">AT RISK</span>
											) : null}
											<span className="font-semibold text-ink">{m.progressPercentage}%</span>
										</span>
									</div>
									<StackedBar
										heightClass="h-2"
										segments={[
											{ key: "done", label: t("stats.completed"), value: m.done, color: "var(--color-ink)" },
											{
												key: "active",
												label: t("stats.inProgress"),
												value: m.inProgress,
												color: "var(--color-accent-strong)",
											},
											{
												key: "ready",
												label: t("stats.readyNow"),
												value: m.ready,
												color: "var(--color-syntax-string)",
											},
											{
												key: "blocked",
												label: t("stats.blocked"),
												value: m.blocked,
												color: "var(--color-blocked)",
											},
										]}
									/>
								</li>
							))}
						</ul>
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
							<div className="flex items-center gap-3">
								<GaugeRing
									percent={rigor.acceptanceCriteria.percentage}
									size={56}
									color="var(--color-accent-strong)"
								/>
								<div>
									<p className="text-xs font-medium text-ink">{t("stats.acceptanceCriteria")}</p>
									<p className="font-mono text-xs text-ink-3">
										{rigor.acceptanceCriteria.checked}/{rigor.acceptanceCriteria.total}
									</p>
								</div>
							</div>
							<div className="flex items-center gap-3">
								<GaugeRing percent={rigor.definitionOfDone.percentage} size={56} color="var(--color-ink)" />
								<div>
									<p className="text-xs font-medium text-ink">{t("stats.definitionOfDone")}</p>
									<p className="font-mono text-xs text-ink-3">
										{rigor.definitionOfDone.checked}/{rigor.definitionOfDone.total}
									</p>
								</div>
							</div>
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
								<p className="text-sm font-semibold text-ink">{rigor.promotedDecisionsCount}</p>
								<p className="font-sans text-ink-2">Promoted answers</p>
							</div>
						</div>
					</div>
					{rigor.unplannedInProgressTasks.items.length > 0 && (
						<div className="mt-4">
							<RefTaskList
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
							<div className="mb-1.5 flex items-center justify-between text-xs">
								<span className="font-medium text-ink">{t("nav.docs")}</span>
								<span className="font-mono text-ink-2">
									{records.documents.active} active · {records.documents.archived} archived
								</span>
							</div>
							<div className="flex flex-wrap gap-1.5">
								{Object.entries(records.documents.byType)
									.filter(([, count]) => count > 0)
									.map(([type, count]) => (
										<span
											key={type}
											className="rounded-chip border border-line bg-surface px-2 py-0.5 font-mono text-xs text-ink-2"
										>
											{type}: <strong className="text-ink">{count}</strong>
										</span>
									))}
							</div>
						</div>

						<div>
							<div className="mb-1.5 flex items-center justify-between text-xs">
								<span className="font-medium text-ink">{t("nav.decisions")}</span>
								<span className="font-mono text-ink-2">
									{records.decisions.active} active · {records.decisions.archived} archived
								</span>
							</div>
							<div className="flex flex-wrap gap-1.5">
								{Object.entries(records.decisions.byStatus)
									.filter(([, count]) => count > 0)
									.map(([st, count]) => (
										<span
											key={st}
											className="rounded-chip border border-line bg-surface px-2 py-0.5 font-mono text-xs text-ink-2"
										>
											{st}: <strong className="text-ink">{count}</strong>
										</span>
									))}
							</div>
						</div>

						{delivery.epics.length > 0 && (
							<div className="border-t border-line-soft pt-3">
								<p className="mb-2 text-xs font-medium text-ink-2">{t("stats.epicsProgress")}</p>
								<ul role="list" className="space-y-2">
									{delivery.epics.slice(0, 5).map((epic) => (
										<li key={`${epic.projectId ?? "."}:${epic.id}`} className="text-xs">
											<div className="mb-1 flex items-center justify-between gap-2">
												<span className="truncate font-medium text-ink">
													<span className="font-mono text-ink-3">{epic.id}</span> {epic.title}
												</span>
												<span className="font-mono text-ink-2">
													{epic.completedSubtasks}/{epic.totalSubtasks}
												</span>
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
														value: Math.max(
															0,
															epic.totalSubtasks - epic.completedSubtasks - epic.inProgressSubtasks,
														),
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

export function WorkloadAndHotspotsTabView({ snapshot }: { snapshot: StatisticsSnapshot }) {
	const { t } = useI18n();
	const { distributions, rigor, summary } = snapshot;

	const assigneeRows: StackedMatrixRow[] = distributions.assignees.slice(0, 14).map((a) => ({
		key: a.assignee,
		label: a.assignee,
		total: a.total,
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
							<span className="rounded-chip bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-ink-2">
								{t("stats.unassignedCount", { count: summary.unassignedReadyCount })}
							</span>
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

			{rigor.activeCollisions.length > 0 && (
				<Section
					title={t("stats.activeCollisions")}
					badge={
						<span className="rounded-chip bg-blocked-bg px-2 py-0.5 font-mono text-xs text-blocked">
							{rigor.activeCollisions.length}
						</span>
					}
				>
					<div className="grid gap-2.5 panel-gutter @2xl:grid-cols-2">
						{rigor.activeCollisions.map((col) => (
							<div key={col.path} className="rounded-control border border-blocked/40 bg-blocked-bg/40 p-3">
								<p className="font-mono text-xs font-semibold text-ink">{col.path}</p>
								<p className="mt-1 font-mono text-xs text-blocked">{col.activeTaskIds.join(", ")}</p>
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
							const pct = Math.max(8, Math.round((h.taskCount / maxHotspot) * 100));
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
												backgroundColor:
													h.activeInProgressCount >= 2 ? "var(--color-blocked)" : "var(--color-accent-strong)",
											}}
										/>
									</div>
									<span className="font-mono text-ink-2">
										{h.openTaskCount} open / {h.taskCount}
									</span>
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
): StackedMatrixRow[] {
	return snapshot.distributions.statusByPriority.map((row) => ({
		key: `prio:${row.priority}`,
		label: row.priority === "none" ? t("tasks.noPriority") : formatPriorityLabel(row.priority, priorities),
		mark: (
			<span aria-hidden="true" className="inline-flex">
				<PriorityBars priority={row.priority === "none" ? undefined : row.priority} priorities={priorities} />
			</span>
		),
		total: row.total,
		segments: [
			{ key: "active", label: t("stats.inProgress"), value: row.inProgress, color: "var(--color-accent-strong)" },
			{ key: "ready", label: t("stats.readyNow"), value: row.ready, color: "var(--color-syntax-string)" },
			{ key: "blocked", label: t("stats.blocked"), value: row.blocked, color: "var(--color-blocked)" },
			{ key: "done", label: t("stats.completed"), value: row.done, color: "var(--color-ink)" },
		],
	}));
}
