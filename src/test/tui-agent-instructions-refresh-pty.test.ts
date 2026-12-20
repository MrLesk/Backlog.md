import { describe, expect, it } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { CLI_AGENT_NUDGE } from "../guidelines/index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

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
	console.warn(`[tui-agent-instructions] Skipping interactive test: ${skipReason}`);
}
const itInteractive = skipReason ? it.skip : it;

const OLDER_INSTRUCTIONS =
	"<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: 0.0.1 -->\nOld\n<!-- BACKLOG.MD GUIDELINES END -->\n";

/** Wait for the terminal UI to open, then quit before checking the files. */
async function openTerminalUi(projectDir: string, args: string[]): Promise<void> {
	const command = [CLI_RUNTIME, CLI_PATH, ...args].filter((part) => part.length > 0);
	const transcriptPath = join(TRANSCRIPT_DIR, `agent-instructions-${Date.now()}.log`);
	const scriptPath = join(projectDir, "session.expect");
	await writeFile(
		scriptPath,
		`#!/usr/bin/expect -f
set timeout 30
log_user 0
log_file -a {${transcriptPath}}
set env(NO_COLOR) {1}
set env(TERM) {xterm-256color}
set stty_init "rows 30 columns 120"
spawn ${command.map((part) => `{${part}}`).join(" ")}
expect {
	-re {Overview} {}
	eof { exit 91 }
	timeout { exit 92 }
}
send "q"
expect eof
exit 0
`,
	);

	const child = Bun.spawn([EXPECT_PATH as string, "-f", scriptPath], {
		cwd: projectDir,
		stdout: "pipe",
		stderr: "pipe",
	});
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited,
	]);
	if (exitCode !== 0) {
		throw new Error(
			`"${["backlog", ...args].join(" ")}" ended with ${exitCode} (91: early exit, 92: timeout).\nTranscript: ${transcriptPath}\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`,
		);
	}
}

describe("opening the terminal UI", () => {
	itInteractive(
		"refreshes both outdated blocks when the project data is current",
		async () => {
			const testDir = createUniqueTestDir("tui-agent-instructions");
			await mkdir(testDir, { recursive: true });
			await mkdir(TRANSCRIPT_DIR, { recursive: true });
			const files = ["AGENTS.md", "CLAUDE.md"].map((file) => join(testDir, file));

			try {
				const core = new Core(testDir);
				await initializeFilesystemTestProject(core, "Team instructions");
				await core.createTaskFromInput({ title: "Ship receipts" });
				for (const args of [[], ["board"], ["overview"], ["task", "list"], ["search", "receipts"]]) {
					for (const file of files) await writeFile(file, OLDER_INSTRUCTIONS);
					await openTerminalUi(testDir, args);
					for (const file of files) expect(await readFile(file, "utf8")).toContain(CLI_AGENT_NUDGE);
				}
			} finally {
				await safeCleanup(testDir);
			}
		},
		120_000,
	);
});
