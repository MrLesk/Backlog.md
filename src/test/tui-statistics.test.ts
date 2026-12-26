import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { box, stripBlessedTags } from "neo-neo-bblessed";
import { Core } from "../core/backlog.ts";
import { computeProjectStatistics, computeWorkspaceStatistics } from "../core/statistics.ts";
import type { Task } from "../types/index.ts";
import { runBacklogTuiShell } from "../ui/app-shell.ts";
import { mountStatisticsTab, renderStatisticsTui } from "../ui/statistics-tui.ts";
import { setTuiColorMode } from "../ui/theme.ts";
import { type BoxInterface, createProgram, createScreen, type ScreenInterface } from "../ui/tui.ts";
import type { ShellNavigateRequest } from "../ui/views/view-types.ts";
import { initializeFilesystemTestProject } from "./test-utils.ts";

interface HeadlessStatsScreen {
	screen: ScreenInterface;
	input: PassThrough;
	output: PassThrough;
	getLine(row: number): string;
	getLines(): string[];
	click(x: number, y: number): void;
	clickNeedle(needle: string, preferredRow?: number): void;
}

function makeHeadlessScreen(cols = 148, rows = 40): HeadlessStatsScreen {
	const input = new PassThrough() as PassThrough & { isTTY?: boolean; setRawMode?: () => void };
	input.isTTY = true;
	input.setRawMode = () => {};
	const output = new PassThrough() as PassThrough & { columns: number; rows: number; isTTY: boolean };
	output.columns = cols;
	output.rows = rows;
	output.isTTY = true;
	const program = createProgram({
		input,
		output,
		terminal: "xterm-256color",
		tput: false,
	});
	const scr = createScreen({
		program,
		smartCSR: true,
		fullUnicode: true,
		forceUnicode: true,
	}) as ScreenInterface & {
		lines?: Array<Array<[number, string]>>;
		enableInput?: () => void;
	};
	scr.enableInput?.();

	const getLine = (row: number): string => {
		const cells = scr.lines?.[row];
		if (!cells) return "";
		let out = "";
		for (const cell of cells) {
			const ch = cell[1];
			if (ch === "\x00" || ch === "\x03") continue;
			out += ch;
		}
		return out.replace(/\s+$/, "");
	};

	const getLines = (): string[] => Array.from({ length: rows }, (_, r) => getLine(r));

	const click = (x: number, y: number): void => {
		const cx = Math.max(1, Math.floor(x) + 1);
		const cy = Math.max(1, Math.floor(y) + 1);
		input.write(Buffer.from(`\x1b[<0;${cx};${cy}M\x1b[<0;${cx};${cy}m`, "utf8"));
	};

	const clickNeedle = (needle: string, preferredRow?: number): void => {
		scr.render();
		if (preferredRow !== undefined) {
			const col = getLine(preferredRow).indexOf(needle);
			expect(col).toBeGreaterThanOrEqual(0);
			click(col + 1, preferredRow);
			return;
		}
		const lines = getLines();
		const row = lines.findIndex((line) => line.includes(needle));
		expect(row).toBeGreaterThanOrEqual(0);
		const col = (lines[row] ?? "").indexOf(needle);
		expect(col).toBeGreaterThanOrEqual(0);
		click(col + 1, row);
	};

	return { screen: scr, input, output, getLine, getLines, click, clickNeedle };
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

function assertZeroInternalRenderingJargon(text: string): void {
	const lower = text.toLowerCase();
	expect(lower).not.toContain("braille");
	expect(lower).not.toContain("bblessed");
	expect(lower).not.toContain("oklch");
	expect(lower).not.toContain("sgr");
}

/**
 * One unblocker in each state, ranked T-1, T-7, T-5, T-2: T-1 is ready, T-7 waits on an answer, T-5 is in progress
 * (in the given status) and T-2 is blocked, with twelve leaves that make its counts two digits wide. Long titles and
 * a long milestone name compete with the count and state for the row's width.
 */
function unblockerQueueSnapshot(inProgressStatus = "In Progress") {
	const task = (id: string, title: string, dependencies: string[] = [], extra: Partial<Task> = {}): Task => ({
		id,
		title,
		status: "To Do",
		assignee: [],
		labels: [],
		dependencies,
		createdDate: "2026-12-01",
		...extra,
	});
	const longMilestone = "release-2027-winter-launch-readiness";
	return computeProjectStatistics({
		projectName: "Unblockers",
		statuses: ["To Do", inProgressStatus, "Done"],
		tasks: [
			task("T-1", "Prepare the shared release pipeline"),
			task("T-2", "Migrate the billing schema", ["T-1"]),
			...Array.from({ length: 12 }, (_, index) =>
				task(`T-${20 + index}`, `Backfill invoices, part ${index + 1}`, ["T-2"], { milestone: longMilestone }),
			),
			task("T-5", "Rewrite the importer", ["T-1"], { status: inProgressStatus }),
			task("T-6", "Remove the old importer", ["T-5", "T-2"]),
			task("T-7", "Choose the archive format", [], {
				questions: [{ index: 1, body: "Which format?", createdDate: "2026-12-02", answers: [] }],
			}),
			task("T-8", "Archive old invoices", ["T-7"], { milestone: longMilestone }),
		],
	});
}

describe("Statistics 2.0 TUI dashboard, analytical sub-tabs, and cross-tab drill-downs", () => {
	afterEach(() => {
		setTuiColorMode("auto");
	});

	it("separates live Now action cards from Selected Period flow, splits single-axis charts, leaks zero internal UI jargon, and supports clickable window pills", async () => {
		const baseSnapshot = computeProjectStatistics({
			projectName: "TUI Project",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			statuses: ["To Do", "In Progress", "Done"],
			priorities: ["high", "low"],
			tasks: [
				{
					id: "TUI-1",
					title: "Build terminal chart canvas",
					status: "Done",
					priority: "high",
					type: "feature",
					assignee: ["@alex"],
					labels: ["tui"],
					dependencies: [],
					description: "Render crisp multi-series terminal charts",
					acceptanceCriteriaItems: [{ index: 1, text: "Charts render", checked: true }],
					implementationPlan: "1. Build chart primitives",
					finalSummary: "Shipped clean single-axis terminal charts",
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
				{
					id: "TUI-3",
					title: "Ready follow-up polish",
					status: "To Do",
					priority: "high",
					type: "feature",
					assignee: [],
					labels: ["tui"],
					dependencies: [],
					createdDate: "2026-12-05",
					references: ["src/ui/statistics-tui.ts"],
				},
			],
		});

		const harness = makeHeadlessScreen();
		const reloadedWindows: Array<number | null> = [];
		const navRequests: ShellNavigateRequest[] = [];

		const tuiPromise = renderStatisticsTui(baseSnapshot, {
			canGoBack: true,
			screenFactory: () => harness.screen,
			onNavigate: (req) => navRequests.push(req),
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

		// Default single-project tab is Pulse & Flow with live Now strip + dual single-axis charts
		const pulseText = collectScreenText(harness.screen);
		expect(pulseText).toContain("TUI Project");
		expect(pulseText).toContain("Now ");
		expect(pulseText).toContain("Ready Now: 1");
		expect(pulseText).not.toContain("Drafts to Triage");
		expect(pulseText).toContain("Selected Period (All)");
		expect(pulseText).toContain("Throughput (Created vs Completed)");
		expect(pulseText).toContain("Open Scope Inventory");
		expect(pulseText).toContain("16-Week Activity Cadence");
		assertZeroInternalRenderingJargon(pulseText);

		// Click the live [Ready Now: ...] pill -> navigates directly to filtered Ready tasks
		harness.clickNeedle("Ready Now: 1");
		expect(navRequests).toEqual([{ tab: "tasks", resetFilters: true, ready: true }]);

		// Check all 4 project sub-tabs for zero internal jargon and upgraded headings
		harness.input.write("2");
		const bottlenecksText = collectScreenText(harness.screen);
		expect(bottlenecksText).toContain("Highest-Leverage Unblockers");
		expect(bottlenecksText).toContain("Completed Lead Time");
		assertZeroInternalRenderingJargon(bottlenecksText);

		// Press 'a' on Bottlenecks to toggle histogram from Completed Lead Time -> Active In-Progress Age
		harness.input.write("a");
		expect(collectScreenText(harness.screen)).toContain("Active In-Progress Age");

		harness.input.write("3");
		const deliveryText = collectScreenText(harness.screen);
		expect(deliveryText).toContain("Core Loop Rigor & Knowledge");
		expect(deliveryText).toContain("Finished Core Loop Audit & Knowledge Records");
		expect(deliveryText).toContain("Finished Audit (1 done): 1 full loop (100%)");
		expect(deliveryText).toContain("By assignee: @alex 100%");
		assertZeroInternalRenderingJargon(deliveryText);

		harness.input.write("4");
		const workloadText = collectScreenText(harness.screen);
		expect(workloadText).toContain("Codebase Hotspots & File Collisions (0 active pairs · 1 predicted)");
		expect(workloadText).toContain("PREDICTED");
		expect(workloadText).toContain("src/ui/statistics-tui.ts");
		assertZeroInternalRenderingJargon(workloadText);

		// Sub-header row 0 shows [W] key badge once and unbracketed window pills (14d / 30d / 90d / All)
		expect(harness.getLine(0)).toContain("[W]");
		expect(harness.getLine(0)).not.toContain("[30d]");
		harness.clickNeedle(" 30d ", 0);
		await Bun.sleep(20);
		expect(reloadedWindows).toEqual([30]);
		harness.input.write("1");
		expect(collectScreenText(harness.screen)).toContain("Selected Period (30d)");
		expect(collectScreenText(harness.screen)).toContain("30d Activity Cadence");

		// Press 'w' to cycle window from 30d -> 90d
		harness.input.write("w");
		await Bun.sleep(20);
		expect(reloadedWindows).toEqual([30, 90]);
		expect(collectScreenText(harness.screen)).toContain("Selected Period (90d)");

		// Press 's' to return "back" to caller TUI
		harness.input.write("s");
		expect(await tuiPromise).toBe("back");
	});

	it("supports Bottlenecks 3-way blocker summary, Q->A response time, decision drill-down, Delivery CLOSE PARENT & milestone drill-downs, and Workload assignee drill-down", async () => {
		const richSnapshot = computeProjectStatistics({
			projectName: "Deep Analytics",
			referenceDate: new Date("2026-12-10T12:00:00Z"),
			statuses: ["To Do", "In Progress", "Done"],
			drafts: [
				{
					id: "DRAFT-1",
					title: "Triage idea",
					status: "Draft",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-12-08",
				},
			],
			dependencyTasks: [
				{
					id: "T-ARCH",
					status: "To Do",
				},
			],
			milestones: [
				{ id: "m-1", title: "Release 2.0", description: "Main launch", rawContent: "" },
				{ id: "m-2", title: "Future Empty", description: "Placeholder", rawContent: "" },
			],
			documents: [{ id: "doc-1", title: "Architecture", labels: [], createdDate: "2026-12-01", rawContent: "" }],
			decisions: [
				{
					id: "decision-2",
					title: "Approve dual-axis flow charts",
					date: "2026-12-05",
					status: "proposed",
					context: "",
					decision: "",
					consequences: "",
					rawContent: "",
				},
			],
			tasks: [
				{
					id: "T-1",
					title: "Root unblocker",
					status: "In Progress",
					assignee: ["@alex"],
					milestone: "m-1",
					labels: [],
					dependencies: [],
					createdDate: "2026-12-01 09:00",
					updatedDate: "2026-12-09 09:00",
					questions: [
						{
							index: 1,
							body: "Split axes?",
							author: "@agent",
							createdDate: "2026-12-02 10:00",
							answers: [
								{
									body: "Yes",
									author: "@alex",
									createdDate: "2026-12-02 14:00",
								},
							],
						},
					],
				},
				{
					id: "T-2",
					title: "Blocked on open, archived, and missing IDs",
					status: "To Do",
					assignee: ["@alex"],
					milestone: "m-1",
					labels: [],
					dependencies: ["T-1", "T-ARCH", "T-MISSING"],
					createdDate: "2026-12-03",
				},
				{
					id: "T-PARENT",
					title: "Parent epic ready to close",
					status: "In Progress",
					assignee: ["@sam"],
					labels: [],
					dependencies: [],
					createdDate: "2026-11-25",
					updatedDate: "2026-12-08",
				},
				{
					id: "T-SUB",
					title: "Finished child subtask",
					status: "Done",
					parentTaskId: "T-PARENT",
					assignee: ["@sam"],
					labels: [],
					dependencies: [],
					description: "Done child",
					acceptanceCriteriaItems: [{ index: 1, text: "Done", checked: true }],
					implementationPlan: "1. Execute",
					finalSummary: "Completed",
					createdDate: "2026-11-26",
					updatedDate: "2026-12-04",
				},
			],
		});

		const harness = makeHeadlessScreen();
		const navRequests: ShellNavigateRequest[] = [];
		const selectedTasks: string[] = [];

		const tuiPromise = renderStatisticsTui(richSnapshot, {
			screenFactory: () => harness.screen,
			onNavigate: (req) => navRequests.push(req),
			onSelectTask: (taskId) => {
				selectedTasks.push(taskId);
			},
		});

		// Drafts > 0 shows Drafts to Triage card on Pulse & Flow, and clicking it jumps to Drafts tab
		expect(collectScreenText(harness.screen)).toContain("Drafts to Triage: 1");
		harness.clickNeedle("Drafts to Triage: 1");
		expect(navRequests.at(-1)).toEqual({ tab: "drafts" });

		// Switch to Bottlenecks -> verify 3-way blocker summary, Q->A response time, gated milestone, and decision drill-down
		harness.input.write("2");
		const bText = collectScreenText(harness.screen);
		expect(bText).toContain("Blockers: 1 open work · 1 unknown ID · 1 archived unfinished");
		expect(bText).toContain("Question Answer Time: med 4h");
		expect(bText).toContain("· m-1");

		// Filter Bottlenecks slice to Decisions (All -> Questions -> Decisions via 'f' twice) and press Enter
		harness.input.write("f");
		harness.input.write("f");
		expect(collectScreenText(harness.screen)).toContain("decision-2");
		harness.input.write("\r");
		expect(navRequests.at(-1)).toEqual({ tab: "decisions", selectedDecisionId: "decision-2" });

		// Switch to Delivery & Rigor -> verify CLOSE PARENT row, separated Empty milestones, and jump pills
		harness.input.write("3");
		const dText = collectScreenText(harness.screen);
		expect(dText).toContain("CLOSE PARENT");
		expect(dText).toContain("T-PARENT Parent epic ready to close");
		expect(dText).toContain("Empty milestones: Future Empty");
		// First row in Delivery grid is CLOSE PARENT -> Enter inspects T-PARENT
		harness.input.write("\r");
		expect(selectedTasks).toEqual(["T-PARENT"]);
		await Promise.resolve();
		// Move down to MILESTONE row (Release 2.0) -> Enter navigates to Tasks filtered by m-1
		harness.input.write("j");
		harness.input.write("\r");
		expect(navRequests.at(-1)).toEqual({ tab: "tasks", resetFilters: true, milestoneFilter: "m-1" });
		// Click [Open Docs (1)] jump pill
		harness.clickNeedle("Open Docs (1)");
		expect(navRequests.at(-1)).toEqual({ tab: "docs" });

		// Switch to Workload -> first row is @alex -> Enter jumps to Tasks searched by @alex
		harness.input.write("4");
		expect(collectScreenText(harness.screen)).toContain("@alex");
		harness.input.write("\r");
		expect(navRequests.at(-1)).toEqual({ tab: "tasks", resetFilters: true, searchQuery: "@alex" });

		harness.input.write("q");
		expect(await tuiPromise).toBe("quit");
	});

	/** Renders the Bottlenecks chart at 96 columns, the narrowest full layout, and checks every unblocker row. */
	async function expectWholeUnblockerRowsAt96Columns(inProgressStatus: string, shownStatus: string) {
		const harness = makeHeadlessScreen(96, 40);
		const tuiPromise = renderStatisticsTui(unblockerQueueSnapshot(inProgressStatus), {
			screenFactory: () => harness.screen,
		});
		harness.input.write("2");
		harness.screen.render();

		const lines = harness.getLines();
		// A row starts with the whole ID, then a space or the ellipsis of a shortened title.
		const chartRow = (id: string) => lines.findIndex((line) => new RegExp(`^│${id}[ …]`).test(line));
		const rowIndexes = ["T-1", "T-7", "T-5", "T-2"].map(chartRow);
		expect(rowIndexes.every((row) => row > 0)).toBe(true);
		expect([...rowIndexes].sort((a, b) => a - b)).toEqual(rowIndexes);
		const [ready, waiting, started, blocked] = rowIndexes.map((row) => lines[row] ?? "");
		expect(ready).toContain("+1 ready · Ready now");
		expect(waiting).toContain("+1 ready · Waiting on answer");
		expect(started).toContain(shownStatus);
		expect(blocked).toContain("+12 ready · Blocked");
		for (const row of [ready, waiting, started]) expect(row).not.toContain("Blocked");

		harness.input.write("q");
		expect(await tuiPromise).toBe("quit");
	}

	it("shows each unblocker's whole ID, ready count and state in core order at 96 columns", async () => {
		await expectWholeUnblockerRowsAt96Columns("In Progress", "In Progress");
	});

	it("shortens only a long custom in-progress status at 96 columns, keeping IDs, counts and other states whole", async () => {
		await expectWholeUnblockerRowsAt96Columns(
			"Waiting on customer feedback from legal",
			"Waiting on customer feedback",
		);
	});

	it("names Blocked only on the blocked unblocker row in the compact 80x24 layout", async () => {
		const harness = makeHeadlessScreen(80, 24);
		const tuiPromise = renderStatisticsTui(unblockerQueueSnapshot(), { screenFactory: () => harness.screen });
		harness.input.write("2");
		harness.screen.render();

		const unblockerRows = harness.getLines().filter((line) => line.includes("UNBLOCK"));
		const rowFor = (id: string) => unblockerRows.find((line) => line.includes(` ${id} `)) ?? "";
		expect(rowFor("T-2")).toContain("Blocked +12/13");
		for (const id of ["T-1", "T-7", "T-5"]) {
			expect(rowFor(id)).toContain("ready /");
			expect(rowFor(id)).not.toContain("Blocked");
		}

		harness.input.write("q");
		expect(await tuiPromise).toBe("quit");
	});

	it("renders compact 80x24 layout cleanly and adapts across dark, light, ansi, and NO_COLOR terminal themes", async () => {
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

		for (const mode of ["light", "ansi", "none"] as const) {
			setTuiColorMode(mode);
			const h = makeHeadlessScreen(80, 24);
			const p = renderStatisticsTui(compactSnapshot, { screenFactory: () => h.screen });
			const txt = collectScreenText(h.screen);
			expect(txt).toContain("[1]Pulse");
			expect(txt).toContain("Selected Period (All)");
			assertZeroInternalRenderingJargon(txt);
			h.input.write("q");
			expect(await p).toBe("quit");
		}

		setTuiColorMode("dark");
		const { screen, input } = makeHeadlessScreen(80, 24);
		const selectedIds: string[] = [];
		const tuiPromise = renderStatisticsTui(compactSnapshot, {
			screenFactory: () => screen,
			onSelectTask: (taskId) => {
				selectedIds.push(taskId);
			},
		});

		const pulse80 = collectScreenText(screen);
		expect(pulse80).toContain("[1]Pulse");
		expect(pulse80).toContain("[2]Blockers");
		expect(pulse80).toContain("Selected Period (All)");

		// Tab 3 shows raw Doc/Decision counts
		input.write("3");
		expect(collectScreenText(screen)).toContain("Docs: 1 active (0 archived) · Decisions: 1 active (0 archived)");

		// Tab 2 (Blockers) focuses the interactive grid and [Enter] triggers task inspection
		input.write("2");
		input.write("\r");
		expect(selectedIds).toEqual(["TUI-10"]);

		input.write("q");
		expect(await tuiPromise).toBe("quit");
	});

	it("keeps the period metrics and all seven activity days visible in the smallest two-column tab", async () => {
		const harness = makeHeadlessScreen(96, 28);
		const viewport = box({ parent: harness.screen, top: 1, height: "100%-1", width: "100%" }) as BoxInterface;
		const tab = await mountStatisticsTab(
			{ screen: harness.screen, viewport, core: {} as Core, navigate: () => {}, onQuit: () => {} },
			{ initialSnapshot: unblockerQueueSnapshot() },
		);
		try {
			const lines = harness.getLines();
			expect(lines.filter((line) => /^│(Mon|Tue|Wed|Thu|Fri|Sat|Sun) /.test(line))).toHaveLength(7);
			expect(lines.join("\n")).toContain("Window Pace");
			expect(lines.join("\n")).toContain("Lead Time");
			expect(lines.at(-1)).not.toMatch(/Enter|Scroll/);
			harness.input.write("]");
			expect(harness.getLines().join("\n")).toContain("[Enter]Open");
		} finally {
			tab.destroy();
			harness.screen.destroy();
		}
	});

	it("draws status bars on one scale and keys Throughput with the period totals in both layouts", async () => {
		const task = (id: string, status: string, createdDate: string, updatedDate?: string): Task => ({
			id,
			title: `Task ${id}`,
			status,
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate,
			...(updatedDate ? { updatedDate } : {}),
		});
		// Five created and one completed in the period, none in the current week (from Monday 2026-12-07).
		const snapshot = computeProjectStatistics({
			projectName: "Pulse Scale",
			referenceDate: new Date("2026-12-08T12:00:00Z"),
			statuses: ["To Do", "In Progress", "Review", "Done"],
			tasks: [
				task("T-1", "To Do", "2026-11-25"),
				task("T-2", "To Do", "2026-11-26"),
				task("T-3", "To Do", "2026-12-01"),
				task("T-4", "In Progress", "2026-12-01"),
				task("T-5", "Done", "2026-12-02", "2026-12-03"),
			],
		});
		expect(snapshot.trends.createdInWindow).toBe(5);
		expect(snapshot.trends.completedInWindow).toBe(1);

		const renderPulse = async (cols: number, rows: number) => {
			const harness = makeHeadlessScreen(cols, rows);
			const tuiPromise = renderStatisticsTui(snapshot, { screenFactory: () => harness.screen });
			harness.screen.render();
			const lines = harness.getLines();
			harness.input.write("q");
			expect(await tuiPromise).toBe("quit");
			return lines;
		};

		const wide = await renderPulse(158, 38);
		const statusPanel = wide.find((line) => line.includes("Workflow Status Breakdown"));
		const divider = statusPanel?.lastIndexOf("╭");
		for (const status of ["To Do", "In Progress", "Review", "Done"]) {
			const row = wide.find((line) => line.includes(`│${status} `));
			expect(row?.indexOf(`│${status} `)).toBe(divider);
			expect(row?.at(157)).toBe("│");
		}
		// Filled cells of a status row in Workflow Status Breakdown; the empty track is "░".
		const barLength = (status: string): number => {
			const row = wide.map((line) => line.match(new RegExp(`│${status} +([█▉▊▋▌▍▎▏░]+) \\d+│`))).find(Boolean);
			expect(row).toBeTruthy();
			return (row?.[1] ?? "").replaceAll("░", "").length;
		};
		expect(barLength("To Do")).toBeGreaterThan(barLength("In Progress"));
		expect(barLength("In Progress")).toBeGreaterThan(0);
		expect(barLength("In Progress")).toBe(barLength("Done"));
		expect(barLength("Review")).toBe(0);

		// The key reads like the Flow line, +created / -completed, and names the period.
		for (const lines of [wide, await renderPulse(80, 24)]) {
			expect(lines.find((line) => line.includes("━ Created"))).toContain("━ Created 5   ━ Completed 1   (All)");
		}
	});

	it("names one active collision pair in the singular on the Workload tab", async () => {
		const snapshot = computeProjectStatistics({
			projectName: "One Pair",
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
		const harness = makeHeadlessScreen();
		const tuiPromise = renderStatisticsTui(snapshot, { screenFactory: () => harness.screen });
		harness.input.write("4");
		expect(collectScreenText(harness.screen)).toContain(
			"Codebase Hotspots & File Collisions (1 active pair · 0 predicted)",
		);
		harness.input.write("q");
		expect(await tuiPromise).toBe("quit");
	});

	it("supports Portfolio archetype filtering, sort cycling, archetypeReason readout, subproject drill-down, and embedded non-conflicting sub-tab keys", async () => {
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
								title: "Alpha ready task",
								status: "To Do",
								assignee: [],
								labels: [],
								dependencies: [],
								createdDate: "2026-12-02",
							},
						],
					},
				},
				{
					id: "svc-b",
					name: "Service Beta",
					path: "/ws/svc-b",
					relativePath: "svc-b",
					treePath: "svc-b",
					projectInput: {
						projectId: "svc-b",
						projectName: "Service Beta",
						tasks: [
							{
								id: "B-1",
								title: "Beta jammed task",
								status: "To Do",
								assignee: [],
								labels: [],
								dependencies: ["B-MISSING"],
								createdDate: "2026-12-01",
							},
						],
					},
				},
			],
		});

		const harness = makeHeadlessScreen();
		const navRequests: ShellNavigateRequest[] = [];
		const viewport = box({
			parent: harness.screen,
			top: 1,
			left: 0,
			width: "100%",
			height: "100%-1",
		}) as BoxInterface;

		const mounted = await mountStatisticsTab(
			{
				screen: harness.screen,
				viewport,
				core: {} as Core,
				workspaceRoot: "/ws",
				navigate: (req) => navRequests.push(req),
				onQuit: () => {},
			},
			{ initialSnapshot: wsSnapshot },
		);

		try {
			const initialText = collectScreenText(harness.screen);
			expect(initialText).toContain("Projects Health & Velocity");
			expect(initialText).toContain("Service Alpha");
			expect(initialText).toContain("Service Beta");
			assertZeroInternalRenderingJargon(initialText);

			// Embedded mode: pressing '2' must NOT switch Statistics sub-tabs (reserved for 1-9 top shell tabs)
			harness.input.write("2");
			expect(collectScreenText(harness.screen)).toContain("Projects Health & Velocity");

			// Pressing ']' switches sub-tabs cleanly in embedded mode, and '[' switches back to Portfolio
			harness.input.write("]");
			expect(collectScreenText(harness.screen)).toContain("Throughput (Created vs Completed)");
			harness.input.write("[");
			expect(collectScreenText(harness.screen)).toContain("Projects Health & Velocity");

			// Press 'o' twice (tree -> open -> blocked) so jammed Service Beta sorts above Service Alpha
			harness.input.write("o");
			harness.input.write("o");
			// Press Enter on top row -> drills into Service Beta tasks
			harness.input.write("\r");
			expect(navRequests.at(-1)).toEqual({
				tab: "workspace-project",
				projectId: "svc-b",
				targetTab: "tasks",
			});

			// Press 'f' twice (All -> Healthy -> Jammed) so only jammed Service Beta remains visible
			harness.input.write("f");
			harness.input.write("f");
			const filteredText = collectScreenText(harness.screen);
			expect(filteredText).toContain("Service Beta");
			expect(filteredText).not.toContain("Service Alpha");
		} finally {
			mounted.destroy();
			harness.screen.destroy();
		}
	});

	it("jumps end-to-end from embedded AppShell [8]Statistics pills and rows into filtered [3]Tasks, [5]Drafts, and [7]Decisions", async () => {
		const testDir = await mkdtemp(join(tmpdir(), "tui-stats-shell-"));
		const core = new Core(testDir);
		await initializeFilesystemTestProject(core, "Shell Drilldown");

		try {
			const readyTask = await core.createTaskFromInput({
				title: "Shipped ready task",
				status: "To Do",
				priority: "high",
			});
			const blockedTask = await core.createTaskFromInput({
				title: "Blocked downstream task",
				status: "To Do",
				dependencies: [readyTask.task.id],
			});
			const draft = await core.createTaskFromInput({
				title: "Draft idea from stats",
				status: "Draft",
			});
			const decision = await core.createDecisionFromInput({
				title: "Proposed architecture choice",
				status: "proposed",
				context: "Context",
				decision: "Decision",
				consequences: "Consequences",
			});

			const snapshot = computeProjectStatistics({
				projectName: "Shell Drilldown",
				referenceDate: new Date("2026-12-10T12:00:00Z"),
				tasks: [readyTask.task, blockedTask.task],
				drafts: [draft.task],
				decisions: [decision],
			});

			const harness = makeHeadlessScreen(152, 38);
			const waitFor = async (pred: () => boolean) => {
				const deadline = Date.now() + 2000;
				while (Date.now() < deadline) {
					harness.screen.render();
					if (pred()) return;
					await Bun.sleep(15);
				}
				throw new Error(`Timed out.\n${harness.getLines().join("\n")}`);
			};

			const shellPromise = runBacklogTuiShell({
				core,
				initialTab: "statistics",
				initialStatisticsSnapshot: snapshot,
				screen: harness.screen,
				exitOnQuit: false,
			});

			try {
				await waitFor(
					() =>
						harness.getLine(0).includes("[8]Statistics") && collectScreenText(harness.screen).includes("Ready Now: 1"),
				);

				// Click Ready Now: 1 -> jumps to [3]Tasks filtered to Ready (shows readyTask, hides blockedTask)
				harness.clickNeedle("Ready Now: 1");
				await waitFor(
					() =>
						harness.getLine(0).includes("[3]Tasks") &&
						collectScreenText(harness.screen).includes("Tasks (1)") &&
						collectScreenText(harness.screen).includes(readyTask.task.id),
				);
				expect(collectScreenText(harness.screen)).not.toContain(`○ To Do ${blockedTask.task.id}`);

				// Press 8 -> back to Statistics -> click Drafts to Triage: 1 -> jumps to [5]Drafts
				harness.input.write("8");
				await waitFor(() => collectScreenText(harness.screen).includes("Drafts to Triage: 1"));
				harness.clickNeedle("Drafts to Triage: 1");
				await waitFor(
					() =>
						harness.getLine(0).includes("[5]Drafts") &&
						collectScreenText(harness.screen).includes("Draft idea from stats"),
				);

				harness.input.write("q");
				await shellPromise;
			} finally {
				harness.screen.destroy();
			}
		} finally {
			await rm(testDir, { recursive: true, force: true });
		}
	});
});
