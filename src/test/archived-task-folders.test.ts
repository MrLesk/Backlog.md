import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { chmod, mkdir, readdir, stat, symlink, unlink } from "node:fs/promises";
import { join } from "node:path";
import { moveWithoutReplacing } from "../core/archived-task-move.ts";
import { Core } from "../core/backlog.ts";
import { serializeTask } from "../markdown/serializer.ts";
import type { Task } from "../types/index.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

describe("archived task folder", () => {
	// Creating file symlinks on Windows needs extra privileges; directory junctions do not.
	const itWithFileSymlinks = it.skipIf(process.platform === "win32");
	let testDir: string;
	let core: Core;
	let archiveFolder: string;

	const makeTask = (id: string, title: string, status = "Done"): Task => ({
		id,
		title,
		status,
		assignee: [],
		createdDate: "2025-01-01",
		labels: [],
		dependencies: [],
	});

	const writeTask = async (folder: string, fileName: string, task: Task): Promise<string> => {
		await mkdir(folder, { recursive: true });
		const path = join(folder, fileName);
		await Bun.write(path, serializeTask(task));
		return path;
	};

	const archivedIds = async () => (await core.filesystem.listArchivedTasks()).map((task) => task.id);

	beforeEach(async () => {
		testDir = createUniqueTestDir("test-archived-task-folders");
		await mkdir(testDir, { recursive: true });
		core = new Core(testDir);
		await initializeFilesystemTestProject(core, "Archived Task Folders");
		archiveFolder = core.filesystem.archiveTasksDir;
	});

	afterEach(async () => {
		await safeCleanup(testDir);
	});

	describe("reading", () => {
		it("reads both archive/tasks and completed/ as read-only records, reserves IDs across both, and scopes directory queries", async () => {
			await writeTask(archiveFolder, "task-1 - Set-aside.md", makeTask("TASK-1", "Set aside", "To Do"));
			const completedFolder = core.filesystem.completedTasksDir;
			await writeTask(completedFolder, "task-2 - Shipped-history.md", makeTask("TASK-2", "Shipped history", "Done"));

			expect(await archivedIds()).toEqual(["TASK-1", "TASK-2"]);
			expect((await core.filesystem.listArchivedTasks("archived")).map((task) => task.id)).toEqual(["TASK-1"]);
			expect((await core.filesystem.listArchivedTasks("completed")).map((task) => task.id)).toEqual(["TASK-2"]);

			const archived = await core.getTask("task-1");
			expect(archived?.source).toBe("archived");
			expect(archived?.filePath).toBe(join(archiveFolder, "task-1 - Set-aside.md"));

			const completed = await core.getTask("task-2");
			expect(completed?.source).toBe("archived");
			expect(completed?.filePath).toBe(join(completedFolder, "task-2 - Shipped-history.md"));

			await expect(core.updateTaskFromInput("task-1", { title: "Changed" }, false)).rejects.toThrow(
				"Task TASK-1 is archived. Archived tasks are read-only.",
			);
			await expect(core.updateTaskFromInput("task-2", { title: "Changed" }, false)).rejects.toThrow(
				"Task TASK-2 is archived. Archived tasks are read-only.",
			);
			expect((await core.createTaskFromInput({ title: "Next" }, false)).task.id).toBe("TASK-3");
		});

		it("works when the archive folder does not exist", async () => {
			await safeCleanup(join(core.filesystem.backlogDir, "archive"));

			expect(await core.filesystem.getArchivedTaskDirs()).toEqual([]);
			expect(await archivedIds()).toEqual([]);
		});

		it("reads an archive folder that is a link to a directory elsewhere", async () => {
			const outside = join(testDir, "shared-archive");
			await writeTask(outside, "task-4 - Linked-folder.md", makeTask("TASK-4", "Linked folder"));
			await safeCleanup(archiveFolder);
			await symlink(outside, archiveFolder, "junction");

			expect(await archivedIds()).toEqual(["TASK-4"]);
		});

		it("does not follow a link cycle inside the archive folder", async () => {
			await writeTask(archiveFolder, "task-6 - Beside-a-loop.md", makeTask("TASK-6", "Beside a loop"));
			await symlink(archiveFolder, join(archiveFolder, "task-loop"), "junction");

			expect(await archivedIds()).toEqual(["TASK-6"]);
		});

		itWithFileSymlinks("reads a linked task file and skips a dangling link", async () => {
			const outside = await writeTask(
				join(testDir, "elsewhere"),
				"shared.md",
				makeTask("TASK-7", "Linked file", "To Do"),
			);
			await symlink(outside, join(archiveFolder, "task-7 - Linked-file.md"));
			await symlink(join(testDir, "missing.md"), join(archiveFolder, "task-8 - Dangling.md"));

			expect(await archivedIds()).toEqual(["TASK-7"]);
		});
	});

	describe("records that share a task ID", () => {
		it("keeps the ID on the board task and renumbers the archived record", async () => {
			await writeTask(archiveFolder, "task-1 - Archived-earlier.md", makeTask("TASK-1", "Archived earlier", "To Do"));
			await writeTask(
				core.filesystem.tasksDir,
				"task-1 - On-the-board.md",
				makeTask("TASK-1", "On the board", "To Do"),
			);

			await expect(core.getTask("task-1")).rejects.toThrow("is ambiguous");
			const plan = await core.previewDuplicateTaskIdRepair();

			expect(plan.changes.map((change) => [change.sourcePath, change.location, change.newId])).toEqual([
				["backlog/archive/tasks/task-1 - Archived-earlier.md", "archived", "TASK-2"],
			]);
			await core.repairDuplicateTaskIds(plan.fingerprint);
			expect((await core.getTask("task-1"))?.title).toBe("On the board");
			expect((await core.getTask("task-2"))?.title).toBe("Archived earlier");
		});
	});
});

