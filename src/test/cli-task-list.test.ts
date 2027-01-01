import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;
const CLI_PATH = getTestCliPath();

/**
 * An archived record that cannot be parsed is never cached, so the reader reads it again and logs
 * it again under DEBUG every time the archived corpus is loaded. Counting those lines counts the
 * corpus reads one command makes.
 */
async function writeUnparseableArchivedTask(): Promise<void> {
	await writeFile(
		join(TEST_DIR, "backlog", "archive", "tasks", "task-99 - Broken.md"),
		"---\nid: TASK-99\ntitle: [unclosed\nstatus: Done\n---\n\nbroken\n",
	);
}

async function listCountingArchiveReads(args: string[]): Promise<{ stdout: string; archiveReads: number }> {
	const result = await $`bun ${[CLI_PATH, "task", "list", ...args]}`
		.cwd(TEST_DIR)
		.env({ ...process.env, DEBUG: "1" })
		.quiet();
	expect(result.exitCode).toBe(0);
	return {
		stdout: result.stdout.toString(),
		archiveReads: result.stderr
			.toString()
			.split("\n")
			.filter((line) => line.startsWith("Failed to parse archived task file")).length,
	};
}

describe("CLI Integration", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it.each(["directory", "file"])("reads a project beneath an empty .git %s", async (kind) => {
		const project = join(TEST_DIR, "project");
		const core = new Core(project);
		await initializeTestProject(core, "Local tasks");
		await core.createTaskFromInput({ title: "Local work" }, false);

		const marker = join(TEST_DIR, ".git");
		if (kind === "directory") await mkdir(marker);
		else await writeFile(marker, "");

		const list = await $`bun ${CLI_PATH} task list --plain`.cwd(project).quiet();
		expect(list.text()).toContain("TASK-1");
		const view = await $`bun ${CLI_PATH} task view TASK-1 --plain`.cwd(project).quiet();
		expect(view.text()).toContain("Local work");
	});

	it("names a broken parent checkout and refuses to allocate a task there", async () => {
		const project = join(TEST_DIR, "project");
		const core = new Core(project);
		await initializeTestProject(core, "Local tasks");
		const marker = join(TEST_DIR, ".git");
		await mkdir(marker);
		await writeFile(join(marker, "HEAD"), "broken\n");

		const result = await $`bun ${CLI_PATH} task create "Unsafe write"`.cwd(project).quiet().nothrow();
		expect(result.exitCode).toBe(1);
		expect(result.stderr.toString()).toContain(marker);
		expect(await core.fs.listTasks()).toEqual([]);
	});

	describe("task list command", () => {
		beforeEach(async () => {
			// Set up a git repository and initialize backlog
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "List Test Project", true);
		});

		it("should show 'No tasks found' when no tasks exist", async () => {
			const core = new Core(TEST_DIR);
			const tasks = await core.filesystem.listTasks();
			expect(tasks).toHaveLength(0);
		});

		it("shows newest or earliest due tasks first without changing manual order", async () => {
			const core = new Core(TEST_DIR);
			for (const [id, createdDate, dueDate] of [
				["TASK-1", "2026-03-01 09:00", undefined],
				["TASK-2", "2026-03-01T10:00:00Z", "2026-04-04"],
				["TASK-3", "2026-03-01T08:30:00Z", "2026-04-02"],
			] as const) {
				await core.createTask(
					{
						id,
						title: `Item ${id.slice(-1)}`,
						status: "To Do",
						assignee: [],
						labels: [],
						dependencies: [],
						createdDate,
						dueDate,
						ordinal: Number(id.slice(-1)),
					},
					false,
				);
			}
			const ids = async (...options: string[]) => {
				const result = await $`bun ${CLI_PATH} task list --json ${options}`.cwd(TEST_DIR).quiet();
				return result.json().tasks.map((row: { id: string }) => row.id);
			};
			expect(await ids("--sort", "newest")).toEqual(["TASK-2", "TASK-1", "TASK-3"]);
			expect(await ids("--sort", "due-date")).toEqual(["TASK-3", "TASK-2", "TASK-1"]);
			expect(await ids()).toEqual(["TASK-1", "TASK-2", "TASK-3"]);
		});

		it("should list tasks grouped by status", async () => {
			const core = new Core(TEST_DIR);

			// Create test tasks with different statuses
			await core.createTask(
				{
					id: "task-1",
					title: "First Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "First test task",
				},
				false,
			);

			await core.createTask(
				{
					id: "task-2",
					title: "Second Task",
					status: "Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Second test task",
				},
				false,
			);

			await core.createTask(
				{
					id: "task-3",
					title: "Third Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Third test task",
				},
				false,
			);

			const tasks = await core.filesystem.listTasks();
			expect(tasks).toHaveLength(3);

			// Verify tasks are grouped correctly by status
			const todoTasks = tasks.filter((t) => t.status === "To Do");
			const doneTasks = tasks.filter((t) => t.status === "Done");

			expect(todoTasks).toHaveLength(2);
			expect(doneTasks).toHaveLength(1);
			expect(todoTasks.map((t) => t.id)).toEqual(["TASK-1", "TASK-3"]); // IDs normalized to uppercase
			expect(doneTasks.map((t) => t.id)).toEqual(["TASK-2"]); // IDs normalized to uppercase
		});

		it("should respect config status order", async () => {
			const core = new Core(TEST_DIR);

			// Load and verify default config status order
			const config = await core.filesystem.loadConfig();
			expect(config?.statuses).toEqual(["To Do", "In Progress", "Done"]);
		});

		it("should filter tasks by status", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "First Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "First test task",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Second Task",
					status: "Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Second test task",
				},
				false,
			);

			const result = await $`bun ${CLI_PATH} task list --plain --status Done`.cwd(TEST_DIR).quiet();
			const out = result.stdout.toString();
			expect(out).toContain("Done:");
			expect(out).toContain("TASK-2 - Second Task"); // IDs normalized to uppercase
			expect(out).not.toContain("TASK-1");
		});

		it("should show acceptance criteria progress only for tasks with criteria", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Task With Criteria",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Task with acceptance criteria",
					acceptanceCriteriaItems: [
						{ index: 1, text: "First criterion", checked: true },
						{ index: 2, text: "Second criterion", checked: false },
						{ index: 3, text: "Third criterion", checked: false },
					],
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Task Without Criteria",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Task without acceptance criteria",
				},
				false,
			);

			const result = await $`bun ${CLI_PATH} task list --plain`.cwd(TEST_DIR).quiet();
			const out = result.stdout.toString();
			expect(out).toContain("TASK-1 - Task With Criteria (ac: 1/3)");
			expect(out).toContain("TASK-2 - Task Without Criteria");
			expect(out).not.toContain("Task Without Criteria (ac:");
		});

		it("should filter tasks by status case-insensitively", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "First Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "First test task",
				},
				true,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Second Task",
					status: "Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Second test task",
				},
				true,
			);

			const testCases = ["done", "DONE", "DoNe"];

			for (const status of testCases) {
				const result = await $`bun ${CLI_PATH} task list --plain --status ${status}`.cwd(TEST_DIR).quiet();
				const out = result.stdout.toString();
				expect(out).toContain("Done:");
				expect(out).toContain("TASK-2 - Second Task"); // IDs normalized to uppercase
				expect(out).not.toContain("TASK-1");
			}

			// Test with -s flag
			const resultShort = await $`bun ${CLI_PATH} task list --plain -s done`.cwd(TEST_DIR).quiet();
			const outShort = resultShort.stdout.toString();
			expect(outShort).toContain("Done:");
			expect(outShort).toContain("TASK-2 - Second Task"); // IDs normalized to uppercase
			expect(outShort).not.toContain("TASK-1");
		});

		it("should find a task whose file writes the configured status with other spaces", async () => {
			const core = new Core(TEST_DIR);
			const config = await core.filesystem.loadConfig();
			if (!config) throw new Error("Expected test config to exist");
			await core.filesystem.saveConfig({ ...config, statuses: ["Todo", "Done"] });
			await core.createTask(
				{
					id: "task-1",
					title: "First Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
				},
				false,
			);

			for (const status of ["Todo", "to do"]) {
				const result = await $`bun ${CLI_PATH} task list --plain --status ${status}`.cwd(TEST_DIR).quiet();
				expect(result.stdout.toString(), status).toContain("TASK-1 - First Task");
			}
		});

		it("should reject a status that the project does not have", async () => {
			for (const args of [
				["--plain", "--status", "Bogus"],
				["--json", "--status", "Done,Bogus"],
			]) {
				const result = await $`bun ${CLI_PATH} task list ${args}`.cwd(TEST_DIR).nothrow().quiet();
				expect(result.exitCode, args.join(" ")).toBe(1);
				expect(result.stdout.toString()).toBe("");
				expect(result.stderr.toString()).toContain(
					"Invalid status: Bogus. Valid statuses are: To Do, In Progress, Done",
				);
			}
		});

		it("should filter tasks by assignee", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Assigned Task",
					status: "To Do",
					assignee: ["alice"],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Assigned task",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Unassigned Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Other task",
				},
				false,
			);

			const result = await $`bun ${CLI_PATH} task list --plain --assignee alice`.cwd(TEST_DIR).quiet();
			const out = result.stdout.toString();
			expect(out).toContain("TASK-1 - Assigned Task"); // IDs normalized to uppercase
			expect(out).not.toContain("TASK-2 - Unassigned Task");
		});

		it("should filter tasks without an assignee using --unassigned", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Assigned Task",
					status: "To Do",
					assignee: ["alice"],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Assigned task",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Unassigned Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Other task",
				},
				false,
			);

			const result = await $`bun ${CLI_PATH} task list --plain --unassigned`.cwd(TEST_DIR).quiet();
			const out = result.stdout.toString();
			expect(out).toContain("TASK-2 - Unassigned Task");
			expect(out).not.toContain("TASK-1 - Assigned Task");
		});

		it("should reject combining --unassigned with --assignee", async () => {
			const result = await $`bun ${CLI_PATH} task list --plain --assignee alice --unassigned`
				.cwd(TEST_DIR)
				.quiet()
				.nothrow();
			expect(result.exitCode).toBe(1);
			expect(result.stderr.toString()).toContain("--unassigned cannot be combined with --assignee");
		});

		it("should filter tasks by labels requiring every requested label", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "UI Bug Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["UI", "Bug"],
					dependencies: [],
					rawContent: "UI bug task",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "UI Only Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["ui"],
					dependencies: [],
					rawContent: "UI only task",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-3",
					title: "Bug Only Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: ["bug"],
					dependencies: [],
					rawContent: "Bug only task",
				},
				false,
			);

			const commaResult = await $`bun ${CLI_PATH} task list --plain --labels ui,bug`.cwd(TEST_DIR).quiet();
			const repeatedResult = await $`bun ${CLI_PATH} task list --plain --labels ui --labels bug`.cwd(TEST_DIR).quiet();

			for (const result of [commaResult, repeatedResult]) {
				const out = result.stdout.toString();
				expect(out).toContain("TASK-1 - UI Bug Task");
				expect(out).not.toContain("TASK-2 - UI Only Task");
				expect(out).not.toContain("TASK-3 - Bug Only Task");
			}
		});

		it("should filter tasks by search query", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Billing Webhook",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					description: "Handle invoice payment callbacks.",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Profile Settings",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					description: "Update account preferences.",
				},
				false,
			);

			const result = await $`bun ${CLI_PATH} task list --plain --search "invoice payment"`.cwd(TEST_DIR).quiet();
			const out = result.stdout.toString();
			expect(out).toContain("TASK-1 - Billing Webhook");
			expect(out).not.toContain("TASK-2 - Profile Settings");
		});

		it("should apply plain limit before regrouping sorted tasks by status", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Low Priority First ID",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					priority: "low",
					rawContent: "Low priority task",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "High Priority Later ID",
					status: "Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					priority: "high",
					rawContent: "High priority task",
				},
				false,
			);

			const result = await $`bun ${CLI_PATH} task list --plain --limit 1`.cwd(TEST_DIR).quiet();
			const out = result.stdout.toString();
			expect(out).toContain("Done:");
			expect(out).toContain("[HIGH] TASK-2 - High Priority Later ID");
			expect(out).not.toContain("To Do:");
			expect(out).not.toContain("TASK-1 - Low Priority First ID");
		});

		it("should use configured custom priorities for create, list, search, and help", async () => {
			const core = new Core(TEST_DIR);
			const config = await core.filesystem.loadConfig();
			if (!config) {
				throw new Error("Expected test config to exist");
			}
			await core.filesystem.saveConfig({
				...config,
				priorities: ["Very High", "High", "Medium", "Low", "Very Low"],
			});

			await $`bun ${CLI_PATH} task create "Custom priority urgent task" --priority "Very High" --plain`
				.cwd(TEST_DIR)
				.quiet();
			await $`bun ${CLI_PATH} task create "Custom priority later task" --priority "Very Low" --plain`
				.cwd(TEST_DIR)
				.quiet();

			const listResult = await $`bun ${CLI_PATH} task list --plain --priority "very high"`.cwd(TEST_DIR).quiet();
			const listOutput = listResult.stdout.toString();
			expect(listOutput).toContain("[VERY HIGH] TASK-1 - Custom priority urgent task");
			expect(listOutput).not.toContain("Custom priority later task");

			const searchResult = await $`bun ${CLI_PATH} search "Custom priority" --priority "VERY HIGH" --plain`
				.cwd(TEST_DIR)
				.quiet();
			const searchOutput = searchResult.stdout.toString();
			expect(searchOutput).toContain("TASK-1 - Custom priority urgent task");
			expect(searchOutput).not.toContain("TASK-2 - Custom priority later task");

			const helpOutput = (await $`bun ${CLI_PATH} task create --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			expect(helpOutput).toContain("set priority: Very High, High, Medium, Low, Very Low");
		});

		it("should combine search, labels, and existing task list filters", async () => {
			const core = new Core(TEST_DIR);
			const milestone = await core.createMilestone("Release Filters");

			await core.createTask(
				{
					id: "task-1",
					title: "OAuth Parent",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "Parent task",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-1.1",
					title: "OAuth Callback",
					status: "To Do",
					assignee: ["alice"],
					createdDate: "2025-06-08",
					labels: ["security", "api"],
					dependencies: [],
					description: "Implement token exchange callback.",
					milestone: milestone.id,
					parentTaskId: "task-1",
					priority: "high",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-1.2",
					title: "OAuth Callback Missing Label",
					status: "To Do",
					assignee: ["alice"],
					createdDate: "2025-06-08",
					labels: ["security"],
					dependencies: [],
					description: "Implement token exchange callback.",
					milestone: milestone.id,
					parentTaskId: "task-1",
					priority: "high",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "OAuth Callback Other Parent",
					status: "To Do",
					assignee: ["alice"],
					createdDate: "2025-06-08",
					labels: ["security", "api"],
					dependencies: [],
					description: "Implement token exchange callback.",
					milestone: milestone.id,
					priority: "high",
				},
				false,
			);

			const result =
				await $`bun ${CLI_PATH} task list --plain --status ${"To Do"} --assignee alice --milestone "Release Filters" --parent TASK-1 --priority high --labels security,api --search "OAuth Callback"`
					.cwd(TEST_DIR)
					.quiet();
			const out = result.stdout.toString();
			expect(out).toContain("[HIGH] TASK-1.1 - OAuth Callback");
			expect(out).not.toContain("TASK-1.2 - OAuth Callback Missing Label");
			expect(out).not.toContain("TASK-2 - OAuth Callback Other Parent");
		});

		it("should filter tasks by readiness using --ready and --ready --json", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Done Dep",
					status: "Done",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "In Progress Dep",
					status: "In Progress",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-3",
					title: "Blocked Task",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: ["task-2"],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-4",
					title: "Ready Task",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: ["task-1"],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);

			const plainResult = await $`bun ${CLI_PATH} task list --plain --ready`.cwd(TEST_DIR).quiet();
			const plainOut = plainResult.stdout.toString();
			expect(plainOut).toContain("TASK-4 - Ready Task");
			expect(plainOut).not.toContain("TASK-2 - In Progress Dep");
			expect(plainOut).not.toContain("TASK-3 - Blocked Task");

			const jsonResult = await $`bun ${CLI_PATH} task list --json --ready`.cwd(TEST_DIR).quiet();
			const json = JSON.parse(jsonResult.stdout.toString());
			const readyIds = json.tasks.map((t: { id: string }) => t.id);
			expect(readyIds).toContain("TASK-4");
			expect(readyIds).not.toContain("TASK-2");
			expect(readyIds).not.toContain("TASK-3");
			expect(readyIds).not.toContain("TASK-1");

			// Readiness must resolve against the whole graph, not the tasks left after --status.
			const scopedResult = await $`bun ${CLI_PATH} task list --plain --ready --status "To Do"`.cwd(TEST_DIR).quiet();
			const scopedOut = scopedResult.stdout.toString();
			expect(scopedOut).toContain("TASK-4 - Ready Task");
			expect(scopedOut).not.toContain("TASK-3 - Blocked Task");
		});

		it("should resolve --ready dependencies that were completed and moved out of the active corpus", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Completed Dep",
					status: "Done",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Depends On Completed",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: ["task-1"],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-3",
					title: "Depends On Nothing Known",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: ["task-404"],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			expect(await core.archiveTask("task-1", false)).toBe(true);

			const result = await $`bun ${CLI_PATH} task list --plain --ready`.cwd(TEST_DIR).quiet();
			const out = result.stdout.toString();
			expect(out).toContain("TASK-2 - Depends On Completed");
			// An unresolvable dependency fails closed instead of being treated as satisfied.
			expect(out).not.toContain("TASK-3 - Depends On Nothing Known");
		});

		it("uses the same single archive scan for identity and readiness with or without matches", async () => {
			const core = new Core(TEST_DIR);
			const createdDate = new Date().toISOString().slice(0, 10);
			await core.createTask(
				{
					id: "task-1",
					title: "Only Task",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate,
					rawContent: "",
				},
				false,
			);
			await writeUnparseableArchivedTask();

			const empty = await listCountingArchiveReads(["--json", "--assignee", "@nobody"]);
			const baseline = await listCountingArchiveReads(["--plain", "--assignee", "@nobody"]);
			const withVerdicts = await listCountingArchiveReads(["--json"]);
			expect(JSON.parse(empty.stdout).tasks).toEqual([]);
			expect(baseline.archiveReads).toBe(1);
			expect(empty.archiveReads).toBe(1);
			expect(JSON.parse(withVerdicts.stdout).tasks[0].isReady).toBe(true);
			expect(withVerdicts.archiveReads).toBe(1);
		});

		it("serializes --ready --json from the readiness pass the filter used", async () => {
			const core = new Core(TEST_DIR);
			const createdDate = new Date().toISOString().slice(0, 10);
			await core.createTask(
				{
					id: "task-1",
					title: "Ready Work",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: [],
					createdDate,
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Blocked Work",
					status: "To Do",
					assignee: [],
					labels: [],
					dependencies: ["task-1"],
					createdDate,
					rawContent: "",
				},
				false,
			);

			await writeUnparseableArchivedTask();

			const plainReady = await listCountingArchiveReads(["--plain", "--ready"]);
			const jsonReady = await listCountingArchiveReads(["--json", "--ready"]);

			// Readiness needs the archived corpus, so the filter reads it at least once.
			expect(plainReady.archiveReads).toBeGreaterThan(0);
			// Publishing the verdict must not cost a second read of the corpus it came from.
			expect(jsonReady.archiveReads).toBe(plainReady.archiveReads);

			const rows = JSON.parse(jsonReady.stdout).tasks as Array<{ id: string; isReady: boolean }>;
			expect(rows.map((row) => row.id)).toEqual(["TASK-1"]);
			// Every serialized row is one the filter selected, with the verdict that selected it.
			expect(rows.every((row) => row.isReady)).toBe(true);
			expect(plainReady.stdout).toContain("TASK-1 - Ready Work");
			expect(plainReady.stdout).not.toContain("TASK-2 - Blocked Work");
		});

		it("should keep --ready verdicts correct when display filters hide the dependencies", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-1",
					title: "Someone Elses Blocker",
					status: "In Progress",
					assignee: ["@other"],
					labels: [],
					dependencies: [],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-2",
					title: "Someone Elses Finished Work",
					status: "Done",
					assignee: ["@other"],
					labels: [],
					dependencies: [],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-3",
					title: "Mine Blocked",
					status: "To Do",
					assignee: ["@me"],
					labels: [],
					dependencies: ["task-1"],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);
			await core.createTask(
				{
					id: "task-4",
					title: "Mine Ready",
					status: "To Do",
					assignee: ["@me"],
					labels: [],
					dependencies: ["task-2"],
					createdDate: "2026-07-24",
					rawContent: "",
				},
				false,
			);

			// Both dependencies belong to @other, so --assignee @me removes them from the listing.
			// Readiness must still resolve them instead of calling them unknown.
			const assigneeResult = await $`bun ${CLI_PATH} task list --plain --ready --assignee @me`.cwd(TEST_DIR).quiet();
			const assigneeOut = assigneeResult.stdout.toString();
			expect(assigneeOut).toContain("TASK-4 - Mine Ready");
			expect(assigneeOut).not.toContain("TASK-3 - Mine Blocked");
			expect(assigneeOut).not.toContain("TASK-1 - Someone Elses Blocker");

			// TASK-4 is still ready when the list hides its finished dependency.
			const open = await $`bun ${CLI_PATH} task list --json --exclude-status Done --sort id`.cwd(TEST_DIR).quiet();
			expect(open.json().tasks).toMatchObject([
				{ id: "TASK-1", isReady: false, isBlocked: false },
				{ id: "TASK-3", isReady: false, isBlocked: true },
				{ id: "TASK-4", isReady: true, isBlocked: false },
			]);

			const unassignedResult = await $`bun ${CLI_PATH} task list --plain --ready --unassigned`.cwd(TEST_DIR).quiet();
			expect(unassignedResult.stdout.toString()).toContain("No tasks found.");
		});

		it("should reject invalid task list limit", async () => {
			const result = await $`bun ${CLI_PATH} task list --plain --limit 0`.cwd(TEST_DIR).nothrow().quiet();
			const out = result.stdout.toString() + result.stderr.toString();

			expect(result.exitCode).toBe(1);
			expect(out).toContain("--limit must be a positive integer (1 or greater).");
			expect(out).toContain("Try 'backlog task list --help' for options.");
		});
	});
});
