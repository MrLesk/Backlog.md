import { describe, expect, test } from "bun:test";
import { computeProjectStatistics, computeWorkspaceStatistics, formatDurationHoursOrDays } from "../core/statistics.ts";
import type { Decision, Document, Milestone, Task } from "../types/index.ts";
import { formatUtcTimestamp } from "../utils/utc-timestamp.ts";
import { ApiClient } from "../web/lib/api.ts";
import { pinTimeZone } from "./pin-timezone.ts";

pinTimeZone("Asia/Taipei");

describe("computeProjectStatistics baseline counts & health", () => {
	const statuses = ["To Do", "In Progress", "Done"];

	const runStats = (tasks: Task[], drafts: Task[] = [], st = statuses, priorities?: readonly string[]) =>
		computeProjectStatistics({
			tasks,
			drafts,
			statuses: st,
			priorities,
			dependencyTasks: tasks,
		});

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

		const stats = runStats(tasks, [], ["To Do", "Done", "Closed"]);
		expect(stats.totalTasks).toBe(4);
		expect(stats.completedTasks).toBe(2);
		expect(stats.completionPercentage).toBe(50);
		expect(stats.statusCounts["To Do"]).toBe(1);
		expect(stats.statusCounts.Done).toBe(1);
		expect(stats.statusCounts.Closed).toBe(2);
		expect(stats.projectHealth.blockedTasks.map((task) => task.id)).toEqual(["task-5"]);
		expect(stats.projectHealth.staleTasks.map((task) => task.id)).toEqual(["task-1", "task-5"]);
	});

	test("measures completion age across legacy and explicit UTC timestamps", () => {
		const task = createTask({
			status: "Done",
			createdDate: "2026-10-18 00:00",
			updatedDate: "2026-10-18T23:00:00Z",
		});
		expect(runStats([task], [], statuses).projectHealth.averageTaskAge).toBe(0);
	});

	test("handles empty task list", () => {
		const stats = runStats([], [], statuses);

		expect(stats.totalTasks).toBe(0);
		expect(stats.completedTasks).toBe(0);
		expect(stats.completionPercentage).toBe(0);
		expect(stats.draftCount).toBe(0);
		expect(stats.statusCounts["To Do"]).toBe(0);
		expect(stats.statusCounts["In Progress"]).toBe(0);
		expect(stats.statusCounts.Done).toBe(0);
	});

	test("counts tasks by status correctly", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", title: "Task 1", status: "To Do" }),
			createTask({ id: "task-2", title: "Task 2", status: "To Do" }),
			createTask({ id: "task-3", title: "Task 3", status: "In Progress" }),
			createTask({ id: "task-4", title: "Task 4", status: "Done" }),
			createTask({ id: "task-5", title: "Task 5", status: "Done" }),
		];

		const stats = runStats(tasks, [], statuses);

		expect(stats.totalTasks).toBe(5);
		expect(stats.completedTasks).toBe(2);
		expect(stats.completionPercentage).toBe(40);
		expect(stats.statusCounts["To Do"]).toBe(2);
		expect(stats.statusCounts["In Progress"]).toBe(1);
		expect(stats.statusCounts.Done).toBe(2);
	});

	test("counts tasks by priority correctly", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", title: "Task 1", status: "To Do", priority: "high" }),
			createTask({ id: "task-2", title: "Task 2", status: "To Do", priority: "high" }),
			createTask({ id: "task-3", title: "Task 3", status: "In Progress", priority: "medium" }),
			createTask({ id: "task-4", title: "Task 4", status: "Done", priority: "low" }),
			createTask({ id: "task-5", title: "Task 5", status: "Done" }), // No priority
		];

		const stats = runStats(tasks, [], statuses);

		expect(stats.priorityCounts.high).toBe(2);
		expect(stats.priorityCounts.medium).toBe(1);
		expect(stats.priorityCounts.low).toBe(1);
		expect(stats.noPriorityCount).toBe(1);
	});

	test("keeps configured None distinct from tasks without priority", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", priority: "None" }),
			createTask({ id: "task-2", priority: "Very High" }),
			createTask({ id: "task-3" }),
		];

		const stats = runStats(tasks, [], statuses, ["None", "Very High"]);

		expect(stats.priorityCounts.none).toBe(1);
		expect(stats.priorityCounts["very high"]).toBe(1);
		expect(stats.noPriorityCount).toBe(1);
	});

	test("counts drafts correctly", () => {
		const tasks: Task[] = [createTask({ id: "task-1", title: "Task 1", status: "To Do" })];
		const drafts: Task[] = [
			createTask({ id: "task-2", title: "Draft 1", status: "" }),
			createTask({ id: "task-3", title: "Draft 2", status: "" }),
		];

		const stats = runStats(tasks, drafts, statuses);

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

		const stats = runStats(tasks, [], statuses);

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

		const stats = runStats(tasks, [], statuses);

		expect(stats.projectHealth.staleTasks.length).toBe(1);
		expect(stats.projectHealth.staleTasks[0]?.id).toBe("task-1");
	});

	test("published milestone progress uses archived blockers without adding them to the task count", async () => {
		const site = new ApiClient(
			{},
			{
				version: "test",
				config: { projectName: "Storefront", statuses, labels: [], dateFormat: "yyyy-mm-dd" },
				milestones: [{ id: "m-1", title: "Checkout", description: "", rawContent: "" }],
				tasks: [
					createTask({ id: "TASK-1", milestone: "m-1", dependencies: ["TASK-8"] }),
					createTask({ id: "TASK-2", milestone: "checkout", dependencies: ["TASK-9"] }),
				],
				archivedDependencyStatuses: [
					{ id: "TASK-8", status: "Done" },
					{ id: "TASK-9", status: "In Progress" },
				],
			},
		);

		const report = await site.fetchStatistics();
		expect(report.summary?.totalTasks).toBe(2);
		expect(report.delivery?.milestones[0]).toMatchObject({ total: 2, ready: 1, blocked: 1 });
		expect(report.bottlenecks?.blockedTasks.items[0]?.abandonedDependencies).toEqual(["TASK-9"]);
	});

	test("identifies blocked tasks correctly", () => {
		const tasks: Task[] = [
			createTask({ id: "task-1", title: "Blocking Task", status: "In Progress" }),
			createTask({ id: "task-2", title: "Blocked Task", status: "To Do", dependencies: ["task-1"] }), // Depends on task-1 which is not done
			createTask({ id: "task-3", title: "Not Blocked", status: "To Do", dependencies: ["task-4"] }), // Depends on task-4 which is done
			createTask({ id: "task-4", title: "Done Task", status: "Done" }),
		];

		const stats = runStats(tasks, [], statuses);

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

		const stats = runStats(tasks, [], ["To Do", "In Progress", "Closed"]);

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

		const stats = runStats(tasks, [], statuses);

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
				questions: [{ index: 1, body: "Which auth token format?", createdDate: "2026-11-28", answers: [] }],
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
				title: "Stalled unplanned WIP",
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
				modifiedFiles: ["src/server/index.ts", "src/server/project.ts"],
				createdDate: "2026-12-06",
				updatedDate: "2026-12-07",
			}),
			makeTask({
				id: "BACK-9",
				title: "Active planned WIP C",
				status: "In Progress",
				assignee: ["@agent"],
				implementationPlan: "1. Coordinate server startup",
				modifiedFiles: ["src/server/index.ts", "src/server/other.ts"],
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
		if (tasks[6]) tasks[6].milestone = "m-1";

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
				labels: ["specification"],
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
			totalTasks: 8,
			openTasks: 6,
			completedTasks: 2,
			boardDoneCount: 1,
			archivedDoneCount: 1,
			archivedCancelledCount: 1,
			readyCount: 1,
			unassignedReadyCount: 1,
			inProgressCount: 3,
			blockedCount: 2,
			stalledWipCount: 1,
			overdueCount: 1,
			openBugCount: 1,
			waitingOnHumanCount: 3,
			draftCount: 1,
		});

		// Transitive dependency unblocker: BACK-1 unblocks both BACK-2 and BACK-3 and immediately readies BACK-2
		expect(snap.bottlenecks.unblockers.total).toBe(2);
		expect(snap.bottlenecks.unblockers.items[0]).toMatchObject({
			id: "BACK-1",
			immediateReadyCount: 1,
			immediateReadyIds: ["BACK-2"],
			directDependentsCount: 1,
			transitiveDependentsCount: 2,
			dependentIds: ["BACK-2", "BACK-3"],
		});

		// Human question cascade: BACK-1 has an open question and transitively holds up 2 downstream tasks
		expect(snap.waiting).toMatchObject({
			total: 3,
			openQuestionsCount: 1,
			downstreamBlockedByQuestionsCount: 2,
			proposedDecisionsCount: 1,
			draftCount: 1,
		});

		// Separated lead time vs active WIP age
		expect(snap.timings.leadTime.count).toBe(2);
		expect(snap.timings.leadTime.medianDays).toBe(3); // (4 days and 2 days)
		expect(snap.timings.activeWipAge.count).toBe(3);
		expect(snap.timings.activeWipAge.maxDays).toBe(28);

		// Exact file collision on src/server/index.ts across active non-stale BACK-5 and BACK-9 (stalled BACK-4 excluded; distinct files project.ts/other.ts do not collide)
		expect(snap.rigor.activeCollisions).toHaveLength(1);
		expect(snap.rigor.activeCollisions[0]).toMatchObject({
			path: "src/server/index.ts",
			activeInProgressCount: 2,
			activeTaskIds: ["BACK-5", "BACK-9"],
		});
		expect(snap.rigor.collisionPairs).toEqual([
			{
				taskA: "BACK-5",
				taskB: "BACK-9",
				sharedFiles: ["src/server/index.ts"],
			},
		]);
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
		expect(snap.records.documents.byLabel.specification).toBe(1);
		expect(snap.records.decisions.byStatus.proposed).toBe(1);
	});

	test("keeps a finished project and its parent complete outside the selected period", () => {
		const finished = makeTask({ status: "Done", createdDate: "2026-10-01", updatedDate: "2026-10-15" });
		const nodes = [
			{ id: "team", path: "/team", isSuperproject: true, children: ["api"] },
			{ id: "api", path: "/team/api", parentId: "team", projectInput: { tasks: [finished] } },
			{ id: "empty", path: "/empty", projectInput: { tasks: [] } },
		];
		for (const windowDays of [null, 14]) {
			const report = computeWorkspaceStatistics({
				scopeName: "Store",
				scopePath: "/",
				referenceDate: refDate,
				nodes,
				windowDays,
			});
			expect(report.summary.totalTasks).toBe(windowDays === null ? 1 : 0);
			expect(report.portfolio?.nodes.map((node) => [node.id, node.archetype])).toEqual([
				["team", "complete"],
				["api", "complete"],
				["empty", "empty"],
			]);
		}
	});

	test("counts older ambiguous and blocked active tasks once in live workspace history", () => {
		const createdDate = "2026-10-01";
		const projectInput = {
			ambiguousIds: new Set(["API-1"]),
			tasks: [
				makeTask({ id: "API-1", createdDate }),
				makeTask({ id: "API-2", createdDate, status: "In Progress", dependencies: ["API-1"] }),
			],
		};
		const report = computeWorkspaceStatistics({
			scopeName: "Store",
			scopePath: "/",
			referenceDate: refDate,
			windowDays: 14,
			nodes: [{ id: "api", path: "/api", projectInput }],
		});
		expect(report.summary.totalTasks).toBe(0);
		expect(report.summary.readyCount).toBe(0);
		expect(report.summary.blockedCount).toBe(1);
		expect(report.summary.inProgressCount).toBe(1);
		expect(report.trends.weeklySeries.at(-1)?.cumulativeOpen).toBe(2);
	});

	test("uses combined calendar weeks for workspace pace even in a short reporting window", () => {
		const project = (id: string, createdDate: string, completions: string[]) => ({
			id,
			path: `/workspace/${id}`,
			projectInput: {
				tasks: completions.map((updatedDate, index) =>
					makeTask({ id: `${id}-${index + 1}`, status: "Done", createdDate, updatedDate }),
				),
			},
		});
		// One task finishes each Monday. The third project starts partway through the eight weeks.
		const nodes = [
			project("SHOP", "2026-10-01", ["2026-10-19", "2026-11-02", "2026-11-23"]),
			project("API", "2026-10-01", ["2026-10-26", "2026-11-09", "2026-11-30"]),
			project("DATA", "2026-11-10", ["2026-11-16", "2026-12-07"]),
		];

		for (const windowDays of [null, 14]) {
			const report = computeWorkspaceStatistics({
				scopeName: "Store",
				scopePath: "/workspace",
				referenceDate: refDate,
				nodes,
				windowDays,
			});
			expect(report.trends.trailingPace).toEqual({
				weeksAnalyzed: 8,
				totalCompleted: 8,
				avgPerWeek: 1,
				medianPerWeek: 1,
				minPerWeek: 1,
				maxPerWeek: 1,
			});
		}
	});

	test("counts a young project's trailing pace from the calendar week of its first task", () => {
		// Dates are offsets from Monday 00:00 UTC of the run's current calendar week, so they never age out.
		const runClock = new Date();
		const daysSinceMonday = (runClock.getUTCDay() + 6) % 7;
		const monday = Date.UTC(runClock.getUTCFullYear(), runClock.getUTCMonth(), runClock.getUTCDate() - daysSinceMonday);
		const at = (days: number, hours = 0) => new Date(monday + (days * 24 + hours) * 60 * 60 * 1000);
		const trailingPace = (createdAt: Date, completedAt: Date[], viewedAt: Date) =>
			computeProjectStatistics({
				tasks: completedAt.map((doneAt, index) =>
					makeTask({
						id: `BACK-${index + 1}`,
						status: "Done",
						createdDate: formatUtcTimestamp(createdAt),
						updatedDate: formatUtcTimestamp(doneAt),
					}),
				),
				referenceDate: viewedAt,
			}).trends.trailingPace;

		// Started on Friday, five tasks done by Sunday, viewed on Monday: last week still counts.
		const fridayStart = trailingPace(at(-3, 10), [at(-3, 12), at(-2, 9), at(-2, 15), at(-1, 10), at(-1, 18)], at(0, 9));
		expect(fridayStart).toMatchObject({ weeksAnalyzed: 2, totalCompleted: 5 });

		// Started on Monday, viewed on the following Sunday: no week from before the project counts.
		const mondayStart = trailingPace(at(0), [at(2, 12)], at(6, 12));
		expect(mondayStart).toMatchObject({ weeksAnalyzed: 1, totalCompleted: 1 });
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

	test("lists each project's own open tasks once, the workspace's and a parent's own tasks included", () => {
		const done = { status: "Done", updatedDate: "2026-12-05" };
		const nodes = [
			{
				id: "commerce",
				name: "Commerce",
				path: "/ws/commerce",
				treePath: "commerce",
				isSuperproject: true,
				hasOwnRecords: true,
				children: ["shop"],
				projectInput: { tasks: [makeTask({ id: "COM-1" }), makeTask({ id: "COM-2", ...done })] },
			},
			{
				id: "shop",
				name: "Shop",
				parentId: "commerce",
				ancestors: [{ id: "commerce", name: "Commerce" }],
				path: "/ws/commerce/shop",
				treePath: "commerce/shop",
				projectInput: { tasks: [makeTask({ id: "SHOP-1" }), makeTask({ id: "SHOP-2", status: "In Progress" })] },
			},
			{
				id: "api",
				name: "API",
				path: "/ws/api",
				treePath: "api",
				projectInput: { tasks: [makeTask({ id: "API-1", ...done })] },
			},
		];
		const ownOpen = (snapshot: ReturnType<typeof computeWorkspaceStatistics>) =>
			snapshot.portfolio?.openTasksByProject ?? [];
		const sumOpen = (entries: Array<{ openTasks: number }>) => entries.reduce((sum, entry) => sum + entry.openTasks, 0);

		const workspace = computeWorkspaceStatistics({
			scopeName: "Orbit",
			scopePath: "/ws",
			referenceDate: refDate,
			rootInput: { tasks: [makeTask({ id: "ORB-1" })] },
			nodes,
		});
		// The root is named after the workspace. API has no open task, so it has no entry.
		expect(ownOpen(workspace).map((entry) => [entry.id, entry.name, entry.openTasks])).toEqual([
			[".", "Orbit", 1],
			["commerce", "Commerce", 1],
			["shop", "Shop", 2],
		]);
		expect(sumOpen(ownOpen(workspace))).toBe(workspace.summary.openTasks);
		// The parent row still covers its subtree, and a project without children reads the same as its row.
		const rows = workspace.portfolio?.nodes ?? [];
		expect(rows.find((row) => row.id === "commerce")?.openTasks).toBe(3);
		const shopRow = rows.find((row) => row.id === "shop");
		if (!shopRow) throw new Error("The shop row is missing");
		expect(ownOpen(workspace).find((entry) => entry.id === "shop")).toEqual({
			id: "shop",
			name: "Shop",
			lineage: shopRow.lineage,
			openTasks: shopRow.openTasks,
			stages: { ready: shopRow.stages.ready },
			completedTasks: shopRow.completedTasks,
			totalTasks: shopRow.totalTasks,
			completionPercentage: shopRow.completionPercentage,
			archetype: shopRow.archetype,
		});

		// Scoped to the parent, its own open task has an entry and the entries add up to the view.
		const scoped = computeWorkspaceStatistics({
			scopeId: "commerce",
			scopeName: "Commerce",
			scopePath: "/ws/commerce",
			referenceDate: refDate,
			nodes,
		});
		expect(ownOpen(scoped).map((entry) => [entry.id, entry.openTasks])).toEqual([
			["commerce", 1],
			["shop", 2],
		]);
		expect(sumOpen(ownOpen(scoped))).toBe(scoped.summary.openTasks);
	});

	test("scopes overview totals, weekly pace, trend granularity, lead time, and breakdowns across All, 90d, 30d, and 14d while preserving live queue truth", () => {
		const multiEraTasks: Task[] = [
			// 180 days ago (only in All), 10-day lead time
			makeTask({
				id: "BACK-10",
				title: "Initial 1.0 launch",
				status: "Done",
				priority: "low",
				type: "feature",
				assignee: ["@legacy"],
				labels: ["v1"],
				createdDate: "2026-06-01",
				updatedDate: "2026-06-11",
			}),
			// 60 days ago (in All and 90d, outside 30d/14d), 6-day lead time
			makeTask({
				id: "BACK-11",
				title: "Autumn refactor",
				status: "Done",
				priority: "medium",
				type: "feature",
				assignee: ["@bob"],
				labels: ["core"],
				createdDate: "2026-10-03",
				updatedDate: "2026-10-09",
			}),
			// 20 days ago (in All, 90d, 30d; outside 14d), 4-day lead time
			makeTask({
				id: "BACK-12",
				title: "November bugfix",
				status: "Done",
				priority: "high",
				type: "bug",
				assignee: ["@alice"],
				labels: ["bugfix"],
				createdDate: "2026-11-14",
				updatedDate: "2026-11-18",
			}),
			// 4 days ago (in All, 90d, 30d, 14d), 1-day lead time
			makeTask({
				id: "BACK-13",
				title: "December hotfix",
				status: "Done",
				priority: "high",
				type: "bug",
				assignee: ["@alice"],
				labels: ["hotfix"],
				createdDate: "2026-12-03",
				updatedDate: "2026-12-04",
			}),
			// Live In Progress task with an open question created 25 days ago (outside 14d, inside 30d)
			makeTask({
				id: "BACK-14",
				title: "Active architecture task",
				status: "In Progress",
				priority: "high",
				assignee: ["@alice"],
				createdDate: "2026-11-10",
				updatedDate: "2026-11-13",
				questions: [{ index: 1, body: "Approve migration schema?", createdDate: "2026-11-13", answers: [] }],
			}),
			// Live Blocked task created 45 days ago (outside 30d and 14d)
			makeTask({
				id: "BACK-15",
				title: "Downstream rollout",
				status: "To Do",
				priority: "medium",
				dependencies: ["BACK-14"],
				createdDate: "2026-10-24",
			}),
			// Live Ready task created 2 days ago (in 14d)
			makeTask({
				id: "BACK-16",
				title: "Fresh ready task",
				status: "To Do",
				priority: "low",
				createdDate: "2026-12-06",
			}),
		];

		const drafts: Task[] = [
			makeTask({ id: "DRAFT-1", status: "Draft", createdDate: "2026-09-01" }),
			makeTask({ id: "DRAFT-2", status: "Draft", createdDate: "2026-12-05" }),
		];

		const runFor = (windowDays: number | null) =>
			computeProjectStatistics({
				projectName: "Windowed Project",
				tasks: multiEraTasks,
				drafts,
				referenceDate: refDate,
				windowDays,
			});

		const snapAll = runFor(null);
		const snap90 = runFor(90);
		const snap30 = runFor(30);
		const snap14 = runFor(14);

		// 1. Overview totals, completed, remaining, drafts, and completion % change across windows
		expect(snapAll.summary.totalTasks).toBe(7);
		expect(snapAll.summary.completedTasks).toBe(4);
		expect(snapAll.summary.draftCount).toBe(2);

		expect(snap90.summary.totalTasks).toBe(6);
		expect(snap90.summary.completedTasks).toBe(3);

		expect(snap30.summary.totalTasks).toBe(4);
		expect(snap30.summary.completedTasks).toBe(2);
		expect(snap30.summary.draftCount).toBe(1);

		expect(snap14.summary.totalTasks).toBe(2);
		expect(snap14.summary.completedTasks).toBe(1);
		expect(snap14.summary.openTasks).toBe(1);
		expect(snap14.summary.completionPercentage).toBe(50);

		// 2. Weekly pace, sparkline/trend bucket resolution, and completed lead time change per window
		expect(snap14.trends.bucketGranularity).toBe("day");
		expect(snap14.trends.weeklySeries).toHaveLength(14);
		expect(snap30.trends.bucketGranularity).toBe("week");
		expect(snap30.trends.weeklySeries).toHaveLength(5);
		expect(snap90.trends.weeklySeries).toHaveLength(13);
		expect(snapAll.trends.weeklySeries.length).toBeGreaterThan(20);

		expect(snap14.trends.avgCompletedPerWeek).toBe(0.5); // 1 completed in 2 weeks
		expect(snap14.timings.leadTime.medianDays).toBe(1);
		expect(snap30.timings.leadTime.medianDays).toBe(3); // median of [1, 4] rounded
		expect(snap90.timings.leadTime.medianDays).toBe(4); // median of [1, 4, 6]
		expect(snapAll.timings.leadTime.medianDays).toBe(5); // median of [1, 4, 6, 10]

		// 3. Breakdowns narrow to the active window
		expect(snapAll.distributions.assignees.map((a) => a.assignee)).toContain("@legacy");
		expect(snap14.distributions.assignees.map((a) => a.assignee)).toEqual(["@alice"]);

		// 4. Live actionable queue signals stay truthful across every window, even 14d
		for (const snap of [snapAll, snap90, snap30, snap14]) {
			expect(snap.summary.inProgressCount).toBe(1);
			expect(snap.summary.readyCount).toBe(1);
			expect(snap.summary.blockedCount).toBe(1);
			expect(snap.summary.waitingOnHumanCount).toBe(3); // One task with a question and two drafts
			expect(snap.waiting.draftCount).toBe(2);
			expect(snap.bottlenecks.unblockers.total).toBe(1);
			expect(snap.bottlenecks.unblockers.items[0]?.id).toBe("BACK-14");
		}
	});

	test("Verifies 2.0 analytical invariants: immediate-ready unblocker ranking, 3-way blocker split, sub-48h lead time, Core Loop audit, response time, and workspace math", () => {
		const snap = computeProjectStatistics({
			projectName: "Analytical Suite",
			priorities: ["None", "High"],
			milestones: [{ id: "m-2", title: "Release Gate", dueDate: "2026-12-20", description: "", rawContent: "" }],
			referenceDate: refDate,
			tasks: [
				// Unblocker A: transitive reach 2 (X -> Y), immediateReadyCount = 1 (only X becomes ready)
				makeTask({ id: "BACK-101", title: "Deep chain blocker", status: "In Progress", updatedDate: "2026-12-07" }),
				makeTask({ id: "BACK-102", title: "Chain mid", status: "To Do", dependencies: ["BACK-101"] }),
				makeTask({ id: "BACK-103", title: "Chain leaf", status: "To Do", dependencies: ["BACK-102"] }),
				// Unblocker B: transitive reach 2, immediateReadyCount = 2 (both dependents have no other blockers!) + gates m-2
				makeTask({
					id: "BACK-104",
					title: "Immediate fan-out blocker",
					status: "To Do",
					priority: "High",
					modifiedFiles: ["src/core/engine.ts"],
				}),
				makeTask({
					id: "BACK-105",
					title: "Fan-out 1",
					status: "To Do",
					milestone: "m-2",
					dependencies: ["BACK-104"],
				}),
				makeTask({
					id: "BACK-106",
					title: "Fan-out 2",
					status: "To Do",
					dependencies: ["BACK-104"],
				}),
				// Blocked on unknown ID and abandoned archived task
				makeTask({
					id: "BACK-107",
					title: "Blocked on ghost and abandoned",
					status: "To Do",
					priority: "None",
					dependencies: ["BACK-999", "BACK-108"],
				}),
				makeTask({
					id: "BACK-108",
					title: "Abandoned experiment",
					status: "To Do",
					source: "archived",
				}),
				// Active WIP with modifiedFiles + multi-question age pairing + answered question
				makeTask({
					id: "BACK-109",
					title: "Active engine work",
					status: "In Progress",
					assignee: ["@Claude"],
					modifiedFiles: ["src/core/engine.ts"],
					implementationPlan: "1. Refactor engine",
					acceptanceCriteriaItems: [
						{ index: 1, text: "Fast", checked: true },
						{ index: 2, text: "Safe", checked: false },
					],
					questions: [
						{
							index: 1,
							body: "Answered earlier",
							createdDate: "2026-12-05T10:00:00Z",
							answers: [{ body: "Yes", createdDate: "2026-12-05T16:00:00Z" }],
						},
						{ index: 2, body: "Recent follow-up?", createdDate: "2026-12-07T12:00:00Z", answers: [] },
						{ index: 3, body: "Oldest open question?", createdDate: "2026-12-01T12:00:00Z", answers: [] },
					],
					updatedDate: "2026-12-07",
				}),
				// Ready task referencing src/core/engine.ts -> predicted collision + missing priority
				makeTask({
					id: "BACK-110",
					title: "Ready follow-up touching engine",
					status: "To Do",
					priority: undefined,
					references: ["src/core/engine.ts"],
				}),
				// Open parent whose subtask is Done -> readyToCloseParents
				makeTask({ id: "BACK-111", title: "Open parent epic", status: "In Progress", updatedDate: "2026-12-07" }),
				makeTask({
					id: "BACK-112",
					title: "Completed child",
					status: "Done",
					parentTaskId: "BACK-111",
					assignee: ["@claude"],
					implementationPlan: "1. Ship child",
					acceptanceCriteriaItems: [{ index: 1, text: "Works", checked: true }],
					finalSummary: "Shipped cleanly",
					createdDate: "2026-12-07T00:00:00Z",
					updatedDate: "2026-12-07T06:00:00Z", // 6 hours lead time
				}),
			],
		});

		// 1. Immediate-ready unblocker BACK-104 ranks above BACK-101 and records gated milestone m-2
		expect(snap.bottlenecks.unblockers.items[0]).toMatchObject({
			id: "BACK-104",
			immediateReadyCount: 2,
			immediateReadyIds: ["BACK-105", "BACK-106"],
			gatedMilestones: ["m-2"],
		});
		expect(snap.bottlenecks.unblockers.items[1]).toMatchObject({
			id: "BACK-101",
			immediateReadyCount: 1,
			immediateReadyIds: ["BACK-102"],
		});

		// 2. 3-way blocker classification
		expect(snap.bottlenecks.blockedByWorkCount).toBe(4); // 102, 103, 105, 106
		expect(snap.bottlenecks.blockedByUnknownCount).toBe(1); // 107 -> BACK-999
		expect(snap.bottlenecks.blockedByAbandonedCount).toBe(1); // 107 -> BACK-108
		const b107 = snap.bottlenecks.blockedTasks.items.find((t) => t.id === "BACK-107");
		expect(b107?.abandonedDependencies).toEqual(["BACK-108"]);
		expect(b107?.missingDependencies).toEqual(["BACK-999"]);

		// 3. Multi-question oldest pairing + human response time (6h)
		expect(snap.waiting.questions[0]).toMatchObject({
			questionIndex: 3,
			questionBody: "Oldest open question?",
			waitingDays: 7,
			additionalQuestions: 1,
		});
		expect(snap.waiting.humanResponseTime).toMatchObject({
			answeredCount: 1,
			medianHours: 6,
		});

		// 4. Predicted collision + readyToCloseParents + sub-48h lead time + Core Loop audit + case-insensitive @claude
		expect(snap.rigor.predictedCollisions).toHaveLength(1);
		expect(snap.rigor.predictedCollisions[0]).toMatchObject({
			activeTaskIds: ["BACK-109"],
			overlappingFiles: ["src/core/engine.ts"],
		});
		expect(snap.rigor.readyToCloseParents.map((t) => t.id)).toEqual(["BACK-111"]);
		expect(snap.timings.leadTime.medianHours).toBe(6);
		expect(formatDurationHoursOrDays(snap.timings.leadTime.medianHours, snap.timings.leadTime.medianDays)).toBe("6h");
		expect(snap.rigor.activeWipAcceptanceCriteria).toMatchObject({ checked: 1, total: 2, percentage: 50 });
		expect(snap.rigor.finishedCoreLoopAudit).toMatchObject({
			totalDone: 1,
			fullLoopCount: 1,
			fullLoopPercentage: 100,
		});
		expect(snap.distributions.assignees).toHaveLength(1);
		expect(snap.distributions.assignees[0]?.total).toBe(2);

		// 5. Configured priority "None" stays distinct from unprioritized tasks
		const priorityLabels = snap.distributions.statusByPriority.map((p) => p.label);
		expect(priorityLabels).toContain("None");
		expect(priorityLabels).toContain("No priority");

		// 6. Workspace rollup invariants: no To Do double-counting on blocked tasks, duplicate errored mount guard, pooled P85, project-scoped collisions, and window-invariant archetypes
		const makeWorkspace = (windowDays: number | null) =>
			computeWorkspaceStatistics({
				scopeName: "Rollup Suite",
				scopePath: "/ws",
				referenceDate: refDate,
				windowDays,
				nodes: [
					{
						id: "svc-a",
						name: "Service A",
						path: "/ws/svc-a",
						treePath: "svc-a",
						projectInput: {
							tasks: [
								makeTask({
									id: "A-1",
									status: "In Progress",
									modifiedFiles: ["src/index.ts"],
									updatedDate: "2026-12-07",
								}),
								makeTask({
									id: "A-2",
									status: "In Progress",
									modifiedFiles: ["src/index.ts"],
									updatedDate: "2026-12-07",
								}),
								makeTask({ id: "A-3", status: "To Do", dependencies: ["A-1"] }),
								makeTask({
									id: "A-4",
									status: "Done",
									createdDate: "2026-12-01T00:00:00Z",
									updatedDate: "2026-12-02T00:00:00Z", // 24h
								}),
							],
						},
					},
					{
						id: "svc-b",
						name: "Service B",
						path: "/ws/svc-b",
						treePath: "svc-b",
						projectInput: {
							tasks: [
								// Same relative path in a different subproject must NOT collide with svc-a
								makeTask({
									id: "B-1",
									status: "In Progress",
									modifiedFiles: ["src/index.ts"],
									updatedDate: "2026-12-07",
								}),
								makeTask({ id: "B-2", status: "To Do", createdDate: "2026-09-01" }),
								makeTask({
									id: "B-3",
									status: "Done",
									createdDate: "2026-12-01T00:00:00Z",
									updatedDate: "2026-12-05T00:00:00Z", // 96h
								}),
							],
						},
					},
					{
						id: "svc-broken",
						name: "Broken Mount",
						path: "/ws/svc-a",
						treePath: "svc-broken",
						error: "Duplicate or unreadable config",
					},
				],
			});

		const wsAll = makeWorkspace(null);
		const ws14 = makeWorkspace(14);

		// Total tasks = 4 in svc-a + 3 in svc-b = 7 (errored duplicate mount at /ws/svc-a is NOT double-counted)
		expect(wsAll.summary.totalTasks).toBe(7);
		// To Do tasks = A-3 (blocked To Do) + B-2 (ready To Do) = 2 (not 3!)
		expect(wsAll.distributions.statusCounts["To Do"]).toBe(2);
		// Exact collision inside svc-a is preserved on workspace rigor, while svc-b/src/index.ts stays isolated
		expect(wsAll.rigor.collisionPairs).toEqual([
			{
				taskA: "A-1",
				taskB: "A-2",
				sharedFiles: ["svc-a:src/index.ts"],
				projectId: "svc-a",
			},
		]);
		// Pooled lead time valuesHours = [24, 96]
		expect(wsAll.timings.leadTime.valuesHours).toEqual([24, 96]);
		// Archetype for svc-b stays identical across All and 14d because archetypes use fixed 30d activity
		expect(wsAll.portfolio?.nodes.find((n) => n.id === "svc-b")?.archetype).toBe(
			ws14.portfolio?.nodes.find((n) => n.id === "svc-b")?.archetype,
		);
		// Error node remains visible in portfolio
		expect(wsAll.portfolio?.nodes.find((n) => n.id === "svc-broken")?.error).toContain("unreadable");
	});

	test("ranks unblockers that can be worked on ahead of blocked ones, the same way for a project and a workspace", () => {
		const tasks = [
			// A chain: T-1 is ready, T-2 waits on T-1, and T-3 and T-4 wait only on T-2.
			makeTask({ id: "T-1", title: "Ready root" }),
			makeTask({ id: "T-2", title: "Blocked middle", dependencies: ["T-1"] }),
			makeTask({ id: "T-3", title: "Chain leaf A", dependencies: ["T-2"] }),
			makeTask({ id: "T-4", title: "Chain leaf B", dependencies: ["T-2"] }),
			// Ready unblockers that make nothing ready immediately: T-5 reaches four tasks,
			// T-9 and T-6 reach two each, and T-9 has more direct dependents.
			makeTask({ id: "T-5", title: "Shared prerequisite" }),
			makeTask({ id: "T-6", title: "Narrow unblocker" }),
			makeTask({ id: "T-7", title: "Needs T-5 and T-9", dependencies: ["T-5", "T-9"] }),
			makeTask({ id: "T-8", title: "Also needs T-5 and T-9", dependencies: ["T-5", "T-9"] }),
			makeTask({ id: "T-9", title: "Wide unblocker" }),
			// T-10 is blocked and makes T-11 ready immediately.
			makeTask({ id: "T-10", title: "Needs T-5 and T-6", dependencies: ["T-5", "T-6"] }),
			makeTask({ id: "T-11", title: "Needs T-10", dependencies: ["T-10"] }),
		];
		const expectedOrder = ["T-1", "T-5", "T-9", "T-6", "T-2", "T-10"];

		const project = computeProjectStatistics({ tasks, referenceDate: refDate });
		expect(project.bottlenecks.unblockers.items.map((u) => u.id)).toEqual(expectedOrder);
		expect(project.bottlenecks.unblockers.items.map((u) => u.state)).toEqual([
			"ready",
			"ready",
			"ready",
			"ready",
			"blocked",
			"blocked",
		]);

		const workspace = computeWorkspaceStatistics({
			scopeName: "Ranking",
			scopePath: "/ws",
			referenceDate: refDate,
			nodes: [{ id: "app", name: "App", path: "/ws/app", treePath: "app", projectInput: { tasks } }],
		});
		expect(workspace.bottlenecks.unblockers.items.map((u) => u.id)).toEqual(expectedOrder);

		// An open question on T-2 changes its label, not its rank: it still cannot start before T-1 is done.
		const questionOnMiddle = tasks.map((task) =>
			task.id === "T-2"
				? { ...task, questions: [{ index: 1, body: "Which schema?", createdDate: "2026-12-01", answers: [] }] }
				: task,
		);
		const withQuestion = computeProjectStatistics({ tasks: questionOnMiddle, referenceDate: refDate });
		expect(withQuestion.bottlenecks.unblockers.items.map((u) => u.id)).toEqual(expectedOrder);
		expect(withQuestion.bottlenecks.unblockers.items.find((u) => u.id === "T-2")?.state).toBe("waiting-on-answer");
	});

	test("never reports an unblocker that is in progress or waits on an answer as blocked", () => {
		const snap = computeProjectStatistics({
			referenceDate: refDate,
			tasks: [
				makeTask({ id: "T-1", title: "Open prerequisite" }),
				makeTask({ id: "T-2", title: "Started before T-1 finished", status: "In Progress", dependencies: ["T-1"] }),
				makeTask({ id: "T-3", title: "Needs T-2", dependencies: ["T-2"] }),
				makeTask({
					id: "T-4",
					title: "Question while waiting on T-1",
					dependencies: ["T-1"],
					questions: [{ index: 1, body: "Which endpoint?", createdDate: "2026-12-01", answers: [] }],
				}),
				makeTask({ id: "T-5", title: "Needs T-4", dependencies: ["T-4"] }),
			],
		});

		const stateById = Object.fromEntries(snap.bottlenecks.unblockers.items.map((u) => [u.id, u.state]));
		expect(stateById).toEqual({ "T-1": "ready", "T-2": "in-progress", "T-4": "waiting-on-answer" });
	});
});
