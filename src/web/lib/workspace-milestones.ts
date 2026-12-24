/**
 * The milestones of the page All tasks, which are the rows of `backlog milestone list` for the open workspace. The core
 * decides which tasks belong to a milestone (src/core/milestone-progress.ts). This file finds the tasks and projects of
 * the page that the rows name, for the milestone filter, its value in the address and the milestone lanes.
 */

import { laneKeyFromMilestone, type MilestoneLane } from "../../core/milestone-lanes.ts";
import { milestoneProgress } from "../../core/milestone-lifecycle.ts";
import type { MilestoneRow } from "../../core/milestone-progress.ts";
import { projectReference, splitProjectReference } from "../../utils/record-reference.ts";
import { milestoneKey } from "../utils/milestones.ts";
import type { WorkspaceProjectView, WorkspaceTaskRow } from "./workspace-overview.ts";

export interface WorkspaceMilestone {
	/** Its value in the address: `m-0` for a milestone of the open workspace, `web::m-0` for one of another project. */
	reference: string;
	title: string;
	/** The project to name after the title. A milestone of the open workspace needs none. */
	project?: { id: string; name: string };
	progress: number;
	isCompleted: boolean;
	/** The tasks it counts, also those of its linked milestones; see workspaceTaskKey. */
	taskKeys: ReadonlySet<string>;
}

export interface WorkspaceMilestones {
	/** The milestones to choose from. Each of them has its own lane. */
	listed: WorkspaceMilestone[];
	/** The milestones linked to a listed one. They belong to its lane, but an address can name them. */
	linked: WorkspaceMilestone[];
}

/** Two projects can use the same task ID. */
function workspaceTaskKey(projectId: string, taskId: string): string {
	return `${projectId}:${taskId}`;
}

/** `workspaceId` is the project whose page is open: `.` for the workspace root, or the key of a nested workspace. */
export function readWorkspaceMilestones(
	rows: MilestoneRow[],
	projects: WorkspaceProjectView[],
	projectName: (project: WorkspaceProjectView) => string,
	workspaceId: string,
): WorkspaceMilestones {
	// The key of a project the page cannot show can be the key of another project too. Its tree path is its own.
	const projectAt = new Map(
		projects.filter((project) => !project.error).map((project) => [project.treePath ?? project.id, project]),
	);
	const toMilestone = (row: MilestoneRow): WorkspaceMilestone[] => {
		const project = projectAt.get(row.treePath);
		if (!project) return [];
		const owner = project.id === workspaceId ? undefined : { id: project.id, name: projectName(project) };
		const taskKeys = row.tasks.flatMap(({ treePath, ids }) => {
			const taskProject = projectAt.get(treePath);
			return taskProject ? ids.map((id) => workspaceTaskKey(taskProject.id, id)) : [];
		});
		return [
			{
				reference: projectReference(owner?.id, row.id),
				title: row.title,
				project: owner,
				progress: row.progress,
				isCompleted: row.isCompleted,
				taskKeys: new Set(taskKeys),
			},
		];
	};
	return { listed: rows.flatMap(toMilestone), linked: rows.flatMap(linkedRows).flatMap(toMilestone) };
}

function linkedRows(row: MilestoneRow): MilestoneRow[] {
	return row.linkedMilestones.flatMap((link) => ("error" in link ? [] : [link, ...linkedRows(link)]));
}

/** The milestone that `reference` names, as a record of the open workspace would write it. */
export function findWorkspaceMilestone(
	{ listed, linked }: WorkspaceMilestones,
	reference: string,
	workspaceId: string,
): WorkspaceMilestone | undefined {
	const keyOf = (value: string) => {
		const { project = workspaceId, id } = splitProjectReference(value);
		return projectReference(project, milestoneKey(id));
	};
	return [...listed, ...linked].find((milestone) => keyOf(milestone.reference) === keyOf(reference));
}

export function countsTask(milestone: WorkspaceMilestone, { project, task }: WorkspaceTaskRow): boolean {
	return milestone.taskKeys.has(workspaceTaskKey(project.id, task.id));
}

/** Whether no milestone counts the task, so it is in the filter and the lane "No milestone". */
export function hasNoMilestone(listed: WorkspaceMilestone[], row: WorkspaceTaskRow): boolean {
	return !listed.some((milestone) => countsTask(milestone, row));
}

/** The rows of each lane by lane key. A task that two listed milestones count is in both lanes. */
export function groupByMilestoneLane(
	rows: WorkspaceTaskRow[],
	listed: WorkspaceMilestone[],
): Map<string, WorkspaceTaskRow[]> {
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

/** The lanes that have tasks, from top to bottom: first the tasks without a milestone, then the listed milestones. */
export function buildWorkspaceMilestoneLanes(rows: WorkspaceTaskRow[], listed: WorkspaceMilestone[]): MilestoneLane[] {
	const milestoneOfLane = new Map(listed.map((milestone) => [laneKeyFromMilestone(milestone.reference), milestone]));
	return [...groupByMilestoneLane(rows, listed)]
		.filter(([, laneRows]) => laneRows.length > 0)
		.map(([key, laneRows]) => {
			const tasks = laneRows.map(({ task }) => task);
			const milestone = milestoneOfLane.get(key);
			if (!milestone) {
				const doneCount = laneRows.filter((row) => row.stage === "completed").length;
				return { key, tasks, progress: milestoneProgress(doneCount, tasks.length), isCompleted: false };
			}
			const { reference, title, progress, isCompleted } = milestone;
			// Two projects can use the same milestone ID, so the lanes of a workspace use the reference as ID.
			return { key, milestone: { id: reference, title }, tasks, progress, isCompleted };
		});
}
