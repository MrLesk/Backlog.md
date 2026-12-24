/**
 * The milestone lanes of a board: which lanes there are, how far each milestone is, and which lanes are open.
 *
 * The browser board (web/lib/use-milestone-lanes.ts) and the terminal board (ui/components/board-lanes.ts) follow these
 * rules. Each of them keeps a LaneVisit while it is open and draws what arrangeLanes returns.
 */

import type { Milestone, Task } from "../types/index.ts";
import {
	buildMilestoneAliasMap,
	canonicalizeMilestoneValue,
	collectArchivedMilestoneKeys,
	getMilestoneLabel,
	milestoneKey,
	summarizeMilestoneTasks,
} from "./milestone-lifecycle.ts";

export interface MilestoneLane {
	key: string;
	/** Missing for the lane of the tasks without a milestone. Each interface has its own name for that lane. */
	milestone?: { id: string; title: string };
	/** All tasks of the lane, also those that a search or filter hides. */
	tasks: Task[];
	/** The completed tasks in percent. */
	progress: number;
	/** Whether all tasks of the milestone are completed. The lane without a milestone never counts as completed. */
	isCompleted: boolean;
}

/** Takes an ID from createLaneMilestoneResolver. For the lane of a task, use createLaneKeyResolver. */
export function laneKeyFromMilestone(milestone?: string | null): string {
	return `lane:milestone:${milestoneKey(milestone) || "__none"}`;
}

/**
 * Returns the milestone ID that decides the lane of a task. It is empty for a task without a milestone and for a task
 * of an archived milestone, because only active milestones have lanes.
 */
export function createLaneMilestoneResolver(
	milestones: Milestone[],
	archivedMilestones: Milestone[],
): (value: string | null | undefined) => string {
	const aliasMap = buildMilestoneAliasMap(milestones, archivedMilestones);
	const archivedKeys = new Set(collectArchivedMilestoneKeys(archivedMilestones, milestones));
	return (value) => {
		const id = canonicalizeMilestoneValue(value, aliasMap);
		return archivedKeys.has(milestoneKey(id)) ? "" : id;
	};
}

/** Returns the key of the lane that a task belongs to. */
export function createLaneKeyResolver(
	milestones: Milestone[],
	archivedMilestones: Milestone[],
): (task: Task) => string {
	const laneMilestone = createLaneMilestoneResolver(milestones, archivedMilestones);
	return (task) => laneKeyFromMilestone(laneMilestone(task.milestone));
}

/**
 * The lanes that have tasks, from top to bottom: first the tasks without a milestone, then the milestones in their
 * configured order, then milestones that only tasks name.
 */
export function buildMilestoneLanes(
	tasks: Task[],
	statuses: string[],
	milestones: Milestone[],
	archivedMilestones: Milestone[],
): MilestoneLane[] {
	const laneMilestone = createLaneMilestoneResolver(milestones, archivedMilestones);
	const lanes = new Map<string, { id: string; tasks: Task[] }>();
	const laneOf = (value?: string) => {
		const id = laneMilestone(value);
		const key = laneKeyFromMilestone(id);
		const lane = lanes.get(key) ?? { id, tasks: [] };
		lanes.set(key, lane);
		return lane;
	};
	laneOf();
	for (const milestone of milestones) laneOf(milestone.id);
	for (const task of tasks) laneOf(task.milestone).tasks.push(task);

	return [...lanes]
		.filter(([, lane]) => lane.tasks.length > 0)
		.map(([key, lane]) => {
			const { total, doneCount, progress } = summarizeMilestoneTasks(lane.tasks, statuses);
			return {
				key,
				milestone: lane.id ? { id: lane.id, title: getMilestoneLabel(lane.id, milestones) } : undefined,
				tasks: lane.tasks,
				progress,
				isCompleted: lane.id !== "" && doneCount === total,
			};
		});
}

/** The group below the active lanes that holds the completed ones. It opens and folds like a lane. */
export const COMPLETED_GROUP_KEY = "completed";

