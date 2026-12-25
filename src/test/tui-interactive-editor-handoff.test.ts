import { describe, expect, it } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import type { BacklogConfig, Task } from "../types/index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

const CLI_PATH = process.env.TUI_TEST_CLI_PATH?.trim() || getTestCliPath();
const CLI_RUNTIME = process.env.TUI_TEST_CLI_RUNTIME?.trim() ?? "bun";
const TRANSCRIPT_DIR = join(process.cwd(), "tmp", "tui-interactive-transcripts");
const EXPECT_PATH = Bun.which("expect");
const RUN_INTERACTIVE_TUI_TESTS = process.env.RUN_INTERACTIVE_TUI_TESTS === "1";

function getSkipReason(): string | null {
	if (process.platform === "win32") {
		return "interactive PTY tests require a Unix-like environment";
	}
	if (!RUN_INTERACTIVE_TUI_TESTS) {
		return "set RUN_INTERACTIVE_TUI_TESTS=1 to enable interactive PTY tests";
	}
	if (!EXPECT_PATH) {
		return "expect is not installed";
	}
	return null;
}

const skipReason = getSkipReason();
if (skipReason) {
	console.warn(`[tui-interactive] Skipping interactive editor handoff tests: ${skipReason}`);
}
const itInteractive = skipReason ? it.skip : it;

interface InteractiveEditRunOptions {
	scenario: string;
	cliArgs: string[];
	taskTitle: string;
	readyPattern: string;
}

interface InteractiveEditRunResult {
	taskContent: string;
	transcriptPath: string;
	editorMarker: string;
	editorInputLog: string;
}

function buildSpawnCommand(cliArgs: string[]): string {
	const argsSegment = cliArgs.map((arg) => `"${arg}"`).join(" ");
	if (CLI_RUNTIME.length === 0) {
		return `spawn {${CLI_PATH}} ${argsSegment}`;
	}
	return `spawn {${CLI_RUNTIME}} {${CLI_PATH}} ${argsSegment}`;
}

function buildExecCommand(cliArgs: string[]): string {
	const command = CLI_RUNTIME.length === 0 ? [CLI_PATH, ...cliArgs] : [CLI_RUNTIME, CLI_PATH, ...cliArgs];
	return `exec ${command.map((part) => `{${part}}`).join(" ")}`;
}

