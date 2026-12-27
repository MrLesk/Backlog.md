import { truncateTaggedText, visibleWidth } from "neo-neo-bblessed";
import { Core } from "../core/backlog.ts";
import {
	type AgeDistribution,
	formatDurationHoursOrDays,
	type StatisticsSnapshot,
	type UnblockerItem,
	type WorkspacePortfolioNode,
} from "../core/statistics.ts";
import {
	createCachedStatisticsWindowLoader,
	type LoadedStatisticsInput,
	readProjectStatisticsInput,
	readWorkspaceStatisticsInput,
} from "../core/statistics-loader.ts";
import type { PortfolioSortKey } from "../core/statistics-portfolio.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { formatUnblockerState } from "../formatters/statistics-plain-text.ts";
import { UnreadableTaskFileError } from "../utils/task-path.ts";

export type StatisticsSubTabId = "portfolio" | "pulse" | "bottlenecks" | "delivery" | "workload";
export type BottleneckSliceKey = "all" | "questions" | "decisions" | "blocked" | "stale" | "overdue";
export type AgingChartMode = "lead" | "wip";

export const STATISTICS_WINDOWS: ReadonlyArray<number | null> = [14, 30, 90, null];
export const PORTFOLIO_SORT_CYCLE: readonly PortfolioSortKey[] = ["tree", "open", "blocked", "waiting", "friction"];
export const BOTTLENECK_SLICE_CYCLE: readonly BottleneckSliceKey[] = [
	"all",
	"questions",
	"decisions",
	"blocked",
	"stale",
	"overdue",
];

export const THROUGHPUT_PANEL_TITLE = " Throughput (Created vs Completed) ";
export const OPEN_SCOPE_PANEL_TITLE = " Open Scope Inventory ";

export interface StatisticsTuiLayout {
	compact: boolean;
	shortTabs: boolean;
	cols: number;
	rows: number;
}

export interface CoreLoopBarItem {
	label: string;
	value: number;
	suffix: string;
	color: string;
}

export interface LiveTuiActionCard {
	id: "waiting" | "blocked" | "risk" | "ready" | "drafts";
	title: string;
	count: number;
	detail: string;
	tone: "waiting" | "danger" | "accent" | "success" | "muted";
}

export interface AttentionTuiRow {
	targetKind: "task" | "decision";
	targetId: string;
	projectId: string;
	kindTag: string;
	project: string;
	status: string;
	title: string;
	signal: string;
	age: string;
}

export interface DeliveryTuiRow {
	targetKind: "task" | "milestone";
	targetId: string;
	projectId: string;
	kind: string;
	title: string;
	progress: string;
	forecast: string;
	signal: string;
}

export interface HotspotTuiRow {
	targetTaskId: string;
	projectId: string;
	path: string;
	state: string;
	open: number | string;
	total: number | string;
	bugs: string;
	tasks: string;
}

export interface AssigneeTuiRow {
	assignee: string;
	readyOnly?: boolean;
	active: number;
	ready: number;
	blocked: number;
	done: number;
	open: number;
	coreLoopPct: string;
}

export function resolveStatisticsTuiLayout(width: unknown, height: unknown): StatisticsTuiLayout {
	const cols = typeof width === "number" && width > 0 ? width : 120;
	const rows = typeof height === "number" && height > 0 ? height : 38;
	return {
		compact: cols < 96 || rows < 28,
		shortTabs: cols < 108,
		cols,
		rows,
	};
}

export function formatWindowPillLabel(days: number | null): string {
	return days === null || days >= 365 ? "All" : `${days}d`;
}

export function getStatisticsSubTabs(
	snapshot: StatisticsSnapshot,
	shortTabs = false,
): Array<{ id: StatisticsSubTabId; label: string }> {
	const hasPortfolio = Boolean(snapshot.portfolio && snapshot.portfolio.nodes.length > 0);
	if (shortTabs) {
		return [
			...(hasPortfolio ? [{ id: "portfolio" as const, label: "Portfolio" }] : []),
			{ id: "pulse", label: "Pulse" },
			{ id: "bottlenecks", label: "Blockers" },
			{ id: "delivery", label: "Delivery" },
			{ id: "workload", label: "Workload" },
		];
	}
	return [
		...(hasPortfolio ? [{ id: "portfolio" as const, label: "Portfolio" }] : []),
		{ id: "pulse", label: "Pulse & Flow" },
		{ id: "bottlenecks", label: "Bottlenecks" },
		{ id: "delivery", label: "Delivery & Rigor" },
		{ id: "workload", label: "Workload & Hotspots" },
	];
}

