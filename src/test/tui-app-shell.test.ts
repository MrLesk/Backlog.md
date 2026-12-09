import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { screen as createBlessedScreen } from "neo-neo-bblessed";
import { Core } from "../core/backlog.ts";
import { runBacklogTuiShell } from "../ui/app-shell.ts";
import { getTuiTheme, setTuiColorMode, tuiFg } from "../ui/theme.ts";
import type { ScreenInterface } from "../ui/tui.ts";
import { initializeFilesystemTestProject } from "./test-utils.ts";

const KEY_SEQUENCES: Record<"tab" | "S-tab" | "escape" | "enter", string> = {
	tab: "\t",
	"S-tab": "\x1b[Z",
	escape: "\x1b",
	enter: "\r",
};
interface HeadlessHarness {
	screen: ScreenInterface;
	getLine(row: number): string;
	getLines(): string[];
	getText(): string;
	press(key: "tab" | "S-tab" | "escape" | "enter"): void;
	click(x: number, y: number): void;
	waitFor(predicate: () => boolean, timeoutMs?: number): Promise<void>;
	destroy(): void;
}

function createHeadlessHarness(cols = 145, rows = 38): HeadlessHarness {
	const input = new PassThrough() as PassThrough & { isTTY?: boolean; setRawMode?: () => void };
	input.isTTY = true;
	input.setRawMode = () => {};
	const output = new PassThrough() as PassThrough & { isTTY?: boolean; columns: number; rows: number };
	output.isTTY = true;
	output.columns = cols;
	output.rows = rows;

	const rawScreen = createBlessedScreen({
		input,
		output,
		terminal: "xterm-256color",
		smartCSR: true,
		fullUnicode: true,
		forceUnicode: true,
	}) as unknown as ScreenInterface & {
		lines?: Array<Array<[number, string]>>;
		enableInput?: () => void;
		destroyed?: boolean;
	};
	rawScreen.enableInput?.();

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

	const getLines = (): string[] => Array.from({ length: rows }, (_, r) => getLine(r));
	const getText = (): string => getLines().join("\n");

	const click = (x: number, y: number): void => {
		const cx = Math.max(1, Math.floor(x) + 1);
		const cy = Math.max(1, Math.floor(y) + 1);
		input.write(Buffer.from(`\x1b[<0;${cx};${cy}M\x1b[<0;${cx};${cy}m`, "utf8"));
	};

	const press = (key: "tab" | "S-tab" | "escape" | "enter"): void => {
		input.write(Buffer.from(KEY_SEQUENCES[key], "utf8"));
	};

	const waitFor = async (predicate: () => boolean, timeoutMs = 2000): Promise<void> => {
		const deadline = Date.now() + timeoutMs;
		while (Date.now() < deadline) {
			rawScreen.render();
			if (predicate()) return;
			await Bun.sleep(15);
		}
		rawScreen.render();
		if (!predicate()) {
			throw new Error(`waitFor timed out.\nScreen:\n${getText()}`);
		}
	};

	const destroy = (): void => {
		if (!rawScreen.destroyed) rawScreen.destroy();
		input.end();
		output.end();
	};

	return { screen: rawScreen, getLine, getLines, getText, press, click, waitFor, destroy };
}