async function runInteractiveEditScenario(options: InteractiveEditRunOptions): Promise<InteractiveEditRunResult> {
	const testDir = createUniqueTestDir(`test-tui-interactive-${options.scenario}`);
	await mkdir(testDir, { recursive: true });
	await mkdir(TRANSCRIPT_DIR, { recursive: true });

	const transcriptPath = join(TRANSCRIPT_DIR, `${options.scenario}-${Date.now()}.log`);
	const editorMarkerPath = join(testDir, `${options.scenario}-editor-marker.txt`);
	const editorInputPath = join(testDir, `${options.scenario}-editor-input.log`);
	const editorScriptPath = join(testDir, `${options.scenario}-editor.cjs`);
	const expectScriptPath = join(testDir, `${options.scenario}.expect`);

	await writeFile(
		editorScriptPath,
		`const { appendFileSync, createReadStream } = require("node:fs");

const taskFile = process.argv[2];
const markerFile = process.env.TUI_EDITOR_MARKER_FILE;
const keyLogFile = process.env.TUI_EDITOR_KEY_LOG_FILE;

if (markerFile) {
	appendFileSync(markerFile, "started\\n");
}
if (taskFile) {
	appendFileSync(taskFile, "\\nEdited in interactive TUI test\\n");
}

let input = process.stdin;
if (!input.isTTY) {
	try {
		input = createReadStream("/dev/tty");
	} catch {}
}
if (input.isTTY && typeof input.setRawMode === "function") {
	input.setRawMode(true);
}
input.resume();
input.on("data", (chunk) => {
	if (keyLogFile) {
		const bytes = Array.from(chunk.values());
		appendFileSync(keyLogFile, \`DATA:\${bytes.join(",")}\\n\`);
	}
	// Quit on "q" like a real editor, not on a timer: a timer races the
	// script's next key, which must reach Backlog after the editor has closed.
	if (chunk.includes("q")) {
		process.exit(0);
	}
});
process.stdout.write("__EDITOR_READY__\\n");
`,
	);

	await $`git init -b main`.cwd(testDir).quiet();

	const core = new Core(testDir);
	await initializeTestProject(core, `Interactive ${options.scenario}`);

	const config = await core.filesystem.loadConfig();
	if (!config) {
		throw new Error(`Failed to load config for scenario ${options.scenario}`);
	}

	const updatedConfig: BacklogConfig = {
		...config,
		remoteOperations: false,
		checkActiveBranches: false,
		defaultEditor: `node ${editorScriptPath}`,
	};
	await core.filesystem.saveConfig(updatedConfig);

	const task: Task = {
		id: "task-1",
		title: options.taskTitle,
		status: "To Do",
		assignee: [],
		createdDate: "2026-02-11 00:00",
		labels: [],
		dependencies: [],
		description: "TUI interactive editor test",
	};
	await core.createTask(task, false);

	await writeFile(
		expectScriptPath,
		`#!/usr/bin/expect -f
set timeout 20
log_user 0
log_file -a {${transcriptPath}}
set env(TERM) {xterm-256color}
set env(COLUMNS) {120}
set env(LINES) {40}
set env(NO_COLOR) {1}
set env(EDITOR) {node ${editorScriptPath}}
set env(TUI_EDITOR_MARKER_FILE) {${editorMarkerPath}}
set env(TUI_EDITOR_KEY_LOG_FILE) {${editorInputPath}}
${buildSpawnCommand(options.cliArgs)}
expect {
	-re {${options.readyPattern}} {}
	timeout { exit 91 }
}
sleep 0.5
send -- "E"
expect {
	-re {__EDITOR_READY__} {}
	timeout { exit 92 }
}
# Keep a checkout update in progress until after quit. Backlog must
# receive the key after the editor exits, and finish saving before exit.
if {"${options.scenario}" eq "board"} { close [open .git/index.lock {WRONLY CREAT EXCL}] }
send -- "\\033\\[A"
sleep 0.2
# The first q closes the editor. The second q quits Backlog once its save
# has finished.
send -- "q"
sleep 1.0
send -- "q"
sleep 2.0
send -- "\\003"
if {"${options.scenario}" eq "board"} {
	sleep 0.15
	file delete .git/index.lock
}
expect {
	eof {}
	timeout { exit 93 }
}
set wait_status [wait]
set exit_code [lindex $wait_status 3]
exit $exit_code
`,
	);

	const child = Bun.spawn(["expect", "-f", expectScriptPath], {
		cwd: testDir,
		stdout: "pipe",
		stderr: "pipe",
	});
	const stdoutPromise = child.stdout ? new Response(child.stdout).text() : Promise.resolve("");
	const stderrPromise = child.stderr ? new Response(child.stderr).text() : Promise.resolve("");
	const exitCode = await child.exited;
	const [stdout, stderr] = await Promise.all([stdoutPromise, stderrPromise]);
	const transcript = await Bun.file(transcriptPath)
		.text()
		.catch(() => "(no transcript captured)");

	try {
		expect([0, 130]).toContain(exitCode);
	} catch (_error) {
		throw new Error(
			`Interactive CLI run failed for ${options.scenario}.\n` +
				`Exit code: ${exitCode}\n` +
				`STDOUT:\n${stdout}\n` +
				`STDERR:\n${stderr}\n` +
				`Transcript: ${transcriptPath}\n` +
				`Transcript contents:\n${transcript}\n`,
		);
	}

	const markerContent = await readFile(editorMarkerPath, "utf8").catch(() => "");
	const editorInputLog = await readFile(editorInputPath, "utf8").catch(() => "");
	const taskContent = await core.getTaskContent("task-1");

	await safeCleanup(testDir);
	return {
		taskContent: taskContent || "",
		transcriptPath,
		editorMarker: markerContent,
		editorInputLog,
	};
}