export function formatActivityCadenceTitle(windowDays: number | null): string {
	return windowDays === null || windowDays >= 365 ? " 16-Week Activity Cadence " : ` ${windowDays}d Activity Cadence `;
}

export function formatLeadTimeSummaryTitle(leadTime: AgeDistribution): string {
	const med = formatDurationHoursOrDays(leadTime.medianHours, leadTime.medianDays);
	const p85 = formatDurationHoursOrDays(leadTime.p85Hours, leadTime.p85Days);
	return ` Completed Lead Time (Med ${med} · P85 ${p85}) `;
}

export function formatAgingHistogramTitle(mode: AgingChartMode, snapshot: StatisticsSnapshot): string {
	if (mode === "lead") {
		return formatLeadTimeSummaryTitle(snapshot.timings.leadTime);
	}
	const wip = snapshot.timings.activeWipAge;
	const med = formatDurationHoursOrDays(wip.medianHours, wip.medianDays);
	const max = formatDurationHoursOrDays(wip.maxHours, wip.maxDays);
	return ` Active In-Progress Age (Med ${med} · Max ${max}) `;
}

export function buildLiveNowActionCards(snapshot: StatisticsSnapshot): LiveTuiActionCard[] {
	const { summary, waiting, bottlenecks, rigor } = snapshot;
	const questions = waiting.openQuestionsCount;
	const decisions = waiting.proposedDecisionsCount;
	const collisions = rigor.collisionPairs.length;
	const riskCount = collisions + bottlenecks.stalledWipTasks.total + summary.overdueCount;
	const blockedParts = [`${bottlenecks.blockedByWorkCount} open work`];
	if (bottlenecks.blockedByUnknownCount > 0) blockedParts.push(`${bottlenecks.blockedByUnknownCount} unknown`);
	if (bottlenecks.blockedByAbandonedCount > 0) blockedParts.push(`${bottlenecks.blockedByAbandonedCount} archived`);

	const cards: LiveTuiActionCard[] = [
		{
			id: "waiting",
			title: "Waiting on You",
			count: summary.waitingOnHumanCount,
			detail: `${questions} ${questions === 1 ? "question" : "questions"} · ${decisions} ${decisions === 1 ? "decision" : "decisions"} · ${waiting.draftCount} ${waiting.draftCount === 1 ? "draft" : "drafts"}`,
			tone: summary.waitingOnHumanCount > 0 ? "waiting" : "muted",
		},
		{
			id: "blocked",
			title: "Blocked",
			count: summary.blockedCount,
			detail: blockedParts.join(" · "),
			tone: summary.blockedCount > 0 ? "danger" : "muted",
		},
		{
			id: "risk",
			title: "Execution Risk",
			count: riskCount,
			detail: `${collisions} ${collisions === 1 ? "collision" : "collisions"} · ${bottlenecks.stalledWipTasks.total} stale · ${summary.overdueCount} overdue`,
			tone: riskCount > 0 ? "danger" : "muted",
		},
		{
			id: "ready",
			title: "Ready Now",
			count: summary.readyCount,
			detail: `${summary.unassignedReadyCount} unassigned · ${summary.inProgressCount} active`,
			tone: summary.readyCount > 0 ? "success" : "muted",
		},
	];

	if (waiting.draftCount > 0) {
		cards.push({
			id: "drafts",
			title: "Drafts to Triage",
			count: waiting.draftCount,
			detail: `oldest ${waiting.oldestDraftDays}d`,
			tone: "accent",
		});
	}

	return cards;
}

const COMPACT_NOW_TITLES: Record<LiveTuiActionCard["id"], string> = {
	waiting: "Waiting",
	blocked: "Blocked",
	risk: "Risk",
	ready: "Ready",
	drafts: "Drafts",
};

export function formatLiveNowPillLabels(cards: readonly LiveTuiActionCard[], cols: number): string[] {
	const available = Math.max(40, cols - 2);
	const measureRow = (labels: readonly string[]) =>
		5 + labels.reduce((sum, lbl, idx) => sum + lbl.length + 2 + (idx > 0 ? 1 : 0), 0);

	const fullLabels = cards.map((card) => `${card.title}: ${card.count} (${card.detail})`);
	if (measureRow(fullLabels) <= available) return fullLabels;

	const standardLabels = cards.map((card) => `${card.title}: ${card.count}`);
	if (measureRow(standardLabels) <= available) return standardLabels;

	return cards.map((card) => `${COMPACT_NOW_TITLES[card.id]}: ${card.count}`);
}

