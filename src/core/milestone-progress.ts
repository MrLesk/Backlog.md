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

/** A row of `milestone list --archived`, which shows no progress and no linked milestones. */
export type ArchivedMilestoneRow = RowProject & Pick<Milestone, "id" | "title" | "dueDate">;

/** A row of `milestone list`, also for a linked milestone below another one. Only a linked one can be archived. */
export interface MilestoneRow extends ArchivedMilestoneRow {
	archived: boolean;
	linkedMilestones: LinkedMilestoneRow[];
	/** The tasks that `total` counts, also those of the linked milestones. */
	tasks: CountedTasks[];
	total: number;
	doneCount: number;
	progress: number;
	isCompleted: boolean;
}

/** Tasks of one project. Two projects can use the same task ID. */
export interface CountedTasks {
	treePath: string;
	ids: string[];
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

/** Returns the project in a folder when the caller keeps it open with its current tasks. */
type FindOpenProject = (root: string) => Core | undefined;

/**
 * The rows of `milestone list` in the order of the projects, active and completed ones together. Every project that
 * `findOpenProject` does not return is read from disk.
 */
export async function listMilestones(
	scope: MilestoneListScope,
	findOpenProject: FindOpenProject = () => undefined,
): Promise<MilestoneRow[]> {
	const { namedFrom, root } = scope.workspace;
	const reader = new MilestoneReader(await projectNamer(namedFrom ?? root), findOpenProject);
	const milestones = await readProjects(scope, (project) => reader.readMilestones(project));
	return await Promise.all(withoutLinked(milestones).map((milestone) => reader.toRow(milestone)));
}

/** The rows of `milestone list --archived`. The archived files are enough for them, so no tasks are read. */
export async function listArchivedMilestones(scope: MilestoneListScope): Promise<ArchivedMilestoneRow[]> {
	return await readProjects(scope, async (project) => {
		const { filesystem } = new Core(project.root);
		const [milestones, config] = await Promise.all([filesystem.listArchivedMilestones(), filesystem.loadConfig()]);
		const rowProject = toRowProject(project, config?.projectName);
		return milestones.map(({ id, title, dueDate }) => ({ ...rowProject, id, title, dueDate }));
	});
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

/** Reads each project the list covers. In a workspace, a project that cannot be read is left out with a warning. */
async function readProjects<T>(
	{ workspace, ownRecordsOnly }: MilestoneListScope,
	read: (project: ReadableSubprojectScope) => Promise<T[]>,
): Promise<T[]> {
	if (!ownRecordsOnly) return await collectRows(await loadReadableScopes(workspace), read);
	const [project] = await loadReadableScopes(workspace, { subprojectFilter: "." });
	return project ? await read(project) : [];
}

function toRowProject({ id, treePath, name }: ReadableSubprojectScope, configuredName = id): RowProject {
	return { subproject: id, treePath, projectName: name ?? configuredName };
}

/** Leaves out the milestones that are shown below another one of the list. */
function withoutLinked(milestones: ProjectMilestone[]): ProjectMilestone[] {
	const shownBelow = new Set<string>();
	const isShownBelow = ({ root, milestone }: ProjectMilestone) => shownBelow.has(milestoneLinkKey(root, milestone.id));
	for (const milestone of milestones) {
		// Two milestones can be linked to each other. Then the first one stays.
		if (isShownBelow(milestone)) continue;
		for (const { key, target } of uniqueMilestoneLinks(milestone.links)) {
			// The row of a broken link has no progress, so it does not replace the project's own row.
			if (!("error" in target)) shownBelow.add(key);
		}
	}
	return milestones.filter((milestone) => !isShownBelow(milestone));
}

interface ProjectRecords {
	projectName?: string;
	/** As the project lists them on its own. One can also be a value that only tasks name, without a milestone file. */
	active: ListedMilestone[];
	/** The project's tasks grouped by milestone. Archived milestones that have tasks have a group too. */
	buckets: MilestoneBucket[];
}

/** Reads the milestones of one list and builds their rows. */
class MilestoneReader {
	/** By project folder, so the tasks of a project are read once. */
	private readonly projects = new Map<string, Promise<ProjectRecords>>();

	constructor(
		private readonly nameProject: Awaited<ReturnType<typeof projectNamer>>,
		private readonly findOpenProject: FindOpenProject,
	) {}

	/** The active milestones of a project with their links. A link to a project whose tasks cannot be read is broken. */
	async readMilestones(project: ReadableSubprojectScope): Promise<ProjectMilestone[]> {
		const { root, treePath } = project;
		const { projectName, active } = await this.readProject(root);
		const rowProject = toRowProject(project, projectName);
		const checkProject = (linkedRoot: string) => this.readProject(linkedRoot);
		const milestones: ProjectMilestone[] = [];
		for (const milestone of active) {
			const links = await readMilestoneLinks(root, milestone, { ownerPath: treePath, checkProject });
			milestones.push({ ...rowProject, root, milestone, archived: false, links });
		}
		return milestones;
	}

	async toRow(listed: ProjectMilestone): Promise<MilestoneRow> {
		const { subproject, treePath, projectName, archived } = listed;
		const { id, title, dueDate } = listed.milestone;
		const row = { subproject, treePath, projectName, id, title, dueDate, archived };
		const linkedMilestones = await Promise.all(listed.links.map((link) => this.toLinkedRow(link)));
		return { ...row, linkedMilestones, ...(await this.countTasks(listed)) };
	}

	private async toLinkedRow(link: MilestoneLink): Promise<LinkedMilestoneRow> {
		const { target, links } = link;
		const rowProject = await this.toLinkedProject(link);
		if ("error" in target) return { ...rowProject, id: link.milestoneId, error: target.error };
		return await this.toRow({ ...rowProject, ...target, links });
	}

	private async toLinkedProject({ project, projectKey, treePath }: MilestoneLink): Promise<RowProject> {
		const nameInOwner = { id: projectKey, treePath };
		const name = project ? await this.nameProject(project.path, nameInOwner) : nameInOwner;
		return { subproject: name.id, treePath: name.treePath, projectName: project?.name ?? name.id };
	}

	/** The progress rule. A milestone with a broken link is never complete, because the tasks behind it are unknown. */
	private async countTasks({ root, treePath, milestone, links }: ProjectMilestone) {
		const counted = [{ root, treePath, milestone }];
		let hasBrokenLink = false;
		for (const link of uniqueMilestoneLinks(links)) {
			if ("error" in link.target) hasBrokenLink = true;
			else counted.push({ ...link.target, treePath: (await this.toLinkedProject(link)).treePath });
		}
		const tasks: CountedTasks[] = [];
		let total = 0;
		let doneCount = 0;
		for (const source of counted) {
			const { buckets } = await this.readProject(source.root);
			const bucket = buckets.find(({ key }) => key === milestoneKey(source.milestone.id));
			if (!bucket) continue;
			tasks.push({ treePath: source.treePath, ids: bucket.tasks.map((task) => task.id) });
			total += bucket.total;
			doneCount += bucket.doneCount;
		}
		const isCompleted = total > 0 && doneCount === total && !hasBrokenLink;
		return { tasks, total, doneCount, progress: milestoneProgress(doneCount, total), isCompleted };
	}

	private readProject(root: string): Promise<ProjectRecords> {
		const records = this.projects.get(root) ?? loadProject(root, this.findOpenProject(root));
		this.projects.set(root, records);
		return records;
	}
}

async function loadProject(root: string, openProject: Core | undefined): Promise<ProjectRecords> {
	const core = openProject ?? new Core(root);
	await core.ensureConfigLoaded();
	const [tasks, milestones, archived, config] = await Promise.all([
		// An open project already has its current tasks.
		core.queryTasks({ refreshCrossBranch: !openProject }),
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
	return { projectName: config?.projectName, active, buckets };
}
