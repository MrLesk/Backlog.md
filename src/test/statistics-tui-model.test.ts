import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { computeProjectStatistics, computeWorkspaceStatistics } from "../core/statistics.ts";
import * as statsLoader from "../core/statistics-loader.ts";
import { filterAndSortPortfolioNodes } from "../core/statistics-portfolio.ts";
import {
	buildAssigneeGridRows,
	buildBottleneckAttentionRows,
	buildCoreLoopRigorBarItems,
	buildDeliveryGridRows,
	buildHotspotAndCollisionRows,
	buildLiveNowActionCards,
	createInMemoryTuiWindowLoader,
	formatActivityCadenceTitle,
	formatAgingHistogramTitle,
	formatBlockerAndResponseSummary,
	formatFinishedCoreLoopAuditLine,
	formatLeadTimeSummaryTitle,
	formatPortfolioNodeReason,
	formatRecordsSummaryLine,
	getStatisticsSubTabs,
	OPEN_SCOPE_PANEL_TITLE,
	resolveStatisticsTuiLayout,
	resolveTaskForStatisticsInspection,
	THROUGHPUT_PANEL_TITLE,
} from "../ui/statistics-tui-model.ts";

let tempDirs: string[] = [];

afterEach(async () => {
	for (const dir of tempDirs) {
		await rm(dir, { recursive: true, force: true });
	}
	tempDirs = [];
});

