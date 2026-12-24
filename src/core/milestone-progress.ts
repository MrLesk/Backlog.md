/**
 * The milestones `milestone list` shows, for one project or for every project of a workspace. The progress of a
 * milestone counts its own tasks and those of every milestone it is linked to (src/core/milestone-links.ts).
 */
import { DEFAULT_STATUSES } from "../constants/index.ts";
import type { Milestone, MilestoneBucket } from "../types/index.ts";
import { Core } from "./backlog.ts";
import {
	buildMilestoneBuckets,
	collectArchivedMilestoneKeys,
	milestoneKey,
	milestoneProgress,
} from "./milestone-lifecycle.ts";
import { type MilestoneLink, milestoneLinkKey, readMilestoneLinks, uniqueMilestoneLinks } from "./milestone-links.ts";
import {
	collectRows,
	loadReadableScopes,
	projectNamer,
	type ReadableSubprojectScope,
	type WorkspaceRead,
} from "./superproject-queries.ts";

/** The project of a row, named as in the other workspace lists. */
interface RowProject {
	subproject: string;
	treePath: string;
	projectName: string;
}

export interface MilestoneRow extends RowProject {
	id: string;
	title: string;
	dueDate?: string;
	archived: boolean;
	linkedMilestones: LinkedMilestoneRow[];
	total: number;
	doneCount: number;
	progress: number;
	isCompleted: boolean;
}

/** A link that cannot be followed. Its row shows the reason, because the milestone is unknown. */
export interface BrokenMilestoneLinkRow extends RowProject {
	id: string;
	error: string;
}

export type LinkedMilestoneRow = MilestoneRow | BrokenMilestoneLinkRow;

/** What a list covers: every project of the workspace, or only the project at `workspace.root` itself. */
export interface MilestoneListScope {
	workspace: WorkspaceRead;
	ownRecordsOnly: boolean;
}

/** The rows of `milestone list`. */
export async function listMilestones(
	scope: MilestoneListScope,
): Promise<{ active: MilestoneRow[]; completed: MilestoneRow[] }> {
	const rows = await readRows(scope, { archived: false });
	return { active: rows.filter((row) => !row.isCompleted), completed: rows.filter((row) => row.isCompleted) };
}

/** The rows of `milestone list --archived`. */
export async function listArchivedMilestones(scope: MilestoneListScope): Promise<MilestoneRow[]> {
	return await readRows(scope, { archived: true });
}

/** A milestone of a listed project. */
interface ProjectMilestone extends RowProject {
	/** The project's folder. */
	root: string;
	milestone: ListedMilestone;
	archived: boolean;
	links: MilestoneLink[];
}

type ListedMilestone = Pick<Milestone, "id" | "title" | "dueDate" | "projectMilestones">;

/** In a workspace, a project that cannot be read is left out with a warning. */
async function readRows(
	{ workspace, ownRecordsOnly }: MilestoneListScope,
	{ archived }: { archived: boolean },
): Promise<MilestoneRow[]> {
	const reader = new MilestoneReader(await projectNamer(workspace.namedFrom ?? workspace.root));
	const read = (project: ReadableSubprojectScope) => reader.readMilestones(project, archived);
	const projects = await loadReadableScopes(workspace, { subprojectFilter: ownRecordsOnly ? "." : undefined });
	const milestones = ownRecordsOnly
		? (await Promise.all(projects.map(read))).flat()
		: await collectRows(projects, read);
	return await Promise.all(withoutLinked(milestones).map((milestone) => reader.toRow(milestone)));
}

/** Leaves out the milestones that are shown below another one of the list. */
function withoutLinked(milestones: ProjectMilestone[]): ProjectMilestone[] {
	const shownBelow = new Set<string>();
	const isShownBelow = ({ root, milestone }: ProjectMilestone) => shownBelow.has(milestoneLinkKey(root, milestone.id));
	for (const milestone of milestones) {
		// Two milestones can be linked to each other. Then the first one stays.
		if (isShownBelow(milestone)) continue;
		for (const { key } of uniqueMilestoneLinks(milestone.links)) shownBelow.add(key);
	}
	return milestones.filter((milestone) => !isShownBelow(milestone));
}

interface ProjectRecords {
	projectName?: string;
	/** As the project lists them on its own. One can also be a value that only tasks name, without a milestone file. */
	active: ListedMilestone[];
	archived: ListedMilestone[];
	/** The project's tasks grouped by milestone. Archived milestones that have tasks have a group too. */
	buckets: MilestoneBucket[];
}

