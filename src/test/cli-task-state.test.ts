import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rename, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;
const CLI_PATH = getTestCliPath();

describe("CLI Integration", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	describe("task archive and state transition commands", () => {
		beforeEach(async () => {
			// Set up a git repository and initialize backlog

			const core = new Core(TEST_DIR);
			await initializeFilesystemTestProject(core, "Archive Test Project");
		});

		it.each(["standard filenames", "renamed files", "a damaged sibling"])(
			"scans once and skips unrelated bodies with %s",
			async (scenario) => {
				const core = new Core(TEST_DIR);
				const first = await core.createTaskFromInput({ title: "Prerequisite", description: "Prerequisite details" });
				const second = await core.createTaskFromInput({
					title: "Selected",
					description: "Selected details",
					dependencies: ["TASK-1"],
				});
				await core.createTaskFromInput({ title: "Dependent", dependencies: ["TASK-2"] });
				await core.createTaskFromInput({ title: "Unrelated", description: "Unrelated details" });
				if (scenario === "a damaged sibling") {
					await Bun.write(
						join(core.fs.tasksDir, "task-5 - Invalid.md"),
						"---\nid: TASK-5\ntitle: Invalid\ndependencies: [{id: TASK-1}]\n---\n",
					);
				}
				if (scenario === "renamed files") {
					if (!first.filePath || !second.filePath) throw new Error("Missing task files");
					await rename(first.filePath, join(core.fs.tasksDir, "task-91 - Other.md"));
					await rename(second.filePath, join(core.fs.tasksDir, "task-92 - Other.md"));
				}

				// Instrument the source CLI so the spies and the command use the same module instances.
				const preload = join(TEST_DIR, "measure.ts");
				await Bun.write(
					preload,
					`import { spyOn } from "bun:test";
				import { FileSystem } from ${JSON.stringify(import.meta.resolve("../file-system/operations.ts"))};
				import * as markdown from ${JSON.stringify(import.meta.resolve("../markdown/structured-sections.ts"))};
				const scans = spyOn(FileSystem.prototype, "readWorkingCopyTaskLists");
				const bodies = spyOn(markdown, "getStructuredSections");
				process.on("exit", () => console.error(JSON.stringify({
					scans: scans.mock.calls.length,
					unrelated: bodies.mock.calls.some(([body]) => body.includes("Unrelated details") ||
						(!process.argv.includes("archive") && body.includes("Prerequisite details"))),
				})));`,
				);

				const cli = join(import.meta.dir, "../cli.ts");
				const measurements = [];
				for (const args of [
					["view", "2", "--plain"],
					["edit", "TASK-2", "--priority", "high"],
					["archive", "1"],
					["demote", "TASK-2"],
				]) {
					const result = await $`bun --preload ${preload} ${cli} task ${args}`.cwd(TEST_DIR).nothrow().quiet();
					expect(result.exitCode, result.stderr.toString()).toBe(0);
					measurements.push(JSON.parse(result.stderr.toString()));
				}
				expect(measurements).toEqual(Array(4).fill({ scans: 1, unrelated: false }));
				expect((await core.fs.loadTask("TASK-3"))?.dependencies).toEqual(["DRAFT-1"]);
				expect((await core.fs.loadDraft("DRAFT-1"))?.description).toBe("Selected details");
			},
		);

		it.each(["new file", "in-place edit"])("detects duplicate IDs introduced before locking (%s)", async (change) => {
			const core = new Core(TEST_DIR);
			const { filePath } = await core.createTaskFromInput({ title: "Target" }, false);
			const other = await core.createTaskFromInput({ title: "Second" }, false);
			const otherPath = other.filePath;
			if (!filePath || !otherPath) throw new Error("Missing task file");
			const original = core.fs.withTaskLocks.bind(core.fs);
			core.fs.withTaskLocks = async (tasks, run) => {
				if (change === "new file") {
					await Bun.write(join(core.fs.tasksDir, "task-01 - Duplicate.md"), Bun.file(filePath));
				} else {
					const times = await stat(otherPath);
					const text = await Bun.file(otherPath).text();
					await writeFile(otherPath, text.replace("TASK-2", "TASK-1"));
					await utimes(otherPath, times.atime, times.mtime);
				}
				return original(tasks, run);
			};

			await expect(core.demoteTask("1", false)).rejects.toThrow("ambiguous");
			expect(await Bun.file(filePath).exists()).toBe(true);
			expect(await core.fs.listDrafts()).toHaveLength(0);
		});

		it("keeps a dependent's latest text when relinking it during demotion", async () => {
			const core = new Core(TEST_DIR);
			await core.createTaskFromInput({ title: "Target" }, false);
			const { filePath } = await core.createTaskFromInput(
				{ title: "Dependent", dependencies: ["TASK-1"], description: "First text" },
				false,
			);
			if (!filePath) throw new Error("Missing dependent file");
			const original = core.fs.withTaskLocks.bind(core.fs);
			core.fs.withTaskLocks = async (tasks, run) => {
				const text = await Bun.file(filePath).text();
				await Bun.write(filePath, text.replace("First text", "Later text"));
				return original(tasks, run);
			};

			await core.demoteTask("1", false);
			expect(await core.fs.loadTask("2")).toMatchObject({ description: "Later text", dependencies: ["DRAFT-1"] });
		});

		it("should archive a task", async () => {
			const core = new Core(TEST_DIR);

			// Create a test task
			await core.createTask(
				{
					id: "task-1",
					title: "Archive Test Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["canceled"],
					dependencies: [],
					rawContent: "Task ready for archiving",
				},
				false,
			);

			// Archive the task
			expect(await core.archiveTask("task-1", false)).toBe(true);

			// Verify task is no longer in tasks directory
			const task = await core.filesystem.loadTask("task-1");
			expect(task).toBeNull();

			// Verify task exists in archive
			const { readdir } = await import("node:fs/promises");
			const archiveFiles = await readdir(join(TEST_DIR, "backlog", "archive", "tasks"));
			expect(archiveFiles.some((f) => f.startsWith("task-1"))).toBe(true);
		});

		it("archives a Done task to backlog/completed/ through the CLI, lists --completed separately from --archived, and keeps its ID reserved", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-2",
					title: "Parked Todo Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Parked unfinished work",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-5",
					title: "Done CLI Archive Test Task",
					status: "Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["archive"],
					dependencies: [],
					rawContent: "Finished work leaves the board through archive",
				},
				false,
			);

			const parkedRes = await $`bun ${CLI_PATH} task archive task-2`.cwd(TEST_DIR).nothrow().quiet();
			expect(parkedRes.exitCode).toBe(0);
			expect(parkedRes.stdout.toString()).toContain("Archived task TASK-2 (backlog/archive/tasks/)");

			const result = await $`bun ${CLI_PATH} task archive task-5`.cwd(TEST_DIR).nothrow().quiet();
			const output = result.stdout.toString() + result.stderr.toString();

			expect(result.exitCode).toBe(0);
			expect(output).toContain("Archived task TASK-5 (backlog/completed/)");
			expect(await core.filesystem.loadTask("task-5")).toBeNull();

			const completedList = await $`bun ${CLI_PATH} task list --completed --plain`.cwd(TEST_DIR).nothrow().quiet();
			expect(completedList.exitCode).toBe(0);
			expect(completedList.stdout.toString()).toContain("TASK-5 - Done CLI Archive Test Task");
			expect(completedList.stdout.toString()).not.toContain("TASK-2");

			const archivedList = await $`bun ${CLI_PATH} task list --archived --plain`.cwd(TEST_DIR).nothrow().quiet();
			expect(archivedList.exitCode).toBe(0);
			expect(archivedList.stdout.toString()).toContain("TASK-2 - Parked Todo Task");
			expect(archivedList.stdout.toString()).not.toContain("TASK-5");

			const conflictList = await $`bun ${CLI_PATH} task list --completed --archived --plain`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();
			expect(conflictList.exitCode).toBe(1);
			expect(conflictList.stderr.toString()).toContain("--completed cannot be combined with --archived.");

			const view = await $`bun ${CLI_PATH} task view task-5 --plain`.cwd(TEST_DIR).nothrow().quiet();
			expect(view.exitCode).toBe(0);
			expect(view.stdout.toString()).toContain(join("backlog", "completed"));
			expect(view.stdout.toString()).toContain("Status: ✔ Done (archived)");

			const created = await $`bun ${CLI_PATH} task create "After archive" --plain`.cwd(TEST_DIR).nothrow().quiet();
			expect(created.exitCode).toBe(0);
			expect(created.stdout.toString()).toContain("Created task TASK-6");
		});

		it("answers the removed complete command with one line that names archive, and changes nothing", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-3",
					title: "Finished CLI Test Task",
					status: "Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["cleanup"],
					dependencies: [],
					rawContent: "A finished task on the board",
				},
				false,
			);
			const before = await Bun.file((await core.filesystem.loadTask("task-3"))?.filePath ?? "").text();

			// Whatever follows the name, the answer is the notice: it is not a command with arguments.
			for (const args of [["task-3"], [], ["task-3", "--plain"], ["--help"]]) {
				const result = await $`bun ${[CLI_PATH, "task", "complete", ...args]}`.cwd(TEST_DIR).nothrow().quiet();

				expect(result.exitCode).toBe(1);
				expect(result.stderr.toString()).toBe("backlog task complete was removed. Use backlog task archive <id>.\n");
				expect(result.stdout.toString()).toBe("");
			}
			const task = await core.filesystem.loadTask("task-3");
			expect(task?.status).toBe("Done");
			expect(await Bun.file(task?.filePath ?? "").text()).toBe(before);
			expect(await core.filesystem.listArchivedTasks()).toEqual([]);

			const help = await $`bun ${CLI_PATH} task --help`.cwd(TEST_DIR).nothrow().quiet();
			expect(help.stdout.toString()).toContain("archive <taskId>");
			expect(help.stdout.toString()).not.toContain("complete");
		});

		it("refuses to change an archived task and says that it is archived", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-4",
					title: "Archived CLI Test Task",
					status: "Not Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["cleanup"],
					dependencies: [],
					rawContent: "Work that was set aside",
				},
				false,
			);
			expect(await core.archiveTask("task-4", false)).toBe(true);
			const archivedPath = (await core.filesystem.listArchivedTasks())[0]?.filePath ?? "";
			const before = await Bun.file(archivedPath).text();

			for (const command of [
				["task", "edit", "task-4", "--append-notes", "late note"],
				["task", "edit", "task-4", "-s", "Done"],
				["task", "archive", "task-4"],
				["task", "demote", "task-4"],
			]) {
				const result = await $`bun ${CLI_PATH} ${command}`.cwd(TEST_DIR).nothrow().quiet();
				const output = result.stdout.toString() + result.stderr.toString();

				expect(result.exitCode).not.toBe(0);
				expect(output).toContain("Task TASK-4 is archived. Archived tasks are read-only.");
				expect(output).not.toContain("not found");
			}
			expect(await Bun.file(archivedPath).text()).toBe(before);
		});

		it("should demote task to drafts", async () => {
			const core = new Core(TEST_DIR);

			// Create a test task
			await core.createTask(
				{
					id: "task-2",
					title: "Demote Test Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["needs-revision"],
					dependencies: [],
					rawContent: "Task that needs to go back to drafts",
				},
				false,
			);

			// Demote the task
			const demotion = await core.demoteTask("task-2", false);
			expect(demotion).not.toBeNull();

			// Verify task is no longer in tasks directory
			const task = await core.filesystem.loadTask("task-2");
			expect(task).toBeNull();

			// Verify demoted draft has new draft- ID
			const { readdir } = await import("node:fs/promises");
			const draftsFiles = await readdir(join(TEST_DIR, "backlog", "drafts"));
			expect(draftsFiles.some((f) => f.startsWith("draft-"))).toBe(true);

			// Verify draft can be loaded with draft- ID
			const demotedDraft = await core.filesystem.loadDraft("draft-1");
			expect(demotedDraft?.title).toBe("Demote Test Task");
		});

		it("should promote draft to tasks", async () => {
			const core = new Core(TEST_DIR);

			// Create a test draft through the canonical create path
			const { task: draft } = await core.createTaskFromInput(
				{
					title: "Promote Test Draft",
					status: "Draft",
					labels: ["ready"],
					rawContent: "Draft ready for promotion",
				},
				false,
			);

			// Promote the draft
			const promoted = await core.promoteDraft(draft.id, false);
			expect(promoted).not.toBeNull();

			// Verify draft is no longer in drafts directory
			const loadedDraft = await core.filesystem.loadDraft(draft.id);
			expect(loadedDraft).toBeNull();

			// Verify promoted task has new task- ID
			const { readdir } = await import("node:fs/promises");
			const tasksFiles = await readdir(join(TEST_DIR, "backlog", "tasks"));
			expect(tasksFiles.some((f) => f.startsWith("task-"))).toBe(true);

			// Verify task can be loaded with task- ID
			const promotedTask = await core.filesystem.loadTask("task-1");
			expect(promotedTask?.title).toBe("Promote Test Draft");
		});

		it("prints the new ID on demote and promote, and view finds the record by it", async () => {
			const cli = (...args: string[]) => $`bun ${[CLI_PATH, ...args]}`.cwd(TEST_DIR).quiet().nothrow();
			await cli("task", "create", "Round trip");
			await cli("task", "create", "Stays on the board");

			const demoted = await cli("task", "demote", "TASK-1");
			expect(demoted.stdout.toString()).toBe("Demoted task TASK-1 to draft DRAFT-1\n");
			const draftView = await cli("draft", "view", "DRAFT-1", "--plain");
			expect(draftView.exitCode).toBe(0);
			expect(draftView.stdout.toString()).toContain("Round trip");

			// TASK-2 still holds its number, so the record comes back as TASK-3, not TASK-1.
			const promoted = await cli("draft", "promote", "DRAFT-1");
			expect(promoted.stdout.toString()).toBe("Promoted draft DRAFT-1 to task TASK-3\n");
			const taskView = await cli("task", "view", "TASK-3", "--plain");
			expect(taskView.exitCode).toBe(0);
			expect(taskView.stdout.toString()).toContain("Round trip");
		});

		it("should archive a draft", async () => {
			const core = new Core(TEST_DIR);

			// Create a test draft through the canonical create path
			const { task: draft } = await core.createTaskFromInput(
				{
					title: "Archive Test Draft",
					status: "Draft",
					labels: ["cancelled"],
					rawContent: "Draft that should be archived",
				},
				false,
			);

			// Archive the draft
			const success = await core.archiveDraft(draft.id, false);
			expect(success).toBe(true);

			// Verify draft is no longer in drafts directory
			const loadedDraft = await core.filesystem.loadDraft(draft.id);
			expect(loadedDraft).toBeNull();

			// Verify draft exists in archive
			const { readdir } = await import("node:fs/promises");
			const archiveFiles = await readdir(join(TEST_DIR, "backlog", "archive", "drafts"));
			expect(archiveFiles.some((f) => f.startsWith(draft.id.toLowerCase()))).toBe(true);

			// List archived drafts via CLI and view read-only archived draft
			const listArchived = await $`bun ${CLI_PATH} draft list --archived --plain`.cwd(TEST_DIR).quiet();
			expect(listArchived.exitCode).toBe(0);
			expect(listArchived.stdout.toString()).toContain("Archived drafts:");
			expect(listArchived.stdout.toString()).toContain("DRAFT-1");

			// Creating a new draft while DRAFT-1 is archived reserves DRAFT-1 and allocates DRAFT-2
			const { task: secondDraft } = await core.createTaskFromInput({ title: "Second draft", status: "Draft" }, false);
			expect(secondDraft.id).toBe("DRAFT-2");

			// Refuses deleting an active draft before archiving
			const deleteActive = await $`bun ${CLI_PATH} draft delete DRAFT-2`.cwd(TEST_DIR).quiet().nothrow();
			expect(deleteActive.exitCode).toBe(1);
			expect(deleteActive.stderr.toString()).toContain("archive it before deleting");

			// Restore archived DRAFT-1, then archive and permanently delete it
			const restore = await $`bun ${CLI_PATH} draft restore DRAFT-1`.cwd(TEST_DIR).quiet();
			expect(restore.exitCode).toBe(0);
			expect(restore.stdout.toString()).toContain("Restored draft DRAFT-1");
			expect((await core.filesystem.loadDraft("DRAFT-1"))?.title).toBe(draft.title);

			await $`bun ${CLI_PATH} draft archive DRAFT-1`.cwd(TEST_DIR).quiet();
			const del = await $`bun ${CLI_PATH} draft delete DRAFT-1`.cwd(TEST_DIR).quiet();
			expect(del.exitCode).toBe(0);
			expect(del.stdout.toString()).toContain("Deleted draft DRAFT-1");
			expect(await core.filesystem.listArchivedDrafts()).toHaveLength(0);
		});

		it("should handle demoting non-existent task", async () => {
			const core = new Core(TEST_DIR);

			expect(await core.demoteTask("task-999", false)).toBeNull();
		});

		it("should commit archive operations automatically", async () => {
			const core = new Core(TEST_DIR);

			// Create and archive a task with auto-commit
			await core.createTask(
				{
					id: "task-5",
					title: "Commit Archive Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Testing auto-commit on archive",
				},
				false,
			);

			expect(await core.archiveTask("task-5", true)).toBe(true); // autoCommit = true

			// Verify operation completed successfully
			const task = await core.filesystem.loadTask("task-5");
			expect(task).toBeNull();
		});

		it("should preserve task content through state transitions", async () => {
			const core = new Core(TEST_DIR);

			// Keep both referenced IDs occupied when the draft returns to the board.
			await core.createTaskFromInput({ title: "First prerequisite" }, false);
			await core.createTaskFromInput({ title: "Second prerequisite" }, false);
			const originalTask = {
				id: "task-6",
				title: "Content Preservation Test",
				status: "In Progress",
				assignee: ["testuser"],
				createdDate: "2025-06-08",
				labels: ["important", "preservation-test"],
				dependencies: ["task-1", "task-2"],
				rawContent: "This task has rich metadata that should be preserved through transitions",
			};

			await core.createTask(originalTask, false);

			// Demote to draft - note: this generates a new draft ID
			await core.demoteTask("task-6", false);

			// Find the demoted draft (it will have a new draft- ID)
			const drafts = await core.filesystem.listDrafts();
			const asDraft = drafts.find((d) => d.title === originalTask.title);

			expect(asDraft?.title).toBe(originalTask.title);
			expect(asDraft?.assignee).toEqual(originalTask.assignee);
			expect(asDraft?.labels).toEqual(originalTask.labels);
			expect(asDraft?.dependencies).toEqual(originalTask.dependencies);
			expect(asDraft?.rawContent).toContain(originalTask.rawContent);

			// Promote back to task - use the draft's new ID
			expect(asDraft).toBeDefined();
			if (!asDraft) {
				throw new Error("Expected demoted draft to exist");
			}
			await core.promoteDraft(asDraft.id, false);

			// Find the promoted task (it will have a new task- ID)
			const tasks = await core.filesystem.listTasks();
			const backToTask = tasks.find((t) => t.title === originalTask.title);

			expect(backToTask?.title).toBe(originalTask.title);
			expect(backToTask?.assignee).toEqual(originalTask.assignee);
			expect(backToTask?.labels).toEqual(originalTask.labels);
			expect(backToTask?.dependencies).toEqual(originalTask.dependencies);
			expect(backToTask?.rawContent).toContain(originalTask.rawContent);
		});
	});
});
