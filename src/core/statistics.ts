import { DEFAULT_DECISION_STATUSES, DEFAULT_STATUSES } from "../constants/index.ts";
import type { BacklogConfig, Decision, Document, Milestone, Task } from "../types/index.ts";
import { getDecisionStatusValues } from "../utils/decision-status.ts";
import { reachableTaskIds } from "../utils/dependency-graph.ts";
import { getPriorityValues, normalizePriorityValue } from "../utils/priority-config.ts";
import { countLeafReposInSubtree, relativeLineageLabel, subtreeProjectsOfScope } from "../utils/subproject-tree.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { unansweredQuestions } from "../utils/task-questions.ts";
import { getTaskTypeValues } from "../utils/task-type-config.ts";
import { isInitialStatus } from "../utils/terminal-status.ts";
import { milestoneLinkKey } from "./milestone-lifecycle.ts";
import { countWaiting } from "./overview.ts";
import {
	emptyStageBreakdown,
	projectDistributions,
	sumStageBreakdowns,
	workspaceDistributions,
} from "./statistics-distributions.ts";
import type {
	EpicStatisticsRow,
	MilestoneStatisticsRow,
	MilestoneTaskSource,
	PortfolioOwnOpenTasks,
	ProjectArchetype,
	ProjectStatisticsInput,
	RankedTaskGroup,
	StatisticsSnapshot,
	StatisticsTask,
	StatisticsTaskRef,
	UnblockerItem,
	UnblockerState,
	WaitingDecisionItem,
	WaitingDraftItem,
	WaitingQuestionItem,
	WorkspaceNodeInput,
	WorkspacePortfolioNode,
	WorkspaceStatisticsInput,
} from "./statistics-model.ts";
import { projectRigor, workspaceRigor } from "./statistics-rigor.ts";
import { collectStatisticsTasks, compareTaskRefsDeterministically } from "./statistics-tasks.ts";
import {
	buildHumanResponseTime,
	buildTrendSeries,
	combinedPace,
	DAY_MS,
	diffDaysFloor,
	forecastPace,
	isDateWithinBounds,
	mergeTrends,
	parseDateSafe,
	poolAgeDistributions,
	poolHumanResponseTimes,
	reportActivity,
	startOfUtcDay,
	toUtcDayKey,
} from "./statistics-time.ts";

export type {
	AgeDistribution,
	DailyActivityPoint,
	MilestoneStatisticsRow,
	MilestoneTaskSource,
	PortfolioOwnOpenTasks,
	ProjectArchetype,
	ProjectStatisticsInput,
	RankedTaskGroup,
	StatisticsSnapshot,
	StatisticsTaskRef,
	TaskStatistics,
	UnblockerItem,
	UnblockerState,
	WorkspaceNodeInput,
	WorkspacePortfolioNode,
	WorkspaceStatisticsInput,
} from "./statistics-model.ts";

export const STATISTICS_SECTIONS = ["summary", "actions", "flow", "portfolio"] as const;
export type StatisticsSection = (typeof STATISTICS_SECTIONS)[number];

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

/** An unanswered question, then started work, take precedence over blocked, so neither is ever labelled blocked. */
function unblockerState(owner: StatisticsTaskRef, started: boolean): UnblockerState {
	if (owner.needsFeedback) return "waiting-on-answer";
	if (started) return "in-progress";
	return owner.isBlocked ? "blocked" : "ready";
}

/**
 * Order of the unblocker queue, shared by project and workspace reports. An unblocker that has not started and waits
 * on another task ranks after every unblocker that can be worked on, whatever its label says. So the first entry can
 * only be work that cannot start when no unblocker can be worked on. Within each group, unblockers rank by the tasks
 * they make ready immediately, then whether they can start now, then how many tasks they free in total and directly.
 */
function compareUnblockers(a: UnblockerItem, b: UnblockerItem): number {
	return (
		Number(a.waitsOnAnotherTask) - Number(b.waitsOnAnotherTask) ||
		b.immediateReadyCount - a.immediateReadyCount ||
		Number(b.isReady) - Number(a.isReady) ||
		b.transitiveDependentsCount - a.transitiveDependentsCount ||
		b.directDependentsCount - a.directDependentsCount ||
		compareTaskRefsDeterministically(a, b)
	);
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

		const visited = reachableTaskIds(blockerKey, directDependents);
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

		const started = !isInitialStatus(owner.status, statuses);
		unblockers.push({
			...owner,
			state: unblockerState(owner, started),
			waitsOnAnotherTask: !started && owner.isBlocked,
			immediateReadyCount: immIds.length,
			immediateReadyIds: immIds,
			directDependentsCount: directSet.size,
			transitiveDependentsCount: visited.size,
			dependentIds,
			gatedMilestones: [...milestoneSet].sort(),
		});
	}

	unblockers.sort(compareUnblockers);

	return { unblockers, transitiveMap };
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

