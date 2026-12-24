/**
 * The milestones `milestone list` shows, for one project or for every project of a workspace. The progress of a
 * milestone counts its own tasks and those of every milestone it is linked to (src/core/milestone-links.ts).
 *
 * A milestone can be linked from several places and must show the same number in all of them. So a list first loads
 * every milestone with everything it is linked to (MilestoneReader.load) and only then counts and builds the rows.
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
import { type MilestoneLink, readMilestoneLinks } from "./milestone-links.ts";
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
}

export interface MilestoneProgressRow extends MilestoneRow {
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

export type LinkedMilestoneRow = MilestoneProgressRow | BrokenMilestoneLinkRow;

/** What a list covers: every project of the workspace, or only the project at `workspace.root` itself. */
export interface MilestoneListScope {
	workspace: WorkspaceRead;
	ownRecordsOnly: boolean;
}

/**
 * The rows of `milestone list`. `completed` always has all completed milestones, because the list prints their
 * number. Without `showCompleted` they are not listed, so a milestone linked only to them is a row in `active`.
 */
export async function listMilestones(
	scope: MilestoneListScope,
	options: { showCompleted: boolean },
): Promise<{ active: MilestoneProgressRow[]; completed: MilestoneProgressRow[] }> {
	const reader = await openMilestoneReader(scope);
	const milestones = await reader.loadAll(await readProjects(scope, (project) => reader.readActive(project)));
	const isCompleted = (milestone: LoadedMilestone) => reader.countTasks(milestone).isCompleted;
	const isActive = (milestone: LoadedMilestone) => !isCompleted(milestone);
	const listed = options.showCompleted ? milestones : milestones.filter(isActive);
	const toRow = (milestone: LoadedMilestone) => reader.toProgressRow(milestone);
	return {
		active: withoutLinked(listed).filter(isActive).map(toRow),
		completed: withoutLinked(milestones).filter(isCompleted).map(toRow),
	};
}

/** The rows of `milestone list --archived`. They show no progress of their own, so their tasks are not read. */
export async function listArchivedMilestones(scope: MilestoneListScope): Promise<MilestoneRow[]> {
	const reader = await openMilestoneReader(scope);
	const milestones = await reader.loadAll(await readProjects(scope, readArchived));
	return withoutLinked(milestones).map((milestone) => reader.toRow(milestone));
}

/** A milestone of one project. An active one can also be a value that only tasks name, without a milestone file. */
interface ProjectMilestone extends RowProject {
	/** The project's folder. */
	root: string;
	milestone: Pick<Milestone, "id" | "title" | "dueDate" | "projectMilestones">;
	archived: boolean;
}

interface LoadedMilestone extends ProjectMilestone {
	links: (LoadedMilestone | BrokenMilestoneLinkRow)[];
}

async function openMilestoneReader({ workspace }: MilestoneListScope): Promise<MilestoneReader> {
	return new MilestoneReader(await projectNamer(workspace.namedFrom ?? workspace.root));
}

/** Reads each project the list covers. In a workspace, a project that cannot be read is left out with a warning. */
async function readProjects<T>(
	{ workspace, ownRecordsOnly }: MilestoneListScope,
	read: (project: ReadableSubprojectScope) => Promise<T[]>,
): Promise<T[]> {
	if (!ownRecordsOnly) return await collectRows(await loadReadableScopes(workspace), read);
	const [project] = await loadReadableScopes(workspace, { subprojectFilter: "." });
	return project ? await read(project) : [];
}

async function readArchived(project: ReadableSubprojectScope): Promise<ProjectMilestone[]> {
	const { filesystem } = new Core(project.root);
	const [archived, config] = await Promise.all([filesystem.listArchivedMilestones(), filesystem.loadConfig()]);
	const rowProject = toRowProject(project, config?.projectName);
	return archived.map((milestone) => ({ ...rowProject, root: project.root, milestone, archived: true }));
}

function toRowProject({ id, treePath, name }: ReadableSubprojectScope, configuredName?: string): RowProject {
	return { subproject: id, treePath, projectName: name ?? configuredName ?? id };
}

function isBrokenLink(link: LoadedMilestone | BrokenMilestoneLinkRow): link is BrokenMilestoneLinkRow {
	return "error" in link;
}

/** A milestone and every milestone it is linked to, also through nested workspaces, each once. */
function withLinkedMilestones(milestone: LoadedMilestone, found = new Set<LoadedMilestone>()): Set<LoadedMilestone> {
	if (found.has(milestone)) return found;
	found.add(milestone);
	for (const link of milestone.links) {
		if (!isBrokenLink(link)) withLinkedMilestones(link, found);
	}
	return found;
}

/** Leaves out the milestones that are shown below another one of the list. */
function withoutLinked(milestones: LoadedMilestone[]): LoadedMilestone[] {
	const shownBelow = new Set<LoadedMilestone>();
	for (const milestone of milestones) {
		// Two milestones can be linked to each other. Then the first one stays.
		if (shownBelow.has(milestone)) continue;
		for (const linked of withLinkedMilestones(milestone)) {
			if (linked !== milestone) shownBelow.add(linked);
		}
	}
	return milestones.filter((milestone) => !shownBelow.has(milestone));
}

interface ProjectMilestones {
	projectName?: string;
	active: Milestone[];
	archived: Milestone[];
	/** The project's tasks grouped by milestone. Archived milestones that have tasks have a group too. */
	buckets: MilestoneBucket[];
}

