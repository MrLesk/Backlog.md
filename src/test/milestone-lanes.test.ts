import { describe, expect, it } from "bun:test";
import {
	arrangeLanes,
	buildMilestoneLanes,
	COMPLETED_GROUP_KEY,
	followLanes,
	forgetFilterFolds,
	type LaneVisit,
	laneKeyFromMilestone,
	NEW_LANE_VISIT,
	setLaneOpen,
} from "../core/milestone-lanes.ts";
import type { Milestone, Task } from "../types/index.ts";

const STATUSES = ["To Do", "Done"];

function milestone(id: string, title: string): Milestone {
	return { id, title, description: "", rawContent: "" };
}

function task(id: string, milestoneOfTask?: string, status = "To Do"): Task {
	return {
		id,
		title: `Title of ${id}`,
		status,
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "",
		milestone: milestoneOfTask,
	};
}

/** The lanes as "title: tasks", without the lanes that a board never shows. */
function lanesOf(tasks: Task[], milestones: Milestone[], archived: Milestone[] = []): string[] {
	return buildMilestoneLanes(tasks, STATUSES, milestones, archived).map(
		(lane) => `${lane.milestone?.title ?? "-"}: ${lane.tasks.map(({ id }) => id).join(" ")}`,
	);
}

describe("which lanes a board has", () => {
	it("follows the configured order between the tasks without a milestone and unknown milestones", () => {
		const milestones = [milestone("m-2", "Launch"), milestone("m-1", "Coupons"), milestone("m-3", "Empty")];
		const tasks = [task("T-1", "Someday"), task("T-2", "m-1"), task("T-3", "m-2"), task("T-4")];
		expect(lanesOf(tasks, milestones)).toEqual(["-: T-4", "Launch: T-3", "Coupons: T-2", "Someday: T-1"]);
	});

	it("finds the milestone of a task from another spelling of its ID", () => {
		const milestones = [milestone("m-1", "Release 1")];
		expect(lanesOf([task("T-1", "1"), task("T-2", "m-01"), task("T-3", "release 1")], milestones)).toEqual([
			"Release 1: T-1 T-2 T-3",
		]);
	});

	it("prefers a milestone ID over a title that looks like it", () => {
		const milestones = [milestone("m-1", "Release 1"), milestone("m-2", "1")];
		expect(lanesOf([task("T-1", "1")], milestones)).toEqual(["Release 1: T-1"]);
	});

	it("puts the tasks of an archived milestone into the lane without a milestone", () => {
		const tasks = [task("T-1", "1"), task("T-2", "Old"), task("T-3")];
		expect(lanesOf(tasks, [], [milestone("m-1", "Old")])).toEqual(["-: T-1 T-2 T-3"]);
	});
});

describe("which lanes are open", () => {
	const milestones = [milestone("m-1", "Coupons"), milestone("m-2", "Launch")];
	const COUPONS = laneKeyFromMilestone("m-1");
	const LAUNCH = laneKeyFromMilestone("m-2");
	const tasks = [task("T-1", undefined, "Done"), task("T-2", "m-1"), task("T-3", "m-2", "Done")];
	const lanes = buildMilestoneLanes(tasks, STATUSES, milestones, []);

	/** The board as text: "+" is an open lane, "-" a folded one, and the completed group stands behind "|". */
	function show(visit: LaneVisit, options: { lanes?: typeof lanes; matches?: string[]; focus?: boolean } = {}): string {
		const { matches } = options;
		const shown = options.lanes ?? lanes;
		const { active, completed, isCompletedGroupOpen } = arrangeLanes(shown, visit, {
			countVisible: (key) =>
				shown.find((lane) => lane.key === key)?.tasks.filter(({ id }) => matches?.includes(id) ?? true).length ?? 0,
			isFiltering: matches !== undefined,
			focusMilestone: options.focus ?? false,
		});
		const names = (list: typeof active) =>
			list.map((lane) => `${lane.isOpen ? "+" : "-"}${lane.milestone?.title ?? "None"}(${lane.visibleCount})`);
		const group = completed.length > 0 ? ["|", isCompletedGroupOpen ? "+" : "-", ...names(completed)] : [];
		return [...names(active), ...group].join(" ");
	}

	it("folds completed milestones into one group, but never the tasks without a milestone", () => {
		const visit = followLanes(NEW_LANE_VISIT, lanes);
		expect(show(visit)).toBe("+None(1) +Coupons(1) | - -Launch(1)");
		expect(show(setLaneOpen(visit, COMPLETED_GROUP_KEY, true, false))).toBe("+None(1) +Coupons(1) | + -Launch(1)");
	});

	it("opens the group when every milestone is completed", () => {
		const completed = buildMilestoneLanes([task("T-3", "m-2", "Done")], STATUSES, milestones, []);
		expect(show(followLanes(NEW_LANE_VISIT, completed), { lanes: completed })).toBe("| + -Launch(1)");
	});

	it("opens every lane with matches for each new query and then returns to the normal folds", () => {
		const folded = setLaneOpen(followLanes(NEW_LANE_VISIT, lanes), COUPONS, false, false);
		const matches = ["T-2", "T-3"];
		expect(show(folded, { matches })).toBe("+Coupons(1) | + +Launch(1)");

		const foldedInSearch = setLaneOpen(folded, LAUNCH, false, true);
		expect(show(foldedInSearch, { matches })).toBe("+Coupons(1) | + -Launch(1)");
		expect(show(forgetFilterFolds(foldedInSearch), { matches: ["T-3"] })).toBe("| + +Launch(1)");
		expect(show(foldedInSearch)).toBe("+None(1) -Coupons(1) | - -Launch(1)");
	});

	it("shows the lane of a milestone filter in its place even when it is completed", () => {
		expect(show(followLanes(NEW_LANE_VISIT, lanes), { matches: ["T-3"], focus: true })).toBe("+Launch(1)");
	});

	it("keeps a lane in place when it is completed during the visit and opens a lane that is reopened", () => {
		const statusesOf = (coupons: string, launch: string) =>
			buildMilestoneLanes([task("T-2", "m-1", coupons), task("T-3", "m-2", launch)], STATUSES, milestones, []);
		const start = setLaneOpen(followLanes(NEW_LANE_VISIT, statusesOf("To Do", "Done")), LAUNCH, false, false);

		const next = statusesOf("Done", "To Do");
		expect(show(followLanes(start, next), { lanes: next })).toBe("+Coupons(1) +Launch(1)");
		expect(show(followLanes(NEW_LANE_VISIT, statusesOf("Done", "Done")), { lanes: statusesOf("Done", "Done") })).toBe(
			"| + -Coupons(1) -Launch(1)",
		);
	});
});
