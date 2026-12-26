import { type BacklogConfig, type Decision, EntityType, type Task, type TaskQuestion } from "../types/index.ts";
import { getPrefixForType } from "../utils/prefix-config.ts";
import type { TaskReadiness } from "../utils/readiness.ts";
import { newestOpenQuestion } from "../utils/task-questions.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import { createStatusResolver, isTerminalStatus } from "../utils/terminal-status.ts";
import { parseStoredUtcDate } from "../utils/utc-timestamp.ts";

/** Count a task once even if it has several open questions. Each proposal and draft needs a separate review. */
export function countWaiting(tasksWithQuestions: number, proposals: number, drafts: number): number {
	return tasksWithQuestions + proposals + drafts;
}

export type OverviewTask = Task & Pick<TaskReadiness, "isReady" | "isBlocked">;

export interface OverviewQuestionEntry {
	task: OverviewTask;
	question: Pick<TaskQuestion, "index" | "createdDate" | "body">;
	more: number;
}

export interface ProjectOverview {
	branch: string | null;
	/** As configured; TaskPrefix shows it in capitals. */
	taskPrefix: string;
	/** The project's configured format for the dates the Overview shows. */
	dateFormat: string;
	workflow: string[];
	statusCounts: Map<string, number>;
	openTasks?: number;
	boardDoneCount?: number;
	inProgress: OverviewTask[];
	upNext: OverviewTask[];
	upNextTotal?: number;
	recentlyCompleted?: OverviewTask[];
	/** One entry per task waiting for an answer, in task-list order, with the question it names (newestOpenQuestion). */
	questionEntries: OverviewQuestionEntry[];
	proposed: Decision[];
	drafts: { count: number; oldest: Task; items?: Task[] } | null;
}

export interface ComputeProjectOverviewInput {
	config: Pick<BacklogConfig, "statuses" | "dateFormat" | "priorities"> & Parameters<typeof getPrefixForType>[1];
	tasks: readonly OverviewTask[];
	openTasks?: number;
	statusCounts: Iterable<[string, number]>;
	branch: string | null;
	decisions: readonly Decision[];
	drafts: readonly Task[];
}

export interface ComputeProjectOverviewLimits {
	upNextLimit?: number;
	recentlyCompletedLimit?: number;
}

function taskRecencyTime(task: Pick<Task, "updatedDate" | "createdDate">): number {
	const raw = task.updatedDate || task.createdDate;
	if (!raw) return Number.NEGATIVE_INFINITY;
	const parsed = parseStoredUtcDate(raw)?.getTime();
	if (parsed !== undefined && !Number.isNaN(parsed)) return parsed;
	const fallback = Date.parse(raw);
	return Number.isNaN(fallback) ? Number.NEGATIVE_INFINITY : fallback;
}

function compareCompletedRecency(left: OverviewTask, right: OverviewTask): number {
	const delta = taskRecencyTime(right) - taskRecencyTime(left);
	if (delta !== 0) return delta;
	return right.id.localeCompare(left.id, undefined, { numeric: true, sensitivity: "base" });
}

/** First readable non-empty line of a task's final summary, stripped of Markdown heading, bullet, and inline markers. */
export function firstSummaryLine(summary: string | undefined): string {
	if (!summary) return "";
	for (const rawLine of summary.split(/\r?\n/)) {
		const cleaned = rawLine
			.trim()
			.replace(/^#{1,6}\s+/, "")
			.replace(/^[-*+]\s+/, "")
			.replace(/[`*]+/g, "")
			.trim();
		if (cleaned.length > 0) return cleaned;
	}
	return "";
}

export function computeProjectOverview(
	input: ComputeProjectOverviewInput,
	limits: ComputeProjectOverviewLimits = {},
): ProjectOverview {
	const upNextLimit = limits.upNextLimit ?? 3;
	const recentlyCompletedLimit = limits.recentlyCompletedLimit ?? 5;
	const statuses = input.config.statuses;
	const intermediate = statuses.slice(1, -1);
	const resolveStatus = createStatusResolver(statuses);
	const ordered = sortTasks([...input.tasks], undefined, input.config.priorities);
	const readyTasks = ordered.filter((task) => Boolean(task.isReady));
	const completedOnBoard = ordered.filter((task) => isTerminalStatus(task.status, statuses));
	const sortedDrafts = [...input.drafts].sort(
		(a, b) => a.createdDate.localeCompare(b.createdDate) || a.id.localeCompare(b.id),
	);
	const oldestDraft = sortedDrafts[0];
	const statusCountMap = new Map(input.statusCounts);
	const computedOpen = ordered.length - completedOnBoard.length;

	return {
		branch: input.branch,
		taskPrefix: getPrefixForType(EntityType.Task, input.config),
		dateFormat: input.config.dateFormat,
		workflow: statuses,
		statusCounts: statusCountMap,
		openTasks: input.openTasks ?? computedOpen,
		boardDoneCount: completedOnBoard.length,
		inProgress: ordered.filter((task) => intermediate.includes(resolveStatus(task.status))),
		upNext: readyTasks.slice(0, upNextLimit),
		upNextTotal: readyTasks.length,
		recentlyCompleted: [...completedOnBoard].sort(compareCompletedRecency).slice(0, recentlyCompletedLimit),
		questionEntries: ordered.flatMap((task) => {
			const open = newestOpenQuestion(task);
			return open ? [{ task, ...open }] : [];
		}),
		proposed: input.decisions.filter(
			(decision) => !decision.archived && decision.status.trim().toLowerCase() === "proposed",
		),
		drafts: oldestDraft ? { count: sortedDrafts.length, oldest: oldestDraft, items: sortedDrafts } : null,
	};
}
