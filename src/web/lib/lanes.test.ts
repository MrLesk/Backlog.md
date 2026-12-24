import { describe, expect, it } from "bun:test";
import { laneKeyFromMilestone } from "../../core/milestone-lanes.ts";
import type { Task } from "../../types";
import { DEFAULT_LANE_KEY, groupTasksByLaneAndStatus, sortTasksForStatus } from "./lanes";

const makeTask = (overrides: Partial<Task>): Task => ({
	id: "task-1",
	title: "Task",
	status: "To Do",
	assignee: [],
	labels: [],
	dependencies: [],
	createdDate: "2024-01-01",
	...overrides,
});

describe("sortTasksForStatus", () => {
	it("orders mixed timestamp formats by UTC within a status", () => {
		const tasks = [
			makeTask({ id: "task-1", createdDate: "2026-10-19T10:00:00Z" }),
			makeTask({ id: "task-2", createdDate: "2026-10-19 11:00" }),
		];
		expect(sortTasksForStatus(tasks, "Done", ["Done", "Closed"]).map((task) => task.id)).toEqual(["task-1", "task-2"]);
		expect(sortTasksForStatus(tasks, "Closed", ["Done", "Closed"]).map((task) => task.id)).toEqual([
			"task-2",
			"task-1",
		]);
	});
});

describe("groupTasksByLaneAndStatus", () => {
	const tasks = [
		makeTask({ id: "task-1", status: "To Do", milestone: "M1" }),
		makeTask({ id: "task-2", status: "In Progress" }),
		makeTask({ id: "task-3", status: "To Do", milestone: "Extra", ordinal: 5 }),
	];

	it("groups tasks under their milestone lanes", () => {
		const grouped = groupTasksByLaneAndStatus("milestone", ["To Do", "In Progress"], tasks);

		expect((grouped.get(laneKeyFromMilestone("M1"))?.get("To Do") ?? []).map((t) => t.id)).toEqual(["task-1"]);
		expect((grouped.get(laneKeyFromMilestone(null))?.get("In Progress") ?? []).map((t) => t.id)).toEqual(["task-2"]);
		expect((grouped.get(laneKeyFromMilestone("Extra"))?.get("To Do") ?? []).map((t) => t.id)).toEqual(["task-3"]);
	});

	it("places all tasks into the default lane when lane mode is none", () => {
		const grouped = groupTasksByLaneAndStatus("none", ["To Do", "In Progress"], tasks);
		const defaultLaneTasks = grouped.get(DEFAULT_LANE_KEY);

		expect(defaultLaneTasks?.get("To Do")?.map((t) => t.id)).toEqual(["task-3", "task-1"]);
		expect(defaultLaneTasks?.get("In Progress")?.map((t) => t.id)).toEqual(["task-2"]);
	});

	it("normalizes archived milestone tasks to no milestone", () => {
		const archivedMilestones = [{ id: "M1", title: "Archived", description: "", rawContent: "" }];
		const grouped = groupTasksByLaneAndStatus("milestone", ["To Do", "In Progress"], tasks, [], archivedMilestones);
		expect((grouped.get(laneKeyFromMilestone(null))?.get("To Do") ?? []).map((t) => t.id)).toEqual(["task-1"]);
	});
});