export function formatPortfolioNodeReason(node: WorkspacePortfolioNode | undefined): string {
	if (!node) return "Select a project and press Enter to open it.";
	if (node.error) return `${node.name}: Error - ${node.error}`;
	if (node.isSuperproject) {
		return `${node.name}: Domain grouping ${node.repoCount} repositories (${node.openTasks} open / ${node.totalTasks} total). Press Enter to drill into domain.`;
	}
	const reason = node.archetypeReason ? ` (${node.archetypeReason})` : "";
	return `${node.name}: ${node.archetype.toUpperCase()}${reason}. Press Enter to open project tasks.`;
}

export function formatBlockerAndResponseSummary(snapshot: StatisticsSnapshot): string {
	const { bottlenecks, waiting } = snapshot;
	const blockerPart = `Blockers: ${bottlenecks.blockedByWorkCount} open work · ${bottlenecks.blockedByUnknownCount} unknown ID · ${bottlenecks.blockedByAbandonedCount} archived unfinished`;
	const resp = waiting.humanResponseTime;
	if (resp.answeredCount === 0) {
		return `${blockerPart}   |   Question Answer Time: no answered questions yet`;
	}
	const med = formatDurationHoursOrDays(resp.medianHours, Math.round(resp.medianHours / 24));
	const p85 = formatDurationHoursOrDays(resp.p85Hours, Math.round(resp.p85Hours / 24));
	return `${blockerPart}   |   Question Answer Time: med ${med} · P85 ${p85} (${resp.answeredCount} answered)`;
}

export function getBottleneckSliceChoices(
	snapshot: StatisticsSnapshot,
): Array<{ key: BottleneckSliceKey; label: string; count: number }> {
	const { waiting, bottlenecks } = snapshot;
	const total =
		waiting.questions.length +
		waiting.decisions.length +
		bottlenecks.blockedTasks.total +
		bottlenecks.stalledWipTasks.total +
		bottlenecks.overdueTasks.total;
	return [
		{ key: "all", label: "All", count: total },
		{ key: "questions", label: "Questions", count: waiting.questions.length },
		{ key: "decisions", label: "Decisions", count: waiting.decisions.length },
		{ key: "blocked", label: "Blocked", count: bottlenecks.blockedTasks.total },
		{ key: "stale", label: "Stale WIP", count: bottlenecks.stalledWipTasks.total },
		{ key: "overdue", label: "Overdue", count: bottlenecks.overdueTasks.total },
	];
}

/**
 * A bar-chart row is the label, a space, the bar, a space and the suffix. The chart never draws a bar or a label
 * narrower than 4 columns, and gives labels at most 38% of the plot (at least 6 columns).
 */
const BAR_CHART_MIN_BAR_WIDTH = 4;
const BAR_CHART_MIN_LABEL_WIDTH = 4;
const BAR_CHART_SPACES = 2;
const SUFFIX_SEPARATOR = " · ";

function barChartLabelCap(plotWidth: number): number {
	return Math.max(6, Math.floor(plotWidth * 0.38));
}

export interface UnblockerChartRow {
	unblocker: UnblockerItem;
	label: string;
	suffix: string;
}

function widestText(texts: readonly string[]): number {
	return Math.max(0, ...texts.map(visibleWidth));
}

/**
 * Labels and suffixes for the unblocker bar chart, fitted to its plot width. The chart right-aligns every suffix to
 * the widest one and cuts whatever overflows a row, so one long suffix would cut every row. This function decides
 * what to shorten instead, in this order:
 * - The task ID is always whole: labels are never narrower than the widest ID plus one column.
 * - The suffix is wide enough for every "+N ready" count and state word, and for milestone names up to two fifths
 *   of the plot, as far as the ID and the narrowest bar leave room. Milestone names are shortened to fit.
 * - When the room left is still too narrow, only the in-progress status name is shortened; it is user text, like
 *   milestone names. This function never shortens the count or the words "Ready now", "Waiting on answer" and
 *   "Blocked".
 * - Titles fill what is left, up to the chart's own label cap, and are shortened to fit.
 */
