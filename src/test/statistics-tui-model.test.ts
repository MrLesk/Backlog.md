import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { computeProjectStatistics } from "../core/statistics.ts";
import * as statsLoader from "../core/statistics-loader.ts";
import {
	buildCoreLoopRigorBarItems,
	createInMemoryTuiWindowLoader,
	formatActivityCadenceTitle,
	formatLeadTimeSummaryTitle,
	formatRecordsSummaryLine,
	getStatisticsSubTabs,
	resolveStatisticsTuiLayout,
	resolveTaskForStatisticsInspection,
} from "../ui/statistics-tui-model.ts";

let tempDirs: string[] = [];

afterEach(async () => {
	for (const dir of tempDirs) {
		await rm(dir, { recursive: true, force: true });
	}
	tempDirs = [];
});

describe("Statistics TUI 2.0 responsive layout, in-memory window switching, and task inspection", () => {
	it("adapts 80x24 compact layout, dynamic window headings, sub-48h lead-time labels, and raw Doc/Decision counts", () => {
		const compact = resolveStatisticsTuiLayout(80, 24);
		expect(compact).toEqual({ compact: true, shortTabs: true, cols: 80, rows: 24 });

		const wide = resolveStatisticsTuiLayout(120, 38);
		expect(wide).toEqual({ compact: false, shortTabs: false, cols: 120, rows: 38 });

		const snap = computeProjectStatistics({
			projectName: "TUI Suite",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			windowDays: 14,
			documents: [
				{ id: "doc-1", title: "Spec", labels: ["spec"], createdDate: "2026-12-01", rawContent: "" },
				{ id: "doc-2", title: "Guide", labels: ["guide"], createdDate: "2026-12-02", rawContent: "" },
			],
			decisions: [
				{
					id: "decision-1",
					title: "ADR",
					date: "2026-12-03",
					status: "accepted",
					context: "",
					decision: "",
					consequences: "",
					rawContent: "",
				},
			],
			tasks: [
				{
					id: "BACK-1",
					title: "Quick fix",
					status: "Done",
					assignee: ["@alex"],
					labels: [],
					dependencies: [],
					implementationPlan: "1. Fix",
					acceptanceCriteriaItems: [{ index: 1, text: "Passes", checked: true }],
					finalSummary: "Done",
					createdDate: "2026-12-07T00:00:00Z",
					updatedDate: "2026-12-07T08:00:00Z",
				},
			],
		});

		const shortTabLabels = getStatisticsSubTabs(snap, compact.shortTabs).map((t) => t.label);
		expect(shortTabLabels).toEqual(["Pulse", "Blockers", "Delivery", "Workload"]);

		expect(formatActivityCadenceTitle(null)).toBe(" 16-Week Activity Cadence ");
		expect(formatActivityCadenceTitle(14)).toBe(" 14d Activity Cadence ");
		expect(formatActivityCadenceTitle(30)).toBe(" 30d Activity Cadence ");
		expect(formatLeadTimeSummaryTitle(snap.timings.leadTime)).toContain("Med 8h");

		// Core Loop rigor bars carry 0-100 percentages only, never count * 10 Doc/Decision bars
		const bars = buildCoreLoopRigorBarItems(snap);
		expect(bars.map((b) => b.label)).toEqual([
			"Active WIP AC",
			"Active WIP DoD",
			"Planned Active WIP",
			"Finished Core Loop",
		]);
		expect(bars.find((b) => b.label === "Finished Core Loop")?.value).toBe(100);
		expect(formatRecordsSummaryLine(snap)).toBe("Docs: 2 active (0 archived) · Decisions: 1 active (0 archived)");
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
		} finally {
			readSpy.mockRestore();
		}
	});
});
