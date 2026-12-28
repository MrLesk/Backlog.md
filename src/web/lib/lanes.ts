import { createLaneKeyResolver } from "../../core/milestone-lanes.ts";
import type { Milestone, Task } from "../../types";
import { sortTasks, type TaskViewSort } from "../../utils/task-sorting.ts";
import { createStatusResolver, isTerminalStatus } from "../../utils/terminal-status.ts";
import { parseStoredUtcDate } from "../../utils/utc-timestamp.ts";
import { milestoneKey } from "../utils/milestones";

export type LaneMode = "none" | "milestone";

/** The key of the only lane of a board without milestone lanes. */
export const DEFAULT_LANE_KEY = "lane:none";

export function sortTasksForStatus(tasks: Task[], status: string, statuses: readonly string[]): Task[] {
	const completed = isTerminalStatus(status, statuses);

	return tasks.slice().sort((a, b) => {
		// Tasks with ordinal come before tasks without
		if (a.ordinal !== undefined && b.ordinal === undefined) {
			return -1;
		}
		if (a.ordinal === undefined && b.ordinal !== undefined) {
			return 1;
		}

		// Both have ordinals - sort by ordinal value
		if (a.ordinal !== undefined && b.ordinal !== undefined && a.ordinal !== b.ordinal) {
			return a.ordinal - b.ordinal;
		}

		const aDate = completed ? a.updatedDate || a.createdDate : a.createdDate;
		const bDate = completed ? b.updatedDate || b.createdDate : b.createdDate;
		const aTime = parseStoredUtcDate(aDate)?.getTime();
		const bTime = parseStoredUtcDate(bDate)?.getTime();
		if (aTime !== undefined && bTime !== undefined) {
			return completed ? bTime - aTime : aTime - bTime;
		}
		return completed ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
	});
}

function normalizeMilestoneValue(value: string | null): string | undefined {
	if (value === null) return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

export function buildGlobalOrderedTaskIdsForMilestoneLaneReorder(params: {
	tasks: Task[];
	statuses: readonly string[];
	taskId: string;
	targetStatus: string;
	targetMilestone: string | null;
	laneOrderedTaskIds: string[];
}): string[] {
	const targetMilestoneValue = normalizeMilestoneValue(params.targetMilestone);
	const taskId = String(params.taskId || "").trim();
	const targetStatus = String(params.targetStatus || "").trim();

	if (!taskId || !targetStatus) {
		return params.laneOrderedTaskIds;
	}

	const nextTasks = params.tasks.map((task) => {
		if (task.id !== taskId) return task;
		return {
			...task,
			status: targetStatus,
			milestone: targetMilestoneValue,
		};
	});

	const statusTasks = nextTasks.filter((task) => (task.status ?? "") === targetStatus);
	const templateIds = sortTasksForStatus(statusTasks, targetStatus, params.statuses).map((task) => task.id);

	if (templateIds.length === 0) {
		return params.laneOrderedTaskIds;
	}

	const targetMilestoneKey = milestoneKey(targetMilestoneValue);
	const laneTaskIds = new Set(
		statusTasks.filter((task) => milestoneKey(task.milestone) === targetMilestoneKey).map((task) => task.id),
	);

	const laneOrder: string[] = [];
	const laneSeen = new Set<string>();
	for (const id of params.laneOrderedTaskIds) {
		if (!laneTaskIds.has(id)) continue;
		if (laneSeen.has(id)) continue;
		laneSeen.add(id);
		laneOrder.push(id);
	}

	for (const id of templateIds) {
		if (!laneTaskIds.has(id)) continue;
		if (laneSeen.has(id)) continue;
		laneSeen.add(id);
		laneOrder.push(id);
	}

	const merged: string[] = [];
	let laneIndex = 0;
	for (const id of templateIds) {
		if (laneTaskIds.has(id)) {
			const nextLaneId = laneOrder[laneIndex];
			if (nextLaneId) {
				merged.push(nextLaneId);
				laneIndex += 1;
			} else {
				merged.push(id);
			}
			continue;
		}
		merged.push(id);
	}

	if (!laneTaskIds.has(taskId) || !merged.includes(taskId)) {
		return templateIds;
	}

	if (merged.length !== templateIds.length) {
		return templateIds;
	}

	const mergedSet = new Set(merged);
	if (mergedSet.size !== merged.length) {
		return templateIds;
	}

	for (const id of templateIds) {
		if (!mergedSet.has(id)) {
			return templateIds;
		}
	}

	return merged;
}

export function groupTasksByLaneAndStatus(
	mode: LaneMode,
	statuses: string[],
	tasks: Task[],
	milestones: Milestone[] = [],
	archivedMilestones: Milestone[] = [],
	sort: TaskViewSort = "default",
): Map<string, Map<string, Task[]>> {
	const result = new Map<string, Map<string, Task[]>>();
	const laneKeyOf = createLaneKeyResolver(milestones, archivedMilestones);

	const ensureStatusMap = (laneKey: string): Map<string, Task[]> => {
		const existing = result.get(laneKey);
		if (existing) return existing;
		const statusMap = new Map<string, Task[]>();
		for (const status of statuses) {
			statusMap.set(status, []);
		}
		result.set(laneKey, statusMap);
		return statusMap;
	};

	const resolveStatus = createStatusResolver(statuses);
	for (const task of tasks) {
		const statusKey = resolveStatus(task.status ?? "");
		const laneKey = mode === "milestone" ? laneKeyOf(task) : DEFAULT_LANE_KEY;
		const statusMap = ensureStatusMap(laneKey);

		let bucket = statusMap.get(statusKey);
		if (!bucket) {
			bucket = [];
			statusMap.set(statusKey, bucket);
		}
		bucket.push(task);
	}

	for (const [, statusMap] of result) {
		for (const [status, list] of statusMap) {
			statusMap.set(status, sort === "default" ? sortTasksForStatus(list, status, statuses) : sortTasks(list, sort));
		}
	}

	return result;
}
