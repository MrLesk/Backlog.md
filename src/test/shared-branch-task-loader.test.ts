import { describe, expect, it, spyOn } from "bun:test";
import { mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import type { GitBranchTip, GitOperations } from "../git/operations.ts";
import type { BacklogConfig, Task } from "../types/index.ts";
import { pinTimeZone } from "./pin-timezone.ts";
import { getTestCliPath } from "./test-cli.ts";
import {
	createUniqueTestDir,
	initializeFilesystemTestProject,
	initializeTestProject,
	safeCleanup,
} from "./test-utils.ts";

pinTimeZone("Asia/Taipei");

const config: BacklogConfig = {
	projectName: "Loader test",
	statuses: ["To Do", "In Progress", "Done"],
	labels: [],
	dateFormat: "YYYY-MM-DD",
	checkActiveBranches: true,
	activeBranchDays: 30,
	remoteOperations: true,
	prefixes: { task: "task" },
};

function taskMarkdown(id: string, title: string, createdDate = "2026-08-10"): string {
	return `---
id: ${id}
title: ${title}
status: To Do
assignee: []
created_date: ${createdDate}
labels: []
dependencies: []
---

## Description

Cached branch task`;
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
	let resolve = () => {};
	const promise = new Promise<void>((accept) => {
		resolve = accept;
	});
	return { promise, resolve };
}

describe("shared immutable branch task loading", () => {
	async function withRepository(run: (core: Core, root: string) => Promise<void>): Promise<void> {
		const root = createUniqueTestDir("branch-deltas");
		const core = new Core(root);
		try {
			await mkdir(root, { recursive: true });
			await $`git init -b main`.cwd(root).quiet();
			await initializeTestProject(core, "Branch deltas", true);
			await core.fs.saveConfig({ ...config, remoteOperations: false });
			await $`git add backlog`.cwd(root).quiet();
			await $`git commit -m initial`.cwd(root).quiet();
			await run(core, root);
		} finally {
			core.disposeContentStore();
			await safeCleanup(root);
		}
	}

	/** Saves a record as another program does. A read notices the save by the new time of the folder. Some file systems
	 * store times in steps, so the save waits for the next one. */
	async function saveRecord(path: string, text: string): Promise<void> {
		await Bun.sleep(20);
		await Bun.write(`${path}.tmp`, text);
		await rename(`${path}.tmp`, path);
	}

	async function branch(root: string, name: string, id: number, title: string, createdDate?: string): Promise<void> {
		await $`git switch -c ${name} main`.cwd(root).quiet();
		await Bun.write(
			join(root, "backlog", "tasks", `task-${id} - Shared.md`),
			taskMarkdown(`TASK-${id}`, title, createdDate),
		);
		await $`git add backlog`.cwd(root).quiet();
		await $`git commit -m ${name}`.cwd(root).quiet();
		await $`git switch main`.cwd(root).quiet();
	}

	it("refuses independent creations at the identical ID and path, including a write", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "first", 1, "Independent one");
			await branch(root, "second", 1, "Independent two");
			await branch(root, "other", 2, "Ready to start");
			await branch(root, "third", 3, "Independent three", "2026-08-10T10:00:00Z");
			await branch(root, "fourth", 3, "Independent one second later", "2026-08-10T10:00:01Z");
			const listed = await $`bun ${getTestCliPath()} task list --json`.cwd(root).quiet();
			expect(listed.json().tasks).toContainEqual(expect.objectContaining({ id: "TASK-1", isReady: false }));
			expect(listed.stderr.toString()).toMatch(/TASK-1.*backlog doctor/);
			const ready = await $`bun ${getTestCliPath()} task list --ready --json`.cwd(root).quiet();
			expect(ready.json().tasks).toMatchObject([{ id: "TASK-2", isReady: true }]);
			await expect(core.getTask("1")).rejects.toThrow(/ambiguous/i);
			await expect(core.getTask("3")).rejects.toThrow(/ambiguous/i);
			await $`git switch first`.cwd(root).quiet();
			await expect(core.getTask("1")).rejects.toThrow(/ambiguous/i);
			await expect(core.updateTaskFromInput("1", { status: "Done" }, false)).rejects.toThrow(/ambiguous/i);
			expect((await core.fs.loadTask("1"))?.status).toBe("To Do");
		});
	});

	it("refuses restore and delete when an independent branch task claims the archived ID", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "independent", 1, "Other task");
			const path = join(root, "backlog", "archive", "tasks", "task-1 - Archived.md");
			await Bun.write(path, taskMarkdown("TASK-1", "Archived task").replace("2026-08-10", "2026-07-01"));
			await expect(core.getTask("1")).rejects.toThrow(/ambiguous/i);
			await expect(core.restoreTask("1", false)).rejects.toThrow(/ambiguous/i);
			await expect(core.deleteTask("1", false)).rejects.toThrow(/ambiguous/i);
			expect(await Bun.file(path).text()).toContain("Archived task");
		});
	});

	it("shows old independent work by default, honors an explicit age limit and still reserves its ID", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "old", 27, "Still needed");
			await $`git switch old`.cwd(root).quiet();
			const past = "2010-01-01T10:00:00Z";
			await $`git commit --amend --no-edit`
				.cwd(root)
				.env({ ...process.env, GIT_COMMITTER_DATE: past })
				.quiet();
			await $`git switch main`.cwd(root).quiet();
			await core.fs.saveConfig({ ...config, remoteOperations: false, activeBranchDays: undefined });
			expect((await core.queryTasks()).map((task) => task.id)).toEqual(["TASK-27"]);
			await core.fs.saveConfig({ ...config, remoteOperations: false, activeBranchDays: 30 });
			expect(await core.queryTasks()).toEqual([]);
			expect((await core.createTaskFromInput({ title: "Next" }, false)).task.id).toBe("TASK-28");
		});
	});

	it("propagates Git history failures without caching an empty branch result", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "first", 1, "Independent");
			const read = core.git.readGit.bind(core.git);
			core.git.readGit = async (args, input, cwd) => {
				if (args[0] === "log") throw new Error("history unavailable");
				return read(args, input, cwd);
			};
			await expect(core.loadTasks()).rejects.toThrow("history unavailable");
			core.git.readGit = read;
			expect((await core.loadTasks()).map((row) => row.id)).toEqual(["TASK-1"]);
		});
	});

	it("shares a tree and blob batch across equal tips and reuses bytes after an unrelated commit", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "topic", 1, "A multilingual title • こんにちは");
			await $`git branch alias topic`.cwd(root).quiet();
			await branch(root, "feature/HEADERS", 2, "Second");
			const batches: string[][] = [];
			const commands: string[] = [];
			const read = core.git.readBlobs.bind(core.git);
			const git = core.git.readGit.bind(core.git);
			core.git.readBlobs = async (keys) => {
				batches.push([...keys]);
				return read(keys);
			};
			core.git.readGit = async (args, input, cwd) => {
				commands.push(args[0] ?? "");
				return git(args, input, cwd);
			};
			const expected = ["A multilingual title • こんにちは", "Second"];
			expect((await core.loadTasks()).map((row) => row.title)).toEqual(expected);
			expect(batches.map((keys) => keys.length)).toEqual([2]);
			expect(commands.filter((name) => name === "diff-tree")).toHaveLength(1);
			expect((await core.loadTasks()).map((row) => row.title)).toEqual(expected);
			expect(commands.filter((name) => name === "diff-tree")).toHaveLength(1);
			await $`git switch topic`.cwd(root).quiet();
			await $`git commit --allow-empty -m unrelated`.cwd(root).quiet();
			await $`git switch main`.cwd(root).quiet();
			expect((await core.loadTasks()).map((row) => row.title)).toEqual(expected);
			expect(batches).toHaveLength(1);
		});
	});

	it("reuses unchanged blobs when a task moves from active to archived", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "topic", 1, "First");
			const read = core.git.readBlobs.bind(core.git);
			const keys: string[] = [];
			core.git.readBlobs = async (batch) => {
				keys.push(...batch);
				return read(batch);
			};
			expect((await core.queryTasks()).map((row) => row.id)).toEqual(["TASK-1"]);
			await $`git switch topic`.cwd(root).quiet();
			await mkdir(join(root, "backlog", "archive", "tasks"), { recursive: true });
			await $`git mv "backlog/tasks/task-1 - Shared.md" backlog/archive/tasks/`.cwd(root).quiet();
			await $`git commit -m move`.cwd(root).quiet();
			await $`git switch main`.cwd(root).quiet();
			expect(await core.queryTasks()).toEqual([]);
			expect((await core.loadTasks(undefined, undefined, { includeArchived: true }))[0]?.source).toBe("archived");
			expect(keys).toHaveLength(1);
		});
	});

	it("resolves new local copies and their removal against the cached branch bytes", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "topic", 1, "From branch");
			await branch(root, "unrelated", 2, "Other");
			expect((await core.getTask("1"))?.title).toBe("From branch");
			const read = core.git.readBlobs.bind(core.git);
			const keys: string[] = [];
			core.git.readBlobs = async (batch) => {
				keys.push(...batch);
				return read(batch);
			};
			const path = join(root, "backlog", "tasks", "task-1 - Different.md");
			await Bun.write(path, taskMarkdown("TASK-1", "Conflicting ID"));
			await expect(core.getTask("1")).rejects.toThrow(/ambiguous/i);
			await Bun.file(path).delete();
			expect((await core.getTask("1"))?.title).toBe("From branch");
			expect(keys).toHaveLength(0);
		});
	});

	it("keeps a failed fetch visible to a new reader during the shared cooldown", async () => {
		await withRepository(async (core, root) => {
			await core.fs.saveConfig({ ...config, remoteOperations: true });
			await $`git remote add origin ${join(root, "unreachable.git")}`.cwd(root).quiet();
			const next = new Core(root);
			const warning = spyOn(console, "error").mockImplementation(() => {});
			try {
				await core.queryTasks();
				await next.queryTasks();
				expect(warning.mock.calls.filter(([text]) => String(text).includes("last fetched"))).toHaveLength(2);
				await expect(next.createTaskFromInput({ title: "Missing remote" }, false)).rejects.toThrow("origin");
			} finally {
				warning.mockRestore();
				next.disposeContentStore();
			}
		});
	});
	it("does not allocate from a filename alone when the corresponding branch bytes are missing", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "partial", 9, "Unavailable");
			core.git.readBlobs = async () => new Map();
			await expect(core.createTaskFromInput({ title: "Unsafe" }, false)).rejects.toThrow(/branch|object/i);
			expect(await core.fs.listTasks()).toEqual([]);
		});
	});

	it("retries missing objects without rereading healthy blobs or publishing a false complete snapshot", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "healthy", 1, "Healthy");
			await branch(root, "other", 2, "Other");
			const read = core.git.readBlobs.bind(core.git);
			const batches: number[] = [];
			core.git.readBlobs = async (keys) => {
				batches.push(keys.length);
				const bytes = await read(keys);
				if (batches.length === 1) {
					for (const [key, text] of bytes) {
						if (text.includes("Other")) bytes.delete(key);
					}
				}
				return bytes;
			};
			const warning = spyOn(console, "error").mockImplementation(() => {});
			try {
				expect((await core.queryTasks()).map((row) => row.title)).toEqual(["Healthy"]);
				expect(warning).toHaveBeenCalledWith(expect.stringContaining("incomplete"));
			} finally {
				warning.mockRestore();
			}
			expect((await core.queryTasks()).map((row) => row.title)).toEqual(["Healthy", "Other"]);
			expect((await core.queryTasks()).map((row) => row.title)).toEqual(["Healthy", "Other"]);
			expect(batches).toEqual([2, 1]);
		});
	});
	it("builds the Git-free working-copy corpus through lifecycle identity resolution", async () => {
		const core = new Core("/tmp/working-copy-task-corpus-test");
		const active: Task = {
			id: "TASK-1",
			title: "Active lifecycle",
			status: "To Do",
			assignee: [],
			createdDate: "2026-08-10",
			labels: [],
			dependencies: [],
			filePath: "/tmp/working-copy-task-corpus-test/backlog/tasks/task-1 - Shared.md",
		};
		const completed: Task = {
			...active,
			id: "TASK-001",
			title: "Completed lifecycle",
			status: "Done",
			filePath: "/tmp/working-copy-task-corpus-test/backlog/archive/tasks/task-1 - Shared.md",
		};
		core.fs.listTasks = async () => [active];
		core.fs.listArchivedTasks = async () => [completed];
		core.fs.loadConfig = async () => config;

		expect((await core.loadWorkingCopyTasks(true)).map((task) => task.title)).toEqual(["Active lifecycle"]);
	});

	it("does not repeat the stable ref snapshot after a cold list or task read", async () => {
		for (const read of ["list", "view"] as const) {
			const projectRoot = createUniqueTestDir(`cold-${read}-task-corpus`);
			const core = new Core(projectRoot, { enableWatchers: true });
			try {
				await initializeFilesystemTestProject(core, `Cold ${read} task corpus`);
				const savedConfig = await core.fs.loadConfig();
				if (!savedConfig) throw new Error("Expected test config");
				await core.fs.saveConfig({
					...savedConfig,
					filesystemOnly: false,
					checkActiveBranches: true,
					remoteOperations: false,
				});
				await core.fs.saveTask({
					id: "TASK-1",
					title: "Local task",
					status: "To Do",
					assignee: [],
					createdDate: "2026-08-10",
					labels: [],
					dependencies: [],
				});

				let tipCalls = 0;
				core.git.listRecentBranchTips = async () => {
					tipCalls += 1;
					return [{ name: "main", commit: "0".repeat(40), current: true }];
				};
				core.git.getRepositoryRoot = async () => null;

				if (read === "list") {
					const results = await Promise.all([core.queryTasks(), core.queryTasks()]);
					expect(results.map((tasks) => tasks.map((task) => task.id))).toEqual([["TASK-1"], ["TASK-1"]]);
				} else {
					const results = await Promise.all([core.getTask("TASK-1"), core.getTask("TASK-1")]);
					expect(results.map((task) => task?.title)).toEqual(["Local task", "Local task"]);
				}
				expect(tipCalls).toBe(2);
			} finally {
				core.disposeContentStore();
				await safeCleanup(projectRoot);
			}
		}
	});

	it("changes live visibility as the branch window moves, keeping old checked-out work and all IDs", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "old", 10, "An old task");
			const now = Date.now;
			try {
				expect((await core.queryTasks()).map((row) => row.id)).toEqual(["TASK-10"]);
				Date.now = () => now() + 32 * 86_400_000;
				expect(await core.queryTasks()).toEqual([]);
				expect(await core.generateNextId()).toBe("TASK-11");
				await $`git switch old`.cwd(root).quiet();
				expect((await core.queryTasks()).map((row) => row.id)).toEqual(["TASK-10"]);
			} finally {
				Date.now = now;
			}
		});
	});

	it("handles a detached head, an unborn branch and a switch back to main", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "feature", 1, "Feature task");
			await $`git switch --detach main`.cwd(root).quiet();
			expect((await core.getTask("1"))?.branch).toBe("feature");
			await $`git switch --orphan empty`.cwd(root).quiet();
			await core.fs.saveConfig({ ...config, remoteOperations: false });
			expect((await core.getTask("1"))?.branch).toBe("feature");
			await Bun.file(join(root, "backlog", "config.yml")).delete();
			await $`git switch feature`.cwd(root).quiet();
			expect((await core.getTask("1"))?.source).toBe("local");
		});
	});
	it("retries a cold load when the current branch advances after local tasks are read", async () => {
		const core = new Core("/tmp/current-tip-stability-test");
		const oldTask: Task = {
			id: "TASK-1",
			title: "Old working copy",
			status: "To Do",
			assignee: [],
			createdDate: "2026-08-10",
			labels: [],
			dependencies: [],
		};
		const newTask = { ...oldTask, title: "New working copy" };
		let localLoads = 0;
		let tipCalls = 0;
		core.fs.loadConfig = async () => ({ ...config, remoteOperations: false });
		core.fs.listArchivedTasks = async () => [];
		core.fs.listTasks = async () => (localLoads++ === 0 ? [oldTask] : [newTask]);
		core.git.listRecentBranchTips = async () => {
			tipCalls += 1;
			return [
				{
					name: "main",
					commit: (tipCalls === 1 ? "b" : "c").repeat(40),
					current: true,
				},
			];
		};
		core.git.getRepositoryRoot = async () => null;

		expect((await core.loadTasks()).map((task) => task.title)).toEqual(["New working copy"]);
		expect(localLoads).toBe(2);
		expect(tipCalls).toBe(3);
	});

	it("returns statistics metadata from the same stable config generation as its tasks", async () => {
		const core = new Core("/tmp/statistics-config-generation-test");
		const oldConfig = {
			...config,
			checkActiveBranches: false,
			statuses: ["Old", "Done"],
			priorities: ["Low"],
		};
		const newConfig = {
			...oldConfig,
			statuses: ["Queued", "Done"],
			priorities: ["Urgent"],
		};
		let configLoads = 0;
		core.fs.loadConfig = async () => (configLoads++ === 0 ? oldConfig : newConfig);
		core.fs.listArchivedTasks = async () => [];
		core.fs.listDrafts = async () => [];
		core.fs.listTasks = async () => [];
		core.git.getRepositoryRoot = async () => null;

		const statistics = await core.loadAllTasksForStatistics();

		expect(statistics.statuses).toEqual(["Queued", "Done"]);
		expect(statistics.priorities).toEqual(["Urgent"]);
	});

	it("does not let an old-root fetch lease suppress the new root", async () => {
		const core = new Core("/tmp/old-fetch-root");
		const oldFetchStarted = new Promise<void>((resolve) => {
			core.git.fetch = async () => {
				resolve();
				await oldFetchGate;
			};
		});
		let releaseOldFetch: () => void = () => {};
		const oldFetchGate = new Promise<void>((resolve) => {
			releaseOldFetch = resolve;
		});
		const internals = core as unknown as {
			refreshRemoteRefsForTaskRead: (loadedConfig: BacklogConfig) => Promise<void>;
		};
		const loadedConfig = { ...config, checkActiveBranches: true, remoteOperations: true };
		const oldRefresh = internals.refreshRemoteRefsForTaskRead(loadedConfig);
		await oldFetchStarted;

		core.reinitializeProjectRoot("/tmp/new-fetch-root");
		let newFetches = 0;
		core.git.fetch = async () => {
			newFetches += 1;
		};
		releaseOldFetch();
		await oldRefresh;
		await internals.refreshRemoteRefsForTaskRead(loadedConfig);

		expect(newFetches).toBe(1);
	});

	it("does not start an old-root fetch when the project moves during a forced refresh", async () => {
		const core = new Core("/tmp/forced-refresh-old-root");
		let oldFetches = 0;
		let releaseOldFetch: () => void = () => {};
		const oldFetchGate = new Promise<void>((resolve) => {
			releaseOldFetch = resolve;
		});
		const oldFetchStarted = new Promise<void>((resolve) => {
			core.git.fetch = async () => {
				oldFetches += 1;
				resolve();
				await oldFetchGate;
			};
		});
		const internals = core as unknown as {
			refreshRemoteRefsForTaskRead: (
				loadedConfig: BacklogConfig,
				git?: GitOperations,
				options?: { force?: boolean },
			) => Promise<void>;
		};
		const loadedConfig = { ...config, checkActiveBranches: true, remoteOperations: true };
		const oldGit = core.git;

		const readRefresh = internals.refreshRemoteRefsForTaskRead(loadedConfig);
		await oldFetchStarted;

		// Runs synchronously into its wait on the in-flight fetch, so the root moves
		// while the forced refresh is parked there.
		const forcedRefresh = internals.refreshRemoteRefsForTaskRead(loadedConfig, oldGit, { force: true });
		core.reinitializeProjectRoot("/tmp/forced-refresh-new-root");
		releaseOldFetch();
		await Promise.all([readRefresh, forcedRefresh]);

		// A second old-root fetch here would land in the new root's refresh slot, where a
		// new-root read could join it and skip the refresh it actually needs.
		expect(oldFetches).toBe(1);
	});

	it("retries a working-copy task snapshot after the project root changes", async () => {
		const core = new Core("/tmp/working-copy-root-a");
		const oldFilesystem = core.fs;
		let releaseOldTasks: () => void = () => {};
		let markOldTasksStarted: () => void = () => {};
		const oldTasksStarted = new Promise<void>((resolve) => {
			markOldTasksStarted = resolve;
		});
		const oldTasksGate = new Promise<void>((resolve) => {
			releaseOldTasks = resolve;
		});
		oldFilesystem.listTasks = async () => {
			markOldTasksStarted();
			await oldTasksGate;
			return [
				{
					id: "TASK-1",
					title: "Old root task",
					status: "To Do",
					assignee: [],
					createdDate: "2026-08-10",
					labels: [],
					dependencies: [],
				},
			];
		};
		oldFilesystem.listArchivedTasks = async () => [];
		oldFilesystem.loadConfig = async () => ({ ...config, checkActiveBranches: false });
		const loading = core.loadWorkingCopyTasks(true);
		await oldTasksStarted;

		core.reinitializeProjectRoot("/tmp/working-copy-root-b");
		core.fs.listTasks = async () => [
			{
				id: "TASK-2",
				title: "New root task",
				status: "To Do",
				assignee: [],
				createdDate: "2026-08-10",
				labels: [],
				dependencies: [],
			},
		];
		core.fs.listArchivedTasks = async () => [];
		core.fs.loadConfig = async () => ({ ...config, checkActiveBranches: false });
		releaseOldTasks();

		expect((await loading).map((task) => task.title)).toEqual(["New root task"]);
	});

	it("retries local reads when the selected backlog directory changes on the same filesystem", async () => {
		for (const read of ["working-copy", "query"] as const) {
			const core = new Core(`/tmp/logical-root-${read}`);
			const filesystem = core.fs;
			filesystem.setBacklogDirectory("root-a");
			const oldTask: Task = {
				id: "TASK-1",
				title: "Root A task",
				status: "To Do",
				assignee: [],
				createdDate: "2026-08-10",
				labels: [],
				dependencies: [],
				filePath: `/tmp/logical-root-${read}/root-a/tasks/task-1.md`,
			};
			const newTask: Task = {
				...oldTask,
				title: "Root B task",
				filePath: `/tmp/logical-root-${read}/root-b/tasks/task-1.md`,
			};
			const firstLoad = deferred();
			const releaseFirstLoad = deferred();
			let loads = 0;
			filesystem.listTasks = async () => {
				loads += 1;
				if (loads === 1) {
					firstLoad.resolve();
					await releaseFirstLoad.promise;
					return [oldTask];
				}
				return [newTask];
			};
			filesystem.listArchivedTasks = async () => [];
			filesystem.loadConfig = async () => ({ ...config, checkActiveBranches: false });

			const loading =
				read === "working-copy" ? core.loadWorkingCopyTasks(true) : core.queryTasks({ includeCrossBranch: false });
			await firstLoad.promise;
			filesystem.setBacklogDirectory("root-b");
			releaseFirstLoad.resolve();

			expect((await loading).map((task) => task.title)).toEqual(["Root B task"]);
			expect(loads).toBe(2);
		}
	});

	it.each([
		{ branches: "keep changing", refreshes: 2, localRefreshes: 0 },
		{ branches: "stay the same", refreshes: 1, localRefreshes: 3 },
	])("checks only once more after an older refresh when the branches $branches", async ({ branches, ...expected }) => {
		const core = new Core("/tmp/coalesced-branch-refresh");
		core.fs.loadConfig = async () => ({ ...config, remoteOperations: false });
		const refreshStarted = deferred();
		const releaseFirstRefresh = deferred();
		const internals = core as unknown as {
			activeBranchFingerprint: string | null;
			contentStore?: Awaited<ReturnType<Core["getContentStore"]>>;
			getActiveBranchSnapshot: () => Promise<{
				branchTips: GitBranchTip[];
				currentBranch: string;
				fingerprint: string;
				stabilityFingerprint: string;
				settingsKey: string;
			}>;
		};
		const currentFingerprint = () => (branches === "keep changing" ? crypto.randomUUID() : "same");
		internals.getActiveBranchSnapshot = async () => {
			const fingerprint = currentFingerprint();
			return {
				branchTips: [],
				currentBranch: "main",
				fingerprint,
				stabilityFingerprint: fingerprint,
				settingsKey: "settings",
			};
		};
		const calls = { refreshes: 0, localRefreshes: 0 };
		const store = {
			dispose() {},
			ensureInitialized: async () => {},
			isInitialized: () => true,
			refreshTasks: async () => {
				calls.refreshes += 1;
				if (calls.refreshes === 1) {
					refreshStarted.resolve();
					await releaseFirstRefresh.promise;
				}
				internals.activeBranchFingerprint = currentFingerprint();
			},
			refreshLocalTaskCorpus: async () => {
				calls.localRefreshes += 1;
			},
		} as unknown as Awaited<ReturnType<Core["getContentStore"]>>;
		internals.contentStore = store;
		internals.activeBranchFingerprint = "stale";

		const first = core.refreshTasksForTaskRead();
		await refreshStarted.promise;
		const joined = [core.refreshTasksForTaskRead(), core.refreshTasksForTaskRead(), core.refreshTasksForTaskRead()];
		// Now they all wait for the first refresh.
		await Bun.sleep(0);
		releaseFirstRefresh.resolve();
		await Promise.all([first, ...joined]);
		expect(calls).toEqual(expected);
	});

	it.each([
		{ listing: "listTasks", file: "tasks/task-1 - Record.md", id: "TASK-1" },
		{ listing: "listStoredDocuments", file: "docs/guides/doc-1 - Record.md", id: "doc-1" },
	] as const)("shares a running read of $file, and reads again only after a save", async ({ listing, file, id }) => {
		await withRepository(async (core, root) => {
			const path = join(root, "backlog", file);
			await Bun.write(path, taskMarkdown(id, "Old"));
			const store = await core.getContentStore();
			const request = async () => {
				if (listing === "listStoredDocuments") return core.listDocuments();
				await store.refreshLocalTaskCorpus();
				return store.getTasks();
			};
			const readFiles = core.fs[listing].bind(core.fs) as () => Promise<never[]>;
			/** Sends three requests while a read is running that has read the files already. Before them comes `change`. */
			const joinRunningRead = async (change: () => Promise<unknown>) => {
				const filesRead = deferred();
				const requestsSent = deferred();
				let reads = 0;
				core.fs[listing] = async () => {
					const records = await readFiles();
					reads += 1;
					filesRead.resolve();
					await requestsSent.promise;
					return records;
				};
				const running = request();
				await filesRead.promise;
				await change();
				const joined = [request(), request(), request()];
				requestsSent.resolve();
				await running;
				return { titles: (await Promise.all(joined)).flat().map(({ title }) => title), reads };
			};

			expect(await joinRunningRead(async () => {})).toEqual({ titles: ["Old", "Old", "Old"], reads: 1 });
			const save = () => saveRecord(path, taskMarkdown(id, "New"));
			expect(await joinRunningRead(save)).toEqual({ titles: ["New", "New", "New"], reads: 2 });
		});
	});

	it("reads the tasks once for requests of the same moment, also when a task is saved during the read", async () => {
		await withRepository(async (core, root) => {
			const store = await core.getContentStore();
			const listTasks = core.fs.listTasks.bind(core.fs);
			const spy = spyOn(core.fs, "listTasks").mockImplementation(async () => {
				await saveRecord(join(root, "backlog", "tasks", "task-1 - Record.md"), taskMarkdown("TASK-1", "New"));
				return listTasks();
			});
			await Promise.all([store.refreshLocalTaskCorpus(), store.refreshLocalTaskCorpus()]);
			expect(spy).toHaveBeenCalledTimes(1);
		});
	});

	it("returns the current content store when the project is reinitialized during initialization", async () => {
		const core = new Core("/tmp/content-store-root-a");
		const oldInitializationStarted = deferred();
		const releaseOldInitialization = deferred();
		type Store = Awaited<ReturnType<Core["getContentStore"]>>;
		const oldStore = {
			dispose() {},
			ensureInitialized: async () => {
				oldInitializationStarted.resolve();
				await releaseOldInitialization.promise;
			},
		} as unknown as Store;
		let newInitializations = 0;
		const newStore = {
			dispose() {},
			ensureInitialized: async () => {
				newInitializations += 1;
			},
		} as unknown as Store;
		const internals = core as unknown as { contentStore?: Store };
		internals.contentStore = oldStore;

		const loading = core.getContentStore();
		await oldInitializationStarted.promise;
		core.reinitializeProjectRoot("/tmp/content-store-root-b");
		internals.contentStore = newStore;
		releaseOldInitialization.resolve();

		expect(await loading).toBe(newStore);
		expect(newInitializations).toBe(1);
	});

	it("uses hidden local completed files to suppress older active branch state", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "topic", 1, "Earlier");
			const file = join(root, "backlog", "completed", "task-1 - Shared.md");
			await Bun.write(file, taskMarkdown("TASK-1", "Completed").replace("status: To Do", "status: Done"));
			expect(await core.loadTasks()).toEqual([]);
			expect(await core.loadTasks(undefined, undefined, { includeArchived: true })).toMatchObject([
				{ title: "Completed", status: "Done", source: "archived" },
			]);
		});
	});
	it("does not publish a stable branch snapshot from an old project generation", async () => {
		const core = new Core("/tmp/task-corpus-root-a");
		let releaseOldTasks = () => {};
		let markOldTasksStarted = () => {};
		const oldTasksStarted = new Promise<void>((resolve) => {
			markOldTasksStarted = resolve;
		});
		const oldTasksGate = new Promise<void>((resolve) => {
			releaseOldTasks = resolve;
		});
		core.fs.loadConfig = async () => ({ ...config, checkActiveBranches: false });
		core.fs.listTasks = async () => {
			markOldTasksStarted();
			await oldTasksGate;
			return [
				{
					id: "TASK-1",
					title: "Old root task",
					status: "To Do",
					assignee: [],
					createdDate: "2026-08-10",
					labels: [],
					dependencies: [],
				},
			];
		};
		const loading = core.loadTasks();
		await oldTasksStarted;

		core.reinitializeProjectRoot("/tmp/task-corpus-root-b");
		core.fs.loadConfig = async () => ({ ...config, checkActiveBranches: false });
		core.git.getRepositoryRoot = async () => null;
		core.fs.listTasks = async () => [
			{
				id: "TASK-2",
				title: "New root task",
				status: "To Do",
				assignee: [],
				createdDate: "2026-08-10",
				labels: [],
				dependencies: [],
			},
		];
		releaseOldTasks();

		expect((await loading).map((task) => task.title)).toEqual(["New root task"]);
	});

	it("retries warm public reads instead of returning a disposed old-root store", async () => {
		const rootA = createUniqueTestDir("warm-public-read-root-a");
		const rootB = createUniqueTestDir("warm-public-read-root-b");
		try {
			for (const read of ["list", "task"] as const) {
				for (const [root, title] of [
					[rootA, "Old root task"],
					[rootB, "New root task"],
				] as const) {
					const setup = new Core(root);
					await initializeFilesystemTestProject(setup, title);
					const savedConfig = await setup.fs.loadConfig();
					if (!savedConfig) throw new Error("Expected test config");
					await setup.fs.saveConfig({ ...savedConfig, checkActiveBranches: false, remoteOperations: false });
					await setup.fs.saveTask({
						id: "TASK-1",
						title,
						status: "To Do",
						assignee: [],
						createdDate: "2026-08-10",
						labels: [],
						dependencies: [],
						// The second pass saves the task again, back to the file it already has.
						filePath: (await setup.fs.loadTask("TASK-1"))?.filePath,
					});
				}

				const core = new Core(rootA, { enableWatchers: true });
				try {
					await core.queryTasks();
					const oldFilesystem = core.fs;
					const loadOldConfig = oldFilesystem.loadConfig.bind(oldFilesystem);
					const configGate = deferred();
					const configStarted = deferred();
					oldFilesystem.loadConfig = async () => {
						configStarted.resolve();
						await configGate.promise;
						return await loadOldConfig();
					};

					const reading =
						read === "list"
							? core.queryTasks().then((tasks) => tasks.map((task) => task.title))
							: core.getTask("TASK-1").then((task) => (task ? [task.title] : []));
					await configStarted.promise;
					core.reinitializeProjectRoot(rootB);
					configGate.resolve();

					expect(await reading).toEqual(["New root task"]);
				} finally {
					core.disposeContentStore();
				}
			}
		} finally {
			await safeCleanup(rootA);
			await safeCleanup(rootB);
		}
	});

	it("keeps task details and subtask summaries on one project generation", async () => {
		const rootA = createUniqueTestDir("task-details-root-a");
		const rootB = createUniqueTestDir("task-details-root-b");
		try {
			for (const [root, label] of [
				[rootA, "Old root"],
				[rootB, "New root"],
			] as const) {
				const setup = new Core(root);
				await initializeFilesystemTestProject(setup, label);
				const savedConfig = await setup.fs.loadConfig();
				if (!savedConfig) throw new Error("Expected test config");
				await setup.fs.saveConfig({ ...savedConfig, checkActiveBranches: false, remoteOperations: false });
				await setup.fs.saveTask({
					id: "TASK-1",
					title: `${label} parent`,
					status: "To Do",
					assignee: [],
					createdDate: "2026-08-10",
					labels: [],
					dependencies: [],
				});
				await setup.fs.saveTask({
					id: "TASK-2",
					title: `${label} child`,
					status: "To Do",
					assignee: [],
					createdDate: "2026-08-10",
					labels: [],
					dependencies: [],
					parentTaskId: "TASK-1",
				});
			}

			const core = new Core(rootA, { enableWatchers: true });
			try {
				await core.queryTasks();
				const readSnapshot = core.readTaskSnapshot.bind(core);
				const listGate = deferred();
				const listStarted = deferred();
				core.readTaskSnapshot = async (options) => {
					const snapshot = await readSnapshot(options);
					listStarted.resolve();
					await listGate.promise;
					return snapshot;
				};

				const reading = core.getTaskWithSubtasks("TASK-1", undefined, { refreshCrossBranch: false });
				await listStarted.promise;
				core.reinitializeProjectRoot(rootB);
				listGate.resolve();
				const task = await reading;

				expect(task?.title).toBe("New root parent");
				expect(task?.subtaskSummaries).toEqual([{ id: "TASK-2", title: "New root child" }]);
			} finally {
				core.disposeContentStore();
			}
		} finally {
			await safeCleanup(rootA);
			await safeCleanup(rootB);
		}
	});

	it("uses a stable tie across ref order, cached reads and a new process", async () => {
		await withRepository(async (core, root) => {
			const time = new Date().toISOString();
			await Bun.write(join(root, "backlog", "tasks", "task-1 - Shared.md"), taskMarkdown("TASK-1", "Base"));
			await $`git add backlog`.cwd(root).quiet();
			await $`git commit -m initial-task`.cwd(root).quiet();
			await branch(root, "alpha", 1, "Alpha");
			await branch(root, "beta", 1, "Beta");
			for (const name of ["alpha", "beta"]) {
				await $`git switch ${name}`.cwd(root).quiet();
				await $`git commit --amend --no-edit --date=${time}`
					.cwd(root)
					.env({ ...process.env, GIT_COMMITTER_DATE: time })
					.quiet();
			}
			await $`git switch main`.cwd(root).quiet();
			const winner = (await core.getTask("1"))?.title;
			expect(["Alpha", "Beta"]).toContain(winner ?? "");
			const tips = core.git.listRecentBranchTips.bind(core.git);
			core.git.listRecentBranchTips = async (days) => (await tips(days)).reverse();
			expect((await core.getTask("1"))?.title).toBe(winner);
			expect((await new Core(root).getTask("1"))?.title).toBe(winner);
		});
	});

	it("edits the local task when another branch has the same text with a later commit time", async () => {
		await withRepository(async (core, root) => {
			await Bun.write(join(root, "backlog", "tasks", "task-1 - Shared.md"), taskMarkdown("TASK-1", "Older text"));
			await $`git add backlog`.cwd(root).quiet();
			await $`git commit -m initial-task`.cwd(root).quiet();
			await branch(root, "feature", 1, "Same text");
			await branch(root, "copy", 1, "Same text");
			await $`git switch copy`.cwd(root).quiet();
			// The other computer's clock runs an hour ahead. The edit below must still win on every branch.
			const ahead = new Date(Date.now() + 3_600_000).toISOString();
			await $`git commit --amend --no-edit`
				.cwd(root)
				.env({ ...process.env, GIT_COMMITTER_DATE: ahead })
				.quiet();
			await $`git switch feature`.cwd(root).quiet();
			expect(await core.queryTasks()).toMatchObject([{ title: "Same text", source: "local" }]);
			await core.updateTaskFromInput("1", { description: "Edited here" }, false);
			await $`git commit -am edited`.cwd(root).quiet();
			await $`git switch main`.cwd(root).quiet();
			expect((await core.getTask("1"))?.description).toBe("Edited here");
		});
	});

	it("fetches before capturing refs and retries a changed tip before publishing", async () => {
		await withRepository(async (core, root) => {
			await branch(root, "feature", 1, "Old");
			await branch(root, "replacement", 2, "New");
			const replacement = (await $`git rev-parse replacement`.cwd(root).text()).trim();
			await $`git branch -D replacement`.cwd(root).quiet();
			await core.fs.saveConfig(config);
			const events: string[] = [];
			core.git.fetch = async () => {
				events.push("fetch");
			};
			const tips = core.git.listRecentBranchTips.bind(core.git);
			core.git.listRecentBranchTips = async (days) => {
				events.push("tips");
				return tips(days);
			};
			const read = core.git.readBlobs.bind(core.git);
			core.git.readBlobs = async (keys) => {
				const data = await read(keys);
				if (!events.includes("move")) {
					await $`git branch -f feature ${replacement}`.cwd(root).quiet();
					events.push("move");
				}
				return data;
			};
			expect((await core.loadTasks()).map((row) => row.title)).toEqual(["New"]);
			expect(events).toEqual(["fetch", "tips", "move", "tips", "tips"]);
			expect((await core.loadTasks()).map((row) => row.title)).toEqual(["New"]);
			expect(events.filter((event) => event === "fetch")).toHaveLength(1);
		});
	});
});
