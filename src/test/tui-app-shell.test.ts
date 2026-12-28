import { afterEach, beforeEach, describe, expect, it, onTestFinished, spyOn, vi } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { MilestoneHandlers } from "../core/milestones.ts";
import { addConfiguredSubprojects } from "../file-system/workspace.ts";
import { runBacklogTuiShell } from "../ui/app-shell.ts";
import { editTaskQuestions } from "../ui/components/task-questions.ts";
import { TUI_TABS } from "../ui/components/top-nav.ts";
import { getTuiColorMode, getTuiTheme, setTuiColorMode, tuiFg } from "../ui/theme.ts";
import { createProgram, createScreen, type ScreenInterface } from "../ui/tui.ts";
import { initializeFilesystemTestProject } from "./test-utils.ts";

const KEY_SEQUENCES: Record<"tab" | "S-tab" | "escape" | "enter", string> = {
	tab: "\t",
	"S-tab": "\x1b[Z",
	escape: "\x1b",
	enter: "\r",
};
interface HeadlessHarness {
	screen: ScreenInterface;
	getRawOutput(): string;
	hasCellUnderline(col: number, row: number): boolean;
	hasCellPillBg(col: number, row: number): boolean;
	hasCellTextColor(col: number, row: number): boolean;
	isTopTabActive(tabLabel: string): boolean;
	getLine(row: number): string;
	getLines(): string[];
	getText(): string;
	press(key: "tab" | "S-tab" | "escape" | "enter"): void;
	typeText(value: string): void;
	click(x: number, y: number): void;
	wheel(x: number, y: number, direction: "up" | "down"): void;
	moveMouse(x: number, y: number): void;
	resizeWidth(width: number): void;
	waitFor(predicate: () => boolean, timeoutMs?: number): Promise<void>;
	destroy(): void;
}

/** NO_COLOR and TERM=dumb override even an explicit color mode. */
function useColorTerminal(mode: "ansi" | "dark") {
	const previousMode = getTuiColorMode();
	onTestFinished(() => {
		vi.unstubAllEnvs();
		setTuiColorMode(previousMode);
	});
	vi.stubEnv("NO_COLOR", undefined);
	vi.stubEnv("TERM", "xterm-256color");
	setTuiColorMode(mode);
}

function createHeadlessHarness(cols = 148, rows = 38): HeadlessHarness {
	const input = new PassThrough() as PassThrough & { isTTY?: boolean; setRawMode?: () => void };
	input.isTTY = true;
	input.setRawMode = () => {};
	const output = new PassThrough() as PassThrough & { isTTY?: boolean; columns: number; rows: number };
	output.isTTY = true;
	output.columns = cols;
	output.rows = rows;
	let rawOutput = "";
	output.on("data", (chunk: Buffer | string) => {
		rawOutput += typeof chunk === "string" ? chunk : chunk.toString("utf8");
	});

	const program = createProgram({
		input,
		output,
		terminal: "xterm-256color",
		tput: false,
	});
	const rawScreen = createScreen({
		program,
		smartCSR: true,
		fullUnicode: true,
		forceUnicode: true,
	}) as ScreenInterface & {
		lines?: Array<Array<[number, string]>>;
		codeAttr?: (id: number) => string;
		enableInput?: () => void;
		destroyed?: boolean;
	};
	rawScreen.enableInput?.();

	const getCellSgrCodes = (col: number, row: number): string[] => {
		const cell = rawScreen.lines?.[row]?.[col];
		if (!cell || typeof rawScreen.codeAttr !== "function") return [];
		const sgr = rawScreen.codeAttr(cell[0]);
		if (!sgr.startsWith("\x1b[") || !sgr.endsWith("m")) return [];
		return sgr.slice(2, -1).split(";");
	};

	const hasCellUnderline = (col: number, row: number): boolean => getCellSgrCodes(col, row).includes("4");

	const hasCellPillBg = (col: number, row: number): boolean =>
		getCellSgrCodes(col, row).some((code) => {
			const n = Number(code);
			return n === 7 || n === 48 || (n >= 40 && n <= 47) || (n >= 100 && n <= 107);
		});

	const hasCellTextColor = (col: number, row: number): boolean =>
		getCellSgrCodes(col, row).some((code) => /^(3[0-7]|9[0-7])$/.test(code));

	const getLine = (row: number): string => {
		const cells = rawScreen.lines?.[row];
		if (!cells) return "";
		let out = "";
		for (const cell of cells) {
			const ch = cell[1];
			if (ch === "\x00" || ch === "\x03") continue;
			out += ch;
		}
		return out.replace(/\s+$/, "");
	};

	const isTopTabActive = (tabLabel: string): boolean => {
		const line0 = getLine(0);
		const idx = line0.indexOf(tabLabel);
		if (idx < 0) return false;
		const startAttr = rawScreen.lines?.[0]?.[idx]?.[0];
		const endAttr = rawScreen.lines?.[0]?.[idx + tabLabel.length - 1]?.[0];
		const outsideAttr = rawScreen.lines?.[0]?.[Math.max(0, idx - 2)]?.[0];
		return startAttr !== undefined && startAttr === endAttr && startAttr !== outsideAttr && hasCellPillBg(idx, 0);
	};

	const getLines = (): string[] => Array.from({ length: rows }, (_, r) => getLine(r));
	const getText = (): string => getLines().join("\n");

	const click = (x: number, y: number): void => {
		const cx = Math.max(1, Math.floor(x) + 1);
		const cy = Math.max(1, Math.floor(y) + 1);
		input.write(Buffer.from(`\x1b[<0;${cx};${cy}M\x1b[<0;${cx};${cy}m`, "utf8"));
	};

	const wheel = (x: number, y: number, direction: "up" | "down"): void => {
		const button = direction === "up" ? 64 : 65;
		input.write(`\x1b[<${button};${x + 1};${y + 1}M`);
	};

	const moveMouse = (x: number, y: number): void => {
		const cx = Math.max(1, Math.floor(x) + 1);
		const cy = Math.max(1, Math.floor(y) + 1);
		input.write(Buffer.from(`\x1b[<35;${cx};${cy}M`, "utf8"));
	};

	const press = (key: "tab" | "S-tab" | "escape" | "enter"): void => {
		input.write(Buffer.from(KEY_SEQUENCES[key], "utf8"));
	};

	const typeText = (value: string): void => {
		input.write(Buffer.from(value, "utf8"));
	};

	const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

	/**
	 * Waits until the predicate is true, and then one more turn of the event loop. A popup takes the keyboard, or starts
	 * to read text, one turn after it is drawn. A key from a terminal never comes in between, but the next key of a test
	 * would.
	 */
	const waitFor = async (predicate: () => boolean, timeoutMs = 2000): Promise<void> => {
		await nextTurn();
		const deadline = Date.now() + timeoutMs;
		rawScreen.render();
		while (!predicate()) {
			if (Date.now() >= deadline) throw new Error(`waitFor timed out.\nScreen:\n${getText()}`);
			await Bun.sleep(15);
			rawScreen.render();
		}
		await nextTurn();
	};

	const destroy = (): void => {
		if (!rawScreen.destroyed) rawScreen.destroy();
		input.end();
		output.end();
	};

	return {
		screen: rawScreen,
		getRawOutput: () => rawOutput,
		hasCellUnderline,
		hasCellPillBg,
		hasCellTextColor,
		isTopTabActive,
		getLine,
		getLines,
		getText,
		press,
		typeText,
		click,
		wheel,
		moveMouse,
		resizeWidth(width) {
			output.columns = width;
			output.emit("resize");
		},
		waitFor,
		destroy,
	};
}

const [LEFT, RIGHT, UP, DOWN, HOME, END] = ["\x1b[D", "\x1b[C", "\x1b[A", "\x1b[B", "\x1b[H", "\x1b[F"];
const CTRL_C = "\x03";

const findText = (harness: HeadlessHarness, text: string) => {
	const y = harness.getLines().findIndex((line) => line.includes(text));
	return { x: harness.getLine(y).indexOf(text), y };
};

const clickText = (harness: HeadlessHarness, text: string) => {
	const { x, y } = findText(harness, text);
	harness.click(x, y);
};

const isSelected = (harness: HeadlessHarness, title: string) => {
	const { x, y } = findText(harness, title);
	return y !== -1 && harness.hasCellPillBg(x, y);
};

const createProjectWithStatuses = async (root: string, name: string, statuses: string[]) => {
	await mkdir(root, { recursive: true });
	const core = new Core(root);
	await initializeFilesystemTestProject(core, name);
	const config = await core.fs.loadConfig();
	if (!config) throw new Error("Missing test config");
	await core.fs.saveConfig({ ...config, statuses });
	return core;
};

/** The lane lines of a Kanban and, between them, the cards and project names of each line of the screen. */
const readLanes = (harness: HeadlessHarness): string[] => {
	const lines = harness.getLines();
	const board = lines.slice(lines.findIndex((line) => line.includes("To Do (")) + 1);
	return board
		.filter((line) => /^[├│]/.test(line))
		.map((line) =>
			line
				.replace(/TASK-\d+ (- )?/g, "")
				.replace(/[├┤│─━╌]+/g, " ")
				.replace(/\s+/g, " ")
				.trim(),
		)
		.filter(Boolean);
};

const waitForLanes = async (harness: HeadlessHarness, lanes: string[]) => {
	await harness.waitFor(() => Bun.deepEquals(readLanes(harness), lanes)).catch(() => {});
	expect(readLanes(harness)).toEqual(lanes);
};