describe("Statistics TUI 2.0 responsive layout, analytical builders, and in-memory window switching", () => {
	it("builds human-friendly titles (zero internal Braille jargon), live Now cards with auto-hidden Drafts, Core Loop audit, and predicted collisions", () => {
		expect(THROUGHPUT_PANEL_TITLE.toLowerCase()).not.toContain("braille");
		expect(OPEN_SCOPE_PANEL_TITLE.toLowerCase()).not.toContain("braille");

		const compact = resolveStatisticsTuiLayout(80, 24);
		expect(compact).toEqual({ compact: true, shortTabs: true, cols: 80, rows: 24 });

		const wide = resolveStatisticsTuiLayout(120, 38);
		expect(wide).toEqual({ compact: false, shortTabs: false, cols: 120, rows: 38 });

		const snap = computeProjectStatistics({
			projectName: "TUI Suite",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			windowDays: 14,
			milestones: [
				{ id: "m-1", title: "2.0 Release", dueDate: "2026-12-20", description: "", rawContent: "" },
				{ id: "m-2", title: "Empty Milestone", description: "", rawContent: "" },
			],
			documents: [
				{ id: "doc-1", title: "Spec", labels: ["spec"], createdDate: "2026-12-01", rawContent: "" },
				{ id: "doc-2", title: "Guide", labels: ["guide"], createdDate: "2026-12-02", rawContent: "" },
			],
			decisions: [
				{
					id: "decision-1",
					title: "Proposed ADR",
					date: "2026-12-03",
					status: "proposed",
					context: "",
					decision: "",
					consequences: "",
					rawContent: "",
				},
			],
			tasks: [
				{
					id: "BACK-1",
					title: "Quick finished child",
					status: "Done",
					parentTaskId: "BACK-2",
					milestone: "m-1",
					assignee: ["@alex"],
					labels: [],
					dependencies: [],
					implementationPlan: "1. Fix",
					acceptanceCriteriaItems: [{ index: 1, text: "Passes", checked: true }],
					finalSummary: "Done",
					createdDate: "2026-12-07T00:00:00Z",
					updatedDate: "2026-12-07T08:00:00Z",
				},
				{
					id: "BACK-2",
					title: "Open parent ready to close",
					status: "In Progress",
					assignee: ["@alex"],
					labels: [],
					dependencies: [],
					modifiedFiles: ["src/ui/statistics-tui.ts"],
					questions: [
						{
							index: 1,
							body: "Answered Q",
							createdDate: "2026-12-06T10:00:00Z",
							answers: [{ body: "Approved", createdDate: "2026-12-06T14:00:00Z" }],
						},
					],
					createdDate: "2026-12-05",
					updatedDate: "2026-12-07",
				},
				{
					id: "BACK-3",
					title: "Ready task touching active file",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: [],
					references: ["src/ui/statistics-tui.ts"],
					createdDate: "2026-12-07",
				},
			],
		});

		// 1. Live Now cards omit Drafts when 0 and include Drafts when > 0
		const cardsNoDrafts = buildLiveNowActionCards(snap);
		expect(cardsNoDrafts.map((c) => c.id)).toEqual(["waiting", "blocked", "risk", "ready"]);
		// Each count agrees with its noun: one proposed decision, no questions, no collisions.
		expect(cardsNoDrafts.find((c) => c.id === "waiting")?.detail).toBe("0 questions · 1 decision · 0 drafts");
		expect(cardsNoDrafts.find((c) => c.id === "risk")?.detail).toBe("0 collisions · 0 stale · 0 overdue");
		const oneCollision = computeProjectStatistics({
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			tasks: ["C-1", "C-2"].map((id) => ({
				id,
				title: `Parser work ${id}`,
				status: "In Progress",
				assignee: [],
				labels: [],
				dependencies: [],
				modifiedFiles: ["src/parser.ts"],
				createdDate: "2026-12-07",
				updatedDate: "2026-12-08",
			})),
		});
		expect(buildLiveNowActionCards(oneCollision).find((c) => c.id === "risk")?.detail).toBe(
			"1 collision · 0 stale · 0 overdue",
		);
		const snapWithDraft = computeProjectStatistics({
			projectName: "Draft Suite",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			tasks: [],
			drafts: [
				{
					id: "DRAFT-1",
					title: "Parked draft",
					status: "Draft",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-12-01",
					rawContent: "",
				},
			],
		});
		expect(buildLiveNowActionCards(snapWithDraft).map((c) => c.id)).toContain("drafts");

		// 2. Dynamic window & aging titles
		expect(getStatisticsSubTabs(snap, compact.shortTabs).map((t) => t.label)).toEqual([
			"Pulse",
			"Blockers",
			"Delivery",
			"Workload",
		]);
		expect(formatActivityCadenceTitle(null)).toBe(" 16-Week Activity Cadence ");
		expect(formatActivityCadenceTitle(14)).toBe(" 14d Activity Cadence ");
		expect(formatLeadTimeSummaryTitle(snap.timings.leadTime)).toContain("Med 8h");
		expect(formatAgingHistogramTitle("wip", snap)).toContain("Active In-Progress Age");

		// 3. Bottlenecks include proposed decisions and human answer time
		expect(formatBlockerAndResponseSummary(snap)).toContain("med 4h");
		const decRows = buildBottleneckAttentionRows(snap, "decisions");
		expect(decRows).toHaveLength(1);
		expect(decRows[0]).toMatchObject({ targetKind: "decision", targetId: "decision-1" });

		// 4. Delivery rows surface Parents Ready to Close, populated milestones, and separate empty milestones
		const delivery = buildDeliveryGridRows(snap);
		expect(delivery.rows[0]).toMatchObject({ targetKind: "task", targetId: "BACK-2", kind: "CLOSE PARENT" });
		expect(delivery.rows[1]).toMatchObject({ targetKind: "milestone", targetId: "m-1", kind: "MILESTONE" });
		expect(delivery.emptyMilestoneLabels).toEqual(["Empty Milestone (m-2)"]);
		expect(formatFinishedCoreLoopAuditLine(snap)).toContain("1 full loop (100%)");
		expect(formatFinishedCoreLoopAuditLine(snap)).toContain("@alex 100%");

		// 5. Workload surfaces predicted collisions and assignee Core Loop rigor
		const hotspots = buildHotspotAndCollisionRows(snap);
		expect(hotspots[0]?.state).toContain("PREDICTED BACK-3");
		const assignees = buildAssigneeGridRows(snap);
		expect(assignees[0]).toMatchObject({ assignee: "Unassigned Ready", readyOnly: true, ready: 1 });
		expect(assignees[1]?.coreLoopPct).toContain("100%");

		// 6. Core Loop rigor bars carry 0-100 percentages only, and records summary formats raw counts
		const bars = buildCoreLoopRigorBarItems(snap);
		expect(bars.map((b) => b.label)).toEqual([
			"Active WIP AC",
			"Active WIP DoD",
			"Planned Active WIP",
			"Finished Core Loop",
		]);
		expect(formatRecordsSummaryLine(snap)).toContain("Docs: 2 active (0 archived) · Decisions: 1 active (0 archived)");
	});

	it("filters and sorts workspace portfolio nodes and formats archetype reasons", () => {
		const ws = computeWorkspaceStatistics({
			scopeName: "Acme",
			scopePath: "/ws",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			nodes: [
				{
					id: "alpha",
					name: "Alpha API",
					path: "/ws/alpha",
					treePath: "alpha",
					projectInput: {
						tasks: [
							{
								id: "A-1",
								title: "Ready task",
								status: "To Do",
								assignee: [],
								labels: [],
								dependencies: [],
								createdDate: "2026-12-05",
							},
						],
					},
				},
				{
					id: "beta",
					name: "Beta Worker",
					path: "/ws/beta",
					treePath: "beta",
					projectInput: {
						tasks: [
							{
								id: "B-1",
								title: "Blocker",
								status: "In Progress",
								assignee: [],
								labels: [],
								dependencies: [],
								createdDate: "2026-12-04",
								updatedDate: "2026-12-07",
							},
							{
								id: "B-2",
								title: "Blocked 1",
								status: "To Do",
								assignee: [],
								labels: [],
								dependencies: ["B-1"],
								createdDate: "2026-12-05",
							},
						],
					},
				},
			],
		});

		const byBlocked = filterAndSortPortfolioNodes(ws, "all", "blocked");
		expect(byBlocked[0]?.id).toBe("beta");
		expect(formatPortfolioNodeReason(byBlocked[0])).toContain("Beta Worker");
	});

	it("recomputes [W] window switches in memory without re-reading disk and resolves tasks for [Enter] inspection", async () => {
		const dir = await mkdtemp(join(tmpdir(), "backlog-tui-stats-mem-"));
		tempDirs.push(dir);
		await mkdir(join(dir, "backlog", "tasks"), { recursive: true });
		await writeFile(
			join(dir, "backlog", "config.yml"),
			`project_name: "In-Memory TUI"\nstatuses:\n  - "To Do"\n  - "In Progress"\n  - "Done"\nprefixes:\n  task: "TUI"\n`,
			"utf8",
		);
		const core = new Core(dir);
		const created = await core.createTaskFromInput({ title: "Inspectable blocker", status: "In Progress" }, false);

		const readSpy = spyOn(statsLoader, "readProjectStatisticsInput");
		try {
			const reloadWindow = createInMemoryTuiWindowLoader({ core });
			const s14 = await reloadWindow(14);
			const s30 = await reloadWindow(30);
			const sAll = await reloadWindow(null);

			expect(readSpy).toHaveBeenCalledTimes(1);
			expect(s14.trends.windowDays).toBe(14);
			expect(s30.trends.windowDays).toBe(30);
			expect(sAll.trends.windowDays).toBeNull();

			const inspected = await resolveTaskForStatisticsInspection(dir, created.task.id);
			expect(inspected?.task.id).toBe(created.task.id);
			expect(inspected?.task.title).toBe("Inspectable blocker");

			if (!created.filePath) throw new Error("Missing task file");
			await Bun.write(created.filePath, "---\nid: TASK-1\ntitle: Damaged: later\n---\n");
			expect(await resolveTaskForStatisticsInspection(dir, created.task.id)).toBeNull();
		} finally {
			readSpy.mockRestore();
		}
	});
});