/** Loads the milestones of one list, then builds their rows. */
class MilestoneReader {
	/** By project folder, so the tasks of a project are read once. */
	private readonly projects = new Map<string, ProjectMilestones>();
	/** By project folder and milestone ID. */
	private readonly loaded = new Map<string, LoadedMilestone>();

	constructor(private readonly nameProject: Awaited<ReturnType<typeof projectNamer>>) {}

	/** The active milestones of a project, as it lists them on its own. */
	async readActive(project: ReadableSubprojectScope): Promise<ProjectMilestone[]> {
		const { projectName, active, archived, buckets } = await this.readProject(project.root);
		const rowProject = toRowProject(project, projectName);
		const archivedKeys = new Set(collectArchivedMilestoneKeys(archived, active));
		return buckets
			.filter((bucket) => !bucket.isNoMilestone && !archivedKeys.has(bucket.key))
			.map(({ key, milestone: id, label }) => {
				const milestone = active.find((candidate) => milestoneKey(candidate.id) === key);
				return {
					...rowProject,
					root: project.root,
					milestone: { ...milestone, id: id ?? label, title: label },
					archived: false,
				};
			});
	}

	/** Loads one milestone after the other, so one that is linked from several places is loaded once. */
	async loadAll(milestones: ProjectMilestone[]): Promise<LoadedMilestone[]> {
		const loaded: LoadedMilestone[] = [];
		for (const milestone of milestones) loaded.push(await this.load(milestone));
		return loaded;
	}

	private async load(source: ProjectMilestone): Promise<LoadedMilestone> {
		const key = `${source.root}::${milestoneKey(source.milestone.id)}`;
		const known = this.loaded.get(key);
		if (known) return known;
		const loaded: LoadedMilestone = { ...source, links: [] };
		// Stored before its links are followed, so links that lead back to this milestone end here.
		this.loaded.set(key, loaded);
		for (const link of await readMilestoneLinks(source.root, source.milestone)) {
			loaded.links.push(await this.loadLink(source, link));
		}
		return loaded;
	}

	private async loadLink(
		owner: ProjectMilestone,
		{ projectKey, treePath: pathInOwner, milestoneId, project, target }: MilestoneLink,
	): Promise<LoadedMilestone | BrokenMilestoneLinkRow> {
		const ownerPath = owner.treePath === "." ? "" : `${owner.treePath}/`;
		const nameInOwner = { id: projectKey, treePath: `${ownerPath}${pathInOwner}` };
		const { id, treePath } = project ? await this.nameProject(project.path, nameInOwner) : nameInOwner;
		const rowProject = { subproject: id, treePath, projectName: project?.name ?? id };
		if ("error" in target) return { ...rowProject, id: milestoneId, error: target.error };
		try {
			await this.readProject(target.root);
		} catch (error) {
			return { ...rowProject, id: milestoneId, error: error instanceof Error ? error.message : String(error) };
		}
		return await this.load({ ...rowProject, ...target });
	}

	private async readProject(root: string): Promise<ProjectMilestones> {
		const known = this.projects.get(root);
		if (known) return known;
		const core = new Core(root);
		await core.ensureConfigLoaded();
		const [tasks, active, archived, config] = await Promise.all([
			core.queryTasks(),
			core.filesystem.listMilestones(),
			core.filesystem.listArchivedMilestones(),
			core.filesystem.loadConfig(),
		]);
		const statuses = config?.statuses ?? [...DEFAULT_STATUSES];
		const buckets = buildMilestoneBuckets(tasks, active, statuses, { archivedMilestones: archived });
		const project = { projectName: config?.projectName, active, archived, buckets };
		this.projects.set(root, project);
		return project;
	}

	/** The progress rule. A milestone with a broken link is never complete, because the tasks behind it are unknown. */
	countTasks(milestone: LoadedMilestone) {
		let total = 0;
		let doneCount = 0;
		let hasBrokenLink = false;
		for (const counted of withLinkedMilestones(milestone)) {
			const key = milestoneKey(counted.milestone.id);
			const bucket = this.projects.get(counted.root)?.buckets.find((candidate) => candidate.key === key);
			total += bucket?.total ?? 0;
			doneCount += bucket?.doneCount ?? 0;
			hasBrokenLink ||= counted.links.some(isBrokenLink);
		}
		const isCompleted = total > 0 && doneCount === total && !hasBrokenLink;
		return { total, doneCount, progress: milestoneProgress(doneCount, total), isCompleted };
	}

	/** `above` holds the milestones this row is shown below. One that is linked back to them does not repeat its links. */
	toRow(loaded: LoadedMilestone, above: LoadedMilestone[] = []): MilestoneRow {
		const { subproject, treePath, projectName, milestone, archived } = loaded;
		const links = above.includes(loaded) ? [] : loaded.links;
		return {
			subproject,
			treePath,
			projectName,
			id: milestone.id,
			title: milestone.title,
			dueDate: milestone.dueDate,
			archived,
			linkedMilestones: links.map((link) => (isBrokenLink(link) ? link : this.toProgressRow(link, [...above, loaded]))),
		};
	}

	toProgressRow(loaded: LoadedMilestone, above: LoadedMilestone[] = []): MilestoneProgressRow {
		return { ...this.toRow(loaded, above), ...this.countTasks(loaded) };
	}
}
