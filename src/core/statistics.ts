import { DEFAULT_DECISION_STATUSES, DEFAULT_STATUSES } from "../constants/index.ts";
import type { BacklogConfig, Decision, Document, Milestone, Task } from "../types/index.ts";
import { getDecisionStatusValues } from "../utils/decision-status.ts";
import { formatPriorityLabel, getPriorityValues, normalizePriorityValue } from "../utils/priority-config.ts";
import { createReadinessGraph, getTaskReadiness } from "../utils/readiness.ts";
import {
	countLeafReposInSubtree,
	relativeLineageLabel,
	type SubprojectTreeNode,
	subtreeProjectsOfScope,
} from "../utils/subproject-tree.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { newestOpenQuestion, unansweredQuestions } from "../utils/task-questions.ts";
import type { TaskDependencyRecord } from "../utils/task-record-index.ts";
import { getTaskTypeValues, resolveTaskTypeValue } from "../utils/task-type-config.ts";
import { createStatusResolver, isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import { parseStoredUtcDate } from "../utils/utc-timestamp.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const AGE_BUCKET_LABELS = ["<1d", "1-3d", "4-7d", "8-14d", "15-30d", "30d+"] as const;
export type AgeBucketLabel = (typeof AGE_BUCKET_LABELS)[number];

export interface TaskStatistics {
	statusCounts: Map<string, number>;
	priorityCounts: Map<string, number>;
	noPriorityCount: number;
	totalTasks: number;
	completedTasks: number;
	completionPercentage: number;
	draftCount: number;
	recentActivity: {
		created: Task[];
		updated: Task[];
	};
	projectHealth: {
		averageTaskAge: number;
		staleTasks: Task[];
		blockedTasks: Task[];
	};
}

export interface StatisticsTaskRef {
	id: string;
	title: string;
	status: string;
	priority: string | null;
	type: string | null;
	assignees: string[];
	labels: string[];
	milestone: string | null;
	createdDate: string;
	updatedDate: string | null;
	dueDate: string | null;
	ageDays: number;
	daysSinceUpdate: number;
	isReady: boolean;
	isBlocked: boolean;
	blockingDependencies: string[];
	missingDependencies: string[];
	needsFeedback: boolean;
	projectId?: string;
	projectName?: string;
	treePath?: string;
}

export interface AgeBucket {
	label: AgeBucketLabel;
	count: number;
}

export interface AgeDistribution {
	count: number;
	averageDays: number;
	medianDays: number;
	p85Days: number;
	maxDays: number;
	buckets: AgeBucket[];
}

export interface UnblockerItem extends StatisticsTaskRef {
	directDependentsCount: number;
	transitiveDependentsCount: number;
	dependentIds: string[];
}

export interface WaitingQuestionItem {
	task: StatisticsTaskRef;
	questionIndex: number;
	questionBody: string;
	askedDate: string;
	waitingDays: number;
	additionalQuestions: number;
	downstreamBlockedCount: number;
}

export interface WaitingDecisionItem {
	id: string;
	title: string;
	status: string;
	date: string;
	waitingDays: number;
	projectId?: string;
	projectName?: string;
}

export interface WaitingDraftItem {
	id: string;
	title: string;
	createdDate: string;
	ageDays: number;
	priority: string | null;
	projectId?: string;
	projectName?: string;
}

export interface WeeklyTrendPoint {
	weekStart: string;
	label: string;
	created: number;
	completed: number;
	netDelta: number;
	cumulativeOpen: number;
	bugsCreated: number;
	bugsCompleted: number;
}

export interface DailyActivityPoint {
	date: string;
	created: number;
	updated: number;
	completed: number;
	decisions: number;
	total: number;
}

export interface StageBreakdown {
	draft: number;
	ready: number;
	blocked: number;
	todoOther: number;
	inProgress: number;
	done: number;
	boardDone: number;
	archivedDone: number;
}

export interface PriorityStatusRow {
	priority: string;
	label: string;
	total: number;
	ready: number;
	blocked: number;
	inProgress: number;
	done: number;
	byStatus: Record<string, number>;
}

export interface TypeBreakdownRow {
	type: string;
	total: number;
	open: number;
	inProgress: number;
	blocked: number;
	done: number;
}

export interface AssigneeWorkloadRow {
	assignee: string;
	total: number;
	open: number;
	ready: number;
	inProgress: number;
	blocked: number;
	done: number;
}

export interface LabelBreakdownRow {
	label: string;
	total: number;
	open: number;
	done: number;
}

export interface MilestoneStatisticsRow {
	id: string;
	title: string;
	dueDate: string | null;
	daysUntilDue: number | null;
	isOverdue: boolean;
	total: number;
	done: number;
	inProgress: number;
	ready: number;
	blocked: number;
	progressPercentage: number;
	projectedWeeksRemaining: number | null;
	atRisk: boolean;
	projectId?: string;
	projectName?: string;
}

export interface EpicStatisticsRow {
	id: string;
	title: string;
	status: string;
	totalSubtasks: number;
	completedSubtasks: number;
	inProgressSubtasks: number;
	blockedSubtasks: number;
	progressPercentage: number;
	projectId?: string;
	projectName?: string;
}

export interface CodeHotspotRow {
	path: string;
	taskCount: number;
	openTaskCount: number;
	activeInProgressCount: number;
	bugCount: number;
	activeTaskIds: string[];
}

export interface ChecklistProgress {
	checked: number;
	total: number;
	percentage: number;
	tasksWithItems: number;
	tasksMissingItems: number;
}

export type ProjectArchetype = "healthy" | "starved" | "jammed" | "dormant" | "complete" | "empty";

export interface WorkspacePortfolioNode {
	id: string;
	name: string;
	lineage: string;
	path: string;
	relativePath: string;
	treePath: string;
	parentId?: string;
	isSuperproject: boolean;
	hasOwnRecords: boolean;
	repoCount: number;
	archetype: ProjectArchetype;
	frictionScore: number;
	totalTasks: number;
	openTasks: number;
	completedTasks: number;
	completionPercentage: number;
	stages: StageBreakdown;
	waitingCount: number;
	openQuestionsCount: number;
	proposedDecisionsCount: number;
	draftCount: number;
	openBugCount: number;
	stalledWipCount: number;
	overdueCount: number;
	createdInWindow: number;
	completedInWindow: number;
	medianLeadTimeDays: number;
	activeWipMedianDays: number;
	weeklyCompletedSeries: number[];
	error?: string;
}

export interface RankedTaskGroup<T = StatisticsTaskRef> {
	total: number;
	items: T[];
}

export function parseStatisticsWindowParam(raw: unknown): number | null | "invalid" {
	if (raw === undefined || raw === null || raw === "") return null;
	if (typeof raw === "number") {
		if (!Number.isFinite(raw) || raw < 1 || raw > 3650) return "invalid";
		return Math.floor(raw);
	}
	const text = String(raw).trim().toLowerCase();
	if (!text || text === "all") return null;
	if (!/^\d+$/.test(text)) return "invalid";
	const parsed = Number.parseInt(text, 10);
	if (!Number.isFinite(parsed) || parsed < 1 || parsed > 3650) return "invalid";
	return parsed;
}

export interface StatisticsSnapshot {
	schemaVersion: 2;
	scope: {
		kind: "project" | "workspace";
		id: string;
		name: string;
		path: string;
		projectCount: number;
		statuses: string[];
		priorities: string[];
		types: string[];
		windowDays: number | null;
		generatedAt: string;
	};
	summary: {
		totalTasks: number;
		openTasks: number;
		completedTasks: number;
		boardDoneCount: number;
		archivedDoneCount: number;
		archivedCancelledCount: number;
		completionPercentage: number;
		draftCount: number;
		readyCount: number;
		unassignedReadyCount: number;
		inProgressCount: number;
		blockedCount: number;
		stalledWipCount: number;
		staleBacklogCount: number;
		overdueCount: number;
		dueSoonCount: number;
		openBugCount: number;
		waitingOnHumanCount: number;
	};
	waiting: {
		total: number;
		openQuestionsCount: number;
		tasksWithQuestionsCount: number;
		downstreamBlockedByQuestionsCount: number;
		proposedDecisionsCount: number;
		draftCount: number;
		oldestQuestionDays: number;
		oldestDraftDays: number;
		questions: WaitingQuestionItem[];
		decisions: WaitingDecisionItem[];
		drafts: WaitingDraftItem[];
	};
	trends: {
		windowDays: number | null;
		effectiveDays: number;
		bucketGranularity: "day" | "week";
		createdInWindow: number;
		completedInWindow: number;
		updatedInWindow: number;
		netDelta: number;
		flowRatio: number | null;
		createdLast7d: number;
		completedLast7d: number;
		updatedLast7d: number;
		avgCompletedPerWeek: number;
		estimatedWipWeeks: number | null;
		weeklySeries: WeeklyTrendPoint[];
		dailyActivity: DailyActivityPoint[];
	};
	timings: {
		leadTime: AgeDistribution;
		activeWipAge: AgeDistribution;
		backlogAge: AgeDistribution;
	};
	bottlenecks: {
		unblockers: RankedTaskGroup<UnblockerItem>;
		blockedTasks: RankedTaskGroup<StatisticsTaskRef>;
		stalledWipTasks: RankedTaskGroup<StatisticsTaskRef>;
		staleBacklogTasks: RankedTaskGroup<StatisticsTaskRef>;
		overdueTasks: RankedTaskGroup<StatisticsTaskRef>;
		dueSoonTasks: RankedTaskGroup<StatisticsTaskRef>;
	};
	distributions: {
		stages: StageBreakdown;
		statusOrder: string[];
		statusCounts: Record<string, number>;
		priorityOrder: string[];
		priorityCounts: Record<string, number>;
		noPriorityCount: number;
		statusByPriority: PriorityStatusRow[];
		types: TypeBreakdownRow[];
		assignees: AssigneeWorkloadRow[];
		labels: LabelBreakdownRow[];
	};
	delivery: {
		milestones: MilestoneStatisticsRow[];
		unassignedMilestoneOpenCount: number;
		epics: EpicStatisticsRow[];
	};
	rigor: {
		acceptanceCriteria: ChecklistProgress;
		definitionOfDone: ChecklistProgress;
		unplannedInProgressTasks: RankedTaskGroup<StatisticsTaskRef>;
		unscopedOpenCount: number;
		missingSummaryDoneCount: number;
		promotedDecisionsCount: number;
		activeCollisions: CodeHotspotRow[];
		codeHotspots: CodeHotspotRow[];
	};
	records: {
		documents: {
			total: number;
			active: number;
			archived: number;
			byLabel: Record<string, number>;
		};
		decisions: {
			total: number;
			active: number;
			archived: number;
			byStatus: Record<string, number>;
		};
	};
	portfolio?: {
		archetypeCounts: Record<ProjectArchetype, number>;
		nodes: WorkspacePortfolioNode[];
	};
	recentRefs: {
		created: StatisticsTaskRef[];
		updated: StatisticsTaskRef[];
	};
	// Legacy 1.x fields kept coherent on the snapshot for backwards-compatible consumers.
	totalTasks: number;
	completedTasks: number;
	completionPercentage: number;
	draftCount: number;
	noPriorityCount: number;
	statusCounts: Record<string, number>;
	priorityCounts: Record<string, number>;
	recentActivity: {
		created: Task[];
		updated: Task[];
	};
	projectHealth: {
		averageTaskAge: number;
		staleTasks: Task[];
		blockedTasks: Task[];
	};
}

export interface ProjectStatisticsInput {
	projectId?: string;
	projectName?: string;
	projectPath?: string;
	treePath?: string;
	tasks: Task[];
	drafts?: Task[];
	statuses?: readonly string[];
	priorities?: readonly string[];
	types?: readonly string[];
	decisionStatuses?: readonly string[];
	dependencyTasks?: readonly TaskDependencyRecord[];
	ambiguousIds?: ReadonlySet<string>;
	milestones?: Milestone[];
	archivedMilestones?: Milestone[];
	documents?: Document[];
	decisions?: Decision[];
	windowDays?: number | null;
	referenceDate?: Date;
}

export interface WorkspaceNodeInput extends SubprojectTreeNode {
	path: string;
	relativePath?: string;
	treePath?: string;
	projectInput?: ProjectStatisticsInput;
}

export interface WorkspaceStatisticsInput {
	scopeId?: string;
	scopeName: string;
	scopePath: string;
	rootInput?: ProjectStatisticsInput;
	nodes: WorkspaceNodeInput[];
	windowDays?: number | null;
	referenceDate?: Date;
}

function toUtcDayKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function startOfUtcDay(date: Date): Date {
	return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfIsoWeekUtc(date: Date): Date {
	const day = startOfUtcDay(date);
	const dow = day.getUTCDay();
	const offset = dow === 0 ? -6 : 1 - dow;
	return new Date(day.getTime() + offset * DAY_MS);
}

function parseDateSafe(raw: string | undefined): Date | null {
	if (!raw) return null;
	const parsed = parseStoredUtcDate(raw);
	return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
}

function diffDaysFloor(later: Date, earlier: Date): number {
	return Math.max(0, Math.floor((later.getTime() - earlier.getTime()) / DAY_MS));
}

function ageBucketOf(days: number): AgeBucketLabel {
	if (days < 1) return "<1d";
	if (days <= 3) return "1-3d";
	if (days <= 7) return "4-7d";
	if (days <= 14) return "8-14d";
	if (days <= 30) return "15-30d";
	return "30d+";
}

function percentile(sortedValues: readonly number[], p: number): number {
	if (sortedValues.length === 0) return 0;
	const idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1));
	return Math.round(sortedValues[idx] ?? 0);
}