export function fitUnblockerChartRows(unblockers: readonly UnblockerItem[], plotWidth: number): UnblockerChartRow[] {
	const rows = unblockers.map((unblocker) => {
		const readyCount =
			unblocker.immediateReadyCount > 0 ? `+${unblocker.immediateReadyCount} ready${SUFFIX_SEPARATOR}` : "";
		const stateWord = formatUnblockerState(unblocker);
		const milestones = unblocker.gatedMilestones.join(",");
		const essential = `${readyCount}${stateWord}`;
		return {
			unblocker,
			label: `${unblocker.id} ${unblocker.title}`,
			readyCount,
			stateWord,
			milestones,
			essential,
			fullSuffix: milestones ? `${essential}${SUFFIX_SEPARATOR}${milestones}` : essential,
		};
	});
	const minLabelWidth = Math.max(BAR_CHART_MIN_LABEL_WIDTH, widestText(unblockers.map((u) => u.id)) + 1);
	const suffixWidth = Math.min(
		plotWidth - BAR_CHART_MIN_BAR_WIDTH - BAR_CHART_SPACES - minLabelWidth,
		Math.max(
			widestText(rows.map((row) => row.essential)),
			Math.min(widestText(rows.map((row) => row.fullSuffix)), Math.floor((plotWidth * 2) / 5)),
		),
	);
	const labelWidth = Math.max(
		minLabelWidth,
		Math.min(
			barChartLabelCap(plotWidth),
			widestText(rows.map((row) => row.label)),
			plotWidth - BAR_CHART_MIN_BAR_WIDTH - BAR_CHART_SPACES - suffixWidth,
		),
	);

	return rows.map(({ unblocker, label, readyCount, stateWord, milestones }) => {
		const fittedStateWord =
			unblocker.state === "in-progress"
				? truncateTaggedText(stateWord, suffixWidth - visibleWidth(readyCount))
				: stateWord;
		const fittedEssential = `${readyCount}${fittedStateWord}`;
		const milestoneWidth = suffixWidth - visibleWidth(fittedEssential) - SUFFIX_SEPARATOR.length;
		const suffix =
			milestones && milestoneWidth > 1
				? `${fittedEssential}${SUFFIX_SEPARATOR}${truncateTaggedText(milestones, milestoneWidth)}`
				: fittedEssential;
		return { unblocker, label: truncateTaggedText(label, labelWidth), suffix };
	});
}

/**
 * Signal column of an unblocker row in the compact attention grid: the tasks it makes ready immediately and its total
 * reach. The 15-column Signal column has room for "Blocked" but not for every state word, so only a blocked unblocker
 * names its state: it is the one that would send someone to work that cannot start. A blocked row leaves out
 * milestone names so its count stays whole up to two-digit ready counts and three-digit totals ("Blocked +12/345").
 */
function formatCompactUnblockerSignal(unblocker: UnblockerItem): string {
	const { immediateReadyCount, transitiveDependentsCount, gatedMilestones } = unblocker;
	if (unblocker.state === "blocked") return `Blocked +${immediateReadyCount}/${transitiveDependentsCount}`;
	const gates = gatedMilestones.length > 0 ? ` · ${gatedMilestones.join(",")}` : "";
	return `+${immediateReadyCount} ready / ${transitiveDependentsCount}${gates}`;
}

