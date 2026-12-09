import { describe, expect, it } from "bun:test";
import { PassThrough } from "node:stream";
import { screen as createBlessedScreen, stripBlessedTags } from "neo-neo-bblessed";
import { computeProjectStatistics, computeWorkspaceStatistics } from "../core/statistics.ts";
import { renderStatisticsTui } from "../ui/statistics-tui.ts";
import type { ScreenInterface } from "../ui/tui.ts";

function makeHeadlessScreen(
	cols = 120,
	rows = 38,
): {
	screen: ScreenInterface;
	input: PassThrough;
	output: PassThrough;
} {
	const input = new PassThrough();
	const output = new PassThrough();
	(output as unknown as { columns: number; rows: number; isTTY: boolean }).columns = cols;
	(output as unknown as { columns: number; rows: number; isTTY: boolean }).rows = rows;
	(output as unknown as { columns: number; rows: number; isTTY: boolean }).isTTY = true;
	const scr = createBlessedScreen({
		input,
		output,
		terminal: "xterm-256color",
		smartCSR: true,
		fullUnicode: true,
	});
	return { screen: scr, input, output };
}

function collectScreenText(scr: ScreenInterface): string {
	const lines: string[] = [];
	const walk = (node: unknown) => {
		if (!node || typeof node !== "object") return;
		const rec = node as { content?: unknown; options?: { label?: unknown }; children?: unknown[] };
		if (typeof rec.options?.label === "string") lines.push(stripBlessedTags(rec.options.label));
		if (typeof rec.content === "string" && rec.content.length > 0) {
			lines.push(stripBlessedTags(rec.content));
		}
		if (Array.isArray(rec.children)) {
			for (const child of rec.children) walk(child);
		}
	};
	walk(scr);
	return lines.join("\n");
}

