import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Core } from "../core/backlog.ts";
import { CREATE_LOCK_ERROR_MESSAGE } from "../file-system/operations.ts";
import type { Task } from "../types";
import { initializeTestProject } from "./test-utils.ts";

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

describe("atomic task creation", () => {
	let testDir: string;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "backlog-atomic-create-"));
		const core = new Core(testDir);
		await initializeTestProject(core, "Atomic Create Test", false);

		const config = await core.fs.loadConfig();
		if (config) {
			config.checkActiveBranches = false;
			await core.fs.saveConfig(config);
		}
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	it("refuses allocation in a broken linked checkout instead of silently taking a private lock", async () => {
		await Bun.write(join(testDir, ".git"), "gitdir: ../missing-checkout-metadata\n");
		const core = new Core(testDir);
		await expect(core.createTaskFromInput({ title: "No shared lock" }, false)).rejects.toThrow("Git");
		expect(await core.fs.listTasks()).toEqual([]);
	});

	it("publishes a complete replacement while readers still hold the previous task open", async () => {
		const writer = new Core(testDir);
		await writer.createTaskFromInput({ title: "Keep both reads" }, false);
		const path = (await writer.fs.listTasks())[0]?.filePath;
		if (!path) throw new Error("Missing task file");
		const before = await Bun.file(path).text();
		const reader = await open(path, "r");
		try {
			await writer.updateTaskFromInput("TASK-1", { addLabels: ["urgent"] }, false);
			expect(await reader.readFile("utf8")).toBe(before);
			expect((await new Core(testDir).fs.loadTask("TASK-1"))?.labels).toEqual(["urgent"]);
		} finally {
			await reader.close();
		}
	});

	it("reconciles an archive between the active and archived directory reads", async () => {
		const writer = new Core(testDir);
		await writer.createTaskFromInput({ title: "Only once" }, false);
		const reader = new Core(testDir).fs;
		const active = reader.listTasks.bind(reader);
		const archived = reader.listArchivedTasks.bind(reader);
		const scanned = createDeferred<void>();
		reader.listTasks = async () => {
			const rows = await active();
			scanned.resolve();
			return rows;
		};
		let moved = false;
		reader.listArchivedTasks = async () => {
			await scanned.promise;
			if (!moved) {
				moved = true;
				await writer.archiveTask("TASK-1", false);
			}
			return archived();
		};
		const { activeTasks, archivedTasks } = await reader.readWorkingCopyTaskLists();
		expect([...activeTasks, ...archivedTasks].map((row) => row.id)).toEqual(["TASK-1"]);
	});

	it("reapplies a board move to the record another process saved before the lock", async () => {
		const board = new Core(testDir);
		await board.createTaskFromInput({ title: "Parallel" }, false);
		const lock = board.fs.withSharedTaskLocks.bind(board.fs);
		board.fs.withSharedTaskLocks = async (rows, apply) => {
			await new Core(testDir).updateTaskFromInput("TASK-1", { addLabels: ["keep"] }, false);
			return lock(rows, apply);
		};
		await board.reorderTask({
			taskId: "TASK-1",
			targetStatus: "In Progress",
			orderedTaskIds: ["TASK-1"],
			autoCommit: false,
		});
		const saved = await new Core(testDir).fs.loadTask("TASK-1");
		expect(saved?.status).toBe("In Progress");
		expect(saved?.labels).toEqual(["keep"]);
	});

	it("allows an edit while an archive is waiting for the allocation lock, then moves the fresh file", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Moving" }, false);
		const lock = core.withCreateLock.bind(core);
		core.withCreateLock = async (archive) => {
			await new Core(testDir).updateTaskFromInput("1", { addLabels: ["saved"] }, false);
			return lock(archive);
		};
		expect(await core.archiveTask("1", false)).toBe(true);
		expect(await core.fs.listArchivedTasks()).toMatchObject([{ id: "TASK-1", labels: ["saved"] }]);
	});

	it("keeps a concurrent CLI save when a terminal editor closes a stale revision", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Original" }, false);
		core.openEditor = async (path) => {
			const content = await Bun.file(path).text();
			await new Core(testDir).updateTaskFromInput("1", { addLabels: ["winner"] }, false);
			await Bun.write(path, `${content}\nMy draft\n`);
			return true;
		};
		const result = await core.editTaskInTui("1", undefined);
		expect(result.changed).toBe(false);
		expect((await core.fs.loadTask("1"))?.labels).toEqual(["winner"]);
		if (!result.recoveryPath) throw new Error("Missing recovery copy");
		expect(await Bun.file(result.recoveryPath).text()).toContain("My draft");
		await rm(dirname(result.recoveryPath), { recursive: true });
	});

	it("refuses a milestone that does not exist when a terminal editor closes, and keeps the edited copy", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Task" }, false);
		await core.createTaskFromInput({ title: "Idea", status: "Draft" }, false);
		core.openEditor = async (path) => {
			const raw = await Bun.file(path).text();
			await Bun.write(path, raw.replace("labels: []", "labels: []\nmilestone: m-77"));
			return true;
		};

		for (const id of ["TASK-1", "DRAFT-1"]) {
			const result = await core.editTaskInTui(id, undefined);
			expect(result).toMatchObject({ changed: false, reason: "unsaved" });
			expect(result.error).toStartWith('Milestone "m-77" was not found in this project.');
			if (!result.recoveryPath) throw new Error("Missing recovery copy");
			expect(await Bun.file(result.recoveryPath).text()).toContain("milestone: m-77");
			await rm(dirname(result.recoveryPath), { recursive: true });
		}
		expect((await core.fs.loadTask("TASK-1"))?.milestone).toBeUndefined();
		expect((await core.fs.loadDraft("DRAFT-1"))?.milestone).toBeUndefined();
	});

	it("does not open the editor for a task whose file became unreadable after it was shown", async () => {
		const core = new Core(testDir);
		const { task, filePath } = await core.createTaskFromInput({ title: "Shown" }, false);
		if (!filePath) throw new Error("Missing task file");
		await Bun.write(filePath, "---\nid: TASK-1\ntitle: Shown: with a colon\n---\n");
		let opened = false;
		core.openEditor = async () => {
			opened = true;
			return true;
		};

		expect(await core.editTaskInTui(task.id, undefined, task)).toMatchObject({ changed: false, reason: "unreadable" });
		expect(opened).toBe(false);
	});

	it("checks the assignment outside the editor, stamps a confirmed save and preserves raw YAML", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Editor", assignee: ["@original"] }, false);
		core.openEditor = async (path) => {
			const raw = await Bun.file(path).text();
			await Bun.write(
				path,
				raw.replace("@original", "@new").replace("status: To Do", "status: Done\nextra: 'keep' # keep"),
			);
			return true;
		};
		let confirmed = false;
		const result = await core.editTaskInTui("1", undefined, undefined, async (message) => {
			expect(message).toContain("@original");
			confirmed = true;
			return true;
		});
		expect(confirmed).toBe(true);
		expect(result.changed).toBe(true);
		const saved = await core.fs.loadTask("TASK-1");
		expect(saved?.assignee).toEqual(["@new"]);
		expect(saved?.fieldUpdatedAt?.assignee).toBeDefined();
		expect(saved?.fieldUpdatedAt?.status).toBeDefined();
		expect(await Bun.file(saved?.filePath ?? "").text()).toContain("extra: 'keep' # keep");
	});

	it("rejects a competing dependency edit that would close a cycle", async () => {
		const first = new Core(testDir);
		await first.createTaskFromInput({ title: "First" }, false);
		await first.createTaskFromInput({ title: "Second" }, false);
		const save = first.fs.saveTask.bind(first.fs);
		first.fs.saveTask = async (task) => {
			await expect(
				new Core(testDir).updateTaskFromInput("TASK-2", { addDependencies: ["TASK-1"] }, false),
			).rejects.toThrow();
			return save(task);
		};
		await first.updateTaskFromInput("TASK-1", { addDependencies: ["TASK-2"] }, false);
		const reader = new Core(testDir).fs;
		expect((await reader.loadTask("TASK-1"))?.dependencies).toEqual(["TASK-2"]);
		expect((await reader.loadTask("TASK-2"))?.dependencies).toEqual([]);
	});

	it("serializes create-time writes and assigns unique ids by default", async () => {
		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredSave = createDeferred<void>();
		const releaseFirstSave = createDeferred<void>();
		const secondEnteredSave = createDeferred<void>();
		let saveEntries = 0;

		const patchSaveTask = (core: Core) => {
			const original = core.fs.saveTask.bind(core.fs);
			core.fs.saveTask = (async (task: Task): Promise<string> => {
				saveEntries += 1;
				if (task.title === "Alpha") {
					firstEnteredSave.resolve();
					await releaseFirstSave.promise;
				}
				if (task.title === "Beta") {
					secondEnteredSave.resolve();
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
		await secondEnteredSave.promise;

		expect(new Set([createdA.task.id, createdB.task.id]).size).toBe(2);
		expect([createdA.task.id, createdB.task.id].sort()).toEqual(["TASK-1", "TASK-2"]);
	});

	it("assigns unique ids when two draft promotions race", async () => {
		const setup = new Core(testDir);
		await setup.createTaskFromInput({ title: "Draft A", status: "Draft" }, false);
		await setup.createTaskFromInput({ title: "Draft B", status: "Draft" }, false);

		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredSave = createDeferred<void>();
		const releaseFirstSave = createDeferred<void>();
		let saveEntries = 0;

		const patchSaveTask = (core: Core) => {
			const original = core.fs.saveTask.bind(core.fs);
			core.fs.saveTask = (async (task: Task): Promise<string> => {
				saveEntries += 1;
				if (task.title === "Draft A") {
					firstEnteredSave.resolve();
					await releaseFirstSave.promise;
				}
				return await original(task);
			}) as typeof core.fs.saveTask;
		};

		patchSaveTask(first);
		patchSaveTask(second);

		const promoteA = first.promoteDraft("draft-1", false);
		await firstEnteredSave.promise;

		const promoteB = second.promoteDraft("draft-2", false);
		await Promise.resolve();
		await Promise.resolve();
		expect(saveEntries).toBe(1);

		releaseFirstSave.resolve();
		await Promise.all([promoteA, promoteB]);

		const tasks = await setup.fs.listTasks();
		expect(tasks.map((task) => task.id)).toEqual(["TASK-1", "TASK-2"]);
		expect(tasks.map((task) => task.title)).toEqual(["Draft A", "Draft B"]);
	});

	it("assigns unique ids when two task demotions race", async () => {
		const setup = new Core(testDir);
		await setup.createTaskFromInput({ title: "Task A" }, false);
		await setup.createTaskFromInput({ title: "Task B" }, false);

		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredSave = createDeferred<void>();
		const releaseFirstSave = createDeferred<void>();
		let saveEntries = 0;

		const patchSaveDraft = (core: Core) => {
			const original = core.fs.saveDraft.bind(core.fs);
			core.fs.saveDraft = (async (task: Task): Promise<string> => {
				saveEntries += 1;
				if (task.title === "Task A") {
					firstEnteredSave.resolve();
					await releaseFirstSave.promise;
				}
				return await original(task);
			}) as typeof core.fs.saveDraft;
		};

		patchSaveDraft(first);
		patchSaveDraft(second);

		const demoteA = first.demoteTask("task-1", false);
		await firstEnteredSave.promise;

		const demoteB = second.demoteTask("task-2", false);
		await Promise.resolve();
		await Promise.resolve();
		expect(saveEntries).toBe(1);

		releaseFirstSave.resolve();
		await Promise.all([demoteA, demoteB]);

		const drafts = await setup.fs.listDrafts();
		expect(drafts.map((draft) => draft.id)).toEqual(["DRAFT-1", "DRAFT-2"]);
		expect(drafts.map((draft) => draft.title)).toEqual(["Task A", "Task B"]);
	});

	it("assigns unique ids when two milestone creations race", async () => {
		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredWrite = createDeferred<void>();
		const releaseFirstWrite = createDeferred<void>();
		let writeEntries = 0;
		const originalWrite = Bun.write;
		const milestonePathPrefix = `${testDir}/backlog/milestones/`.replace(/\\/g, "/");

		Bun.write = (async (...args: Parameters<typeof Bun.write>) => {
			const targetPath = String(args[0]).replace(/\\/g, "/");
			if (targetPath.includes(milestonePathPrefix)) {
				writeEntries += 1;
				if (targetPath.includes("alpha-milestone")) {
					firstEnteredWrite.resolve();
					await releaseFirstWrite.promise;
				}
			}
			return await originalWrite(...args);
		}) as typeof Bun.write;

		try {
			const firstCreate = first.createMilestone("Alpha Milestone");
			await firstEnteredWrite.promise;

			const secondCreate = second.createMilestone("Beta Milestone");
			await Promise.resolve();
			await Promise.resolve();
			expect(writeEntries).toBe(1);

			releaseFirstWrite.resolve();
			const [createdA, createdB] = await Promise.all([firstCreate, secondCreate]);

			expect(new Set([createdA.id, createdB.id]).size).toBe(2);
			expect([createdA.id, createdB.id].sort()).toEqual(["m-0", "m-1"]);
		} finally {
			Bun.write = originalWrite;
		}
	});

	it("returns a user-facing error when the create lock times out", async () => {
		const core = new Core(testDir);
		const lockEntered = createDeferred<void>();
		const releaseLock = createDeferred<void>();

		const heldLock = core.fs.withCreateLock(
			async () => {
				lockEntered.resolve();
				await releaseLock.promise;
			},
			{ timeoutMs: 5_000, retryDelayMs: 25, staleMs: 5_000 },
		);
		await lockEntered.promise;

		await expect(
			core.fs.withCreateLock(async () => undefined, {
				timeoutMs: 100,
				retryDelayMs: 25,
				staleMs: 5_000,
			}),
		).rejects.toThrow(CREATE_LOCK_ERROR_MESSAGE);

		releaseLock.resolve();
		await heldLock;
	});
});