export function buildBottleneckAttentionRows(
	snapshot: StatisticsSnapshot,
	slice: BottleneckSliceKey,
	includeCompactUnblockers = false,
): AttentionTuiRow[] {
	const { bottlenecks, waiting } = snapshot;
	const rows: AttentionTuiRow[] = [];

	if (includeCompactUnblockers && slice === "all") {
		for (const u of bottlenecks.unblockers.items.slice(0, 5)) {
			rows.push({
				targetKind: "task",
				targetId: u.id,
				projectId: u.projectId ?? "",
				kindTag: "UNBLOCK",
				project: u.projectName ?? u.projectId ?? "-",
				status: u.status,
				title: u.title,
				signal: formatCompactUnblockerSignal(u),
				age: `${u.ageDays}d`,
			});
		}
	}

	if (slice === "all" || slice === "questions") {
		for (const q of waiting.questions.slice(0, 15)) {
			const more = q.additionalQuestions > 0 ? ` (+${q.additionalQuestions})` : "";
			const hold = q.downstreamBlockedCount > 0 ? `holds ${q.downstreamBlockedCount}` : "waiting";
			rows.push({
				targetKind: "task",
				targetId: q.task.id,
				projectId: q.task.projectId ?? "",
				kindTag: "QUESTION",
				project: q.task.projectName ?? q.task.projectId ?? "-",
				status: q.task.status,
				title: `${q.questionBody}${more}`,
				signal: hold,
				age: `${q.waitingDays}d`,
			});
		}
	}

	if (slice === "all" || slice === "decisions") {
		for (const dec of waiting.decisions.slice(0, 10)) {
			rows.push({
				targetKind: "decision",
				targetId: dec.id,
				projectId: dec.projectId ?? "",
				kindTag: "DECISION",
				project: dec.projectName ?? dec.projectId ?? "-",
				status: dec.status,
				title: dec.title,
				signal: "proposed decision",
				age: `${dec.waitingDays}d`,
			});
		}
	}

	if (slice === "all" || slice === "blocked") {
		for (const t of bottlenecks.blockedTasks.items.slice(0, 20)) {
			rows.push({
				targetKind: "task",
				targetId: t.id,
				projectId: t.projectId ?? "",
				kindTag: "BLOCKED",
				project: t.projectName ?? t.projectId ?? "-",
				status: t.status,
				title: t.title,
				signal: t.blockerSummary || t.blockingDependencies.slice(0, 2).join(", ") || "dependency",
				age: `${t.ageDays}d`,
			});
		}
	}

	if (slice === "all" || slice === "stale") {
		for (const t of bottlenecks.stalledWipTasks.items.slice(0, 15)) {
			rows.push({
				targetKind: "task",
				targetId: t.id,
				projectId: t.projectId ?? "",
				kindTag: "STALE WIP",
				project: t.projectName ?? t.projectId ?? "-",
				status: t.status,
				title: t.title,
				signal: "idle >14d",
				age: `${t.daysSinceUpdate}d`,
			});
		}
	}

	if (slice === "all" || slice === "overdue") {
		for (const t of bottlenecks.overdueTasks.items.slice(0, 15)) {
			rows.push({
				targetKind: "task",
				targetId: t.id,
				projectId: t.projectId ?? "",
				kindTag: "OVERDUE",
				project: t.projectName ?? t.projectId ?? "-",
				status: t.status,
				title: t.title,
				signal: t.dueDate ? `due ${t.dueDate}` : "past due",
				age: `${t.ageDays}d`,
			});
		}
	}

	return rows;
}

export function buildCoreLoopRigorBarItems(snapshot: StatisticsSnapshot): CoreLoopBarItem[] {
	const { rigor, summary } = snapshot;
	const plannedPct =
		summary.inProgressCount > 0
			? Math.round(((summary.inProgressCount - rigor.unplannedInProgressTasks.total) / summary.inProgressCount) * 100)
			: 100;
	const audit = rigor.finishedCoreLoopAudit;

	return [
		{
			label: "Active WIP AC",
			value: rigor.activeWipAcceptanceCriteria.percentage,
			suffix: `${rigor.activeWipAcceptanceCriteria.checked}/${rigor.activeWipAcceptanceCriteria.total}`,
			color: "cyan",
		},
		{
			label: "Active WIP DoD",
			value: rigor.activeWipDefinitionOfDone.percentage,
			suffix: `${rigor.activeWipDefinitionOfDone.checked}/${rigor.activeWipDefinitionOfDone.total}`,
			color: "green",
		},
		{
			label: "Planned Active WIP",
			value: plannedPct,
			suffix: `${rigor.unplannedInProgressTasks.total} unplanned`,
			color: rigor.unplannedInProgressTasks.total > 0 ? "yellow" : "green",
		},
		{
			label: "Finished Core Loop",
			value: audit.fullLoopPercentage,
			suffix: `${audit.fullLoopCount}/${audit.totalDone} done`,
			color: "blue",
		},
	];
}

export function formatRecordsSummaryLine(snapshot: StatisticsSnapshot): string {
	const { records, waiting, summary, rigor } = snapshot;
	const docsPart = `Docs: ${records.documents.active} active (${records.documents.archived} archived)`;
	const decPart = `Decisions: ${records.decisions.active} active (${records.decisions.archived} archived)`;
	const draftsPart = waiting.draftCount > 0 ? ` · Drafts: ${waiting.draftCount}` : "";
	const cleanupPart = summary.boardDoneCount > 0 ? ` · Done on board: ${summary.boardDoneCount}` : "";
	const prunePart = rigor.pruneCandidatesCount > 0 ? ` · >90d unassigned: ${rigor.pruneCandidatesCount}` : "";
	return `${docsPart} · ${decPart}${draftsPart}${cleanupPart}${prunePart}`;
}

