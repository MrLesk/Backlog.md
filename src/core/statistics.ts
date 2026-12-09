import { DEFAULT_DECISION_STATUSES, DEFAULT_STATUSES } from "../constants/index.ts";
import type { BacklogConfig, Decision, Document, Milestone, Task } from "../types/index.ts";
import { getDecisionStatusValues } from "../utils/decision-status.ts";
import { formatPriorityLabel, getPriorityValues, normalizePriorityValue } from "../utils/priority-config.ts";
import {
	createReadinessGraph,
	formatReadinessBlockers,
	getTaskReadiness,
	type ReadinessGraph,
	type TaskReadiness,
} from "../utils/readiness.ts";
import {
	countLeafReposInSubtree,
	relativeLineageLabel,
	type SubprojectTreeNode,
	subtreeProjectsOfScope,
} from "../utils/subproject-tree.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { unansweredQuestions } from "../utils/task-questions.ts";
import type { TaskDependencyRecord } from "../utils/task-record-index.ts";
import { getTaskTypeValues, resolveTaskTypeValue } from "../utils/task-type-config.ts";
import { createStatusResolver, isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import { parseStoredUtcDate } from "../utils/utc-timestamp.ts";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NO_PRIORITY_KEY = "__unprioritized__";
const AGE_BUCKET_LABELS = ["<1d", "1-3d", "4-7d", "8-14d", "15-30d", "30d+"] as const;
export type AgeBucketLabel = (typeof AGE_BUCKET_LABELS)[number];

export const STATISTICS_SECTIONS = ["summary", "actions", "flow", "portfolio"] as const;
export type StatisticsSection = (typeof STATISTICS_SECTIONS)[number];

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
	abandonedDependencies: string[];
	blockerSummary: string;
	needsFeedback: boolean;
	branch?: string;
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
	averageHours: number;
	medianHours: number;
	p85Hours: number;
	maxHours: number;
	valuesHours: number[];
	buckets: AgeBucket[];
}