describe("Backlog TUI 2.0 9-tab shell, mouse parity, and terminal-adaptive theme", () => {
	let testDir: string;
	let core: Core;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "tui-app-shell-"));
		core = new Core(testDir);
		await initializeFilesystemTestProject(core, "Apollo Studio");
	});

	afterEach(async () => {
		setTuiColorMode("auto");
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

	it("navigates all 9 tabs via Tab, Shift+Tab, CommandPalette, and mouse clicks, and executes interactive mouse mutations", async () => {
		const taskRes = await core.createTaskFromInput({
			title: "Ship 9-tab TUI shell",
			status: "In Progress",
			priority: "high",
		});
		const draftRes = await core.createTaskFromInput({
			title: "Explore custom keybindings",
			status: "Draft",
		});
		await core.filesystem.createMilestone("v2.0 Launch", "Unified 9-tab TUI release");
		await core.updateTaskFromInput(taskRes.task.id, { milestone: "m-0" }, false, { includeCrossBranch: false });
		await core.createDocumentFromInput({
			title: "TUI Architecture",
			content: "# TUI Architecture\n\nSingle-screen 9-tab layout.",
		});
		const adr = await core.createDecisionFromInput({
			title: "Adopt neo-neo-bblessed 2.0",
			status: "proposed",
			context: "Eliminate 4,385-line patch.",
			decision: "Use native 2.0 widgets.",
			consequences: "Zero runtime dependencies.",
		});

		const harness = createHeadlessHarness(145, 38);
		const shellPromise = runBacklogTuiShell({
			core,
			initialTab: "overview",
			screen: harness.screen,
			exitOnQuit: false,
		});

		try {
			await harness.waitFor(() => harness.getLine(0).includes("[Overview]"));
			const topBar = harness.getLine(0);
			for (const label of [
				"Overview",
				"Kanban",
				"Tasks",
				"Milestones",
				"Drafts",
				"Docs",
				"Decisions",
				"Statistics",
				"Settings",
			]) {
				expect(topBar).toContain(label);
			}
			expect(harness.getText()).toContain("Ship 9-tab TUI shell");

			// Tab -> Kanban -> Tab -> Tasks -> Shift+Tab -> Kanban -> Shift+Tab -> Overview
			harness.press("tab");
			await harness.waitFor(() => harness.getLine(0).includes("[Kanban]"));
			harness.press("tab");
			await harness.waitFor(() => harness.getLine(0).includes("[Tasks]"));
			harness.press("S-tab");
			await harness.waitFor(() => harness.getLine(0).includes("[Kanban]"));
			harness.press("S-tab");
			await harness.waitFor(() => harness.getLine(0).includes("[Overview]"));

			const clickTopBarLabel = (needle: string) => {
				const line0 = harness.getLine(0);
				const col = line0.indexOf(needle);
				expect(col).toBeGreaterThan(0);
				harness.click(col + 1, 0);
			};

			// Mouse-click Milestones tab
			clickTopBarLabel("Milestones");
			await harness.waitFor(() => harness.getLine(0).includes("[Milestones]"));
			expect(harness.getText()).toContain("v2.0 Launch");

			// Mouse-click Docs tab -> MarkdownView renders document
			clickTopBarLabel("Docs");
			await harness.waitFor(() => harness.getLine(0).includes("[Docs]"));
			expect(harness.getText()).toContain("TUI Architecture");

			// Mouse-click Decisions tab -> click [C Accept] action pill in right pane
			clickTopBarLabel("Decisions");
			await harness.waitFor(() => harness.getLine(0).includes("[Decisions]"));
			expect(harness.getText()).toContain("Adopt neo-neo-bblessed 2.0");
			const acceptRow = harness.getLines().findIndex((line) => line.includes("C Accept"));
			expect(acceptRow).toBeGreaterThan(0);
			const acceptCol = harness.getLine(acceptRow).indexOf("C Accept");
			harness.click(acceptCol + 1, acceptRow);
			await harness.waitFor(() => harness.getText().includes(`Accepted ${adr.id}`));
			expect((await core.getDecision(adr.id))?.status.toLowerCase()).toBe("accepted");

			// Mouse-click Drafts tab -> click [P Promote to Task] action pill
			clickTopBarLabel("Drafts");
			await harness.waitFor(() => harness.getLine(0).includes("[Drafts]"));
			expect(harness.getText()).toContain(draftRes.task.id);
			const promoteRow = harness.getLines().findIndex((line) => line.includes("P Promote to Task"));
			expect(promoteRow).toBeGreaterThan(0);
			const promoteCol = harness.getLine(promoteRow).indexOf("P Promote to Task");
			harness.click(promoteCol + 2, promoteRow);
			await harness.waitFor(() => harness.getText().includes("Promoted"));
			expect(await core.filesystem.listDrafts()).toHaveLength(0);

			// Mouse-click Statistics tab
			clickTopBarLabel("Statistics");
			await harness.waitFor(() => harness.getLine(0).includes("[Statistics]"));
			expect(harness.getText()).toContain("Throughput & Open Scope (Braille)");

			// Mouse-click Settings tab -> single-click Hide Empty Columns toggle row
			clickTopBarLabel("Settings");
			await harness.waitFor(() => harness.getLine(0).includes("[Settings]"));
			const hideEmptyRow = harness.getLines().findIndex((line) => line.includes("Hide Empty Columns"));
			expect(hideEmptyRow).toBeGreaterThan(0);
			harness.click(6, hideEmptyRow);
			await harness.waitFor(() => harness.getText().includes("hideEmptyColumns: ON"));
			expect((await core.filesystem.loadConfig())?.hideEmptyColumns).toBe(true);

			// Mouse-click [Ctrl+P] pill in TopNav -> CommandPalette opens -> click backdrop to dismiss
			clickTopBarLabel("[Ctrl+P]");
			await harness.waitFor(() => harness.getText().includes("Command Palette"));
			harness.click(2, 5);
			await harness.waitFor(() => !harness.getText().includes("Command Palette"));

			// Re-open CommandPalette and click "Go to Overview" row with the mouse
			clickTopBarLabel("[Ctrl+P]");
			await harness.waitFor(() => harness.getText().includes("Go to Overview"));
			const overviewCmdRow = harness.getLines().findIndex((line) => line.includes("Go to Overview"));
			expect(overviewCmdRow).toBeGreaterThan(0);
			harness.click(48, overviewCmdRow);
			await harness.waitFor(() => harness.getLine(0).includes("[Overview]"));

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
});
