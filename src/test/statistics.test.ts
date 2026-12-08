import { describe, expect, test } from "bun:test";
import { computeProjectStatistics, computeWorkspaceStatistics, getTaskStatistics } from "../core/statistics.ts";
import type { Decision, Document, Milestone, Task } from "../types/index.ts";
import { pinTimeZone } from "./pin-timezone.ts";

pinTimeZone("Asia/Taipei");

describe("getTaskStatistics", () => {
	const statuses = ["To Do", "In Progress", "Done"];

	// Helper to create test tasks with required fields
	const createTask = (partial: Partial<Task>): Task => ({
		id: "task-1",
		title: "Test Task",
		status: "To Do",
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "2024-01-01",
		rawContent: "",
		...partial,
	});

	test("uses the configured final status for progress and health, including archived work", () => {
		const tasks = [
			createTask({ id: "task-1", status: "To Do", dependencies: ["task-3"] }),
			createTask({ id: "task-2", status: "Closed", dependencies: ["task-4"] }),
			createTask({ id: "task-3", status: "CLOSED", source: "archived" }),
			// An unfinished archived task can still block its dependent.
			createTask({ id: "task-4", status: "Done", source: "archived" }),
			createTask({ id: "task-5", status: "Done", dependencies: ["task-4"] }),
		];

		const stats = getTaskStatistics(tasks, [], ["To Do", "Done", "Closed"]);
		expect(stats.totalTasks).toBe(4);
		expect(stats.completedTasks).toBe(2);
		expect(stats.completionPercentage).toBe(50);
		expect(stats.statusCounts.get("To Do")).toBe(1);
		expect(stats.statusCounts.get("Done")).toBe(1);
		expect(stats.statusCounts.get("Closed")).toBe(2);
		expect(stats.projectHealth.blockedTasks.map((task) => task.id)).toEqual(["task-5"]);
		expect(stats.projectHealth.staleTasks.map((task) => task.id)).toEqual(["task-1", "task-5"]);
	});

	test("measures completion age across legacy and explicit UTC timestamps", () => {
		const task = createTask({
			status: "Done",
			createdDate: "2026-10-18 00:00",
			updatedDate: "2026-10-18T23:00:00Z",
		});
		expect(getTaskStatistics([task], [], statuses).projectHealth.averageTaskAge).toBe(0);
	});

	test("handles empty task list", () => {
		const stats = getTaskStatistics([], [], statuses);

		expect(stats.totalTasks).toBe(0);
		expect(stats.completedTasks).toBe(0);
		expect(stats.completionPercentage).toBe(0);
		expect(stats.draftCount).toBe(0);
		expect(stats.statusCounts.get("To Do")).toBe(0);
		expect(stats.statusCounts.get("In Progress")).toBe(0);
		expect(stats.statusCounts.get("Done")).toBe(0);
	});

	test("counts tasks by status correctly", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", title: "Task 1", status: "To Do" }),
			createTask({ id: "task-2", title: "Task 2", status: "To Do" }),
			createTask({ id: "task-3", title: "Task 3", status: "In Progress" }),
			createTask({ id: "task-4", title: "Task 4", status: "Done" }),
			createTask({ id: "task-5", title: "Task 5", status: "Done" }),
		];

		const stats = getTaskStatistics(tasks, [], statuses);

		expect(stats.totalTasks).toBe(5);
		expect(stats.completedTasks).toBe(2);
		expect(stats.completionPercentage).toBe(40);
		expect(stats.statusCounts.get("To Do")).toBe(2);
		expect(stats.statusCounts.get("In Progress")).toBe(1);
		expect(stats.statusCounts.get("Done")).toBe(2);
	});

	test("counts tasks by priority correctly", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", title: "Task 1", status: "To Do", priority: "high" }),
			createTask({ id: "task-2", title: "Task 2", status: "To Do", priority: "high" }),
			createTask({ id: "task-3", title: "Task 3", status: "In Progress", priority: "medium" }),
			createTask({ id: "task-4", title: "Task 4", status: "Done", priority: "low" }),
			createTask({ id: "task-5", title: "Task 5", status: "Done" }), // No priority
		];

		const stats = getTaskStatistics(tasks, [], statuses);

		expect(stats.priorityCounts.get("high")).toBe(2);
		expect(stats.priorityCounts.get("medium")).toBe(1);
		expect(stats.priorityCounts.get("low")).toBe(1);
		expect(stats.noPriorityCount).toBe(1);
	});

	test("keeps configured None distinct from tasks without priority", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", priority: "None" }),
			createTask({ id: "task-2", priority: "Very High" }),
			createTask({ id: "task-3" }),
		];

		const stats = getTaskStatistics(tasks, [], statuses, ["None", "Very High"]);

		expect(stats.priorityCounts.get("none")).toBe(1);
		expect(stats.priorityCounts.get("very high")).toBe(1);
		expect(stats.noPriorityCount).toBe(1);
	});

	test("counts drafts correctly", () => {
		const tasks: Task[] = [createTask({ id: "task-1", title: "Task 1", status: "To Do" })];
		const drafts: Task[] = [
			createTask({ id: "task-2", title: "Draft 1", status: "" }),
			createTask({ id: "task-3", title: "Draft 2", status: "" }),
		];

		const stats = getTaskStatistics(tasks, drafts, statuses);

		expect(stats.totalTasks).toBe(1);
		expect(stats.draftCount).toBe(2);
	});

	test("identifies recent activity correctly", () => {
		const now = new Date();
		const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
		const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

		const tasks: Task[] = [
			{
				id: "task-1",
				title: "Recent Task",
				status: "To Do",
				createdDate: fiveDaysAgo.toISOString().split("T")[0] as string,
				assignee: [],
				labels: [],
				dependencies: [],
				rawContent: "",
			},
			{
				id: "task-2",
				title: "Old Task",
				status: "To Do",
				createdDate: tenDaysAgo.toISOString().split("T")[0] as string,
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
			{
				id: "task-3",
				title: "Updated Task",
				status: "In Progress",
				createdDate: tenDaysAgo.toISOString().split("T")[0] as string,
				updatedDate: fiveDaysAgo.toISOString().split("T")[0] as string,
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
		];

		const stats = getTaskStatistics(tasks, [], statuses);

		expect(stats.recentActivity.created.length).toBe(1);
		expect(stats.recentActivity.created[0]?.id).toBe("task-1");
		expect(stats.recentActivity.updated.length).toBe(1);
		expect(stats.recentActivity.updated[0]?.id).toBe("task-3");
	});

	test("identifies stale tasks correctly", () => {
		const now = new Date();
		const twoMonthsAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
		const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

		const tasks: Task[] = [
			{
				id: "task-1",
				title: "Stale Task",
				status: "To Do",
				createdDate: twoMonthsAgo.toISOString().split("T")[0] as string,
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
			{
				id: "task-2",
				title: "Recent Task",
				status: "To Do",
				createdDate: oneWeekAgo.toISOString().split("T")[0] as string,
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
			{
				id: "task-3",
				title: "Old but Done",
				status: "Done",
				createdDate: twoMonthsAgo.toISOString().split("T")[0] as string,
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
		];

		const stats = getTaskStatistics(tasks, [], statuses);

		expect(stats.projectHealth.staleTasks.length).toBe(1);
		expect(stats.projectHealth.staleTasks[0]?.id).toBe("task-1");
	});

	test("identifies blocked tasks correctly", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", title: "Blocking Task", status: "In Progress" }),
			createTask({ id: "task-2", title: "Blocked Task", status: "To Do", dependencies: ["task-1"] }), // Depends on task-1 which is not done
			createTask({ id: "task-3", title: "Not Blocked", status: "To Do", dependencies: ["task-4"] }), // Depends on task-4 which is done
			createTask({ id: "task-4", title: "Done Task", status: "Done" }),
		];

		const stats = getTaskStatistics(tasks, [], statuses);

		expect(stats.projectHealth.blockedTasks.length).toBe(1);
		expect(stats.projectHealth.blockedTasks[0]?.id).toBe("task-2");
	});

	test("calculates average task age correctly", () => {
		const now = new Date();
		const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
		const twentyDaysAgo = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000);
		const fifteenDaysAgo = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
		const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

		const tasks: Task[] = [
			{
				id: "task-1",
				title: "Active Task",
				status: "To Do",
				createdDate: tenDaysAgo.toISOString().split("T")[0] as string,
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
			{
				id: "task-2",
				title: "Completed Task",
				status: "Closed",
				createdDate: twentyDaysAgo.toISOString().split("T")[0] as string,
				updatedDate: fifteenDaysAgo.toISOString().split("T")[0] as string, // Completed after 5 days
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
			{
				id: "task-3",
				title: "Recently Completed",
				status: "Closed",
				createdDate: tenDaysAgo.toISOString().split("T")[0] as string,
				updatedDate: fiveDaysAgo.toISOString().split("T")[0] as string, // Completed after 5 days
				assignee: [],
				rawContent: "",
				labels: [],
				dependencies: [],
			},
		];

		const stats = getTaskStatistics(tasks, [], ["To Do", "In Progress", "Closed"]);

		// Task 1: 10 days (active, so uses current age)
		// Task 2: 5 days (completed, so uses creation to completion time)
		// Task 3: 5 days (completed, so uses creation to completion time)
		// Average: (10 + 5 + 5) / 3 = 6.67, rounded to 7
		expect(stats.projectHealth.averageTaskAge).toBe(7);
	});

	test("handles 100% completion correctly", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", title: "Task 1", status: "Done" }),
			createTask({ id: "task-2", title: "Task 2", status: "Done" }),
			createTask({ id: "task-3", title: "Task 3", status: "Done" }),
		];

		const stats = getTaskStatistics(tasks, [], statuses);

		expect(stats.completionPercentage).toBe(100);
		expect(stats.completedTasks).toBe(3);
		expect(stats.totalTasks).toBe(3);
	});
});

