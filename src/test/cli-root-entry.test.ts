import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";

let TEST_DIR: string;
const CLI_PATH = getTestCliPath();

describe("CLI root entry (bare run)", () => {
	beforeEach(async () => {
		TEST_DIR = await mkdtemp(join(tmpdir(), "backlog-root-entry-"));
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await rm(TEST_DIR, { recursive: true, force: true });
	});

	it("prints a plain local entry point in non-initialized repo", async () => {
		const result = await $`bun ${CLI_PATH}`.cwd(TEST_DIR).quiet();
		const out = result.stdout.toString();
		expect(result.exitCode).toBe(0);
		expect(out).toContain("██████╗");
		expect(out).toContain("Backlog.md v");
		expect(out).toContain("This directory is not initialized for Backlog.md.");
		expect(out).toContain("Project setup:");
		expect(out).toContain("backlog init");
		expect(out).toContain("Local instructions:");
		expect(out).toContain("backlog instructions");
		expect(out).toContain("backlog agent-instructions");
		expect(out).toContain("backlog <command> --help");
		expect(out).toContain("Docs: https://backlog.md");
		expect(out).not.toContain("\u001B[");
		expect(out).not.toContain("\u001B]");
	});

	it("prints a plain local entry point in initialized repo", async () => {
		// Initialize Git + project via Core
		const core = new Core(TEST_DIR);
		await initializeFilesystemTestProject(core, "Splash Test");

		const result = await $`bun ${CLI_PATH}`.cwd(TEST_DIR).quiet();
		const out = result.stdout.toString();
		expect(result.exitCode).toBe(0);
		expect(out).toContain("██████╗");
		expect(out).toContain("Common workflow:");
		expect(out).toContain("backlog task view TASK-123 --plain");
		expect(out).toContain("backlog task create");
		expect(out).toContain("backlog board");
		expect(out).toContain("Open the TUI Kanban board");
		expect(out).toContain("backlog browser");
		expect(out).toContain("Open the Web UI Kanban board");
		expect(out).toContain("Local instructions:");
		expect(out).toContain("backlog instructions");
		expect(out).toContain("backlog agent-instructions");
		expect(out).not.toContain("backlog init");
		expect(out).toContain("Docs: https://backlog.md");
		expect(out).not.toContain("\u001B[");
		expect(out).not.toContain("\u001B]");
	});

	it("--help shows commander help, not the root entry", async () => {
		const result = await $`bun ${CLI_PATH} --help`.cwd(TEST_DIR).quiet();
		const out = result.stdout.toString();
		expect(result.exitCode).toBe(0);
		expect(out).toMatch(/Usage: .*backlog/);
		expect(out).not.toContain("Local instructions:");
	});

	it.skipIf(!HAS_PSEUDO_TERMINAL)(
		"offers setup or the last project only when a bare terminal launch has no local Backlog",
		async () => {
			const uninitDir = await createTestDirOutsideRepository("root-entry-uninit-pty");
			const projectDir = await createTestDirOutsideRepository("root-entry-init-pty");
			try {
				const uninitSession = await runCliInPseudoTerminal(CLI_PATH, [], uninitDir, {
					question: "Initialize here",
					keys: "q",
				});
				expect(uninitSession.timedOut, uninitSession.output).toBe(false);
				expect(uninitSession.exitCode, uninitSession.output).toBe(0);
				expect(uninitSession.output).toContain("Initialize here");
				expect(uninitSession.output).not.toContain("Open last");

				const core = new Core(projectDir);
				await initializeFilesystemTestProject(core, "TTY Root Splash");

				const plainPtySession = await runCliInPseudoTerminal(CLI_PATH, ["--plain"], projectDir);
				expect(plainPtySession.timedOut, plainPtySession.output).toBe(false);
				expect(plainPtySession.exitCode, plainPtySession.output).toBe(0);
				expect(plainPtySession.output).toContain("██████╗");
				expect(plainPtySession.output).toContain("Common workflow:");
				expect(plainPtySession.output).not.toContain("\u001B[");

				const tuiSession = await runCliInPseudoTerminal(CLI_PATH, [], projectDir, {
					question: "Pulse",
					keys: "q",
				});
				expect(tuiSession.timedOut, tuiSession.output).toBe(false);
				expect(tuiSession.exitCode, tuiSession.output).toBe(0);
				expect(tuiSession.output).toContain("[1]Overview");
				expect(tuiSession.output).toContain("Pulse");
				expect(tuiSession.output).not.toContain("Open last");

				const resume = await runCliInPseudoTerminal(
					CLI_PATH,
					[],
					uninitDir,
					{ question: "Open last", keys: "\r" },
					{ question: "Reopened", keys: "q" },
				);
				expect(resume.timedOut, resume.output).toBe(false);
				expect(resume.exitCode, resume.output).toBe(0);
				// The terminal can draw the space in the unselected row by moving the cursor.
				expect(resume.output.replaceAll("\u001b[1C", " ")).toContain("Initialize here");
				expect(resume.output).toContain("TTY Root Splash");
				expect(resume.output).toContain("Reopened");
				expect(await new Core(uninitDir).filesystem.loadConfig()).toBeNull();
			} finally {
				await safeCleanup(uninitDir);
				await safeCleanup(projectDir);
			}
		},
		30_000,
	);
});

import {
	createTestDirOutsideRepository,
	HAS_PSEUDO_TERMINAL,
	initializeFilesystemTestProject,
	runCliInPseudoTerminal,
	safeCleanup,
} from "./test-utils.ts";