async function runLiveRefreshScenario(): Promise<{ title: string; transcriptPath: string }> {
	const scenario = "live-refresh";
	const testDir = createUniqueTestDir(`test-tui-interactive-${scenario}`);
	await mkdir(testDir, { recursive: true });
	await mkdir(TRANSCRIPT_DIR, { recursive: true });
	const transcriptPath = join(TRANSCRIPT_DIR, `${scenario}-${Date.now()}.log`);
	const expectScriptPath = join(testDir, `${scenario}.expect`);

	await $`git init -b main`.cwd(testDir).quiet();
	const core = new Core(testDir);
	await initializeTestProject(core, "Interactive live refresh");
	const config = await core.filesystem.loadConfig();
	if (!config) throw new Error("Failed to load live refresh config");
	await core.filesystem.saveConfig({ ...config, remoteOperations: false, checkActiveBranches: false });
	await core.createTask(
		{
			id: "task-1",
			title: "before-refresh",
			status: "To Do",
			assignee: [],
			createdDate: "2026-07-14 00:00",
			labels: [],
			dependencies: [],
			description: "Compiled TUI live refresh test",
		},
		false,
	);

	await writeFile(
		expectScriptPath,
		`#!/usr/bin/expect -f
set timeout 20
log_user 0
log_file -a {${transcriptPath}}
set env(TERM) {xterm-256color}
set env(COLUMNS) {120}
set env(LINES) {40}
set env(NO_COLOR) {1}
set stty_init {rows 40 columns 120}
${buildSpawnCommand(["board"])}
expect {
	-re {before-refresh} {}
	timeout { exit 91 }
}
set mutation_code [catch {${buildExecCommand(["task", "edit", "task-1", "--title", "LIVE_REFRESHED", "--plain"])} } mutation_output]
if {$mutation_code != 0} { exit 92 }
expect {
	-re {LIVE_REFRESHED} {}
	timeout { exit 93 }
}
send -- "q"
expect eof
set wait_status [wait]
set exit_code [lindex $wait_status 3]
exit $exit_code
`,
	);

	const child = Bun.spawn(["expect", "-f", expectScriptPath], {
		cwd: testDir,
		stdout: "pipe",
		stderr: "pipe",
	});
	const stdoutPromise = child.stdout ? new Response(child.stdout).text() : Promise.resolve("");
	const stderrPromise = child.stderr ? new Response(child.stderr).text() : Promise.resolve("");
	const exitCode = await child.exited;
	const [stdout, stderr] = await Promise.all([stdoutPromise, stderrPromise]);
	const transcript = await Bun.file(transcriptPath)
		.text()
		.catch(() => "(no transcript captured)");
	const finalTask = await core.filesystem.loadTask("task-1");
	await safeCleanup(testDir);

	if (![0, 130].includes(exitCode)) {
		throw new Error(
			`Interactive CLI live refresh failed.\nExit code: ${exitCode}\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}\nTranscript: ${transcriptPath}\nTranscript contents:\n${transcript}\n`,
		);
	}
	return { title: finalTask?.title ?? "missing", transcriptPath };
}

