import { formatPriorityLabel } from "../utils/priority-config.ts";
import { createStatusResolver, isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import type {
	AssigneeWorkloadRow,
	LabelBreakdownRow,
	PriorityStatusRow,
	StageBreakdown,
	StatisticsSnapshot,
	StatisticsTask,
	TypeBreakdownRow,
} from "./statistics-model.ts";

const NO_PRIORITY_KEY = "__unprioritized__";

export function emptyStageBreakdown(draft = 0): StageBreakdown {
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

export function sumStageBreakdowns(items: readonly StageBreakdown[]): StageBreakdown {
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

function countStage(stages: StageBreakdown, { completed, task, inProgress, ref }: StatisticsTask) {
	if (completed) {
		stages.done++;
		if (task.source === "archived") stages.archivedDone++;
		else stages.boardDone++;
		return;
	}
	if (ref.isBlocked) {
		stages.blocked++;
		if (inProgress) stages.blockedInProgress++;
		else stages.blockedTodo++;
	}
	if (inProgress) stages.inProgress++;
	else if (!ref.isBlocked) {
		if (ref.isReady) stages.ready++;
		else stages.todoOther++;
	}
}

function priorityRow(priority: string, label: string): PriorityStatusRow {
	return { priority, label, total: 0, ready: 0, blocked: 0, inProgress: 0, done: 0, byStatus: {} };
}
function typeRow(type: string): TypeBreakdownRow {
	return { type, total: 0, open: 0, inProgress: 0, blocked: 0, done: 0 };
}
function assigneeRow(assignee: string): AssigneeWorkloadRow {
	return { assignee, total: 0, open: 0, ready: 0, inProgress: 0, blocked: 0, done: 0 };
}
function labelRow(label: string): LabelBreakdownRow {
	return { label, total: 0, open: 0, done: 0 };
}

function countPriority(priority: PriorityStatusRow, status: string, { ref, completed, inProgress }: StatisticsTask) {
	priority.total++;
	priority.byStatus[status] = (priority.byStatus[status] ?? 0) + 1;
	// This chart uses mutually exclusive categories. A blocked task can also appear in active workload.
	if (completed) priority.done++;
	else if (ref.isBlocked) priority.blocked++;
	else if (inProgress) priority.inProgress++;
	else if (ref.isReady) priority.ready++;
}

function countWork(row: TypeBreakdownRow | AssigneeWorkloadRow, { completed, inProgress, ref }: StatisticsTask) {
	row.total++;
	if (completed) row.done++;
	else {
		row.open++;
		if (inProgress) row.inProgress++;
		if (ref.isBlocked) row.blocked++;
		if ("ready" in row && ref.isReady) row.ready++;
	}
}

function countAssignees(assignees: Map<string, AssigneeWorkloadRow>, item: StatisticsTask) {
	for (const value of item.ref.assignees) {
		const name = value.trim();
		if (!name) continue;
		const key = name.toLowerCase();
		const row = assignees.get(key) ?? assigneeRow(name);
		countWork(row, item);
		assignees.set(key, row);
	}
}

function countLabels(labels: Map<string, LabelBreakdownRow>, item: StatisticsTask) {
	for (const value of item.ref.labels) {
		const name = value.trim();
		if (!name) continue;
		const key = name.toLowerCase();
		const row = labels.get(key) ?? labelRow(name);
		row.total++;
		if (item.completed) row.done++;
		else row.open++;
		labels.set(key, row);
	}
}

function sortedAssignees(assignees: Map<string, AssigneeWorkloadRow>) {
	return [...assignees.values()].sort(
		(a, b) => b.open - a.open || b.total - a.total || a.assignee.localeCompare(b.assignee),
	);
}

function sortedLabels(labels: Map<string, LabelBreakdownRow>) {
	return [...labels.values()].sort((a, b) => b.open - a.open || b.total - a.total || a.label.localeCompare(b.label));
}

export function projectDistributions(
	rows: readonly StatisticsTask[],
	options: {
		statuses: string[];
		priorities: string[];
		configuredPriorities?: readonly string[];
		types: string[];
		draftCount: number;
		windowDraftCount: number;
	},
) {
	const { statuses, priorities, configuredPriorities, types } = options;
	const resolveStatus = createStatusResolver(statuses);
	const statusCounts = new Map(statuses.map((status) => [status, 0]));
	const priorityCounts = new Map(priorities.map((priority) => [priority, 0]));
	const liveStages = emptyStageBreakdown(options.draftCount);
	const stages = emptyStageBreakdown(options.windowDraftCount);
	const byPriority = new Map(
		priorities.map((priority) => [
			priority,
			priorityRow(priority, formatPriorityLabel(priority, configuredPriorities)),
		]),
	);
	const noPriority = priorityRow(NO_PRIORITY_KEY, "No priority");
	const byType = new Map(types.map((type) => [type.toLowerCase(), typeRow(type)]));
	const untyped = typeRow("untyped");
	const assignees = new Map<string, AssigneeWorkloadRow>();
	const labels = new Map<string, LabelBreakdownRow>();
	let totalTasks = 0;
	for (const item of rows) {
		countStage(liveStages, item);
		if (!item.inWindow) continue;
		totalTasks++;
		countStage(stages, item);
		const status = resolveStatus(item.task.status);
		statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);

		const { priority, type } = item.ref;
		if (priority) {
			priorityCounts.set(priority, (priorityCounts.get(priority) ?? 0) + 1);
			const row =
				byPriority.get(priority) ?? priorityRow(priority, formatPriorityLabel(priority, configuredPriorities));
			countPriority(row, status, item);
			byPriority.set(priority, row);
		} else countPriority(noPriority, status, item);
		if (type) {
			const key = type.toLowerCase();
			const row = byType.get(key) ?? typeRow(type);
			countWork(row, item);
			byType.set(key, row);
		} else countWork(untyped, item);
		countAssignees(assignees, item);
		countLabels(labels, item);
	}
	const distributions: StatisticsSnapshot["distributions"] = {
		stages,
		statusOrder: [...statuses, ...[...statusCounts.keys()].filter((key) => !statuses.includes(key))],
		statusCounts: Object.fromEntries(statusCounts),
		priorityOrder: priorities,
		priorityCounts: Object.fromEntries(priorityCounts),
		noPriorityCount: noPriority.total,
		statusByPriority: [...byPriority.values(), noPriority].filter((row) => row.total > 0),
		types: [...byType.values(), untyped].filter((row) => row.total > 0).sort((a, b) => b.total - a.total),
		assignees: sortedAssignees(assignees),
		labels: sortedLabels(labels),
	};
	return { totalTasks, liveStages, distributions };
}

function mergePriority(row: PriorityStatusRow, source: PriorityStatusRow, statuses: readonly string[]) {
	row.total += source.total;
	row.ready += source.ready;
	row.blocked += source.blocked;
	row.inProgress += source.inProgress;
	row.done += source.done;

	// Map custom statuses to three columns. Blocked tasks stay in their column and also count toward the blocked total.
	const inProgress = Object.entries(source.byStatus)
		.filter(([status]) => !isInitialStatus(status, statuses) && !isTerminalStatus(status, statuses))
		.reduce((sum, [, count]) => sum + count, 0);
	const todo = Math.max(0, source.total - inProgress - source.done);
	row.byStatus["To Do"] = (row.byStatus["To Do"] ?? 0) + todo;
	row.byStatus["In Progress"] = (row.byStatus["In Progress"] ?? 0) + inProgress;
	row.byStatus.Done = (row.byStatus.Done ?? 0) + source.done;
}

export function workspaceDistributions(snapshots: readonly StatisticsSnapshot[]) {
	const stages = sumStageBreakdowns(snapshots.map((s) => s.distributions.stages));
	// Use blockedTodo (not blocked, which includes blockedInProgress) so To Do + In Progress + Done === totalTasks
	const mergedStatuses: Record<string, number> = {
		"To Do": stages.ready + stages.blockedTodo + stages.todoOther,
		"In Progress": stages.inProgress,
		Done: stages.done,
	};
	const mergedPriorities: Record<string, number> = { high: 0, medium: 0, low: 0 };
	let noPriorityCount = 0;
	const byPriority = new Map<string, PriorityStatusRow>();
	const byType = new Map<string, TypeBreakdownRow>();
	const assignees = new Map<string, AssigneeWorkloadRow>();
	const labels = new Map<string, LabelBreakdownRow>();

	for (const snap of snapshots) {
		noPriorityCount += snap.noPriorityCount;
		for (const [priority, count] of Object.entries(snap.priorityCounts)) {
			mergedPriorities[priority] = (mergedPriorities[priority] ?? 0) + count;
		}
		for (const item of snap.distributions.statusByPriority) {
			const row = byPriority.get(item.priority) ?? priorityRow(item.priority, item.label);
			mergePriority(row, item, snap.scope.statuses);
			byPriority.set(item.priority, row);
		}
		for (const item of snap.distributions.types) {
			const key = item.type.toLowerCase();
			const row = byType.get(key) ?? typeRow(item.type);
			row.total += item.total;
			row.open += item.open;
			row.inProgress += item.inProgress;
			row.blocked += item.blocked;
			row.done += item.done;
			byType.set(key, row);
		}
		for (const item of snap.distributions.assignees) {
			const key = item.assignee.toLowerCase();
			const row = assignees.get(key) ?? assigneeRow(item.assignee);
			row.total += item.total;
			row.open += item.open;
			row.ready += item.ready;
			row.inProgress += item.inProgress;
			row.blocked += item.blocked;
			row.done += item.done;
			assignees.set(key, row);
		}
		for (const item of snap.distributions.labels) {
			const key = item.label.toLowerCase();
			const row = labels.get(key) ?? labelRow(item.label);
			row.total += item.total;
			row.open += item.open;
			row.done += item.done;
			labels.set(key, row);
		}
	}
	const distributions: StatisticsSnapshot["distributions"] = {
		stages,
		statusOrder: ["To Do", "In Progress", "Done"],
		statusCounts: mergedStatuses,
		priorityOrder: Object.keys(mergedPriorities),
		priorityCounts: mergedPriorities,
		noPriorityCount,
		statusByPriority: [...byPriority.values()].filter((r) => r.total > 0),
		types: [...byType.values()].sort((a, b) => b.total - a.total),
		assignees: sortedAssignees(assignees),
		labels: sortedLabels(labels),
	};
	return { distributions, types: [...byType.values()].map((item) => item.type) };
}
