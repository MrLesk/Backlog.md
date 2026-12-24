/**
 * Links from a milestone of a workspace to milestones of its projects, for example for a release that needs work in
 * several of them. The workspace milestone's file lists them under `project_milestones`, as `web::m-1`. A project
 * does not know its workspace, so nothing in the project points back.
 *
 * The project keys are those of the workspace that owns the file. A nested workspace can use the same key for
 * another project, so its links are always read with its own projects, wherever the command runs.
 */
import { existsSync } from "node:fs";
import { FileSystem } from "../file-system/operations.ts";
import { mapWorkspaceProjects, resolveSubprojectTree, type WorkspaceProject } from "../file-system/workspace.ts";
import type { Milestone } from "../types/index.ts";
import { splitProjectReference } from "../utils/record-reference.ts";
import { milestoneKey } from "./milestone-lifecycle.ts";

/** One entry of `project_milestones`. */
export interface MilestoneLink {
	/** The project's key and tree path in the workspace that owns the link. */
	projectKey: string;
	treePath: string;
	milestoneId: string;
	/** Missing when the workspace has no project with that key. */
	project?: WorkspaceProject;
	target: LinkTarget;
}

/** The linked milestone, or why the link cannot be followed. */
type LinkTarget = { root: string; milestone: Milestone; archived: boolean } | { error: string };

/** The project a stored link names. A project that cannot be read never hides a readable one with the same key. */
export function findLinkedProject(projects: WorkspaceProject[], projectKey: string): WorkspaceProject | undefined {
	const sameKey = projects.filter((project) => project.id === projectKey);
	return sameKey.find((project) => !project.error) ?? sameKey[0];
}

/** Reads the milestones that `milestone`, a milestone of the project at `ownerRoot`, is linked to. */
export async function readMilestoneLinks(
	ownerRoot: string,
	milestone: Pick<Milestone, "projectMilestones">,
): Promise<MilestoneLink[]> {
	if (!milestone.projectMilestones?.length) return [];
	const projects = await resolveSubprojectTree(ownerRoot);
	return await mapWorkspaceProjects(milestone.projectMilestones, async (reference) => {
		const { project: projectKey = "", id: milestoneId } = splitProjectReference(reference);
		const project = findLinkedProject(projects, projectKey);
		const treePath = project?.treePath ?? projectKey;
		return { projectKey, treePath, milestoneId, project, target: await readLinkTarget(project, milestoneId) };
	});
}

/**
 * Reads everything `milestone` is linked to, also through the milestones of nested workspaces, each milestone once.
 * The tree paths start at `ownerRoot`.
 */
export async function readAllMilestoneLinks(
	ownerRoot: string,
	milestone: Pick<Milestone, "projectMilestones">,
	found = new Map<string, MilestoneLink>(),
	ownerPath = "",
): Promise<MilestoneLink[]> {
	for (const link of await readMilestoneLinks(ownerRoot, milestone)) {
		const { target, milestoneId } = link;
		const treePath = `${ownerPath}${link.treePath}`;
		const key = `${link.project?.path ?? treePath}::${milestoneKey(milestoneId)}`;
		if (found.has(key)) continue;
		found.set(key, { ...link, treePath });
		if ("milestone" in target) await readAllMilestoneLinks(target.root, target.milestone, found, `${treePath}/`);
	}
	return [...found.values()];
}

async function readLinkTarget(project: WorkspaceProject | undefined, milestoneId: string): Promise<LinkTarget> {
	if (!project) return { error: "The project is not in this workspace." };
	if (!existsSync(project.path)) return { error: "The project folder is missing." };
	if (project.error) return { error: project.error };
	const files = new FileSystem(project.path);
	const isLinked = (milestone: Milestone) => milestoneKey(milestone.id) === milestoneKey(milestoneId);
	const active = (await files.listMilestones()).find(isLinked);
	if (active) return { root: project.path, milestone: active, archived: false };
	const archived = (await files.listArchivedMilestones()).find(isLinked);
	if (archived) return { root: project.path, milestone: archived, archived: true };
	return { error: "The project has no milestone with this ID." };
}