describe("computeProjectStatistics & computeWorkspaceStatistics (Backlog 2.0)", () => {
	const refDate = new Date("2026-12-08T12:00:00Z");

	const makeTask = (partial: Partial<Task>): Task => ({
		id: "BACK-1",
		title: "Sample task",
		status: "To Do",
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "2026-12-01",
		rawContent: "",
		...partial,
	});

	test("computes transitive unblockers, human question cascade, separated age buckets, collisions, and Core Loop rigor", () => {
		const tasks: Task[] = [
			makeTask({
				id: "BACK-1",
				title: "Root blocker waiting on answer",
				status: "To Do",
				priority: "high",
				type: "feature",
				createdDate: "2026-11-20",
				questions: [{ index: 1, body: "Which auth token format?", createdDate: "2026-11-28" }],
				acceptanceCriteriaItems: [
					{ index: 1, text: "Token validated", checked: true },
					{ index: 2, text: "Refresh handled", checked: false },
				],
			}),
			makeTask({
				id: "BACK-2",
				title: "Mid chain task",
				status: "To Do",
				priority: "high",
				dependencies: ["BACK-1"],
				createdDate: "2026-11-25",
			}),
			makeTask({
				id: "BACK-3",
				title: "Leaf dependent bug",
				status: "To Do",
				priority: "medium",
				type: "bug",
				dependencies: ["BACK-2"],
				dueDate: "2026-12-05",
				createdDate: "2026-11-26",
			}),
			makeTask({
				id: "BACK-4",
				title: "Active unplanned WIP A",
				status: "In Progress",
				assignee: ["@alex"],
				modifiedFiles: ["src/server/index.ts", "src/core/backlog.ts"],
				createdDate: "2026-11-10",
				updatedDate: "2026-11-15",
			}),
			makeTask({
				id: "BACK-5",
				title: "Active planned WIP B",
				status: "In Progress",
				assignee: ["@agent"],
				implementationPlan: "1. Update server routes",
				modifiedFiles: ["src/server/project.ts"],
				createdDate: "2026-12-06",
				updatedDate: "2026-12-07",
			}),
			makeTask({
				id: "BACK-6",
				title: "Shipped feature on board",
				status: "Done",
				type: "feature",
				finalSummary: "Delivered end-to-end.",
				createdDate: "2026-11-28",
				updatedDate: "2026-12-02",
			}),
			makeTask({
				id: "BACK-7",
				title: "Archived finished work",
				status: "Done",
				source: "archived",
				createdDate: "2026-11-01",
				updatedDate: "2026-11-03",
			}),
			makeTask({
				id: "BACK-8",
				title: "Archived cancelled experiment",
				status: "To Do",
				source: "archived",
				createdDate: "2026-10-01",
			}),
		];

		const drafts: Task[] = [
			makeTask({ id: "DRAFT-1", title: "Future idea", status: "Draft", createdDate: "2026-11-18" }),
		];
		const milestones: Milestone[] = [
			{ id: "m-1", title: "2.0 Launch", dueDate: "2026-12-10", description: "", rawContent: "" },
		];
		if (tasks[0]) tasks[0].milestone = "m-1";
		if (tasks[5]) tasks[5].milestone = "m-1";

		const decisions: Decision[] = [
			{
				id: "decision-1",
				title: "Use pure statistics core",
				date: "2026-12-04",
				status: "proposed",
				context: "Shared across surfaces",
				decision: "Single pure core",
				consequences: "Works in static export",
				rawContent: "",
			},
		];
		const documents: Document[] = [
			{
				id: "doc-1",
				title: "Architecture Spec",
				type: "specification",
				createdDate: "2026-11-10",
				rawContent: "",
			},
		];

		const snap = computeProjectStatistics({
			projectName: "Core Suite",
			tasks,
			drafts,
			milestones,
			decisions,
			documents,
			referenceDate: refDate,
		});

		expect(snap.summary).toMatchObject({
			totalTasks: 7,
			openTasks: 5,
			completedTasks: 2,
			boardDoneCount: 1,
			archivedDoneCount: 1,
			archivedCancelledCount: 1,
			readyCount: 1,
			unassignedReadyCount: 1,
			inProgressCount: 2,
			blockedCount: 2,
			stalledWipCount: 1,
			overdueCount: 1,
			openBugCount: 1,
			waitingOnHumanCount: 3,
		});

		// Transitive dependency unblocker: BACK-1 unblocks both BACK-2 and BACK-3
		expect(snap.bottlenecks.unblockers.total).toBe(2);
		expect(snap.bottlenecks.unblockers.items[0]).toMatchObject({
			id: "BACK-1",
			directDependentsCount: 1,
			transitiveDependentsCount: 2,
			dependentIds: ["BACK-2", "BACK-3"],
		});

		// Human question cascade: BACK-1 has an open question and transitively holds up 2 downstream tasks
		expect(snap.waiting).toMatchObject({
			openQuestionsCount: 1,
			downstreamBlockedByQuestionsCount: 2,
			proposedDecisionsCount: 1,
			draftCount: 1,
		});

		// Separated lead time vs active WIP age
		expect(snap.timings.leadTime.count).toBe(2);
		expect(snap.timings.leadTime.medianDays).toBe(3); // (4 days and 2 days)
		expect(snap.timings.activeWipAge.count).toBe(2);
		expect(snap.timings.activeWipAge.maxDays).toBe(28);

		// Active file collision in src/server across BACK-4 and BACK-5
		expect(snap.rigor.activeCollisions).toHaveLength(1);
		expect(snap.rigor.activeCollisions[0]).toMatchObject({
			path: "src/server",
			activeInProgressCount: 2,
			activeTaskIds: ["BACK-4", "BACK-5"],
		});
		expect(snap.rigor.unplannedInProgressTasks.total).toBe(1);
		expect(snap.rigor.unplannedInProgressTasks.items[0]?.id).toBe("BACK-4");
		expect(snap.rigor.acceptanceCriteria).toMatchObject({ checked: 1, total: 2, percentage: 50 });

		// Milestone & records
		expect(snap.delivery.milestones[0]).toMatchObject({
			id: "m-1",
			total: 2,
			done: 1,
			ready: 1,
			progressPercentage: 50,
		});
		expect(snap.records.documents.byType.specification).toBe(1);
		expect(snap.records.decisions.byStatus.proposed).toBe(1);
	});

	test("rolls up multi-level recursive workspaces across custom workflows and classifies archetypes", () => {
		const wsSnap = computeWorkspaceStatistics({
			scopeName: "Acme Platform",
			scopePath: "/workspace",
			referenceDate: refDate,
			nodes: [
				{
					id: "commerce",
					name: "Commerce Domain",
					path: "/workspace/commerce",
					relativePath: "./commerce",
					treePath: "commerce",
					isSuperproject: true,
					hasOwnRecords: false,
					children: ["shop-api", "shop-web"],
				},
				{
					id: "shop-api",
					name: "Shop API",
					parentId: "commerce",
					ancestors: [{ id: "commerce", name: "Commerce Domain" }],
					path: "/workspace/commerce/shop-api",
					relativePath: "./commerce/shop-api",
					treePath: "commerce/shop-api",
					projectInput: {
						statuses: ["Queued", "Coding", "Verify", "Shipped"],
						tasks: [
							makeTask({ id: "API-1", status: "Queued", createdDate: "2026-12-05" }),
							makeTask({ id: "API-2", status: "Coding", createdDate: "2026-12-04", updatedDate: "2026-12-07" }),
							makeTask({ id: "API-3", status: "Shipped", createdDate: "2026-12-01", updatedDate: "2026-12-06" }),
						],
					},
				},
				{
					id: "shop-web",
					name: "Shop Web",
					parentId: "commerce",
					ancestors: [{ id: "commerce", name: "Commerce Domain" }],
					path: "/workspace/commerce/shop-web",
					relativePath: "./commerce/shop-web",
					treePath: "commerce/shop-web",
					projectInput: {
						statuses: ["To Do", "In Progress", "Done"],
						tasks: [
							makeTask({ id: "WEB-1", status: "In Progress", createdDate: "2026-12-03", updatedDate: "2026-12-07" }),
							makeTask({
								id: "WEB-2",
								status: "To Do",
								dependencies: ["WEB-1"],
								createdDate: "2026-12-04",
							}),
						],
					},
				},
			],
		});

		expect(wsSnap.scope.kind).toBe("workspace");
		expect(wsSnap.scope.projectCount).toBe(2);
		expect(wsSnap.summary).toMatchObject({
			totalTasks: 5,
			openTasks: 4,
			completedTasks: 1,
			readyCount: 1,
			inProgressCount: 2,
			blockedCount: 1,
		});

		const commerceNode = wsSnap.portfolio?.nodes.find((n) => n.id === "commerce");
		const apiNode = wsSnap.portfolio?.nodes.find((n) => n.id === "shop-api");
		const webNode = wsSnap.portfolio?.nodes.find((n) => n.id === "shop-web");

		expect(commerceNode).toMatchObject({
			isSuperproject: true,
			repoCount: 2,
			totalTasks: 5,
			openTasks: 4,
			completedTasks: 1,
		});
		expect(apiNode?.archetype).toBe("healthy");
		// Shop Web has open tasks (WEB-1 In Progress, WEB-2 Blocked) and 0 ready tasks -> starved
		expect(webNode?.archetype).toBe("starved");
	});
});
