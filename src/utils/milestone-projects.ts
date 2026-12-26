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
 * The project that owns a tree path in the workspace, also when it cannot be read.
 *
 * A workspace can list two folders with the same name while the first one is missing, for example `./web` and
 * `../repos/web`. The name `web` belongs to the first one, because the workspace refuses the second one when the first
 * one is back. A missing `./shop` also owns every tree path below it. Nobody knows its projects, so `shop/web` is not
 * the `web` in `../repos/shop`.
 */
export function findTreePathOwner<Project extends WorkspaceProject>(
	projects: Project[],
	treePath: string,
): Project | undefined {
	// Only a nested workspace that can be read is marked with `isSuperproject`. Its own projects follow it in the list.
	return projects.find(
		(project) =>
			project.treePath === treePath || (treePath.startsWith(`${project.treePath}/`) && !project.isSuperproject),
	);
}

/** The project that a link with this tree path leads to, also when it cannot be read. */
export function findLinkedProject<Project extends WorkspaceProject>(
	projects: Project[],
	treePath: string,
): Project | undefined {
	const owner = findTreePathOwner(projects, treePath);
	return owner?.treePath === treePath ? owner : undefined;
}

/**
 * The projects that a milestone of a workspace can be linked to, and those it is linked to, also when the link is
 * broken. `projects` are the projects of the workspace, and `links` the linked milestones of the milestone's row.
 *
 * The core finds a project in the workspace that owns the milestone. There, a key or a tree path can name another
 * project than in the list of the caller: `shop/web` is `web` in the workspace `shop`. The folder of a project is the
 * same in both, so the folder names it. Only a link to a project that the workspace cannot find has no folder, so its
 * tree path in the link is used.
 */
export function milestoneProjectField<Project extends WorkspaceProject>(
	projects: Project[],
	links: Pick<LinkedMilestoneRow, "subproject" | "treePath" | "projectName">[],
	{ nameOf, cannotBeLinked = () => false }: ProjectFieldOptions<Project>,
): ProjectField {
	const projectOf = ({ treePath }: { treePath: string }) => findLinkedProject(projects, treePath);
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