/** Lanes that were opened (true) or folded (false) by hand, by lane key. */
type LaneFolds = Readonly<Record<string, boolean>>;
const NO_FOLDS: LaneFolds = {};

/** What a board remembers about its lanes from the moment it opens until it closes. */
export interface LaneVisit {
	/** Lanes that had open work during the visit. They keep their place when their last task is completed. */
	readonly seenActive: ReadonlySet<string>;
	/** Lanes that were completed when the tasks last changed. */
	readonly completed: ReadonlySet<string>;
	readonly folds: LaneFolds;
	/** Used in place of `folds` during a search or filter, so that the normal folds come back after it. */
	readonly filterFolds: LaneFolds;
}

export const NEW_LANE_VISIT: LaneVisit = {
	seenActive: new Set(),
	completed: new Set(),
	folds: NO_FOLDS,
	filterFolds: NO_FOLDS,
};

/**
 * Call it when the tasks changed. A completed milestone that has open work again is opened. Returns the same visit when
 * there is nothing new, so that the browser does not draw the board twice.
 */
export function followLanes(visit: LaneVisit, lanes: MilestoneLane[]): LaneVisit {
	const completed = new Set(lanes.filter((lane) => lane.isCompleted).map((lane) => lane.key));
	const active = lanes.filter((lane) => !lane.isCompleted).map((lane) => lane.key);
	const hasSameCompleted =
		completed.size === visit.completed.size && [...completed].every((key) => visit.completed.has(key));
	if (hasSameCompleted && active.every((key) => visit.seenActive.has(key))) return visit;

	const reopened = active.filter((key) => visit.completed.has(key));
	const opened = Object.fromEntries(reopened.map((key) => [key, true]));
	return {
		seenActive: new Set([...visit.seenActive, ...active]),
		completed,
		folds: { ...visit.folds, ...opened },
		filterFolds: { ...visit.filterFolds, ...opened },
	};
}

/** Call it when the search or filters changed. Every new query starts with all its matches visible. */
export function forgetFilterFolds(visit: LaneVisit): LaneVisit {
	return { ...visit, filterFolds: NO_FOLDS };
}

/** Opens or folds a lane, or the completed group. */
export function setLaneOpen(visit: LaneVisit, key: string, isOpen: boolean, isFiltering: boolean): LaneVisit {
	const folds = isFiltering ? "filterFolds" : "folds";
	return { ...visit, [folds]: { ...visit[folds], [key]: isOpen } };
}

export interface ShownLane extends MilestoneLane {
	/** How many of its tasks match the search and filters. */
	visibleCount: number;
	isOpen: boolean;
}

export interface LaneArrangement {
	/** The lanes from top to bottom. */
	active: ShownLane[];
	/** The lanes of the completed group, which stands below the active lanes. */
	completed: ShownLane[];
	isCompletedGroupOpen: boolean;
}

/** Decides which lanes a board shows, in which order, and which of them are open. */
export function arrangeLanes(
	lanes: MilestoneLane[],
	visit: LaneVisit,
	view: {
		countVisible: (laneKey: string) => number;
		/** During a search or filter, the lanes with matches are open and the others are hidden. */
		isFiltering: boolean;
		/** The filter asks for one milestone. Its lane never waits in the completed group. */
		focusMilestone: boolean;
	},
): LaneArrangement {
	const folds = view.isFiltering ? visit.filterFolds : visit.folds;
	const isOpen = (key: string, openByDefault: boolean) => folds[key] ?? (view.isFiltering || openByDefault);

	const active: ShownLane[] = [];
	const completed: ShownLane[] = [];
	for (const lane of lanes) {
		const visibleCount = view.countVisible(lane.key);
		if (visibleCount === 0) continue;
		const isInGroup = lane.isCompleted && !view.focusMilestone && !visit.seenActive.has(lane.key);
		(isInGroup ? completed : active).push({ ...lane, visibleCount, isOpen: isOpen(lane.key, !isInGroup) });
	}
	// If everything is complete, show the milestone names instead of an otherwise empty board.
	return { active, completed, isCompletedGroupOpen: isOpen(COMPLETED_GROUP_KEY, active.length === 0) };
}