describe("Interactive Statistics TUI (neo-neo-bblessed charts)", () => {
	it("renders Braille & block charts across tabs, cycles windows, and supports sub-view back navigation", async () => {
		const baseSnapshot = computeProjectStatistics({
			projectName: "TUI Project",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			statuses: ["To Do", "In Progress", "Done"],
			priorities: ["high", "low"],
			tasks: [
				{
					id: "TUI-1",
					title: "Build Braille chart canvas",
					status: "Done",
					priority: "high",
					type: "feature",
					assignee: ["@alex"],
					labels: ["tui"],
					dependencies: [],
					createdDate: "2026-11-20",
					updatedDate: "2026-11-25",
					modifiedFiles: ["src/ui/statistics-tui.ts"],
				},
				{
					id: "TUI-2",
					title: "Wire workspace portfolio matrix",
					status: "In Progress",
					priority: "low",
					type: "feature",
					assignee: ["@alex"],
					labels: ["workspace"],
					dependencies: [],
					createdDate: "2026-12-01",
					updatedDate: "2026-12-07",
					modifiedFiles: ["src/ui/statistics-tui.ts"],
				},
			],
		});

		const { screen, input } = makeHeadlessScreen();
		const reloadedWindows: Array<number | null> = [];

		const tuiPromise = renderStatisticsTui(baseSnapshot, {
			canGoBack: true,
			screenFactory: () => screen,
			reloadSnapshot: async (days) => {
				reloadedWindows.push(days);
				return computeProjectStatistics({
					projectName: "TUI Project",
					referenceDate: new Date("2026-12-08T12:00:00Z"),
					windowDays: days,
					tasks: [],
				});
			},
		});

		// Default single-project tab is Pulse & Flow
		const pulseText = collectScreenText(screen);
		expect(pulseText).toContain("TUI Project");
		expect(pulseText).toContain("Throughput & Open Scope (Braille)");
		expect(pulseText).toContain("16-Week Activity Cadence");

		// Switch to tab 2 (Bottlenecks), tab 3 (Delivery), tab 4 (Workload)
		input.write("2");
		expect(collectScreenText(screen)).toContain("Highest-Leverage Unblockers");

		input.write("3");
		expect(collectScreenText(screen)).toContain("Core Loop Rigor & Knowledge");

		input.write("4");
		expect(collectScreenText(screen)).toContain("Codebase Hotspots & File Collisions");
		expect(collectScreenText(screen)).toContain("src/ui");

		// Press 'w' to cycle window from All (null) -> 14d, and switch back to tab 1 to verify dynamic cadence heading
		input.write("w");
		await new Promise((r) => setTimeout(r, 20));
		expect(reloadedWindows).toEqual([14]);
		expect(collectScreenText(screen)).toContain("[14d]");
		input.write("1");
		expect(collectScreenText(screen)).toContain("14d Activity Cadence");

		// Press 's' to return "back" to caller TUI
		input.write("s");
		const outcome = await tuiPromise;
		expect(outcome).toBe("back");
	});

	it("renders compact 80x24 layout without clipping, shows raw Doc/Decision counts, and dispatches [Enter] task inspection", async () => {
		const compactSnapshot = computeProjectStatistics({
			projectName: "Compact 80x24",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			documents: [{ id: "doc-1", title: "Spec", labels: [], createdDate: "2026-12-01", rawContent: "" }],
			decisions: [
				{
					id: "decision-1",
					title: "ADR",
					date: "2026-12-02",
					status: "accepted",
					context: "",
					decision: "",
					consequences: "",
					rawContent: "",
				},
			],
			tasks: [
				{
					id: "TUI-10",
					title: "Blocker task",
					status: "In Progress",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-12-01",
					updatedDate: "2026-12-07",
				},
				{
					id: "TUI-11",
					title: "Blocked dependent",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: ["TUI-10"],
					createdDate: "2026-12-02",
				},
			],
		});

		const { screen, input } = makeHeadlessScreen(80, 24);
		const selectedIds: string[] = [];
		const tuiPromise = renderStatisticsTui(compactSnapshot, {
			screenFactory: () => screen,
			onSelectTask: (taskId) => {
				selectedIds.push(taskId);
			},
		});

		const pulse80 = collectScreenText(screen);
		expect(pulse80).toContain("1:Pulse");
		expect(pulse80).toContain("2:Blockers");
		expect(pulse80).toContain("Now & Period (All)");

		// Tab 3 shows raw Doc/Decision counts instead of count * 10 % bars
		input.write("3");
		expect(collectScreenText(screen)).toContain("Docs: 1 active (0 archived) · Decisions: 1 active (0 archived)");

		// Tab 2 (Blockers) focuses the interactive grid and [Enter] triggers task inspection
		input.write("2");
		input.write("\r");
		expect(selectedIds).toEqual(["TUI-10"]);

		input.write("q");
		expect(await tuiPromise).toBe("quit");
	});

	it("opens on the Portfolio matrix tab by default for workspace snapshots", async () => {
		const wsSnapshot = computeWorkspaceStatistics({
			scopeName: "TUI Workspace",
			scopePath: "/ws",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			nodes: [
				{
					id: "svc-a",
					name: "Service Alpha",
					path: "/ws/svc-a",
					relativePath: "svc-a",
					treePath: "svc-a",
					projectInput: {
						projectId: "svc-a",
						projectName: "Service Alpha",
						tasks: [
							{
								id: "A-1",
								title: "Alpha task",
								status: "To Do",
								assignee: [],
								labels: [],
								dependencies: [],
								createdDate: "2026-12-02",
							},
						],
					},
				},
			],
		});

		const { screen, input } = makeHeadlessScreen();
		const tuiPromise = renderStatisticsTui(wsSnapshot, {
			screenFactory: () => screen,
		});

		const text = collectScreenText(screen);
		expect(text).toContain("Projects Health & Velocity");
		expect(text).toContain("Service Alpha");

		input.write("q");
		const outcome = await tuiPromise;
		expect(outcome).toBe("quit");
	});
});
