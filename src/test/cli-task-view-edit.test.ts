import { afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { serializeTask } from "../markdown/serializer.ts";
import { extractStructuredSection } from "../markdown/structured-sections.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

const normalizeCliOutput = (output: string) => output.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

let TEST_DIR: string;
const CLI_PATH = getTestCliPath();
const EDIT_TIME = "2026-10-19T12:34:56Z";

describe("CLI Integration", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		setSystemTime();
		await safeCleanup(TEST_DIR);
	});

	describe("task view command", () => {
		beforeEach(async () => {
			// Set up a git repository and initialize backlog
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "View Test Project");
		});

		it("should display task details with markdown formatting", async () => {
			const core = new Core(TEST_DIR);

			// Create a test task
			const testTask = {
				id: "task-1",
				title: "Test View Task",
				status: "To Do",
				assignee: ["testuser"],
				createdDate: "2025-06-08",
				labels: ["test", "cli"],
				dependencies: [],
				rawContent: "This is a test task for view command",
			};

			await core.createTask(testTask, false);

			// Load the task back
			const loadedTask = await core.filesystem.loadTask("task-1");
			expect(loadedTask).not.toBeNull();
			expect(loadedTask?.id).toBe("TASK-1"); // IDs normalized to uppercase
			expect(loadedTask?.title).toBe("Test View Task");
			expect(loadedTask?.status).toBe("To Do");
			expect(loadedTask?.assignee).toEqual(["testuser"]);
			expect(loadedTask?.labels).toEqual(["test", "cli"]);
			expect(loadedTask?.rawContent).toBe("This is a test task for view command");
		});

		it("should handle task IDs with and without 'task-' prefix", async () => {
			const core = new Core(TEST_DIR);

			// Create a test task
			await core.createTask(
				{
					id: "task-5",
					title: "Prefix Test Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Testing task ID normalization",
				},
				false,
			);

			// Test loading with full task-5 ID
			const taskWithPrefix = await core.filesystem.loadTask("task-5");
			expect(taskWithPrefix?.id).toBe("TASK-5"); // IDs normalized to uppercase

			// Test loading with just numeric ID (5)
			const taskWithoutPrefix = await core.filesystem.loadTask("5");
			// The filesystem loadTask should handle normalization
			expect(taskWithoutPrefix?.id).toBe("TASK-5"); // IDs normalized to uppercase
		});

		it("never views an adjacent or ambiguous task beyond the safe integer range", async () => {
			const core = new Core(TEST_DIR);
			const saveTask = async (id: string, title: string) => {
				await core.filesystem.saveTask({
					id,
					title,
					status: "To Do",
					assignee: [],
					createdDate: "2026-07-10",
					labels: [],
					dependencies: [],
				});
			};

			await saveTask("TASK-9007199254740993", "Huge neighbor");
			const missing = await $`bun ${CLI_PATH} task view TASK-9007199254740992 --plain`.cwd(TEST_DIR).nothrow().quiet();
			const missingOutput = normalizeCliOutput(missing.stdout.toString() + missing.stderr.toString());
			expect(missingOutput).toContain("Task TASK-9007199254740992 not found.");
			expect(missingOutput).not.toContain("Huge neighbor");

			await saveTask("TASK-9007199254740992", "Huge target");
			const found = await $`bun ${CLI_PATH} task view TASK-9007199254740992 --plain`.cwd(TEST_DIR).nothrow().quiet();
			const foundOutput = normalizeCliOutput(found.stdout.toString() + found.stderr.toString());
			expect(foundOutput).toContain("Huge target");
			expect(foundOutput).not.toContain("Huge neighbor");

			await saveTask("TASK-9007199254740992.0002", "Huge dotted target");
			const dotted = await $`bun ${CLI_PATH} task view TASK-09007199254740992.2 --plain`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();
			const dottedOutput = normalizeCliOutput(dotted.stdout.toString() + dotted.stderr.toString());
			expect(dottedOutput).toContain("Huge dotted target");

			await Bun.write(
				join(core.filesystem.tasksDir, "task-09007199254740992 - Huge-padded-duplicate.md"),
				serializeTask({
					id: "TASK-09007199254740992",
					title: "Huge padded duplicate",
					status: "To Do",
					assignee: [],
					createdDate: "2026-07-10",
					labels: [],
					dependencies: [],
				}),
			);
			const ambiguous = await $`bun ${CLI_PATH} task view TASK-9007199254740992 --plain`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();
			const ambiguousOutput = normalizeCliOutput(ambiguous.stdout.toString() + ambiguous.stderr.toString());
			expect(ambiguous.exitCode).toBe(1);
			expect(ambiguousOutput).toContain("Task ID TASK-9007199254740992 is ambiguous");
			expect(ambiguousOutput).toContain("task-9007199254740992 - Huge-target.md");
			expect(ambiguousOutput).toContain("task-09007199254740992 - Huge-padded-duplicate.md");
			expect(ambiguousOutput).toContain("backlog doctor");
			expect(ambiguousOutput).not.toContain("Huge neighbor");
		});

		it("should not modify task files (read-only operation)", async () => {
			const core = new Core(TEST_DIR);

			// Create a test task
			const originalTask = {
				id: "task-1",
				title: "Read Only Test",
				status: "To Do",
				assignee: [],
				createdDate: "2025-06-08",
				labels: ["readonly"],
				dependencies: [],
				rawContent: "Original description",
			};

			await core.createTask(originalTask, false);

			// Load the task (simulating view operation)
			const viewedTask = await core.filesystem.loadTask("task-1");

			// Load again to verify nothing changed
			const secondView = await core.filesystem.loadTask("task-1");

			expect(viewedTask).toEqual(secondView);
			expect(viewedTask?.title).toBe("Read Only Test");
			expect(viewedTask?.rawContent).toBe("Original description");
		});
	});

	describe("a task file that cannot be read", () => {
		it.each(["tasks", "completed", "archive/tasks"])(
			"is named with the fault by task view and task edit in backlog/%s, and stays unchanged",
			async (folder) => {
				await initializeTestProject(new Core(TEST_DIR), "Unreadable Task Project");
				const path = `backlog/${folder}/task-2 - Second.md`;
				const damaged = "---\nid: TASK-2\ntitle: Second: with a colon\nstatus: To Do\n---\n";
				await mkdir(join(TEST_DIR, "backlog", folder), { recursive: true });
				await writeFile(join(TEST_DIR, path), damaged);

				const view = await $`bun ${CLI_PATH} task view 2 --plain`.cwd(TEST_DIR).quiet().nothrow();
				const edit = await $`bun ${CLI_PATH} task edit 2 -s Done`.cwd(TEST_DIR).quiet().nothrow();
				for (const result of [view, edit]) {
					const stderr = result.stderr.toString();
					expect(result.exitCode).toBe(1);
					expect(stderr).toContain(`${path} cannot be read`);
					expect(stderr).toContain("(line 3)");
					expect(stderr).toContain("Run 'backlog doctor'");
					expect(stderr).not.toContain("not found");
				}
				expect(edit.stderr.toString()).toContain("No changes were applied.");
				expect(await Bun.file(join(TEST_DIR, path)).text()).toBe(damaged);
			},
		);
	});

	describe("task shortcut command", () => {
		beforeEach(async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "Shortcut Test Project");
		});

		it("should display formatted task details like the view command", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Shortcut Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Shortcut description",
				},
				false,
			);

			const resultShortcut = await $`bun ${CLI_PATH} task 1 --plain`.cwd(TEST_DIR).quiet();
			const resultView = await $`bun ${CLI_PATH} task view 1 --plain`.cwd(TEST_DIR).quiet();

			const outShortcut = resultShortcut.stdout.toString();
			const outView = resultView.stdout.toString();

			expect(outShortcut).toBe(outView);
			expect(outShortcut).toContain("# TASK-1 - Shortcut Task");
		});
	});

	describe("task edit command", () => {
		beforeEach(async () => {
			// Set up a git repository and initialize backlog
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "Edit Test Project", true);
		});

		it("refuses a first-line marker that would become active when saving the description", async () => {
			const core = new Core(TEST_DIR);
			const marker = "<!-- SECTION:DESCRIPTION:END -->";
			const original = `Mention ${marker} inline.`;
			const { task } = await core.createTaskFromInput({ title: "Markers", description: original });
			const edit = { description: `\r\n  ${marker}\r\nImportant` };
			await expect(core.updateTaskFromInput(task.id, edit, false)).rejects.toThrow(marker);
			expect((await core.filesystem.loadTask(task.id))?.description).toBe(original);
		});

		it("keeps comments visible when the description quotes an unfinished Comments block", async () => {
			const core = new Core(TEST_DIR);
			const { task } = await core.createTaskFromInput({ title: "Example" });
			const description = "## Comments\n<!-- COMMENTS:BEGIN -->\nExample";
			await core.updateTaskFromInput(task.id, { appendComments: ["First"] }, false);
			await core.updateTaskFromInput(task.id, { description }, false);
			await core.updateTaskFromInput(task.id, { appendComments: ["Next"] }, false);
			const saved = await core.filesystem.loadTask(task.id);
			expect(saved?.description).toBe(description);
			expect(saved?.comments?.map(({ body }) => body)).toEqual(["First", "Next"]);
		});

		it("rejects incomplete comments without partially updating the task", async () => {
			const core = new Core(TEST_DIR);
			const { task } = await core.createTaskFromInput({ title: "Comments" });
			for (const flags of [
				["--comment-author", "Alex"],
				["--author", "Alex"],
				["--comment", "Valid", "--comment", " "],
				["--comment", "First\n---\nSecond"],
			]) {
				const result = await $`bun ${CLI_PATH} task edit ${task.id} --title "Changed" ${flags}`
					.cwd(TEST_DIR)
					.quiet()
					.nothrow();
				expect(result.exitCode).not.toBe(0);
				expect(result.stderr.toString()).toMatch(/comment/i);
			}
			await $`bun ${CLI_PATH} task edit ${task.id} --comment "One, two" --comment "Three" --author Alex`
				.cwd(TEST_DIR)
				.quiet();
			const saved = await core.filesystem.loadTask(task.id);
			expect(saved?.title).toBe("Comments");
			expect(saved?.comments?.map(({ body, author }) => [body, author])).toEqual([
				["One, two", "Alex"],
				["Three", "Alex"],
			]);
		});

		it("should update task title, description, and status", async () => {
			setSystemTime(new Date(EDIT_TIME));
			const core = new Core(TEST_DIR);

			// Create a test task
			await core.createTask(
				{
					id: "task-1",
					title: "Original Title",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Original description",
				},
				false,
			);

			// Load and edit the task
			const task = await core.filesystem.loadTask("task-1");
			expect(task).not.toBeNull();

			await core.updateTaskFromInput(
				"task-1",
				{
					title: "Updated Title",
					description: "Updated description",
					status: "In Progress",
				},
				false,
			);

			// Verify changes were persisted
			const updatedTask = await core.filesystem.loadTask("task-1");
			expect(updatedTask?.title).toBe("Updated Title");
			expect(extractStructuredSection(updatedTask?.rawContent || "", "description")).toBe("Updated description");
			expect(updatedTask?.status).toBe("In Progress");
			expect(updatedTask?.updatedDate).toBe(EDIT_TIME);
		});

		it("should replace labels from repeated CLI label flags", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-6",
					title: "Repeated Label Replace Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["old1", "old2"],
					dependencies: [],
					rawContent: "Testing repeated label replacement",
				},
				false,
			);

			await $`bun ${CLI_PATH} task edit task-6 --label new1 --label new2,new3 --plain`.cwd(TEST_DIR).quiet();

			const updatedTask = await core.filesystem.loadTask("task-6");
			expect(updatedTask?.labels).toEqual(["new1", "new2", "new3"]);
		});

		it("should add labels from repeated CLI add-label flags", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-7",
					title: "Repeated Label Add Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["existing"],
					dependencies: [],
					rawContent: "Testing repeated label additions",
				},
				false,
			);

			await $`bun ${CLI_PATH} task edit task-7 --add-label video --add-label test,bug --plain`.cwd(TEST_DIR).quiet();

			const updatedTask = await core.filesystem.loadTask("task-7");
			expect(updatedTask?.labels).toEqual(["existing", "video", "test", "bug"]);
		});

		it("should remove labels from repeated CLI remove-label flags", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-8",
					title: "Repeated Label Remove Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["keep", "drop1", "drop2", "drop3"],
					dependencies: [],
					rawContent: "Testing repeated label removals",
				},
				false,
			);

			await $`bun ${CLI_PATH} task edit task-8 --remove-label drop1 --remove-label drop2,drop3 --plain`
				.cwd(TEST_DIR)
				.quiet();

			const updatedTask = await core.filesystem.loadTask("task-8");
			expect(updatedTask?.labels).toEqual(["keep"]);
		});

		it("should clear labels from CLI clear-labels flag", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-9",
					title: "Clear Labels Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["old1", "old2"],
					dependencies: [],
					rawContent: "Testing label clearing",
				},
				false,
			);

			await $`bun ${CLI_PATH} task edit task-9 --clear-labels --plain`.cwd(TEST_DIR).quiet();

			const updatedTask = await core.filesystem.loadTask("task-9");
			expect(updatedTask?.labels).toEqual([]);
		});

		it("should reject mixing CLI label replacement with label mutations", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-10",
					title: "Mixed Label Mode Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["old"],
					dependencies: [],
					rawContent: "Testing mixed label mode rejection",
				},
				false,
			);

			const addResult = await $`bun ${CLI_PATH} task edit task-10 --label replacement --add-label extra --plain`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();
			const removeResult = await $`bun ${CLI_PATH} task edit task-10 --label replacement --remove-label old --plain`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();
			const clearResult = await $`bun ${CLI_PATH} task edit task-10 --clear-labels --add-label extra --plain`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();

			for (const result of [addResult, removeResult]) {
				expect(result.exitCode).toBe(1);
				expect(result.stderr.toString()).toContain("Cannot combine --label with --add-label or --remove-label");
			}
			expect(clearResult.exitCode).toBe(1);
			expect(clearResult.stderr.toString()).toContain(
				"Cannot combine --clear-labels with --label, --add-label, or --remove-label",
			);
			const updatedTask = await core.filesystem.loadTask("task-10");
			expect(updatedTask?.labels).toEqual(["old"]);
		});

		it("adds and removes single dependencies and modified files, keeping the other entries", async () => {
			const core = new Core(TEST_DIR);
			const { task: first } = await core.createTaskFromInput({ title: "First" });
			const { task: second } = await core.createTaskFromInput({ title: "Second" });
			const { task } = await core.createTaskFromInput({
				title: "List patches",
				dependencies: [first.id],
				modifiedFiles: ["a.ts", "b.ts"],
			});
			const edit = (flags: string[]) =>
				$`bun ${CLI_PATH} task edit ${task.id} ${flags}`.cwd(TEST_DIR).quiet().nothrow();
			const savedLists = async () => {
				const saved = await core.filesystem.loadTask(task.id);
				return { dependencies: saved?.dependencies, modifiedFiles: saved?.modifiedFiles };
			};

			const added = await edit(["--add-dep", second.id, "--add-modified-file", "c.ts,a.ts"]);
			expect(added.exitCode).toBe(0);
			expect(added.stdout.toString()).toContain(`Updated task ${task.id}`);
			expect(await savedLists()).toEqual({
				dependencies: [first.id, second.id],
				modifiedFiles: ["a.ts", "b.ts", "c.ts"],
			});

			expect((await edit(["--remove-dep", first.id, "--remove-modified-file", "b.ts"])).exitCode).toBe(0);
			expect(await savedLists()).toEqual({ dependencies: [second.id], modifiedFiles: ["a.ts", "c.ts"] });

			const unknown = await edit(["--add-dep", "task-99", "--add-modified-file", "d.ts"]);
			expect(unknown.exitCode).toBe(1);
			expect(unknown.stderr.toString()).toContain("task-99");
			expect(await savedLists()).toEqual({ dependencies: [second.id], modifiedFiles: ["a.ts", "c.ts"] });

			expect((await edit(["--modified-file", "only.ts"])).exitCode).toBe(0);
			expect((await savedLists()).modifiedFiles).toEqual(["only.ts"]);
		});

		it("rejects a blank list flag before writing any field and explains how to correct it", async () => {
			const core = new Core(TEST_DIR);
			const { task } = await core.createTaskFromInput({
				title: "Clear lists",
				labels: ["ui"],
				modifiedFiles: ["a.ts"],
				acceptanceCriteria: [{ text: "Keep this criterion", checked: true }],
			});
			if (!task.filePath) throw new Error("expected the created task file");
			const before = await Bun.file(task.filePath).text();

			for (const [flags, guidance] of [
				[["-l", ""], "--clear-labels"],
				[["--label", "api", "--label", "  "], "--clear-labels"],
				[["--modified-file", ""], "--clear-modified-files"],
				[["--dep", ""], "--clear-deps"],
				[["--depends-on", ", ,"], "--clear-deps"],
				[["--ref", ""], "--clear-refs"],
				[["--doc", ""], "--clear-docs"],
				[["--decision", ""], "--clear-decisions"],
				[["--acceptance-criteria", ""], "--clear-ac"],
				[["--ac", "  "], "--clear-ac"],
				[["--dod", ""], "--dod"],
				[["--clear-labels", "--label", ""], "--clear-labels"],
			] as const) {
				const result = await $`bun ${CLI_PATH} task edit ${task.id} --priority high ${flags}`
					.cwd(TEST_DIR)
					.quiet()
					.nothrow();
				expect(result.exitCode).toBe(1);
				expect(result.stderr.toString()).toContain(guidance);
				expect(await Bun.file(task.filePath).text()).toBe(before);
			}

			await $`bun ${CLI_PATH} task edit ${task.id} --clear-modified-files --clear-labels --clear-ac`
				.cwd(TEST_DIR)
				.quiet();
			const cleared = await core.filesystem.loadTask(task.id);
			expect(cleared?.modifiedFiles).toEqual([]);
			expect(cleared?.labels).toEqual([]);
			expect(cleared?.acceptanceCriteriaItems ?? []).toHaveLength(0);
		});

		it("leaves every task in a batch untouched when a list flag is blank", async () => {
			const core = new Core(TEST_DIR);
			const { task: first } = await core.createTaskFromInput({ title: "First", references: ["a.ts"] });
			const { task: second } = await core.createTaskFromInput({ title: "Second", references: ["b.ts"] });
			if (!first.filePath || !second.filePath) throw new Error("expected both task files");
			const files = [first.filePath, second.filePath];
			const read = () => Promise.all(files.map((file) => Bun.file(file).text()));
			const before = await read();
			const result = await $`bun ${CLI_PATH} task edit ${first.id} ${second.id} --label api --ref ${""}`
				.cwd(TEST_DIR)
				.quiet()
				.nothrow();
			expect(result.exitCode).toBe(1);
			expect(result.stderr.toString()).toContain("--clear-refs");
			expect(await read()).toEqual(before);
		});

		it("rejects a full-list or clear flag combined with an add or remove flag of the same list", async () => {
			const core = new Core(TEST_DIR);
			const { task: first } = await core.createTaskFromInput({ title: "First" });
			const { task } = await core.createTaskFromInput({
				title: "List conflicts",
				dependencies: [first.id],
				modifiedFiles: ["a.ts"],
			});
			if (!task.filePath) throw new Error("expected the created task file");
			const before = await Bun.file(task.filePath).text();

			const cases: Array<{ flags: string[]; message: string }> = [
				{ flags: ["--dep", first.id, "--add-dep", first.id], message: "Cannot combine --dep with --add-dep" },
				{ flags: ["--clear-deps", "--remove-dep", first.id], message: "Cannot combine --clear-deps with --remove-dep" },
				{
					flags: ["--modified-file", "b.ts", "--remove-modified-file", "a.ts"],
					message: "Cannot combine --modified-file with --add-modified-file or --remove-modified-file",
				},
				{
					flags: ["--clear-modified-files", "--add-modified-file", "b.ts"],
					message: "Cannot combine --clear-modified-files with --add-modified-file",
				},
			];
			for (const { flags, message } of cases) {
				const result = await $`bun ${CLI_PATH} task edit ${task.id} ${flags}`.cwd(TEST_DIR).quiet().nothrow();
				expect(result.exitCode).toBe(1);
				expect(result.stderr.toString()).toContain(message);
			}
			expect(await Bun.file(task.filePath).text()).toBe(before);
		});

		it("names a linked worktree it cannot read and leaves the task unchanged", async () => {
			const core = new Core(TEST_DIR);
			const { task } = await core.createTaskFromInput({ title: "Unreadable worktree" });
			if (!task.filePath) throw new Error("expected the created task file");
			const before = await Bun.file(task.filePath).text();
			const worktree = `${TEST_DIR}-linked`;
			await $`git worktree add --detach ${worktree}`.cwd(TEST_DIR).quiet();
			try {
				// Stands in for a worktree that another Git command is adding or removing, or one that stays
				// broken: Git cannot open a worktree whose .git file points at a missing directory.
				await writeFile(join(worktree, ".git"), "gitdir: /nonexistent/gitdir\n");

				const result = await $`bun ${CLI_PATH} task edit ${task.id} --add-modified-file src/a.ts`
					.cwd(TEST_DIR)
					.quiet()
					.nothrow();
				const stderr = result.stderr.toString();
				expect(result.exitCode).toBe(1);
				expect(stderr).toContain(`Cannot read the Git worktree at ${worktree}.`);
				expect(stderr).toContain("Try again when that command has finished.");
				expect(stderr).toContain("git worktree repair");
				expect(stderr).not.toContain("usage:");
				expect(await Bun.file(task.filePath).text()).toBe(before);
			} finally {
				await rm(worktree, { recursive: true, force: true });
			}
		});

		it("should replace assignees from repeated CLI assignee flags", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-11",
					title: "Repeated Assignee Replace Test",
					status: "To Do",
					assignee: ["@old"],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Testing repeated assignee replacement",
				},
				false,
			);

			const attempt = await $`bun ${CLI_PATH} task edit task-11 -a @alice -a @bob,@carol -s Done --plain`
				.cwd(TEST_DIR)
				.quiet()
				.nothrow();
			expect(attempt.exitCode).not.toBe(0);
			expect(attempt.stderr.toString()).toContain("@old");
			expect((await core.filesystem.loadTask("task-11"))?.status).toBe("To Do");
			const token = attempt.stderr.toString().match(/--take-over ([a-f0-9]+)/)?.[1];
			expect(token).toBeDefined();
			await $`bun ${CLI_PATH} task edit task-11 -a @alice -a @bob,@carol -s Done --take-over ${token} --plain`
				.cwd(TEST_DIR)
				.quiet();
			expect((await core.filesystem.loadTask("task-11"))?.status).toBe("Done");

			const updatedTask = await core.filesystem.loadTask("task-11");
			expect(updatedTask?.assignee).toEqual(["@alice", "@bob", "@carol"]);
		});

		it("should split comma-separated assignees on task edit", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-12",
					title: "Comma Assignee Edit Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Testing comma-separated assignee editing",
				},
				false,
			);

			await $`bun ${CLI_PATH} task edit task-12 -a "@alice,@bob" --plain`.cwd(TEST_DIR).quiet();

			const updatedTask = await core.filesystem.loadTask("task-12");
			expect(updatedTask?.assignee).toEqual(["@alice", "@bob"]);
		});

		it("requires an explicit clear and confirmation to remove current assignees", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-13",
					title: "Explicit Unassign Test",
					status: "To Do",
					assignee: ["@alice", "@bob"],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Testing explicit unassign",
				},
				false,
			);

			for (const flags of [
				["-a", ""],
				["-a", "@sam", "--clear-assignees"],
			]) {
				const refused = await $`bun ${CLI_PATH} task edit task-13 ${flags}`.cwd(TEST_DIR).quiet().nothrow();
				expect(refused.exitCode).toBe(1);
				expect(refused.stderr.toString()).toContain("--clear-assignees");
				expect(refused.stderr.toString()).not.toContain("--take-over");
			}
			const attempt = await $`bun ${CLI_PATH} task edit task-13 --clear-assignees`.cwd(TEST_DIR).quiet().nothrow();
			expect(attempt.exitCode).not.toBe(0);
			const token = attempt.stderr.toString().match(/--take-over ([a-f0-9]+)/)?.[1];
			expect(token).toBeDefined();
			expect((await core.filesystem.loadTask("task-13"))?.assignee).toEqual(["@alice", "@bob"]);
			await $`bun ${CLI_PATH} task edit task-13 --clear-assignees --take-over ${token}`.cwd(TEST_DIR).quiet();
			expect((await core.filesystem.loadTask("task-13"))?.assignee).toEqual([]);
		});

		it("should keep existing assignees when task edit omits the assignee flag", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-14",
					title: "Assignee Preserved Test",
					status: "To Do",
					assignee: ["@alice"],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Testing assignee preservation",
				},
				false,
			);

			await $`bun ${CLI_PATH} task edit task-14 -t "Assignee Preserved Renamed" --plain`.cwd(TEST_DIR).quiet();
			expect((await core.filesystem.loadTask("task-14"))?.assignee).toEqual(["@alice"]);
		});

		it("should automatically set updated_date field when editing", async () => {
			setSystemTime(new Date(EDIT_TIME));
			const core = new Core(TEST_DIR);

			// Create a test task
			await core.createTask(
				{
					id: "task-6",
					title: "Updated Date Test",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-07",
					labels: [],
					dependencies: [],
					rawContent: "Testing updated date",
				},
				false,
			);

			// Edit the task (without manually setting updatedDate)
			await core.updateTaskFromInput("task-6", { title: "Updated Title" }, false);

			// Verify updated_date was automatically set to today's date
			const updatedTask = await core.filesystem.loadTask("task-6");
			expect(updatedTask?.updatedDate).toBe(EDIT_TIME);
			expect(updatedTask?.createdDate).toBe("2025-06-07"); // Should remain unchanged
		});

		it("should preserve YAML frontmatter formatting", async () => {
			setSystemTime(new Date(EDIT_TIME));
			const core = new Core(TEST_DIR);

			// Create a test task
			await core.createTask(
				{
					id: "task-8",
					title: "YAML Test",
					status: "To Do",
					assignee: ["testuser"],
					createdDate: "2025-06-08",
					labels: ["yaml", "test"],
					dependencies: ["task-1"],
					rawContent: "Testing YAML preservation",
				},
				false,
			);

			// Edit the task
			await core.updateTaskFromInput(
				"task-8",
				{
					title: "Updated YAML Test",
					status: "In Progress",
				},
				false,
			);

			// Verify all frontmatter fields are preserved
			const updatedTask = await core.filesystem.loadTask("task-8");
			expect(updatedTask?.id).toBe("TASK-8"); // IDs normalized to uppercase
			expect(updatedTask?.title).toBe("Updated YAML Test");
			expect(updatedTask?.status).toBe("In Progress");
			expect(updatedTask?.assignee).toEqual(["testuser"]);
			expect(updatedTask?.createdDate).toBe("2025-06-08");
			expect(updatedTask?.updatedDate).toBe(EDIT_TIME);
			expect(updatedTask?.labels).toEqual(["yaml", "test"]);
			expect(updatedTask?.dependencies).toEqual(["task-1"]);
			expect(updatedTask?.rawContent).toBe("Testing YAML preservation");
		});

		it("preserves a fenced ## Description example when appending notes (#1466)", async () => {
			const core = new Core(TEST_DIR);
			const taskPath = join(core.filesystem.tasksDir, "task-9 - Fenced.md");
			const original = [
				"---",
				"id: TASK-9",
				"title: Fenced",
				"status: To Do",
				"---",
				"",
				"## Description",
				"",
				"<!-- SECTION:DESCRIPTION:BEGIN -->",
				"d",
				"<!-- SECTION:DESCRIPTION:END -->",
				"",
				"## Template",
				"",
				"```md",
				"## Description",
				"",
				"Text of the example",
				"```",
				"",
			].join("\n");
			await Bun.write(taskPath, original);

			const result = await $`bun ${CLI_PATH} task edit TASK-9 --append-notes n`.cwd(TEST_DIR).quiet();
			expect(result.exitCode).toBe(0);

			const updated = await Bun.file(taskPath).text();
			expect(updated).toContain("## Template\n\n```md\n## Description\n\nText of the example\n```");
			expect(updated).toContain("<!-- SECTION:NOTES:BEGIN -->\nn\n<!-- SECTION:NOTES:END -->");
		});
	});
});