export interface UnblockerItem extends StatisticsTaskRef {
	immediateReadyCount: number;
	immediateReadyIds: string[];
	directDependentsCount: number;
	transitiveDependentsCount: number;
	dependentIds: string[];
	gatedMilestones: string[];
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

export interface HumanResponseTimeStats {
	answeredCount: number;
	medianHours: number;
	p85Hours: number;
	valuesHours: number[];
}

export interface TrailingPaceStats {
	weeksAnalyzed: number;
	totalCompleted: number;
	avgPerWeek: number;
	medianPerWeek: number;
	minPerWeek: number;
	maxPerWeek: number;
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
	blockedTodo: number;
	blockedInProgress: number;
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

export interface FileCollisionPair {
	taskA: string;
	taskB: string;
	sharedFiles: string[];
	projectId?: string;
}

export interface PredictedCollisionItem {
	readyTask: StatisticsTaskRef;
	activeTaskIds: string[];
	overlappingFiles: string[];
}

export interface ChecklistProgress {
	checked: number;
	total: number;
	percentage: number;
	tasksWithItems: number;
	tasksMissingItems: number;
}

export interface FinishedCoreLoopAssigneeRow {
	assignee: string;
	doneCount: number;
	withPlanCount: number;
	allCheckedCount: number;
	withSummaryCount: number;
	fullLoopCount: number;
	fullLoopPercentage: number;
}

export interface FinishedCoreLoopAudit {
	totalDone: number;
	withAcceptanceCriteria: number;
	withPlan: number;
	allCriteriaChecked: number;
	withFinalSummary: number;
	fullLoopCount: number;
	fullLoopPercentage: number;
	byAssignee: FinishedCoreLoopAssigneeRow[];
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
	archetypeReason: string;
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

export function parseStatisticsSectionsParam(raw: unknown): StatisticsSection[] | null | "invalid" {
	if (raw === undefined || raw === null || raw === "") return null;
	const entries = (Array.isArray(raw) ? raw : [raw])
		.flatMap((item) => String(item).split(","))
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);
	if (entries.length === 0) return null;
	const unique: StatisticsSection[] = [];
	for (const entry of entries) {
		if (!(STATISTICS_SECTIONS as readonly string[]).includes(entry)) return "invalid";
		const cast = entry as StatisticsSection;
		if (!unique.includes(cast)) unique.push(cast);
	}
	return unique;
}

export function formatDurationHoursOrDays(hours: number, days: number): string {
	if (hours < 48) {
		const rounded = hours < 10 ? Number(hours.toFixed(1)) : Math.round(hours);
		return `${rounded}h`;
	}
	return `${days}d`;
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
		contestedIds: string[];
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
		humanResponseTime: HumanResponseTimeStats;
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
		createdLast30d: number;
		completedLast30d: number;
		updatedLast30d: number;
		avgCompletedPerWeek: number;
		trailingPace: TrailingPaceStats;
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
		blockedByWorkCount: number;
		blockedByUnknownCount: number;
		blockedByAbandonedCount: number;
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
		activeWipAcceptanceCriteria: ChecklistProgress;
		activeWipDefinitionOfDone: ChecklistProgress;
		finishedCoreLoopAudit: FinishedCoreLoopAudit;
		unplannedInProgressTasks: RankedTaskGroup<StatisticsTaskRef>;
		unscopedOpenCount: number;
		missingSummaryDoneCount: number;
		promotedDecisionsCount: number;
		readyToCloseParents: StatisticsTaskRef[];
		pruneCandidatesCount: number;
		collisionPairs: FileCollisionPair[];
		predictedCollisions: PredictedCollisionItem[];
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

function diffHoursExact(later: Date, earlier: Date): number {
	return Math.max(0, Number(((later.getTime() - earlier.getTime()) / HOUR_MS).toFixed(2)));
}

function ageBucketOf(days: number): AgeBucketLabel {
	if (days < 1) return "<1d";
	if (days <= 3) return "1-3d";
	if (days <= 7) return "4-7d";
	if (days <= 14) return "8-14d";
	if (days <= 30) return "15-30d";
	return "30d+";
}

function percentileFloat(sortedValues: readonly number[], p: number): number {
	if (sortedValues.length === 0) return 0;
	const idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1));
	return sortedValues[idx] ?? 0;
}

function medianFloat(sortedValues: readonly number[]): number {
	if (sortedValues.length === 0) return 0;
	const mid = Math.floor(sortedValues.length / 2);
	if (sortedValues.length % 2 === 1) return sortedValues[mid] ?? 0;
	return ((sortedValues[mid - 1] ?? 0) + (sortedValues[mid] ?? 0)) / 2;
}

export function buildAgeDistributionFromHours(rawHours: readonly number[]): AgeDistribution {
	const bucketCounts = new Map<AgeBucketLabel, number>(AGE_BUCKET_LABELS.map((label) => [label, 0]));
	if (rawHours.length === 0) {
		return {
			count: 0,
			averageDays: 0,
			medianDays: 0,
			p85Days: 0,
			maxDays: 0,
			averageHours: 0,
			medianHours: 0,
			p85Hours: 0,
			maxHours: 0,
			valuesHours: [],
			buckets: AGE_BUCKET_LABELS.map((label) => ({ label, count: 0 })),
		};
	}
	const sortedHours = [...rawHours].map((v) => Math.max(0, Number(v.toFixed(2)))).sort((a, b) => a - b);
	const sortedDaysFloor = sortedHours.map((h) => Math.floor(h / 24));
	let sumHours = 0;
	let sumDays = 0;
	for (let i = 0; i < sortedHours.length; i++) {
		const h = sortedHours[i] ?? 0;
		const d = sortedDaysFloor[i] ?? 0;
		sumHours += h;
		sumDays += d;
		const bucket = ageBucketOf(d);
		bucketCounts.set(bucket, (bucketCounts.get(bucket) ?? 0) + 1);
	}
	const medHours = Number(medianFloat(sortedHours).toFixed(1));
	const medDays = Math.round(medianFloat(sortedDaysFloor));
	const p85Hours = Number(percentileFloat(sortedHours, 85).toFixed(1));
	const p85Days = Math.round(percentileFloat(sortedDaysFloor, 85));
	const maxHours = Number((sortedHours[sortedHours.length - 1] ?? 0).toFixed(1));
	const maxDays = sortedDaysFloor[sortedDaysFloor.length - 1] ?? 0;

	return {
		count: sortedHours.length,
		averageDays: Math.round(sumDays / sortedHours.length),
		medianDays: medDays,
		p85Days,
		maxDays,
		averageHours: Number((sumHours / sortedHours.length).toFixed(1)),
		medianHours: medHours,
		p85Hours,
		maxHours,
		valuesHours: sortedHours,
		buckets: AGE_BUCKET_LABELS.map((label) => ({ label, count: bucketCounts.get(label) ?? 0 })),
	};
}

export function buildAgeDistribution(valuesDays: readonly number[]): AgeDistribution {
	return buildAgeDistributionFromHours(valuesDays.map((d) => Math.max(0, d) * 24));
}

function buildHumanResponseTime(valuesHours: readonly number[]): HumanResponseTimeStats {
	if (valuesHours.length === 0) {
		return { answeredCount: 0, medianHours: 0, p85Hours: 0, valuesHours: [] };
	}
	const sorted = [...valuesHours].map((v) => Math.max(0, Number(v.toFixed(2)))).sort((a, b) => a - b);
	return {
		answeredCount: sorted.length,
		medianHours: Number(medianFloat(sorted).toFixed(1)),
		p85Hours: Number(percentileFloat(sorted, 85).toFixed(1)),
		valuesHours: sorted,
	};
}

function normalizeExactRepoPath(rawPath: string): string {
	const cleaned = rawPath
		.trim()
		.replaceAll("\\", "/")
		.replace(/^(?:\.\/|\/)+/, "")
		.replace(/\/+/g, "/");
	if (!cleaned || cleaned.includes(" ") || /^[a-z]+:\/\//i.test(cleaned)) return "";
	return cleaned;
}

function normalizeCodeAreaPath(rawPath: string): string {
	const cleaned = normalizeExactRepoPath(rawPath);
	if (!cleaned) return "";
	const parts = cleaned.split("/").filter(Boolean);
	if (parts.length <= 2) return parts.join("/");
	return `${parts[0]}/${parts[1]}`;
}

function recordActiveModifiedFiles(
	activeFilesByPath: Map<string, { taskIds: string[]; bugCount: number }>,
	taskId: string,
	modifiedFiles: readonly string[] | undefined,
	isBug: boolean,
): void {
	for (const rawFile of modifiedFiles ?? []) {
		const exactFile = normalizeExactRepoPath(rawFile);
		if (!exactFile) continue;
		const entry = activeFilesByPath.get(exactFile) ?? { taskIds: [], bugCount: 0 };
		if (!entry.taskIds.includes(taskId)) {
			entry.taskIds.push(taskId);
			if (isBug) entry.bugCount++;
		}
		activeFilesByPath.set(exactFile, entry);
	}
}

function emptyStageBreakdown(draft = 0): StageBreakdown {
	return {
		draft,
		ready: 0,
		blocked: 0,
		blockedTodo: 0,
		blockedInProgress: 0,
		todoOther: 0,
		inProgress: 0,
		done: 0,
		boardDone: 0,
		archivedDone: 0,
	};
}

function emptyChecklistProgress(): ChecklistProgress {
	return {
		checked: 0,
		total: 0,
		percentage: 0,
		tasksWithItems: 0,
		tasksMissingItems: 0,
	};
}

function accumulateChecklist(progress: ChecklistProgress, items: ReadonlyArray<{ checked: boolean }>): void {
	if (items.length === 0) {
		progress.tasksMissingItems++;
		return;
	}
	progress.tasksWithItems++;
	progress.total += items.length;
	for (const item of items) {
		if (item.checked) progress.checked++;
	}
}

function finalizeChecklist(progress: ChecklistProgress): void {
	progress.percentage = progress.total > 0 ? Math.round((progress.checked / progress.total) * 100) : 0;
}

function classifyBlockerDetails(
	readiness: TaskReadiness,
	graph: ReadinessGraph,
): {
	openWorkBlockers: string[];
	abandonedDependencies: string[];
	blockerSummary: string;
} {
	if (!readiness.isBlocked) {
		return { openWorkBlockers: [], abandonedDependencies: [], blockerSummary: "" };
	}
	const openWorkBlockers: string[] = [];
	const abandonedDependencies: string[] = [];
	for (const depId of readiness.blockingDependencies) {
		if (graph.isArchivedRecord(depId)) abandonedDependencies.push(depId);
		else openWorkBlockers.push(depId);
	}
	const baseSummary = formatReadinessBlockers({
		...readiness,
		blockingDependencies: openWorkBlockers,
	});
	const parts: string[] = [];
	if (baseSummary) parts.push(baseSummary);
	if (abandonedDependencies.length > 0) {
		const noun = abandonedDependencies.length === 1 ? "dependency" : "dependencies";
		parts.push(`Abandoned ${noun} ${abandonedDependencies.join(", ")}`);
	}
	return {
		openWorkBlockers,
		abandonedDependencies,
		blockerSummary: parts.join("; "),
	};
}

function makeTaskRef(
	task: Task,
	options: {
		now: Date;
		isReady: boolean;
		isBlocked: boolean;
		blockingDependencies: string[];
		missingDependencies: string[];
		abandonedDependencies: string[];
		blockerSummary: string;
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
		abandonedDependencies: options.abandonedDependencies,
		blockerSummary: options.blockerSummary,
		needsFeedback: unansweredQuestions(task).length > 0,
		...(task.branch ? { branch: task.branch } : {}),
		...(options.projectId ? { projectId: options.projectId } : {}),
		...(options.projectName ? { projectName: options.projectName } : {}),
		...(options.treePath ? { treePath: options.treePath } : {}),
	};
}

function compareTaskRefsDeterministically(
	a: Pick<StatisticsTaskRef, "id" | "projectId">,
	b: Pick<StatisticsTaskRef, "id" | "projectId">,
): number {
	const projCmp = (a.projectId ?? "").localeCompare(b.projectId ?? "");
	if (projCmp !== 0) return projCmp;
	return a.id.localeCompare(b.id, undefined, { numeric: true });
}

function computeTransitiveDependents(
	unfinishedRefsByCanonicalId: ReadonlyMap<string, StatisticsTaskRef>,
	statuses: readonly string[],
): {
	unblockers: UnblockerItem[];
	transitiveMap: Map<string, Set<string>>;
} {
	const directDependents = new Map<string, Set<string>>();
	const immediateDependents = new Map<string, Set<string>>();

	for (const [depCanonical, taskRef] of unfinishedRefsByCanonicalId) {
		const uniqueBlockerKeys = new Set<string>();
		for (const blockerId of taskRef.blockingDependencies) {
			const blockerKey = canonicalTaskId(blockerId);
			if (!unfinishedRefsByCanonicalId.has(blockerKey) || blockerKey === depCanonical) continue;
			uniqueBlockerKeys.add(blockerKey);
			let set = directDependents.get(blockerKey);
			if (!set) {
				set = new Set<string>();
				directDependents.set(blockerKey, set);
			}
			set.add(depCanonical);
		}
		if (
			isInitialStatus(taskRef.status, statuses) &&
			taskRef.missingDependencies.length === 0 &&
			taskRef.abandonedDependencies.length === 0 &&
			uniqueBlockerKeys.size === 1
		) {
			const soleBlocker = [...uniqueBlockerKeys][0];
			if (soleBlocker) {
				let immSet = immediateDependents.get(soleBlocker);
				if (!immSet) {
					immSet = new Set<string>();
					immediateDependents.set(soleBlocker, immSet);
				}
				immSet.add(depCanonical);
			}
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
		const dependentRefs = [...visited]
			.map((key) => unfinishedRefsByCanonicalId.get(key))
			.filter((ref): ref is StatisticsTaskRef => ref !== undefined);
		const dependentIds = dependentRefs
			.map((ref) => ref.id)
			.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
		const immIds = [...(immediateDependents.get(blockerKey) ?? [])]
			.map((key) => unfinishedRefsByCanonicalId.get(key)?.id ?? key)
			.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
		const milestoneSet = new Set<string>();
		if (owner.milestone) milestoneSet.add(owner.milestone);
		for (const depRef of dependentRefs) {
			if (depRef.milestone) milestoneSet.add(depRef.milestone);
		}

		unblockers.push({
			...owner,
			immediateReadyCount: immIds.length,
			immediateReadyIds: immIds,
			directDependentsCount: directSet.size,
			transitiveDependentsCount: visited.size,
			dependentIds,
			gatedMilestones: [...milestoneSet].sort(),
		});
	}

	unblockers.sort(
		(a, b) =>
			b.immediateReadyCount - a.immediateReadyCount ||
			Number(b.isReady) - Number(a.isReady) ||
			b.transitiveDependentsCount - a.transitiveDependentsCount ||
			b.directDependentsCount - a.directDependentsCount ||
			compareTaskRefsDeterministically(a, b),
	);

	return { unblockers, transitiveMap };
}

function computeTrailingEightWeekPace(
	countedTasks: ReadonlyArray<{ task: Task; completed: boolean }>,
	now: Date,
): TrailingPaceStats {
	const currentWeekStart = startOfIsoWeekUtc(now);
	const eightWeekStart = new Date(currentWeekStart.getTime() - 7 * 7 * DAY_MS);
	const weeklyCounts = Array<number>(8).fill(0);
	let earliestMs: number | null = null;

	for (const { task, completed } of countedTasks) {
		const created = parseDateSafe(task.createdDate);
		const updated = parseDateSafe(task.updatedDate);
		if (created && created.getTime() <= now.getTime()) {
			earliestMs = earliestMs === null ? created.getTime() : Math.min(earliestMs, created.getTime());
		}
		if (!completed) continue;
		const completionDate = updated ?? created;
		if (!completionDate || completionDate.getTime() > now.getTime()) continue;
		const weekAligned = startOfIsoWeekUtc(completionDate);
		const idx = Math.floor((weekAligned.getTime() - eightWeekStart.getTime()) / (7 * DAY_MS));
		if (idx >= 0 && idx < 8) {
			weeklyCounts[idx] = (weeklyCounts[idx] ?? 0) + 1;
		}
	}

	const lifespanWeeks =
		earliestMs !== null ? Math.min(8, Math.max(1, Math.ceil((now.getTime() - earliestMs + DAY_MS) / (7 * DAY_MS)))) : 1;
	const activeSlice = weeklyCounts.slice(8 - lifespanWeeks);
	const totalCompleted = activeSlice.reduce((sum, val) => sum + val, 0);
	const sorted = [...activeSlice].sort((a, b) => a - b);

	return {
		weeksAnalyzed: lifespanWeeks,
		totalCompleted,
		avgPerWeek: Number((totalCompleted / lifespanWeeks).toFixed(1)),
		medianPerWeek: Number(medianFloat(sorted).toFixed(1)),
		minPerWeek: sorted[0] ?? 0,
		maxPerWeek: sorted[sorted.length - 1] ?? 0,
	};
}

function isDateWithinBounds(date: Date | null, cutoff: Date | null, now: Date): boolean {
	if (!date) return false;
	if (date.getTime() > now.getTime()) return false;
	return cutoff === null || date.getTime() >= cutoff.getTime();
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
	const todayUtc = startOfUtcDay(now);
	const currentWeekStart = startOfIsoWeekUtc(now);
	const sevenDayCutoff = new Date(now.getTime() - 7 * DAY_MS);
	const thirtyDayCutoff = new Date(now.getTime() - 30 * DAY_MS);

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

	const bucketCount =
		bucketGranularity === "day"
			? Math.max(1, finiteDays ?? 14)
			: finiteDays !== null
				? Math.max(4, Math.ceil(effectiveDays / 7))
				: Math.min(104, Math.max(4, Math.ceil(effectiveDays / 7)));
	const firstBucketStart =
		bucketGranularity === "day"
			? new Date(todayUtc.getTime() - (bucketCount - 1) * DAY_MS)
			: new Date(currentWeekStart.getTime() - (bucketCount - 1) * 7 * DAY_MS);
	const bucketStepMs = bucketGranularity === "day" ? DAY_MS : 7 * DAY_MS;
	const windowCutoff = finiteDays !== null ? new Date(now.getTime() - finiteDays * DAY_MS) : null;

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
	let createdLast30d = 0;
	let completedLast30d = 0;
	let updatedLast30d = 0;

	const bucketIndexOf = (d: Date): number => {
		const aligned = bucketGranularity === "day" ? startOfUtcDay(d) : startOfIsoWeekUtc(d);
		return Math.floor((aligned.getTime() - firstBucketStart.getTime()) / bucketStepMs);
	};

	for (const { task, completed, isBug } of countedTasks) {
		const createdDate = parseDateSafe(task.createdDate);
		const updatedDate = parseDateSafe(task.updatedDate);
		const completionDate = completed ? (updatedDate ?? createdDate) : null;

		if (createdDate && createdDate.getTime() <= now.getTime()) {
			if (isDateWithinBounds(createdDate, windowCutoff, now)) createdInWindow++;
			if (createdDate >= sevenDayCutoff) createdLast7d++;
			if (createdDate >= thirtyDayCutoff) createdLast30d++;
			const dayPt = dailyMap.get(toUtcDayKey(createdDate));
			if (dayPt) {
				dayPt.created++;
				dayPt.total++;
			}
			const wb = weekBuckets[bucketIndexOf(createdDate)];
			if (wb) {
				wb.created++;
				if (isBug) wb.bugsCreated++;
			}
		}

		if (updatedDate && updatedDate.getTime() <= now.getTime()) {
			if (isDateWithinBounds(updatedDate, windowCutoff, now)) updatedInWindow++;
			if (updatedDate >= sevenDayCutoff) updatedLast7d++;
			if (updatedDate >= thirtyDayCutoff) updatedLast30d++;
			if (!completed) {
				const dayPt = dailyMap.get(toUtcDayKey(updatedDate));
				if (dayPt) {
					dayPt.updated++;
					dayPt.total++;
				}
			}
		}

		for (const comment of task.comments ?? []) {
			const cDate = parseDateSafe(comment.createdDate);
			const dayPt = cDate && cDate.getTime() <= now.getTime() ? dailyMap.get(toUtcDayKey(cDate)) : undefined;
			if (dayPt) {
				dayPt.updated++;
				dayPt.total++;
			}
		}
		for (const q of task.questions ?? []) {
			const qDate = parseDateSafe(q.createdDate);
			const qDay = qDate && qDate.getTime() <= now.getTime() ? dailyMap.get(toUtcDayKey(qDate)) : undefined;
			if (qDay) {
				qDay.updated++;
				qDay.total++;
			}
			const aDate = parseDateSafe(q.answer?.createdDate);
			const aDay = aDate && aDate.getTime() <= now.getTime() ? dailyMap.get(toUtcDayKey(aDate)) : undefined;
			if (aDay) {
				aDay.updated++;
				aDay.total++;
			}
		}

		if (completionDate && completionDate.getTime() <= now.getTime()) {
			if (isDateWithinBounds(completionDate, windowCutoff, now)) completedInWindow++;
			if (completionDate >= sevenDayCutoff) completedLast7d++;
			if (completionDate >= thirtyDayCutoff) completedLast30d++;
			const dayPt = dailyMap.get(toUtcDayKey(completionDate));
			if (dayPt) {
				dayPt.completed++;
				dayPt.total++;
			}
			const wb = weekBuckets[bucketIndexOf(completionDate)];
			if (wb) {
				wb.completed++;
				if (isBug) wb.bugsCompleted++;
			}
		}
	}

	for (const decision of decisions) {
		const decDate = parseDateSafe(decision.updatedDate || decision.date);
		if (!decDate || decDate.getTime() > now.getTime()) continue;
		const dayPt = dailyMap.get(toUtcDayKey(decDate));
		if (dayPt) {
			dayPt.decisions++;
			dayPt.total++;
		}
	}

	for (const wb of weekBuckets) {
		wb.netDelta = wb.created - wb.completed;
	}

	let runningOpen = currentOpenCount;
	for (let i = weekBuckets.length - 1; i >= 0; i--) {
		const wb = weekBuckets[i];
		if (!wb) continue;
		wb.cumulativeOpen = Math.max(0, runningOpen);
		runningOpen -= wb.netDelta;
	}

	const avgCompletedPerWeek = Number((completedInWindow / Math.max(1 / 7, effectiveDays / 7)).toFixed(1));
	const flowRatio = createdInWindow > 0 ? Number((completedInWindow / createdInWindow).toFixed(2)) : null;
	const trailingPace = computeTrailingEightWeekPace(countedTasks, now);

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
		createdLast30d,
		completedLast30d,
		updatedLast30d,
		avgCompletedPerWeek,
		trailingPace,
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
	tasksWithQuestionsCount?: number;
	createdLast30d: number;
	completedLast30d: number;
	updatedLast30d: number;
}): { archetype: ProjectArchetype; archetypeReason: string; frictionScore: number } {
	if (metrics.totalTasks === 0) {
		return { archetype: "empty", archetypeReason: "No tasks recorded", frictionScore: 0 };
	}
	if (metrics.openTasks === 0) {
		return { archetype: "complete", archetypeReason: "All tasks completed", frictionScore: 0 };
	}

	const blockedRatio = metrics.blockedCount / metrics.openTasks;
	const stalledRatio = metrics.inProgressCount > 0 ? metrics.stalledWipCount / metrics.inProgressCount : 0;
	const questionedTasks = metrics.tasksWithQuestionsCount ?? metrics.openQuestionsCount;
	const questionRatio = questionedTasks / metrics.openTasks;
	const stalledPenalty = Math.round(Math.min(35, stalledRatio * 35));
	const questionPenalty = Math.round(Math.min(25, questionRatio * 40));
	const blockedPenalty = Math.round(blockedRatio * 40);
	const frictionScore = Math.min(100, blockedPenalty + stalledPenalty + questionPenalty);

	const deadlocked = metrics.inProgressCount === 0 && metrics.readyCount === 0 && metrics.blockedCount > 0;
	if (deadlocked) {
		return {
			archetype: "jammed",
			archetypeReason: `${metrics.blockedCount} blocked with 0 ready or active`,
			frictionScore: Math.max(frictionScore, 60),
		};
	}
	if (metrics.blockedCount >= 3 && blockedRatio >= 0.45) {
		return {
			archetype: "jammed",
			archetypeReason: `${metrics.blockedCount}/${metrics.openTasks} open tasks blocked`,
			frictionScore: Math.max(frictionScore, 50),
		};
	}
	if (metrics.stalledWipCount >= 2 && stalledRatio >= 0.5) {
		return {
			archetype: "jammed",
			archetypeReason: `${metrics.stalledWipCount}/${metrics.inProgressCount} active tasks idle >14d`,
			frictionScore: Math.max(frictionScore, 45),
		};
	}
	if (questionedTasks >= 2 && questionRatio >= 0.25) {
		return {
			archetype: "jammed",
			archetypeReason: `${questionedTasks}/${metrics.openTasks} open tasks awaiting answers`,
			frictionScore: Math.max(frictionScore, 45),
		};
	}
	if (metrics.readyCount === 0) {
		return {
			archetype: "starved",
			archetypeReason: "0 ready tasks to pick up next",
			frictionScore: Math.max(frictionScore, 25),
		};
	}
	if (metrics.createdLast30d === 0 && metrics.completedLast30d === 0 && metrics.updatedLast30d === 0) {
		return {
			archetype: "dormant",
			archetypeReason: "No task activity in last 30 days",
			frictionScore: Math.max(frictionScore, 20),
		};
	}
	return {
		archetype: "healthy",
		archetypeReason: `${metrics.readyCount} ready, ${metrics.inProgressCount} active`,
		frictionScore,
	};
}

function buildCollisionOutputs(
	activeFilesByPath: ReadonlyMap<string, { taskIds: string[]; bugCount: number }>,
	readyTaskRefsWithRefs: ReadonlyArray<{ ref: StatisticsTaskRef; references: readonly string[] }>,
	projectId?: string,
): {
	activeCollisions: CodeHotspotRow[];
	collisionPairs: FileCollisionPair[];
	predictedCollisions: PredictedCollisionItem[];
} {
	const activeCollisions: CodeHotspotRow[] = [];
	const pairMap = new Map<string, { taskA: string; taskB: string; sharedFiles: Set<string> }>();

	for (const [filePath, entry] of activeFilesByPath) {
		if (entry.taskIds.length < 2) continue;
		const sortedIds = [...new Set(entry.taskIds)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
		if (sortedIds.length < 2) continue;
		activeCollisions.push({
			path: filePath,
			taskCount: sortedIds.length,
			openTaskCount: sortedIds.length,
			activeInProgressCount: sortedIds.length,
			bugCount: entry.bugCount,
			activeTaskIds: sortedIds,
		});
		for (let i = 0; i < sortedIds.length; i++) {
			for (let j = i + 1; j < sortedIds.length; j++) {
				const taskA = sortedIds[i] as string;
				const taskB = sortedIds[j] as string;
				const key = `${taskA}::${taskB}`;
				let pair = pairMap.get(key);
				if (!pair) {
					pair = { taskA, taskB, sharedFiles: new Set<string>() };
					pairMap.set(key, pair);
				}
				pair.sharedFiles.add(filePath);
			}
		}
	}

	activeCollisions.sort((a, b) => b.activeInProgressCount - a.activeInProgressCount || a.path.localeCompare(b.path));
	const collisionPairs: FileCollisionPair[] = [...pairMap.values()]
		.map((p) => ({
			taskA: p.taskA,
			taskB: p.taskB,
			sharedFiles: [...p.sharedFiles].sort(),
			...(projectId ? { projectId } : {}),
		}))
		.sort((a, b) => b.sharedFiles.length - a.sharedFiles.length || a.taskA.localeCompare(b.taskA));

	const predictedCollisions: PredictedCollisionItem[] = [];
	for (const { ref, references } of readyTaskRefsWithRefs) {
		const overlappingFiles: string[] = [];
		const activeIds = new Set<string>();
		for (const rawRef of references) {
			const normRef = normalizeExactRepoPath(rawRef);
			if (!normRef) continue;
			const activeHit = activeFilesByPath.get(normRef);
			if (!activeHit || activeHit.taskIds.length === 0) continue;
			if (!overlappingFiles.includes(normRef)) overlappingFiles.push(normRef);
			for (const id of activeHit.taskIds) activeIds.add(id);
		}
		if (overlappingFiles.length > 0) {
			predictedCollisions.push({
				readyTask: ref,
				activeTaskIds: [...activeIds].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
				overlappingFiles: overlappingFiles.sort(),
			});
		}
	}
	predictedCollisions.sort((a, b) => b.overlappingFiles.length - a.overlappingFiles.length);

	return { activeCollisions, collisionPairs, predictedCollisions };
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
					return isDateWithinBounds(created, windowCutoff, now) || isDateWithinBounds(updated, windowCutoff, now);
				});
	const documents = input.documents ?? [];
	const decisions = input.decisions ?? [];
	const milestones = input.milestones ?? [];

	// Detect contested IDs from both external caller index and duplicate IDs inside input.tasks
	const seenIdCounts = new Map<string, number>();
	for (const t of input.tasks) {
		const cid = canonicalTaskId(t.id);
		seenIdCounts.set(cid, (seenIdCounts.get(cid) ?? 0) + 1);
	}
	const contestedSet = new Set<string>();
	for (const id of input.ambiguousIds ?? []) contestedSet.add(canonicalTaskId(id));
	for (const [cid, count] of seenIdCounts) {
		if (count > 1) contestedSet.add(cid);
	}
	const contestedIds = [...contestedSet].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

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
		ambiguousIds: contestedSet,
	});

	const statusCountsMap = new Map<string, number>(statuses.map((s) => [s, 0]));
	const priorityCountsMap = new Map<string, number>(priorities.map((p) => [p, 0]));
	let noPriorityCount = 0;

	const liveStages = emptyStageBreakdown(drafts.length);
	const windowStages = emptyStageBreakdown(inWindowDrafts.length);

	let archivedCancelledCount = 0;
	let unassignedReadyCount = 0;
	let openBugCount = 0;
	let unscopedOpenCount = 0;
	let missingSummaryDoneCount = 0;
	let unassignedMilestoneOpenCount = 0;
	let pruneCandidatesCount = 0;
	let blockedByWorkCount = 0;
	let blockedByUnknownCount = 0;
	let blockedByAbandonedCount = 0;

	const acProgress = emptyChecklistProgress();
	const dodProgress = emptyChecklistProgress();
	const activeWipAcProgress = emptyChecklistProgress();
	const activeWipDodProgress = emptyChecklistProgress();

	let finishedTotalDone = 0;
	let finishedWithAc = 0;
	let finishedWithPlan = 0;
	let finishedAllChecked = 0;
	let finishedWithSummary = 0;
	let finishedFullLoop = 0;
	const finishedByAssignee = new Map<
		string,
		{
			assignee: string;
			doneCount: number;
			withPlanCount: number;
			allCheckedCount: number;
			withSummaryCount: number;
			fullLoopCount: number;
		}
	>();

	const leadTimeHours: number[] = [];
	const activeWipAgeHours: number[] = [];
	const backlogAgeHours: number[] = [];
	const responseTimeHours: number[] = [];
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
	const activeFilesByPath = new Map<string, { taskIds: string[]; bugCount: number }>();
	const readyTaskRefsWithRefs: Array<{ ref: StatisticsTaskRef; references: readonly string[] }> = [];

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
		priority: NO_PRIORITY_KEY,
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
	const refsByCanonical = new Map<string, StatisticsTaskRef>();

	for (const task of input.tasks) {
		for (const q of task.questions ?? []) {
			if (!q.answer?.createdDate) continue;
			const asked = parseDateSafe(q.createdDate);
			const answered = parseDateSafe(q.answer.createdDate);
			if (asked && answered && answered.getTime() >= asked.getTime()) {
				responseTimeHours.push(diffHoursExact(answered, asked));
			}
		}

		if (!task.status) continue;
		const completed = isTerminalStatus(task.status, statuses);
		if (task.source === "archived" && !completed) {
			archivedCancelledCount++;
			continue;
		}

		const cid = canonicalTaskId(task.id);
		const isContested = contestedSet.has(cid);
		if (!isContested) tasksByCanonical.set(cid, task);

		const resolvedStatus = resolveStatus(task.status);
		const createdDate = parseDateSafe(task.createdDate);
		const updatedDate = parseDateSafe(task.updatedDate);
		const completionDate = completed ? (updatedDate ?? createdDate) : null;
		const isTaskInWindow =
			windowCutoff === null ||
			isDateWithinBounds(createdDate, windowCutoff, now) ||
			isDateWithinBounds(updatedDate, windowCutoff, now) ||
			isDateWithinBounds(completionDate, windowCutoff, now);
		const isCompletedInWindow =
			completed && (windowCutoff === null || isDateWithinBounds(completionDate, windowCutoff, now));

		if (isTaskInWindow) {
			statusCountsMap.set(resolvedStatus, (statusCountsMap.get(resolvedStatus) ?? 0) + 1);
		}

		const initial = !completed && isInitialStatus(task.status, statuses);
		const inProgress = !completed && !initial;
		const readiness: TaskReadiness =
			task.source === "archived" || completed
				? { isReady: false, isBlocked: false, blockingDependencies: [], missingDependencies: [] }
				: getTaskReadiness(task, graph);
		const blockerDetails = classifyBlockerDetails(readiness, graph);
		const isBlocked = readiness.isBlocked;
		const isReady = !completed && !isContested && readiness.isReady && task.source !== "archived";

		const canonicalType = resolveTaskTypeValue(task.type, types) ?? (task.type?.trim() || null);
		const isBug = (canonicalType ?? "").toLowerCase() === "bug";

		const ref = makeTaskRef(task, {
			now,
			isReady,
			isBlocked,
			blockingDependencies: readiness.blockingDependencies,
			missingDependencies: readiness.missingDependencies,
			abandonedDependencies: blockerDetails.abandonedDependencies,
			blockerSummary: blockerDetails.blockerSummary,
			resolvedType: canonicalType,
			projectId: input.projectId,
			projectName: input.projectName,
			treePath: input.treePath,
		});
		if (!isContested) refsByCanonical.set(cid, ref);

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
			const hasSummary = Boolean(task.finalSummary?.trim() || task.implementationNotes?.trim());
			if (!hasSummary) {
				missingSummaryDoneCount++;
			}
			if (isCompletedInWindow) {
				const acItems = task.acceptanceCriteriaItems ?? [];
				const dodItems = task.definitionOfDoneItems ?? [];
				const hasAc = acItems.length > 0;
				const hasPlan = Boolean(task.implementationPlan?.trim());
				const allChecked =
					(acItems.length > 0 || dodItems.length > 0) &&
					acItems.every((i) => i.checked) &&
					dodItems.every((i) => i.checked);
				const fullLoop = hasAc && hasPlan && allChecked && hasSummary;
				finishedTotalDone++;
				if (hasAc) finishedWithAc++;
				if (hasPlan) finishedWithPlan++;
				if (allChecked) finishedAllChecked++;
				if (hasSummary) finishedWithSummary++;
				if (fullLoop) finishedFullLoop++;

				const owners = task.assignee?.length ? task.assignee : [];
				for (const person of owners) {
					const trimmed = person.trim();
					if (!trimmed) continue;
					const lower = trimmed.toLowerCase();
					const aEntry = finishedByAssignee.get(lower) ?? {
						assignee: trimmed,
						doneCount: 0,
						withPlanCount: 0,
						allCheckedCount: 0,
						withSummaryCount: 0,
						fullLoopCount: 0,
					};
					aEntry.doneCount++;
					if (hasPlan) aEntry.withPlanCount++;
					if (allChecked) aEntry.allCheckedCount++;
					if (hasSummary) aEntry.withSummaryCount++;
					if (fullLoop) aEntry.fullLoopCount++;
					finishedByAssignee.set(lower, aEntry);
				}
			}
		} else {
			if (!isContested) {
				unfinishedByCanonicalId.set(cid, ref);
			}
			if (isBug) openBugCount++;
			if (!task.milestone?.trim()) unassignedMilestoneOpenCount++;
			if (!task.description?.trim() && !(task.acceptanceCriteriaItems?.length ?? 0)) {
				unscopedOpenCount++;
			}
			if (ref.needsFeedback) {
				rawQuestionEntries.push({ task, ref });
			}

			accumulateChecklist(acProgress, task.acceptanceCriteriaItems ?? []);
			accumulateChecklist(dodProgress, task.definitionOfDoneItems ?? []);
			if (inProgress) {
				accumulateChecklist(activeWipAcProgress, task.acceptanceCriteriaItems ?? []);
				accumulateChecklist(activeWipDodProgress, task.definitionOfDoneItems ?? []);
			}

			if (isBlocked) {
				liveStages.blocked++;
				if (inProgress) liveStages.blockedInProgress++;
				else liveStages.blockedTodo++;
				if (isTaskInWindow) {
					windowStages.blocked++;
					if (inProgress) windowStages.blockedInProgress++;
					else windowStages.blockedTodo++;
				}
				blockedRefs.push(ref);
				legacyBlockedTasks.push(task);
				if (blockerDetails.openWorkBlockers.length > 0) blockedByWorkCount++;
				if (readiness.missingDependencies.length > 0) blockedByUnknownCount++;
				if (blockerDetails.abandonedDependencies.length > 0) blockedByAbandonedCount++;
			}
			if (inProgress) {
				liveStages.inProgress++;
				if (isTaskInWindow) windowStages.inProgress++;
				const wipHours = createdDate ? diffHoursExact(now, createdDate) : 0;
				activeWipAgeHours.push(wipHours);
				if (ref.daysSinceUpdate > 14) {
					stalledWipRefs.push(ref);
				} else {
					recordActiveModifiedFiles(activeFilesByPath, task.id, task.modifiedFiles, isBug);
				}
				if (!task.implementationPlan?.trim()) unplannedWipRefs.push(ref);
			} else if (!isBlocked) {
				if (isReady) {
					liveStages.ready++;
					if (isTaskInWindow) windowStages.ready++;
					if ((task.assignee?.length ?? 0) === 0) unassignedReadyCount++;
					if ((task.references?.length ?? 0) > 0) {
						readyTaskRefsWithRefs.push({ ref, references: task.references ?? [] });
					}
				} else {
					liveStages.todoOther++;
					if (isTaskInWindow) windowStages.todoOther++;
				}
			}
			if (initial) {
				const bHours = createdDate ? diffHoursExact(now, createdDate) : 0;
				backlogAgeHours.push(bHours);
				if (ref.daysSinceUpdate > 30) staleBacklogRefs.push(ref);
				if (ref.daysSinceUpdate > 90 && (task.assignee?.length ?? 0) === 0 && !task.milestone?.trim()) {
					pruneCandidatesCount++;
				}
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

			for (const person of task.assignee ?? []) {
				const trimmed = person.trim();
				if (!trimmed) continue;
				const key = trimmed.toLowerCase();
				const row = assigneeMap.get(key) ?? {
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
				assigneeMap.set(key, row);
			}

			for (const rawLabel of task.labels ?? []) {
				const lbl = rawLabel.trim();
				if (!lbl) continue;
				const key = lbl.toLowerCase();
				const row = labelMap.get(key) ?? { label: lbl, total: 0, open: 0, done: 0 };
				row.total++;
				if (completed) row.done++;
				else row.open++;
				labelMap.set(key, row);
			}
		}

		// Directory-level historical hotspots (2-segment grouping)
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
			if (inProgress && ref.daysSinceUpdate <= 14) {
				hRow.activeInProgressCount++;
				hRow.activeTaskIds.push(task.id);
			}
			hotspotMap.set(area, hRow);
		}

		if (task.parentTaskId) {
			const pKey = canonicalTaskId(task.parentTaskId);
			const list = subtasksByParent.get(pKey) ?? [];
			list.push({ completed, inProgress, blocked: isBlocked });
			subtasksByParent.set(pKey, list);
		}

		if (createdDate) {
			if (isDateWithinBounds(createdDate, recentCutoff, now)) {
				recentlyCreatedTasks.push(task);
				recentlyCreatedRefs.push(ref);
			}
			let taskSpanDays: number;
			if (completed && updatedDate) {
				taskSpanDays = Math.max(0, Math.floor((updatedDate.getTime() - createdDate.getTime()) / DAY_MS));
				if (isCompletedInWindow) {
					leadTimeHours.push(diffHoursExact(updatedDate, createdDate));
				}
			} else {
				taskSpanDays = diffDaysFloor(now, createdDate);
			}
			if (isTaskInWindow) {
				legacyTotalAge += taskSpanDays;
				legacyAgedCount++;
			}
		}
		if (updatedDate && isDateWithinBounds(updatedDate, recentCutoff, now)) {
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

	recentlyCreatedTasks.sort(
		(a, b) => (parseDateSafe(b.createdDate)?.getTime() ?? 0) - (parseDateSafe(a.createdDate)?.getTime() ?? 0),
	);
	recentlyUpdatedTasks.sort(
		(a, b) => (parseDateSafe(b.updatedDate)?.getTime() ?? 0) - (parseDateSafe(a.updatedDate)?.getTime() ?? 0),
	);
	recentlyCreatedRefs.sort(
		(a, b) => (parseDateSafe(b.createdDate)?.getTime() ?? 0) - (parseDateSafe(a.createdDate)?.getTime() ?? 0),
	);
	recentlyUpdatedRefs.sort(
		(a, b) =>
			(parseDateSafe(b.updatedDate ?? undefined)?.getTime() ?? 0) -
			(parseDateSafe(a.updatedDate ?? undefined)?.getTime() ?? 0),
	);

	stalledWipRefs.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate || compareTaskRefsDeterministically(a, b));
	staleBacklogRefs.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate || compareTaskRefsDeterministically(a, b));
	blockedRefs.sort((a, b) => b.ageDays - a.ageDays || compareTaskRefsDeterministically(a, b));
	overdueRefs.sort(
		(a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || compareTaskRefsDeterministically(a, b),
	);
	dueSoonRefs.sort(
		(a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || compareTaskRefsDeterministically(a, b),
	);

	const { unblockers, transitiveMap } = computeTransitiveDependents(unfinishedByCanonicalId, statuses);

	// Human waiting bottlenecks: pair the oldest unanswered question's body, date, and age consistently
	const questionBlockedDownstream = new Set<string>();
	let openQuestionsCount = 0;
	const waitingQuestions: WaitingQuestionItem[] = [];
	for (const { task, ref } of rawQuestionEntries) {
		const openList = unansweredQuestions(task);
		if (openList.length === 0) continue;
		openQuestionsCount += openList.length;
		let oldestQuestion = openList[0] as NonNullable<(typeof openList)[number]>;
		let oldestMs = parseDateSafe(oldestQuestion.createdDate)?.getTime() ?? Number.POSITIVE_INFINITY;
		for (const candidate of openList.slice(1)) {
			const candidateMs = parseDateSafe(candidate.createdDate)?.getTime() ?? Number.POSITIVE_INFINITY;
			if (candidateMs < oldestMs) {
				oldestQuestion = candidate;
				oldestMs = candidateMs;
			}
		}
		const askedDate = oldestQuestion.createdDate || task.createdDate;
		const askedParsed = parseDateSafe(askedDate);
		const waitingDays = askedParsed ? diffDaysFloor(now, askedParsed) : 0;
		const trans = transitiveMap.get(canonicalTaskId(task.id));
		if (trans) {
			for (const depKey of trans) questionBlockedDownstream.add(depKey);
		}
		waitingQuestions.push({
			task: ref,
			questionIndex: oldestQuestion.index,
			questionBody: oldestQuestion.body,
			askedDate,
			waitingDays,
			additionalQuestions: Math.max(0, openList.length - 1),
			downstreamBlockedCount: trans?.size ?? 0,
		});
	}
	waitingQuestions.sort(
		(a, b) =>
			b.downstreamBlockedCount - a.downstreamBlockedCount ||
			b.waitingDays - a.waitingDays ||
			compareTaskRefsDeterministically(a.task, b.task),
	);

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
		.sort((a, b) => b.waitingDays - a.waitingDays || a.id.localeCompare(b.id, undefined, { numeric: true }));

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
		.sort((a, b) => b.ageDays - a.ageDays || a.id.localeCompare(b.id, undefined, { numeric: true }));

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
	const forecastPace = trends.trailingPace.avgPerWeek > 0 ? trends.trailingPace.avgPerWeek : trends.avgCompletedPerWeek;
	trends.estimatedWipWeeks = forecastPace > 0 ? Number((liveStages.inProgress / forecastPace).toFixed(1)) : null;

	// Milestones progress & trailing-pace forecast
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
		let projectedWeeksRemaining: number | null = null;
		if (remaining === 0) {
			projectedWeeksRemaining = 0;
		} else if (forecastPace > 0) {
			projectedWeeksRemaining = Number((remaining / forecastPace).toFixed(1));
		}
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

	// Parent epics roll-up & ready-to-close open parents
	const epics: EpicStatisticsRow[] = [];
	const readyToCloseParents: StatisticsTaskRef[] = [];
	for (const [parentKey, subs] of subtasksByParent) {
		const parentTask = tasksByCanonical.get(parentKey);
		if (!parentTask || subs.length === 0) continue;
		const completedSubtasks = subs.filter((s) => s.completed).length;
		const inProgressSubtasks = subs.filter((s) => s.inProgress).length;
		const blockedSubtasks = subs.filter((s) => !s.completed && s.blocked).length;
		if (completedSubtasks === subs.length && !isTerminalStatus(parentTask.status, statuses)) {
			const parentRef = refsByCanonical.get(parentKey);
			if (parentRef) readyToCloseParents.push(parentRef);
		}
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
	readyToCloseParents.sort(compareTaskRefsDeterministically);

	finalizeChecklist(acProgress);
	finalizeChecklist(dodProgress);
	finalizeChecklist(activeWipAcProgress);
	finalizeChecklist(activeWipDodProgress);

	const { activeCollisions, collisionPairs, predictedCollisions } = buildCollisionOutputs(
		activeFilesByPath,
		readyTaskRefsWithRefs,
		input.projectId,
	);
	const hotspots = [...hotspotMap.values()]
		.filter((h) => h.taskCount > 0)
		.sort(
			(a, b) =>
				b.activeInProgressCount - a.activeInProgressCount ||
				b.openTaskCount - a.openTaskCount ||
				b.taskCount - a.taskCount,
		);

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
	const assigneesList = [...assigneeMap.values()].sort(
		(a, b) => b.open - a.open || b.total - a.total || a.assignee.localeCompare(b.assignee),
	);
	const labelsList = [...labelMap.values()].sort(
		(a, b) => b.open - a.open || b.total - a.total || a.label.localeCompare(b.label),
	);

	const finishedByAssigneeList: FinishedCoreLoopAssigneeRow[] = [...finishedByAssignee.values()]
		.map((entry) => ({
			...entry,
			fullLoopPercentage: entry.doneCount > 0 ? Math.round((entry.fullLoopCount / entry.doneCount) * 100) : 0,
		}))
		.sort((a, b) => b.doneCount - a.doneCount || a.assignee.localeCompare(b.assignee));
	const finishedCoreLoopAudit: FinishedCoreLoopAudit = {
		totalDone: finishedTotalDone,
		withAcceptanceCriteria: finishedWithAc,
		withPlan: finishedWithPlan,
		allCriteriaChecked: finishedAllChecked,
		withFinalSummary: finishedWithSummary,
		fullLoopCount: finishedFullLoop,
		fullLoopPercentage: finishedTotalDone > 0 ? Math.round((finishedFullLoop / finishedTotalDone) * 100) : 0,
		byAssignee: finishedByAssigneeList,
	};

	// Waiting on human counts only unanswered questions + proposed decisions; drafts are separate triage inventory
	const waitingTotal = waitingQuestions.length + proposedDecisions.length;
	const oldestQuestionDays = waitingQuestions.reduce((max, q) => Math.max(max, q.waitingDays), 0);
	const oldestDraftDays = waitingDrafts.reduce((max, d) => Math.max(max, d.ageDays), 0);
	const promotedDecisionsCount = decisions.filter((d) => Boolean(d.sourceQuestion || d.promotionId)).length;
	const averageTaskAge = legacyAgedCount > 0 ? Math.round(legacyTotalAge / legacyAgedCount) : 0;

	return {
		schemaVersion: 2,
		scope: {
			kind: "project",
			id: input.projectId ?? ".",
			name: input.projectName ?? "Project",
			path: input.projectPath ?? "",
			projectCount: 1,
			statuses: statusOrder,
			priorities,
			types,
			contestedIds,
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
			blockedCount: liveStages.blocked,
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
			tasksWithQuestionsCount: waitingQuestions.length,
			downstreamBlockedByQuestionsCount: questionBlockedDownstream.size,
			proposedDecisionsCount: proposedDecisions.length,
			draftCount: waitingDrafts.length,
			oldestQuestionDays,
			oldestDraftDays,
			humanResponseTime: buildHumanResponseTime(responseTimeHours),
			questions: waitingQuestions,
			decisions: proposedDecisions,
			drafts: waitingDrafts,
		},
		trends,
		timings: {
			leadTime: buildAgeDistributionFromHours(leadTimeHours),
			activeWipAge: buildAgeDistributionFromHours(activeWipAgeHours),
			backlogAge: buildAgeDistributionFromHours(backlogAgeHours),
		},
		bottlenecks: {
			blockedByWorkCount,
			blockedByUnknownCount,
			blockedByAbandonedCount,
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
			activeWipAcceptanceCriteria: activeWipAcProgress,
			activeWipDefinitionOfDone: activeWipDodProgress,
			finishedCoreLoopAudit,
			unplannedInProgressTasks: { total: unplannedWipRefs.length, items: unplannedWipRefs },
			unscopedOpenCount,
			missingSummaryDoneCount,
			promotedDecisionsCount,
			readyToCloseParents,
			pruneCandidatesCount,
			collisionPairs,
			predictedCollisions,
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
	const out = emptyStageBreakdown(0);
	for (const item of items) {
		out.draft += item.draft;
		out.ready += item.ready;
		out.blocked += item.blocked;
		out.blockedTodo += item.blockedTodo ?? 0;
		out.blockedInProgress += item.blockedInProgress ?? 0;
		out.todoOther += item.todoOther;
		out.inProgress += item.inProgress;
		out.done += item.done;
		out.boardDone += item.boardDone;
		out.archivedDone += item.archivedDone;
	}
	return out;
}

function sumChecklists(items: readonly ChecklistProgress[]): ChecklistProgress {
	const out = emptyChecklistProgress();
	for (const item of items) {
		out.checked += item.checked;
		out.total += item.total;
		out.tasksWithItems += item.tasksWithItems;
		out.tasksMissingItems += item.tasksMissingItems;
	}
	finalizeChecklist(out);
	return out;
}

function poolAgeDistributions(
	snapshots: readonly StatisticsSnapshot[],
	key: keyof StatisticsSnapshot["timings"],
): AgeDistribution {
	const firstSnap = snapshots[0];
	if (!firstSnap) return buildAgeDistributionFromHours([]);
	if (snapshots.length === 1) return firstSnap.timings[key];
	const pooledHours: number[] = [];
	for (const snap of snapshots) {
		const dist = snap.timings[key];
		if (dist.valuesHours?.length) {
			pooledHours.push(...dist.valuesHours);
		}
	}
	return buildAgeDistributionFromHours(pooledHours);
}

function poolHumanResponseTimes(snapshots: readonly StatisticsSnapshot[]): HumanResponseTimeStats {
	const pooledHours: number[] = [];
	for (const snap of snapshots) {
		if (snap.waiting.humanResponseTime?.valuesHours?.length) {
			pooledHours.push(...snap.waiting.humanResponseTime.valuesHours);
		}
	}
	return buildHumanResponseTime(pooledHours);
}

function mergeFinishedCoreLoopAudits(snapshots: readonly StatisticsSnapshot[]): FinishedCoreLoopAudit {
	let totalDone = 0;
	let withAcceptanceCriteria = 0;
	let withPlan = 0;
	let allCriteriaChecked = 0;
	let withFinalSummary = 0;
	let fullLoopCount = 0;
	const assigneeAcc = new Map<
		string,
		{
			assignee: string;
			doneCount: number;
			withPlanCount: number;
			allCheckedCount: number;
			withSummaryCount: number;
			fullLoopCount: number;
		}
	>();

	for (const snap of snapshots) {
		const audit = snap.rigor.finishedCoreLoopAudit;
		if (!audit) continue;
		totalDone += audit.totalDone;
		withAcceptanceCriteria += audit.withAcceptanceCriteria;
		withPlan += audit.withPlan;
		allCriteriaChecked += audit.allCriteriaChecked;
		withFinalSummary += audit.withFinalSummary;
		fullLoopCount += audit.fullLoopCount;
		for (const row of audit.byAssignee) {
			const key = row.assignee.toLowerCase();
			const existing = assigneeAcc.get(key) ?? {
				assignee: row.assignee,
				doneCount: 0,
				withPlanCount: 0,
				allCheckedCount: 0,
				withSummaryCount: 0,
				fullLoopCount: 0,
			};
			existing.doneCount += row.doneCount;
			existing.withPlanCount += row.withPlanCount;
			existing.allCheckedCount += row.allCheckedCount;
			existing.withSummaryCount += row.withSummaryCount;
			existing.fullLoopCount += row.fullLoopCount;
			assigneeAcc.set(key, existing);
		}
	}

	const byAssignee: FinishedCoreLoopAssigneeRow[] = [...assigneeAcc.values()]
		.map((entry) => ({
			...entry,
			fullLoopPercentage: entry.doneCount > 0 ? Math.round((entry.fullLoopCount / entry.doneCount) * 100) : 0,
		}))
		.sort((a, b) => b.doneCount - a.doneCount || a.assignee.localeCompare(b.assignee));

	return {
		totalDone,
		withAcceptanceCriteria,
		withPlan,
		allCriteriaChecked,
		withFinalSummary,
		fullLoopCount,
		fullLoopPercentage: totalDone > 0 ? Math.round((fullLoopCount / totalDone) * 100) : 0,
		byAssignee,
	};
}

function buildErrorPortfolioNode(node: WorkspaceNodeInput, lineage: string): WorkspacePortfolioNode {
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
		archetypeReason: node.error ?? "Unavailable",
		frictionScore: 0,
		totalTasks: 0,
		openTasks: 0,
		completedTasks: 0,
		completionPercentage: 0,
		stages: emptyStageBreakdown(0),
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

/**
 * Aggregate recursive workspace statistics across nested domains and repositories.
 */
export function computeWorkspaceStatistics(input: WorkspaceStatisticsInput): StatisticsSnapshot {
	const now = input.referenceDate ?? new Date();
	const windowDays =
		typeof input.windowDays === "number" && Number.isFinite(input.windowDays) && input.windowDays > 0
			? Math.floor(input.windowDays)
			: null;
	const byId = new Map<string, WorkspaceNodeInput>();
	for (const n of input.nodes) {
		if (!byId.has(n.id) || !n.error) byId.set(n.id, n);
	}
	const scopedNodes = subtreeProjectsOfScope(input.nodes, input.scopeId);

	// Key snapshots by node object reference as well as valid ID so duplicate errored mounts never double-count valid nodes
	const perNodeSnapshots = new Map<WorkspaceNodeInput, StatisticsSnapshot>();
	const validSnapshotById = new Map<string, StatisticsSnapshot>();
	for (const node of scopedNodes) {
		if (node.error || !node.projectInput) continue;
		const lineage = relativeLineageLabel(node, input.scopeId, byId);
		const snap = computeProjectStatistics({
			...node.projectInput,
			projectId: node.id,
			projectName: lineage,
			projectPath: node.path,
			treePath: node.treePath ?? node.id,
			windowDays,
			referenceDate: now,
		});
		perNodeSnapshots.set(node, snap);
		validSnapshotById.set(node.id, snap);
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

	const contributingSnapshots: StatisticsSnapshot[] = [];
	if (rootOwnSnapshot) contributingSnapshots.push(rootOwnSnapshot);
	for (const node of scopedNodes) {
		if (node.error) continue;
		const snap = perNodeSnapshots.get(node);
		if (!snap) continue;
		if (node.isSuperproject && !node.hasOwnRecords) continue;
		contributingSnapshots.push(snap);
	}

	const archetypeCounts: Record<ProjectArchetype, number> = {
		healthy: 0,
		starved: 0,
		jammed: 0,
		dormant: 0,
		complete: 0,
		empty: 0,
	};

	if (contributingSnapshots.length === 0) {
		const errorOnlyNodes = scopedNodes
			.filter((node) => node.id !== input.scopeId && Boolean(node.error))
			.map((node) => buildErrorPortfolioNode(node, relativeLineageLabel(node, input.scopeId, byId)));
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
				archetypeCounts,
				nodes: errorOnlyNodes,
			},
		};
	}

	const stages = sumStageBreakdowns(contributingSnapshots.map((s) => s.distributions.stages));
	const totalTasks = contributingSnapshots.reduce((sum, s) => sum + s.summary.totalTasks, 0);
	const completedTasks = stages.done;
	const openTasks = Math.max(0, totalTasks - completedTasks);
	const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

	// Use blockedTodo (not blocked, which includes blockedInProgress) so To Do + In Progress + Done === totalTasks
	const mergedStatuses: Record<string, number> = {
		"To Do": stages.ready + stages.blockedTodo + stages.todoOther,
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
	const activeCollisionAcc: CodeHotspotRow[] = [];
	const collisionPairAcc: FileCollisionPair[] = [];
	const predictedCollisionAcc: PredictedCollisionItem[] = [];
	const contestedAcc = new Set<string>();

	for (const snap of contributingSnapshots) {
		for (const cid of snap.scope.contestedIds) {
			contestedAcc.add(snap.scope.id === "." ? cid : `${snap.scope.id}:${cid}`);
		}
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
			const rowInProgressCount = Object.entries(pRow.byStatus)
				.filter(([st]) => !isInitialStatus(st, snap.scope.statuses) && !isTerminalStatus(st, snap.scope.statuses))
				.reduce((sum, [, c]) => sum + c, 0);
			const rowDoneCount = pRow.done;
			const rowTodoCount = Math.max(0, pRow.total - rowInProgressCount - rowDoneCount);
			existing.byStatus["To Do"] = (existing.byStatus["To Do"] ?? 0) + rowTodoCount;
			existing.byStatus["In Progress"] = (existing.byStatus["In Progress"] ?? 0) + rowInProgressCount;
			existing.byStatus.Done = (existing.byStatus.Done ?? 0) + rowDoneCount;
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
			const key = aRow.assignee.toLowerCase();
			const existing = assigneeAcc.get(key) ?? {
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
			assigneeAcc.set(key, existing);
		}
		for (const lRow of snap.distributions.labels) {
			const key = lRow.label.toLowerCase();
			const existing = labelAcc.get(key) ?? { label: lRow.label, total: 0, open: 0, done: 0 };
			existing.total += lRow.total;
			existing.open += lRow.open;
			existing.done += lRow.done;
			labelAcc.set(key, existing);
		}
		const prefix = snap.scope.id === "." ? "" : `${snap.scope.id}:`;
		for (const hRow of snap.rigor.codeHotspots) {
			const scopedPath = `${prefix}${hRow.path}`;
			hotspotAcc.set(scopedPath, { ...hRow, path: scopedPath });
		}
		for (const cRow of snap.rigor.activeCollisions) {
			activeCollisionAcc.push({ ...cRow, path: `${prefix}${cRow.path}` });
		}
		for (const pair of snap.rigor.collisionPairs) {
			collisionPairAcc.push({
				...pair,
				sharedFiles: pair.sharedFiles.map((f) => `${prefix}${f}`),
			});
		}
		for (const pred of snap.rigor.predictedCollisions) {
			predictedCollisionAcc.push({
				...pred,
				overlappingFiles: pred.overlappingFiles.map((f) => `${prefix}${f}`),
			});
		}
	}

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
	const sortedWeekKeys = [...weekKeyMap.keys()].sort().slice(-104);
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
	const liveBlockedTodoTotal = contributingSnapshots.reduce((s, snap) => {
		const liveBlockedInProgress = snap.bottlenecks.blockedTasks.items.filter(
			(item) => !isInitialStatus(item.status, snap.scope.statuses),
		).length;
		return s + Math.max(0, snap.summary.blockedCount - liveBlockedInProgress);
	}, 0);
	const liveOpenTotal = Math.max(openTasks, liveReadyTotal + liveInProgressTotal + liveBlockedTodoTotal);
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
	const maxWeeksAnalyzed = Math.max(1, ...contributingSnapshots.map((s) => s.trends.trailingPace.weeksAnalyzed));
	const trailingTotalCompleted = contributingSnapshots.reduce(
		(s, snap) => s + snap.trends.trailingPace.totalCompleted,
		0,
	);
	const trailingAvgPerWeek = Number((trailingTotalCompleted / maxWeeksAnalyzed).toFixed(1));
	const trailingPace: TrailingPaceStats = {
		weeksAnalyzed: maxWeeksAnalyzed,
		totalCompleted: trailingTotalCompleted,
		avgPerWeek: trailingAvgPerWeek,
		medianPerWeek: Number(
			contributingSnapshots.reduce((s, snap) => s + snap.trends.trailingPace.medianPerWeek, 0).toFixed(1),
		),
		minPerWeek: contributingSnapshots.reduce((s, snap) => s + snap.trends.trailingPace.minPerWeek, 0),
		maxPerWeek: contributingSnapshots.reduce((s, snap) => s + snap.trends.trailingPace.maxPerWeek, 0),
	};
	const workspaceForecastPace = trailingAvgPerWeek > 0 ? trailingAvgPerWeek : avgCompletedPerWeek;

	const portfolioNodes: WorkspacePortfolioNode[] = scopedNodes
		.filter((node) => node.id !== input.scopeId)
		.map((node) => {
			const lineage = relativeLineageLabel(node, input.scopeId, byId);
			if (node.error) {
				return buildErrorPortfolioNode(node, lineage);
			}

			const subtreeNodes = node.isSuperproject ? subtreeProjectsOfScope(input.nodes, node.id) : [node];
			const subtreeSnaps = subtreeNodes
				.filter((n) => !n.error && (!n.isSuperproject || n.hasOwnRecords))
				.map((n) => perNodeSnapshots.get(n) ?? validSnapshotById.get(n.id))
				.filter((s): s is StatisticsSnapshot => s !== undefined);
			const domainSelfSnap = perNodeSnapshots.get(node);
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
			const nodeQuestionTasks = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.tasksWithQuestionsCount, 0);
			const nodeDecisions = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.proposedDecisionsCount, 0);
			const nodeDrafts = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.draftCount, 0);
			const nodeWaiting = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.total, 0);
			const nodeStalled = subtreeSnaps.reduce((s, snap) => s + snap.summary.stalledWipCount, 0);
			const nodeBlocked = subtreeSnaps.reduce((s, snap) => s + snap.summary.blockedCount, 0);
			const nodeBlockedTodo = subtreeSnaps.reduce((s, snap) => {
				const bip = snap.bottlenecks.blockedTasks.items.filter(
					(item) => !isInitialStatus(item.status, snap.scope.statuses),
				).length;
				return s + Math.max(0, snap.summary.blockedCount - bip);
			}, 0);
			const nodeCreatedWindow = subtreeSnaps.reduce((s, snap) => s + snap.trends.createdInWindow, 0);
			const nodeCompletedWindow = subtreeSnaps.reduce((s, snap) => s + snap.trends.completedInWindow, 0);
			const nodeCreated30d = subtreeSnaps.reduce((s, snap) => s + snap.trends.createdLast30d, 0);
			const nodeCompleted30d = subtreeSnaps.reduce((s, snap) => s + snap.trends.completedLast30d, 0);
			const nodeUpdated30d = subtreeSnaps.reduce((s, snap) => s + snap.trends.updatedLast30d, 0);
			const nodeLiveOpen = Math.max(nodeOpen, nodeReady + nodeInProgress + nodeBlockedTodo);
			const nodeLiveTotal = Math.max(nodeTotal, nodeLiveOpen + nodeDone);

			const { archetype, archetypeReason, frictionScore } = classifyProjectArchetype({
				totalTasks: nodeLiveTotal,
				openTasks: nodeLiveOpen,
				readyCount: nodeReady,
				inProgressCount: nodeInProgress,
				blockedCount: nodeBlocked,
				stalledWipCount: nodeStalled,
				openQuestionsCount: nodeQuestions,
				tasksWithQuestionsCount: nodeQuestionTasks,
				createdLast30d: nodeCreated30d,
				completedLast30d: nodeCompleted30d,
				updatedLast30d: nodeUpdated30d,
			});

			if (!node.isSuperproject) {
				archetypeCounts[archetype] = (archetypeCounts[archetype] ?? 0) + 1;
			}

			const leadDist = poolAgeDistributions(subtreeSnaps, "leadTime");
			const wipDist = poolAgeDistributions(subtreeSnaps, "activeWipAge");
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
				archetypeReason,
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
				createdInWindow: nodeCreatedWindow,
				completedInWindow: nodeCompletedWindow,
				medianLeadTimeDays: leadDist.medianDays,
				activeWipMedianDays: wipDist.medianDays,
				weeklyCompletedSeries,
			};
		});

	const allUniqueRecordSnaps: StatisticsSnapshot[] = [];
	if (rootOwnSnapshot) allUniqueRecordSnaps.push(rootOwnSnapshot);
	for (const node of scopedNodes) {
		if (node.error) continue;
		const snap = perNodeSnapshots.get(node);
		if (snap) allUniqueRecordSnaps.push(snap);
	}

	const allUnblockers = contributingSnapshots
		.flatMap((s) => s.bottlenecks.unblockers.items)
		.sort(
			(a, b) =>
				b.immediateReadyCount - a.immediateReadyCount ||
				Number(b.isReady) - Number(a.isReady) ||
				b.transitiveDependentsCount - a.transitiveDependentsCount ||
				compareTaskRefsDeterministically(a, b),
		);
	const allBlocked = contributingSnapshots
		.flatMap((s) => s.bottlenecks.blockedTasks.items)
		.sort((a, b) => b.ageDays - a.ageDays || compareTaskRefsDeterministically(a, b));
	const allStalled = contributingSnapshots
		.flatMap((s) => s.bottlenecks.stalledWipTasks.items)
		.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate || compareTaskRefsDeterministically(a, b));
	const allStale = contributingSnapshots
		.flatMap((s) => s.bottlenecks.staleBacklogTasks.items)
		.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate || compareTaskRefsDeterministically(a, b));
	const allOverdue = contributingSnapshots
		.flatMap((s) => s.bottlenecks.overdueTasks.items)
		.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || compareTaskRefsDeterministically(a, b));
	const allDueSoon = contributingSnapshots
		.flatMap((s) => s.bottlenecks.dueSoonTasks.items)
		.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || compareTaskRefsDeterministically(a, b));

	const allQuestions = contributingSnapshots
		.flatMap((s) => s.waiting.questions)
		.sort(
			(a, b) =>
				b.downstreamBlockedCount - a.downstreamBlockedCount ||
				b.waitingDays - a.waitingDays ||
				compareTaskRefsDeterministically(a.task, b.task),
		);
	const allProposedDecisions = allUniqueRecordSnaps
		.flatMap((s) => s.waiting.decisions)
		.sort((a, b) => b.waitingDays - a.waitingDays || a.id.localeCompare(b.id, undefined, { numeric: true }));
	const allDrafts = contributingSnapshots
		.flatMap((s) => s.waiting.drafts)
		.sort((a, b) => b.ageDays - a.ageDays || a.id.localeCompare(b.id, undefined, { numeric: true }));

	const unplanned = contributingSnapshots.flatMap((s) => s.rigor.unplannedInProgressTasks.items);
	const readyToCloseParents = contributingSnapshots
		.flatMap((s) => s.rigor.readyToCloseParents)
		.sort(compareTaskRefsDeterministically);
	const hotspots = [...hotspotAcc.values()].sort(
		(a, b) => b.activeInProgressCount - a.activeInProgressCount || b.openTaskCount - a.openTaskCount,
	);
	activeCollisionAcc.sort((a, b) => b.activeInProgressCount - a.activeInProgressCount || a.path.localeCompare(b.path));
	collisionPairAcc.sort((a, b) => b.sharedFiles.length - a.sharedFiles.length || a.taskA.localeCompare(b.taskA));
	predictedCollisionAcc.sort((a, b) => b.overlappingFiles.length - a.overlappingFiles.length);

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

	const waitingTotal = allQuestions.length + allProposedDecisions.length;
	const leafProjectCount =
		scopedNodes.filter((n) => !n.isSuperproject && !n.error).length || contributingSnapshots.length;
	const leadDist = poolAgeDistributions(contributingSnapshots, "leadTime");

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
			contestedIds: [...contestedAcc].sort(),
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
			blockedCount: liveBlockedTotal,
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
			humanResponseTime: poolHumanResponseTimes(contributingSnapshots),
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
			createdLast30d: contributingSnapshots.reduce((s, snap) => s + snap.trends.createdLast30d, 0),
			completedLast30d: contributingSnapshots.reduce((s, snap) => s + snap.trends.completedLast30d, 0),
			updatedLast30d: contributingSnapshots.reduce((s, snap) => s + snap.trends.updatedLast30d, 0),
			avgCompletedPerWeek,
			trailingPace,
			estimatedWipWeeks:
				workspaceForecastPace > 0 ? Number((liveInProgressTotal / workspaceForecastPace).toFixed(1)) : null,
			weeklySeries: mergedWeekly,
			dailyActivity: mergedDaily,
		},
		timings: {
			leadTime: leadDist,
			activeWipAge: poolAgeDistributions(contributingSnapshots, "activeWipAge"),
			backlogAge: poolAgeDistributions(contributingSnapshots, "backlogAge"),
		},
		bottlenecks: {
			blockedByWorkCount: contributingSnapshots.reduce((s, snap) => s + snap.bottlenecks.blockedByWorkCount, 0),
			blockedByUnknownCount: contributingSnapshots.reduce((s, snap) => s + snap.bottlenecks.blockedByUnknownCount, 0),
			blockedByAbandonedCount: contributingSnapshots.reduce(
				(s, snap) => s + snap.bottlenecks.blockedByAbandonedCount,
				0,
			),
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
			assignees: [...assigneeAcc.values()].sort(
				(a, b) => b.open - a.open || b.total - a.total || a.assignee.localeCompare(b.assignee),
			),
			labels: [...labelAcc.values()].sort(
				(a, b) => b.open - a.open || b.total - a.total || a.label.localeCompare(b.label),
			),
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
			acceptanceCriteria: sumChecklists(contributingSnapshots.map((s) => s.rigor.acceptanceCriteria)),
			definitionOfDone: sumChecklists(contributingSnapshots.map((s) => s.rigor.definitionOfDone)),
			activeWipAcceptanceCriteria: sumChecklists(contributingSnapshots.map((s) => s.rigor.activeWipAcceptanceCriteria)),
			activeWipDefinitionOfDone: sumChecklists(contributingSnapshots.map((s) => s.rigor.activeWipDefinitionOfDone)),
			finishedCoreLoopAudit: mergeFinishedCoreLoopAudits(contributingSnapshots),
			unplannedInProgressTasks: { total: unplanned.length, items: unplanned },
			unscopedOpenCount: contributingSnapshots.reduce((s, snap) => s + snap.rigor.unscopedOpenCount, 0),
			missingSummaryDoneCount: contributingSnapshots.reduce((s, snap) => s + snap.rigor.missingSummaryDoneCount, 0),
			promotedDecisionsCount: allUniqueRecordSnaps.reduce((s, snap) => s + snap.rigor.promotedDecisionsCount, 0),
			readyToCloseParents,
			pruneCandidatesCount: contributingSnapshots.reduce((s, snap) => s + snap.rigor.pruneCandidatesCount, 0),
			collisionPairs: collisionPairAcc,
			predictedCollisions: predictedCollisionAcc,
			activeCollisions: activeCollisionAcc,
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
			averageTaskAge: leadDist.averageDays,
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
