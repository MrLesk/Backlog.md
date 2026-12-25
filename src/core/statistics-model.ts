import type { Decision, Document, Milestone, Task } from "../types/index.ts";
import type { SubprojectTreeNode } from "../utils/subproject-tree.ts";
import type { TaskDependencyRecord } from "../utils/task-record-index.ts";

export const AGE_BUCKET_LABELS = ["<1d", "1-3d", "4-7d", "8-14d", "15-30d", "30d+"] as const;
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

/**
 * What someone can do about an unblocker now. Core derives it once and every interface labels unblockers by it.
 * - "waiting-on-answer": the task has an unanswered question, whether or not it also waits on another task.
 * - "in-progress": work on the task has started. Interfaces show its status name.
 * - "ready": the task can start now.
 * - "blocked": the task has not started, waits on another task and has no unanswered question.
 */
export type UnblockerState = "waiting-on-answer" | "in-progress" | "ready" | "blocked";

export interface UnblockerItem extends StatisticsTaskRef {
	state: UnblockerState;
	/** The task has not started and waits on a dependency that is unfinished or cannot be resolved, whatever its state. */
	waitsOnAnotherTask: boolean;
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

/**
 * The open tasks one project owns itself, without those of its child projects: the workspace root (id "."), a parent
 * project with its own tasks, or a project without children. Every open task of the view is in exactly one entry.
 */
export interface PortfolioOwnOpenTasks {
	id: string;
	name: string;
	lineage: string;
	openTasks: number;
	/**
	 * The ready count of the reporting period, under the name the Portfolio rows give it. summary.readyCount is the
	 * live count, which can differ.
	 */
	stages: Pick<StageBreakdown, "ready">;
	completedTasks: number;
	totalTasks: number;
	completionPercentage: number;
	archetype: ProjectArchetype;
}

export interface RankedTaskGroup<T = StatisticsTaskRef> {
	total: number;
	items: T[];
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
		/** One entry per project with open tasks of its own; the entries add up to summary.openTasks. */
		openTasksByProject: PortfolioOwnOpenTasks[];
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

/** A milestone whose tasks a row counts, and the project that has it. */
export interface MilestoneTaskSource {
	project: ProjectStatisticsInput;
	milestone: Pick<Milestone, "id" | "title">;
}

export interface WorkspaceStatisticsInput {
	scopeId?: string;
	scopeName: string;
	scopePath: string;
	rootInput?: ProjectStatisticsInput;
	nodes: WorkspaceNodeInput[];
	/**
	 * For each milestone with links, by its `milestoneLinkKey`: the milestone itself and the ones it is linked to.
	 * Every other milestone counts only its own tasks.
	 */
	milestoneTaskSources?: ReadonlyMap<string, MilestoneTaskSource[]>;
	windowDays?: number | null;
	referenceDate?: Date;
}

/** Live queues use all open rows. Historical sections select activity or completions in the reporting window. */
export interface StatisticsTask {
	task: Task;
	ref: StatisticsTaskRef;
	canonicalId: string;
	contested: boolean;
	createdDate: Date | null;
	updatedDate: Date | null;
	completionDate: Date | null;
	inWindow: boolean;
	completedInWindow: boolean;
	completed: boolean;
	inProgress: boolean;
	stalled: boolean;
	isBug: boolean;
	blockedByWork: boolean;
}
