import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { EventEmitter } from "node:events";
import * as nodeFs from "node:fs";
import * as nodeFsPromises from "node:fs/promises";
import { mkdir, rename, symlink, unlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { ContentStore } from "../core/content-store.ts";
import { serializeTask } from "../markdown/serializer.ts";
import type { Task } from "../types/index.ts";
import { watchTasks } from "../utils/task-watcher.ts";
import { getTestCliPath } from "./test-cli.ts";
import {
	createUniqueTestDir,
	getPlatformTimeout,
	initializeTestProject,
	safeCleanup,
	sleep,
	waitUntil,
	withTimeout,
} from "./test-utils.ts";

type WatchCallback = (eventType: string, filename: string | Buffer | null) => void;

function sampleTask(id: string, title: string, status = "To Do"): Task {
	return {
		id,
		title,
		status,
		assignee: [],
		createdDate: "2026-07-14 00:00",
		labels: [],
		dependencies: [],
		rawContent: "## Description\n\nWatcher fixture",
	};
}

describe("task watcher reconciliation", () => {
	let testDir: string;
	let core: Core;
	let watcherCallback: WatchCallback;
	let watchSpy: ReturnType<typeof spyOn>;
	let stopWatcher: (() => void) | undefined;

	beforeEach(async () => {
		testDir = createUniqueTestDir("task-watcher");
		core = new Core(testDir);
		await core.filesystem.ensureBacklogStructure();
		watchSpy = spyOn(nodeFs, "watch").mockImplementation(((
			_path: Parameters<typeof nodeFs.watch>[0],
			...args: unknown[]
		) => {
			const callback = args.findLast((argument) => typeof argument === "function");
			if (typeof callback !== "function") throw new Error("Expected task watcher callback");
			if (String(_path) === core.fs.tasksDir) watcherCallback = callback as WatchCallback;
			const watcher = new EventEmitter() as EventEmitter & { close(): void };
			watcher.close = () => {};
			return watcher as unknown as nodeFs.FSWatcher;
		}) as typeof nodeFs.watch);
	});

	afterEach(async () => {
		stopWatcher?.();
		core.disposeContentStore();
		watchSpy.mockRestore();
		await safeCleanup(testDir);
	});

	// A live session of `core` reads every record once more after its start. That read could show an edit that the
	// check once a second misses, so the tests of linked files open only the store.
	async function openStoreWithoutExtraRead(): Promise<ContentStore> {
		const store = new ContentStore(core.fs, undefined, true);
		stopWatcher = () => store.dispose();
		await store.ensureInitialized();
		return store;
	}

	it("recovers a partial create after one filesystem event and publishes it once", async () => {
		const fileName = "task-1 - Partial-create.md";
		const filePath = join(core.filesystem.tasksDir, fileName);
		const added: Task[] = [];
		let resolveAdded: (() => void) | undefined;
		const published = new Promise<void>((resolve) => {
			resolveAdded = resolve;
		});
		const handle = watchTasks(await core.openLiveSession(), {
			onTaskAdded(task) {
				added.push(task);
				resolveAdded?.();
			},
		});
		stopWatcher = handle.stop;

		await Bun.write(filePath, "---\nid: task-1\n");
		watcherCallback("rename", fileName);
		setTimeout(() => void Bun.write(filePath, serializeTask(sampleTask("task-1", "Recovered create"))), 90);

		await withTimeout(published, "partial task create publication", getPlatformTimeout(1200));
		expect(added.map((task) => task.title)).toEqual(["Recovered create"]);

		watcherCallback("change", fileName);
		await sleep(150);
		expect(added).toHaveLength(1);
	});

	it("discovers a partial atomic create from one temporary-file event", async () => {
		const fileName = "task-7 - Atomic-create.md";
		const filePath = join(core.filesystem.tasksDir, fileName);
		let resolveAdded: ((task: Task) => void) | undefined;
		const added = new Promise<Task>((resolve) => {
			resolveAdded = resolve;
		});
		const handle = watchTasks(await core.openLiveSession(), {
			onTaskAdded(task) {
				resolveAdded?.(task);
			},
		});
		stopWatcher = handle.stop;

		await Bun.write(filePath, "---\nid: task-7\n");
		watcherCallback("rename", ".task-7.atomic-write");
		setTimeout(() => void Bun.write(filePath, serializeTask(sampleTask("task-7", "Atomic create"))), 90);

		const task = await withTimeout(added, "temporary-file task create publication", getPlatformTimeout(1200));
		expect(task.title).toBe("Atomic create");
	});

	it("recovers a partial edit after one filesystem event", async () => {
		const original = sampleTask("task-2", "Original title");
		const fileName = "task-2 - Original-title.md";
		const filePath = join(core.filesystem.tasksDir, fileName);
		await Bun.write(filePath, serializeTask(original));
		const initial = await core.filesystem.loadTask(original.id);
		if (!initial) throw new Error("Expected initial task");

		let resolveChanged: ((task: Task) => void) | undefined;
		const changed = new Promise<Task>((resolve) => {
			resolveChanged = resolve;
		});
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskChanged(task) {
					resolveChanged?.(task);
				},
			},
			[initial],
		);
		stopWatcher = handle.stop;

		await Bun.write(filePath, "---\nid: task-2\ntitle: Original title\n");
		watcherCallback("change", fileName);
		setTimeout(() => void Bun.write(filePath, serializeTask(sampleTask("task-2", "Edited title", "In Progress"))), 90);

		const task = await withTimeout(changed, "partial task edit publication", getPlatformTimeout(1200));
		expect(task.title).toBe("Edited title");
		expect(task.status).toBe("In Progress");
	});

	it("shares corpus reads across a burst of task edits", async () => {
		const taskCount = 40;
		const fileNames: string[] = [];
		for (let index = 1; index <= taskCount; index++) {
			const fileName = `task-${index} - Burst-${index}.md`;
			fileNames.push(fileName);
			await Bun.write(
				join(core.filesystem.tasksDir, fileName),
				serializeTask(sampleTask(`task-${index}`, `Burst ${index}`)),
			);
		}
		const initialTasks = await core.filesystem.listTasks();
		const changedStatuses = new Map<string, string>();
		const allChanged = Promise.withResolvers<void>();
		const listTasksSpy = spyOn(core.filesystem, "listTasks");
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskChanged(task) {
					changedStatuses.set(task.id, task.status);
					if (changedStatuses.size === taskCount) allChanged.resolve();
				},
			},
			initialTasks,
		);
		stopWatcher = handle.stop;

		// A checkout or rebase rewrites every task file at once.
		for (const [index, fileName] of fileNames.entries()) {
			await Bun.write(
				join(core.filesystem.tasksDir, fileName),
				serializeTask(sampleTask(`task-${index + 1}`, `Burst ${index + 1}`, "Done")),
			);
		}
		for (const fileName of fileNames) watcherCallback("change", fileName);

		await withTimeout(allChanged.promise, "burst task edit publication", getPlatformTimeout(5000));
		expect(changedStatuses).toEqual(new Map(initialTasks.map((task) => [task.id, "Done"])));
		// A burst must not require a separate directory scan for each changed file.
		expect(listTasksSpy.mock.calls.length).toBeLessThan(taskCount);
	});

	it("publishes the latest status when another edit arrives during a read", async () => {
		const task = sampleTask("task-1", "Overlapping edits");
		const fileName = "task-1 - Overlapping-edits.md";
		const path = join(core.filesystem.tasksDir, fileName);
		await Bun.write(path, serializeTask(task));
		const initial = await core.filesystem.listTasks();

		const firstRead = Promise.withResolvers<void>();
		const releaseRead = Promise.withResolvers<void>();
		await core.openLiveSession();
		const read = core.filesystem.readActiveTaskFile.bind(core.filesystem);
		const spy = spyOn(core.filesystem, "readActiveTaskFile").mockImplementationOnce(async (path) => {
			const loaded = await read(path);
			firstRead.resolve();
			await releaseRead.promise;
			return loaded;
		});
		const statuses: string[] = [];
		const finished = Promise.withResolvers<void>();
		stopWatcher = watchTasks(
			await core.openLiveSession(),
			{
				onTaskChanged(task) {
					statuses.push(task.status);
					if (task.status === "Done") finished.resolve();
				},
			},
			initial,
		).stop;

		try {
			await Bun.write(path, serializeTask({ ...task, status: "In Progress" }));
			watcherCallback("change", fileName);
			await withTimeout(firstRead.promise, "a read of the first edit", getPlatformTimeout(1200));
			await Bun.write(path, serializeTask({ ...task, status: "Done" }));
			watcherCallback("change", fileName);
			releaseRead.resolve();
			await withTimeout(finished.promise, "latest status", getPlatformTimeout(1200));
			expect(statuses).toEqual(["Done"]);
		} finally {
			releaseRead.resolve();
			spy.mockRestore();
		}
	});

	it("confirms archive and delete absence from one event without duplicate removals", async () => {
		const archiveDir = join(testDir, "backlog", "archive", "tasks");
		await mkdir(archiveDir, { recursive: true });
		const tasks = [sampleTask("task-3", "Archived"), sampleTask("task-4", "Deleted")];
		const paths = tasks.map((task) => join(core.filesystem.tasksDir, `${task.id} - ${task.title}.md`));
		await Promise.all(paths.map((path, index) => Bun.write(path, serializeTask(tasks[index] as Task))));
		const initialTasks = await core.filesystem.listTasks();
		const removed: string[] = [];
		let resolveRemoved: (() => void) | undefined;
		const bothRemoved = new Promise<void>((resolve) => {
			resolveRemoved = resolve;
		});
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskRemoved(taskId) {
					removed.push(taskId);
					if (removed.length === 2) resolveRemoved?.();
				},
			},
			initialTasks,
		);
		stopWatcher = handle.stop;

		await rename(paths[0] as string, join(archiveDir, basename(paths[0] as string)));
		watcherCallback("rename", basename(paths[0] as string));
		await unlink(paths[1] as string);
		watcherCallback("rename", basename(paths[1] as string));

		await withTimeout(bothRemoved, "archive and delete publication", getPlatformTimeout(1500));
		watcherCallback("rename", basename(paths[0] as string));
		watcherCallback("rename", basename(paths[1] as string));
		await sleep(400);
		expect(removed.sort()).toEqual(["TASK-3", "TASK-4"]);
	});

	it("bounds retries for permanently incomplete content and stops pending work", async () => {
		const fileName = "task-5 - Incomplete.md";
		const filePath = join(core.filesystem.tasksDir, fileName);
		await Bun.write(filePath, "---\nid: task-5\n");
		const publications: string[] = [];
		const handle = watchTasks(await core.openLiveSession(), {
			onTaskAdded: (task) => {
				publications.push(task.id);
			},
			onTaskChanged: (task) => {
				publications.push(task.id);
			},
			onTaskRemoved: (taskId) => {
				publications.push(taskId);
			},
		});
		stopWatcher = handle.stop;

		watcherCallback("rename", fileName);
		await sleep(500);
		expect(publications).toEqual([]);

		watcherCallback("change", fileName);
		handle.stop();
		await Bun.write(filePath, serializeTask(sampleTask("task-5", "Too late")));
		await sleep(150);
		expect(publications).toEqual([]);
	});

	it("does not remove an existing task when its content is malformed", async () => {
		const task = sampleTask("task-9", "Malformed content");
		const fileName = "task-9 - Malformed-content.md";
		const filePath = join(core.filesystem.tasksDir, fileName);
		await Bun.write(filePath, serializeTask(task));
		const initial = await core.filesystem.loadTask(task.id);
		if (!initial) throw new Error("Expected initial task");

		const removed: string[] = [];
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskRemoved(taskId) {
					removed.push(taskId);
				},
			},
			[initial],
		);
		stopWatcher = handle.stop;

		await Bun.write(filePath, "---\nid: task-9\ntitle: [unterminated\n---\n");
		watcherCallback("change", fileName);
		await sleep(500);

		expect(removed).toEqual([]);
	});

	it("does not remove an existing task after persistent read failures", async () => {
		const task = sampleTask("task-10", "Unreadable content");
		const fileName = "task-10 - Unreadable-content.md";
		await Bun.write(join(core.filesystem.tasksDir, fileName), serializeTask(task));
		const initial = await core.filesystem.loadTask(task.id);
		if (!initial) throw new Error("Expected initial task");
		await core.openLiveSession();
		const loadTaskSpy = spyOn(core.filesystem, "readActiveTaskFile").mockRejectedValue(new Error("Cannot read file"));
		const removed: string[] = [];
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskRemoved(taskId) {
					removed.push(taskId);
				},
			},
			[initial],
		);
		stopWatcher = handle.stop;

		watcherCallback("change", fileName);
		await sleep(500);
		loadTaskSpy.mockRestore();

		expect(removed).toEqual([]);
	});

	it("preserves malformed files during directory reconciliation and removes true absence", async () => {
		const task = sampleTask("task-11", "Directory reconciliation");
		const fileName = "task-11 - Directory-reconciliation.md";
		const filePath = join(core.filesystem.tasksDir, fileName);
		await Bun.write(filePath, serializeTask(task));
		const initial = await core.filesystem.loadTask(task.id);
		if (!initial) throw new Error("Expected initial task");
		const removed: string[] = [];
		let resolveRemoved: (() => void) | undefined;
		const published = new Promise<void>((resolve) => {
			resolveRemoved = resolve;
		});
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskRemoved(taskId) {
					removed.push(taskId);
					resolveRemoved?.();
				},
			},
			[initial],
		);
		stopWatcher = handle.stop;

		await Bun.write(filePath, "---\nid: task-11\ntitle: [unterminated\n---\n");
		await Bun.write(join(core.filesystem.tasksDir, "task-12 - New.md"), serializeTask(sampleTask("task-12", "New")));
		watcherCallback("rename", ".atomic-write");
		await sleep(500);
		expect(removed).toEqual([]);
		const store = await core.getContentStore();
		expect(store.resolveTaskForRead("11")).toMatchObject({ status: "found", task: { title: task.title } });
		expect(store.resolveTaskForRead("12")).toMatchObject({ status: "found", task: { title: "New" } });

		await unlink(filePath);
		watcherCallback("rename", ".atomic-write");
		await withTimeout(published, "directory reconciliation removal", getPlatformTimeout(1500));
		expect(removed).toEqual(["TASK-11"]);
	});

	it("does not reconcile branch-only tasks from the current checkout watcher", async () => {
		const removed: string[] = [];
		const branchTask = { ...sampleTask("TASK-8", "Other branch"), branch: "feature/other-worktree" };
		core.loadTasks = async () => [branchTask];
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskRemoved(taskId) {
					removed.push(taskId);
				},
			},
			[branchTask],
		);
		stopWatcher = handle.stop;

		watcherCallback("rename", ".unrelated-atomic-write");
		await sleep(400);
		expect(removed).toEqual([]);
	});

	it("reads every record once more after the last watcher of a session has started", async () => {
		await $`git init`.cwd(testDir).quiet();
		const files = {
			"task-7": join(core.fs.tasksDir, "task-7 - Edited.md"),
			"doc-7": join(core.fs.docsDir, "edited.md"),
			"decision-7": join(core.fs.decisionsDir, "edited.md"),
		};
		const write = (title: string) => {
			for (const [id, path] of Object.entries(files))
				nodeFs.writeFileSync(path, `---\nid: ${id}\ntitle: ${title}\nstatus: To Do\n---\n`);
		};
		write("Before");
		// The watchers here never report anything. Edit the files when the first branch check starts to
		// watch the Git folder, because a new session starts its last watchers there.
		const startWatcher = watchSpy.getMockImplementation();
		watchSpy.mockImplementation((path: string, ...args: unknown[]) => {
			if (basename(path) === ".git") write("After");
			return startWatcher?.(path, ...args);
		});

		const store = await core.openLiveSession();
		const taskReads = spyOn(store, "refreshTasks");
		const contentReads = spyOn(store, "refreshContentRecords");
		const titles = () =>
			[store.getTasks(), store.getDocuments(), store.getDecisions()].map(([record]) => record?.title);
		expect(titles()).toEqual(["Before", "Before", "Before"]);
		await waitUntil(
			() => titles().every((title) => title === "After"),
			"show the edits without an event",
			getPlatformTimeout(4000),
		);

		// An idle session does not keep reading. This is longer than the pause between two checks.
		await sleep(1200);
		expect(taskReads).toHaveBeenCalledTimes(1);
		expect(contentReads).toHaveBeenCalledTimes(1);
	});

	// Creating file symlinks on Windows needs extra privileges.
	it.skipIf(process.platform === "win32")("shows edits to linked files and stays quiet while idle", async () => {
		const outside = join(testDir, "outside");
		const folders = { "task-7": core.fs.tasksDir, "doc-7": core.fs.docsDir, "decision-7": core.fs.decisionsDir };
		const write = async (title: string) => {
			for (const id of Object.keys(folders))
				await Bun.write(join(outside, `${id}.md`), `---\nid: ${id}\ntitle: ${title}\nstatus: To Do\n---\n`);
		};
		await write("Before");
		for (const [id, folder] of Object.entries(folders))
			await symlink(join(outside, `${id}.md`), join(folder, `${id}.md`));
		await symlink(core.fs.docsDir, join(core.fs.docsDir, "loop"));
		await symlink("missing.md", join(core.fs.docsDir, "broken.md"));
		const log = join(outside, "app.log");
		await Bun.write(log, "Start");
		await symlink(log, join(core.fs.tasksDir, "app.log"));
		const plainTask = join(core.fs.tasksDir, "task-8.md");
		await Bun.write(plainTask, serializeTask(sampleTask("task-8", "Plain")));

		const store = await openStoreWithoutExtraRead();
		const titles = () =>
			[store.getTasks(), store.getDocuments(), store.getDecisions()].map(([record]) => record?.title);
		expect(titles()).toEqual(["Before", "Before", "Before"]);
		await write("After");
		await waitUntil(
			() => titles().every((title) => title === "After"),
			"show the edits to linked files",
			getPlatformTimeout(4000),
		);

		// While idle, the check looks only at folders and links, and reads no record.
		const reads = (["listTasks", "listDocuments", "listDecisions"] as const).map((name) => spyOn(core.fs, name));
		const stat = spyOn(nodeFsPromises, "stat");
		const checks = (path: string) => stat.mock.calls.filter(([checked]) => checked === path).length;
		try {
			await Bun.write(log, "A growing log is no record");
			const linkedDocument = join(core.fs.docsDir, "doc-7.md");
			await waitUntil(() => checks(linkedDocument) > 1, "check the linked document twice", getPlatformTimeout(4000));
			for (const read of reads) expect(read).not.toHaveBeenCalled();
			expect(checks(plainTask)).toBe(0);
		} finally {
			stat.mockRestore();
		}
	});

	it("shows the first document of an empty linked folder", async () => {
		const outside = join(testDir, "guides");
		await mkdir(outside);
		// Junctions link directories on Windows without extra privileges; elsewhere they are symlinks.
		await symlink(outside, join(core.fs.docsDir, "guides"), "junction");
		const store = await openStoreWithoutExtraRead();
		await Bun.write(join(outside, "doc-7.md"), "---\nid: doc-7\ntitle: First\n---\n");
		await waitUntil(
			() => store.getDocuments()[0]?.title === "First",
			"show the first document in the linked folder",
			getPlatformTimeout(4000),
		);
		await Bun.write(join(outside, "doc-7.md"), "---\nid: doc-7\ntitle: Edited\n---\n");
		await waitUntil(
			() => store.getDocuments()[0]?.title === "Edited",
			"show the first edit without a second write",
			getPlatformTimeout(4000),
		);
	});

	it("shows the first document in an empty subfolder behind a link", async () => {
		const outside = join(testDir, "guides");
		await mkdir(join(outside, "deep"), { recursive: true });
		await symlink(outside, join(core.fs.docsDir, "guides"), "junction");
		const store = await openStoreWithoutExtraRead();
		await Bun.write(join(outside, "deep", "doc-7.md"), "---\nid: doc-7\ntitle: First\n---\n");
		await waitUntil(
			() => store.getDocuments()[0]?.title === "First",
			"show the first document in the nested folder",
			getPlatformTimeout(4000),
		);
	});

	it("shows edits in a document folder that is moved out and linked back while open", async () => {
		const inside = join(core.fs.docsDir, "guides");
		const outside = join(testDir, "guides");
		const write = (folder: string, title: string) =>
			Bun.write(join(folder, "doc-7.md"), `---\nid: doc-7\ntitle: ${title}\n---\n`);
		await write(inside, "Before");
		const store = await openStoreWithoutExtraRead();
		// The check runs once a second. Let it see the folder before and after the move.
		await sleep(1100);
		await rename(inside, outside);
		await symlink(outside, inside, "junction");
		await sleep(1100);
		await write(outside, "After");
		await waitUntil(
			() => store.getDocuments()[0]?.title === "After",
			"show the edit in the linked folder",
			getPlatformTimeout(4000),
		);
	});

	it("reconciles an atomic CLI edit through a real filesystem watcher", async () => {
		watchSpy.mockRestore();
		await initializeTestProject(core, "Real task watcher");
		const original = sampleTask("task-6", "Real watcher");
		const filePath = join(core.filesystem.tasksDir, "task-6 - Real-watcher.md");
		await Bun.write(filePath, serializeTask(original));
		const initial = await core.filesystem.loadTask(original.id);
		if (!initial) throw new Error("Expected real watcher task");

		let resolveChanged: ((task: Task) => void) | undefined;
		const changed = new Promise<Task>((resolve) => {
			resolveChanged = resolve;
		});
		const handle = watchTasks(
			await core.openLiveSession(),
			{
				onTaskChanged(task) {
					resolveChanged?.(task);
				},
			},
			[initial],
		);
		stopWatcher = handle.stop;

		const cliPath = getTestCliPath();
		await $`bun ${cliPath} task edit task-6 --status ${"In Progress"} --plain`.cwd(testDir).quiet();
		const task = await withTimeout(changed, "real atomic CLI edit", getPlatformTimeout(2000));
		expect(task.status).toBe("In Progress");
	});
});