describe("moving a task file without replacing", () => {
	let directory: string;
	let source: string;
	let target: string;
	const withoutHardLinks = {
		link: async () => {
			throw Object.assign(new Error("cross-device link not permitted"), { code: "EXDEV" });
		},
	};
	const targetFolder = async () => await readdir(join(directory, "to"));

	beforeEach(async () => {
		directory = createUniqueTestDir("move-without-replacing");
		await mkdir(join(directory, "from"), { recursive: true });
		await mkdir(join(directory, "to"), { recursive: true });
		source = join(directory, "from", "task-1 - Moved.md");
		target = join(directory, "to", "task-1 - Moved.md");
		await Bun.write(source, "moved content");
	});

	afterEach(async () => {
		await safeCleanup(directory);
	});

	it("copies under a name it claimed first where a hard link is not possible", async () => {
		await moveWithoutReplacing(source, target, withoutHardLinks);

		expect(await Bun.file(target).text()).toBe("moved content");
		expect(await Bun.file(source).exists()).toBe(false);
	});

	// Windows has no POSIX file modes, and it refuses to remove a read-only source.
	it.skipIf(process.platform === "win32")("copies a read-only file and keeps it read-only", async () => {
		await chmod(source, 0o444);

		await moveWithoutReplacing(source, target, withoutHardLinks);

		expect(await Bun.file(target).text()).toBe("moved content");
		expect(await Bun.file(source).exists()).toBe(false);
		expect((await stat(target)).mode & 0o222).toBe(0);
	});

	it("keeps both files when the target name is taken, with or without hard links", async () => {
		await Bun.write(target, "already there");

		await expect(moveWithoutReplacing(source, target)).rejects.toMatchObject({ code: "EEXIST" });
		await expect(moveWithoutReplacing(source, target, withoutHardLinks)).rejects.toMatchObject({ code: "EEXIST" });

		expect(await Bun.file(target).text()).toBe("already there");
		expect(await Bun.file(source).text()).toBe("moved content");
	});

	it.each([
		["a hard link", {}],
		["a copy", withoutHardLinks],
	])("leaves one file, the source, when the source cannot be removed after %s", async (_name, operations) => {
		const removalError = Object.assign(new Error("permission denied"), { code: "EACCES" });
		let targetWasCreated = false;
		const failToRemoveSource = async (path: string) => {
			if (path !== source) return await unlink(path);
			targetWasCreated = (await Bun.file(target).text()) === "moved content";
			throw removalError;
		};

		await expect(moveWithoutReplacing(source, target, { ...operations, unlink: failToRemoveSource })).rejects.toBe(
			removalError,
		);

		// The removal failed after the move had produced a complete second file, and that file is gone.
		expect(targetWasCreated).toBe(true);
		expect(await targetFolder()).toEqual([]);
		expect(await Bun.file(source).text()).toBe("moved content");
	});

	it.each([
		["a hard link", {}],
		["a copy", withoutHardLinks],
	])("names the second file when it cannot be removed either, after %s", async (_name, operations) => {
		const removalError = Object.assign(new Error("permission denied"), { code: "EACCES" });
		const failToRemove = async (path: string) => {
			throw path === source ? removalError : new Error("read-only file system");
		};

		// The failed removal of the source is still what is reported; the file to delete is added to it.
		await expect(moveWithoutReplacing(source, target, { ...operations, unlink: failToRemove })).rejects.toMatchObject({
			message: `permission denied\nThe second file this move created at ${target} could not be removed. Delete that file by hand.`,
			cause: removalError,
		});

		expect(await Bun.file(target).text()).toBe("moved content");
		expect(await Bun.file(source).text()).toBe("moved content");
	});

	it("removes a half-written target when the copy fails", async () => {
		const copyError = Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
		const failHalfway = async (_sourcePath: string, targetPath: string) => {
			await Bun.write(targetPath, "moved con");
			throw copyError;
		};

		await expect(moveWithoutReplacing(source, target, { ...withoutHardLinks, copyFile: failHalfway })).rejects.toBe(
			copyError,
		);

		expect(await targetFolder()).toEqual([]);
		expect(await Bun.file(source).text()).toBe("moved content");
	});
});
