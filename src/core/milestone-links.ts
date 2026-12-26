/**
 * Links from a milestone of a workspace to milestones of its projects, for example for a release that needs work in
 * several of them. The workspace milestone's file lists them under `project_milestones`. A project does not know its
 * workspace, so nothing in the project points back.
 *
 * A link names the project by its tree path in the workspace: `web::m-1`, or `shop/web::m-1` for the project `web` of
 * the nested workspace `shop`. This is not the path of its folder: the project in `./apps/web` is `web`. The folder
 * name alone is not enough: while `web` is missing, its link would lead to `shop/web`.
 *
 * The tree path starts at the workspace that owns the milestone file. A milestone of `shop` stores `web::m-1` for its
 * own project, so its links are always read with the projects of `shop`, wherever the command runs.
 * When a milestone has a creation key, its link includes it after a #. Deleting a milestone releases the
 * number, so matching the number alone would let an old link update a different milestone.
 */
import { existsSync } from "node:fs";
import { FileSystem } from "../file-system/operations.ts";
import { mapWorkspaceProjects, resolveSubprojectTree, type WorkspaceProject } from "../file-system/workspace.ts";
import type { Milestone } from "../types/index.ts";
import { findLinkedProject } from "../utils/milestone-projects.ts";
import { type MilestoneRef, milestoneKey, milestoneLinkKey } from "./milestone-lifecycle.ts";

/** One entry of `project_milestones`, with the milestone it leads to. */
export interface MilestoneLink {
	/** The same for every link to one milestone, see {@link milestoneLinkKey}. */
	key: string;
	/** The project's tree path in the workspace that owns the link, as the entry has it. */
	treePathInOwner: string;
	/**
	 * The project's tree path in the workspace that is read. For a link of the nested workspace `shop`, it starts with
	 * `shop/`.
	 */
	treePath: string;
	milestoneId: string;
	/** Missing when the workspace that owns the link cannot find it, see {@link findLinkedProject}. */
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

/** The entry of `project_milestones` for a link. `treePathInOwner` is the project's `treePath` in this workspace. */
export function formatMilestoneLink(
	treePathInOwner: string,
	{ id, creationKey }: Pick<Milestone, "id" | "creationKey">,
): string {
	const reference = `${treePathInOwner}::${id}`;
	return creationKey ? `${reference}#${creationKey}` : reference;
}

/** Reads an entry that {@link formatMilestoneLink} wrote. */
export function parseMilestoneLink(reference: string) {
	const [treePath = "", ...idParts] = reference.split("::");
	const target = idParts.join("::");
	const separator = target.indexOf("#");
	return {
		treePathInOwner: treePath.toLowerCase(),
		milestoneId: separator < 0 ? target : target.slice(0, separator),
		creationKey: separator < 0 ? undefined : target.slice(separator + 1),
	};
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
	const wayDown = [...above, milestoneLinkKey(ownerRoot, milestone.id)];
	const projects = await resolveSubprojectTree(ownerRoot);
	const links = await mapWorkspaceProjects(milestone.projectMilestones, async (reference) => {
		const link = parseMilestoneLink(reference);
		const { treePathInOwner, milestoneId } = link;
		const project = findLinkedProject(projects, treePathInOwner);
		const treePath = ownerPath === "." ? treePathInOwner : `${ownerPath}/${treePathInOwner}`;
		const key = milestoneLinkKey(project?.path ?? treePath, milestoneId);
		if (wayDown.includes(key)) return [];
		const target = await readLinkTarget(project, link, checkProject);
		const links =
			"error" in target
				? []
				: await readMilestoneLinks(target.root, target.milestone, { ownerPath: treePath, checkProject }, wayDown);
		return [{ key, treePathInOwner, treePath, milestoneId, project, target, links }];
	});
	return links.flat();
}

/** Every link in a tree of links, also below nested workspaces. A milestone with several links to it counts once. */
export function uniqueMilestoneLinks(links: MilestoneLink[]): MilestoneLink[] {
	const found = new Map<string, MilestoneLink>();
	for (const link of links.flatMap((top) => [top, ...uniqueMilestoneLinks(top.links)])) {
		// A stale link must still mark the release incomplete, even if another path links the replacement.
		const key = "error" in link.target ? `broken:${link.key}` : link.key;
		if (!found.has(key)) found.set(key, link);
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
	{ milestoneId, creationKey }: ReturnType<typeof parseMilestoneLink>,
	checkProject: ReadLinksOptions["checkProject"],
): Promise<LinkTarget> {
	if (!project) return { error: "The workspace cannot find this project." };
	if (!existsSync(project.path)) return { error: "The project folder is missing." };
	if (project.error) return { error: project.error };
	const files = new FileSystem(project.path);
	const isLinked = (milestone: Milestone) => milestoneKey(milestone.id) === milestoneKey(milestoneId);
	const active = (await files.listMilestones()).filter(isLinked);
	const archived = (await files.listArchivedMilestones()).filter(isLinked);
	const [milestone, ...duplicates] = [...active, ...archived];
	if (!milestone) return { error: "The project has no milestone with this ID." };
	if (duplicates.length) return { error: "Several milestone files have this ID." };
	if (milestone.creationKey !== creationKey) return { error: "This ID now belongs to a different milestone." };
	try {
		await checkProject?.(project.path);
	} catch (error) {
		return { error: error instanceof Error ? error.message : String(error) };
	}
	return { root: project.path, milestone, archived: archived.length > 0 };
}