function classifyProjectArchetype(metrics: {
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

/** The tasks of a project by the milestone they name, in lower case. */
type TasksByMilestone = ReadonlyMap<string, readonly StatisticsTask[]>;

function groupByMilestone(rows: readonly StatisticsTask[]): TasksByMilestone {
	const groups = new Map<string, StatisticsTask[]>();
	for (const row of rows) {
		const key = row.ref.milestone?.toLowerCase();
		if (!key) continue;
		const group = groups.get(key) ?? [];
		group.push(row);
		groups.set(key, group);
	}
	return groups;
}

/** Tasks can name a milestone by ID or title. A title equal to the ID gives the same tasks twice. */
function tasksOfMilestone(tasks: TasksByMilestone, { id, title }: Pick<Milestone, "id" | "title">): StatisticsTask[] {
	return [id, title].flatMap((name) => tasks.get(name.trim().toLowerCase()) ?? []);
}

function countMilestoneTasks(tasks: ReadonlySet<StatisticsTask>) {
	const counts = { total: tasks.size, done: 0, inProgress: 0, ready: 0, blocked: 0 };
	for (const { ref, completed, contested, inProgress } of tasks) {
		if (completed) counts.done++;
		else if (!contested && ref.isBlocked) counts.blocked++;
		else if (inProgress) counts.inProgress++;
		else if (ref.isReady) counts.ready++;
	}
	return counts;
}

/** The row of a milestone. `tasks` are all tasks it counts and `pace` is how many tasks their projects finish per week. */
function milestoneRow(
	milestone: { id: string; title: string; dueDate?: string | null },
	tasks: ReadonlySet<StatisticsTask>,
	pace: number,
	now: Date,
): MilestoneStatisticsRow {
	const { total, done, inProgress, ready, blocked } = countMilestoneTasks(tasks);
	const remaining = Math.max(0, total - done);
	const progressPercentage = total > 0 ? Math.round((done / total) * 100) : 0;
	const cleanDue = milestone.dueDate?.trim().slice(0, 10) || null;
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
	} else if (pace > 0) {
		projectedWeeksRemaining = Number((remaining / pace).toFixed(1));
	}
	const atRisk =
		isOverdue ||
		(remaining > 0 && blocked / Math.max(1, remaining) >= 0.5) ||
		(daysUntilDue !== null &&
			daysUntilDue >= 0 &&
			projectedWeeksRemaining !== null &&
			projectedWeeksRemaining * 7 > daysUntilDue);

	return {
		id: milestone.id,
		title: milestone.title,
		dueDate: cleanDue,
		daysUntilDue,
		isOverdue,
		total,
		done,
		inProgress,
		ready,
		blocked,
		progressPercentage,
		projectedWeeksRemaining,
		atRisk,
	};
}

function epicProgress(input: ProjectStatisticsInput, rows: readonly StatisticsTask[]) {
	const tasksById = new Map<string, StatisticsTask>();
	const children = new Map<string, StatisticsTask[]>();
	for (const row of rows) {
		if (!row.contested) tasksById.set(row.canonicalId, row);
		if (!row.task.parentTaskId) continue;
		const parentId = canonicalTaskId(row.task.parentTaskId);
		const list = children.get(parentId) ?? [];
		list.push(row);
		children.set(parentId, list);
	}
	const epics: EpicStatisticsRow[] = [];
	const readyToCloseParents: StatisticsTaskRef[] = [];
	for (const [id, subs] of children) {
		const parent = tasksById.get(id);
		if (!parent) continue;
		const completedSubtasks = subs.filter((s) => s.completed).length;
		const inProgressSubtasks = subs.filter((s) => s.inProgress).length;
		const blockedSubtasks = subs.filter((s) => !s.completed && s.ref.isBlocked).length;
		if (completedSubtasks === subs.length && !parent.completed) readyToCloseParents.push(parent.ref);
		epics.push({
			id: parent.task.id,
			title: parent.task.title,
			status: parent.task.status,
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

	return { epics, readyToCloseParents };
}

function reportingWindow(days: number | null | undefined) {
	return typeof days === "number" && Number.isFinite(days) && days > 0 ? Math.floor(days) : null;
}

function byTimeSinceUpdate(a: StatisticsTaskRef, b: StatisticsTaskRef) {
	return b.daysSinceUpdate - a.daysSinceUpdate || compareTaskRefsDeterministically(a, b);
}
function byAge(a: StatisticsTaskRef, b: StatisticsTaskRef) {
	return b.ageDays - a.ageDays || compareTaskRefsDeterministically(a, b);
}
function byDueDate(a: StatisticsTaskRef, b: StatisticsTaskRef) {
	return (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || compareTaskRefsDeterministically(a, b);
}

function ranked<T>(items: T[]): RankedTaskGroup<T> {
	return { total: items.length, items };
}

function projectBottlenecks(rows: readonly StatisticsTask[], statuses: readonly string[], now: Date) {
	const todayKey = toUtcDayKey(now);
	const dueSoonKey = toUtcDayKey(new Date(startOfUtcDay(now).getTime() + 7 * DAY_MS));

	const openById = new Map<string, StatisticsTaskRef>();
	const blocked: StatisticsTaskRef[] = [];
	const stalledTasks: StatisticsTaskRef[] = [];
	const stale: StatisticsTaskRef[] = [];
	const overdue: StatisticsTaskRef[] = [];
	const dueSoon: StatisticsTaskRef[] = [];
	let blockedByWorkCount = 0;
	let blockedByUnknownCount = 0;
	let blockedByAbandonedCount = 0;
	let openBugCount = 0;
	let unassignedReadyCount = 0;
	for (const { ref, canonicalId, completed, contested, inProgress, stalled, isBug, blockedByWork } of rows) {
		if (completed) continue;
		if (!contested) openById.set(canonicalId, ref);
		if (isBug) openBugCount++;
		if (!inProgress && !ref.isBlocked && ref.isReady && !ref.assignees.length) unassignedReadyCount++;
		if (ref.isBlocked) {
			blocked.push(ref);
			if (blockedByWork) blockedByWorkCount++;
			if (ref.missingDependencies.length) blockedByUnknownCount++;
			if (ref.abandonedDependencies.length) blockedByAbandonedCount++;
		}
		if (stalled) stalledTasks.push(ref);
		if (!inProgress && ref.daysSinceUpdate > 30) stale.push(ref);
		const due = ref.dueDate?.trim().slice(0, 10);
		if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) continue;
		if (due < todayKey) overdue.push(ref);
		else if (due <= dueSoonKey) dueSoon.push(ref);
	}
	const { unblockers, transitiveMap } = computeTransitiveDependents(openById, statuses);
	const bottlenecks: StatisticsSnapshot["bottlenecks"] = {
		blockedByWorkCount,
		blockedByUnknownCount,
		blockedByAbandonedCount,
		unblockers: ranked(unblockers),
		blockedTasks: ranked(blocked.sort(byAge)),
		stalledWipTasks: ranked(stalledTasks.sort(byTimeSinceUpdate)),
		staleBacklogTasks: ranked(stale.sort(byTimeSinceUpdate)),
		overdueTasks: ranked(overdue.sort(byDueDate)),
		dueSoonTasks: ranked(dueSoon.sort(byDueDate)),
	};
	return { bottlenecks, transitiveMap, openBugCount, unassignedReadyCount };
}

function summarizeWaiting({
	questions,
	decisions,
	drafts,
	downstreamBlockedByQuestionsCount,
	humanResponseTime,
}: Pick<
	StatisticsSnapshot["waiting"],
	"questions" | "decisions" | "drafts" | "downstreamBlockedByQuestionsCount" | "humanResponseTime"
>): StatisticsSnapshot["waiting"] {
	questions.sort(
		(a, b) =>
			b.downstreamBlockedCount - a.downstreamBlockedCount ||
			b.waitingDays - a.waitingDays ||
			compareTaskRefsDeterministically(a.task, b.task),
	);
	decisions.sort((a, b) => b.waitingDays - a.waitingDays || a.id.localeCompare(b.id, undefined, { numeric: true }));
	drafts.sort((a, b) => b.ageDays - a.ageDays || a.id.localeCompare(b.id, undefined, { numeric: true }));
	return {
		total: countWaiting(questions.length, decisions.length, drafts.length),
		openQuestionsCount: questions.reduce((count, row) => count + 1 + row.additionalQuestions, 0),
		tasksWithQuestionsCount: questions.length,
		downstreamBlockedByQuestionsCount,
		proposedDecisionsCount: decisions.length,
		draftCount: drafts.length,
		oldestQuestionDays: questions.reduce((max, q) => Math.max(max, q.waitingDays), 0),
		oldestDraftDays: drafts.reduce((max, d) => Math.max(max, d.ageDays), 0),
		humanResponseTime,
		questions,
		decisions,
		drafts,
	};
}

function projectWaiting(
	input: ProjectStatisticsInput,
	rows: readonly StatisticsTask[],
	now: Date,
	transitiveMap: ReadonlyMap<string, ReadonlySet<string>>,
	responseTimeHours: readonly number[],
): StatisticsSnapshot["waiting"] {
	const decisions = input.decisions ?? [];
	const drafts = input.drafts ?? [];
	// Human waiting bottlenecks: pair the oldest unanswered question's body, date, and age consistently
	const questionBlockedDownstream = new Set<string>();
	const waitingQuestions: WaitingQuestionItem[] = [];
	for (const { task, ref, completed, canonicalId } of rows) {
		if (completed || !ref.needsFeedback) continue;
		const openList = unansweredQuestions(task);
		if (openList.length === 0) continue;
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
		const trans = transitiveMap.get(canonicalId);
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
		});
	const waitingDrafts: WaitingDraftItem[] = drafts.map((draft) => {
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
	});
	return summarizeWaiting({
		questions: waitingQuestions,
		decisions: proposedDecisions,
		drafts: waitingDrafts,
		downstreamBlockedByQuestionsCount: questionBlockedDownstream.size,
		humanResponseTime: buildHumanResponseTime(responseTimeHours),
	});
}

/**
 * Compute comprehensive 2.0 statistics for a single project corpus.
 * Pure and deterministic: safe to run on the server, in the CLI/TUI, and in static browser exports.
 */
export function computeProjectStatistics(input: ProjectStatisticsInput): StatisticsSnapshot {
	return projectReport(input).snapshot;
}

// Keep the full counts for workspace health. The public snapshot's totals cover the selected period.
interface ProjectReport {
	input: ProjectStatisticsInput;
	snapshot: StatisticsSnapshot;
	tasksByMilestone: TasksByMilestone;
	weeklyCompletions: number[];
	liveTaskCount: number;
	liveOpenTasks: number;
}

/**
 * A project that owns tasks in a workspace view: the workspace root, a parent with its own records, or a project
 * without children. The view's totals add up exactly these reports, so each task is counted once.
 */
interface TaskOwner {
	id: string;
	name: string;
	lineage: string;
	report: ProjectReport;
}

function projectReport(input: ProjectStatisticsInput): ProjectReport {
	const now = input.referenceDate ?? new Date();

	const windowDays = reportingWindow(input.windowDays);
	const windowCutoff = windowDays !== null ? new Date(now.getTime() - windowDays * DAY_MS) : null;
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

	const { rows, archivedCancelledCount, contestedIds, responseTimeHours } = collectStatisticsTasks(input, {
		now,
		windowCutoff,
		statuses,
		types,
	});
	const { totalTasks, liveStages, distributions } = projectDistributions(rows, {
		statuses,
		priorities,
		configuredPriorities: input.priorities,
		types,
		draftCount: drafts.length,
		windowDraftCount: inWindowDrafts.length,
	});
	const windowStages = distributions.stages;
	const { bottlenecks, transitiveMap, openBugCount, unassignedReadyCount } = projectBottlenecks(rows, statuses, now);
	const waiting = projectWaiting(input, rows, now, transitiveMap, responseTimeHours);
	const activity = reportActivity(rows, now, windowCutoff);
	const completedTasks = windowStages.done;
	const openTasks = Math.max(0, totalTasks - completedTasks);
	const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
	const liveOpenTasks = Math.max(0, rows.length - liveStages.done);

	const { trends, weeklyCompletions } = buildTrendSeries({
		countedTasks: rows,
		decisions,
		now,
		windowDays,
		currentOpenCount: liveOpenTasks,
	});
	const pace = forecastPace(trends);
	trends.estimatedWipWeeks = pace > 0 ? Number((liveStages.inProgress / pace).toFixed(1)) : null;

	const tasksByMilestone = groupByMilestone(rows);
	const milestones = (input.milestones ?? []).map((milestone) => ({
		...milestoneRow(milestone, new Set(tasksOfMilestone(tasksByMilestone, milestone)), pace, now),
		...(input.projectId ? { projectId: input.projectId } : {}),
		...(input.projectName ? { projectName: input.projectName } : {}),
	}));
	const unassignedMilestoneOpenCount = rows.filter(({ ref, completed }) => !completed && !ref.milestone).length;
	const { epics, readyToCloseParents } = epicProgress(input, rows);
	const snapshot: StatisticsSnapshot = {
		schemaVersion: 2,
		scope: {
			kind: "project",
			id: input.projectId ?? ".",
			name: input.projectName ?? "Project",
			path: input.projectPath ?? "",
			projectCount: 1,
			statuses: distributions.statusOrder,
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
			stalledWipCount: bottlenecks.stalledWipTasks.total,
			staleBacklogCount: bottlenecks.staleBacklogTasks.total,
			overdueCount: bottlenecks.overdueTasks.total,
			dueSoonCount: bottlenecks.dueSoonTasks.total,
			openBugCount,
			waitingOnHumanCount: waiting.total,
		},

		waiting,
		trends,
		timings: activity.timings,
		bottlenecks,
		distributions,
		delivery: { milestones, unassignedMilestoneOpenCount, epics },
		rigor: projectRigor(input, rows, readyToCloseParents),
		records: summarizeDocumentsAndDecisions(documents, decisions, decisionStatuses),
		recentRefs: activity.recentRefs,
		totalTasks,
		completedTasks,
		completionPercentage,
		draftCount: windowStages.draft,
		noPriorityCount: distributions.noPriorityCount,
		statusCounts: distributions.statusCounts,
		priorityCounts: distributions.priorityCounts,
		recentActivity: activity.recentActivity,
		projectHealth: activity.projectHealth,
	};
	return { input, snapshot, tasksByMilestone, weeklyCompletions, liveTaskCount: rows.length, liveOpenTasks };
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

function collectWorkspaceReports(input: WorkspaceStatisticsInput, now: Date, windowDays: number | null) {
	const byId = new Map<string, WorkspaceNodeInput>();
	for (const n of input.nodes) {
		if (!byId.has(n.id) || !n.error) byId.set(n.id, n);
	}
	const scopedNodes = subtreeProjectsOfScope(input.nodes, input.scopeId);

	const projects: ProjectReport[] = [];
	const owners: TaskOwner[] = [];
	if (!input.scopeId && input.rootInput) {
		const root = projectReport({
			...input.rootInput,
			projectId: ".",
			projectName: input.scopeName,
			projectPath: input.scopePath,
			treePath: ".",
			windowDays,
			referenceDate: now,
		});
		projects.push(root);
		owners.push({ id: ".", name: input.scopeName, lineage: input.scopeName, report: root });
	}

	// A failed mount can share a project ID with a valid one. Only the exact node owns its report.
	const reportsByNode = new Map<WorkspaceNodeInput, ProjectReport>();
	for (const node of scopedNodes) {
		if (node.error || !node.projectInput) continue;
		const lineage = relativeLineageLabel(node, input.scopeId, byId);
		const report = projectReport({
			...node.projectInput,
			projectId: node.id,
			projectName: lineage,
			projectPath: node.path,
			treePath: node.treePath ?? node.id,
			windowDays,
			referenceDate: now,
		});
		reportsByNode.set(node, report);
		// A parent can own docs, decisions and milestones without owning any tasks.
		projects.push(report);
		if (!node.isSuperproject || node.hasOwnRecords) {
			owners.push({ id: node.id, name: node.name ?? node.id, lineage, report });
		}
	}
	return { byId, scopedNodes, reportsByNode, projects, owners };
}

/** The milestones of all projects. The row of a milestone with links also counts the tasks of its linked milestones. */
function workspaceMilestones(
	reports: readonly ProjectReport[],
	taskSources: WorkspaceStatisticsInput["milestoneTaskSources"],
	windowDays: number | null,
	now: Date,
): MilestoneStatisticsRow[] {
	const reportsByPath = new Map(reports.map((report) => [report.input.projectPath, report]));
	const reportOf = (project: ProjectStatisticsInput) => {
		// The second project with the same name is not in the workspace, but a nested workspace can link to it.
		const report =
			reportsByPath.get(project.projectPath) ?? projectReport({ ...project, windowDays, referenceDate: now });
		reportsByPath.set(project.projectPath, report);
		return report;
	};
	const countSources = (row: MilestoneStatisticsRow, sources: readonly MilestoneTaskSource[]) => {
		const tasks = new Set<StatisticsTask>();
		const projects = new Set<ProjectReport>();
		for (const { project, milestone } of sources) {
			const report = reportOf(project);
			for (const task of tasksOfMilestone(report.tasksByMilestone, milestone)) {
				tasks.add(task);
				projects.add(report);
			}
		}
		const snapshots = [...projects].map((report) => report.snapshot);
		const projectWeeks = [...projects].map((report) => report.weeklyCompletions);
		const pace = forecastPace(combinedPace(snapshots, projectWeeks, windowDays));
		return { ...row, ...milestoneRow(row, tasks, pace, now) };
	};
	return reports.flatMap(({ input, snapshot }) =>
		snapshot.delivery.milestones.map((row) => {
			const sources = taskSources?.get(milestoneLinkKey(input.projectPath ?? "", row.id));
			return sources ? countSources(row, sources) : row;
		}),
	);
}

function liveWork(projects: readonly ProjectReport[]) {
	const live = { total: 0, open: 0, ready: 0, inProgress: 0, blocked: 0 };
	for (const { snapshot, liveTaskCount, liveOpenTasks } of projects) {
		live.total += liveTaskCount;
		live.open += liveOpenTasks;
		live.ready += snapshot.summary.readyCount;
		live.inProgress += snapshot.summary.inProgressCount;
		live.blocked += snapshot.summary.blockedCount;
	}
	return live;
}

/**
 * The health of a group of reports by the rule every portfolio row uses. Questions are counted from `questionSnaps`,
 * because a parent can hold questions on records without owning tasks.
 */
function reportsHealth(reports: readonly ProjectReport[], questionSnaps: readonly StatisticsSnapshot[]) {
	const live = liveWork(reports);
	const snaps = reports.map((report) => report.snapshot);
	const sum = (from: readonly StatisticsSnapshot[], count: (snap: StatisticsSnapshot) => number) =>
		from.reduce((total, snap) => total + count(snap), 0);
	return classifyProjectArchetype({
		totalTasks: live.total,
		openTasks: live.open,
		readyCount: live.ready,
		inProgressCount: live.inProgress,
		blockedCount: live.blocked,
		stalledWipCount: sum(snaps, (snap) => snap.summary.stalledWipCount),
		openQuestionsCount: sum(questionSnaps, (snap) => snap.waiting.openQuestionsCount),
		tasksWithQuestionsCount: sum(questionSnaps, (snap) => snap.waiting.tasksWithQuestionsCount),
		createdLast30d: sum(snaps, (snap) => snap.trends.createdLast30d),
		completedLast30d: sum(snaps, (snap) => snap.trends.completedLast30d),
		updatedLast30d: sum(snaps, (snap) => snap.trends.updatedLast30d),
	});
}

/** Each task owner's own open tasks: the open task chart draws one tile per entry. */
function openTasksByProject(owners: readonly TaskOwner[]): PortfolioOwnOpenTasks[] {
	return owners
		.filter(({ report }) => report.snapshot.summary.openTasks > 0)
		.map(({ id, name, lineage, report }) => {
			const { summary, distributions } = report.snapshot;
			return {
				id,
				name,
				lineage,
				openTasks: summary.openTasks,
				stages: { ready: distributions.stages.ready },
				completedTasks: summary.completedTasks,
				totalTasks: summary.totalTasks,
				completionPercentage: summary.completionPercentage,
				archetype: reportsHealth([report], [report.snapshot]).archetype,
			};
		});
}

function workspacePortfolio(
	input: WorkspaceStatisticsInput,
	reports: ReturnType<typeof collectWorkspaceReports>,
	trends: StatisticsSnapshot["trends"],
) {
	const { byId, scopedNodes, reportsByNode } = reports;
	const sparkKeys = trends.weeklySeries.slice(-8).map((point) => point.weekStart);
	const archetypeCounts = emptyArchetypeCounts();
	const portfolioNodes: WorkspacePortfolioNode[] = scopedNodes
		.filter((node) => node.id !== input.scopeId)
		.map((node) => {
			const lineage = relativeLineageLabel(node, input.scopeId, byId);
			if (node.error) {
				return buildErrorPortfolioNode(node, lineage);
			}

			const subtreeNodes = node.isSuperproject ? subtreeProjectsOfScope(input.nodes, node.id) : [node];
			const subtreeReports = subtreeNodes
				.filter((n) => !n.isSuperproject || n.hasOwnRecords)
				.map((n) => reportsByNode.get(n))
				.filter((report): report is ProjectReport => report !== undefined);
			const subtreeSnaps = subtreeReports.map((report) => report.snapshot);
			const domainSelfSnap = reportsByNode.get(node)?.snapshot;
			const waitingSourceSnaps =
				domainSelfSnap && !subtreeSnaps.includes(domainSelfSnap) ? [domainSelfSnap, ...subtreeSnaps] : subtreeSnaps;

			const nodeStages = sumStageBreakdowns(subtreeSnaps.map((s) => s.distributions.stages));
			const nodeTotal = subtreeSnaps.reduce((s, snap) => s + snap.summary.totalTasks, 0);
			const nodeDone = nodeStages.done;
			const nodeOpen = Math.max(0, nodeTotal - nodeDone);
			const nodePct = nodeTotal > 0 ? Math.round((nodeDone / nodeTotal) * 100) : 0;

			const nodeQuestions = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.openQuestionsCount, 0);
			const nodeDecisions = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.proposedDecisionsCount, 0);
			const nodeDrafts = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.draftCount, 0);
			const nodeWaiting = waitingSourceSnaps.reduce((s, snap) => s + snap.waiting.total, 0);
			const nodeStalled = subtreeSnaps.reduce((s, snap) => s + snap.summary.stalledWipCount, 0);
			const nodeCreatedWindow = subtreeSnaps.reduce((s, snap) => s + snap.trends.createdInWindow, 0);
			const nodeCompletedWindow = subtreeSnaps.reduce((s, snap) => s + snap.trends.completedInWindow, 0);

			const { archetype, archetypeReason, frictionScore } = reportsHealth(subtreeReports, waitingSourceSnaps);

			if (!node.isSuperproject) {
				archetypeCounts[archetype] = (archetypeCounts[archetype] ?? 0) + 1;
			}

			const leadDist = poolAgeDistributions(subtreeSnaps, "leadTime");
			const wipDist = poolAgeDistributions(subtreeSnaps, "activeWipAge");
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

	return { archetypeCounts, nodes: portfolioNodes, openTasksByProject: openTasksByProject(reports.owners) };
}

function workspaceBottlenecks(snapshots: readonly StatisticsSnapshot[]): StatisticsSnapshot["bottlenecks"] {
	const allUnblockers = snapshots.flatMap((s) => s.bottlenecks.unblockers.items).sort(compareUnblockers);

	return {
		blockedByWorkCount: snapshots.reduce((s, snap) => s + snap.bottlenecks.blockedByWorkCount, 0),
		blockedByUnknownCount: snapshots.reduce((s, snap) => s + snap.bottlenecks.blockedByUnknownCount, 0),
		blockedByAbandonedCount: snapshots.reduce((s, snap) => s + snap.bottlenecks.blockedByAbandonedCount, 0),

		unblockers: ranked(allUnblockers),
		blockedTasks: ranked(snapshots.flatMap((s) => s.bottlenecks.blockedTasks.items).sort(byAge)),
		stalledWipTasks: ranked(snapshots.flatMap((s) => s.bottlenecks.stalledWipTasks.items).sort(byTimeSinceUpdate)),
		staleBacklogTasks: ranked(snapshots.flatMap((s) => s.bottlenecks.staleBacklogTasks.items).sort(byTimeSinceUpdate)),
		overdueTasks: ranked(snapshots.flatMap((s) => s.bottlenecks.overdueTasks.items).sort(byDueDate)),
		dueSoonTasks: ranked(snapshots.flatMap((s) => s.bottlenecks.dueSoonTasks.items).sort(byDueDate)),
	};
}

function workspaceWaiting(
	snapshots: readonly StatisticsSnapshot[],
	records: readonly StatisticsSnapshot[],
): StatisticsSnapshot["waiting"] {
	return summarizeWaiting({
		questions: snapshots.flatMap((s) => s.waiting.questions),
		decisions: records.flatMap((s) => s.waiting.decisions),
		drafts: snapshots.flatMap((s) => s.waiting.drafts),
		downstreamBlockedByQuestionsCount: snapshots.reduce(
			(count, s) => count + s.waiting.downstreamBlockedByQuestionsCount,
			0,
		),
		humanResponseTime: poolHumanResponseTimes(snapshots),
	});
}

function workspaceRecords(records: readonly StatisticsSnapshot[]): StatisticsSnapshot["records"] {
	const docsByLabel: Record<string, number> = {};
	const canonicalDocLabel = new Map<string, string>();
	const decsByStatus: Record<string, number> = {};
	for (const snap of records) {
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

	return {
		documents: {
			total: records.reduce((s, snap) => s + snap.records.documents.total, 0),
			active: records.reduce((s, snap) => s + snap.records.documents.active, 0),
			archived: records.reduce((s, snap) => s + snap.records.documents.archived, 0),
			byLabel: docsByLabel,
		},
		decisions: {
			total: records.reduce((s, snap) => s + snap.records.decisions.total, 0),
			active: records.reduce((s, snap) => s + snap.records.decisions.active, 0),
			archived: records.reduce((s, snap) => s + snap.records.decisions.archived, 0),
			byStatus: decsByStatus,
		},
	};
}

function emptyArchetypeCounts(): Record<ProjectArchetype, number> {
	return {
		healthy: 0,
		starved: 0,
		jammed: 0,
		dormant: 0,
		complete: 0,
		empty: 0,
	};
}

function workspaceContestedIds(snapshots: readonly StatisticsSnapshot[]) {
	const ids = new Set<string>();
	for (const { scope } of snapshots) {
		for (const id of scope.contestedIds) ids.add(scope.id === "." ? id : `${scope.id}:${id}`);
	}
	return [...ids].sort();
}

/**
 * Aggregate recursive workspace statistics across nested domains and repositories.
 */
export function computeWorkspaceStatistics(input: WorkspaceStatisticsInput): StatisticsSnapshot {
	const now = input.referenceDate ?? new Date();

	const windowDays = reportingWindow(input.windowDays);
	const reports = collectWorkspaceReports(input, now, windowDays);
	const { scopedNodes, owners, projects, byId } = reports;
	const records = projects.map((report) => report.snapshot);
	const ownerReports = owners.map((owner) => owner.report);
	const snapshots = ownerReports.map((report) => report.snapshot);
	if (snapshots.length === 0) {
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
				archetypeCounts: emptyArchetypeCounts(),
				nodes: errorOnlyNodes,
				openTasksByProject: [],
			},
		};
	}

	const { distributions, types } = workspaceDistributions(snapshots);
	const { stages } = distributions;
	const totalTasks = snapshots.reduce((sum, s) => sum + s.summary.totalTasks, 0);
	const completedTasks = stages.done;
	const openTasks = Math.max(0, totalTasks - completedTasks);
	const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

	const live = liveWork(ownerReports);
	const waiting = workspaceWaiting(snapshots, records);
	const bottlenecks = workspaceBottlenecks(snapshots);
	const trends = mergeTrends({
		snapshots,
		projectWeeks: ownerReports.map((report) => report.weeklyCompletions),
		windowDays,
		liveOpenTotal: live.open,
		liveInProgressTotal: live.inProgress,
	});
	const leafProjectCount = scopedNodes.filter((n) => !n.isSuperproject && !n.error).length || snapshots.length;
	const leadDist = poolAgeDistributions(snapshots, "leadTime");

	return {
		schemaVersion: 2,
		scope: {
			kind: "workspace",
			id: input.scopeId ?? ".",
			name: input.scopeName,
			path: input.scopePath,
			projectCount: leafProjectCount,

			statuses: distributions.statusOrder,
			priorities: distributions.priorityOrder,
			types,
			contestedIds: workspaceContestedIds(snapshots),
			windowDays,
			generatedAt: now.toISOString(),
		},
		summary: {
			totalTasks,
			openTasks,
			completedTasks,
			boardDoneCount: stages.boardDone,
			archivedDoneCount: stages.archivedDone,
			archivedCancelledCount: snapshots.reduce((s, snap) => s + snap.summary.archivedCancelledCount, 0),
			completionPercentage,
			draftCount: stages.draft,
			readyCount: live.ready,
			unassignedReadyCount: snapshots.reduce((s, snap) => s + snap.summary.unassignedReadyCount, 0),
			inProgressCount: live.inProgress,
			blockedCount: live.blocked,
			stalledWipCount: bottlenecks.stalledWipTasks.total,
			staleBacklogCount: bottlenecks.staleBacklogTasks.total,
			overdueCount: bottlenecks.overdueTasks.total,
			dueSoonCount: bottlenecks.dueSoonTasks.total,
			openBugCount: snapshots.reduce((s, snap) => s + snap.summary.openBugCount, 0),
			waitingOnHumanCount: waiting.total,
		},

		waiting,
		trends,
		timings: {
			leadTime: leadDist,
			activeWipAge: poolAgeDistributions(snapshots, "activeWipAge"),
			backlogAge: poolAgeDistributions(snapshots, "backlogAge"),
		},

		bottlenecks,
		distributions,
		delivery: {
			milestones: workspaceMilestones(projects, input.milestoneTaskSources, windowDays, now),
			unassignedMilestoneOpenCount: snapshots.reduce((s, snap) => s + snap.delivery.unassignedMilestoneOpenCount, 0),
			epics: snapshots.flatMap((s) => s.delivery.epics).sort((a, b) => b.totalSubtasks - a.totalSubtasks),
		},

		rigor: workspaceRigor(snapshots, records),
		records: workspaceRecords(records),
		portfolio: workspacePortfolio(input, reports, trends),
		recentRefs: {
			created: snapshots
				.flatMap((s) => s.recentRefs.created)
				.sort((a, b) => (parseDateSafe(b.createdDate)?.getTime() ?? 0) - (parseDateSafe(a.createdDate)?.getTime() ?? 0))
				.slice(0, 8),
			updated: snapshots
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

		noPriorityCount: distributions.noPriorityCount,
		statusCounts: distributions.statusCounts,
		priorityCounts: distributions.priorityCounts,
		recentActivity: {
			created: snapshots
				.flatMap((s) => s.recentActivity.created)
				.sort((a, b) => (parseDateSafe(b.createdDate)?.getTime() ?? 0) - (parseDateSafe(a.createdDate)?.getTime() ?? 0))
				.slice(0, 5),
			updated: snapshots
				.flatMap((s) => s.recentActivity.updated)
				.sort((a, b) => (parseDateSafe(b.updatedDate)?.getTime() ?? 0) - (parseDateSafe(a.updatedDate)?.getTime() ?? 0))
				.slice(0, 5),
		},
		projectHealth: {
			averageTaskAge: leadDist.averageDays,
			staleTasks: snapshots.flatMap((s) => s.projectHealth.staleTasks).slice(0, 5),
			blockedTasks: snapshots.flatMap((s) => s.projectHealth.blockedTasks).slice(0, 5),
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
		dependencyTasks: archivedDependencyStatuses,
		milestones,
		documents: docs,
		decisions,
		windowDays: options.windowDays,
	});
}
