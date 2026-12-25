/**
 * How the terminal views of a workspace write a milestone: its title and, for a milestone of another project, the name
 * of that project, for example `Redesign · Docs site`.
 */

import blessed from "neo-neo-bblessed";
import type { MilestoneRow } from "../core/milestone-progress.ts";
import type { WorkspaceProject } from "../file-system/workspace.ts";
import { relativeLineageLabel } from "../utils/subproject-tree.ts";
import { clipTitle } from "./task-row.ts";

/** The name of a project, for example `Shop / Storefront`, and `Storefront` where that is too long. */
export interface ProjectNames {
	full: string;
	short: string;
}

/**
 * Names the project of a milestone as the list Switch Project does. `projects` are all projects of the workspace. The
 * workspace itself and a project that is not in it any more have only one name.
 */
export function nameMilestoneProject(
	{ treePath, projectName }: Pick<MilestoneRow, "treePath" | "projectName">,
	projects: WorkspaceProject[],
): ProjectNames {
	const project = projects.find((candidate) => candidate.treePath === treePath);
	if (!project) return { full: projectName, short: projectName };
	const projectsById = new Map(projects.map((candidate) => [candidate.id, candidate]));
	return { full: relativeLineageLabel(project, undefined, projectsById), short: project.name ?? project.id };
}

/** The columns that a title and a project name keep when they share a row. */
const MIN_TITLE_WIDTH = 5;
const MIN_PROJECT_WIDTH = 5;

/**
 * Cuts a title and the project after it to the width of a row. Without room for both, the title is cut first. `project`
 * starts with the separator. It is empty without a project to name, and when the row is too narrow for it.
 */
export function fitMilestoneTitle(
	title: string,
	project: ProjectNames | undefined,
	width: number,
): { title: string; project: string } {
	const separator = " · ";
	const projectRoom = width - MIN_TITLE_WIDTH - separator.length;
	if (!project || projectRoom < MIN_PROJECT_WIDTH) return { title: clipTitle(title, width), project: "" };

	const { stringDisplayWidth } = blessed.unicode;
	const hasRoomForAll = stringDisplayWidth(title + separator + project.full) <= width;
	const note = separator + (hasRoomForAll ? project.full : clipTitle(project.short, projectRoom));
	return { title: clipTitle(title, width - stringDisplayWidth(note)), project: note };
}