/** Reads the milestones of one list and builds their rows. */
class MilestoneReader {
	/** By project folder, so the tasks of a project are read once. */
	private readonly projects = new Map<string, Promise<ProjectRecords>>();

	constructor(private readonly nameProject: Awaited<ReturnType<typeof projectNamer>>) {}

	async readMilestones(project: ReadableSubprojectScope, archived: boolean): Promise<ProjectMilestone[]> {
		const { id: subproject, treePath, root } = project;
		const records = await this.readProject(root);
		const projectName = project.name ?? records.projectName ?? subproject;
		const milestones: ProjectMilestone[] = [];
		for (const milestone of archived ? records.archived : records.active) {
			const links = await this.readLinks(root, milestone, treePath);
			milestones.push({ subproject, treePath, projectName, root, milestone, archived, links });
		}
		return milestones;
	}

	async toRow({ root, milestone, links, ...row }: ProjectMilestone): Promise<MilestoneRow> {
		const { id, title, dueDate } = milestone;
		const linkedMilestones = await Promise.all(links.map((link) => this.toLinkedRow(link)));
		return { ...row, id, title, dueDate, linkedMilestones, ...(await this.countTasks(root, milestone)) };
	}

	private async toLinkedRow(link: MilestoneLink): Promise<LinkedMilestoneRow> {
		const { project, target, links } = link;
		const nameInOwner = { id: link.projectKey, treePath: link.treePath };
		const { id, treePath } = project ? await this.nameProject(project.path, nameInOwner) : nameInOwner;
		const rowProject = { subproject: id, treePath, projectName: project?.name ?? id };
		if ("error" in target) return { ...rowProject, id: link.milestoneId, error: target.error };
		return await this.toRow({ ...rowProject, ...target, links });
	}

	/**
	 * The progress rule. A milestone with a broken link is never complete, because the tasks behind it are unknown.
	 * It reads the links from this milestone on, because a row inside a circle of links does not have all of them.
	 */
	private async countTasks(root: string, milestone: ListedMilestone) {
		const counted = [{ root, milestone }];
		let hasBrokenLink = false;
		for (const { target } of uniqueMilestoneLinks(await this.readLinks(root, milestone))) {
			if ("error" in target) hasBrokenLink = true;
			else counted.push(target);
		}
		let total = 0;
		let doneCount = 0;
		for (const source of counted) {
			const { buckets } = await this.readProject(source.root);
			const bucket = buckets.find(({ key }) => key === milestoneKey(source.milestone.id));
			total += bucket?.total ?? 0;
			doneCount += bucket?.doneCount ?? 0;
		}
		const isCompleted = total > 0 && doneCount === total && !hasBrokenLink;
		return { total, doneCount, progress: milestoneProgress(doneCount, total), isCompleted };
	}

	/** A link to a project whose tasks cannot be read counts as broken. */
	private async readLinks(root: string, milestone: ListedMilestone, ownerPath?: string): Promise<MilestoneLink[]> {
		return await readMilestoneLinks(root, milestone, { ownerPath, checkProject: (linked) => this.readProject(linked) });
	}

	private readProject(root: string): Promise<ProjectRecords> {
		const records = this.projects.get(root) ?? loadProject(root);
		this.projects.set(root, records);
		return records;
	}
}

async function loadProject(root: string): Promise<ProjectRecords> {
	const core = new Core(root);
	await core.ensureConfigLoaded();
	const [tasks, milestones, archived, config] = await Promise.all([
		core.queryTasks(),
		core.filesystem.listMilestones(),
		core.filesystem.listArchivedMilestones(),
		core.filesystem.loadConfig(),
	]);
	const statuses = config?.statuses ?? [...DEFAULT_STATUSES];
	const buckets = buildMilestoneBuckets(tasks, milestones, statuses, { archivedMilestones: archived });
	const archivedKeys = new Set(collectArchivedMilestoneKeys(archived, milestones));
	const active = buckets
		.filter((bucket) => !bucket.isNoMilestone && !archivedKeys.has(bucket.key))
		.map(({ key, milestone: id, label }) => {
			const milestone = milestones.find((candidate) => milestoneKey(candidate.id) === key);
			return { ...milestone, id: id ?? label, title: label };
		});
	return { projectName: config?.projectName, active, archived, buckets };
}
