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
import { type MilestoneRef, milestoneKey, milestoneLinkKey } from "./milestone-lifecycle.ts";

/** One entry of `project_milestones`. */
export interface MilestoneLink {
	/** The same for every link to one milestone, see {@link milestoneLinkKey}. */
	key: string;
	/** The project's key in the workspace that owns the link. */
	projectKey: string;
	/** The project's path in the workspace tree. */
	treePath: string;
	milestoneId: string;
	/** Missing when the workspace has no project with that key. */
	project?: WorkspaceProject;
	target: LinkTarget;
	/** The links of the linked milestone, when its project is a workspace too. */
	links: MilestoneLink[];
}

/** The linked milestone, or why the link cannot be followed. */
type LinkTarget = { root: string; milestone: Milestone; archived: boolean } | { error: string };

interface ReadLinksOptions {
	/** The tree path of the workspace that owns the links. The tree paths of its projects start with it. */
	ownerPath?: string;
	/** Fails for a project folder the caller cannot use. The link then has the error and is not followed. */
	checkProject?: (root: string) => Promise<unknown>;
}

/** The project a stored link names. A project that cannot be read never hides a readable one with the same key. */
export function findLinkedProject(projects: WorkspaceProject[], projectKey: string): WorkspaceProject | undefined {
	const sameKey = projects.filter((project) => project.id === projectKey);
	return sameKey.find((project) => !project.error) ?? sameKey[0];
}

/**
 * Reads the links of `milestone`, a milestone of the project at `ownerRoot`, each with the links of the milestone it
 * leads to. `above` holds the milestones on the way down. A link that leads back to one of them is left out, so
 * links in a circle end.
 */
export async function readMilestoneLinks(
	ownerRoot: string,
	milestone: Pick<Milestone, "id" | "projectMilestones">,
	{ ownerPath = ".", checkProject }: ReadLinksOptions = {},
	above: string[] = [],
): Promise<MilestoneLink[]> {
	if (!milestone.projectMilestones?.length) return [];
	const path = [...above, milestoneLinkKey(ownerRoot, milestone.id)];
	const projects = await resolveSubprojectTree(ownerRoot);
	const links = await mapWorkspaceProjects(milestone.projectMilestones, async (reference) => {
		const { project: projectKey = "", id: milestoneId } = splitProjectReference(reference);
		const project = findLinkedProject(projects, projectKey);
		const pathInOwner = project?.treePath ?? projectKey;
		const treePath = ownerPath === "." ? pathInOwner : `${ownerPath}/${pathInOwner}`;
		const key = milestoneLinkKey(project?.path ?? treePath, milestoneId);
		if (path.includes(key)) return [];
		const target = await readLinkTarget(project, milestoneId, checkProject);
		const links =
			"error" in target
				? []
				: await readMilestoneLinks(target.root, target.milestone, { ownerPath: treePath, checkProject }, path);
		return [{ key, projectKey, treePath, milestoneId, project, target, links }];
	});
	return links.flat();
}

/** Every link in a tree of links, also below nested workspaces. A milestone with several links to it counts once. */
export function uniqueMilestoneLinks(links: MilestoneLink[]): MilestoneLink[] {
	const found = new Map<string, MilestoneLink>();
	for (const link of links.flatMap((top) => [top, ...uniqueMilestoneLinks(top.links)])) {
		if (!found.has(link.key)) found.set(link.key, link);
	}
	return [...found.values()];
}

interface CountedMilestone {
	root: string;
	milestone: MilestoneRef;
	/** The link that leads to it. Missing for the milestone whose links were read. */
	link?: MilestoneLink;
}

/**
 * Every milestone that `milestone` counts: itself and the milestones its links lead to, on every level. A link that
 * cannot be followed counts nothing.
 */
export function countedMilestones(root: string, milestone: MilestoneRef, links: MilestoneLink[]): CountedMilestone[] {
	const linked = uniqueMilestoneLinks(links).flatMap((link) =>
		"error" in link.target ? [] : [{ root: link.target.root, milestone: link.target.milestone, link }],
	);
	return [{ root, milestone }, ...linked];
}

async function readLinkTarget(
	project: WorkspaceProject | undefined,
	milestoneId: string,
	checkProject: ReadLinksOptions["checkProject"],
): Promise<LinkTarget> {
	if (!project) return { error: "The project is not in this workspace." };
	if (!existsSync(project.path)) return { error: "The project folder is missing." };
	if (project.error) return { error: project.error };
	const files = new FileSystem(project.path);
	const isLinked = (milestone: Milestone) => milestoneKey(milestone.id) === milestoneKey(milestoneId);
	const active = (await files.listMilestones()).find(isLinked);
	const milestone = active ?? (await files.listArchivedMilestones()).find(isLinked);
	if (!milestone) return { error: "The project has no milestone with this ID." };
	try {
		await checkProject?.(project.path);
	} catch (error) {
		return { error: error instanceof Error ? error.message : String(error) };
	}
	return { root: project.path, milestone, archived: !active };
}