export function buildAgeDistribution(values: readonly number[]): AgeDistribution {
	const bucketCounts = new Map<AgeBucketLabel, number>(AGE_BUCKET_LABELS.map((label) => [label, 0]));
	if (values.length === 0) {
		return {
			count: 0,
			averageDays: 0,
			medianDays: 0,
			p85Days: 0,
			maxDays: 0,
			buckets: AGE_BUCKET_LABELS.map((label) => ({ label, count: 0 })),
		};
	}
	const sorted = [...values].map((v) => Math.max(0, v)).sort((a, b) => a - b);
	let sum = 0;
	for (const val of sorted) {
		sum += val;
		const bucket = ageBucketOf(val);
		bucketCounts.set(bucket, (bucketCounts.get(bucket) ?? 0) + 1);
	}
	const mid = Math.floor(sorted.length / 2);
	const median =
		sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);

	return {
		count: sorted.length,
		averageDays: Math.round(sum / sorted.length),
		medianDays: Math.round(median),
		p85Days: percentile(sorted, 85),
		maxDays: Math.round(sorted[sorted.length - 1] ?? 0),
		buckets: AGE_BUCKET_LABELS.map((label) => ({ label, count: bucketCounts.get(label) ?? 0 })),
	};
}

function normalizeCodeAreaPath(rawPath: string): string {
	const cleaned = rawPath.trim().replaceAll("\\", "/").replace(/^\.\//, "");
	if (!cleaned) return "";
	const parts = cleaned.split("/").filter(Boolean);
	if (parts.length <= 2) return parts.join("/");
	return `${parts[0]}/${parts[1]}`;
}

function makeTaskRef(
	task: Task,
	options: {
		now: Date;
		isReady: boolean;
		isBlocked: boolean;
		blockingDependencies: string[];
		missingDependencies: string[];
		resolvedType: string | null;
		projectId?: string;
		projectName?: string;
		treePath?: string;
	},
): StatisticsTaskRef {
	const created = parseDateSafe(task.createdDate);
	const updated = parseDateSafe(task.updatedDate) ?? created;
	const ageDays = created ? diffDaysFloor(options.now, created) : 0;
	const daysSinceUpdate = updated ? diffDaysFloor(options.now, updated) : ageDays;
	return {
		id: task.id,
		title: task.title,
		status: task.status,
		priority: normalizePriorityValue(task.priority) ?? null,
		type: options.resolvedType,
		assignees: [...(task.assignee ?? [])],
		labels: [...(task.labels ?? [])],
		milestone: task.milestone?.trim() || null,
		createdDate: task.createdDate,
		updatedDate: task.updatedDate ?? null,
		dueDate: task.dueDate ?? null,
		ageDays,
		daysSinceUpdate,
		isReady: options.isReady,
		isBlocked: options.isBlocked,
		blockingDependencies: options.blockingDependencies,
		missingDependencies: options.missingDependencies,
		needsFeedback: unansweredQuestions(task).length > 0,
		...(options.projectId ? { projectId: options.projectId } : {}),
		...(options.projectName ? { projectName: options.projectName } : {}),
		...(options.treePath ? { treePath: options.treePath } : {}),
	};
}

function computeTransitiveDependents(unfinishedRefsByCanonicalId: ReadonlyMap<string, StatisticsTaskRef>): {
	unblockers: UnblockerItem[];
	transitiveMap: Map<string, Set<string>>;
} {
	const directDependents = new Map<string, Set<string>>();
	for (const [depCanonical, taskRef] of unfinishedRefsByCanonicalId) {
		for (const blockerId of taskRef.blockingDependencies) {
			const blockerKey = canonicalTaskId(blockerId);
			if (!unfinishedRefsByCanonicalId.has(blockerKey) || blockerKey === depCanonical) continue;
			let set = directDependents.get(blockerKey);
			if (!set) {
				set = new Set<string>();
				directDependents.set(blockerKey, set);
			}
			set.add(depCanonical);
		}
	}

	const transitiveMap = new Map<string, Set<string>>();
	const unblockers: UnblockerItem[] = [];

	for (const [blockerKey, directSet] of directDependents) {
		const owner = unfinishedRefsByCanonicalId.get(blockerKey);
		if (!owner || directSet.size === 0) continue;

		const visited = new Set<string>();
		const queue = [...directSet];
		while (queue.length > 0) {
			const current = queue.shift();
			if (!current || current === blockerKey || visited.has(current)) continue;
			visited.add(current);
			const next = directDependents.get(current);
			if (next) queue.push(...next);
		}

		transitiveMap.set(blockerKey, visited);
		const dependentIds = [...visited]
			.map((key) => unfinishedRefsByCanonicalId.get(key)?.id ?? key)
			.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

		unblockers.push({
			...owner,
			directDependentsCount: directSet.size,
			transitiveDependentsCount: visited.size,
			dependentIds,
		});
	}

	unblockers.sort(
		(a, b) =>
			b.transitiveDependentsCount - a.transitiveDependentsCount ||
			Number(b.isReady) - Number(a.isReady) ||
			b.directDependentsCount - a.directDependentsCount ||
			a.id.localeCompare(b.id, undefined, { numeric: true }),
	);

	return { unblockers, transitiveMap };
}

function buildTrendSeries(options: {
	countedTasks: Array<{ task: Task; completed: boolean; isBug: boolean }>;
	decisions: Decision[];
	now: Date;
	windowDays: number | null;
	currentOpenCount: number;
}): StatisticsSnapshot["trends"] {
	const { countedTasks, decisions, now, windowDays, currentOpenCount } = options;
	const isUnbounded = windowDays === null || windowDays <= 0;
	const finiteDays = !isUnbounded ? Math.floor(windowDays) : null;
	const windowCutoff = finiteDays !== null ? new Date(now.getTime() - finiteDays * DAY_MS) : null;
	const sevenDayCutoff = new Date(now.getTime() - 7 * DAY_MS);

	let earliestMs: number | null = null;
	for (const { task } of countedTasks) {
		const cDate = parseDateSafe(task.createdDate);
		if (cDate && cDate.getTime() <= now.getTime()) {
			earliestMs = earliestMs === null ? cDate.getTime() : Math.min(earliestMs, cDate.getTime());
		}
		const uDate = parseDateSafe(task.updatedDate);
		if (uDate && uDate.getTime() <= now.getTime()) {
			earliestMs = earliestMs === null ? uDate.getTime() : Math.min(earliestMs, uDate.getTime());
		}
	}
	const allTimeSpanDays = earliestMs !== null ? Math.max(7, diffDaysFloor(now, new Date(earliestMs)) + 1) : 28;
	const effectiveDays = finiteDays ?? allTimeSpanDays;
	const bucketGranularity: "day" | "week" = finiteDays !== null && finiteDays <= 21 ? "day" : "week";

	const todayUtc = startOfUtcDay(now);
	const currentWeekStart = startOfIsoWeekUtc(now);
	const bucketCount =
		bucketGranularity === "day"
			? Math.max(1, finiteDays ?? 14)
			: Math.min(52, Math.max(4, Math.ceil(effectiveDays / 7)));
	const firstBucketStart =
		bucketGranularity === "day"
			? new Date(todayUtc.getTime() - (bucketCount - 1) * DAY_MS)
			: new Date(currentWeekStart.getTime() - (bucketCount - 1) * 7 * DAY_MS);
	const bucketStepMs = bucketGranularity === "day" ? DAY_MS : 7 * DAY_MS;

	const weekBuckets = Array.from({ length: bucketCount }, (_, idx) => {
		const start = new Date(firstBucketStart.getTime() + idx * bucketStepMs);
		const iso = toUtcDayKey(start);
		return {
			weekStart: iso,
			label: iso.slice(5),
			created: 0,
			completed: 0,
			netDelta: 0,
			cumulativeOpen: 0,
			bugsCreated: 0,
			bugsCompleted: 0,
		};
	});

	const heatmapDays = finiteDays !== null ? Math.min(365, Math.max(14, finiteDays)) : 112;
	const firstDayUtc = new Date(todayUtc.getTime() - (heatmapDays - 1) * DAY_MS);
	const dailyMap = new Map<string, DailyActivityPoint>();
	const dailyList: DailyActivityPoint[] = [];
	for (let i = 0; i < heatmapDays; i++) {
		const d = new Date(firstDayUtc.getTime() + i * DAY_MS);
		const key = toUtcDayKey(d);
		const pt: DailyActivityPoint = { date: key, created: 0, updated: 0, completed: 0, decisions: 0, total: 0 };
		dailyMap.set(key, pt);
		dailyList.push(pt);
	}

	let createdInWindow = 0;
	let completedInWindow = 0;
	let updatedInWindow = 0;
	let createdLast7d = 0;
	let completedLast7d = 0;
	let updatedLast7d = 0;

	const bucketIndexOf = (d: Date): number => {
		const aligned = bucketGranularity === "day" ? startOfUtcDay(d) : startOfIsoWeekUtc(d);
		return Math.floor((aligned.getTime() - firstBucketStart.getTime()) / bucketStepMs);
	};

	for (const { task, completed, isBug } of countedTasks) {
		const createdDate = parseDateSafe(task.createdDate);
		const updatedDate = parseDateSafe(task.updatedDate);
		const completionDate = completed ? (updatedDate ?? createdDate) : null;

		if (createdDate) {
			if (windowCutoff === null || createdDate >= windowCutoff) createdInWindow++;
			if (createdDate >= sevenDayCutoff) createdLast7d++;
			const dayPt = dailyMap.get(toUtcDayKey(createdDate));
			if (dayPt) {
				dayPt.created++;
				dayPt.total++;
			}
			const bIdx = bucketIndexOf(createdDate);
			const wb = weekBuckets[bIdx];
			if (wb) {
				wb.created++;
				if (isBug) wb.bugsCreated++;
			}
		}

		if (updatedDate) {
			if (windowCutoff === null || updatedDate >= windowCutoff) updatedInWindow++;
			if (updatedDate >= sevenDayCutoff) updatedLast7d++;
			if (!completed) {
				const dayPt = dailyMap.get(toUtcDayKey(updatedDate));
				if (dayPt) {
					dayPt.updated++;
					dayPt.total++;
				}
			}
		}

		if (completionDate) {
			if (windowCutoff === null || completionDate >= windowCutoff) completedInWindow++;
			if (completionDate >= sevenDayCutoff) completedLast7d++;
			const dayPt = dailyMap.get(toUtcDayKey(completionDate));
			if (dayPt) {
				dayPt.completed++;
				dayPt.total++;
			}
			const bIdx = bucketIndexOf(completionDate);
			const wb = weekBuckets[bIdx];
			if (wb) {
				wb.completed++;
				if (isBug) wb.bugsCompleted++;
			}
		}
	}

	for (const decision of decisions) {
		const decDate = parseDateSafe(decision.updatedDate || decision.date);
		if (!decDate) continue;
		const dayPt = dailyMap.get(toUtcDayKey(decDate));
		if (dayPt) {
			dayPt.decisions++;
			dayPt.total++;
		}
	}

	for (const wb of weekBuckets) {
		wb.netDelta = wb.created - wb.completed;
	}

	// Reconstruct historical cumulative open count backward from currentOpenCount.
	let runningOpen = currentOpenCount;
	for (let i = weekBuckets.length - 1; i >= 0; i--) {
		const wb = weekBuckets[i];
		if (!wb) continue;
		wb.cumulativeOpen = Math.max(0, runningOpen);
		runningOpen -= wb.netDelta;
	}

	const avgCompletedPerWeek = Number((completedInWindow / Math.max(1 / 7, effectiveDays / 7)).toFixed(1));
	const flowRatio = createdInWindow > 0 ? Number((completedInWindow / createdInWindow).toFixed(2)) : null;

	return {
		windowDays: finiteDays,
		effectiveDays,
		bucketGranularity,
		createdInWindow,
		completedInWindow,
		updatedInWindow,
		netDelta: createdInWindow - completedInWindow,
		flowRatio,
		createdLast7d,
		completedLast7d,
		updatedLast7d,
		avgCompletedPerWeek,
		estimatedWipWeeks: null,
		weeklySeries: weekBuckets,
		dailyActivity: dailyList,
	};
}

function summarizeDocumentsAndDecisions(
	documents: readonly Document[],
	decisions: readonly Decision[],
	configuredDecisionStatuses: readonly string[],
): StatisticsSnapshot["records"] {
	const docsByLabel: Record<string, number> = {};
	const canonicalDocLabel = new Map<string, string>();
	let activeDocs = 0;
	let archivedDocs = 0;
	for (const doc of documents) {
		if (doc.archived) archivedDocs++;
		else activeDocs++;
		for (const rawLabel of doc.labels ?? []) {
			const trimmed = rawLabel.trim();
			if (!trimmed) continue;
			const lower = trimmed.toLowerCase();
			let key = canonicalDocLabel.get(lower);
			if (!key) {
				key = trimmed;
				canonicalDocLabel.set(lower, key);
			}
			docsByLabel[key] = (docsByLabel[key] ?? 0) + 1;
		}
	}

	const decByStatus: Record<string, number> = {};
	for (const s of configuredDecisionStatuses) {
		decByStatus[s] = 0;
	}
	let activeDecs = 0;
	let archivedDecs = 0;
	for (const dec of decisions) {
		if (dec.archived) archivedDecs++;
		else activeDecs++;
		const matchedKey =
			Object.keys(decByStatus).find((k) => k.toLowerCase() === (dec.status ?? "").trim().toLowerCase()) ??
			(dec.status?.trim() || "other");
		decByStatus[matchedKey] = (decByStatus[matchedKey] ?? 0) + 1;
	}

	return {
		documents: {
			total: documents.length,
			active: activeDocs,
			archived: archivedDocs,
			byLabel: docsByLabel,
		},
		decisions: {
			total: decisions.length,
			active: activeDecs,
			archived: archivedDecs,
			byStatus: decByStatus,
		},
	};
}

export function classifyProjectArchetype(metrics: {
	totalTasks: number;
	openTasks: number;
	readyCount: number;
	inProgressCount: number;
	blockedCount: number;
	stalledWipCount: number;
	openQuestionsCount: number;
	createdLast30d: number;
	completedLast30d: number;
	updatedLast30d: number;
}): { archetype: ProjectArchetype; frictionScore: number } {
	if (metrics.totalTasks === 0) return { archetype: "empty", frictionScore: 0 };
	if (metrics.openTasks === 0) return { archetype: "complete", frictionScore: 0 };

	const blockedRatio = metrics.blockedCount / metrics.openTasks;
	const stalledPenalty = Math.min(35, metrics.stalledWipCount * 10);
	const questionPenalty = Math.min(25, metrics.openQuestionsCount * 8);
	const blockedPenalty = Math.round(blockedRatio * 40);
	const frictionScore = Math.min(100, blockedPenalty + stalledPenalty + questionPenalty);

	const deadlocked = metrics.inProgressCount === 0 && metrics.readyCount === 0 && metrics.blockedCount > 0;
	if (
		deadlocked ||
		(metrics.blockedCount >= 3 && blockedRatio >= 0.45) ||
		metrics.stalledWipCount >= 2 ||
		metrics.openQuestionsCount >= 2
	) {
		return { archetype: "jammed", frictionScore: Math.max(frictionScore, 45) };
	}
	if (metrics.readyCount === 0) {
		return { archetype: "starved", frictionScore: Math.max(frictionScore, 25) };
	}
	if (metrics.createdLast30d === 0 && metrics.completedLast30d === 0 && metrics.updatedLast30d === 0) {
		return { archetype: "dormant", frictionScore: Math.max(frictionScore, 20) };
	}
	return { archetype: "healthy", frictionScore };
}

/**
 * Compute comprehensive 2.0 statistics for a single project corpus.
 * Pure and deterministic: safe to run on the server, in the CLI/TUI, and in static browser exports.
 */
export function computeProjectStatistics(input: ProjectStatisticsInput): StatisticsSnapshot {
	const now = input.referenceDate ?? new Date();
	const todayKey = toUtcDayKey(now);
	const dueSoonKey = toUtcDayKey(new Date(startOfUtcDay(now).getTime() + 7 * DAY_MS));
	const oneWeekAgo = new Date(now.getTime() - 7 * DAY_MS);
	const windowDays =
		typeof input.windowDays === "number" && Number.isFinite(input.windowDays) && input.windowDays > 0
			? Math.floor(input.windowDays)
			: null;
	const windowCutoff = windowDays !== null ? new Date(now.getTime() - windowDays * DAY_MS) : null;
	const recentCutoff = windowCutoff ?? oneWeekAgo;

	const statuses = input.statuses?.length ? [...input.statuses] : [...DEFAULT_STATUSES];
	const priorities = getPriorityValues(input.priorities);
	const types = getTaskTypeValues(input.types);
	const decisionStatuses = input.decisionStatuses?.length
		? [...input.decisionStatuses]
		: getDecisionStatusValues({ decisionStatuses: [...DEFAULT_DECISION_STATUSES] });
	const drafts = input.drafts ?? [];
	const inWindowDrafts =
		windowCutoff === null
			? drafts
			: drafts.filter((d) => {
					const created = parseDateSafe(d.createdDate);
					const updated = parseDateSafe(d.updatedDate);
					return Boolean((created && created >= windowCutoff) || (updated && updated >= windowCutoff));
				});
	const documents = input.documents ?? [];
	const decisions = input.decisions ?? [];
	const milestones = input.milestones ?? [];

	const resolveStatus = createStatusResolver(statuses);
	const boardTasks = input.tasks.filter((t) => t.source !== "archived");
	const archivedFromTasks = input.tasks.filter((t) => t.source === "archived");
	const extraDepRecords = (input.dependencyTasks ?? []).filter(
		(rec) => !input.tasks.some((t) => canonicalTaskId(t.id) === canonicalTaskId(rec.id)),
	);
	const graph = createReadinessGraph({
		tasks: boardTasks,
		archivedTasks: [...archivedFromTasks, ...extraDepRecords],
		statuses,
		ambiguousIds: input.ambiguousIds,
	});

	const statusCountsMap = new Map<string, number>(statuses.map((s) => [s, 0]));
	const priorityCountsMap = new Map<string, number>(priorities.map((p) => [p, 0]));
	let noPriorityCount = 0;

	const liveStages: StageBreakdown = {
		draft: drafts.length,
		ready: 0,
		blocked: 0,
		todoOther: 0,
		inProgress: 0,
		done: 0,
		boardDone: 0,
		archivedDone: 0,
	};
	const windowStages: StageBreakdown = {
		draft: inWindowDrafts.length,
		ready: 0,
		blocked: 0,
		todoOther: 0,
		inProgress: 0,
		done: 0,
		boardDone: 0,
		archivedDone: 0,
	};

	let archivedCancelledCount = 0;
	let unassignedReadyCount = 0;
	let openBugCount = 0;
	let unscopedOpenCount = 0;
	let missingSummaryDoneCount = 0;
	let unassignedMilestoneOpenCount = 0;

	const acProgress: ChecklistProgress = {
		checked: 0,
		total: 0,
		percentage: 0,
		tasksWithItems: 0,
		tasksMissingItems: 0,
	};
	const dodProgress: ChecklistProgress = {
		checked: 0,
		total: 0,
		percentage: 0,
		tasksWithItems: 0,
		tasksMissingItems: 0,
	};

	const leadTimeDays: number[] = [];
	const activeWipAges: number[] = [];
	const backlogAges: number[] = [];
	let legacyTotalAge = 0;
	let legacyAgedCount = 0;

	const recentlyCreatedTasks: Task[] = [];
	const recentlyUpdatedTasks: Task[] = [];
	const recentlyCreatedRefs: StatisticsTaskRef[] = [];
	const recentlyUpdatedRefs: StatisticsTaskRef[] = [];
	const legacyStaleTasks: Task[] = [];
	const legacyBlockedTasks: Task[] = [];

	const blockedRefs: StatisticsTaskRef[] = [];
	const stalledWipRefs: StatisticsTaskRef[] = [];
	const staleBacklogRefs: StatisticsTaskRef[] = [];
	const overdueRefs: StatisticsTaskRef[] = [];
	const dueSoonRefs: StatisticsTaskRef[] = [];
	const unplannedWipRefs: StatisticsTaskRef[] = [];
	const unfinishedByCanonicalId = new Map<string, StatisticsTaskRef>();
	const rawQuestionEntries: Array<{ task: Task; ref: StatisticsTaskRef }> = [];
	const countedForTrends: Array<{ task: Task; completed: boolean; isBug: boolean }> = [];

	const priorityRowMap = new Map<string, PriorityStatusRow>();
	for (const p of priorities) {
		priorityRowMap.set(p, {
			priority: p,
			label: formatPriorityLabel(p, input.priorities),
			total: 0,
			ready: 0,
			blocked: 0,
			inProgress: 0,
			done: 0,
			byStatus: {},
		});
	}
	const noPriorityRow: PriorityStatusRow = {
		priority: "none",
		label: "No priority",
		total: 0,
		ready: 0,
		blocked: 0,
		inProgress: 0,
		done: 0,
		byStatus: {},
	};

	const typeMap = new Map<string, TypeBreakdownRow>();
	for (const t of types) {
		typeMap.set(t.toLowerCase(), { type: t, total: 0, open: 0, inProgress: 0, blocked: 0, done: 0 });
	}
	const untypedRow: TypeBreakdownRow = { type: "untyped", total: 0, open: 0, inProgress: 0, blocked: 0, done: 0 };

	const assigneeMap = new Map<string, AssigneeWorkloadRow>();
	const labelMap = new Map<string, LabelBreakdownRow>();
	const hotspotMap = new Map<string, CodeHotspotRow>();
	const subtasksByParent = new Map<string, Array<{ completed: boolean; inProgress: boolean; blocked: boolean }>>();
	const tasksByCanonical = new Map<string, Task>();

	const depCorpus = input.dependencyTasks ?? input.tasks;

	for (const task of input.tasks) {
		if (!task.status) continue;
		const completed = isTerminalStatus(task.status, statuses);
		if (task.source === "archived" && !completed) {
			archivedCancelledCount++;
			continue;
		}

		tasksByCanonical.set(canonicalTaskId(task.id), task);
		const resolvedStatus = resolveStatus(task.status);
		const createdDate = parseDateSafe(task.createdDate);
		const updatedDate = parseDateSafe(task.updatedDate);
		const completionDate = completed ? (updatedDate ?? createdDate) : null;
		const isTaskInWindow =
			windowCutoff === null ||
			Boolean(
				(createdDate && createdDate >= windowCutoff) ||
					(updatedDate && updatedDate >= windowCutoff) ||
					(completionDate && completionDate >= windowCutoff),
			);
		const isCompletedInWindow =
			completed && (windowCutoff === null || Boolean(completionDate && completionDate >= windowCutoff));

		if (isTaskInWindow) {
			statusCountsMap.set(resolvedStatus, (statusCountsMap.get(resolvedStatus) ?? 0) + 1);
		}

		const initial = !completed && isInitialStatus(task.status, statuses);
		const inProgress = !completed && !initial;
		const readiness =
			task.source === "archived" || completed
				? { isReady: false, isBlocked: false, blockingDependencies: [], missingDependencies: [] }
				: getTaskReadiness(task, graph);

		// Legacy blocked check kept identical to 1.x when dependencyTasks are passed directly.
		const hasLegacyBlocker =
			!completed &&
			Boolean(
				task.dependencies?.some((depId) => {
					const dep = depCorpus.find((d) => canonicalTaskId(d.id) === canonicalTaskId(depId));
					return dep && !isTerminalStatus(dep.status, statuses);
				}),
			);
		const isBlocked = readiness.isBlocked || hasLegacyBlocker;
		const isReady = !completed && initial && !isBlocked && task.source !== "archived";

		const canonicalType = resolveTaskTypeValue(task.type, types) ?? (task.type?.trim() || null);
		const isBug = (canonicalType ?? "").toLowerCase() === "bug";

		const ref = makeTaskRef(task, {
			now,
			isReady,
			isBlocked,
			blockingDependencies:
				readiness.blockingDependencies.length > 0
					? readiness.blockingDependencies
					: (task.dependencies ?? []).filter((depId) => {
							const dep = depCorpus.find((d) => canonicalTaskId(d.id) === canonicalTaskId(depId));
							return Boolean(dep && !isTerminalStatus(dep.status, statuses));
						}),
			missingDependencies: readiness.missingDependencies,
			resolvedType: canonicalType,
			projectId: input.projectId,
			projectName: input.projectName,
			treePath: input.treePath,
		});

		countedForTrends.push({ task, completed, isBug });

		if (completed) {
			liveStages.done++;
			if (task.source === "archived") liveStages.archivedDone++;
			else liveStages.boardDone++;
			if (isTaskInWindow) {
				windowStages.done++;
				if (task.source === "archived") windowStages.archivedDone++;
				else windowStages.boardDone++;
			}
			if (!task.finalSummary?.trim() && !task.implementationNotes?.trim()) {
				missingSummaryDoneCount++;
			}
		} else {
			unfinishedByCanonicalId.set(canonicalTaskId(task.id), ref);
			if (isBug) openBugCount++;
			if (!task.milestone?.trim()) unassignedMilestoneOpenCount++;
			if (!task.description?.trim() && !(task.acceptanceCriteriaItems?.length ?? 0)) {
				unscopedOpenCount++;
			}
			if (ref.needsFeedback) {
				rawQuestionEntries.push({ task, ref });
			}

			const acItems = task.acceptanceCriteriaItems ?? [];
			if (acItems.length > 0) {
				acProgress.tasksWithItems++;
				acProgress.total += acItems.length;
				acProgress.checked += acItems.filter((item) => item.checked).length;
			} else {
				acProgress.tasksMissingItems++;
			}

			const dodItems = task.definitionOfDoneItems ?? [];
			if (dodItems.length > 0) {
				dodProgress.tasksWithItems++;
				dodProgress.total += dodItems.length;
				dodProgress.checked += dodItems.filter((item) => item.checked).length;
			} else {
				dodProgress.tasksMissingItems++;
			}

			if (isBlocked) {
				liveStages.blocked++;
				if (isTaskInWindow) windowStages.blocked++;
				blockedRefs.push(ref);
				if (hasLegacyBlocker) legacyBlockedTasks.push(task);
			}
			if (inProgress) {
				liveStages.inProgress++;
				if (isTaskInWindow) windowStages.inProgress++;
				activeWipAges.push(ref.ageDays);
				if (ref.daysSinceUpdate > 14) stalledWipRefs.push(ref);
				if (!task.implementationPlan?.trim()) unplannedWipRefs.push(ref);
			} else if (!isBlocked) {
				if (isReady) {
					liveStages.ready++;
					if (isTaskInWindow) windowStages.ready++;
					if ((task.assignee?.length ?? 0) === 0) unassignedReadyCount++;
				} else {
					liveStages.todoOther++;
					if (isTaskInWindow) windowStages.todoOther++;
				}
			}
			if (initial) {
				backlogAges.push(ref.ageDays);
				if (ref.daysSinceUpdate > 30) staleBacklogRefs.push(ref);
			}

			if (task.dueDate) {
				const cleanDue = task.dueDate.trim().slice(0, 10);
				if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDue)) {
					if (cleanDue < todayKey) overdueRefs.push(ref);
					else if (cleanDue <= dueSoonKey) dueSoonRefs.push(ref);
				}
			}
		}

		if (isTaskInWindow) {
			// Priority & Status-by-Priority matrix
			const normPriority = normalizePriorityValue(task.priority);
			let pRow = noPriorityRow;
			if (normPriority) {
				priorityCountsMap.set(normPriority, (priorityCountsMap.get(normPriority) ?? 0) + 1);
				pRow = priorityRowMap.get(normPriority) ?? {
					priority: normPriority,
					label: formatPriorityLabel(normPriority, input.priorities),
					total: 0,
					ready: 0,
					blocked: 0,
					inProgress: 0,
					done: 0,
					byStatus: {},
				};
				priorityRowMap.set(normPriority, pRow);
			} else {
				noPriorityCount++;
			}
			pRow.total++;
			pRow.byStatus[resolvedStatus] = (pRow.byStatus[resolvedStatus] ?? 0) + 1;
			if (completed) pRow.done++;
			else if (isBlocked) pRow.blocked++;
			else if (inProgress) pRow.inProgress++;
			else if (isReady) pRow.ready++;

			// Task type distribution
			let tRow = untypedRow;
			if (canonicalType) {
				const key = canonicalType.toLowerCase();
				tRow = typeMap.get(key) ?? { type: canonicalType, total: 0, open: 0, inProgress: 0, blocked: 0, done: 0 };
				typeMap.set(key, tRow);
			}
			tRow.total++;
			if (completed) tRow.done++;
			else {
				tRow.open++;
				if (inProgress) tRow.inProgress++;
				if (isBlocked) tRow.blocked++;
			}

			// Assignee workload
			const assignees = task.assignee?.length ? task.assignee : [];
			for (const person of assignees) {
				const trimmed = person.trim();
				if (!trimmed) continue;
				const row = assigneeMap.get(trimmed) ?? {
					assignee: trimmed,
					total: 0,
					open: 0,
					ready: 0,
					inProgress: 0,
					blocked: 0,
					done: 0,
				};
				row.total++;
				if (completed) row.done++;
				else {
					row.open++;
					if (isReady) row.ready++;
					if (inProgress) row.inProgress++;
					if (isBlocked) row.blocked++;
				}
				assigneeMap.set(trimmed, row);
			}

			// Label distribution
			for (const rawLabel of task.labels ?? []) {
				const lbl = rawLabel.trim();
				if (!lbl) continue;
				const row = labelMap.get(lbl) ?? { label: lbl, total: 0, open: 0, done: 0 };
				row.total++;
				if (completed) row.done++;
				else row.open++;
				labelMap.set(lbl, row);
			}
		}

		// Code hotspots (scoped to window) & active modifiedFiles collisions (always live)
		const seenAreasForTask = new Set<string>();
		for (const modFile of task.modifiedFiles ?? []) {
			const area = normalizeCodeAreaPath(modFile);
			if (!area || seenAreasForTask.has(area)) continue;
			seenAreasForTask.add(area);
			if (!isTaskInWindow && !inProgress) continue;
			const hRow = hotspotMap.get(area) ?? {
				path: area,
				taskCount: 0,
				openTaskCount: 0,
				activeInProgressCount: 0,
				bugCount: 0,
				activeTaskIds: [],
			};
			if (isTaskInWindow) {
				hRow.taskCount++;
				if (!completed) hRow.openTaskCount++;
				if (isBug) hRow.bugCount++;
			}
			if (inProgress) {
				hRow.activeInProgressCount++;
				hRow.activeTaskIds.push(task.id);
			}
			hotspotMap.set(area, hRow);
		}

		// Parent epic tracking
		if (task.parentTaskId) {
			const pKey = canonicalTaskId(task.parentTaskId);
			const list = subtasksByParent.get(pKey) ?? [];
			list.push({ completed, inProgress, blocked: isBlocked });
			subtasksByParent.set(pKey, list);
		}

		// Dates, lead time, and recent/stale lists
		if (createdDate) {
			if (createdDate >= recentCutoff) {
				recentlyCreatedTasks.push(task);
				recentlyCreatedRefs.push(ref);
			}
			let taskSpanDays: number;
			if (completed && updatedDate) {
				taskSpanDays = Math.max(0, Math.floor((updatedDate.getTime() - createdDate.getTime()) / DAY_MS));
				if (isCompletedInWindow) {
					leadTimeDays.push(taskSpanDays);
				}
			} else if (completed) {
				taskSpanDays = diffDaysFloor(now, createdDate);
			} else {
				taskSpanDays = diffDaysFloor(now, createdDate);
			}
			if (isTaskInWindow) {
				legacyTotalAge += taskSpanDays;
				legacyAgedCount++;
			}
		}
		if (updatedDate && updatedDate >= recentCutoff) {
			recentlyUpdatedTasks.push(task);
			recentlyUpdatedRefs.push(ref);
		}
		if (!completed) {
			const lastTouch = updatedDate ?? createdDate;
			if (lastTouch && lastTouch < new Date(now.getTime() - 30 * DAY_MS)) {
				legacyStaleTasks.push(task);
			}
		}
	}

	recentlyCreatedTasks.sort((a, b) => {
		const dA = parseDateSafe(a.createdDate)?.getTime() ?? 0;
		const dB = parseDateSafe(b.createdDate)?.getTime() ?? 0;
		return dB - dA;
	});
	recentlyUpdatedTasks.sort((a, b) => {
		const dA = parseDateSafe(a.updatedDate)?.getTime() ?? 0;
		const dB = parseDateSafe(b.updatedDate)?.getTime() ?? 0;
		return dB - dA;
	});
	recentlyCreatedRefs.sort(
		(a, b) => (parseDateSafe(b.createdDate)?.getTime() ?? 0) - (parseDateSafe(a.createdDate)?.getTime() ?? 0),
	);
	recentlyUpdatedRefs.sort(
		(a, b) =>
			(parseDateSafe(b.updatedDate ?? undefined)?.getTime() ?? 0) -
			(parseDateSafe(a.updatedDate ?? undefined)?.getTime() ?? 0),
	);

	stalledWipRefs.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate);
	staleBacklogRefs.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate);
	blockedRefs.sort((a, b) => b.ageDays - a.ageDays);
	overdueRefs.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
	dueSoonRefs.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));

	const { unblockers, transitiveMap } = computeTransitiveDependents(unfinishedByCanonicalId);

	// Human waiting bottlenecks + downstream cascade
	const questionBlockedDownstream = new Set<string>();
	let openQuestionsCount = 0;
	const waitingQuestions: WaitingQuestionItem[] = [];
	for (const { task, ref } of rawQuestionEntries) {
		const openList = unansweredQuestions(task);
		openQuestionsCount += openList.length;
		const newest = newestOpenQuestion(task);
		const oldestOpen = openList[openList.length - 1];
		const askedDate = oldestOpen?.createdDate || newest?.question.createdDate || task.createdDate;
		const askedParsed = parseDateSafe(askedDate);
		const waitingDays = askedParsed ? diffDaysFloor(now, askedParsed) : 0;
		const trans = transitiveMap.get(canonicalTaskId(task.id));
		if (trans) {
			for (const depKey of trans) questionBlockedDownstream.add(depKey);
		}
		if (newest) {
			waitingQuestions.push({
				task: ref,
				questionIndex: newest.question.index,
				questionBody: newest.question.body,
				askedDate: newest.question.createdDate,
				waitingDays,
				additionalQuestions: newest.more,
				downstreamBlockedCount: trans?.size ?? 0,
			});
		}
	}
	waitingQuestions.sort((a, b) => b.downstreamBlockedCount - a.downstreamBlockedCount || b.waitingDays - a.waitingDays);

	const proposedDecisions: WaitingDecisionItem[] = decisions
		.filter((d) => !d.archived && d.status.trim().toLowerCase() === "proposed")
		.map((d) => {
			const parsed = parseDateSafe(d.date);
			return {
				id: d.id,
				title: d.title,
				status: d.status,
				date: d.date,
				waitingDays: parsed ? diffDaysFloor(now, parsed) : 0,
				...(input.projectId ? { projectId: input.projectId } : {}),
				...(input.projectName ? { projectName: input.projectName } : {}),
			};
		})
		.sort((a, b) => b.waitingDays - a.waitingDays);

	const waitingDrafts: WaitingDraftItem[] = drafts
		.map((draft) => {
			const parsed = parseDateSafe(draft.createdDate);
			return {
				id: draft.id,
				title: draft.title,
				createdDate: draft.createdDate,
				ageDays: parsed ? diffDaysFloor(now, parsed) : 0,
				priority: normalizePriorityValue(draft.priority) ?? null,
				...(input.projectId ? { projectId: input.projectId } : {}),
				...(input.projectName ? { projectName: input.projectName } : {}),
			};
		})
		.sort((a, b) => b.ageDays - a.ageDays);

	const totalTasks = Array.from(statusCountsMap.values()).reduce((sum, count) => sum + count, 0);
	const completedTasks = windowStages.done;
	const openTasks = Math.max(0, totalTasks - completedTasks);
	const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
	const liveOpenTasks = Math.max(0, countedForTrends.length - liveStages.done);

	const trends = buildTrendSeries({
		countedTasks: countedForTrends,
		decisions,
		now,
		windowDays,
		currentOpenCount: liveOpenTasks,
	});
	trends.estimatedWipWeeks =
		trends.avgCompletedPerWeek > 0 ? Number((liveStages.inProgress / trends.avgCompletedPerWeek).toFixed(1)) : null;

	// Milestones progress & pace forecast
	const milestoneRows: MilestoneStatisticsRow[] = milestones.map((m) => {
		const mKeyId = m.id.trim().toLowerCase();
		const mKeyTitle = m.title.trim().toLowerCase();
		let mTotal = 0;
		let mDone = 0;
		let mInProgress = 0;
		let mReady = 0;
		let mBlocked = 0;

		for (const { task, completed } of countedForTrends) {
			const taskM = (task.milestone ?? "").trim().toLowerCase();
			if (!taskM || (taskM !== mKeyId && taskM !== mKeyTitle)) continue;
			mTotal++;
			if (completed) {
				mDone++;
				continue;
			}
			const ref = unfinishedByCanonicalId.get(canonicalTaskId(task.id));
			if (ref?.isBlocked) mBlocked++;
			else if (!isInitialStatus(task.status, statuses)) mInProgress++;
			else if (ref?.isReady) mReady++;
		}

		const remaining = Math.max(0, mTotal - mDone);
		const progressPercentage = mTotal > 0 ? Math.round((mDone / mTotal) * 100) : 0;
		const cleanDue = m.dueDate?.trim().slice(0, 10) || null;
		let daysUntilDue: number | null = null;
		let isOverdue = false;
		if (cleanDue && /^\d{4}-\d{2}-\d{2}$/.test(cleanDue)) {
			const dueParsed = parseDateSafe(cleanDue);
			if (dueParsed) {
				daysUntilDue = Math.floor((dueParsed.getTime() - startOfUtcDay(now).getTime()) / DAY_MS);
				isOverdue = remaining > 0 && daysUntilDue < 0;
			}
		}
		const projectedWeeksRemaining =
			remaining === 0
				? 0
				: trends.avgCompletedPerWeek > 0
					? Number((remaining / trends.avgCompletedPerWeek).toFixed(1))
					: null;
		const atRisk =
			isOverdue ||
			(remaining > 0 && mBlocked / Math.max(1, remaining) >= 0.5) ||
			(daysUntilDue !== null &&
				daysUntilDue >= 0 &&
				projectedWeeksRemaining !== null &&
				projectedWeeksRemaining * 7 > daysUntilDue);

		return {
			id: m.id,
			title: m.title,
			dueDate: cleanDue,
			daysUntilDue,
			isOverdue,
			total: mTotal,
			done: mDone,
			inProgress: mInProgress,
			ready: mReady,
			blocked: mBlocked,
			progressPercentage,
			projectedWeeksRemaining,
			atRisk,
			...(input.projectId ? { projectId: input.projectId } : {}),
			...(input.projectName ? { projectName: input.projectName } : {}),
		};
	});

	// Parent epics roll-up
	const epics: EpicStatisticsRow[] = [];
	for (const [parentKey, subs] of subtasksByParent) {
		const parentTask = tasksByCanonical.get(parentKey);
		if (!parentTask || subs.length === 0) continue;
		const completedSubtasks = subs.filter((s) => s.completed).length;
		const inProgressSubtasks = subs.filter((s) => s.inProgress).length;
		const blockedSubtasks = subs.filter((s) => !s.completed && s.blocked).length;
		epics.push({
			id: parentTask.id,
			title: parentTask.title,
			status: parentTask.status,
			totalSubtasks: subs.length,
			completedSubtasks,
			inProgressSubtasks,
			blockedSubtasks,
			progressPercentage: Math.round((completedSubtasks / subs.length) * 100),
			...(input.projectId ? { projectId: input.projectId } : {}),
			...(input.projectName ? { projectName: input.projectName } : {}),
		});
	}
	epics.sort((a, b) => b.totalSubtasks - a.totalSubtasks || a.id.localeCompare(b.id, undefined, { numeric: true }));

	acProgress.percentage = acProgress.total > 0 ? Math.round((acProgress.checked / acProgress.total) * 100) : 0;
	dodProgress.percentage = dodProgress.total > 0 ? Math.round((dodProgress.checked / dodProgress.total) * 100) : 0;

	const allHotspots = [...hotspotMap.values()].sort(
		(a, b) =>
			b.activeInProgressCount - a.activeInProgressCount ||
			b.openTaskCount - a.openTaskCount ||
			b.taskCount - a.taskCount,
	);
	const activeCollisions = allHotspots.filter((h) => h.activeInProgressCount >= 2);
	const hotspots = allHotspots.filter((h) => h.taskCount > 0);

	const unconfiguredStatuses = [...statusCountsMap.keys()].filter((s) => !statuses.includes(s));
	const statusOrder = [...statuses, ...unconfiguredStatuses];
	const statusCountsObj = Object.fromEntries(statusCountsMap);
	const priorityCountsObj = Object.fromEntries(priorityCountsMap);
	const statusByPriority = [
		...[...priorityRowMap.values()].filter((r) => r.total > 0),
		...(noPriorityRow.total > 0 ? [noPriorityRow] : []),
	];
	const typesList = [
		...[...typeMap.values()].filter((r) => r.total > 0),
		...(untypedRow.total > 0 ? [untypedRow] : []),
	].sort((a, b) => b.total - a.total);
	const assigneesList = [...assigneeMap.values()].sort((a, b) => b.open - a.open || b.total - a.total);
	const labelsList = [...labelMap.values()].sort((a, b) => b.open - a.open || b.total - a.total);

	const waitingTotal = rawQuestionEntries.length + proposedDecisions.length + drafts.length;
	const oldestQuestionDays = waitingQuestions.reduce((max, q) => Math.max(max, q.waitingDays), 0);
	const oldestDraftDays = waitingDrafts.reduce((max, d) => Math.max(max, d.ageDays), 0);
	const promotedDecisionsCount = decisions.filter((d) => Boolean(d.sourceQuestion || d.promotionId)).length;
	const averageTaskAge = legacyAgedCount > 0 ? Math.round(legacyTotalAge / legacyAgedCount) : 0;

	return {
		schemaVersion: 2,
		scope: {
			kind: "project",
			id: input.projectId ?? ".",
			name: input.projectName || "Project",
			path: input.projectPath ?? ".",
			projectCount: 1,
			statuses: statusOrder,
			priorities,
			types,
			windowDays,
			generatedAt: now.toISOString(),
		},
		summary: {
			totalTasks,
			openTasks,
			completedTasks,
			boardDoneCount: windowStages.boardDone,
			archivedDoneCount: windowStages.archivedDone,
			archivedCancelledCount,
			completionPercentage,
			draftCount: inWindowDrafts.length,
			readyCount: liveStages.ready,
			unassignedReadyCount,
			inProgressCount: liveStages.inProgress,
			blockedCount: blockedRefs.length,
			stalledWipCount: stalledWipRefs.length,
			staleBacklogCount: staleBacklogRefs.length,
			overdueCount: overdueRefs.length,
			dueSoonCount: dueSoonRefs.length,
			openBugCount,
			waitingOnHumanCount: waitingTotal,
		},
		waiting: {
			total: waitingTotal,
			openQuestionsCount,
			tasksWithQuestionsCount: rawQuestionEntries.length,
			downstreamBlockedByQuestionsCount: questionBlockedDownstream.size,
			proposedDecisionsCount: proposedDecisions.length,
			draftCount: drafts.length,
			oldestQuestionDays,
			oldestDraftDays,
			questions: waitingQuestions,
			decisions: proposedDecisions,
			drafts: waitingDrafts,
		},
		trends,
		timings: {
			leadTime: buildAgeDistribution(leadTimeDays),
			activeWipAge: buildAgeDistribution(activeWipAges),
			backlogAge: buildAgeDistribution(backlogAges),
		},
		bottlenecks: {
			unblockers: { total: unblockers.length, items: unblockers },
			blockedTasks: { total: blockedRefs.length, items: blockedRefs },
			stalledWipTasks: { total: stalledWipRefs.length, items: stalledWipRefs },
			staleBacklogTasks: { total: staleBacklogRefs.length, items: staleBacklogRefs },
			overdueTasks: { total: overdueRefs.length, items: overdueRefs },
			dueSoonTasks: { total: dueSoonRefs.length, items: dueSoonRefs },
		},
		distributions: {
			stages: windowStages,
			statusOrder,
			statusCounts: statusCountsObj,
			priorityOrder: priorities,
			priorityCounts: priorityCountsObj,
			noPriorityCount,
			statusByPriority,
			types: typesList,
			assignees: assigneesList,
			labels: labelsList,
		},
		delivery: {
			milestones: milestoneRows,
			unassignedMilestoneOpenCount,
			epics,
		},
		rigor: {
			acceptanceCriteria: acProgress,
			definitionOfDone: dodProgress,
			unplannedInProgressTasks: { total: unplannedWipRefs.length, items: unplannedWipRefs },
			unscopedOpenCount,
			missingSummaryDoneCount,
			promotedDecisionsCount,
			activeCollisions,
			codeHotspots: hotspots.slice(0, 20),
		},
		records: summarizeDocumentsAndDecisions(documents, decisions, decisionStatuses),
		recentRefs: {
			created: recentlyCreatedRefs.slice(0, 8),
			updated: recentlyUpdatedRefs.slice(0, 8),
		},
		totalTasks,
		completedTasks,
		completionPercentage,
		draftCount: inWindowDrafts.length,
		noPriorityCount,
		statusCounts: statusCountsObj,
		priorityCounts: priorityCountsObj,
		recentActivity: {
			created: recentlyCreatedTasks.slice(0, 5),
			updated: recentlyUpdatedTasks.slice(0, 5),
		},
		projectHealth: {
			averageTaskAge,
			staleTasks: legacyStaleTasks.slice(0, 5),
			blockedTasks: legacyBlockedTasks.slice(0, 5),
		},
	};
}

