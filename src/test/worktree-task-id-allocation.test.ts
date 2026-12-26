import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, rename, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import type { Task } from "../types/index.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

type Deferred<T> = {
	promise: Promise<T>;
	resolve: (value: T | PromiseLike<T>) => void;
	reject: (reason?: unknown) => void;
};

function createDeferred<T>(): Deferred<T> {
	let resolve!: (value: T | PromiseLike<T>) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

async function createRepository(testDir: string, projectName: string): Promise<string> {
	const mainRepo = join(testDir, "repo");
	await mkdir(mainRepo, { recursive: true });
	await $`git init -b main`.cwd(mainRepo).quiet();

	const core = new Core(mainRepo);
	await initializeTestProject(core, projectName, true);
	return mainRepo;
}

async function addWorktree(mainRepo: string, testDir: string, branch: string): Promise<string> {
	const worktree = join(testDir, "worktrees", branch);
	await $`git worktree add ${worktree} -b ${branch}`.cwd(mainRepo).quiet();
	return worktree;
}

async function moveBehindLink(repo: string, folder: string): Promise<void> {
	const target = `${repo}-records`;
	await rename(join(repo, folder), target);
	// Junctions link directories on Windows without extra privileges; elsewhere they are symlinks.
	await symlink(target, join(repo, folder), "junction");
}

async function moveToOwnRepository(repo: string, folder: string): Promise<void> {
	// Git still looks into the folder as long as the outer repository tracks files in it.
	await $`git rm -r --cached ${folder}`.cwd(repo).quiet();
	await $`git init ${folder}`.cwd(repo).quiet();
}

/** Git records a commit for the folder, as for a submodule in a new worktree before `git submodule update --init`. */
async function recordAsSubmodule(repo: string, folder: string): Promise<void> {
	const commit = (await $`git rev-parse HEAD`.cwd(repo).text()).trim();
	await $`git rm -r --cached ${folder}`.cwd(repo).quiet();
	await $`git update-index --add --cacheinfo ${`160000,${commit},${folder}`}`.cwd(repo).quiet();
}

describe("ID allocation across git worktrees", () => {
	let testDir: string;

	afterEach(async () => {
		if (testDir) {
			await safeCleanup(testDir);
		}
	});

	it("allocates after an uncommitted task in a sibling worktree", async () => {
		testDir = createUniqueTestDir("worktree-task-id");
		const mainRepo = await createRepository(testDir, "Worktree Task ID Test");
		const sibling = await addWorktree(mainRepo, testDir, "feature-task");

		const siblingCore = new Core(sibling);
		const siblingTask = await siblingCore.createTaskFromInput({ title: "Sibling task" }, false);
		expect(siblingTask.task.id).toBe("TASK-1");

		const mainCore = new Core(mainRepo);
		const mainTask = await mainCore.createTaskFromInput({ title: "Main task" }, false);

		expect(mainTask.task.id).toBe("TASK-2");
		expect(await mainCore.fs.loadTask("task-2")).not.toBeNull();
	});

	it("allocates after an uncommitted milestone in a sibling worktree", async () => {
		testDir = createUniqueTestDir("worktree-milestone-id");
		const mainRepo = await createRepository(testDir, "Worktree Milestone ID Test");
		const sibling = await addWorktree(mainRepo, testDir, "feature-milestone");

		const siblingMilestone = await new Core(sibling).createMilestone("Sibling milestone");
		expect(siblingMilestone.id).toBe("m-0");

		const mainMilestone = await new Core(mainRepo).createMilestone("Main milestone");
		expect(mainMilestone.id).toBe("m-1");
	});

	it("allocates after a task archived in a sibling worktree", async () => {
		testDir = createUniqueTestDir("worktree-task-id");
		const mainRepo = await createRepository(testDir, "Worktree Task ID Test");
		const sibling = await addWorktree(mainRepo, testDir, "feature-task");

		const siblingCore = new Core(sibling);
		await siblingCore.createTaskFromInput({ title: "Sibling task" }, false);
		expect(await siblingCore.archiveTask("task-1", false)).toBe(true);
		expect(await siblingCore.fs.listTasks()).toEqual([]);

		const mainTask = await new Core(mainRepo).createTaskFromInput({ title: "Main task" }, false);

		expect(mainTask.task.id).toBe("TASK-2");
	});

	it("allocates after tasks archived on another branch, in either archived task directory", async () => {
		testDir = createUniqueTestDir("worktree-task-id");
		const mainRepo = await createRepository(testDir, "Worktree Task ID Test");
		await $`git checkout -b feature-archive`.cwd(mainRepo).quiet();

		const featureCore = new Core(mainRepo);
		await featureCore.createTaskFromInput({ title: "Archived on the branch" }, false);
		expect(await featureCore.archiveTask("task-1", false)).toBe(true);
		// A branch written before finished work moved into the archive folder keeps it here.
		const leftoverDirectory = join(featureCore.fs.backlogDir, "completed");
		await mkdir(leftoverDirectory, { recursive: true });
		await Bun.write(
			join(leftoverDirectory, "task-2 - Finished-on-the-branch.md"),
			"---\nid: TASK-2\ntitle: Finished on the branch\nstatus: Done\nassignee: []\ncreated_date: '2025-01-01'\nlabels: []\ndependencies: []\n---\n",
		);
		await $`git add -A`.cwd(mainRepo).quiet();
		await $`git commit -m "Archive on the branch"`.cwd(mainRepo).quiet();
		await $`git checkout main`.cwd(mainRepo).quiet();

		const mainCore = new Core(mainRepo);
		expect(await mainCore.fs.listArchivedTasks()).toEqual([]);
		const mainTask = await mainCore.createTaskFromInput({ title: "Main task" }, false);

		expect(mainTask.task.id).toBe("TASK-3");
	});

	it.each([
		["the backlog folder is a link", (repo: string) => moveBehindLink(repo, "backlog")],
		["the tasks folder is a link", (repo: string) => moveBehindLink(repo, "backlog/tasks")],
		["the backlog folder is its own repository", (repo: string) => moveToOwnRepository(repo, "backlog")],
		["the backlog folder is a submodule without its files", (repo: string) => recordAsSubmodule(repo, "backlog")],
	])("allocates after tasks that Git does not report because %s", async (_reason, moveRecords) => {
		testDir = createUniqueTestDir("worktree-unreported-task");
		const mainRepo = await createRepository(testDir, "Worktree Unreported Task Test");
		const sibling = await addWorktree(mainRepo, testDir, "feature-task");
		await moveRecords(mainRepo);

		const mainCore = new Core(mainRepo);
		await mainCore.createTaskFromInput({ title: "First task" }, false);
		const secondTask = await mainCore.createTaskFromInput({ title: "Second task" }, false);
		// The first task is at position 1000, so the second one is last on the board.
		expect(secondTask.task).toMatchObject({ id: "TASK-2", ordinal: 2000 });

		const siblingTask = await new Core(sibling).createTaskFromInput({ title: "Sibling task" }, false);
		expect(siblingTask.task.id).toBe("TASK-3");
	});

	it("allocates promoted draft task IDs after uncommitted sibling worktree tasks", async () => {
		testDir = createUniqueTestDir("worktree-promote-id");
		const mainRepo = await createRepository(testDir, "Worktree Promote ID Test");
		const sibling = await addWorktree(mainRepo, testDir, "feature-promote");

		const siblingCore = new Core(sibling);
		await siblingCore.createTaskFromInput({ title: "Sibling task" }, false);

		const mainCore = new Core(mainRepo);
		await mainCore.createTaskFromInput({ title: "Draft to promote", status: "Draft" }, false);
		const promoted = await mainCore.promoteDraft("draft-1", false);

		expect(promoted).not.toBeNull();
		const promotedTask = await mainCore.fs.loadTask("task-2");
		expect(promotedTask?.title).toBe("Draft to promote");
	});

	it("uses the same create lock for concurrent task creation in sibling worktrees", async () => {
		testDir = createUniqueTestDir("worktree-create-lock");
		const mainRepo = await createRepository(testDir, "Worktree Create Lock Test");
		const sibling = await addWorktree(mainRepo, testDir, "feature-lock");

		const first = new Core(mainRepo);
		const second = new Core(sibling);
		const firstEnteredSave = createDeferred<void>();
		const releaseFirstSave = createDeferred<void>();
		let saveEntries = 0;

		const patchSaveTask = (core: Core) => {
			const original = core.fs.saveTask.bind(core.fs);
			core.fs.saveTask = (async (task: Task): Promise<string> => {
				saveEntries += 1;
				if (task.title === "Alpha") {
					firstEnteredSave.resolve();
					await releaseFirstSave.promise;
				}
				return await original(task);
			}) as typeof core.fs.saveTask;
		};

		patchSaveTask(first);
		patchSaveTask(second);

		const firstCreate = first.createTaskFromInput({ title: "Alpha" }, false);
		await firstEnteredSave.promise;

		const secondCreate = second.createTaskFromInput({ title: "Beta" }, false);
		await Promise.resolve();
		await Promise.resolve();
		expect(saveEntries).toBe(1);

		releaseFirstSave.resolve();
		const [createdA, createdB] = await Promise.all([firstCreate, secondCreate]);

		expect(new Set([createdA.task.id, createdB.task.id]).size).toBe(2);
		expect([createdA.task.id, createdB.task.id].sort()).toEqual(["TASK-1", "TASK-2"]);
	});

	it("preserves custom task prefixes when scanning sibling worktrees", async () => {
		testDir = createUniqueTestDir("worktree-prefix-id");
		const mainRepo = await createRepository(testDir, "Worktree Prefix ID Test");
		const mainCore = new Core(mainRepo);
		const config = await mainCore.fs.loadConfig();
		if (!config) throw new Error("Expected initialized config");
		config.prefixes = { task: "OPS" };
		await mainCore.fs.saveConfig(config);
		const repoRoot = await mainCore.gitOps.stageBacklogDirectory(mainCore.filesystem.backlogDirName);
		await mainCore.gitOps.commitChanges("test: set custom task prefix", repoRoot);

		const sibling = await addWorktree(mainRepo, testDir, "feature-prefix");
		const siblingCore = new Core(sibling);
		const siblingTask = await siblingCore.createTaskFromInput({ title: "Sibling task" }, false);
		expect(siblingTask.task.id).toBe("OPS-1");

		const mainTask = await mainCore.createTaskFromInput({ title: "Main task" }, false);
		expect(mainTask.task.id).toBe("OPS-2");
	});

	it("names a sibling worktree it cannot read instead of allocating an ID", async () => {
		testDir = createUniqueTestDir("worktree-unreadable-id");
		const mainRepo = await createRepository(testDir, "Worktree Unreadable Test");
		const sibling = await addWorktree(mainRepo, testDir, "feature-unreadable");
		// Stands in for a worktree that another Git command is adding or removing:
		// Git cannot open a worktree whose .git file points at a missing directory.
		await writeFile(join(sibling, ".git"), "gitdir: /nonexistent/gitdir\n");

		const mainCore = new Core(mainRepo);
		await expect(mainCore.createTaskFromInput({ title: "Main task" }, false)).rejects.toThrow(
			`Cannot read the Git worktree at ${sibling}.`,
		);
		expect(await mainCore.fs.loadTask("task-1")).toBeNull();
	});
});
