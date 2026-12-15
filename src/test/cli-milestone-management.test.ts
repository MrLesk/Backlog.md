import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import { $ } from "bun";
import { MilestoneHandlers } from "../core/milestones.ts";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

const cliPath = getTestCliPath();

let TEST_DIR: string;
let cleanupDirs: string[];

function normalizeRenamePaths(text: string): string {
	return text
		.trim()
		.replace(/Renamed milestone file: [^\n]+ -> [^\n]+/g, "Renamed milestone file: <source> -> <target>");
}

async function setupProject(dir: string, projectName: string): Promise<Core> {
	await rm(dir, { recursive: true, force: true });
	await mkdir(dir, { recursive: true });
	await $`git init -b main`.cwd(dir).quiet();

	const core = new Core(dir);
	await initializeTestProject(core, projectName);
	return core;
}

describe("CLI milestone management", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli-milestone-management");
		cleanupDirs = [TEST_DIR];
		await setupProject(TEST_DIR, "CLI Milestone Management Project");
	});

	afterEach(async () => {
		for (const dir of cleanupDirs) {
			await safeCleanup(dir);
		}
	});

	it("adds milestone files with descriptions and rejects duplicate aliases", async () => {
		const core = new Core(TEST_DIR);
		const description = "Custom release scope\n\n### Release checks\n\nKeep inline##text and the literal ## marker.";

		const add = await $`bun ${cliPath} milestone add "Release CLI" --description ${description}`.cwd(TEST_DIR).quiet();

		expect(add.exitCode).toBe(0);
		expect(add.stdout.toString()).toContain('Created milestone "Release CLI" (m-0).');

		const milestones = await core.filesystem.listMilestones();
		expect(milestones).toHaveLength(1);
		expect(milestones[0]?.title).toBe("Release CLI");
		expect(milestones[0]?.description).toBe(description);

		const duplicate = await $`bun ${cliPath} milestone add " release cli "`.cwd(TEST_DIR).quiet().nothrow();
		const duplicateOutput = duplicate.stdout.toString() + duplicate.stderr.toString();

		expect(duplicate.exitCode).toBe(1);
		expect(duplicateOutput).toContain(
			'Milestone alias conflict: "release cli" matches existing milestone "Release CLI" (m-0).',
		);
	});

	it("auto-commits added milestone files when autoCommit is enabled", async () => {
		const core = new Core(TEST_DIR);
		const config = await core.filesystem.loadConfig();
		if (!config) {
			throw new Error("Expected test project config to exist");
		}
		config.autoCommit = true;
		await core.filesystem.saveConfig(config);
		await core.ensureConfigLoaded();

		await $`git add .`.cwd(TEST_DIR).quiet();
		await $`git commit -m "baseline"`.cwd(TEST_DIR).quiet();

		const add = await $`bun ${cliPath} milestone add "Committed Release"`.cwd(TEST_DIR).quiet();

		expect(add.exitCode).toBe(0);
		expect(add.stdout.toString()).toContain('Created milestone "Committed Release" (m-0).');
		expect((await core.git.getStatus()).trim()).toBe("");
		expect(await core.git.getLastCommitMessage()).toContain("backlog: Add milestone m-0");
	});

	it("renames milestones and updates local task references by default", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Release A" --plain`.cwd(TEST_DIR).quiet();
		await core.editTask("task-1", { milestone: "Release A" }, false);

		const rename = await $`bun ${cliPath} milestone rename "Release A" "Release Prime"`.cwd(TEST_DIR).quiet();

		expect(rename.exitCode).toBe(0);
		expect(rename.stdout.toString()).toContain('Renamed milestone "Release A" (m-0) → "Release Prime" (m-0).');
		expect(rename.stdout.toString()).toContain("Updated 1 local task: TASK-1");

		const task = await core.filesystem.loadTask("task-1");
		expect(task?.milestone).toBe("m-0");

		const milestones = await core.filesystem.listMilestones();
		expect(milestones[0]?.title).toBe("Release Prime");
	});

	it("supports disabling task updates during milestone rename", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Legacy Release"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Legacy task" --milestone "Legacy Release" --plain`.cwd(TEST_DIR).quiet();
		await core.editTask("task-1", { milestone: "Legacy Release" }, false);

		const rename = await $`bun ${cliPath} milestone rename "Legacy Release" "Renamed Release" --no-update-tasks`
			.cwd(TEST_DIR)
			.quiet();

		expect(rename.exitCode).toBe(0);
		expect(rename.stdout.toString()).toContain("Skipped updating tasks (updateTasks=false).");

		const task = await core.filesystem.loadTask("task-1");
		expect(task?.milestone).toBe("Legacy Release");
	});

	it("shows the milestone title with its ID in plain task and draft views", async () => {
		const core = new Core(TEST_DIR);
		const plainView = async (...args: string[]) =>
			(await $`bun ${cliPath} ${args} --plain`.cwd(TEST_DIR).quiet()).stdout.toString();

		await $`bun ${cliPath} milestone add "Release 1.0"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} milestone add "Beta"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Ship it" -m "Release 1.0"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Try it" -m Beta`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Lost milestone" -m m-9`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Plan it" --draft -m "Release 1.0"`.cwd(TEST_DIR).quiet();

		expect(await plainView("task", "view", "TASK-1")).toContain("Milestone: Release 1.0 (m-0)");
		expect(await plainView("draft", "view", "DRAFT-1")).toContain("Milestone: Release 1.0 (m-0)");
		expect(await plainView("task", "view", "TASK-3")).toContain("Milestone: m-9\n");

		// The task stores the ID, so a rename shows up in the view without rewriting the task file.
		const taskFile = (await core.filesystem.loadTask("task-1"))?.filePath ?? "";
		const storedTask = await Bun.file(taskFile).text();
		await $`bun ${cliPath} milestone rename m-0 "Release 2.0"`.cwd(TEST_DIR).quiet();
		expect(await Bun.file(taskFile).text()).toBe(storedTask);
		expect(await plainView("task", "view", "TASK-1")).toContain("Milestone: Release 2.0 (m-0)");

		await $`bun ${cliPath} milestone archive Beta`.cwd(TEST_DIR).quiet();
		expect(await plainView("task", "view", "TASK-2")).toContain("Milestone: Beta (m-1)");

		const viewJson = await $`bun ${cliPath} task view TASK-1 --json`.cwd(TEST_DIR).quiet();
		expect(viewJson.json().task.milestone).toBe("m-0");
		const listJson = await $`bun ${cliPath} task list --json`.cwd(TEST_DIR).quiet();
		const listed = listJson.json().tasks.find((task: { id: string }) => task.id === "TASK-1");
		expect(listed.milestone).toBe("m-0");
	});

	it("removes milestones and clears matching task values by default", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Release A" --plain`.cwd(TEST_DIR).quiet();

		const clear = await $`bun ${cliPath} milestone remove "Release A"`.cwd(TEST_DIR).quiet();

		expect(clear.exitCode).toBe(0);
		expect(clear.stdout.toString()).toContain("Cleared milestone for 1 local task: TASK-1");
		expect((await core.filesystem.loadTask("task-1"))?.milestone).toBeUndefined();
	});

	it("removes milestones and keeps task values when requested", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Keep Value"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Keep Value" --plain`.cwd(TEST_DIR).quiet();

		const keep = await $`bun ${cliPath} milestone remove "Keep Value" --task-handling keep`.cwd(TEST_DIR).quiet();

		expect(keep.exitCode).toBe(0);
		expect(keep.stdout.toString()).toContain("Kept task milestone values unchanged (taskHandling=keep).");
		expect((await core.filesystem.loadTask("task-1"))?.milestone).toBe("m-0");
	});

	it("removes milestones and reassigns matching task values when requested", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} milestone add "Release B"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Release A" --plain`.cwd(TEST_DIR).quiet();

		const reassign =
			await $`bun ${cliPath} milestone remove "Release A" --task-handling reassign --reassign-to "Release B"`
				.cwd(TEST_DIR)
				.quiet();

		expect(reassign.exitCode).toBe(0);
		expect(reassign.stdout.toString()).toContain('Removed milestone "Release A" (m-0).');
		expect(reassign.stdout.toString()).toContain('Reassigned 1 local task to "Release B" (m-1): TASK-1');
		expect((await core.filesystem.loadTask("task-1"))?.milestone).toBe("m-1");
	});

	it("validates remove task-handling flags and required reassign targets", async () => {
		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();

		const invalid = await $`bun ${cliPath} milestone remove "Release A" --task-handling punt`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		const missingTarget = await $`bun ${cliPath} milestone remove "Release A" --task-handling reassign`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();

		expect(invalid.exitCode).toBe(1);
		expect(invalid.stderr.toString()).toContain("Invalid task handling: punt. Valid values are: clear, keep, reassign");
		expect(missingTarget.exitCode).toBe(1);
		expect(missingTarget.stderr.toString()).toContain("reassignTo is required when taskHandling is reassign.");
	});

	it("documents milestone command schemas in help output", async () => {
		const helpByCommand = new Map([
			["list", await $`bun ${cliPath} milestone list --help`.cwd(TEST_DIR).text()],
			["add", await $`bun ${cliPath} milestone add --help`.cwd(TEST_DIR).text()],
			["rename", await $`bun ${cliPath} milestone rename --help`.cwd(TEST_DIR).text()],
			["remove", await $`bun ${cliPath} milestone remove --help`.cwd(TEST_DIR).text()],
			["archive", await $`bun ${cliPath} milestone archive --help`.cwd(TEST_DIR).text()],
			["restore", await $`bun ${cliPath} milestone restore --help`.cwd(TEST_DIR).text()],
			["delete", await $`bun ${cliPath} milestone delete --help`.cwd(TEST_DIR).text()],
		]);

		for (const [command, help] of helpByCommand) {
			expect(help).not.toContain("Input schema:");
			expect(help).toContain("Examples:");
			if (command !== "list") {
				expect(help).toContain("Arguments:");
			}
		}

		expect(helpByCommand.get("list")?.replace(/\s+/g, " ")).toContain(
			"list archived milestones instead of active ones",
		);
		expect(helpByCommand.get("rename")?.replace(/\s+/g, " ")).toContain(
			"do not update local tasks that reference the milestone",
		);
		expect(helpByCommand.get("remove")?.replace(/\s+/g, " ")).toContain(
			"how to handle matching tasks: clear, keep, or reassign",
		);
		expect(helpByCommand.get("remove")?.replace(/\s+/g, " ")).toContain("--reassign-to <milestone>");
		// Remove archives the milestone, so its help points to the commands that act on the archive.
		expect(helpByCommand.get("remove")).toContain("backlog milestone restore");
		expect(helpByCommand.get("remove")).toContain("backlog milestone delete");
	});

	it("matches core milestone handler output and structured results for shared mutation operations", async () => {
		const coreDir = createUniqueTestDir("test-cli-milestone-core-parity");
		cleanupDirs.push(coreDir);
		const otherCore = await setupProject(coreDir, "Core Milestone Parity Project");
		const handlers = new MilestoneHandlers(otherCore);

		const cliAdd = await $`bun ${cliPath} milestone add "Parity A"`.cwd(TEST_DIR).quiet();
		const coreAdd = await handlers.addMilestone({ name: "Parity A" });
		expect(coreAdd.milestone.title).toBe("Parity A");
		expect(cliAdd.stdout.toString().trim()).toBe(coreAdd.message.trim());

		const cliRename = await $`bun ${cliPath} milestone rename "Parity A" "Parity B"`.cwd(TEST_DIR).quiet();
		const coreRename = await handlers.renameMilestone({ from: "Parity A", to: "Parity B" });
		expect(coreRename.milestone.title).toBe("Parity B");
		expect(coreRename.previousTitle).toBe("Parity A");
		expect(normalizeRenamePaths(cliRename.stdout.toString())).toBe(normalizeRenamePaths(coreRename.message));

		const cliRemove = await $`bun ${cliPath} milestone remove "Parity B" --task-handling keep`.cwd(TEST_DIR).quiet();
		const coreRemove = await handlers.removeMilestone({ name: "Parity B", taskHandling: "keep" });
		expect(coreRemove.taskHandling).toBe("keep");
		expect(cliRemove.stdout.toString().trim()).toBe(coreRemove.message.trim());
	});

	it("lists, restores, and permanently deletes archived milestones with alias collision and active guards", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release Alpha" --due-date 2026-10-15`.cwd(TEST_DIR).quiet();
		const deleteActive = await $`bun ${cliPath} milestone delete m-0`.cwd(TEST_DIR).quiet().nothrow();
		expect(deleteActive.exitCode).toBe(1);
		expect(deleteActive.stderr.toString()).toContain("archive it before deleting");

		const archive = await $`bun ${cliPath} milestone archive m-0`.cwd(TEST_DIR).quiet();
		expect(archive.exitCode).toBe(0);

		const listArchived = await $`bun ${cliPath} milestone list --archived`.cwd(TEST_DIR).quiet();
		expect(listArchived.exitCode).toBe(0);
		expect(listArchived.stdout.toString()).toContain("Archived milestones (1):");
		expect(listArchived.stdout.toString()).toContain("m-0: Release Alpha, due 2026-10-15");

		// Reusing the archived title on an active milestone prevents restoring until the conflict clears.
		await $`bun ${cliPath} milestone add "Release Alpha"`.cwd(TEST_DIR).quiet();
		const restoreConflict = await $`bun ${cliPath} milestone restore m-0`.cwd(TEST_DIR).quiet().nothrow();
		expect(restoreConflict.exitCode).toBe(1);
		expect(restoreConflict.stderr.toString()).toContain("Milestone alias conflict");

		await $`bun ${cliPath} milestone rename m-1 "Release Beta"`.cwd(TEST_DIR).quiet();
		const restore = await $`bun ${cliPath} milestone restore m-0`.cwd(TEST_DIR).quiet();
		expect(restore.exitCode).toBe(0);
		expect(restore.stdout.toString()).toContain('Restored milestone "Release Alpha" (m-0).');
		expect((await core.filesystem.listMilestones()).map((m) => m.id)).toEqual(["m-0", "m-1"]);

		await $`bun ${cliPath} milestone archive m-0`.cwd(TEST_DIR).quiet();
		const del = await $`bun ${cliPath} milestone delete m-0`.cwd(TEST_DIR).quiet();
		expect(del.exitCode).toBe(0);
		expect(del.stdout.toString()).toContain('Deleted archived milestone "Release Alpha" (m-0).');
		expect(await core.filesystem.listArchivedMilestones()).toHaveLength(0);
	});
});