/**
 * Calculate 1.x TaskStatistics (kept compatible with existing unit and server tests)
 */
export function getTaskStatistics(
	tasks: Task[],
	drafts: Task[],
	statuses: string[],
	priorityOrder?: readonly string[],
	dependencyTasks: readonly Pick<Task, "id" | "status">[] = tasks,
): TaskStatistics {
	const snap = computeProjectStatistics({
		tasks,
		drafts,
		statuses,
		priorities: priorityOrder,
		dependencyTasks,
	});
	return {
		statusCounts: new Map(snap.distributions.statusOrder.map((s) => [s, snap.statusCounts[s] ?? 0])),
		priorityCounts: new Map(Object.entries(snap.priorityCounts)),
		noPriorityCount: snap.noPriorityCount,
		totalTasks: snap.totalTasks,
		completedTasks: snap.completedTasks,
		completionPercentage: snap.completionPercentage,
		draftCount: snap.draftCount,
		recentActivity: snap.recentActivity,
		projectHealth: snap.projectHealth,
	};
}

function sumStageBreakdowns(items: readonly StageBreakdown[]): StageBreakdown {
	const out: StageBreakdown = {
		draft: 0,
		ready: 0,
		blocked: 0,
		todoOther: 0,
		inProgress: 0,
		done: 0,
		boardDone: 0,
		archivedDone: 0,
	};
	for (const item of items) {
		out.draft += item.draft;
		out.ready += item.ready;
		out.blocked += item.blocked;
		out.todoOther += item.todoOther;
		out.inProgress += item.inProgress;
		out.done += item.done;
		out.boardDone += item.boardDone;
		out.archivedDone += item.archivedDone;
	}
	return out;
}