describe("Backlog TUI 2.0 9-tab shell, mouse parity, and terminal-adaptive theme", () => {
	let testDir: string;
	let core: Core;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-app-shell-"));
		core = new Core(testDir);
		await initializeFilesystemTestProject(core, "Apollo Studio");
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	it("adapts Backlog Teal accents across dark, light, ANSI, and NO_COLOR terminals while keeping default backgrounds", () => {
		const dark = getTuiTheme("auto", { COLORTERM: "truecolor", TERM: "xterm-256color" });
		expect(dark.mode).toBe("dark");
		expect(dark.canvasBg).toBe("default");
		expect(dark.ink).toBe("default");
		expect(dark.accent).toBe("#00C0C9");
		expect(dark.accentText).toBe("#2ED3DB");

		const light = getTuiTheme("auto", { COLORTERM: "truecolor", COLORFGBG: "0;15" });
		expect(light.mode).toBe("light");
		expect(light.canvasBg).toBe("default");
		expect(light.accent).toBe("#008A93");
		expect(light.accentText).toBe("#00717A");

		const ansi = getTuiTheme("auto", { TERM: "linux" });
		expect(ansi.mode).toBe("ansi");
		expect(ansi.accent).toBe("cyan");

		const mono = getTuiTheme("auto", { NO_COLOR: "1", COLORTERM: "truecolor" });
		expect(mono.mode).toBe("none");
		expect(mono.accent).toBe("default");
		expect(tuiFg("Backlog", mono.accent)).toBe("Backlog");
	});

	it("shows the dependency title and readiness from the selected branch task's commit", async () => {
		await $`git init -b main`.cwd(testDir).quiet();
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing test config");
		await core.fs.saveConfig({ ...config, filesystemOnly: false, checkActiveBranches: true, remoteOperations: false });
		await core.createTaskFromInput({ title: "Original prerequisite" }, false);
		await $`git add .`.cwd(testDir).quiet();
		await $`git commit -m initial`.cwd(testDir).quiet();
		await $`git switch -c feature`.cwd(testDir).quiet();
		await core.createTaskFromInput({ title: "Only on feature", dependencies: ["TASK-1"] }, false);
		await $`git add backlog`.cwd(testDir).quiet();
		await $`git commit -m child`.cwd(testDir).quiet();
		await $`git switch main`.cwd(testDir).quiet();
		await core.updateTaskFromInput("1", { title: "Changed on main", status: "Done" }, false);
		const harness = createHeadlessHarness(140, 40);
		const shell = runBacklogTuiShell({
			core,
			initialTab: "tasks",
			filter: { searchQuery: "Only on feature" },
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			await harness.waitFor(() => harness.getText().includes("Blocked by TASK-1"));
			expect(harness.getText()).toContain("Original prerequisite");
			expect(harness.getText()).not.toContain("Changed on main");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("shows a new task from another worktree while the task list stays open", async () => {
		await $`git init -b main`.cwd(testDir).quiet();
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing test config");
		await core.fs.saveConfig({ ...config, filesystemOnly: false, checkActiveBranches: true, remoteOperations: false });
		await core.createTaskFromInput({ title: "First item" }, false);
		await $`git add .`.cwd(testDir).quiet();
		await $`git commit -m initial`.cwd(testDir).quiet();
		const sibling = `${testDir}-linked`;
		await $`git worktree add -b working ${sibling}`.cwd(testDir).quiet();
		const harness = createHeadlessHarness(110, 30);
		const shell = runBacklogTuiShell({ core, initialTab: "tasks", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("First item"));
			const other = new Core(sibling);
			await other.createTaskFromInput({ title: "Linked work" }, false);
			await harness.waitFor(() => harness.getText().includes("Linked work"));
			await other.archiveTask("TASK-2", false);
			await harness.waitFor(() => !harness.getText().includes("Linked work"));
			expect(harness.getText()).toContain("First item");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
			await $`git worktree remove --force ${sibling}`.cwd(testDir).quiet();
		}
	});

	it("shows the whole decision when its author added text outside the managed sections", async () => {
		await writeFile(
			join(core.filesystem.decisionsDir, "Return-dates.md"),
			[
				"---",
				"id: decision-1",
				"title: Return dates",
				"status: proposed",
				"date: 2026-03-01",
				"---",
				"Applies to all branches.",
				"## Context",
				"<!-- SECTION:CONTEXT:BEGIN -->",
				"Branches work in several time zones.",
				"<!-- SECTION:CONTEXT:END -->",
				"## Decision",
				"Use the branch date.",
				"## Evidence",
				"Three pilot branches used the same date.",
				"## Context",
				"Weekend support is required too.",
			].join("\n"),
		);
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "decisions", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Use the branch date."));
			const text = harness.getText();
			expect(text).toContain("Applies to all branches.");
			expect(text).toContain("Three pilot branches used the same date.");
			expect(text).toContain("Weekend support is required too.");
			expect(text.match(/Branches work in several time zones\./g)).toHaveLength(1);
			expect(text).not.toContain("SECTION:CONTEXT");
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("shows decision dates in the project's date format and leaves the decision files unchanged", async () => {
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing test config");
		await core.fs.saveConfig({ ...config, dateFormat: "dd/mm/yyyy" });
		const recent = await core.createDecisionFromInput({ title: "Recent rule", decision: "Recent text." });
		const [, year, month, day, time] = recent.date.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/) ?? [];
		if (!time) throw new Error(`Expected a stored timestamp, got ${recent.date}`);
		const recentFile = join(core.filesystem.decisionsDir, recent.path ?? "");
		// Decisions written by older releases can carry a date with no time.
		const legacyFile = join(core.filesystem.decisionsDir, "Legacy-rule.md");
		await writeFile(
			legacyFile,
			[
				"---",
				"id: decision-2",
				"title: Legacy rule",
				"status: accepted",
				"date: 2025-06-08",
				"---",
				"Legacy text.",
			].join("\n"),
		);
		const readFiles = () => Promise.all([Bun.file(recentFile).text(), Bun.file(legacyFile).text()]);
		const filesBefore = await readFiles();
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "decisions", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Recent text."));
			expect(harness.getText()).toContain(`Date: ${day}/${month}/${year} ${time}`);
			expect(harness.getText()).not.toContain(recent.date);
			harness.typeText("\x1b[B");
			await harness.waitFor(() => harness.getText().includes("Legacy text."));
			expect(harness.getText()).toContain("Date: 08/06/2025");
			expect(harness.getText()).not.toContain("08/06/2025 00:00");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
		expect(await readFiles()).toEqual(filesBefore);
	});

	it("fits Overview counts and keeps the selected draft across resizes", async () => {
		await core.createDecisionFromInput({
			title: "Keep result history for the last three billing periods",
			status: "proposed",
			context: "Agents can compare prices.",
			decision: "Retain three results.",
		});
		const title = "Allow staff to compare this month with last month";
		const { task: draft } = await core.createTaskFromInput({ title, status: "Draft" });
		const harness = createHeadlessHarness(80, 28);
		const shell = runBacklogTuiShell({ core, initialTab: "overview", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes(draft.id));
			const pulse = harness.getLines().find((line) => line.includes("Active:"));
			expect(pulse).toContain("Waiting: 2");
			expect(pulse).toContain("Drafts: 1");
			expect(harness.getText()).toContain("… (proposed decision)");
			expect(harness.getText()).toContain("… (draft)");
			harness.typeText("\x1b[B");
			await harness.waitFor(() => harness.getText().includes("Draft awaiting"));
			harness.resizeWidth(160);
			await harness.waitFor(() => harness.getText().includes(`${title} (draft)`));
			harness.press("enter");
			await harness.waitFor(() => harness.isTopTabActive("[5]Drafts"));
			expect(harness.getText()).toContain(draft.id);
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("shows the owner and opens the correct workspace draft when IDs repeat", async () => {
		const title = "Allow staff to compare this month with last month";
		for (const name of ["Shop", "Billing"]) {
			const root = join(testDir, name);
			await mkdir(root);
			const child = new Core(root);
			await initializeFilesystemTestProject(child, `${name} Web`);
			await child.createTaskFromInput({ title, status: "Draft", description: `Review the ${name} ledger.` });
		}
		await addConfiguredSubprojects(testDir, ["./Shop", "./Billing"]);
		const harness = createHeadlessHarness(80, 28);
		const shell = runBacklogTuiShell({
			core,
			workspaceRoot: testDir,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			await harness.waitFor(() => harness.getText().includes("DRAFT-1"));
			const rows = harness.getLines().filter((line) => line.includes("DRAFT-1:"));
			expect(rows).toHaveLength(2);
			expect(rows[0]).toContain("(Shop Web)");
			expect(rows[1]).toContain("(Billing Web)");
			harness.resizeWidth(160);
			await harness.waitFor(() => harness.getText().includes(`${title} (Billing Web)`));
			harness.typeText("\x1b[B");
			await harness.waitFor(() => harness.getText().includes("Review the Billing ledger."));
			harness.press("enter");
			await harness.waitFor(() => harness.isTopTabActive("[5]Drafts") && harness.getText().includes("Draft Preview"));
			expect(harness.getText()).toContain("Review the Billing ledger.");
			expect(harness.getText()).not.toContain("Review the Shop ledger.");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("opens the selected workspace decision in the root project after a live rename", async () => {
		const childRoot = join(testDir, "shop");
		await mkdir(childRoot);
		const child = new Core(childRoot);
		await initializeFilesystemTestProject(child, "Shop");
		await addConfiguredSubprojects(testDir, ["./shop"]);
		for (const project of [core, child]) {
			await project.createDecisionFromInput({
				title: "Reporting",
				status: "proposed",
				context: "Keep an audit trail.",
			});
			await project.createDecisionFromInput({
				title: "Refunds",
				status: "proposed",
				context: project === core ? "All divisions." : "Online orders only.",
			});
		}
		const harness = createHeadlessHarness(168, 34);
		const shell = runBacklogTuiShell({
			core,
			workspaceRoot: testDir,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			await harness.waitFor(() => harness.getText().includes("Refunds (Apollo Studio)"));
			if (!harness.getText().includes("All divisions.")) harness.typeText("\x1b[B");
			await harness.waitFor(() => harness.getText().includes("All divisions."));
			await core.updateDecisionFromInput("decision-2", { title: "Returns" });
			await harness.waitFor(() => harness.getText().includes("Returns (Apollo Studio)"));
			expect(harness.getText()).toContain("All divisions.");
			const open = harness.getLines().findIndex((line) => line.includes("[Enter]Open"));
			expect(open).toBeGreaterThan(0);
			harness.click(harness.getLine(open).indexOf("[Enter]Open") + 2, open);
			await harness.waitFor(
				() => harness.isTopTabActive("[7]Decisions") && harness.getText().includes("Decisions (2)"),
			);
			expect(harness.getText()).toContain("All divisions.");
			expect(harness.getText()).not.toContain("Online orders only.");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("navigates all 9 numbered tabs via 1-9, Tab, Shift+Tab, CommandPalette, and mouse clicks", async () => {
		const taskRes = await core.createTaskFromInput({
			title: "Ship 9-tab TUI shell",
			status: "In Progress",
			priority: "high",
		});
		const draftRes = await core.createTaskFromInput({
			title: "Explore custom keybindings",
			status: "Draft",
		});
		await core.createMilestone("v2.0 Launch", "Unified 9-tab TUI release");
		await core.updateTaskFromInput(taskRes.task.id, { milestone: "m-0" }, false, { includeCrossBranch: false });
		await core.createDocumentFromInput({
			title: "TUI Architecture",
			content: "# TUI Architecture\n\nSingle-screen 9-tab layout.\n\n# Keyboard navigation",
		});
		const adr = await core.createDecisionFromInput({
			title: "Adopt neo-neo-bblessed 2.0",
			status: "proposed",
			context: "Eliminate 4,385-line patch.",
			decision: "Use native 2.0 widgets.",
			consequences: "Zero runtime dependencies.",
		});

		const harness = createHeadlessHarness(148, 38);
		const shellPromise = runBacklogTuiShell({
			core,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});

		try {
			await harness.waitFor(
				() => harness.isTopTabActive("[1]Overview") && harness.getText().includes("Ship 9-tab TUI shell"),
			);
			// Verify SGR mouse mode (?1006h) is enabled and broken UTF-8 mouse mode (?1005l) is disabled
			expect(harness.getRawOutput()).toContain("\x1b[?1006h");
			expect(harness.getRawOutput()).toContain("\x1b[?1005l");

			const topBar = harness.getLine(0);
			for (const numberedLabel of [
				"[1]Overview",
				"[2]Kanban",
				"[3]Tasks",
				"[4]Milestones",
				"[5]Drafts",
				"[6]Docs",
				"[7]Decisions",
				"[8]Statistics",
				"[9]Settings",
			]) {
				expect(topBar).toContain(numberedLabel);
			}
			expect(topBar).not.toContain("[1] Overview");
			expect(harness.isTopTabActive("[2]Kanban")).toBe(false);
			await harness.waitFor(() => harness.getText().includes("Ship 9-tab TUI shell"));
			expect(harness.getLine(37)).toContain("[q]Quit");

			// Tab -> Kanban -> Tab -> Tasks -> Shift+Tab -> Kanban -> Shift+Tab -> Overview
			harness.press("tab");
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban"));
			harness.press("tab");
			await harness.waitFor(() => harness.isTopTabActive("[3]Tasks"));
			harness.press("S-tab");
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban"));
			harness.press("S-tab");
			await harness.waitFor(() => harness.isTopTabActive("[1]Overview"));

			// Direct 1-9 number key switching
			harness.typeText("4");
			await harness.waitFor(() => harness.isTopTabActive("[4]Milestones"));
			await harness.waitFor(() => harness.getText().includes("v2.0 Launch"));

			harness.typeText("6");
			await harness.waitFor(() => harness.isTopTabActive("[6]Docs"));
			await harness.waitFor(() => harness.getText().includes("Keyboard navigation"));
			// One title in the list and one in the reader.
			expect(harness.getText().match(/TUI Architecture/g)).toHaveLength(2);

			const clickTopBarLabel = (needle: string) => {
				const line0 = harness.getLine(0);
				const col = line0.indexOf(needle);
				expect(col).toBeGreaterThan(0);
				harness.click(col + 1, 0);
			};

			// Hover over [4]Milestones on row 0: only "[4]Milestones" is underlined (not padding spaces or tabs to its right)
			const milesLabel = "[4]Milestones";
			const milesCol = harness.getLine(0).indexOf(milesLabel);
			const draftsCol = harness.getLine(0).indexOf("[5]Drafts");
			const decisionsCol = harness.getLine(0).indexOf("[7]Decisions");
			const settingsCol = harness.getLine(0).indexOf("[9]Settings");
			expect(milesCol).toBeGreaterThan(0);
			harness.moveMouse(milesCol + 2, 0);
			await harness.waitFor(() => harness.hasCellUnderline(milesCol, 0));
			expect(harness.hasCellUnderline(milesCol + milesLabel.length - 1, 0)).toBe(true);
			expect(harness.hasCellUnderline(milesCol - 1, 0)).toBe(false);
			expect(harness.hasCellUnderline(milesCol + milesLabel.length, 0)).toBe(false);
			expect(harness.hasCellUnderline(draftsCol, 0)).toBe(false);
			expect(harness.hasCellUnderline(decisionsCol, 0)).toBe(false);
			expect(harness.hasCellUnderline(settingsCol, 0)).toBe(false);

			// Moving cursor off row 0 triggers mouseout and clears the underline completely
			harness.moveMouse(milesCol + 2, 6);
			await harness.waitFor(() => !harness.hasCellUnderline(milesCol, 0));

			// Mouse-click Decisions tab -> click [C]Accept action pill in right pane (and verify mouse-only filter pills omit brackets)
			clickTopBarLabel("[7]Decisions");
			await harness.waitFor(() => harness.isTopTabActive("[7]Decisions"));
			await harness.waitFor(() => harness.getText().includes("Adopt neo-neo-bblessed 2.0"));
			expect(harness.getText()).not.toContain("[Archived]");
			const acceptRow = harness.getLines().findIndex((line) => line.includes("[C]Accept"));
			expect(acceptRow).toBeGreaterThan(0);
			const acceptCol = harness.getLine(acceptRow).indexOf("[C]Accept");
			harness.click(acceptCol + 1, acceptRow);
			await harness.waitFor(() => harness.getText().includes(`Accepted ${adr.id}`));
			expect((await core.getDecision(adr.id))?.status.toLowerCase()).toBe("accepted");

			// Mouse-click Drafts tab -> verify ConfirmPopup [Y]Yes / [N]No buttons via [A]Archive, then click [P]Promote to Task
			clickTopBarLabel("[5]Drafts");
			await harness.waitFor(() => harness.isTopTabActive("[5]Drafts"));
			await harness.waitFor(() => harness.getText().includes(draftRes.task.id));
			const archiveRow = harness.getLines().findIndex((line) => line.includes("[A]Archive"));
			expect(archiveRow).toBeGreaterThan(0);
			harness.click(harness.getLine(archiveRow).indexOf("[A]Archive") + 2, archiveRow);
			await harness.waitFor(() => harness.getText().includes("[Y]Yes") && harness.getText().includes("[N]No"));
			expect(harness.getText()).not.toContain("[ No ]");
			const noBtnRow = harness.getLines().findIndex((line) => line.includes("[N]No"));
			harness.click(harness.getLine(noBtnRow).indexOf("[N]No") + 1, noBtnRow);
			await harness.waitFor(() => !harness.getText().includes("Archive Draft"));

			const promoteRow = harness.getLines().findIndex((line) => line.includes("[P]Promote to Task"));
			expect(promoteRow).toBeGreaterThan(0);
			const promoteCol = harness.getLine(promoteRow).indexOf("[P]Promote to Task");
			harness.click(promoteCol + 2, promoteRow);
			await harness.waitFor(() => harness.getText().includes("Promoted"));
			expect(await core.filesystem.listDrafts()).toHaveLength(0);

			// Mouse-click Settings tab -> single-click Hide Empty Columns toggle row, and verify TextPromptPopup [Enter]Add / [Esc]Cancel buttons
			clickTopBarLabel("[9]Settings");
			await harness.waitFor(() => harness.isTopTabActive("[9]Settings"));
			await harness.waitFor(() => harness.getText().includes("Hide Empty Columns"));
			const hideEmptyRow = harness.getLines().findIndex((line) => line.includes("Hide Empty Columns"));
			expect(hideEmptyRow).toBeGreaterThan(0);
			harness.click(6, hideEmptyRow);
			await harness.waitFor(() => harness.getText().includes("hideEmptyColumns: ON"));
			expect((await core.filesystem.loadConfig())?.hideEmptyColumns).toBe(true);

			const addDodRow = harness.getLines().findIndex((line) => line.includes("[+]Add DoD"));
			expect(addDodRow).toBeGreaterThan(0);
			harness.click(harness.getLine(addDodRow).indexOf("[+]Add DoD") + 2, addDodRow);
			await harness.waitFor(
				() => harness.getText().includes("[Enter]Add") && harness.getText().includes("[Esc]Cancel"),
			);
			expect(harness.getText()).not.toContain("[ Cancel ]");
			const cancelBtnRow = harness
				.getLines()
				.findIndex((line) => line.includes("[Esc]Cancel") && line.includes("[Enter]Add"));
			harness.click(harness.getLine(cancelBtnRow).indexOf("[Esc]Cancel") + 2, cancelBtnRow);
			await harness.waitFor(() => !harness.getText().includes("[Enter]Add"));

			// Re-open CommandPalette and click "Go to Overview" row with the mouse
			clickTopBarLabel("[Ctrl+P]");
			await harness.waitFor(() => harness.getText().includes("Go to Overview"));
			const overviewCmdRow = harness.getLines().findIndex((line) => line.includes("Go to Overview"));
			expect(overviewCmdRow).toBeGreaterThan(0);
			harness.click(48, overviewCmdRow);
			await harness.waitFor(() => harness.isTopTabActive("[1]Overview"));

			// Mouse-click [q] Quit in footer ActionBar
			const footerRow = 37;
			const quitCol = harness.getLine(footerRow).indexOf("[q]");
			expect(quitCol).toBeGreaterThan(0);
			harness.click(quitCol + 1, footerRow);
			await shellPromise;
		} finally {
			harness.destroy();
		}
	});

	it("keeps rejected comment text in the task viewer and appends the corrected comment once", async () => {
		const { task } = await core.createTaskFromInput({ title: "Payment history" });
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "tasks", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Payment history"));
			harness.typeText("c");
			await harness.waitFor(() => harness.getText().includes("Add comment"));
			harness.typeText("Checked invoices");
			await harness.waitFor(() => harness.getText().includes("Checked invoices"));
			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("Keep editing"));
			harness.typeText("n");
			await harness.waitFor(() => !harness.getText().includes("Keep editing"));

			// The same with the mouse: switch the field, type there, close, keep editing and go back to the comment.
			clickText(harness, "[Tab]Switch field");
			await harness.waitFor(() => harness.getText().includes("Add comment"));
			harness.typeText("Alex");
			clickText(harness, "[Esc]Close");
			await harness.waitFor(() => harness.getText().includes("Keep editing"));
			harness.typeText("n");
			await harness.waitFor(() => !harness.getText().includes("Keep editing"));
			clickText(harness, "Checked invoices");
			await harness.waitFor(() => harness.getText().includes("Add comment"));
			harness.press("enter");
			harness.typeText("---");
			harness.typeText("\x13");
			await harness.waitFor(() => harness.getText().includes("delimiter"));
			expect(harness.getText()).toContain("Checked invoices");
			expect((await core.filesystem.loadTask(task.id))?.comments ?? []).toHaveLength(0);
			harness.typeText(" notesX");
			harness.typeText("\x7f"); // Remove the typo with Backspace.
			harness.typeText("\x1b[D"); // Switch fields with the cursor inside a word.
			harness.press("tab");
			await harness.waitFor(() => harness.getText().includes("--- notes"));
			// Keys do nothing during the save. Without the lock, "e" after Escape would open the external editor.
			const screen = harness.screen as ScreenInterface & { readEditor(): void };
			const openEditor = spyOn(screen, "readEditor").mockImplementation(() => {});
			harness.typeText("\x13");
			harness.press("escape");
			harness.typeText("e");
			await harness.waitFor(() => harness.getText().includes("Comments") && !harness.getText().includes("Add comment"));
			expect(openEditor).not.toHaveBeenCalled();
			expect(harness.getText()).toContain("Checked invoices");
			expect((await core.filesystem.loadTask(task.id))?.comments).toEqual([
				expect.objectContaining({ body: "Checked invoices\n--- notes", author: "Alex" }),
			]);
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("keeps a question editable after canceling discard and closes an untouched promote prompt at once", async () => {
		const { task } = await core.createTaskFromInput({ title: "Promo codes" });
		await core.updateTaskFromInput(task.id, { askQuestion: { body: "Clear codes on quantity change?" } });
		await core.updateTaskFromInput(task.id, { answerQuestion: { index: 1, body: "Keep them with a warning." } });
		await core.updateTaskFromInput(task.id, { askQuestion: { body: "Which currency first?" } });
		const harness = createHeadlessHarness();
		/** Opens the W picker on the saved task, picks the row `downPresses` below "Ask a question" and waits for its prompt. */
		const openPrompt = async (downPresses: number, promptTitle: string) => {
			const saved = await core.filesystem.loadTask(task.id);
			if (!saved) throw new Error("Missing saved task");
			const closed = editTaskQuestions(harness.screen, core, saved);
			await harness.waitFor(() => harness.getText().includes(`${task.id} · Questions & answers`));
			for (let press = 0; press < downPresses; press += 1) harness.typeText("\x1b[B");
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes(promptTitle));
			// Wrapped so the caller gets the prompt's pending result instead of waiting for it here.
			return { closed };
		};
		const typeThenEscape = async (text: string) => {
			harness.typeText(text);
			await harness.waitFor(() => harness.getText().includes(text));
			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("Discard this unsaved text?"));
		};
		try {
			const ask = await openPrompt(0, `Ask a question on ${task.id}`);
			await typeThenEscape("Ship to CanadaXY?");
			harness.typeText("n");
			await harness.waitFor(() => !harness.getText().includes("Keep editing"));
			// Remove X and Y on either side of the cursor, keeping the question mark.
			harness.typeText(LEFT);
			harness.typeText(LEFT);
			harness.typeText("\x7f"); // Backspace
			harness.typeText("\x1b[3~"); // Delete
			harness.typeText("\x13");
			expect((await ask.closed)?.questions?.[2]?.body).toBe("Ship to Canada?");

			const answer = await openPrompt(2, `Answer ${task.id} Q2`);
			await typeThenEscape("Euro");
			harness.typeText("y");
			expect(await answer.closed).toBeNull();

			const promote = await openPrompt(4, "Project decision title");
			harness.press("escape");
			expect(await promote.closed).toBeNull();
			expect(harness.getText()).not.toContain("Keep editing");

			const questions = (await core.filesystem.loadTask(task.id))?.questions ?? [];
			expect(questions.map((question) => [question.body, question.answers[0]?.body])).toEqual([
				["Clear codes on quantity change?", "Keep them with a warning."],
				["Which currency first?", undefined],
				["Ship to Canada?", undefined],
			]);
			expect(await core.filesystem.listDecisions()).toHaveLength(0);
		} finally {
			harness.destroy();
		}
	});

	it("releases destroyed input targets when a live edit replaces the task list", async () => {
		const { task } = await core.createTaskFromInput({ title: "First title" });
		const editor = new Core(testDir);
		const harness = createHeadlessHarness();
		const screen = harness.screen as ScreenInterface & {
			clickable: Array<{ destroyed?: boolean }>;
			keyable: Array<{ destroyed?: boolean }>;
		};
		const shell = runBacklogTuiShell({ core, initialTab: "tasks", screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("First title"));
			await editor.editTask(task.id, { title: "New title" }, false);
			await harness.waitFor(() => harness.getText().includes("New title"));
			expect(screen.clickable.some((target) => target.destroyed)).toBe(false);
			expect(screen.keyable.some((target) => target.destroyed)).toBe(false);
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("counts every task and respects manual sibling order at each level of a board column", async () => {
		const { task: parent } = await core.createTaskFromInput({ title: "Checkout" });
		const { task: later } = await core.createTaskFromInput({
			title: "Receipt",
			parentTaskId: parent.id,
			ordinal: 2000,
		});
		await core.createTaskFromInput({ title: "Payment", parentTaskId: parent.id, ordinal: 1000 });
		await core.createTaskFromInput({ title: "Email", parentTaskId: later.id });
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "kanban", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Receipt"));
			const board = harness.getText();
			expect(board.match(/Checkout|Payment|Receipt|Email/g)).toEqual(["Checkout", "Payment", "Receipt", "Email"]);
			expect(board).toContain("To Do (4)");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("keeps subtask IDs and titles visible in the list and on the board at 80 columns", async () => {
		const parent = await core.createTaskFromInput({
			title: "Totals",
			status: "In Progress",
			type: "feature",
			priority: "high",
			acceptanceCriteria: [{ text: "Sum items" }],
		});
		const child = await core.createTaskFromInput({
			title: "Badge",
			parentTaskId: parent.task.id,
			status: "To Do",
			type: "enhancement",
			dueDate: "2027-01-05",
		});
		const harness = createHeadlessHarness(80, 24);
		const shell = runBacklogTuiShell({ core, initialTab: "tasks", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("[W]Questions"));
			const rows = harness
				.getLines()
				.map((line) => line.slice(0, 32))
				.join("\n");
			expect(rows).toContain(`↳ ${child.task.id} - Badge`);
			expect(rows).toContain(`${parent.task.id} ↑ Totals`);
			expect(rows).toContain("0/1");
			expect(harness.getText()).not.toContain("[Shift+D]");
			harness.typeText("2");
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban") && harness.getText().includes(child.task.id));
			const line = (id: string) => harness.getLines().findIndex((row) => row.slice(0, 26).includes(id));
			const first = line(child.task.id);
			expect(harness.getLine(first)).toContain("↳ Badge");
			expect(harness.getLine(first)).toContain("Totals");
			expect(harness.getLine(first + 1)).toContain("↳0/1");
			expect(harness.getLine(first + 1)).toContain("○ 0/1");
			harness.click(harness.getLine(first).indexOf(child.task.id), first + 1);
			await harness.waitFor(() => harness.getText().includes("[Esc]Close"));
			expect(harness.getText()).toContain("Totals");
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("keeps a nested task selected across the 100-column boundary and returns from its outline", async () => {
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing test config");
		await core.fs.saveConfig({ ...config, statuses: ["To Do", "Review", "Shipped"] });
		const { task: parent } = await core.createTaskFromInput({ title: "Checkout" });
		const { task: child } = await core.createTaskFromInput({ title: "Cards", parentTaskId: parent.id });
		await core.createTaskFromInput({ title: "Expired", status: "Shipped", parentTaskId: child.id });
		await core.createTaskFromInput({ title: "Abroad", status: "Review", parentTaskId: child.id });
		const harness = createHeadlessHarness(101, 24);
		const shell = runBacklogTuiShell({ core, initialTab: "kanban", screen: harness.screen, exitOnQuit: false });
		try {
			const row = (id: string) => harness.getLines().findIndex((line) => line.slice(0, 30).includes(id));
			await harness.waitFor(() => row(child.id) >= 0);
			expect(harness.getLine(row(parent.id))).toContain("↳0/1");
			expect(harness.getLine(row(child.id))).toContain("↳1/2");
			harness.typeText("j");
			harness.resizeWidth(100);
			await harness.waitFor(() => row(child.id) === row(parent.id) + 2);
			expect(harness.getLine(row(child.id) + 1)).toContain("↳1/2");

			harness.typeText("o");
			await harness.waitFor(() => harness.getText().includes("1/2 done"));
			expect(harness.getText()).toContain("Shipped");
			harness.typeText("j");
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("Description"));
			expect(harness.getText()).toContain("Abroad");

			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("1/2 done") && !harness.getText().includes("Description"));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));

			harness.resizeWidth(101);
			await harness.waitFor(() => row(child.id) === row(parent.id) + 1);
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("1/2 done"));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("keeps the inline outline on a distant child and returns to the original list row", async () => {
		const { task: parent } = await core.createTaskFromInput({ title: "Checkout" });
		for (let i = 1; i <= 16; i++) {
			await core.createTaskFromInput({
				title: `Verify payment method ${i}`,
				parentTaskId: parent.id,
				status: "In Progress",
			});
		}
		await core.createTaskFromInput({ title: "Standalone" });
		const harness = createHeadlessHarness(80, 24);
		const shell = runBacklogTuiShell({ core, initialTab: "tasks", screen: harness.screen, exitOnQuit: false });
		try {
			const details = () =>
				harness
					.getLines()
					.map((line) => line.slice(32))
					.join("\n");
			await harness.waitFor(() => details().includes("0/16 done"));

			harness.typeText("o");
			await harness.waitFor(() => harness.getText().includes("[Esc]Back"));
			harness.typeText("\x1b[F");
			await harness.waitFor(() => details().includes(`${parent.id}.16`));
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("[Esc]Close"));
			expect(harness.getText()).toContain(`${parent.id}.16`);
			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("[Esc]Back") && details().includes(`${parent.id}.16`));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Back") && details().includes("0/16 done"));
			harness.typeText("j");
			await harness.waitFor(() => details().includes("Standalone"));
			expect(details()).not.toContain("Subtasks");
			expect(details()).not.toContain("[O]Outline");

			harness.typeText("2");
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban"));
			harness.typeText("\x1b[C");
			harness.typeText("\x1b[F");
			await harness.waitFor(() => harness.getText().includes(`${parent.id}.16`));
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("[Esc]Close"));
			expect(harness.getText()).toContain("payment method 16");
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it.each(["tasks", "kanban"] as const)("fits short metadata pairs to the open %s detail area", async (initialTab) => {
		await core.createTaskFromInput({
			title: "Cart",
			dueDate: "2027-01-05",
			priority: "high",
			type: "feature",
			assignee: ["@maya"],
			labels: ["payment-reconciliation"],
		});
		const harness = createHeadlessHarness(120, 32);
		const shell = runBacklogTuiShell({ core, initialTab, screen: harness.screen, exitOnQuit: false });
		const row = (field: string) => harness.getLines().findIndex((line) => line.includes(field));
		try {
			await harness.waitFor(() => harness.getText().includes("Cart"));
			if (initialTab === "kanban") harness.press("enter");
			await harness.waitFor(() => row("Assignee: @maya") >= 0);
			expect(row("Labels: [payment-reconciliation]")).toBe(row("Assignee: @maya") + 1);
			expect(row("Due:")).toBe(row("Created:"));

			// Both panes have 59 text columns, then 60, at different terminal widths.
			harness.resizeWidth(initialTab === "kanban" ? 78 : 110);
			await harness.waitFor(() => row("Type: [feature]") === row("Priority: High") + 1);
			expect(row("Due:")).toBe(row("Created:") + 1);
			harness.resizeWidth(initialTab === "kanban" ? 79 : 111);
			await harness.waitFor(() => harness.getLine(row("Priority: High")).includes("Type: [feature]"));
			expect(row("Due:")).toBe(row("Created:"));
			if (initialTab === "kanban") harness.press("escape");
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it.each(["tasks", "kanban"] as const)(
		"keeps %s search editable when the filters wrap on resize",
		async (initialTab) => {
			await core.createTaskFromInput({ title: "Cart", status: "To Do" });
			const harness = createHeadlessHarness(110, 30);
			const shell = runBacklogTuiShell({ core, initialTab, screen: harness.screen, exitOnQuit: false });
			try {
				await harness.waitFor(() => harness.getText().includes("Cart"));
				harness.typeText("/");
				await harness.waitFor(() => harness.getText().includes("(Live search)"));
				harness.typeText("cat");
				await harness.waitFor(() => harness.getText().includes("Search: cat"));
				harness.resizeWidth(80);
				expect(harness.getText()).toContain("Priority:");
				harness.typeText("\x1b[D");
				harness.typeText("r");
				await harness.waitFor(() => harness.getText().includes("Search: cart"));
				harness.typeText("\x7f");
				await harness.waitFor(() => harness.getText().includes("Search: cat"));
				harness.typeText("r");
				harness.resizeWidth(64);
				harness.typeText("\x1b[C");
				harness.typeText("s");
				await harness.waitFor(() => harness.getText().includes("Search: carts"));
				harness.typeText("\x1b[C");
				await harness.waitFor(() => harness.getText().includes("Open Picker"));
				harness.press("escape");
				harness.typeText("/");
				await harness.waitFor(() => harness.getText().includes("(Live search)"));
				harness.press("enter");
				await harness.waitFor(() => !harness.getText().includes("(Live search)"));
				harness.typeText("q");
				await shell;
			} finally {
				harness.destroy();
			}
		},
	);

	// Below 123 columns the top bar has no [?], so the footer is where an 80-column terminal shows the help key.
	it("lists [?]Help in every tab's footer at 80x24 and opens the keyboard shortcuts with ?", async () => {
		await core.createTaskFromInput({ title: "Find the shortcuts", status: "To Do" });
		const harness = createHeadlessHarness(80, 24);
		const shell = runBacklogTuiShell({ core, initialTab: "overview", screen: harness.screen, exitOnQuit: false });
		try {
			for (const [index, tab] of TUI_TABS.entries()) {
				harness.typeText(String(index + 1));
				await harness.waitFor(
					() => harness.isTopTabActive(`[${index + 1}]${tab.shortLabel}`) && harness.getText().includes("[?]Help"),
					10000,
				);
				harness.typeText("?");
				await harness.waitFor(() => harness.getText().includes("Keyboard Shortcuts"));
				harness.press("escape");
				await harness.waitFor(() => !harness.getText().includes("Keyboard Shortcuts"));
			}
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("follows Git moves in task architecture without changing the saved task", async () => {
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing test config");
		await core.fs.saveConfig({ ...config, filesystemOnly: false, remoteOperations: false });
		await $`git init -b main`.cwd(testDir).quiet();
		await Bun.write(join(testDir, "src/old cart.ts"), "export const cart = 1;");
		await Bun.write(join(testDir, "inventory"), "export const items = [];");
		await Bun.write(join(testDir, "src/old.ts"), "export const retired = true;");
		await Bun.write(join(testDir, "src/link.ts"), "export const link = true;");
		await Bun.write(join(testDir, "src/list.ts"), "export const archive = true;");
		await $`git add src inventory`.cwd(testDir).quiet();
		await $`git commit -m initial`.cwd(testDir).quiet();
		const { filePath } = await core.createTaskFromInput({
			title: "Edit cart",
			modifiedFiles: ["src/old cart.ts", "src/old.ts", "src/link.ts"],
			references: ["inventory"],
		});
		if (!filePath) throw new Error("Missing saved task");
		const original = await Bun.file(filePath).text();
		await $`git mv "src/old cart.ts" src/checkout.ts`.cwd(testDir).quiet();
		await $`git mv src/link.ts src/destination.ts`.cwd(testDir).quiet();
		// The previous list moved before inventory arrived at that path.
		await $`git mv src/list.ts src/archive.ts`.cwd(testDir).quiet();
		await $`git commit -m moved`.cwd(testDir).quiet();
		await $`git rm src/old.ts src/destination.ts`.cwd(testDir).quiet();
		await $`git commit -m removed`.cwd(testDir).quiet();
		// Neither a reused source nor a reused destination identifies the original code.
		await Bun.write(join(testDir, "src/destination.ts"), "export const different = true;");
		await Bun.write(join(testDir, "src/old.ts"), "export const replacement = true;");
		await $`git add src`.cwd(testDir).quiet();
		await $`git commit -m unrelated`.cwd(testDir).quiet();
		await mkdir(join(testDir, "other"));
		await $`git mv src/old.ts other/old.ts`.cwd(testDir).quiet();
		await $`git mv src/checkout.ts src/basket.ts`.cwd(testDir).quiet();
		await $`git mv inventory src/list.ts`.cwd(testDir).quiet();
		const directory = join(testDir, "groma");
		await Bun.write(join(directory, "index.md"), "# Shop");
		for (const [id, file] of [
			["cart", "src/basket.ts"],
			["items", "src/list.ts"],
			["other", "other/old.ts"],
			["replacement", "src/destination.ts"],
		]) {
			await Bun.write(
				join(directory, "systems/shop/components", `${id}.md`),
				`---\ntype: C4 Component\ntitle: Shop ${id}\ngroma:\n  id: ${id}\n  code:\n    - file: ${file}\n---\n`,
			);
		}

		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "tasks", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Ctrl+G"));
			harness.typeText("\x07");
			await harness.waitFor(() => /Shop cart|No saved architecture/.test(harness.getText()));
			expect(harness.getText()).toContain("Shop cart");
			expect(harness.getText()).toContain("src/basket.ts");
			expect(harness.getText()).toContain("Shop items");
			expect(harness.getText()).not.toContain("Shop other");
			expect(harness.getText()).not.toContain("Shop replacement");
			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("Ctrl+G"));
			harness.typeText("q");
			await shell;
			expect(await Bun.file(filePath).text()).toBe(original);
		} finally {
			harness.destroy();
		}
	});

	it("reads the selected task's saved architecture from Tasks and Kanban and returns to the same details", async () => {
		const directory = join(testDir, ".groma");
		const components = join(directory, "systems/web/containers/site/components");
		await mkdir(components, { recursive: true });
		await writeFile(join(directory, "index.md"), "# Web");
		await writeFile(
			join(components, "wishlist.md"),
			"---\ntype: C4 Component\ntitle: Wish list drawer\nstatus: draft\ngroma:\n  id: wishlist\n---\nSaves items across visits.",
		);
		await writeFile(
			join(components, "shell.md"),
			"---\ntype: C4 Component\ntitle: Storefront shell\ngroma:\n  id: shell\n  code:\n    - file: src/App.tsx\n    - file: src/App.tsx\n---\n",
		);
		await mkdir(join(directory, "flows"));
		await writeFile(
			join(directory, "flows/save-for-later.md"),
			'---\ntype: Groma Flow\ntitle: Save for later\ngroma:\n  id: save-for-later\n---\n\n## Steps\n\n| From | To | Action |\n| --- | --- | --- |\n| [Shopper](../../commerce/storefront-web/groma/actors/shopper.md "shopper") | [Wish list drawer](../systems/web/containers/site/components/wishlist.md "wishlist") | Keep a product |\n',
		);
		await core.createTaskFromInput({
			title: "Save products",
			description: "Keep the basket open",
			status: "To Do",
			references: ["wishlist", "src/App.tsx", "https://example.com", "save-for-later"],
		});
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "tasks", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Keep the basket open"));
			expect(harness.getText()).toContain("Ctrl+G");
			harness.typeText("\x07");
			await harness.waitFor(() => harness.getText().includes("Saves items across visits"));
			expect(harness.getText()).toContain("Wish list drawer");
			expect(harness.getText().match(/Storefront shell/g)).toHaveLength(1);
			expect(harness.getText()).toContain("▍ Save for later");
			expect(harness.getText()).toMatch(/flow · +save-for-later/);
			expect(harness.getText()).toContain("Keep a product");
			expect(harness.getText()).not.toContain("[Shopper](");
			// The flow's own Steps heading sits under its title, not beside it.
			expect(harness.getText()).toContain("│ Steps");
			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("https://example.com"));
			harness.typeText("2");
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban") && harness.getText().includes("Save products"));
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("Keep the basket open"));
			const row = harness.getLines().findIndex((line) => line.includes("Ctrl+G"));
			expect(row).toBeGreaterThan(0);
			harness.click(harness.getLine(row).indexOf("Ctrl+G") + 1, row);
			await harness.waitFor(() => harness.getText().includes("Wish list drawer"));
			const closeRow = harness.getLines().findIndex((line) => line.includes("[Esc]Close"));
			harness.click(harness.getLine(closeRow).indexOf("[Esc]Close") + 1, closeRow);
			await harness.waitFor(() => harness.getText().includes("Keep the basket open"));
			harness.typeText("\x07");
			await harness.waitFor(() => harness.getText().includes("Wish list drawer"));
			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("Keep the basket open"));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it.each(["tasks", "kanban"] as const)(
		"traces both sides of a dependency in %s without changing task status",
		async (initialTab) => {
			const first = await core.createTaskFromInput({ title: "Design API", status: "In Progress" });
			const next = await core.createTaskFromInput({ title: "Publish API", dependencies: [first.task.id] });
			const harness = createHeadlessHarness(95, 28);
			const shell = runBacklogTuiShell({ core, initialTab, screen: harness.screen, exitOnQuit: false });
			try {
				await harness.waitFor(() => harness.getText().includes("[V]Flow"));
				harness.typeText("v");
				await harness.waitFor(() => harness.getText().includes(`Unlocks ${next.task.id}`));
				expect(harness.getText()).toContain("1 step away");
				harness.typeText("j");
				await harness.waitFor(() => harness.getText().includes(`Needs ${first.task.id}`));
				harness.press("escape");
				await harness.waitFor(() => !harness.getText().includes("Task Flow"));
				harness.typeText("q");
				await shell;
				expect((await core.loadTaskById(first.task.id))?.status).toBe("In Progress");
			} finally {
				harness.destroy();
			}
		},
	);

	it("keeps list shortcuts on the filtered task while inspecting an outside Flow blocker", async () => {
		const first = await core.createTaskFromInput({ title: "Prepare", description: "Outside prerequisite" });
		const next = await core.createTaskFromInput({ title: "Ship", dependencies: [first.task.id] });
		const harness = createHeadlessHarness(95, 28);
		const shell = runBacklogTuiShell({
			core,
			initialTab: "tasks",
			filter: { searchQuery: "Ship" },
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			await harness.waitFor(() => harness.getText().includes("[V]Flow"));
			harness.typeText("v");
			await harness.waitFor(() => harness.getText().includes("[outside filter]"));
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("Outside prerequisite"));
			harness.typeText("a");
			await new Promise<void>((resolve) => setImmediate(resolve));
			harness.screen.render();
			expect(harness.getText()).not.toContain("Archive Task");
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("Outside prerequisite"));
			harness.typeText("a");
			await harness.waitFor(() => harness.getText().includes(`Archive ${next.task.id}?`));
			harness.typeText("n");
			await harness.waitFor(() => !harness.getText().includes("Archive Task"));
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it.each(["tasks", "kanban"] as const)(
		"keeps the feedback filter clickable without offering task actions on an empty %s view",
		async (initialTab) => {
			const { task } = await core.createTaskFromInput({ title: "Check cart", status: "To Do" });
			const harness = createHeadlessHarness(80, 24);
			const shell = runBacklogTuiShell({ core, initialTab, screen: harness.screen, exitOnQuit: false });
			try {
				await harness.waitFor(() => harness.getText().includes("Check cart"));
				harness.typeText("u");
				await harness.waitFor(() => !harness.getText().includes("Check cart"));
				const taskActions = /\[(?:E|W|C|A|Y|M|Enter)\]/;
				expect(harness.getText()).not.toMatch(taskActions);

				const otherTab = initialTab === "kanban" ? "[3]Tasks" : "[2]Kanban";
				harness.typeText(otherTab.charAt(1));
				await harness.waitFor(() => harness.isTopTabActive(otherTab) && harness.getText().includes("[U]"));
				expect(harness.getText()).not.toMatch(taskActions);
				harness.resizeWidth(64);
				const row = harness.getLines().findIndex((line) => line.includes("[U]"));
				expect(row).toBeGreaterThan(0);
				harness.click(harness.getLine(row).indexOf("[U]") + 1, row);
				await harness.waitFor(() => harness.getText().includes(task.id));
				expect(harness.getText()).toContain("[E]Edit");
				harness.typeText("q");
				await shell;
			} finally {
				harness.destroy();
			}
		},
	);

	it("marks tasks with open questions on the Kanban and in Tasks and shows only them with U", async () => {
		// Named colors, because hasCellPillBg can take a number of an RGB color for a background.
		useColorTerminal("ansi");
		const { task: refund } = await core.createTaskFromInput({ title: "Refund order", status: "To Do" });
		const { task: receipt } = await core.createTaskFromInput({ title: "Send receipt", status: "In Progress" });
		await core.createTaskFromInput({ title: "Print label", status: "To Do" });
		const ask = (taskId: string, body: string) =>
			core.updateTaskFromInput(taskId, { askQuestion: { body, author: "@agent" } }, false);
		await ask(refund.id, "Seven or fourteen days?");
		await ask(refund.id, "Who approves it?");
		await ask(receipt.id, "Email or paper?");
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "kanban", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Print label"));
			expect(harness.getText()).toContain(`${refund.id} - ?2 Refund order`);
			expect(harness.getText()).toContain(`${receipt.id} - ?1 Send receipt`);
			expect(harness.getText()).toContain("TASK-3 - Print label");
			// The receipt is the first row of a column without the focus.
			const mark = findText(harness, "?1 Send receipt");
			expect(harness.hasCellTextColor(mark.x, mark.y)).toBe(true);

			const hint = findText(harness, "[U]2 waiting for you");
			expect(harness.hasCellPillBg(hint.x, hint.y)).toBe(false);
			harness.click(hint.x + 1, hint.y);
			await harness.waitFor(() => !harness.getText().includes("Print label"));
			const activeHint = findText(harness, "[U]2 waiting for you");
			expect(harness.hasCellPillBg(activeHint.x, activeHint.y)).toBe(true);
			harness.typeText("u");
			await harness.waitFor(() => harness.getText().includes("Print label"));

			harness.resizeWidth(80);
			await harness.waitFor(() => harness.getText().includes("?2 Refund"));
			expect(harness.getText()).toContain("?1 Send");
			harness.resizeWidth(148);

			harness.typeText("3");
			await harness.waitFor(() => harness.isTopTabActive("[3]Tasks") && harness.getText().includes("Print label"));
			expect(harness.getText()).toContain(`${refund.id} - ?2 Refund order`);
			harness.typeText("u");
			await harness.waitFor(() => harness.getText().includes("Waiting for you (2)"));
			const listHint = findText(harness, "[U]2 waiting for you");
			expect(harness.hasCellPillBg(listHint.x, listHint.y)).toBe(true);
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("opens the filter named by the clicked key and keeps the last shortcuts visible after resize", async () => {
		await core.createTaskFromInput({ title: "Check footer", status: "To Do", labels: ["design"] });
		const harness = createHeadlessHarness(110, 30);
		const shell = runBacklogTuiShell({ core, initialTab: "kanban", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Check footer"));
			const row = harness.getLines().findIndex((line) => line.includes("/F]"));
			expect(row).toBeGreaterThan(0);
			harness.click(harness.getLine(row).indexOf("/F]") + 1, row);
			await harness.waitFor(() => harness.getText().includes("Filter ") && harness.getText().includes("[Esc]Close"));
			expect(harness.getText()).toContain("Label Filter");
			harness.press("escape");
			await harness.waitFor(() => harness.getText().includes("Open Picker"));
			harness.press("escape");
			harness.resizeWidth(64);
			expect(harness.getLine(29)).toContain("[q]Quit");
			harness.click(harness.getLine(29).indexOf("[q]") + 1, 29);
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("scrolls the Kanban column under the wheel without opening a task until Enter or a click", async () => {
		await core.createTaskFromInput({ title: "Initially selected", status: "To Do" });
		const first = await core.createTaskFromInput({
			title: "First card",
			description: "First details",
			status: "In Progress",
		});
		const last = await core.createTaskFromInput({
			title: "Last card",
			description: "Last details",
			status: "In Progress",
		});
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "kanban", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes(last.task.id));
			const firstRow = harness.getLines().findIndex((line) => line.includes(first.task.id));
			const lastRow = harness.getLines().findIndex((line) => line.includes(last.task.id));
			const col = harness.getLine(firstRow).indexOf(first.task.id);

			harness.wheel(col, firstRow, "down");
			await harness.waitFor(() => harness.hasCellPillBg(col, lastRow));
			expect(harness.getText()).not.toContain("[Esc]Close");
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("Last details"));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));

			harness.wheel(col, firstRow, "up");
			await harness.waitFor(() => harness.hasCellPillBg(col, firstRow));
			expect(harness.getText()).not.toContain("[Esc]Close");
			harness.click(col, firstRow);
			await harness.waitFor(() => harness.getText().includes("First details"));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("previews a move to another column's first row before a click can confirm it", async () => {
		const moving = await core.createTaskFromInput({ title: "Moving", status: "To Do" });
		await core.createTaskFromInput({ title: "Neighbor", status: "To Do" });
		const target = await core.createTaskFromInput({ title: "Destination", status: "In Progress" });
		const harness = createHeadlessHarness();
		const shell = runBacklogTuiShell({ core, initialTab: "kanban", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes(target.task.id));
			harness.typeText("m");
			await harness.waitFor(() => harness.getText().includes("MOVE MODE"));
			const row = harness.getLines().findIndex((line) => line.includes(moving.task.id));
			const targetCol = harness.getLine(row).indexOf(target.task.id);

			harness.wheel(harness.getLine(row).indexOf(moving.task.id), row, "down");
			await harness.waitFor(() => harness.getLine(row + 1).includes(moving.task.id));
			harness.click(targetCol, row);
			await harness.waitFor(() => harness.getLine(row).indexOf(moving.task.id) >= targetCol);
			expect(harness.getText()).toContain("MOVE MODE");
			expect((await core.filesystem.loadTask(moving.task.id))?.status).toBe("To Do");

			harness.click(targetCol, row);
			await harness.waitFor(() => !harness.getText().includes("MOVE MODE"));
			expect((await core.filesystem.loadTask(moving.task.id))?.status).toBe("In Progress");
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("opens and closes Kanban task popups on single click, preserves CommandPalette input focus on Kanban, and suppresses 1-9 while searching", async () => {
		const first = await core.createTaskFromInput({
			title: "First Kanban card",
			description: "First card detailed body",
			status: "To Do",
		});
		const second = await core.createTaskFromInput({
			title: "Second Kanban card",
			description: "Second card detailed body",
			status: "To Do",
		});

		const harness = createHeadlessHarness(148, 38);
		const shellPromise = runBacklogTuiShell({
			core,
			initialTab: "kanban",
			screen: harness.screen,
			exitOnQuit: false,
		});

		try {
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban"));
			await harness.waitFor(() => harness.getText().includes(second.task.id));

			// Single-click the UNSELECTED second task card on Kanban -> detail popup opens immediately with [Esc]Close
			const secondCardRow = harness.getLines().findIndex((line) => line.includes(second.task.id));
			expect(secondCardRow).toBeGreaterThan(0);
			const secondCardCol = harness.getLine(secondCardRow).indexOf(second.task.id);
			harness.click(secondCardCol + 2, secondCardRow);
			await harness.waitFor(
				() => harness.getText().includes("Second card detailed body") && harness.getText().includes("[Esc]Close"),
			);
			expect(harness.getText()).not.toContain("✕ Close");
			expect(harness.getText()).not.toContain("Ctrl+G");

			// Single-click [Esc]Close badge on the popup border -> popup closes
			const closeRow = harness.getLines().findIndex((line) => line.includes("[Esc]Close"));
			expect(closeRow).toBeGreaterThan(0);
			const closeCol = harness.getLine(closeRow).indexOf("[Esc]Close");
			harness.click(closeCol + 2, closeRow);
			await harness.waitFor(() => !harness.getText().includes("Second card detailed body"));

			// Single-click the first task card -> popup opens -> click outside backdrop -> popup closes
			const firstCardRow = harness.getLines().findIndex((line) => line.includes(first.task.id));
			expect(firstCardRow).toBeGreaterThan(0);
			harness.click(harness.getLine(firstCardRow).indexOf(first.task.id) + 2, firstCardRow);
			await harness.waitFor(() => harness.getText().includes("First card detailed body"));
			harness.click(1, 2);
			await harness.waitFor(() => !harness.getText().includes("First card detailed body"));

			// Click a popup's title or the help popup's text -> popup stays open -> Escape still closes it
			for (const [key, target] of [
				[KEY_SEQUENCES.enter, "First Kanban card"],
				["?", "Keyboard Shortcuts"],
				["?", "Show this help menu"],
			] as const) {
				harness.typeText(key);
				await harness.waitFor(() => harness.getText().includes("[Esc]Close"));
				clickText(harness, target);
				await harness.waitFor(() => harness.getText().includes("[Esc]Close"));
				harness.press("escape");
				await harness.waitFor(() => !harness.getText().includes("[Esc]Close"));
			}

			// Typing numbers into Kanban search input must NOT trigger 1-9 tab jumps
			harness.typeText("/");
			await harness.waitFor(() => harness.getText().includes("(Live search)"));
			harness.typeText("941");
			await Bun.sleep(40);
			expect(harness.isTopTabActive("[2]Kanban")).toBe(true);
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("(Live search)"));

			// Click [Ctrl+P] while on Kanban, type letters matching Kanban shortcuts (s, e, t, i, n), then click [Esc]Close
			const palettePillCol = harness.getLine(0).indexOf("[Ctrl+P]");
			expect(palettePillCol).toBeGreaterThan(0);
			harness.click(palettePillCol + 2, 0);
			await harness.waitFor(
				() => harness.getText().includes("Command Palette") && harness.getText().includes("[Esc]Close"),
			);
			harness.typeText("settings");
			await harness.waitFor(() => harness.getText().includes("Go to Settings"));
			expect(harness.getText()).toContain("Filters");
			const paletteCloseRow = harness.getLines().findIndex((line) => line.includes("[Esc]Close"));
			expect(paletteCloseRow).toBeGreaterThan(0);
			harness.click(harness.getLine(paletteCloseRow).indexOf("[Esc]Close") + 2, paletteCloseRow);
			await harness.waitFor(() => !harness.getText().includes("Command Palette"));
			expect(harness.isTopTabActive("[2]Kanban")).toBe(true);

			// Re-open [Ctrl+P], filter "settings", and press Enter to jump to [9]Settings
			harness.click(palettePillCol + 2, 0);
			await harness.waitFor(() => harness.getText().includes("Command Palette"));
			harness.typeText("settings");
			await harness.waitFor(() => harness.getText().includes("Go to Settings"));
			harness.press("enter");
			await harness.waitFor(() => harness.isTopTabActive("[9]Settings"));

			// Press q to exit from Settings
			harness.typeText("q");
			await shellPromise;
		} finally {
			harness.destroy();
		}
	});

	it("immediately switches TopNav to [8 Statistics] and renders live loading progress while statistics compute", async () => {
		await core.createTaskFromInput({
			title: "Measure cross-branch stats latency",
			status: "In Progress",
		});

		// Hold the initial Overview read open until the user has left the tab.
		const overviewStarted = Promise.withResolvers<void>();
		const finishOverview = Promise.withResolvers<void>();
		const listDecisions = core.filesystem.listDecisions.bind(core.filesystem);
		core.filesystem.listDecisions = async (...args) => {
			overviewStarted.resolve();
			await finishOverview.promise;
			return listDecisions(...args);
		};
		const realLoader = core.loadAllTasksForStatistics.bind(core);
		let emitBranchProgress = () => {};
		let releaseStatsLoad = () => {};
		const progressGate = new Promise<void>((resolve) => {
			emitBranchProgress = resolve;
		});
		const statsLoadGate = new Promise<void>((resolve) => {
			releaseStatsLoad = resolve;
		});
		core.loadAllTasksForStatistics = async (progressCallback) => {
			await progressGate;
			progressCallback?.("Scanning branch origin/feature-stats...");
			await statsLoadGate;
			return realLoader(progressCallback);
		};

		const harness = createHeadlessHarness(148, 38);
		const shellPromise = runBacklogTuiShell({
			core,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});

		try {
			await overviewStarted.promise;
			harness.screen.render();
			await harness.waitFor(() => harness.isTopTabActive("[1]Overview") && harness.getText().includes("Project Pulse"));

			// Press 8 -> TopNav highlights [8]Statistics immediately and shows initial loading spinner
			harness.typeText("8");
			await harness.waitFor(
				() => harness.isTopTabActive("[8]Statistics") && harness.getText().includes("Loading project statistics..."),
			);

			finishOverview.resolve();
			// Emit progress update -> loading card updates live
			emitBranchProgress();
			await harness.waitFor(() => harness.getText().includes("Scanning branch origin/feature-stats..."));

			// Unblock loader -> Statistics dashboard mounts cleanly
			releaseStatsLoad();
			await harness.waitFor(
				() =>
					!harness.getText().includes("Loading project statistics...") &&
					!harness.getText().includes("Scanning branch origin/feature-stats...") &&
					harness.getText().includes("Apollo Studio"),
			);

			// Pressing 1 on embedded Statistics jumps back to [1]Overview instead of colliding with sub-tabs
			harness.typeText("1");
			await harness.waitFor(() => harness.isTopTabActive("[1]Overview"));

			harness.typeText("q");
			await shellPromise;
		} finally {
			finishOverview.resolve();
			emitBranchProgress();
			releaseStatsLoad();
			harness.destroy();
		}
	});

	it("renders empty-project welcome instructions in Overview and toggles the Splash & Guides popup via 0 and mouse clicks", async () => {
		const harness = createHeadlessHarness(148, 38);
		const shellPromise = runBacklogTuiShell({
			core,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});

		try {
			await harness.waitFor(() => harness.isTopTabActive("[1]Overview") && harness.getText().includes("Project Pulse"));
			// Empty project automatically shows welcome quick-start CLI instructions in the Overview Preview pane
			await harness.waitFor(
				() =>
					harness.getText().includes("[0]Intro & Guides") &&
					harness.getText().includes("Common CLI Workflow") &&
					harness.getText().includes("backlog --plain"),
			);

			// Click [0]Intro & Guides pill in Overview -> opens Splash & Guides popup with ASCII logo + guide tabs + [Esc]Close
			const introRow = harness.getLines().findIndex((line) => line.includes("[0]Intro & Guides"));
			expect(introRow).toBeGreaterThan(0);
			const introCol = harness.getLine(introRow).indexOf("[0]Intro & Guides");
			// Press the shortcut on the first frame that offers it, before another event-loop turn.
			const guideOpened = Promise.withResolvers<string>();
			const onRender = () => {
				const frame = harness.getText();
				if (!frame.includes("[4]Agent Guides")) return;
				harness.screen.removeListener?.("render", onRender);
				guideOpened.resolve(frame);
			};
			harness.screen.on("render", onRender);
			harness.click(introCol + 2, introRow);
			const firstFrame = await guideOpened.promise;
			expect(firstFrame).toContain("██████╗");
			expect(firstFrame).toContain("[Esc]Close");
			expect(firstFrame).toContain("[1]Quick Start");
			expect(firstFrame).toContain("[2]Overview Guide");

			// Switch to Agent Guides tab inside popup via key 4
			harness.typeText("4");
			await harness.waitFor(() => harness.getText().includes("Backlog.md Agent Overview"));

			// Press 0 to toggle Splash & Guides popup closed
			harness.typeText("0");
			await harness.waitFor(() => !harness.getText().includes("[1]Quick Start"));

			// Switch to [2]Kanban, press 0 to toggle Splash & Guides popup open, then click [0]Close pill
			harness.typeText("2");
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban"));
			harness.typeText("0");
			await harness.waitFor(() => harness.getText().includes("[1]Quick Start"));

			const closePillRow = harness.getLines().findIndex((line) => line.includes("[0]Close"));
			expect(closePillRow).toBeGreaterThan(0);
			const closePillCol = harness.getLine(closePillRow).indexOf("[0]Close");
			harness.click(closePillCol + 2, closePillRow);
			await harness.waitFor(() => !harness.getText().includes("[1]Quick Start"));

			harness.typeText("q");
			await shellPromise;
		} finally {
			harness.destroy();
		}
	});
});

describe("Milestones tab row for tasks without a milestone", () => {
	let testDir: string;
	let core: Core;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-milestones-"));
		core = new Core(testDir);
		await initializeFilesystemTestProject(core, "Apollo Studio");
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	it("lists the row first only while some task has no milestone, as the browser does", async () => {
		const milestone = await core.createMilestone("Spring Storefront");
		await core.createTaskFromInput({ title: "Checkout", milestone: milestone.id });
		const harness = createHeadlessHarness(120, 30);
		const shell = runBacklogTuiShell({ core, initialTab: "milestones", screen: harness.screen, exitOnQuit: false });
		try {
			await harness.waitFor(() => harness.getText().includes("Milestones ("));
			expect(harness.getText()).not.toContain("Tasks without milestone");
			expect(harness.getText()).toContain("Milestones (1)");
			// The details pane shows the selected milestone and its task.
			expect(harness.getText()).toContain(`${milestone.id} · Spring Storefront`);
			expect(harness.getText()).toContain("Checkout");

			// A finished task counts too: the browser lists the group whenever it holds any task.
			await core.createTaskFromInput({ title: "Old receipt", status: "Done" });
			harness.typeText("3");
			await harness.waitFor(() => harness.isTopTabActive("[3]Tasks"));
			harness.typeText("4");
			await harness.waitFor(() => harness.getText().includes("Milestones (2)"));
			const text = harness.getText();
			const noMilestoneRow = text.indexOf("Tasks without milestone (1/1)");
			expect(noMilestoneRow).toBeGreaterThanOrEqual(0);
			expect(noMilestoneRow).toBeLessThan(text.indexOf(`${milestone.id} Spring Storefront`));
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});
});

describe("Project tabs at a workspace root ask which project to open", () => {
	const DOWN = "\x1b[B";
	let testDir: string;
	let core: Core;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-app-shell-ask-project-"));
		core = new Core(testDir);
		await initializeFilesystemTestProject(core, "Apollo Studio");
		const shopRoot = join(testDir, "shop");
		await mkdir(shopRoot);
		const shop = new Core(shopRoot);
		await initializeFilesystemTestProject(shop, "Shop Web");
		const { task } = await shop.createTaskFromInput({ title: "Choose the refund window" });
		await shop.updateTaskFromInput(
			task.id,
			{ askQuestion: { body: "Seven or fourteen days?", author: "@agent" } },
			false,
			{ includeCrossBranch: false },
		);
		await shop.createTaskFromInput({ title: "Render cart summary" });
		await addConfiguredSubprojects(testDir, ["./shop"]);
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	// The Switch Project list shows Projects Home, then the workspace root, then Shop Web.
	const startWorkspaceShell = (initialTab: "overview" | "statistics") => {
		const harness = createHeadlessHarness(148, 38);
		const shell = runBacklogTuiShell({
			core,
			workspaceRoot: testDir,
			initialTab,
			screen: harness.screen,
			exitOnQuit: false,
		});
		return { harness, shell };
	};

	it("keeps the shared Kanban when the list opened by a key, Tab, a click or the command palette is closed with Esc", async () => {
		const { harness, shell } = startWorkspaceShell("overview");
		const clickTopBar = (label: string) => harness.click(harness.getLine(0).indexOf(label) + 2, 0);
		const goToSettingsFromPalette = async () => {
			clickTopBar("[Ctrl+P]");
			await harness.waitFor(() => harness.getText().includes("Command Palette"));
			harness.typeText("settings");
			await harness.waitFor(() => harness.getText().includes("Go to Settings"));
			harness.press("enter");
		};
		try {
			await harness.waitFor(() => harness.isTopTabActive("[1]Overview") && harness.getText().includes("Shop Web"));
			// Tab opens the shared Kanban without asking. The next tab, Tasks, needs a project.
			harness.press("tab");
			await harness.waitFor(() => harness.isTopTabActive("[2]Kanban") && harness.getText().includes("TASK-1"));
			for (const open of [
				() => harness.typeText("3"),
				() => harness.press("tab"),
				() => clickTopBar("[6]Docs"),
				goToSettingsFromPalette,
			]) {
				await open();
				await harness.waitFor(() => harness.getText().includes("Switch Project"));
				harness.press("escape");
				await harness.waitFor(() => !harness.getText().includes("Switch Project"));
				expect(harness.isTopTabActive("[2]Kanban")).toBe(true);
				expect(harness.getLine(0)).toContain("Apollo Studio ▾");
			}
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("opens the requested tab for the project chosen in the list and names it in the top bar", async () => {
		for (const { key, moves, tab, label, content } of [
			{ key: "3", moves: 2, tab: "[3]Tasks", label: "Shop Web (shop)", content: "Render cart summary" },
			{ key: "9", moves: 1, tab: "[9]Settings", label: "Apollo Studio (root)", content: "Apollo Studio" },
		]) {
			const { harness, shell } = startWorkspaceShell("overview");
			try {
				await harness.waitFor(() => harness.isTopTabActive("[1]Overview") && harness.getText().includes("Shop Web"));
				harness.typeText(key);
				await harness.waitFor(() => harness.getText().includes("Switch Project"));
				harness.typeText(DOWN.repeat(moves));
				harness.press("enter");
				await harness.waitFor(() => harness.isTopTabActive(tab) && harness.getLine(0).includes(label));
				// The top bar names the project too, so look for the content below it.
				const belowTopBar = harness.getLines().slice(1);
				expect(belowTopBar.join("\n")).toContain(content);
			} finally {
				harness.typeText("q");
				await shell;
				harness.destroy();
			}
		}
	});

	it("asks for the project before a workspace Statistics drill-down opens its filtered Tasks", async () => {
		const { harness, shell } = startWorkspaceShell("statistics");
		const clickWaitingCard = () => {
			const row = harness.getLines().findIndex((line) => line.includes("Waiting on You: 1"));
			harness.click(harness.getLine(row).indexOf("Waiting on You: 1") + 2, row);
		};
		try {
			await harness.waitFor(() => harness.getText().includes("Pulse & Flow"));
			harness.typeText("]");
			await harness.waitFor(() => harness.getText().includes("Waiting on You: 1"));
			clickWaitingCard();
			await harness.waitFor(() => harness.getText().includes("Switch Project"));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("Switch Project"));
			expect(harness.isTopTabActive("[8]Statistics")).toBe(true);
			expect(harness.getLine(0)).toContain("Apollo Studio ▾");

			clickWaitingCard();
			await harness.waitFor(() => harness.getText().includes("Switch Project"));
			harness.typeText(DOWN.repeat(2));
			harness.press("enter");
			await harness.waitFor(
				() =>
					harness.isTopTabActive("[3]Tasks") &&
					harness.getLine(0).includes("Shop Web (shop)") &&
					harness.getText().includes("Choose the refund window"),
			);
			expect(harness.getText()).not.toContain("Render cart summary");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("lists [?]Help on the workspace Overview, Kanban, Milestones and Statistics at 80x24 and opens the keyboard shortcuts with ?", async () => {
		const harness = createHeadlessHarness(80, 24);
		const shell = runBacklogTuiShell({
			core,
			workspaceRoot: testDir,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			for (const [key, tab] of [
				["1", "[1]Overview"],
				["2", "[2]Kanban"],
				["4", "[4]Miles"],
				["8", "[8]Stats"],
			] as const) {
				harness.typeText(key);
				await harness.waitFor(() => harness.isTopTabActive(tab) && harness.getText().includes("[?]Help"), 10000);
				harness.typeText("?");
				await harness.waitFor(() => harness.getText().includes("Keyboard Shortcuts"));
				harness.press("escape");
				await harness.waitFor(() => !harness.getText().includes("Keyboard Shortcuts"));
			}
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("opens the workspace Overview when Projects Home is chosen in the list", async () => {
		const { harness, shell } = startWorkspaceShell("statistics");
		try {
			await harness.waitFor(
				() => harness.isTopTabActive("[8]Statistics") && harness.getText().includes("Pulse & Flow"),
			);
			harness.typeText("3");
			await harness.waitFor(() => harness.getText().includes("Projects Home"));
			// Projects Home is the first entry and starts selected at the workspace.
			harness.press("enter");
			await harness.waitFor(() => harness.isTopTabActive("[1]Overview"));
			expect(harness.getLine(0)).toContain("Apollo Studio ▾");
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});
});

describe("The Kanban of a project with milestone lanes", () => {
	let testDir: string;
	let core: Core;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-app-shell-lanes-"));
		core = new Core(testDir);
		await initializeFilesystemTestProject(core, "Shop Web");
		// They get the IDs m-0, m-1 and m-2.
		for (const title of ["Coupons", "Launch", "Speed {fast} 🚀"]) await core.createMilestone(title);
		await core.createTaskFromInput({ title: "Reject codes", status: "To Do", milestone: "Coupons" });
		await core.createTaskFromInput({ title: "Explain codes", status: "To Do", milestone: "Coupons" });
		await core.createTaskFromInput({ title: "Offer a code", status: "Done", milestone: "Coupons" });
		await core.createTaskFromInput({ title: "Open the shop", status: "Done", milestone: "Launch" });
		await core.createTaskFromInput({ title: "Allow {bold} text", status: "In Progress", milestone: "Speed {fast} 🚀" });
		await core.createTaskFromInput({ title: "Clean up logs", status: "To Do" });
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	const withBoard = async (milestoneMode: boolean, run: (harness: HeadlessHarness) => Promise<void>, rows = 30) => {
		const harness = createHeadlessHarness(148, rows);
		const shell = runBacklogTuiShell({
			core: new Core(testDir),
			initialTab: "kanban",
			milestoneMode,
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			await harness.waitFor(() => harness.getText().includes("Clean up logs"));
			await run(harness);
			// Not in finally: Ctrl+C does not quit while a popup is open, so after a failed step the shell would never end.
			harness.typeText(CTRL_C);
			await shell;
		} finally {
			harness.destroy();
		}
	};

	it("keeps the sort of a milestone board separate from Tasks and leaves manual order alone", async () => {
		await core.updateTaskFromInput("TASK-2", { dueDate: "2027-01-03" }, false);
		const before = await core.filesystem.listTasks();
		await withBoard(true, async (harness) => {
			const order = () => harness.getText().indexOf("Explain codes") < harness.getText().indexOf("Reject codes");
			expect(order()).toBe(false);
			harness.typeText("z");
			await harness.waitFor(() => harness.getText().includes("Due date, earliest first"));
			harness.typeText("jj");
			harness.press("enter");
			await harness.waitFor(order);
			harness.typeText("3");
			await harness.waitFor(() => harness.isTopTabActive("[3]Tasks") && harness.getText().includes("Explain codes"));
			expect(order()).toBe(false);
			harness.typeText("2");
			await harness.waitFor(() => harness.getText().includes("▾ Coupons"));
			expect(order()).toBe(true);
			harness.typeText("z");
			await harness.waitFor(() => harness.getText().includes("Default order"));
			harness.typeText("kk");
			harness.press("enter");
			await harness.waitFor(() => !order());
		});
		expect(await core.filesystem.listTasks()).toEqual(before);
	});

	it("shows the lanes with G, folds them, and has them again after a visit to another tab", async () => {
		await withBoard(false, async (harness) => {
			harness.typeText(DOWN);
			await harness.waitFor(() => isSelected(harness, "Explain codes"));
			harness.typeText("g");
			await harness.waitFor(() => harness.getText().includes("▾ Coupons"));
			expect(isSelected(harness, "Explain codes")).toBe(true);
			expect(harness.getText()).toContain("To Do (3)");
			expect(readLanes(harness)).toEqual([
				"▾ No milestone 1 0%",
				"Clean up logs",
				"▾ Coupons 3 33%",
				"Reject codes Offer a code",
				"Explain codes",
				"▾ Speed {fast} 🚀 1 0%",
				"Allow {bold} text",
				"▸ Completed milestones 1",
			]);

			expect(harness.getText()).toContain("[M]Move");

			harness.typeText(UP + UP);
			await harness.waitFor(() => isSelected(harness, "Coupons"));
			harness.press("enter");
			await harness.waitFor(() => !harness.getText().includes("Reject codes"));
			expect(isSelected(harness, "Coupons")).toBe(true);

			const group = findText(harness, "Completed milestones");
			harness.click(group.x, group.y);
			await harness.waitFor(() => harness.getText().includes("▸ Launch"));
			harness.typeText(DOWN);
			await harness.waitFor(() => isSelected(harness, "Launch"));
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("Open the shop"));

			harness.typeText("3");
			await harness.waitFor(() => harness.isTopTabActive("[3]Tasks"));
			harness.typeText("2");
			await harness.waitFor(() => harness.getText().includes("▾ Coupons"));

			harness.typeText("g");
			await harness.waitFor(() => !harness.getText().includes("▾ Coupons"));
			expect(harness.getText()).toContain("Open the shop");
			expect(harness.getText()).toContain("Allow {bold} text");
		});
	});

	it("opens a task with a click or Enter and comes back to it with q or Ctrl+C", async () => {
		await withBoard(true, async (harness) => {
			expect(isSelected(harness, "Clean up logs")).toBe(true);
			const task = findText(harness, "Offer a code");
			// One step of the wheel is two rows: the line of the next lane and its first task.
			harness.wheel(task.x, task.y, "down");
			await harness.waitFor(() => isSelected(harness, "Reject codes"));
			harness.click(task.x, task.y);
			await harness.waitFor(() => harness.getText().includes("Acceptance Criteria"));
			harness.typeText("q");
			await harness.waitFor(() => isSelected(harness, "Offer a code"));

			// The lane has nothing in the middle column. The next lane has its only task there.
			harness.typeText(LEFT);
			await harness.waitFor(() => isSelected(harness, "Reject codes"));
			harness.typeText(DOWN + DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Allow {bold} text"));
			harness.typeText(RIGHT);
			await harness.waitFor(() => isSelected(harness, "Offer a code"));
			harness.typeText(HOME);
			await harness.waitFor(() => isSelected(harness, "No milestone"));
			// The first lane has nothing in the last column. Down passes its only task and goes on in the last column.
			harness.typeText(DOWN + DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Offer a code"));
			harness.typeText(END + UP);
			await harness.waitFor(() => isSelected(harness, "Allow {bold} text"));
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("Acceptance Criteria"));
			harness.typeText(CTRL_C);
			await harness.waitFor(() => isSelected(harness, "Allow {bold} text"));
		});
	});

	it("opens the lanes with matches during a search and keeps the selected task while files change", async () => {
		await withBoard(true, async (harness) => {
			harness.typeText("/code");
			await harness.waitFor(() => !harness.getText().includes("Clean up logs"));
			expect(readLanes(harness)).toEqual(["▾ Coupons 3 33%", "Reject codes Offer a code", "Explain codes"]);
			harness.typeText("\x7f\x7f\x7f\x7fshop");
			await harness.waitFor(() => harness.getText().includes("Open the shop"));
			expect(readLanes(harness)).toEqual(["▾ Completed milestones 1", "▾ Launch 1 100%", "Open the shop"]);
			harness.typeText("\x7f\x7f\x7f\x7f");
			await harness.waitFor(() => harness.getText().includes("Clean up logs"));
			expect(harness.getText()).toContain("▸ Completed milestones");
			harness.press("escape");

			// The search left the selection in the last column.
			harness.typeText(HOME + DOWN + DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Offer a code"));
			harness.typeText(LEFT + DOWN);
			await harness.waitFor(() => isSelected(harness, "Explain codes"));
			await core.updateTaskFromInput("TASK-2", { status: "Done" }, false);
			await core.updateTaskFromInput("TASK-1", { status: "Done" }, false);
			// The lane keeps its place although its milestone is complete now.
			await harness.waitFor(() => harness.getText().includes("▾ Coupons  3"));
			await harness.waitFor(() => harness.getText().includes("To Do (1)"));
			expect(readLanes(harness)[2]).toBe("▾ Coupons 3 100%");
			expect(isSelected(harness, "Explain codes")).toBe(true);

			await core.archiveTask("TASK-2", false);
			await harness.waitFor(() => !harness.getText().includes("Explain codes"));
			expect(["Reject codes", "Offer a code"].filter((title) => isSelected(harness, title))).toHaveLength(1);
		});
	});

	const startMove = async (harness: HeadlessHarness) => {
		harness.typeText("m");
		await harness.waitFor(() => harness.getText().includes("MOVE MODE"));
	};
	const confirmMove = async (harness: HeadlessHarness) => {
		harness.press("enter");
		await harness.waitFor(() => !harness.getText().includes("MOVE MODE"));
	};
	const loadTasks = async () => {
		const tasks = await core.filesystem.listTasks();
		return new Map(tasks.map((task) => [task.title, task]));
	};

	it("moves a task with the keys into the next open lane and saves its status and milestone", async () => {
		await withBoard(true, async (harness) => {
			for (const lane of ["Coupons", "Completed milestones", "Launch"]) {
				const { x, y } = findText(harness, lane);
				harness.click(x, y);
				await harness.waitFor(() => isSelected(harness, lane));
			}
			harness.typeText(HOME + DOWN);
			await harness.waitFor(() => isSelected(harness, "Clean up logs"));
			await startMove(harness);
			// Coupons is folded, so the next lane is Speed. The lane without a milestone stays, although it is empty now.
			harness.typeText(DOWN);
			await waitForLanes(harness, [
				"▾ No milestone 1 0%",
				"▸ Coupons 3 33%",
				"▾ Speed {fast} 🚀 1 0%",
				"► Clean up logs Allow {bold} text",
				"▾ Completed milestones 1",
				"▾ Launch 1 100%",
				"Open the shop",
			]);
			harness.typeText(RIGHT + DOWN);
			await waitForLanes(harness, [
				"▾ No milestone 1 0%",
				"▸ Coupons 3 33%",
				"▾ Speed {fast} 🚀 1 0%",
				"Allow {bold} text",
				"► Clean up logs",
				"▾ Completed milestones 1",
				"▾ Launch 1 100%",
				"Open the shop",
			]);
			// Launch is the last lane, so the second Down does nothing.
			harness.typeText(DOWN + DOWN);
			await harness.waitFor(() => readLanes(harness).at(-1) === "► Clean up logs Open the shop");
			expect((await loadTasks()).get("Clean up logs")).toMatchObject({ status: "To Do", milestone: undefined });

			await confirmMove(harness);
			// The milestone has open work again, so its lane leaves the completed group.
			await waitForLanes(harness, [
				"▸ Coupons 3 33%",
				"▾ Launch 2 50%",
				"Clean up logs Open the shop",
				"▾ Speed {fast} 🚀 1 0%",
				"Allow {bold} text",
			]);
			expect(isSelected(harness, "Clean up logs")).toBe(true);
			expect((await loadTasks()).get("Clean up logs")).toMatchObject({ status: "In Progress", milestone: "m-1" });

			// The first place of the same column again, so only the lane differs.
			await startMove(harness);
			harness.typeText(DOWN);
			await confirmMove(harness);
			expect((await loadTasks()).get("Clean up logs")).toMatchObject({ status: "In Progress", milestone: "m-2" });
		});
	});

	it("clears the milestone of a task from another lane, but keeps the archived one of a task selected with it", async () => {
		const SHIFT_UP = "\x1b[1;2A";
		const fair = await core.createMilestone("Fair");
		await core.createTaskFromInput({ title: "Print flyers", status: "To Do", milestone: "Fair" });
		await core.archiveMilestone(fair.id, false);
		await withBoard(true, async (harness) => {
			harness.typeText(DOWN + DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Reject codes"));
			await startMove(harness);
			// To the end of the lane above, where Print flyers is the task next to it.
			harness.typeText(UP);
			await harness.waitFor(() => readLanes(harness)[3] === "► Reject codes");
			harness.typeText(`${SHIFT_UP}M`);
			await harness.waitFor(() => harness.getText().includes("► TASK-7"));
			// The first Up ends the selection, the second one takes both tasks above Clean up logs.
			harness.typeText(UP + UP);
			await waitForLanes(harness, [
				"▾ No milestone 2 0%",
				"► Reject codes",
				"► Print flyers",
				"Clean up logs",
				"▾ Coupons 3 33%",
				"Explain codes Offer a code",
				"▾ Speed {fast} 🚀 1 0%",
				"Allow {bold} text",
				"▸ Completed milestones 1",
			]);
			await confirmMove(harness);
			await waitForLanes(harness, [
				"▾ No milestone 3 0%",
				"Reject codes",
				"Print flyers",
				"Clean up logs",
				"▾ Coupons 2 50%",
				"Explain codes Offer a code",
				"▾ Speed {fast} 🚀 1 0%",
				"Allow {bold} text",
				"▸ Completed milestones 1",
			]);
			const tasks = await loadTasks();
			expect(tasks.get("Reject codes")?.milestone).toBeUndefined();
			expect(tasks.get("Print flyers")?.milestone).toBe(fair.id);
			expect(Number(tasks.get("Print flyers")?.ordinal)).toBeLessThan(Number(tasks.get("Clean up logs")?.ordinal));
		});
	});

	it("moves tasks of several lanes as one block and writes nothing for a move that ends where it began", async () => {
		const SHIFT_DOWN = "\x1b[1;2B";
		await withBoard(true, async (harness) => {
			const [lanesBefore, tasksBefore] = [readLanes(harness), await loadTasks()];
			await startMove(harness);
			harness.typeText(`${DOWN}M`);
			await harness.waitFor(() => harness.getText().includes("► TASK-1"));
			harness.press("escape");
			await waitForLanes(harness, lanesBefore);
			expect(isSelected(harness, "Clean up logs")).toBe(true);

			harness.typeText(DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Reject codes"));
			await startMove(harness);
			harness.typeText(DOWN + UP);
			await confirmMove(harness);
			await startMove(harness);
			harness.typeText(`${SHIFT_DOWN}M`);
			await harness.waitFor(() => harness.getText().includes("► TASK-2"));
			// The first Enter ends the selection, the second one confirms.
			harness.press("enter");
			await confirmMove(harness);
			expect(readLanes(harness)).toEqual(lanesBefore);
			expect(await loadTasks()).toEqual(tasksBefore);

			await startMove(harness);
			harness.typeText(UP);
			await harness.waitFor(() => readLanes(harness)[2] === "► Reject codes");
			harness.typeText(DOWN + SHIFT_DOWN);
			await harness.waitFor(() => isSelected(harness, "Explain codes"));
			harness.typeText("M");
			// The first Up ends the selection, the second one takes both tasks to the lane above.
			harness.typeText(UP + UP);
			await harness.waitFor(() => readLanes(harness)[3] === "► Explain codes");
			harness.typeText(`${UP}M`);
			await waitForLanes(harness, [
				"▾ No milestone 1 0%",
				"► Reject codes",
				"► Explain codes",
				"► Clean up logs",
				"▾ Coupons 3 33%",
				"Offer a code",
				"▾ Speed {fast} 🚀 1 0%",
				"Allow {bold} text",
				"▸ Completed milestones 1",
			]);
			harness.typeText(DOWN + DOWN);
			await harness.waitFor(() => readLanes(harness).includes("► Reject codes Allow {bold} text"));
			await confirmMove(harness);
			await waitForLanes(harness, [
				"▾ Coupons 1 100%",
				"Offer a code",
				"▾ Speed {fast} 🚀 4 0%",
				"Reject codes Allow {bold} text",
				"Explain codes",
				"Clean up logs",
				"▸ Completed milestones 1",
			]);
			const tasks = await loadTasks();
			for (const title of ["Reject codes", "Explain codes", "Clean up logs"]) {
				expect(tasks.get(title)).toMatchObject({ status: "To Do", milestone: "m-2" });
			}
		});
	});

	it("moves a task with the mouse and does not fold a lane during the move", async () => {
		await withBoard(true, async (harness) => {
			const inProgress = findText(harness, "TASK-5").x;
			await startMove(harness);
			const coupons = findText(harness, "Coupons");
			harness.click(coupons.x, coupons.y);
			const explain = findText(harness, "TASK-2");
			harness.click(explain.x, explain.y);
			await waitForLanes(harness, [
				"▾ No milestone 1 0%",
				"▾ Coupons 3 33%",
				"Reject codes Offer a code",
				"► Clean up logs",
				"Explain codes",
				"▾ Speed {fast} 🚀 1 0%",
				"Allow {bold} text",
				"▸ Completed milestones 1",
			]);
			// The lane it came from has an empty row for it.
			const { x, y } = findText(harness, "No milestone");
			harness.click(x, y + 1);
			await harness.waitFor(() => readLanes(harness)[1] === "► Clean up logs");
			harness.click(inProgress, findText(harness, "TASK-2").y);
			await harness.waitFor(() => readLanes(harness).includes("Reject codes ► Clean up logs Offer a code"));
			harness.wheel(inProgress, coupons.y, "down");
			await harness.waitFor(() => readLanes(harness).includes("► Clean up logs"));
			expect((await loadTasks()).get("Clean up logs")).toMatchObject({ status: "To Do", milestone: undefined });

			const moving = findText(harness, "► TASK-6");
			harness.click(moving.x, moving.y);
			await harness.waitFor(() => !harness.getText().includes("MOVE MODE"));
			expect((await loadTasks()).get("Clean up logs")).toMatchObject({ status: "In Progress", milestone: "m-2" });
		});
	});

	it("shows the name of the lane when a task moves up to its first place on a small screen", async () => {
		await withBoard(
			true,
			async (harness) => {
				harness.typeText(END + UP);
				await harness.waitFor(() => isSelected(harness, "Allow {bold} text"));
				expect(harness.getText()).not.toContain("No milestone");
				await startMove(harness);
				harness.typeText(UP + UP);
				await waitForLanes(harness, [
					"▾ No milestone 1 0%",
					"Clean up logs ► Allow {bold} text",
					"▾ Coupons 3 33%",
					"Reject codes Offer a code",
					"Explain codes",
				]);
			},
			12,
		);
	});

	it("ends a move when changed files take its lane off the board", async () => {
		await withBoard(true, async (harness) => {
			await startMove(harness);
			harness.typeText(DOWN);
			await harness.waitFor(() => readLanes(harness).includes("► Clean up logs Offer a code"));
			for (const id of ["TASK-1", "TASK-2", "TASK-3"]) await core.archiveTask(id, false);
			await harness.waitFor(() => harness.getText().includes("Move cancelled"));
			expect(readLanes(harness).slice(0, 2)).toEqual(["▾ No milestone 1 0%", "Clean up logs"]);
			expect(isSelected(harness, "Clean up logs")).toBe(true);
		});
	});
});

describe("The Kanban of a workspace shows the tasks of all projects on one board", () => {
	let testDir: string;
	let shop: Core;
	let billing: Core;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-app-shell-workspace-board-"));
		// The workspace has no tasks of its own, so its status "Frozen" must not become a column.
		await createProjectWithStatuses(testDir, "Apollo Studio", ["To Do", "Frozen", "Done"]);
		shop = await createProjectWithStatuses(join(testDir, "shop"), "Shop Web", [
			"To Do",
			"In Progress",
			"Review",
			"Done",
		]);
		billing = await createProjectWithStatuses(join(testDir, "billing"), "Billing", [
			"Backlog",
			"To Do",
			"In Progress",
			"Published",
		]);
		await addConfiguredSubprojects(testDir, ["./shop", "./billing"]);
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	/** Both projects have a TASK-1, TASK-2 and TASK-3. */
	const createTasks = async () => {
		await shop.createTaskFromInput({ title: "Show discount", status: "In Progress" });
		await shop.createTaskFromInput({ title: "Print receipt", status: "Done", ordinal: 2 });
		await shop.createTaskFromInput({ title: "Keep the cart", status: "Done", ordinal: 1 });
		await shop.createTaskFromInput({ title: "Pack parcels", status: "In Progress" });
		await billing.createTaskFromInput({ title: "Refund order", status: "In Progress" });
		await billing.createTaskFromInput({ title: "Compare prices", status: "To Do" });
		await billing.createTaskFromInput({ title: "Send invoice", status: "Backlog" });
	};

	const openBoard = async (cols: number, rows: number) => {
		const harness = createHeadlessHarness(cols, rows);
		const shell = runBacklogTuiShell({
			core: new Core(testDir),
			workspaceRoot: testDir,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});
		await harness.waitFor(() => harness.isTopTabActive("[1]Overview") && harness.getText().includes("Billing"));
		harness.typeText("2");
		await harness.waitFor(() => harness.isTopTabActive("[2]Kanban") && harness.getText().includes("TASK-"));
		return { harness, shell };
	};

	/** The title of each column on the screen, then its rows without the line behind a project name. */
	const readColumns = (harness: HeadlessHarness): string[][] => {
		const lines = harness.getLines();
		const top = lines.findIndex((line) => line.includes("╮╭"));
		const titles = (lines[top] ?? "").split("╮╭").map((title) => title.replace(/[╭╮─]/g, "").trim());
		const rows = lines.slice(top + 1).filter((line) => line.includes("││"));
		return titles.map((title, column) => {
			const cells = rows.map((row) => (row.split("││")[column] ?? "").replace(/[│─]/g, "").trim());
			return [title, ...cells.filter(Boolean)];
		});
	};

	const readTitles = (harness: HeadlessHarness) => readColumns(harness).map(([title]) => title);

	it("orders a column by due date across projects and keeps the selected project and task", async () => {
		await shop.createTaskFromInput({ title: "First", status: "In Progress", dueDate: "2027-01-01" });
		await shop.createTaskFromInput({ title: "Undated", status: "In Progress" });
		await billing.createTaskFromInput({ title: "Second", status: "In Progress", dueDate: "2027-01-02" });
		const { harness, shell } = await openBoard(200, 38);
		try {
			harness.typeText(DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Second"));
			harness.typeText("z");
			await harness.waitFor(() => harness.getText().includes("Due date, earliest first"));
			harness.typeText("jj");
			harness.press("enter");
			await harness.waitFor(() => !harness.getText().includes("Default order"));
			expect(readColumns(harness)[2]?.slice(1)).toEqual([
				"Shop Web",
				"TASK-1 First",
				"(due 2027-01-01)",
				"Billing",
				"TASK-1 Second",
				"(due 2027-01-02)",
				"Shop Web",
				"TASK-2 Undated",
			]);
			expect(isSelected(harness, "Second")).toBe(true);
			harness.typeText("q");
			await shell;
		} finally {
			harness.destroy();
		}
	});

	it("puts the tasks of each project under its name in the columns of all projects", async () => {
		await createTasks();
		const { harness, shell } = await openBoard(200, 38);
		try {
			expect(readColumns(harness)).toEqual([
				["○ Backlog/To Do (1)", "Billing", "TASK-3 Send invoice"],
				["○ To Do (1)", "Billing", "TASK-2 Compare prices"],
				[
					"◒ In Progress (3)",
					"Shop Web",
					"TASK-1 Show discount",
					"TASK-4 Pack parcels",
					"Billing",
					"TASK-1 Refund order",
				],
				["◆ Review (0)"],
				["✔ Done/Published (2)", "Shop Web", "TASK-3 Keep the cart", "TASK-2 Print receipt"],
			]);
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("skips project names with the keys and the mouse and opens the task in its own project", async () => {
		await createTasks();
		const openWithEnter = async (harness: HeadlessHarness) => {
			expect(isSelected(harness, "Send invoice")).toBe(true);
			harness.typeText(RIGHT + RIGHT);
			await harness.waitFor(() => isSelected(harness, "Show discount"));
			harness.typeText(DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Refund order"));
			harness.typeText(UP);
			await harness.waitFor(() => isSelected(harness, "Pack parcels"));
			harness.typeText(DOWN);
			await harness.waitFor(() => isSelected(harness, "Refund order"));
			harness.press("enter");
		};
		const openWithClick = async (harness: HeadlessHarness) => {
			const { x, y } = findText(harness, "Show discount");
			// The name of the project stands right above the first card.
			harness.click(x, y - 1);
			await harness.waitFor(() => isSelected(harness, "Show discount"));
			expect(harness.isTopTabActive("[2]Kanban")).toBe(true);
			// One step of the wheel is two rows, which is the name of the next project here.
			harness.wheel(x, y, "down");
			await harness.waitFor(() => isSelected(harness, "Refund order"));
			harness.click(x, y);
		};
		for (const { open, project, title } of [
			{ open: openWithEnter, project: "Billing (billing)", title: "Refund order" },
			{ open: openWithClick, project: "Shop Web (shop)", title: "Show discount" },
		]) {
			const { harness, shell } = await openBoard(148, 38);
			try {
				await open(harness);
				await harness.waitFor(() => harness.isTopTabActive("[3]Tasks") && harness.getText().includes("[E]Edit"));
				expect(harness.getLine(0)).toContain(project);
				expect(harness.getText()).toContain(`TASK-1 - ${title}`);
			} finally {
				harness.typeText("q");
				await shell;
				harness.destroy();
			}
		}
	});

	it("keeps the columns while a search or U shows only some of the tasks", async () => {
		await createTasks();
		await shop.updateTaskFromInput(
			"TASK-1",
			{ askQuestion: { body: "Before or after tax?", author: "@agent" } },
			false,
			{ includeCrossBranch: false },
		);
		const { harness, shell } = await openBoard(200, 38);
		const onlyInProgress = [
			"○ Backlog/To Do (0)",
			"○ To Do (0)",
			"◒ In Progress (1)",
			"◆ Review (0)",
			"✔ Done/Published (0)",
		];
		try {
			harness.typeText("/refund");
			await harness.waitFor(() => !harness.getText().includes("Show discount"));
			expect(readTitles(harness)).toEqual(onlyInProgress);
			harness.press("escape");
			await harness.waitFor(() => isSelected(harness, "Refund order"));

			harness.typeText("/ of nothing");
			await harness.waitFor(() => !harness.getText().includes("Refund order"));
			expect(readTitles(harness)).toEqual(onlyInProgress.map((title) => title.replace("(1)", "(0)")));
			harness.typeText("\x7f".repeat("refund of nothing".length));
			await harness.waitFor(() => harness.getText().includes("Show discount"));
			harness.press("escape");

			harness.typeText("u");
			await harness.waitFor(() => !harness.getText().includes("Refund order"));
			expect(readTitles(harness)).toEqual(onlyInProgress);
			expect(harness.getText()).toContain("?1 Show discount");
			expect(harness.getText()).toContain("[U]1 waiting for you");
		} finally {
			harness.press("escape");
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("starts empty, shows new tasks and keeps the selected task while other tasks change", async () => {
		const harness = createHeadlessHarness(148, 38);
		const shell = runBacklogTuiShell({
			core: new Core(testDir),
			workspaceRoot: testDir,
			initialTab: "statistics",
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			await harness.waitFor(() => harness.isTopTabActive("[8]Statistics"));
			harness.typeText("2");
			await harness.waitFor(() => harness.getText().includes("No tasks in this workspace yet"));
			await billing.createTaskFromInput({ title: "Refund order", status: "In Progress" });
			await billing.createTaskFromInput({ title: "Compare prices", status: "In Progress" });
			await harness.waitFor(() => isSelected(harness, "Refund order"));

			// The same task ID in the project above it.
			await shop.createTaskFromInput({ title: "Show discount", status: "In Progress" });
			await harness.waitFor(() => harness.getText().includes("Show discount"));
			expect(isSelected(harness, "Refund order")).toBe(true);

			await billing.updateTaskFromInput("TASK-1", { status: "Published" }, false);
			await harness.waitFor(() => readTitles(harness).includes("✔ Done/Published (1)"));
			expect(isSelected(harness, "Refund order")).toBe(true);

			await billing.archiveTask("TASK-1", false);
			await harness.waitFor(() => !harness.getText().includes("Refund order"));
			expect(isSelected(harness, "Show discount")).toBe(true);
		} finally {
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});

	it("scrolls to the selected task and says which columns it shows when not all of them fit", async () => {
		await createTasks();
		const config = await billing.fs.loadConfig();
		if (!config) throw new Error("Missing test config");
		const lastStatus = "Published to all customers";
		await billing.fs.saveConfig({ ...config, statuses: ["Backlog", "To Do", "In Progress", lastStatus] });
		const { harness, shell } = await openBoard(80, 17);
		try {
			expect(readTitles(harness)).toEqual(["○ Backlog/To Do (1)", "○ To Do (1)", "◒ In Progress (3)"]);
			expect(harness.getText()).toContain("Columns 1-3 of 5");

			harness.typeText(RIGHT.repeat(4));
			await harness.waitFor(() => harness.getText().includes("Columns 3-5 of 5"));
			expect(readTitles(harness)).toEqual(["◒ In Progress (3)", "◆ Review (0)", "✔ Done/Published t… (2)"]);
			expect(isSelected(harness, "Keep the cart")).toBe(true);

			// The first two columns come back only when one of them is selected.
			harness.typeText(LEFT + LEFT);
			await harness.waitFor(() => isSelected(harness, "Show discount"));
			expect(harness.getText()).toContain("Columns 3-5 of 5");

			// Three rows fit into a column. The name of the project comes back together with its first task.
			harness.typeText(END);
			await harness.waitFor(() => isSelected(harness, "Refund order"));
			expect(readColumns(harness)[0]).not.toContain("Shop Web");
			harness.typeText(HOME);
			await harness.waitFor(() => isSelected(harness, "Show discount"));
			expect(readColumns(harness)[0]).toContain("Shop Web");

			harness.typeText(LEFT);
			await harness.waitFor(() => harness.getText().includes("Columns 2-4 of 5"));
			expect(isSelected(harness, "Compare prices")).toBe(true);
			harness.typeText(RIGHT);
			await harness.waitFor(() => isSelected(harness, "Show discount"));
			// A live update leaves the columns where they are.
			await shop.createTaskFromInput({ title: "Weigh parcels", status: "Review" });
			await harness.waitFor(() => harness.getText().includes("Weigh parcels"));
			expect(harness.getText()).toContain("Columns 2-4 of 5");
		} finally {
			harness.typeText(CTRL_C);
			await shell;
			harness.destroy();
		}
	});

	it("shows the other projects without printing over the screen when one project cannot be read", async () => {
		await createTasks();
		await rm(join(testDir, "shop"), { recursive: true });
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const { harness, shell } = await openBoard(148, 38);
		try {
			expect(harness.getText()).toContain("Refund order");
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
			harness.typeText("q");
			await shell;
			harness.destroy();
		}
	});
});

describe("The Kanban of a workspace groups and filters the tasks of all projects by milestone", () => {
	/**
	 * The milestone Launch of the workspace is linked to Shop Web and Billing. Both projects also have a milestone
	 * Redesign, and these two are not linked.
	 */
	let testDir: string;
	let studio: Core;
	let shop: Core;
	let billing: Core;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-app-shell-workspace-lanes-"));
		studio = await createProjectWithStatuses(testDir, "Apollo Studio", ["To Do", "In Progress", "Done"]);
		shop = await createProjectWithStatuses(join(testDir, "shop"), "Shop Web", ["To Do", "In Progress", "Done"]);
		billing = await createProjectWithStatuses(join(testDir, "billing"), "Billing", [
			"To Do",
			"In Progress",
			"Published",
		]);
		await addConfiguredSubprojects(testDir, ["./shop", "./billing"]);
		await new MilestoneHandlers(studio).addMilestone({ name: "Launch", linkProjects: ["shop", "billing"] });
		await shop.createMilestone("Redesign");
		await billing.createMilestone("Redesign");
		await billing.createMilestone("Old {fast} invoices");
		// Both projects have a TASK-1, TASK-2 and TASK-3.
		await shop.createTaskFromInput({ title: "Show discount", status: "In Progress", milestone: "Launch" });
		await shop.createTaskFromInput({ title: "Draw icons", status: "To Do", milestone: "Redesign" });
		await shop.createTaskFromInput({ title: "Clean up logs", status: "To Do" });
		await billing.createTaskFromInput({ title: "Refund order", status: "To Do", milestone: "Launch" });
		await billing.createTaskFromInput({ title: "Send invoice", status: "Published", milestone: "Launch" });
		await billing.createTaskFromInput({ title: "Restyle invoice", status: "To Do", milestone: "Redesign" });
		await billing.createTaskFromInput({
			title: "Print receipts",
			status: "Published",
			milestone: "Old {fast} invoices",
		});
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	const withBoard = async (milestoneMode: boolean, run: (harness: HeadlessHarness) => Promise<void>, cols = 148) => {
		const harness = createHeadlessHarness(cols, 38);
		const shell = runBacklogTuiShell({
			core: new Core(testDir),
			workspaceRoot: testDir,
			initialTab: "kanban",
			milestoneMode,
			screen: harness.screen,
			exitOnQuit: false,
		});
		try {
			await harness.waitFor(() => harness.getText().includes("Clean up logs"));
			await run(harness);
			// Not in finally: Ctrl+C does not quit while a popup is open, so after a failed step the shell would never end.
			harness.typeText(CTRL_C);
			await shell;
		} finally {
			harness.destroy();
		}
	};

	/** The choices of the open list, each with the line of the screen where it stands. */
	const readMilestoneList = (harness: HeadlessHarness) => {
		// The title of the popup starts one column to the right of the choices.
		const { x, y } = findText(harness, " Milestone Filter");
		return harness.getLines().flatMap((line, row) => {
			const label = line.slice(x).split("│")[0]?.trim() ?? "";
			return row > y && label && !/[─\]]/.test(label) ? [{ label, x, y: row }] : [];
		});
	};
	const waitForMilestoneList = (harness: HeadlessHarness) =>
		harness.waitFor(() => harness.getText().includes("Milestone Filter"));
	const chooseMilestone = async (harness: HeadlessHarness, label: string) => {
		const choice = readMilestoneList(harness).find((candidate) => candidate.label === label);
		if (!choice) throw new Error(`The list has no ${label}`);
		harness.click(choice.x, choice.y);
		await harness.waitFor(() => !harness.getText().includes("Milestone Filter"));
	};

	it("shows with G a lane for every milestone that is not linked to another one, also on the next Kanban", async () => {
		await withBoard(false, async (harness) => {
			harness.typeText(RIGHT);
			await harness.waitFor(() => isSelected(harness, "Show discount"));
			harness.typeText("g");
			await waitForLanes(harness, [
				"▾ No milestone 1 0%",
				"Shop Web",
				"Clean up logs",
				"▾ Launch 3 33%",
				"Billing Shop Web Billing",
				"Refund order Show discount Send invoice",
				"▾ Redesign · Shop Web 1 0%",
				"Shop Web",
				"Draw icons",
				"▾ Redesign · Billing 1 0%",
				"Billing",
				"Restyle invoice",
				"▸ Completed milestones 1",
			]);
			expect(isSelected(harness, "Show discount")).toBe(true);

			// Down passes the name of the project. The next lane has nothing in the middle column.
			harness.typeText(DOWN + DOWN);
			await harness.waitFor(() => isSelected(harness, "Draw icons"));
			harness.typeText(UP);
			await harness.waitFor(() => isSelected(harness, "Redesign · Shop Web"));
			harness.press("enter");
			await harness.waitFor(() => !harness.getText().includes("Draw icons"));
			expect(isSelected(harness, "Redesign · Shop Web")).toBe(true);
			clickText(harness, "Completed milestones");
			await harness.waitFor(() => harness.getText().includes("▸ Old {fast} invoices · Billing"));

			clickText(harness, "Refund order");
			await harness.waitFor(() => harness.isTopTabActive("[3]Tasks") && harness.getText().includes("[E]Edit"));
			expect(harness.getText()).toContain("TASK-1 - Refund order");
			harness.typeText("2");
			await harness.waitFor(() => harness.getText().includes("▾ Launch  2"));
		});
	});

	it("shows only the tasks that the chosen milestone counts, with and without lanes", async () => {
		await withBoard(false, async (harness) => {
			harness.typeText("i");
			await waitForMilestoneList(harness);
			expect(readMilestoneList(harness).map(({ label }) => label)).toEqual([
				"All",
				"No milestone",
				"Launch",
				"Redesign · Shop Web",
				"Redesign · Billing",
				"Old {fast} invoices · Billing",
			]);
			await chooseMilestone(harness, "Redesign · Billing");
			// The columns stay, also those without a match.
			await harness.waitFor(() => /To Do \(1\).*In Progress \(0\).*Done\/Published \(0\)/.test(harness.getText()));
			expect(harness.getText()).toContain("Milestone: Redesign ▼");
			expect(harness.getText()).toContain("Restyle invoice");

			harness.press("escape");
			await harness.waitFor(() => isSelected(harness, "Restyle invoice"));
			harness.typeText("g");
			await waitForLanes(harness, ["▾ Redesign · Billing 1 0%", "Billing", "Restyle invoice"]);

			// The lane of a completed milestone opens directly.
			clickText(harness, "Milestone:");
			await waitForMilestoneList(harness);
			await chooseMilestone(harness, "Old {fast} invoices · Billing");
			await waitForLanes(harness, ["▾ Old {fast} invoices · Billing 1 100%", "Billing", "Print receipts"]);
			expect(harness.getText()).toContain("Milestone: Old {fast}… ▼");

			// The filter works together with the search.
			harness.typeText("i");
			await waitForMilestoneList(harness);
			await chooseMilestone(harness, "Launch");
			harness.typeText("/invoice");
			await waitForLanes(harness, ["▾ Launch 1 33%", "Billing", "Send invoice"]);
			harness.typeText("\x7f".repeat("invoice".length));
			await harness.waitFor(() => harness.getText().includes("▾ Launch  3"));
			harness.press("escape");
			harness.typeText("i");
			await waitForMilestoneList(harness);
			await chooseMilestone(harness, "No milestone");
			await waitForLanes(harness, ["▾ No milestone 1 0%", "Shop Web", "Clean up logs"]);
		});
	});

	it("shows the columns around the selected task when not all of them fit", async () => {
		await shop.updateTaskFromInput("TASK-3", { status: "In Progress" }, false);
		const showTwoColumns = async (harness: HeadlessHarness) => {
			// The first task is in the second column, and the first column fits beside it.
			await harness.waitFor(() => isSelected(harness, "Clean up logs"));
			expect(harness.getText()).toContain("Columns 1-2 of 3");

			harness.typeText(RIGHT);
			await harness.waitFor(() => isSelected(harness, "Send invoice"));
			expect(harness.getText()).toContain("Columns 2-3 of 3");

			clickText(harness, "Show discount");
			await harness.waitFor(() => harness.getText().includes("TASK-1 - Show discount"));
		};
		await withBoard(true, showTwoColumns, 70);
	});

	it("keeps the selected task in its lane, the folds and the open list while files change", async () => {
		// With colors, the board stays visible behind the open list.
		useColorTerminal("dark");
		// Two milestones of the workspace count this task of the shop now, so it is in two lanes.
		const launch = await studio.fs.loadMilestone("m-0");
		const shopLink = launch?.projectMilestones?.find((link) => link.startsWith("shop::"));
		if (!shopLink) throw new Error("Missing shop milestone link");
		const season = await studio.createMilestone("Season", undefined, undefined, [shopLink]);
		await withBoard(true, async (harness) => {
			clickText(harness, "No milestone");
			await harness.waitFor(() => harness.getText().includes("▸ No milestone"));
			clickText(harness, "Season");
			await harness.waitFor(() => harness.getText().includes("▸ Season"));
			harness.press("enter");
			await harness.waitFor(() => harness.getText().includes("▾ Season"));
			harness.typeText(DOWN);
			const isSelectedInSeason = () => {
				const row = findText(harness, "▾ Season").y + 2;
				const column = harness.getLine(row).indexOf("Show discount");
				return column !== -1 && harness.hasCellPillBg(column, row);
			};
			await harness.waitFor(isSelectedInSeason);

			await shop.updateTaskFromInput("TASK-1", { status: "Done" }, false);
			await harness.waitFor(() => harness.getText().includes("In Progress (0)"));
			expect(isSelectedInSeason()).toBe(true);
			expect(harness.getText()).toContain("▸ No milestone");

			harness.typeText("i");
			await waitForMilestoneList(harness);
			await new MilestoneHandlers(studio).unlinkMilestone({ name: "Launch", projects: ["billing"] });
			await harness.waitFor(() => harness.getText().includes("▾ Launch · Billing"));
			expect(readMilestoneList(harness).map(({ label }) => label)).not.toContain("Launch · Billing");
			await chooseMilestone(harness, "Season");
			await waitForLanes(harness, [
				"▾ Launch 1 100%",
				"Shop Web",
				"Show discount",
				"▾ Season 1 100%",
				"Shop Web",
				"Show discount",
			]);

			await studio.archiveMilestone(season.id, false);
			await harness.waitFor(() => harness.getText().includes("Milestone: All ▼"));
		});
	});
});

describe("The Milestones tab of a workspace shows and changes the milestones of all projects", () => {
	/**
	 * The workspace has the projects Shop and Billing, and Shop is a workspace with the project Pay. The milestone
	 * Release 1.0 of the workspace is linked to Billing and Shop, and the one of Shop is linked to Pay.
	 */
	let testDir: string;
	let studio: Core;
	let shop: Core;
	let pay: Core;
	let billing: Core;

	const createProject = async (root: string, name: string) => {
		await mkdir(root, { recursive: true });
		const core = new Core(root);
		await initializeFilesystemTestProject(core, name);
		return core;
	};

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-app-shell-workspace-milestones-"));
		studio = await createProject(testDir, "Apollo Studio");
		shop = await createProject(join(testDir, "shop"), "Shop");
		pay = await createProject(join(testDir, "shop", "pay"), "Pay");
		billing = await createProject(join(testDir, "billing"), "Billing");
		await addConfiguredSubprojects(join(testDir, "shop"), ["./pay"]);
		await addConfiguredSubprojects(testDir, ["./billing", "./shop"]);
		await new MilestoneHandlers(shop).addMilestone({ name: "Release 1.0", linkProjects: ["pay"] });
		await new MilestoneHandlers(studio).addMilestone({ name: "Release 1.0", linkProjects: ["billing", "shop"] });
		await new MilestoneHandlers(billing).addMilestone({ name: "Redesign" });
		// Every task is TASK-1 of its project.
		await shop.createTaskFromInput({ title: "Show discount", milestone: "Release 1.0", status: "Done" });
		await pay.createTaskFromInput({ title: "Take cards", milestone: "Release 1.0" });
		await billing.createTaskFromInput({ title: "Send invoice", milestone: "Release 1.0" });
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	const openMilestones = async (cols = 148, rows = 38) => {
		const harness = createHeadlessHarness(cols, rows);
		const shell = runBacklogTuiShell({
			core: new Core(testDir),
			workspaceRoot: testDir,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});
		await harness.waitFor(() => harness.isTopTabActive("[1]Overview") && harness.getText().includes("Billing"));
		harness.typeText("4");
		await harness.waitFor(() => harness.getText().includes("Milestones ("));
		const close = async () => {
			harness.typeText("q");
			await shell;
			harness.destroy();
		};
		return { harness, close };
	};

	/** The rows of one pane without progress bars and lines, below the strip with the filters or actions. */
	const readPane = (harness: HeadlessHarness, pane: "milestones" | "details"): string[] => {
		const rows = harness.getLines().filter((line) => line.includes("││"));
		const texts = rows.map((row) => (row.split("││")[pane === "milestones" ? 0 : 1] ?? "").replace(/[│─░█-▏]/g, ""));
		return texts
			.slice(1)
			.map((text) => text.trim())
			.filter(Boolean);
	};
	const readActions = (harness: HeadlessHarness) =>
		harness
			.getLine(2)
			.split("││")[1]
			?.match(/\[\w\]\w+/g);

	const answer = async (harness: HeadlessHarness, question: string, text = "") => {
		await harness.waitFor(() => harness.getText().includes(question));
		harness.typeText(text);
		harness.press("enter");
		await harness.waitFor(() => !harness.getText().includes(question));
	};

	const linksOf = async (id: string) => (await studio.fs.loadMilestone(id))?.projectMilestones;

	it("lists linked milestones on every level and opens a counted task in its project", async () => {
		const openWithEnter = async (harness: HeadlessHarness) => {
			harness.typeText(RIGHT);
			// The first row is the name of a project, which cannot be selected.
			await harness.waitFor(() => isSelected(harness, "Send invoice"));
			harness.typeText(DOWN);
			await harness.waitFor(() => isSelected(harness, "Show discount"));
			harness.press("enter");
		};
		const openWithClick = async (harness: HeadlessHarness) => {
			const row = findText(harness, "Release 1.0 · Shop / Pay");
			harness.click(row.x, row.y);
			await harness.waitFor(() => !harness.getText().includes("Show discount"));
			expect(readPane(harness, "details")).toEqual([
				"m-0 · Release 1.0",
				"Shop / Pay",
				"0% (0/1 done)",
				"Shop / Pay",
				"○ TASK-1 - Take cards [To Do]",
			]);
			const task = findText(harness, "Take cards");
			harness.click(task.x, task.y);
		};
		for (const { open, project, title } of [
			{ open: openWithEnter, project: "Shop (shop)", title: "Show discount" },
			{ open: openWithClick, project: "Pay (pay)", title: "Take cards" },
		]) {
			const { harness, close } = await openMilestones();
			try {
				expect(readPane(harness, "milestones")).toEqual([
					"Release 1.0 (1/3)",
					"Release 1.0 · Billing (0/1)",
					"Release 1.0 · Shop (1/2)",
					"Release 1.0 · Shop / Pay (0/1)",
					"Redesign · Billing (0/0)",
				]);
				expect(readPane(harness, "details")).toEqual([
					"m-0 · Release 1.0",
					"Apollo Studio",
					"33% (1/3 done)",
					"Billing",
					"○ TASK-1 - Send invoice [To Do]",
					"Shop",
					"✔ TASK-1 - Show discount [Done]",
					"Shop / Pay",
					"○ TASK-1 - Take cards [To Do]",
				]);
				await open(harness);
				await harness.waitFor(() => harness.isTopTabActive("[3]Tasks") && harness.getText().includes("[E]Edit"));
				expect(harness.getLine(0)).toContain(project);
				expect(harness.getText()).toContain(`TASK-1 - ${title}`);
			} finally {
				await close();
			}
		}
	});

	it("creates a milestone with linked projects, and an edit can remove a link that is broken", async () => {
		const { harness, close } = await openMilestones(80, 24);
		try {
			harness.typeText("n");
			await answer(harness, "New Milestone", "Beta");
			await answer(harness, "Milestone Due Date (Optional)");
			await harness.waitFor(() => harness.getText().includes("Linked Projects"));
			harness.typeText(` ${DOWN}${DOWN} `);
			await harness.waitFor(
				() => harness.getText().includes("[✓] Billing") && harness.getText().includes("[✓] Shop / Pay"),
			);
			harness.press("enter");
			// The answer has one line for each project and stays open.
			await answer(harness, "Linked shop/pay: created milestone m-1.");
			const links = (await linksOf("m-1")) ?? [];
			expect(links).toEqual([
				expect.stringMatching(/^billing::m-2#[^#]+$/),
				expect.stringMatching(/^shop\/pay::m-1#[^#]+$/),
			]);

			await billing.archiveMilestone("m-2", false);
			await rm(join(testDir, "billing", "backlog", "archive", "milestones"), { recursive: true });
			await harness.waitFor(() => harness.getText().includes("Billing m-2 · "));
			const beta = findText(harness, "Beta (0/0)");
			harness.click(beta.x, beta.y);
			await harness.waitFor(() => isSelected(harness, "Beta (0/0)"));

			const editUntilProjects = async () => {
				harness.typeText("e");
				await answer(harness, "Edit Milestone (Beta)");
				await answer(harness, "Edit Due Date");
				await harness.waitFor(() => harness.getText().includes("[✓] Billing"));
				expect(harness.getText()).toContain("[✓] Shop / Pay");
			};
			await editUntilProjects();
			harness.typeText(" ");
			await harness.waitFor(() => harness.getText().includes("[ ] Billing"));
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("Linked Projects"));
			expect(await linksOf("m-1")).toEqual(links);

			await editUntilProjects();
			harness.typeText(" ");
			await harness.waitFor(() => harness.getText().includes("[ ] Billing"));
			harness.press("enter");
			await harness.waitFor(() => !harness.getText().includes("Billing m-2 · "));
			expect(await linksOf("m-1")).toEqual(links.slice(1));
		} finally {
			await close();
		}
	});

	it("keeps the selected milestone and an open question while milestones of other projects come and go", async () => {
		// Without colors an open question hides the tab behind it.
		useColorTerminal("dark");
		const { harness, close } = await openMilestones();
		try {
			harness.typeText(DOWN.repeat(4));
			await harness.waitFor(() => isSelected(harness, "Redesign · Billing"));
			await new MilestoneHandlers(studio).addMilestone({ name: "Beta" });
			await harness.waitFor(() => harness.getText().includes("Beta (0/0)"));
			expect(isSelected(harness, "Redesign · Billing")).toBe(true);

			harness.typeText("n");
			await harness.waitFor(() => harness.getText().includes("New Milestone"));
			harness.typeText("Gam");
			await new MilestoneHandlers(billing).archiveMilestone({ name: "Redesign" });
			await harness.waitFor(() => !harness.getText().includes("Redesign · Billing"));
			harness.typeText("ma");
			await harness.waitFor(() => harness.getText().includes("Gamma"));
			await answer(harness, "New Milestone");
			harness.press("escape");
			await harness.waitFor(() => !harness.getText().includes("Milestone Due Date"));
			// The last row is gone, so the one above it is selected.
			expect(isSelected(harness, "Beta (0/0)")).toBe(true);
		} finally {
			await close();
		}
	});

	it("archives and restores only the milestones of the workspace itself and switches to a project with R", async () => {
		const { harness, close } = await openMilestones();
		try {
			expect(readActions(harness)).toEqual(["[N]New", "[E]Edit", "[A]Archive", "[X]Remove"]);
			harness.typeText("a");
			await answer(harness, 'Archive "Release 1.0"?');
			// The linked milestones are listed on their own again.
			await harness.waitFor(() => harness.getText().includes("Milestones (3)"));
			expect(readPane(harness, "milestones")).toEqual([
				"Release 1.0 · Billing (0/1)",
				"Redesign · Billing (0/0)",
				"Release 1.0 · Shop (1/2)",
				"Release 1.0 · Shop / Pay (0/1)",
			]);
			expect(readActions(harness)).toEqual(["[N]New"]);

			harness.typeText("vv");
			await harness.waitFor(() => harness.getText().includes("▣ Release 1.0"));
			expect(readActions(harness)).toEqual(["[N]New", "[R]Restore", "[X]Delete"]);
			harness.typeText("r");
			await harness.waitFor(() => harness.getText().includes("No archived milestones."));
			harness.typeText("v");
			await harness.waitFor(() => harness.getText().includes("Release 1.0 (1/3)"));

			harness.typeText("r");
			await harness.waitFor(() => harness.getText().includes("Switch Project"));
			harness.typeText(DOWN + DOWN);
			harness.press("enter");
			await harness.waitFor(() => harness.getLine(0).includes("Billing (billing)"));
			expect(harness.isTopTabActive("[4]Miles")).toBe(true);
			expect(harness.getText()).toContain("m-1 Redesign (0/0)");
		} finally {
			await close();
		}
	});
});