async function runSelectedTaskRemovalScenario(): Promise<{ transcriptPath: string }> {
	const scenario = "selected-task-removal";
	const testDir = createUniqueTestDir(`test-tui-interactive-${scenario}`);
	await mkdir(testDir, { recursive: true });
	await mkdir(TRANSCRIPT_DIR, { recursive: true });
	const transcriptPath = join(TRANSCRIPT_DIR, `${scenario}-${Date.now()}.log`);
	const expectScriptPath = join(testDir, `${scenario}.expect`);

	await $`git init -b main`.cwd(testDir).quiet();
	const core = new Core(testDir);
	await initializeTestProject(core, "Interactive selected task removal");
	const config = await core.filesystem.loadConfig();
	if (!config) throw new Error("Failed to load selected task removal config");
	await core.filesystem.saveConfig({ ...config, remoteOperations: false, checkActiveBranches: false });
	for (const [id, title, description] of [
		["task-1", "Alpha neighbor", "ALPHA_DETAIL_MARKER"],
		["task-2", "Selected middle", "SELECTED_DETAIL_MARKER"],
		["task-3", "Next neighbor", "NEXT_DETAIL_MARKER"],
	] as const) {
		await core.createTask(
			{
				id,
				title,
				status: "To Do",
				assignee: [],
				createdDate: "2026-07-14 00:00",
				labels: [],
				dependencies: [],
				description,
			},
			false,
		);
	}
	const selectedTaskPath = (await core.filesystem.loadTask("task-2"))?.filePath;
	if (!selectedTaskPath) throw new Error("Failed to resolve selected task path");

	await writeFile(
		expectScriptPath,
		`#!/usr/bin/expect -f
set timeout 20
log_user 0
log_file -a {${transcriptPath}}
set env(TERM) {xterm-256color}
set env(COLUMNS) {120}
set env(LINES) {40}
set env(NO_COLOR) {1}
set stty_init {rows 40 columns 120}
${buildSpawnCommand(["task", "task-2"])}
expect {
	-re {SELECTED_DETAIL_MARKER} {}
	timeout { exit 91 }
}
file delete -force {${selectedTaskPath}}
expect {
	-re {Task TASK-3 - Next neighbor} {}
	timeout { exit 93 }
}
send -- "q"
expect eof
set wait_status [wait]
set exit_code [lindex $wait_status 3]
exit $exit_code
`,
	);

	const child = Bun.spawn(["expect", "-f", expectScriptPath], {
		cwd: testDir,
		stdout: "pipe",
		stderr: "pipe",
	});
	const stdoutPromise = child.stdout ? new Response(child.stdout).text() : Promise.resolve("");
	const stderrPromise = child.stderr ? new Response(child.stderr).text() : Promise.resolve("");
	const exitCode = await child.exited;
	const [stdout, stderr] = await Promise.all([stdoutPromise, stderrPromise]);
	const transcript = await Bun.file(transcriptPath)
		.text()
		.catch(() => "(no transcript captured)");
	await safeCleanup(testDir);

	if (![0, 130].includes(exitCode)) {
		throw new Error(
			`Interactive selected task removal failed.\nExit code: ${exitCode}\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}\nTranscript: ${transcriptPath}\nTranscript contents:\n${transcript}\n`,
		);
	}
	return { transcriptPath };
}

/**
 * Edits a task from the task list twice in a row and checks after each editor session that the
 * list still answers j and k.
 *
 * The script reads the selection from the terminal title, which names the selected task and is
 * written whole every time the detail pane is drawn. The viewer writes nothing while the editor
 * owns the terminal, so a title seen after the editor's marker means the viewer is back.
 */