function recoverAgesFromDistribution(
	snapshots: readonly StatisticsSnapshot[],
	key: keyof StatisticsSnapshot["timings"],
): AgeDistribution {
	const firstSnap = snapshots[0];
	if (!firstSnap) return buildAgeDistribution([]);
	if (snapshots.length === 1) return firstSnap.timings[key];
	const bucketMap = new Map<AgeBucketLabel, number>(AGE_BUCKET_LABELS.map((l) => [l, 0]));
	let totalCount = 0;
	let weightedSum = 0;
	let maxDays = 0;
	const medians: Array<{ weight: number; median: number; p85: number }> = [];
	for (const s of snapshots) {
		const dist = s.timings[key];
		if (dist.count <= 0) continue;
		totalCount += dist.count;
		weightedSum += dist.averageDays * dist.count;
		maxDays = Math.max(maxDays, dist.maxDays);
		medians.push({ weight: dist.count, median: dist.medianDays, p85: dist.p85Days });
		for (const b of dist.buckets) {
			bucketMap.set(b.label, (bucketMap.get(b.label) ?? 0) + b.count);
		}
	}
	if (totalCount === 0) return buildAgeDistribution([]);
	medians.sort((a, b) => a.median - b.median);
	let acc = 0;
	let medianDays = medians[0]?.median ?? 0;
	for (const m of medians) {
		acc += m.weight;
		if (acc >= totalCount / 2) {
			medianDays = m.median;
			break;
		}
	}
	const byP85 = [...medians].sort((a, b) => a.p85 - b.p85);
	acc = 0;
	let p85Days = byP85[byP85.length - 1]?.p85 ?? 0;
	for (const m of byP85) {
		acc += m.weight;
		if (acc >= totalCount * 0.85) {
			p85Days = m.p85;
			break;
		}
	}
	return {
		count: totalCount,
		averageDays: Math.round(weightedSum / totalCount),
		medianDays,
		p85Days,
		maxDays,
		buckets: AGE_BUCKET_LABELS.map((label) => ({ label, count: bucketMap.get(label) ?? 0 })),
	};
}

