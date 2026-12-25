/**
 * The milestones of the pages All tasks and All milestones, which are the rows of `backlog milestone list` for the open
 * workspace. The core decides which tasks belong to a milestone (src/core/milestone-progress.ts). This file finds the
 * tasks and projects of the page that the rows name: for the milestone filter, its value in the address and the
 * milestone lanes of All tasks, and for the project names and the projects to link of All milestones.
 */

import { laneKeyFromMilestone, type MilestoneLane } from "../../core/milestone-lanes.ts";
import { milestoneProgress } from "../../core/milestone-lifecycle.ts";
import type { LinkedMilestoneRow, MilestoneRow } from "../../core/milestone-progress.ts";
import { projectReference, splitProjectReference } from "../../utils/record-reference.ts";
import { relativeLineageLabel } from "../../utils/subproject-tree.ts";
import { milestoneKey } from "../utils/milestones.ts";
import type { WorkspaceProjectView, WorkspaceTaskRow } from "./workspace-overview.ts";

/** How the pages of the workspace name a milestone, next to its title. */
export interface MilestoneName {
	/** Its value in the address: `m-0` for a milestone of the open workspace, `web::m-0` for one of another project. */
	reference: string;
	/** The project to name after the title. A milestone of the open workspace needs none. */
	project?: { id: string; name: string };
}

export interface WorkspaceMilestone extends MilestoneName {
	title: string;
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

/** Names a project of the page as the project filter of All tasks does. */
function projectNamer(projects: WorkspaceProjectView[], scopeId?: string) {
	const byId = new Map(projects.map((project) => [project.id, project]));
	return (project: WorkspaceProjectView) => relativeLineageLabel(project, scopeId, byId);
}

/** The projects the page can show. Two projects can have the same key, but each one has its own tree path. */
function projectsByTreePath(projects: WorkspaceProjectView[]): Map<string, WorkspaceProjectView> {
	return new Map(
		projects.filter((project) => !project.error).map((project) => [project.treePath ?? project.id, project]),
	);
}

/**
 * Names the milestones of rows. `projects` are the projects of the page, and `scopeId` is the nested workspace it shows,
 * if any. A row of a project that the page cannot show has no name.
 */
export function milestoneNamer(projects: WorkspaceProjectView[], scopeId?: string) {
	const projectAt = projectsByTreePath(projects);
	const projectName = projectNamer(projects, scopeId);
	return ({ treePath, id }: { treePath: string; id: string }): MilestoneName | undefined => {
		const project = projectAt.get(treePath);
		if (!project) return undefined;
		const owner = project.id === (scopeId ?? ".") ? undefined : { id: project.id, name: projectName(project) };
		return { reference: projectReference(owner?.id, id), project: owner };
	};
}

export function readWorkspaceMilestones(
	rows: MilestoneRow[],
	projects: WorkspaceProjectView[],
	scopeId?: string,
): WorkspaceMilestones {
	const projectAt = projectsByTreePath(projects);
	const nameOf = milestoneNamer(projects, scopeId);
	const toMilestone = (row: MilestoneRow): WorkspaceMilestone[] => {
		const name = nameOf(row);
		if (!name) return [];
		const taskKeys = row.tasks.flatMap(({ treePath, ids }) => {
			const taskProject = projectAt.get(treePath);
			return taskProject ? ids.map((id) => workspaceTaskKey(taskProject.id, id)) : [];
		});
		const { title, progress, isCompleted } = row;
		return [{ ...name, title, progress, isCompleted, taskKeys: new Set(taskKeys) }];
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

/** The field "Projects" of the milestone dialog. */
export interface ProjectField {
	choices: ProjectChoice[];
	/** The values of the choices that the milestone is linked to. */
	linked: string[];
}

export interface ProjectChoice {
	/** Names the project in a request. */
	value: string;
	/** The project's key, for its color. */
	id: string;
	name: string;
}

/**
 * The projects that a milestone of the open workspace can be linked to, and those it is linked to, also when the link is
 * broken. `links` are the linked milestones of its row.
 *
 * The server finds a project in the workspace that owns the milestone. There, a key or a tree path can name another
 * project than on this page: `shop/web` is `web` in the workspace `shop`. The folder of a project is the same in both,
 * so the folder names it. Only a link to a project that is not in the workspace any more has no folder, so its key is
 * used.
 */
export function projectField(
	projects: WorkspaceProjectView[],
	scopeId?: string,
	links: LinkedMilestoneRow[] = [],
): ProjectField {
	const projectName = projectNamer(projects, scopeId);
	const projectOf = (link: LinkedMilestoneRow) => projects.find((project) => project.treePath === link.treePath);
	const linkedProjects = new Set(links.map(projectOf));
	// Two levels can have a project with the same key, and a page of a nested workspace has both among its projects: only
	// the one below the nested workspace can be linked. A project that both workspaces list is one project. It is not
	// below the nested one but can be linked, so this looks for a second project with the same key.
	const isBelowScope = ({ ancestors }: WorkspaceProjectView) => ancestors?.some(({ id }) => id === scopeId);
	const isOfAnotherLevel = (project: WorkspaceProjectView) =>
		!isBelowScope(project) && projects.some((other) => other.id === project.id && isBelowScope(other));
	const canBeLinked = (project: WorkspaceProjectView) =>
		!project.error && project.id !== (scopeId ?? ".") && !isOfAnotherLevel(project);
	const choices = projects
		.filter((project) => linkedProjects.has(project) || canBeLinked(project))
		.map((project) => ({ value: project.path, id: project.id, name: projectName(project) }));
	const withoutProject = links
		.filter((link) => !projectOf(link))
		.map(({ subproject, projectName: name }) => ({ value: subproject, id: subproject, name }));
	return {
		choices: [...choices, ...withoutProject],
		linked: links.map((link) => projectOf(link)?.path ?? link.subproject),
	};
}