async function runNavigationAfterEditScenario(): Promise<{ transcriptPath: string }> {
	const scenario = "navigation-after-edit";
	const testDir = createUniqueTestDir(`test-tui-interactive-${scenario}`);
	await mkdir(testDir, { recursive: true });
	await mkdir(TRANSCRIPT_DIR, { recursive: true });
	const transcriptPath = join(TRANSCRIPT_DIR, `${scenario}-${Date.now()}.log`);
	const editorScriptPath = join(testDir, `${scenario}-editor.cjs`);
	const expectScriptPath = join(testDir, `${scenario}.expect`);

	// Stands in for a terminal editor: it takes over the terminal, changes the file and exits.
	await writeFile(
		editorScriptPath,
		`require("node:fs").appendFileSync(process.argv[2], "\\nEdited in interactive TUI test\\n");
process.stdout.write("__EDITOR_READY__\\n");
setTimeout(() => process.exit(0), 300);
`,
	);

	await $`git init -b main`.cwd(testDir).quiet();
	const core = new Core(testDir);
	await initializeTestProject(core, "Interactive navigation after edit");
	const config = await core.filesystem.loadConfig();
	if (!config) throw new Error("Failed to load navigation after edit config");
	await core.filesystem.saveConfig({ ...config, remoteOperations: false, checkActiveBranches: false });
	const createdDate = new Date().toISOString().slice(0, 16).replace("T", " ");
	for (const [id, title] of [
		["task-1", "First row"],
		["task-2", "Second row"],
		["task-3", "Third row"],
	] as const) {
		await core.createTask(
			{ id, title, status: "To Do", assignee: [], createdDate, labels: [], dependencies: [], description: title },
			false,
		);
	}

	await writeFile(
		expectScriptPath,
		`#!/usr/bin/expect -f
set timeout 10
log_user 0
log_file -a {${transcriptPath}}
set env(TERM) {xterm-256color}
set env(COLUMNS) {120}
set env(LINES) {40}
set env(NO_COLOR) {1}
set env(EDITOR) {node ${editorScriptPath}}
set stty_init {rows 40 columns 120}
${buildSpawnCommand(["task", "list"])}
expect {
	-re {Task TASK-1 - First row} {}
	timeout { exit 91 }
}
send -- "E"
expect {
	-re {__EDITOR_READY__} {}
	timeout { exit 92 }
}
expect {
	-re {Task TASK-1 - First row} {}
	timeout { exit 93 }
}
send -- "j"
expect {
	-re {Task TASK-2 - Second row} {}
	timeout { exit 94 }
}
send -- "E"
expect {
	-re {__EDITOR_READY__} {}
	timeout { exit 95 }
}
expect {
	-re {Task TASK-2 - Second row} {}
	timeout { exit 96 }
}
send -- "k"
expect {
	-re {Task TASK-1 - First row} {}
	timeout { exit 97 }
}
send -- "q"
expect {
	eof {}
	timeout { exit 98 }
}
set wait_status [wait]
set exit_code [lindex $wait_status 3]
exit $exit_code
`,
	);

	const child = Bun.spawn(["expect", "-f", expectScriptPath], {
		cwd: testDir,
		stdout: "pipe",
		stderr: "pipe",
	});
	const stdoutPromise = child.stdout ? new Response(child.stdout).text() : Promise.resolve("");
	const stderrPromise = child.stderr ? new Response(child.stderr).text() : Promise.resolve("");
	const exitCode = await child.exited;
	const [stdout, stderr] = await Promise.all([stdoutPromise, stderrPromise]);
	const transcript = await Bun.file(transcriptPath)
		.text()
		.catch(() => "(no transcript captured)");
	const saved = await core.fs.listTasks();
	await safeCleanup(testDir);

	if (![0, 130].includes(exitCode)) {
		throw new Error(
			`Interactive navigation after edit failed.\nExit code: ${exitCode}\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}\nTranscript: ${transcriptPath}\nTranscript contents:\n${transcript}\n`,
		);
	}
	// A fast quit must wait for the second save, even when both edits
	// are followed immediately by navigation.
	const edited = saved.filter((task) => task.rawContent?.includes("Edited in interactive TUI test"));
	expect(edited.map((task) => task.id).sort()).toEqual(["TASK-1", "TASK-2"]);
	return { transcriptPath };
}

describe("interactive TUI editor handoff", () => {
	itInteractive("shows a CLI mutation in the open board within a bounded time", async () => {
		const result = await runLiveRefreshScenario();
		expect(result.title).toBe("LIVE_REFRESHED");
		expect(result.transcriptPath).toContain("tui-interactive-transcripts");
	});

	itInteractive(
		"selects the next neighbor when the open task is removed",
		async () => {
			const result = await runSelectedTaskRemovalScenario();
			expect(result.transcriptPath).toContain("tui-interactive-transcripts");
		},
		10_000,
	);

	itInteractive("launches terminal editor from board view and marks task updated", async () => {
		const result = await runInteractiveEditScenario({
			scenario: "board",
			cliArgs: ["board"],
			taskTitle: "Board interactive editor task",
			readyPattern: "Interactive board - Kanban",
		});

		expect(result.editorMarker).toContain("started");
		expect(result.editorInputLog).toContain("DATA:27,91,65");
		expect(result.taskContent).toContain("Edited in interactive TUI test");
		expect(result.transcriptPath).toContain("tui-interactive-transcripts");
	});

	itInteractive("launches terminal editor from task list view and marks task updated", async () => {
		const result = await runInteractiveEditScenario({
			scenario: "task-list",
			cliArgs: ["task", "list"],
			taskTitle: "Task list interactive editor task",
			readyPattern: "Interactive task-list - Tasks",
		});

		expect(result.editorMarker).toContain("started");
		expect(result.editorInputLog).toContain("DATA:27,91,65");
		expect(result.taskContent).toContain("Edited in interactive TUI test");
		expect(result.transcriptPath).toContain("tui-interactive-transcripts");
	});

	itInteractive(
		"keeps j and k moving the task list selection after each of two editor sessions",
		async () => {
			const result = await runNavigationAfterEditScenario();
			expect(result.transcriptPath).toContain("tui-interactive-transcripts");
		},
		30_000,
	);
});