/**
 * Aggregate recursive workspace statistics across nested domains and repositories.
 */
export function computeWorkspaceStatistics(input: WorkspaceStatisticsInput): StatisticsSnapshot {
	const now = input.referenceDate ?? new Date();
	const windowDays =
		typeof input.windowDays === "number" && Number.isFinite(input.windowDays) && input.windowDays > 0
			? Math.floor(input.windowDays)
			: null;
	const byId = new Map(input.nodes.map((n) => [n.id, n]));
	const scopedNodes = subtreeProjectsOfScope(input.nodes, input.scopeId);

	const perNodeSnapshots = new Map<string, StatisticsSnapshot>();
	for (const node of scopedNodes) {
		if (node.error || !node.projectInput) continue;
		const lineage = relativeLineageLabel(node, input.scopeId, byId);
		perNodeSnapshots.set(
			node.id,
			computeProjectStatistics({
				...node.projectInput,
				projectId: node.id,
				projectName: lineage,
				projectPath: node.path,
				treePath: node.treePath ?? node.id,
				windowDays,
				referenceDate: now,
			}),
		);
	}

	const rootOwnSnapshot =
		!input.scopeId && input.rootInput
			? computeProjectStatistics({
					...input.rootInput,
					projectId: ".",
					projectName: input.scopeName,
					projectPath: input.scopePath,
					treePath: ".",
					windowDays,
					referenceDate: now,
				})
			: undefined;

	// Only count task-bearing leaf projects or superprojects with own records once.
	const contributingSnapshots: StatisticsSnapshot[] = [];
	if (rootOwnSnapshot) contributingSnapshots.push(rootOwnSnapshot);
	for (const node of scopedNodes) {
		const snap = perNodeSnapshots.get(node.id);
		if (!snap) continue;
		if (node.isSuperproject && !node.hasOwnRecords) continue;
		contributingSnapshots.push(snap);
	}

	if (contributingSnapshots.length === 0) {
		const emptyBase = computeProjectStatistics({
			projectId: input.scopeId ?? ".",
			projectName: input.scopeName,
			projectPath: input.scopePath,
			tasks: [],
			windowDays,
			referenceDate: now,
		});
		return {
			...emptyBase,
			scope: {
				...emptyBase.scope,
				kind: "workspace",
				projectCount: 0,
			},
			portfolio: {
				archetypeCounts: { healthy: 0, starved: 0, jammed: 0, dormant: 0, complete: 0, empty: 0 },
				nodes: [],
			},
		};
	}

	const stages = sumStageBreakdowns(contributingSnapshots.map((s) => s.distributions.stages));
	const totalTasks = contributingSnapshots.reduce((sum, s) => sum + s.summary.totalTasks, 0);
	const completedTasks = stages.done;
	const openTasks = Math.max(0, totalTasks - completedTasks);
	const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

	// Build normalized stage counts as primary workspace status breakdown while also merging status names.
	const mergedStatuses: Record<string, number> = {
		"To Do": stages.ready + stages.blocked + stages.todoOther,
		"In Progress": stages.inProgress,
		Done: stages.done,
	};
	const mergedPriorities: Record<string, number> = { high: 0, medium: 0, low: 0 };
	let noPriorityCount = 0;
	const priorityRowAcc = new Map<string, PriorityStatusRow>();
	const typeAcc = new Map<string, TypeBreakdownRow>();
	const assigneeAcc = new Map<string, AssigneeWorkloadRow>();
	const labelAcc = new Map<string, LabelBreakdownRow>();
	const hotspotAcc = new Map<string, CodeHotspotRow>();

	for (const snap of contributingSnapshots) {
		noPriorityCount += snap.noPriorityCount;
		for (const [p, count] of Object.entries(snap.priorityCounts)) {
			mergedPriorities[p] = (mergedPriorities[p] ?? 0) + count;
		}
		for (const pRow of snap.distributions.statusByPriority) {
			const existing = priorityRowAcc.get(pRow.priority) ?? {
				priority: pRow.priority,
				label: pRow.label,
				total: 0,
				ready: 0,
				blocked: 0,
				inProgress: 0,
				done: 0,
				byStatus: {},
			};
			existing.total += pRow.total;
			existing.ready += pRow.ready;
			existing.blocked += pRow.blocked;
			existing.inProgress += pRow.inProgress;
			existing.done += pRow.done;
			existing.byStatus["To Do"] = (existing.byStatus["To Do"] ?? 0) + (pRow.total - pRow.inProgress - pRow.done);
			existing.byStatus["In Progress"] = (existing.byStatus["In Progress"] ?? 0) + pRow.inProgress;
			existing.byStatus.Done = (existing.byStatus.Done ?? 0) + pRow.done;
			priorityRowAcc.set(pRow.priority, existing);
		}
		for (const tRow of snap.distributions.types) {
			const key = tRow.type.toLowerCase();
			const existing = typeAcc.get(key) ?? {
				type: tRow.type,
				total: 0,
				open: 0,
				inProgress: 0,
				blocked: 0,
				done: 0,
			};
			existing.total += tRow.total;
			existing.open += tRow.open;
			existing.inProgress += tRow.inProgress;
			existing.blocked += tRow.blocked;
			existing.done += tRow.done;
			typeAcc.set(key, existing);
		}
		for (const aRow of snap.distributions.assignees) {
			const existing = assigneeAcc.get(aRow.assignee) ?? {
				assignee: aRow.assignee,
				total: 0,
				open: 0,
				ready: 0,
				inProgress: 0,
				blocked: 0,
				done: 0,
			};
			existing.total += aRow.total;
			existing.open += aRow.open;
			existing.ready += aRow.ready;
			existing.inProgress += aRow.inProgress;
			existing.blocked += aRow.blocked;
			existing.done += aRow.done;
			assigneeAcc.set(aRow.assignee, existing);
		}
		for (const lRow of snap.distributions.labels) {
			const existing = labelAcc.get(lRow.label) ?? { label: lRow.label, total: 0, open: 0, done: 0 };
			existing.total += lRow.total;
			existing.open += lRow.open;
			existing.done += lRow.done;
			labelAcc.set(lRow.label, existing);
		}
		for (const hRow of snap.rigor.codeHotspots) {
			const scopedPath = snap.scope.id === "." ? hRow.path : `${snap.scope.id}:${hRow.path}`;
			hotspotAcc.set(scopedPath, { ...hRow, path: scopedPath });
		}
	}

	// Merge weekly & daily trend series across projects aligned by calendar key
	const bucketGranularity: "day" | "week" =
		contributingSnapshots[0]?.trends.bucketGranularity ?? (windowDays !== null && windowDays <= 21 ? "day" : "week");
	const weekKeyMap = new Map<string, string>();
	const perSnapWeekly = contributingSnapshots.map((snap) => {
		const map = new Map<string, WeeklyTrendPoint>();
		for (const pt of snap.trends.weeklySeries) {
			weekKeyMap.set(pt.weekStart, pt.label);
			map.set(pt.weekStart, pt);
		}
		return map;
	});
	const sortedWeekKeys = [...weekKeyMap.keys()].sort().slice(-52);
	const mergedWeekly: WeeklyTrendPoint[] = sortedWeekKeys.map((weekStart) => {
		const created = perSnapWeekly.reduce((s, m) => s + (m.get(weekStart)?.created ?? 0), 0);
		const completed = perSnapWeekly.reduce((s, m) => s + (m.get(weekStart)?.completed ?? 0), 0);
		const bugsCreated = perSnapWeekly.reduce((s, m) => s + (m.get(weekStart)?.bugsCreated ?? 0), 0);
		const bugsCompleted = perSnapWeekly.reduce((s, m) => s + (m.get(weekStart)?.bugsCompleted ?? 0), 0);
		return {
			weekStart,
			label: weekKeyMap.get(weekStart) ?? weekStart.slice(5),
			created,
			completed,
			netDelta: created - completed,
			cumulativeOpen: 0,
			bugsCreated,
			bugsCompleted,
		};
	});
	const liveReadyTotal = contributingSnapshots.reduce((s, snap) => s + snap.summary.readyCount, 0);
	const liveInProgressTotal = contributingSnapshots.reduce((s, snap) => s + snap.summary.inProgressCount, 0);
	const liveBlockedTotal = contributingSnapshots.reduce((s, snap) => s + snap.summary.blockedCount, 0);
	const liveOpenTotal = Math.max(openTasks, liveReadyTotal + liveInProgressTotal + liveBlockedTotal);
	let runningOpen = liveOpenTotal;
	for (let i = mergedWeekly.length - 1; i >= 0; i--) {
		const wb = mergedWeekly[i];
		if (!wb) continue;
		wb.cumulativeOpen = Math.max(0, runningOpen);
		runningOpen -= wb.netDelta;
	}

	const dayKeys = new Set<string>();
	const perSnapDaily = contributingSnapshots.map((snap) => {
		const map = new Map<string, DailyActivityPoint>();
		for (const pt of snap.trends.dailyActivity) {
			dayKeys.add(pt.date);
			map.set(pt.date, pt);
		}
		return map;
	});
	const sortedDayKeys = [...dayKeys].sort();
	const mergedDaily: DailyActivityPoint[] = sortedDayKeys.map((date) => {
		const created = perSnapDaily.reduce((s, m) => s + (m.get(date)?.created ?? 0), 0);
		const updated = perSnapDaily.reduce((s, m) => s + (m.get(date)?.updated ?? 0), 0);
		const completed = perSnapDaily.reduce((s, m) => s + (m.get(date)?.completed ?? 0), 0);
		const decisionsCount = perSnapDaily.reduce((s, m) => s + (m.get(date)?.decisions ?? 0), 0);
		return {
			date,
			created,
			updated,
			completed,
			decisions: decisionsCount,
			total: created + updated + completed + decisionsCount,
		};
	});

	const createdInWindow = contributingSnapshots.reduce((s, snap) => s + snap.trends.createdInWindow, 0);
	const completedInWindow = contributingSnapshots.reduce((s, snap) => s + snap.trends.completedInWindow, 0);
	const updatedInWindow = contributingSnapshots.reduce((s, snap) => s + snap.trends.updatedInWindow, 0);
	const workspaceEffectiveDays =
		windowDays ?? Math.max(7, ...contributingSnapshots.map((snap) => snap.trends.effectiveDays));
	const avgCompletedPerWeek = Number((completedInWindow / Math.max(1 / 7, workspaceEffectiveDays / 7)).toFixed(1));

	// Build recursive portfolio nodes (rolling up subtrees for intermediate domain superprojects)
	const archetypeCounts: Record<ProjectArchetype, number> = {
		healthy: 0,
		starved: 0,
		jammed: 0,
		dormant: 0,
		complete: 0,
		empty: 0,
	};

	const portfolioNodes: WorkspacePortfolioNode[] = scopedNodes
		.filter((node) => node.id !== input.scopeId)
		.map((node) => {
			const lineage = relativeLineageLabel(node, input.scopeId, byId);
			if (node.error) {
				return {
					id: node.id,
					name: node.name ?? node.id,
					lineage,
					path: node.path,
					relativePath: node.relativePath ?? node.path,
					treePath: node.treePath ?? node.id,
					parentId: node.parentId,
					isSuperproject: Boolean(node.isSuperproject),
					hasOwnRecords: Boolean(node.hasOwnRecords),
					repoCount: 0,
					archetype: "empty",
					frictionScore: 0,
					totalTasks: 0,
					openTasks: 0,
					completedTasks: 0,
					completionPercentage: 0,
					stages: sumStageBreakdowns([]),
					waitingCount: 0,
					openQuestionsCount: 0,
					proposedDecisionsCount: 0,
					draftCount: 0,
					openBugCount: 0,
					stalledWipCount: 0,
					overdueCount: 0,
					createdInWindow: 0,
					completedInWindow: 0,
					medianLeadTimeDays: 0,
					activeWipMedianDays: 0,
					weeklyCompletedSeries: [],
					error: node.error,
				};
			}

			const subtreeNodes = node.isSuperproject ? subtreeProjectsOfScope(input.nodes, node.id) : [node];
			const subtreeSnaps = subtreeNodes
				.filter((n) => !n.isSuperproject || n.hasOwnRecords)
				.map((n) => perNodeSnapshots.get(n.id))
				.filter((s): s is StatisticsSnapshot => s !== undefined);
			// Include domain's own records (such as proposed decisions) in waiting counts
			const domainSelfSnap = perNodeSnapshots.get(node.id);
			const waitingSourceSnaps =
				domainSelfSnap && !subtreeSnaps.includes(domainSelfSnap) ? [domainSelfSnap, ...subtreeSnaps] : subtreeSnaps;

			const nodeStages = sumStageBreakdowns(subtreeSnaps.map((s) => s.distributions.stages));
			const nodeTotal = subtreeSnaps.reduce((s, snap) => s + snap.summary.totalTasks, 0);
			const nodeDone = nodeStages.done;
			const nodeOpen = Math.max(0, nodeTotal - nodeDone);
			const nodePct = nodeTotal > 0 ? Math.round((nodeDone / nodeTotal) * 100) : 0;
			const nodeReady = subtreeSnaps.reduce((s, snap) => s + snap.summary.readyCount, 0);
			const nodeInProgress = subtreeSnaps.reduce((s, snap) => s + snap.summary.inProgressCount, 0);
			const nodeQuestions = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.openQuestionsCount, 0);
			const nodeDecisions = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.proposedDecisionsCount, 0);
			const nodeDrafts = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.draftCount, 0);
			const nodeWaiting = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.total, 0);
			const nodeStalled = subtreeSnaps.reduce((s, snap) => s + snap.summary.stalledWipCount, 0);
			const nodeBlocked = subtreeSnaps.reduce((s, snap) => s + snap.summary.blockedCount, 0);
			const nodeCreated = subtreeSnaps.reduce((s, snap) => s + snap.trends.createdInWindow, 0);
			const nodeCompleted = subtreeSnaps.reduce((s, snap) => s + snap.trends.completedInWindow, 0);
			const nodeUpdated = subtreeSnaps.reduce((s, snap) => s + snap.trends.updatedInWindow, 0);
			const nodeLiveOpen = Math.max(nodeOpen, nodeReady + nodeInProgress + nodeBlocked);
			const nodeLiveTotal = Math.max(nodeTotal, nodeLiveOpen + nodeDone);

			const { archetype, frictionScore } = classifyProjectArchetype({
				totalTasks: nodeLiveTotal,
				openTasks: nodeLiveOpen,
				readyCount: nodeReady,
				inProgressCount: nodeInProgress,
				blockedCount: nodeBlocked,
				stalledWipCount: nodeStalled,
				openQuestionsCount: nodeQuestions,
				createdLast30d: nodeCreated,
				completedLast30d: nodeCompleted,
				updatedLast30d: nodeUpdated,
			});

			if (!node.isSuperproject) {
				archetypeCounts[archetype] = (archetypeCounts[archetype] ?? 0) + 1;
			}

			const leadDist = recoverAgesFromDistribution(subtreeSnaps, "leadTime");
			const wipDist = recoverAgesFromDistribution(subtreeSnaps, "activeWipAge");
			const sparkKeys = sortedWeekKeys.slice(-8);
			const weeklyCompletedSeries = sparkKeys.map((wk) =>
				subtreeSnaps.reduce((s, snap) => {
					const pt = snap.trends.weeklySeries.find((w) => w.weekStart === wk);
					return s + (pt?.completed ?? 0);
				}, 0),
			);

			return {
				id: node.id,
				name: node.name ?? node.id,
				lineage,
				path: node.path,
				relativePath: node.relativePath ?? node.path,
				treePath: node.treePath ?? node.id,
				parentId: node.parentId,
				isSuperproject: Boolean(node.isSuperproject),
				hasOwnRecords: Boolean(node.hasOwnRecords),
				repoCount: node.isSuperproject ? countLeafReposInSubtree(input.nodes, node.id) : 1,
				archetype,
				frictionScore,
				totalTasks: nodeTotal,
				openTasks: nodeOpen,
				completedTasks: nodeDone,
				completionPercentage: nodePct,
				stages: nodeStages,
				waitingCount: nodeWaiting,
				openQuestionsCount: nodeQuestions,
				proposedDecisionsCount: nodeDecisions,
				draftCount: nodeDrafts,
				openBugCount: subtreeSnaps.reduce((s, snap) => s + snap.summary.openBugCount, 0),
				stalledWipCount: nodeStalled,
				overdueCount: subtreeSnaps.reduce((s, snap) => s + snap.summary.overdueCount, 0),
				createdInWindow: nodeCreated,
				completedInWindow: nodeCompleted,
				medianLeadTimeDays: leadDist.medianDays,
				activeWipMedianDays: wipDist.medianDays,
				weeklyCompletedSeries,
			};
		});

	// Combine waiting, bottlenecks, rigor, delivery, and records across all unique scopes in the subtree
	const allUniqueRecordSnaps: StatisticsSnapshot[] = [];
	if (rootOwnSnapshot) allUniqueRecordSnaps.push(rootOwnSnapshot);
	for (const node of scopedNodes) {
		const snap = perNodeSnapshots.get(node.id);
		if (snap) allUniqueRecordSnaps.push(snap);
	}

	const allUnblockers = contributingSnapshots
		.flatMap((s) => s.bottlenecks.unblockers.items)
		.sort((a, b) => b.transitiveDependentsCount - a.transitiveDependentsCount || Number(b.isReady) - Number(a.isReady));
	const allBlocked = contributingSnapshots
		.flatMap((s) => s.bottlenecks.blockedTasks.items)
		.sort((a, b) => b.ageDays - a.ageDays);
	const allStalled = contributingSnapshots
		.flatMap((s) => s.bottlenecks.stalledWipTasks.items)
		.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate);
	const allStale = contributingSnapshots
		.flatMap((s) => s.bottlenecks.staleBacklogTasks.items)
		.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate);
	const allOverdue = contributingSnapshots
		.flatMap((s) => s.bottlenecks.overdueTasks.items)
		.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
	const allDueSoon = contributingSnapshots
		.flatMap((s) => s.bottlenecks.dueSoonTasks.items)
		.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));

	const allQuestions = contributingSnapshots
		.flatMap((s) => s.waiting.questions)
		.sort((a, b) => b.downstreamBlockedCount - a.downstreamBlockedCount || b.waitingDays - a.waitingDays);
	const allProposedDecisions = allUniqueRecordSnaps
		.flatMap((s) => s.waiting.decisions)
		.sort((a, b) => b.waitingDays - a.waitingDays);
	const allDrafts = contributingSnapshots.flatMap((s) => s.waiting.drafts).sort((a, b) => b.ageDays - a.ageDays);

	const acChecked = contributingSnapshots.reduce((s, snap) => s + snap.rigor.acceptanceCriteria.checked, 0);
	const acTotal = contributingSnapshots.reduce((s, snap) => s + snap.rigor.acceptanceCriteria.total, 0);
	const dodChecked = contributingSnapshots.reduce((s, snap) => s + snap.rigor.definitionOfDone.checked, 0);
	const dodTotal = contributingSnapshots.reduce((s, snap) => s + snap.rigor.definitionOfDone.total, 0);
	const unplanned = contributingSnapshots.flatMap((s) => s.rigor.unplannedInProgressTasks.items);
	const hotspots = [...hotspotAcc.values()].sort(
		(a, b) => b.activeInProgressCount - a.activeInProgressCount || b.openTaskCount - a.openTaskCount,
	);

	const docsByLabel: Record<string, number> = {};
	const canonicalDocLabel = new Map<string, string>();
	const decsByStatus: Record<string, number> = {};
	for (const snap of allUniqueRecordSnaps) {
		for (const [label, c] of Object.entries(snap.records.documents.byLabel)) {
			const lower = label.toLowerCase();
			let key = canonicalDocLabel.get(lower);
			if (!key) {
				key = label;
				canonicalDocLabel.set(lower, key);
			}
			docsByLabel[key] = (docsByLabel[key] ?? 0) + c;
		}
		for (const [st, c] of Object.entries(snap.records.decisions.byStatus)) {
			decsByStatus[st] = (decsByStatus[st] ?? 0) + c;
		}
	}

	const waitingTotal = allQuestions.length + allProposedDecisions.length + allDrafts.length;
	const leafProjectCount =
		scopedNodes.filter((n) => !n.isSuperproject && !n.error).length || contributingSnapshots.length;

	return {
		schemaVersion: 2,
		scope: {
			kind: "workspace",
			id: input.scopeId ?? ".",
			name: input.scopeName,
			path: input.scopePath,
			projectCount: leafProjectCount,
			statuses: ["To Do", "In Progress", "Done"],
			priorities: Object.keys(mergedPriorities),
			types: [...typeAcc.values()].map((t) => t.type),
			windowDays,
			generatedAt: now.toISOString(),
		},
		summary: {
			totalTasks,
			openTasks,
			completedTasks,
			boardDoneCount: stages.boardDone,
			archivedDoneCount: stages.archivedDone,
			archivedCancelledCount: contributingSnapshots.reduce((s, snap) => s + snap.summary.archivedCancelledCount, 0),
			completionPercentage,
			draftCount: stages.draft,
			readyCount: liveReadyTotal,
			unassignedReadyCount: contributingSnapshots.reduce((s, snap) => s + snap.summary.unassignedReadyCount, 0),
			inProgressCount: liveInProgressTotal,
			blockedCount: allBlocked.length,
			stalledWipCount: allStalled.length,
			staleBacklogCount: allStale.length,
			overdueCount: allOverdue.length,
			dueSoonCount: allDueSoon.length,
			openBugCount: contributingSnapshots.reduce((s, snap) => s + snap.summary.openBugCount, 0),
			waitingOnHumanCount: waitingTotal,
		},
		waiting: {
			total: waitingTotal,
			openQuestionsCount: contributingSnapshots.reduce((s, snap) => s + snap.waiting.openQuestionsCount, 0),
			tasksWithQuestionsCount: allQuestions.length,
			downstreamBlockedByQuestionsCount: contributingSnapshots.reduce(
				(s, snap) => s + snap.waiting.downstreamBlockedByQuestionsCount,
				0,
			),
			proposedDecisionsCount: allProposedDecisions.length,
			draftCount: allDrafts.length,
			oldestQuestionDays: allQuestions.reduce((m, q) => Math.max(m, q.waitingDays), 0),
			oldestDraftDays: allDrafts.reduce((m, d) => Math.max(m, d.ageDays), 0),
			questions: allQuestions,
			decisions: allProposedDecisions,
			drafts: allDrafts,
		},
		trends: {
			windowDays,
			effectiveDays: workspaceEffectiveDays,
			bucketGranularity,
			createdInWindow,
			completedInWindow,
			updatedInWindow,
			netDelta: createdInWindow - completedInWindow,
			flowRatio: createdInWindow > 0 ? Number((completedInWindow / createdInWindow).toFixed(2)) : null,
			createdLast7d: contributingSnapshots.reduce((s, snap) => s + snap.trends.createdLast7d, 0),
			completedLast7d: contributingSnapshots.reduce((s, snap) => s + snap.trends.completedLast7d, 0),
			updatedLast7d: contributingSnapshots.reduce((s, snap) => s + snap.trends.updatedLast7d, 0),
			avgCompletedPerWeek,
			estimatedWipWeeks:
				avgCompletedPerWeek > 0 ? Number((liveInProgressTotal / avgCompletedPerWeek).toFixed(1)) : null,
			weeklySeries: mergedWeekly,
			dailyActivity: mergedDaily,
		},
		timings: {
			leadTime: recoverAgesFromDistribution(contributingSnapshots, "leadTime"),
			activeWipAge: recoverAgesFromDistribution(contributingSnapshots, "activeWipAge"),
			backlogAge: recoverAgesFromDistribution(contributingSnapshots, "backlogAge"),
		},
		bottlenecks: {
			unblockers: { total: allUnblockers.length, items: allUnblockers },
			blockedTasks: { total: allBlocked.length, items: allBlocked },
			stalledWipTasks: { total: allStalled.length, items: allStalled },
			staleBacklogTasks: { total: allStale.length, items: allStale },
			overdueTasks: { total: allOverdue.length, items: allOverdue },
			dueSoonTasks: { total: allDueSoon.length, items: allDueSoon },
		},
		distributions: {
			stages,
			statusOrder: ["To Do", "In Progress", "Done"],
			statusCounts: mergedStatuses,
			priorityOrder: Object.keys(mergedPriorities),
			priorityCounts: mergedPriorities,
			noPriorityCount,
			statusByPriority: [...priorityRowAcc.values()].filter((r) => r.total > 0),
			types: [...typeAcc.values()].sort((a, b) => b.total - a.total),
			assignees: [...assigneeAcc.values()].sort((a, b) => b.open - a.open || b.total - a.total),
			labels: [...labelAcc.values()].sort((a, b) => b.open - a.open || b.total - a.total),
		},
		delivery: {
			milestones: contributingSnapshots.flatMap((s) => s.delivery.milestones),
			unassignedMilestoneOpenCount: contributingSnapshots.reduce(
				(s, snap) => s + snap.delivery.unassignedMilestoneOpenCount,
				0,
			),
			epics: contributingSnapshots.flatMap((s) => s.delivery.epics).sort((a, b) => b.totalSubtasks - a.totalSubtasks),
		},
		rigor: {
			acceptanceCriteria: {
				checked: acChecked,
				total: acTotal,
				percentage: acTotal > 0 ? Math.round((acChecked / acTotal) * 100) : 0,
				tasksWithItems: contributingSnapshots.reduce((s, snap) => s + snap.rigor.acceptanceCriteria.tasksWithItems, 0),
				tasksMissingItems: contributingSnapshots.reduce(
					(s, snap) => s + snap.rigor.acceptanceCriteria.tasksMissingItems,
					0,
				),
			},
			definitionOfDone: {
				checked: dodChecked,
				total: dodTotal,
				percentage: dodTotal > 0 ? Math.round((dodChecked / dodTotal) * 100) : 0,
				tasksWithItems: contributingSnapshots.reduce((s, snap) => s + snap.rigor.definitionOfDone.tasksWithItems, 0),
				tasksMissingItems: contributingSnapshots.reduce(
					(s, snap) => s + snap.rigor.definitionOfDone.tasksMissingItems,
					0,
				),
			},
			unplannedInProgressTasks: { total: unplanned.length, items: unplanned },
			unscopedOpenCount: contributingSnapshots.reduce((s, snap) => s + snap.rigor.unscopedOpenCount, 0),
			missingSummaryDoneCount: contributingSnapshots.reduce((s, snap) => s + snap.rigor.missingSummaryDoneCount, 0),
			promotedDecisionsCount: allUniqueRecordSnaps.reduce((s, snap) => s + snap.rigor.promotedDecisionsCount, 0),
			activeCollisions: hotspots.filter((h) => h.activeInProgressCount >= 2),
			codeHotspots: hotspots.filter((h) => h.taskCount > 0).slice(0, 20),
		},
		records: {
			documents: {
				total: allUniqueRecordSnaps.reduce((s, snap) => s + snap.records.documents.total, 0),
				active: allUniqueRecordSnaps.reduce((s, snap) => s + snap.records.documents.active, 0),
				archived: allUniqueRecordSnaps.reduce((s, snap) => s + snap.records.documents.archived, 0),
				byLabel: docsByLabel,
			},
			decisions: {
				total: allUniqueRecordSnaps.reduce((s, snap) => s + snap.records.decisions.total, 0),
				active: allUniqueRecordSnaps.reduce((s, snap) => s + snap.records.decisions.active, 0),
				archived: allUniqueRecordSnaps.reduce((s, snap) => s + snap.records.decisions.archived, 0),
				byStatus: decsByStatus,
			},
		},
		portfolio: {
			archetypeCounts,
			nodes: portfolioNodes,
		},
		recentRefs: {
			created: contributingSnapshots
				.flatMap((s) => s.recentRefs.created)
				.sort((a, b) => (parseDateSafe(b.createdDate)?.getTime() ?? 0) - (parseDateSafe(a.createdDate)?.getTime() ?? 0))
				.slice(0, 8),
			updated: contributingSnapshots
				.flatMap((s) => s.recentRefs.updated)
				.sort(
					(a, b) =>
						(parseDateSafe(b.updatedDate ?? b.createdDate)?.getTime() ?? 0) -
						(parseDateSafe(a.updatedDate ?? a.createdDate)?.getTime() ?? 0),
				)
				.slice(0, 8),
		},
		totalTasks,
		completedTasks,
		completionPercentage,
		draftCount: stages.draft,
		noPriorityCount,
		statusCounts: mergedStatuses,
		priorityCounts: mergedPriorities,
		recentActivity: {
			created: contributingSnapshots
				.flatMap((s) => s.recentActivity.created)
				.sort((a, b) => (parseDateSafe(b.createdDate)?.getTime() ?? 0) - (parseDateSafe(a.createdDate)?.getTime() ?? 0))
				.slice(0, 5),
			updated: contributingSnapshots
				.flatMap((s) => s.recentActivity.updated)
				.sort((a, b) => (parseDateSafe(b.updatedDate)?.getTime() ?? 0) - (parseDateSafe(a.updatedDate)?.getTime() ?? 0))
				.slice(0, 5),
		},
		projectHealth: {
			averageTaskAge: recoverAgesFromDistribution(contributingSnapshots, "leadTime").averageDays,
			staleTasks: contributingSnapshots.flatMap((s) => s.projectHealth.staleTasks).slice(0, 5),
			blockedTasks: contributingSnapshots.flatMap((s) => s.projectHealth.blockedTasks).slice(0, 5),
		},
	};
}

export function computeBrowserSnapshotStatistics(options: {
	config: BacklogConfig;
	tasks?: Task[];
	archivedDependencyStatuses?: Array<Pick<Task, "id" | "status">>;
	milestones?: Milestone[];
	docs?: Document[];
	decisions?: Decision[];
	windowDays?: number | null;
}): StatisticsSnapshot {
	const { config, tasks = [], archivedDependencyStatuses = [], milestones = [], docs = [], decisions = [] } = options;
	return computeProjectStatistics({
		projectName: config.projectName || "Project",
		tasks,
		drafts: [],
		statuses: config.statuses,
		priorities: config.priorities,
		types: config.types,
		decisionStatuses: config.decisionStatuses,
		dependencyTasks: [...tasks, ...archivedDependencyStatuses],
		milestones,
		documents: docs,
		decisions,
		windowDays: options.windowDays,
	});
}
