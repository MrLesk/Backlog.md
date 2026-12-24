/**
 * The `-m` filter of a command that reads the projects of a workspace, such as `task list` at its root.
 *
 * It looks the value up in every project by ID and title. It selects the tasks of the milestones it finds and of all
 * milestones they are linked to (src/core/milestone-links.ts). The closest title helps with typos, so it is used only
 * when no project has a milestone with exactly this ID or title.
 */
import { mapWorkspaceProjects } from "../file-system/workspace.ts";
import type { Task } from "../types/index.ts";
import { createMilestoneFilterMatcher, createMilestoneFilterValueResolver } from "../utils/milestone-filter.ts";
import type { Core } from "./backlog.ts";
import { milestoneKey, milestoneLinkKey, resolveMilestoneId } from "./milestone-lifecycle.ts";
import { countedMilestones, readMilestoneLinks } from "./milestone-links.ts";

/** A project the command reads, with its tasks before any other filter. */
export interface MilestoneFilterProject {
	root: string;
	core: Core;
	tasks: Pick<Task, "milestone">[];
}

/** Whether the filter selects this task of the project in the folder `root`. */
export type WorkspaceMilestoneFilter = (root: string, task: Pick<Task, "milestone">) => boolean;

export async function createWorkspaceMilestoneFilter(
	value: string,
	projects: MilestoneFilterProject[],
): Promise<WorkspaceMilestoneFilter> {
	const lookups = await mapWorkspaceProjects(projects, (project) => lookUpMilestone(value, project));
	const hasExactMatch = lookups.some((lookup) => lookup.hasMilestone);
	/** Projects where the value itself selects tasks. In the others, only a link can select them. */
	const directLookups = lookups.filter((lookup) => lookup.hasMilestone || !hasExactMatch);

	/** The milestones with links that the value selects, and the milestones these links lead to. */
	const linkingAndLinkedKeys = new Set<string>();
	for (const { root, milestonesWithLinks, matches } of directLookups) {
		for (const milestone of milestonesWithLinks.filter(({ id }) => matches(id))) {
			const links = await readMilestoneLinks(root, milestone);
			for (const counted of countedMilestones(root, milestone, links)) {
				linkingAndLinkedKeys.add(milestoneLinkKey(counted.root, counted.milestone.id));
			}
		}
	}

	return (root, { milestone }) => {
		const lookup = lookups.find((candidate) => candidate.root === root);
		if (!lookup || !milestone) return false;
		const isSelectedDirectly = directLookups.includes(lookup) && lookup.matches(milestone);
		return isSelectedDirectly || linkingAndLinkedKeys.has(milestoneLinkKey(root, lookup.resolveId(milestone)));
	};
}

/** Looks the value up in one project. */
async function lookUpMilestone(value: string, { root, core, tasks }: MilestoneFilterProject) {
	const [active, archived] = await Promise.all([
		core.filesystem.listMilestones(),
		core.filesystem.listArchivedMilestones(),
	]);
	const milestones = [...active, ...archived];
	const milestonesWithLinks = milestones.filter((milestone) => milestone.projectMilestones?.length);
	const resolver = createMilestoneFilterValueResolver(milestones);
	const taskValues = tasks.map((task) => task.milestone ?? "");
	return {
		root,
		milestonesWithLinks,
		/** The project has a milestone with exactly this ID or title, as a file or only as a value in its tasks. */
		hasMilestone:
			resolver.resolveExactId(value) !== undefined ||
			resolver.resolveExactTitle(value) !== undefined ||
			taskValues.some((taskValue) => milestoneKey(taskValue) === milestoneKey(value)),
		/** Falls back to the closest title among the milestones that have tasks, their own or those of linked ones. */
		matches: createMilestoneFilterMatcher(value, [...taskValues, ...milestonesWithLinks.map(({ id }) => id)], resolver),
		resolveId: (taskValue: string) => resolveMilestoneId(taskValue, active, archived),
	};
}