export function formatFinishedCoreLoopAuditLine(snapshot: StatisticsSnapshot): string {
	const audit = snapshot.rigor.finishedCoreLoopAudit;
	const base = `Finished Audit (${audit.totalDone} done): ${audit.fullLoopCount} full loop (${audit.fullLoopPercentage}%) · ${audit.withPlan} planned · ${audit.allCriteriaChecked} all AC · ${audit.withFinalSummary} summary`;
	if (audit.byAssignee.length === 0) return base;
	const topAssignees = audit.byAssignee
		.slice(0, 3)
		.map((a) => `${a.assignee} ${a.fullLoopPercentage}%`)
		.join(", ");
	return `${base} · By assignee: ${topAssignees}`;
}

export function buildDeliveryGridRows(snapshot: StatisticsSnapshot): {
	rows: DeliveryTuiRow[];
	emptyMilestoneLabels: string[];
} {
	const { delivery, rigor } = snapshot;
	const rows: DeliveryTuiRow[] = [];

	for (const parent of rigor.readyToCloseParents) {
		rows.push({
			targetKind: "task",
			targetId: parent.id,
			projectId: parent.projectId ?? "",
			kind: "CLOSE PARENT",
			title: `${parent.id} ${parent.title}`,
			progress: "100% subtasks",
			forecast: "0w",
			signal: "All subtasks Done (parent still open)",
		});
	}

	const emptyMilestoneLabels: string[] = [];
	for (const m of delivery.milestones) {
		const projectTag = snapshot.scope.kind === "workspace" ? `[${m.projectId}] ` : "";
		const label = `${projectTag}${m.title} (${m.id})`;
		if (m.total === 0) {
			emptyMilestoneLabels.push(label);
			continue;
		}
		const forecast =
			m.projectedWeeksRemaining === null
				? "-"
				: m.projectedWeeksRemaining === 0
					? "done"
					: `~${m.projectedWeeksRemaining}w`;
		const signals: string[] = [];
		if (m.isOverdue) signals.push("OVERDUE");
		else if (m.atRisk) signals.push("AT RISK");
		if (m.dueDate) signals.push(`due ${m.dueDate}`);
		if (m.blocked > 0) signals.push(`${m.blocked} blocked`);

		rows.push({
			targetKind: "milestone",
			targetId: m.id,
			projectId: m.projectId ?? "",
			kind: "MILESTONE",
			title: label,
			progress: `${m.done}/${m.total} (${m.progressPercentage}%)`,
			forecast,
			signal: signals.join(" · ") || `${m.ready} ready · ${m.inProgress} active`,
		});
	}

	for (const epic of delivery.epics.slice(0, 10)) {
		if (rigor.readyToCloseParents.some((p) => p.id === epic.id)) continue;
		rows.push({
			targetKind: "task",
			targetId: epic.id,
			projectId: epic.projectId ?? "",
			kind: "PARENT",
			title: `${epic.id} ${epic.title}`,
			progress: `${epic.completedSubtasks}/${epic.totalSubtasks} (${epic.progressPercentage}%)`,
			forecast: "-",
			signal: `${epic.inProgressSubtasks} active · ${epic.blockedSubtasks} blocked`,
		});
	}

	return { rows, emptyMilestoneLabels };
}

