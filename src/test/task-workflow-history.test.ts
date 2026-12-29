import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { BacklogServer } from "../server/index.ts";
import type { WorkflowHistoryEntry } from "../types/index.ts";
import { formatUtcTimestamp } from "../utils/utc-timestamp.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, retry, safeCleanup } from "./test-utils.ts";

const CLI_PATH = getTestCliPath();

/** Entries without their times, which depend on the run clock. */
function changes(history: WorkflowHistoryEntry[] | undefined): Omit<WorkflowHistoryEntry, "at">[] {
	return (history ?? []).map(({ at: _at, ...change }) => change);
}

describe("task workflow history", () => {
	let dir: string;
	let core: Core;

	async function runCli(...args: string[]): Promise<string> {
		const result = await $`bun ${[CLI_PATH, ...args]}`.cwd(dir).nothrow().quiet();
		if (result.exitCode !== 0) throw new Error(result.stderr.toString());
		return result.stdout.toString();
	}

	async function savedHistory(taskId: string): Promise<WorkflowHistoryEntry[] | undefined> {
		return (await new Core(dir).fs.loadTask(taskId))?.workflowHistory;
	}

	async function createChecklistTask(title: string, criteria: string[], definitionOfDone: string[]) {
		const { task } = await core.createTaskFromInput(
			{
				title,
				acceptanceCriteria: criteria.map((text) => ({ text })),
				definitionOfDoneAdd: definitionOfDone,
				disableDefinitionOfDoneDefaults: true,
			},
			false,
		);
		return task.id;
	}

	beforeEach(async () => {
		dir = createUniqueTestDir("workflow-history");
		await mkdir(dir, { recursive: true });
		core = new Core(dir);
		await initializeFilesystemTestProject(core, "Workflow History");
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await core.fs.saveConfig({ ...config, statuses: ["To Do", "In Progress", "Review: QA", "Done"] });
	});

	afterEach(async () => {
		core.disposeContentStore();
		await safeCleanup(dir);
	});

	it("starts the history when a task is created or a draft is promoted, and records a demotion as Draft", async () => {
		const started = Math.floor(Date.now() / 1000) * 1000;
		const { task } = await core.createTaskFromInput({ title: "Created", status: "In Progress" }, false);
		const { task: draft } = await core.createTaskFromInput({ title: "Drafted", status: "Draft" }, false);
		expect((await core.fs.loadDraft(draft.id))?.workflowHistory).toBeUndefined();

		const { task: promoted } = await core.editTaskOrDraft(draft.id, { status: "To Do" }, false);
		const { task: demoted } = await core.editTaskOrDraft(promoted.id, { status: "Draft" }, false);

		const created = (await savedHistory(task.id)) ?? [];
		expect(changes(created)).toEqual([{ status: "In Progress" }]);
		expect(created[0]?.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
		expect(Date.parse(created[0]?.at ?? "")).toBeGreaterThanOrEqual(started);
		expect(Date.parse(created[0]?.at ?? "")).toBeLessThanOrEqual(Date.now());
		expect(changes((await core.fs.loadDraft(demoted.id))?.workflowHistory)).toEqual([
			{ status: "To Do" },
			{ from: "To Do", status: "Draft" },
		]);
	});

	it("records only self-reported CLI authors across comments, workflow changes and moves", async () => {
		await runCli("task", "create", "Review", "-a", "@dev", "--ac", "Tests", "--author", "Planner");
		await runCli(
			"task",
			"edit",
			"1",
			"-s",
			"In Progress",
			"--check-ac",
			"1",
			"--comment",
			"Checked",
			"--author",
			"@qa",
		);
		await runCli("task", "edit", "1", "-s", "In Progress", "--author", "Not a change");
		const view = JSON.parse(await runCli("task", "view", "1", "--json"));
		expect(view.task.workflowHistory).toMatchObject([
			{ status: "To Do", author: "Planner" },
			{ status: "In Progress", author: "@qa", checked: { ac: [1] } },
		]);
		expect(view.task.comments[0].author).toBe("@qa");
		expect(await runCli("task", "view", "1", "--plain")).toContain("reported by @qa");
		await runCli("task", "demote", "1", "--author", "Reviewer");
		await runCli("draft", "edit", "DRAFT-1", "--comment", "Ready", "--author", "Editor");
		await runCli("draft", "promote", "DRAFT-1", "--author", "Publisher");
		const saved = await core.fs.loadTask("TASK-1");
		expect(saved?.assignee).toEqual(["@dev"]);
		expect(saved?.comments?.at(-1)?.author).toBe("Editor");
		expect(saved?.workflowHistory?.map((entry) => entry.author)).toEqual(["Planner", "@qa", "Reviewer", "Publisher"]);
	});

	it("checks the resulting checklists before recording completion in a custom workflow", async () => {
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await core.fs.saveConfig({ ...config, statuses: ["To Do", "Done", "Shipped"] });
		const id = await createChecklistTask("Release", ["One", "Two", "Three"], ["Tests", "Docs"]);
		await runCli("task", "edit", id, "-s", "Done");

		await expect(runCli("task", "edit", id, "--check-ac", "1,2", "-s", "Shipped")).rejects.toThrow(
			"Unchecked acceptance criteria: 3. Unchecked Definition of Done items: 1, 2. Check them with --check-ac 3 --check-dod 1,2 or use --force to finish anyway.",
		);
		await expect(runCli("task", "edit", id, "--check-ac", "1,2,3", "-s", "Shipped")).rejects.toThrow("--check-dod 1,2");
		expect(changes(await savedHistory(id))).toEqual([{ status: "To Do" }, { from: "To Do", status: "Done" }]);

		await runCli("task", "edit", id, "--check-ac", "1,2", "--check-ac", "3", "--check-dod", "1,2", "-s", "Shipped");
		expect(changes(await savedHistory(id)).at(-1)).toEqual({
			from: "Done",
			status: "Shipped",
			checked: { ac: [1, 2, 3], dod: [1, 2] },
		});
	});

	it("rejects malformed index lists and keeps unfinished work visible after a forced completion", async () => {
		const id = await createChecklistTask("Release", ["One", "Two"], ["Tests", "Docs"]);
		await expect(runCli("task", "edit", id, "--check-ac", "1,2x")).rejects.toThrow("Invalid index");
		await expect(runCli("task", "edit", id, "--check-ac", "1", "--check-dod", "1,2x")).rejects.toThrow("Invalid index");
		await runCli("task", "edit", id, "-s", "Done", "--force");
		await runCli("task", "edit", id, "--append-notes", "Pending review");
		const task = await core.fs.loadTask(id);
		expect(task?.acceptanceCriteriaItems?.map((item) => item.checked)).toEqual([false, false]);
		expect(task?.definitionOfDoneItems?.map((item) => item.checked)).toEqual([false, false]);
		expect(changes(task?.workflowHistory)).toEqual([{ status: "To Do" }, { from: "To Do", status: "Done" }]);
	});

	it("counts the project Definition of Done defaults when a task is created in the final status", async () => {
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await core.fs.saveConfig({ ...config, definitionOfDone: ["Tests pass", "Docs updated"] });
		const createDone = (...args: string[]) => runCli("task", "create", "Release", "-s", "Done", ...args);

		const refusal = await createDone().then(
			() => "",
			(error: Error) => error.message,
		);
		expect(refusal).toContain("Unchecked Definition of Done items: 1, 2.");
		expect(refusal).toContain("--force");
		// The create command has no option that checks an item.
		expect(refusal).not.toContain("--check-");
		expect(await core.fs.listTasks()).toEqual([]);

		await createDone("--force");
		await createDone("--no-dod-defaults");
		const created = await core.fs.listTasks();
		expect(created.map((task) => task.status)).toEqual(["Done", "Done"]);
	});

	it("records the same history for the same changes made from the CLI and from the browser", async () => {
		const cliTask = await createChecklistTask("From the CLI", ["One", "Two"], ["Tests pass"]);
		const browserTask = await createChecklistTask("From the browser", ["One", "Two"], ["Tests pass"]);

		await runCli("task", "edit", cliTask, "-s", "In Progress");
		await runCli("task", "edit", cliTask, "--check-ac", "2", "--check-dod", "1");

		const server = new BacklogServer(dir);
		await server.start(0, false);
		try {
			const api = `http://127.0.0.1:${server.getPort()}/api/tasks`;
			await retry(async () => expect((await fetch(api)).status).toBe(200));
			const post = (path: string, body: unknown) =>
				fetch(`${api}${path}`, { method: "POST", body: JSON.stringify(body) });
			// A board drag, then the detail editor's save with both checklists.
			const moved = await post("/reorder", {
				taskId: browserTask,
				targetStatus: "In Progress",
				orderedTaskIds: [browserTask],
			});
			expect(moved.status).toBe(200);
			const saved = await fetch(`${api}/${browserTask}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					acceptanceCriteriaItems: [
						{ index: 1, text: "One", checked: false },
						{ index: 2, text: "Two", checked: true },
					],
					definitionOfDoneCheck: [1],
				}),
			});
			expect(saved.status).toBe(200);
		} finally {
			await server.stop();
		}

		const expected = [
			{ status: "To Do" },
			{ from: "To Do", status: "In Progress" },
			{ checked: { ac: [2], dod: [1] } },
		];
		expect(changes(await savedHistory(cliTask))).toEqual(expected);
		expect(changes(await savedHistory(browserTask))).toEqual(expected);
		// The chosen file format: entries in block style, checklist numbers on one line.
		const cliFile = (await core.fs.loadTask(cliTask))?.filePath ?? "";
		expect(await Bun.file(cliFile).text()).toContain("\n    checked: {ac: [2], dod: [1]}\n");

		const view = JSON.parse(await runCli("task", "view", cliTask, "--json"));
		const at = (await savedHistory(cliTask))?.[2]?.at;
		expect(view.task.workflowHistory[2]).toEqual({
			at,
			author: null,
			from: null,
			status: null,
			checked: { ac: [2], dod: [1] },
			unchecked: { ac: [], dod: [] },
		});
	});

	it("records one entry per command and none for no-ops, unrelated edits, or added and reworded items", async () => {
		const id = await createChecklistTask("Checklist", ["One", "Two", "Three"], ["Docs"]);
		const edit = (input: Parameters<Core["updateTaskFromInput"]>[1]) => core.updateTaskFromInput(id, input, false);

		await edit({ status: "In Progress", checkAcceptanceCriteria: [1, 3], checkDefinitionOfDone: [1] });
		await edit({ status: "In Progress" });
		await edit({ checkAcceptanceCriteria: [1] });
		await edit({ title: "Renamed", labels: ["ui"], implementationPlan: "Plan", implementationNotes: "Notes" });
		// The browser saves the whole list: Two is reworded as it is checked, and Four arrives checked.
		await edit({
			acceptanceCriteria: [
				{ text: "One", checked: true },
				{ text: "Two, reworded", checked: true },
				{ text: "Three", checked: true },
				{ text: "Four", checked: true },
			],
		});
		// Removing #1 renumbers the list before the uncheck, so Three is saved as #2.
		await edit({ removeAcceptanceCriteria: [1], uncheckAcceptanceCriteria: [2] });

		expect(changes(await savedHistory(id))).toEqual([
			{ status: "To Do" },
			{ from: "To Do", status: "In Progress", checked: { ac: [1, 3], dod: [1] } },
			{ unchecked: { ac: [2] } },
		]);
	});

	it("keeps custom statuses and every revisit after archival and reload, and shows them in plain task view", async () => {
		const { task } = await core.createTaskFromInput({ title: "Reopened" }, false);
		for (const status of ["In Progress", "Review: QA", "Done", "In Progress", "Done"]) {
			await core.updateTaskFromInput(task.id, { status }, false);
		}
		expect(await core.archiveTask(task.id, false)).toBe(true);

		const [archived] = await new Core(dir).fs.listArchivedTasks();
		const visits = [
			{ status: "To Do" },
			{ from: "To Do", status: "In Progress" },
			{ from: "In Progress", status: "Review: QA" },
			{ from: "Review: QA", status: "Done" },
			{ from: "Done", status: "In Progress" },
			{ from: "In Progress", status: "Done" },
		];
		expect(changes(archived?.workflowHistory)).toEqual(visits);

		const plain = await runCli("task", "view", task.id, "--plain");
		const section = plain.slice(plain.indexOf("## Workflow History")).split("\n").slice(1, 7);
		expect(section.map((line) => line.replace(/^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} \(UTC\): /, ""))).toEqual([
			"Status: To Do",
			"Status: To Do -> In Progress",
			"Status: In Progress -> Review: QA",
			"Status: Review: QA -> Done",
			"Status: Done -> In Progress",
			"Status: In Progress -> Done",
		]);
	});

	it("opens and saves a task without history as before, and starts recording at the next change", async () => {
		const legacy = join(core.fs.tasksDir, "task-1 - Legacy.md");
		await Bun.write(
			legacy,
			"---\nid: TASK-1\ntitle: Legacy\nstatus: In Progress\nassignee: []\ncreated_date: '2025-01-02 03:04'\nlabels: []\ndependencies: []\n---\n\n## Acceptance Criteria\n<!-- AC:BEGIN -->\n- [ ] #1 Old criterion\n<!-- AC:END -->\n",
		);
		const readable = formatUtcTimestamp(new Date(Date.now() - 60_000));
		await Bun.write(
			join(core.fs.tasksDir, "task-2 - Unreadable.md"),
			`---\nid: TASK-2\ntitle: Unreadable\nstatus: To Do\nworkflow_history:\n  - at: someday\n    status: Done\n  - at: '${readable}'\n    status: To Do\n---\n`,
		);

		expect((await core.getTask("1"))?.workflowHistory).toBeUndefined();
		expect((await core.getTask("2"))?.workflowHistory).toEqual([{ at: readable, status: "To Do" }]);

		await core.updateTaskFromInput("1", { title: "Legacy renamed" }, false);
		expect(await Bun.file(join(core.fs.tasksDir, "task-1 - Legacy-renamed.md")).text()).not.toContain(
			"workflow_history",
		);

		await core.updateTaskFromInput("1", { status: "Done", checkAcceptanceCriteria: [1] }, false);
		expect(changes(await savedHistory("1"))).toEqual([{ from: "In Progress", status: "Done", checked: { ac: [1] } }]);
	});

	it("records changes saved from the terminal editor where an ordinary save keeps the history", async () => {
		const id = await createChecklistTask("Edited in the editor", ["One", "Two"], []);
		await core.updateTaskFromInput(id, { status: "In Progress" }, false);
		core.openEditor = async (path) => {
			const text = await Bun.file(path).text();
			await Bun.write(
				path,
				text.replace("status: In Progress", "status: Done").replace("- [ ] #1 One", "- [x] #1 One"),
			);
			return true;
		};

		const confirmations: string[] = [];
		const result = await core.editTaskInTui(id, undefined, undefined, async (prompt) => {
			confirmations.push(prompt);
			return true;
		});

		expect(confirmations).toHaveLength(1);
		expect(confirmations[0]).toContain("2");
		expect(result.changed).toBe(true);
		expect(changes(await savedHistory(id))).toEqual([
			{ status: "To Do" },
			{ from: "To Do", status: "In Progress" },
			{ from: "In Progress", status: "Done", checked: { ac: [1] } },
		]);

		// The next ordinary save only adds its entry's lines: no frontmatter key moves.
		const path = result.task?.filePath ?? "";
		const editorSave = await Bun.file(path).text();
		await core.updateTaskFromInput(id, { checkAcceptanceCriteria: [2] }, false);
		const ordinarySave = await Bun.file(path).text();
		const keyOrder = (text: string) => text.split("\n---")[0]?.match(/^[a-z_]+(?=:)/gm);
		const historyLines = (text: string) => text.slice(text.indexOf("workflow_history:"), text.indexOf("\n---", 3));
		expect(keyOrder(ordinarySave)).toEqual(keyOrder(editorSave));
		expect(historyLines(ordinarySave).startsWith(historyLines(editorSave))).toBe(true);
	});
});
