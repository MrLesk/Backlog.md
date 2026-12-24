import type { LinkedMilestoneRow } from "../core/milestone-progress.ts";
import type { WorkspaceProject } from "../file-system/workspace.ts";

/** The question which projects a workspace milestone is linked to. The browser and the terminal UI both ask it. */
export interface ProjectField {
	choices: ProjectChoice[];
	/** The values of the choices that the milestone is linked to. */
	linked: string[];
}

export interface ProjectChoice {
	/** Names the project for `linkProjects` and `linkedProjects` in src/core/milestones.ts. */
	value: string;
	/** The project's key. */
	id: string;
	name: string;
}

interface ProjectFieldOptions<Project> {
	nameOf: (project: Project) => string;
	/** Projects that the caller has in its list, but that no milestone of the workspace can be linked to. */
	cannotBeLinked?: (project: Project) => boolean;
}

/**
 * The projects that a milestone of a workspace can be linked to, and those it is linked to, also when the link is
 * broken. `projects` are the projects of the workspace, and `links` the linked milestones of the milestone's row.
 *
 * The core finds a project in the workspace that owns the milestone. There, a key or a tree path can name another
 * project than in the list of the caller: `shop/web` is `web` in the workspace `shop`. The folder of a project is the
 * same in both, so the folder names it. Only a link to a project that is not in the workspace any more has no folder,
 * so its key is used.
 */
export function milestoneProjectField<Project extends WorkspaceProject>(
	projects: Project[],
	links: Pick<LinkedMilestoneRow, "subproject" | "treePath" | "projectName">[],
	{ nameOf, cannotBeLinked = () => false }: ProjectFieldOptions<Project>,
): ProjectField {
	const projectOf = ({ treePath }: { treePath: string }) => projects.find((project) => project.treePath === treePath);
	const linkedProjects = new Set(links.map(projectOf));
	const choices = projects
		.filter((project) => linkedProjects.has(project) || (!project.error && !cannotBeLinked(project)))
		.map((project) => ({ value: project.path, id: project.id, name: nameOf(project) }));
	const withoutProject = links
		.filter((link) => !projectOf(link))
		.map(({ subproject, projectName }) => ({ value: subproject, id: subproject, name: projectName }));
	return {
		choices: [...choices, ...withoutProject],
		linked: links.map((link) => projectOf(link)?.path ?? link.subproject),
	};
}