export function buildHotspotAndCollisionRows(snapshot: StatisticsSnapshot): HotspotTuiRow[] {
	const { rigor } = snapshot;
	const rows: HotspotTuiRow[] = [];

	for (const pair of rigor.collisionPairs) {
		const prefix = pair.projectId && pair.projectId !== "." ? `[${pair.projectId}] ` : "";
		rows.push({
			targetTaskId: pair.taskA,
			projectId: pair.projectId ?? "",
			path: `${prefix}${pair.sharedFiles.join(", ")}`,
			state: `ACTIVE PAIR ${pair.taskA}<->${pair.taskB}`,
			open: 2,
			total: 2,
			bugs: "-",
			tasks: `${pair.taskA}, ${pair.taskB}`,
		});
	}

	for (const pred of rigor.predictedCollisions) {
		const prefix = pred.readyTask.projectId && pred.readyTask.projectId !== "." ? `[${pred.readyTask.projectId}] ` : "";
		rows.push({
			targetTaskId: pred.readyTask.id,
			projectId: pred.readyTask.projectId ?? "",
			path: `${prefix}${pred.overlappingFiles.join(", ")}`,
			state: `PREDICTED ${pred.readyTask.id}`,
			open: 1 + pred.activeTaskIds.length,
			total: "-",
			bugs: "-",
			tasks: `Ready ${pred.readyTask.id} vs ${pred.activeTaskIds.join(", ")}`,
		});
	}

	for (const h of rigor.codeHotspots.slice(0, 20)) {
		rows.push({
			targetTaskId: h.activeTaskIds[0] ?? "",
			projectId: "",
			path: h.path,
			state:
				h.activeInProgressCount >= 2
					? `COLLISION (${h.activeInProgressCount})`
					: h.activeInProgressCount === 1
						? "active"
						: "historical",
			open: h.openTaskCount,
			total: h.taskCount,
			bugs: String(h.bugCount),
			tasks: h.activeTaskIds.join(", ") || "-",
		});
	}

	return rows;
}

export function buildAssigneeGridRows(snapshot: StatisticsSnapshot): AssigneeTuiRow[] {
	const { distributions, rigor, summary } = snapshot;
	const auditByAssignee = new Map(
		rigor.finishedCoreLoopAudit.byAssignee.map((row) => [row.assignee.toLowerCase(), row]),
	);
	const rows: AssigneeTuiRow[] = [];

	if (summary.unassignedReadyCount > 0) {
		rows.push({
			assignee: "Unassigned Ready",
			readyOnly: true,
			active: 0,
			ready: summary.unassignedReadyCount,
			blocked: 0,
			done: 0,
			open: summary.unassignedReadyCount,
			coreLoopPct: "-",
		});
	}

	for (const a of distributions.assignees.slice(0, 15)) {
		const audit = auditByAssignee.get(a.assignee.toLowerCase());
		rows.push({
			assignee: a.assignee,
			active: a.inProgress,
			ready: a.ready,
			blocked: a.blocked,
			done: a.done,
			open: a.open,
			coreLoopPct: audit ? `${audit.fullLoopPercentage}% (${audit.fullLoopCount}/${audit.doneCount})` : "-",
		});
	}

	return rows;
}

export function createInMemoryTuiWindowLoader(options: {
	core: Core;
	workspaceRoot?: string;
	activeProjectId?: string;
	initialInput?: LoadedStatisticsInput;
	progressCallback?: (message: string) => void;
}): (windowDays: number | null) => Promise<StatisticsSnapshot> {
	return createCachedStatisticsWindowLoader(async () => {
		if (options.workspaceRoot && !options.activeProjectId) {
			return readWorkspaceStatisticsInput(options.workspaceRoot, {
				progressCallback: options.progressCallback,
			});
		}
		return {
			kind: "project",
			input: await readProjectStatisticsInput(options.core, {
				includeCrossBranch: true,
				progressCallback: options.progressCallback,
			}),
		};
	}, options.initialInput);
}

/** Null when the task was removed, or its file became unreadable, after the statistics were loaded. */
export async function resolveTaskForStatisticsInspection(
	root: string,
	taskId: string,
	projectId?: string,
): Promise<{ core: Core; task: NonNullable<Awaited<ReturnType<Core["getTask"]>>> } | null> {
	let targetRoot = root;
	if (projectId && projectId !== ".") {
		const projects = await readWorkspaceProjects(root);
		const matched = projects.find((entry) => entry.id === projectId);
		if (matched) targetRoot = matched.path;
	}
	const core = new Core(targetRoot);
	const task = await core.getTask(taskId).catch((error) => {
		if (error instanceof UnreadableTaskFileError) return null;
		throw error;
	});
	return task && { core, task };
}

export async function inspectStatisticsTaskInTui(root: string, taskId: string, projectId?: string): Promise<boolean> {
	const resolved = await resolveTaskForStatisticsInspection(root, taskId, projectId);
	if (!resolved) return false;
	const { viewTaskEnhanced } = await import("./task-viewer-with-search.ts");
	await viewTaskEnhanced(resolved.task, {
		core: resolved.core,
		startWithDetailFocus: true,
	});
	return true;
}
