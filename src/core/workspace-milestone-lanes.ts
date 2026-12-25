/**
 * The milestones of a workspace on a board with the tasks of all its projects: which tasks the milestone filter keeps,
 * and which tasks stand in which lane. The page All tasks (web/lib/workspace-milestones.ts) and the Kanban of a
 * workspace in the terminal (ui/views/workspace-board-view.ts) both follow these rules.
 *
 * Which tasks a milestone counts comes from milestone-progress.ts, and which lanes are open from milestone-lanes.ts.
 * The browser loads this file, so it must not import Node modules.
 */

import type { Task } from "../types/index.ts";
import { laneKeyFromMilestone, type MilestoneLane } from "./milestone-lanes.ts";
import { milestoneProgress } from "./milestone-lifecycle.ts";
import type { MilestoneRow } from "./milestone-progress.ts";

/** A task on the board. Two projects can use the same task ID and even the same key, but never the same tree path. */
export interface WorkspaceTask {
	/** In the browser, the workspace itself has no tree path. Its ID `.` is also its tree path. */
	project: { id: string; treePath?: string };
	task: Task;
}

/** A row of `backlog milestone list` as the board needs it. */
export interface BoardMilestone {
	/** Names the milestone in the workspace, because two projects can use the same milestone ID. */
	reference: string;
	title: string;
	progress: number;
	isCompleted: boolean;
	/** The tasks it counts, also those of its linked milestones; see workspaceTaskKey. */
	taskKeys: ReadonlySet<string>;
}

export function toBoardMilestone(row: MilestoneRow, reference: string): BoardMilestone {
	const { title, progress, isCompleted } = row;
	const taskKeys = row.tasks.flatMap(({ treePath, ids }) => ids.map((id) => keyOf(treePath, id)));
	return { reference, title, progress, isCompleted, taskKeys: new Set(taskKeys) };
}

/** Identifies a task in the whole workspace. */
export function workspaceTaskKey({ project, task }: WorkspaceTask): string {
	return keyOf(project.treePath ?? project.id, task.id);
}

function keyOf(treePath: string, taskId: string): string {
	return `${treePath}::${taskId}`;
}

export function countsTask(milestone: BoardMilestone, row: WorkspaceTask): boolean {
	return milestone.taskKeys.has(workspaceTaskKey(row));
}

/** Whether no milestone counts the task, so it is in the filter and the lane "No milestone". */
export function hasNoMilestone(listed: BoardMilestone[], row: WorkspaceTask): boolean {
	return !listed.some((milestone) => countsTask(milestone, row));
}

/** The rows of each lane by lane key. A task that two listed milestones count is in both lanes. */
export function groupByMilestoneLane<Row extends WorkspaceTask>(
	rows: Row[],
	listed: BoardMilestone[],
): Map<string, Row[]> {
	const lanes = new Map([[laneKeyFromMilestone(), rows.filter((row) => hasNoMilestone(listed, row))]]);
	for (const milestone of listed) {
		const laneKey = laneKeyFromMilestone(milestone.reference);
		lanes.set(
			laneKey,
			rows.filter((row) => countsTask(milestone, row)),
		);
	}
	return lanes;
}

/**
 * The lanes that have tasks, from top to bottom: first the tasks without a milestone, then the listed milestones.
 * `isCompleted` tells whether a task is finished in its own project.
 */
export function buildWorkspaceMilestoneLanes<Row extends WorkspaceTask>(
	rows: Row[],
	listed: BoardMilestone[],
	isCompleted: (row: Row) => boolean,
): MilestoneLane[] {
	const milestoneOfLane = new Map(listed.map((milestone) => [laneKeyFromMilestone(milestone.reference), milestone]));
	return [...groupByMilestoneLane(rows, listed)]
		.filter(([, laneRows]) => laneRows.length > 0)
		.map(([key, laneRows]) => {
			const tasks = laneRows.map(({ task }) => task);
			const milestone = milestoneOfLane.get(key);
			if (!milestone) {
				const doneCount = laneRows.filter(isCompleted).length;
				return { key, tasks, progress: milestoneProgress(doneCount, tasks.length), isCompleted: false };
			}
			const { reference, title, progress } = milestone;
			// Two projects can use the same milestone ID, so the lanes of a workspace use the reference as ID.
			const laneMilestone = { id: reference, title };
			return { key, milestone: laneMilestone, tasks, progress, isCompleted: milestone.isCompleted };
		});
}
