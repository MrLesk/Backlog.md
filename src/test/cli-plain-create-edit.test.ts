import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { $ } from "bun";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;

describe("CLI --plain for task create/edit", () => {
	const cliPath = getTestCliPath();

	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-plain-create-edit");
		await mkdir(TEST_DIR, { recursive: true });

		// Initialize git repo first using shell API (same as other tests)

		// Initialize backlog project using Core
		const core = new Core(TEST_DIR);
		await initializeFilesystemTestProject(core, "Plain Create/Edit Project");
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("prints compact confirmation after task create --plain without echoing the full body", async () => {
		const result = await $`bun ${cliPath} task create "Example" --desc "Hello" --plain`.cwd(TEST_DIR).quiet();

		if (result.exitCode !== 0) {
			console.error("STDOUT:", result.stdout.toString());
			console.error("STDERR:", result.stderr.toString());
		}

		const out = result.stdout.toString();
		expect(result.exitCode).toBe(0);
		expect(out).toContain("Created task TASK-1");
		expect(out).toContain("File: ");
		expect(out).not.toContain("# TASK-1 - Example");
		expect(out).not.toContain("## Acceptance Criteria");
		expect(out).not.toContain("[?1049h");
		expect(out).not.toContain("\x1b");
	});

	it("assigns default tail ordinals and preserves explicit ordinals on CLI create", async () => {
		const first = await $`bun ${cliPath} task create "First ordinal CLI task" --plain`.cwd(TEST_DIR).quiet();
		expect(first.exitCode).toBe(0);
		expect(first.stdout.toString()).toContain("Created task TASK-1");

		const second = await $`bun ${cliPath} task create "Second ordinal CLI task" --plain`.cwd(TEST_DIR).quiet();
		expect(second.exitCode).toBe(0);
		expect(second.stdout.toString()).toContain("Created task TASK-2");

		const explicit = await $`bun ${cliPath} task create "Explicit ordinal CLI task" --ordinal 7500 --plain`
			.cwd(TEST_DIR)
			.quiet();
		expect(explicit.exitCode).toBe(0);
		expect(explicit.stdout.toString()).toContain("Created task TASK-3");

		const core = new Core(TEST_DIR);
		expect((await core.filesystem.loadTask("task-1"))?.ordinal).toBe(1000);
		expect((await core.filesystem.loadTask("task-2"))?.ordinal).toBe(2000);
		expect((await core.filesystem.loadTask("task-3"))?.ordinal).toBe(7500);
	});

	it("rejects non-finite ordinals on CLI create", async () => {
		const result = await $`bun ${cliPath} task create "Invalid ordinal CLI task" --ordinal Infinity`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();

		expect(result.exitCode).toBe(1);
		expect(result.stderr.toString()).toContain("Invalid ordinal: Infinity. Must be a non-negative number.");
	});

	it("prints compact confirmation after task edit --plain without echoing the full body", async () => {
		await $`bun ${cliPath} task create "Edit Me" --desc "First"`.cwd(TEST_DIR).quiet();

		const result = await $`bun ${cliPath} task edit 1 -s "In Progress" --plain`.cwd(TEST_DIR).quiet();

		if (result.exitCode !== 0) {
			console.error("STDOUT:", result.stdout.toString());
			console.error("STDERR:", result.stderr.toString());
		}

		const out = result.stdout.toString();
		expect(result.exitCode).toBe(0);
		expect(out).toBe("Updated task TASK-1\n");
		expect(out).not.toContain("# TASK-1 - Edit Me");
		expect(out).not.toContain("[?1049h");
		expect(out).not.toContain("\x1b");

		const viewed = await $`bun ${cliPath} task view 1 --plain`.cwd(TEST_DIR).text();
		expect(viewed).toContain("Status: ◒ In Progress");
	});
});
