/**
 * The milestones of the pages All tasks and All milestones, which are the rows of `backlog milestone list` for the open
 * workspace. This file names them and finds the projects of the page that the rows name: for the milestone filter and
 * its value in the address of All tasks, and for the project names and the projects to link of All milestones. Which
 * tasks the filter keeps and which lanes All tasks has is decided in src/core/workspace-milestone-lanes.ts.
 */

import type { LinkedMilestoneRow, MilestoneRow } from "../../core/milestone-progress.ts";
import { type BoardMilestone, toBoardMilestone } from "../../core/workspace-milestone-lanes.ts";
import { milestoneProjectField, type ProjectField } from "../../utils/milestone-projects.ts";
import { projectReference, splitProjectReference } from "../../utils/record-reference.ts";
import { relativeLineageLabel } from "../../utils/subproject-tree.ts";
import { milestoneKey } from "../utils/milestones.ts";
import type { WorkspaceProjectView } from "./workspace-overview.ts";

/** How the pages of the workspace name a milestone, next to its title. */
export interface MilestoneName {
	/** Its value in the address: `m-0` for a milestone of the open workspace, `web::m-0` for one of another project. */
	reference: string;
	/** The project to name after the title. A milestone of the open workspace needs none. */
	project?: { id: string; name: string };
}

export interface WorkspaceMilestone extends BoardMilestone, MilestoneName {}

export interface WorkspaceMilestones {
	/** The milestones to choose from. Each of them has its own lane. */
	listed: WorkspaceMilestone[];
	/** The milestones linked to a listed one. They belong to its lane, but an address can name them. */
	linked: WorkspaceMilestone[];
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
		const tasks = row.tasks.filter(({ treePath }) => projectAt.has(treePath));
		return [{ ...toBoardMilestone({ ...row, tasks }, name.reference), project: name.project }];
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

/** The field "Projects" of the milestone dialog. `links` are the linked milestones of the milestone's row. */
export function projectField(
	projects: WorkspaceProjectView[],
	scopeId: string | undefined,
	projectPaths: string[] | undefined,
	links: LinkedMilestoneRow[] = [],
): ProjectField {
	return milestoneProjectField(projects, links, {
		nameOf: projectNamer(projects, scopeId),
		canBeLinked: (project) =>
			projectPaths ? projectPaths.includes(project.path) : !project.error && project.id !== ".",
	});
}
