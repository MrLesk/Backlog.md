import type { Task } from "../types/index.ts";
import { normalizePriorityValue } from "../utils/priority-config.ts";
import {
	createReadinessGraph,
	formatReadinessBlockers,
	getTaskReadiness,
	type ReadinessGraph,
	type TaskReadiness,
} from "../utils/readiness.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { unansweredQuestions } from "../utils/task-questions.ts";
import { resolveTaskTypeValue } from "../utils/task-type-config.ts";
import { isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import type { ProjectStatisticsInput, StatisticsTask, StatisticsTaskRef } from "./statistics-model.ts";
import { diffDaysFloor, diffHoursExact, isDateWithinBounds, parseDateSafe } from "./statistics-time.ts";

function buildTaskIndex(input: ProjectStatisticsInput, statuses: readonly string[]) {
	const seenIds = new Set<string>();
	const contested = new Set<string>();
	for (const id of input.ambiguousIds ?? []) contested.add(canonicalTaskId(id));
	const board: Task[] = [];
	const archived: Task[] = [];
	for (const task of input.tasks) {
		const id = canonicalTaskId(task.id);
		if (seenIds.has(id)) contested.add(id);
		seenIds.add(id);
		if (task.source === "archived") archived.push(task);
		else board.push(task);
	}
	// A published site carries the statuses of archived dependencies without publishing their full task records.
	const dependencies = (input.dependencyTasks ?? []).filter((record) => !seenIds.has(canonicalTaskId(record.id)));
	const graph = createReadinessGraph({
		tasks: board,
		archivedTasks: [...archived, ...dependencies],
		statuses,
		ambiguousIds: contested,
	});
	return { contested, graph };
}

function classifyBlockerDetails(
	task: Task,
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
		if (graph.isArchivedRecord(depId, task)) abandonedDependencies.push(depId);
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

interface ProjectOptions {
	now: Date;
	windowCutoff: Date | null;
	types: readonly string[];
	statuses: readonly string[];
}

function readTask(
	task: Task,
	input: ProjectStatisticsInput,
	index: ReturnType<typeof buildTaskIndex>,
	options: ProjectOptions,
	completed: boolean,
): StatisticsTask {
	const { now, windowCutoff, types, statuses } = options;
	const canonicalId = canonicalTaskId(task.id);
	const contested = index.contested.has(canonicalId);
	const createdDate = parseDateSafe(task.createdDate);
	const updatedDate = parseDateSafe(task.updatedDate);
	const completionDate = completed ? (updatedDate ?? createdDate) : null;
	const inWindow =
		windowCutoff === null ||
		isDateWithinBounds(createdDate, windowCutoff, now) ||
		isDateWithinBounds(updatedDate, windowCutoff, now);
	const completedInWindow =
		completed && (windowCutoff === null || isDateWithinBounds(completionDate, windowCutoff, now));
	const readiness: TaskReadiness = completed
		? { isReady: false, isBlocked: false, blockingDependencies: [], missingDependencies: [] }
		: getTaskReadiness(task, index.graph);
	const blockers = classifyBlockerDetails(task, readiness, index.graph);
	const type = resolveTaskTypeValue(task.type, types) ?? (task.type?.trim() || null);
	const lastActivity = updatedDate ?? createdDate;
	const inProgress = !completed && !isInitialStatus(task.status, statuses);
	const ref: StatisticsTaskRef = {
		id: task.id,
		title: task.title,
		status: task.status,
		priority: normalizePriorityValue(task.priority) ?? null,
		type,
		assignees: [...(task.assignee ?? [])],
		labels: [...(task.labels ?? [])],
		milestone: task.milestone?.trim() || null,
		createdDate: task.createdDate,
		updatedDate: task.updatedDate ?? null,
		dueDate: task.dueDate ?? null,
		ageDays: createdDate ? diffDaysFloor(now, createdDate) : 0,
		daysSinceUpdate: lastActivity ? diffDaysFloor(now, lastActivity) : 0,
		isReady: readiness.isReady,
		isBlocked: readiness.isBlocked,
		blockingDependencies: readiness.blockingDependencies,
		missingDependencies: readiness.missingDependencies,
		abandonedDependencies: blockers.abandonedDependencies,
		blockerSummary: blockers.blockerSummary,
		needsFeedback: unansweredQuestions(task).length > 0,
		...(task.branch ? { branch: task.branch } : {}),
		...(input.projectId ? { projectId: input.projectId } : {}),
		...(input.projectName ? { projectName: input.projectName } : {}),
		...(input.treePath ? { treePath: input.treePath } : {}),
	};
	return {
		task,
		ref,
		canonicalId,
		contested,
		createdDate,
		updatedDate,
		completionDate,
		inWindow,
		completedInWindow,
		completed,
		inProgress,
		stalled: inProgress && ref.daysSinceUpdate > 14,
		isBug: type?.toLowerCase() === "bug",
		blockedByWork: blockers.openWorkBlockers.length > 0,
	};
}

export function collectStatisticsTasks(input: ProjectStatisticsInput, options: ProjectOptions) {
	const index = buildTaskIndex(input, options.statuses);
	const rows: StatisticsTask[] = [];
	const responseTimeHours: number[] = [];
	let archivedCancelledCount = 0;
	for (const task of input.tasks) {
		// Answer timing includes questions on cancelled tasks too.
		for (const question of task.questions ?? []) {
			const first = question.answers[0];
			if (!first?.createdDate) continue;
			const asked = parseDateSafe(question.createdDate);
			const answered = parseDateSafe(first.createdDate);
			if (asked && answered && answered >= asked) responseTimeHours.push(diffHoursExact(answered, asked));
		}
		if (!task.status) continue;
		const completed = isTerminalStatus(task.status, options.statuses);
		if (task.source === "archived" && !completed) {
			archivedCancelledCount++;
			continue;
		}
		rows.push(readTask(task, input, index, options, completed));
	}
	const contestedIds = [...index.contested].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
	return { rows, archivedCancelledCount, contestedIds, responseTimeHours };
}

export function compareTaskRefsDeterministically(
	a: Pick<StatisticsTaskRef, "id" | "projectId">,
	b: Pick<StatisticsTaskRef, "id" | "projectId">,
): number {
	const projCmp = (a.projectId ?? "").localeCompare(b.projectId ?? "");
	if (projCmp !== 0) return projCmp;
	return a.id.localeCompare(b.id, undefined, { numeric: true });
}
