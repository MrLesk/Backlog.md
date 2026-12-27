import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { getTestCliPath } from "./test-cli.ts";
import { initializeFilesystemTestProject } from "./test-utils.ts";

describe("promoting an answered question", () => {
	let directory: string;
	let core: Core;
	let id: string;
	const local = { includeCrossBranch: false };

	beforeEach(async () => {
		directory = await mkdtemp(join(tmpdir(), "backlog-promote-answer-"));
		core = new Core(directory);
		await initializeFilesystemTestProject(core, "Decisions");
		const { task } = await core.createTaskFromInput({
			title: "Export dates",
			status: "In Progress",
			assignee: ["@alex"],
		});
		id = task.id;
		await core.updateTaskFromInput(id, { askQuestion: { body: "Which timezone?", author: "@agent" } }, false, local);
	});

	afterEach(async () => {
		core.disposeContentStore();
		await rm(directory, { recursive: true, force: true });
	});

	async function answer() {
		await core.updateTaskFromInput(
			id,
			{ answerQuestion: { index: 1, body: "Use UTC.", author: "@alex" } },
			false,
			local,
		);
	}

	it("appends replies and promotes only the chosen answer, even after another reply", async () => {
		await answer();
		const command = getTestCliPath();
		await $`bun ${command} task answer ${id} 1 "Use local time." --author @sam`.cwd(directory).quiet();
		await expect(core.promoteTaskAnswer(id, 1)).rejects.toThrow("--answer");
		await expect(core.promoteTaskAnswer(id, 1, { answer: 3 })).rejects.toThrow("A3");
		expect(await core.fs.listDecisions()).toHaveLength(0);
		await $`bun ${command} task promote-answer ${id} 1 --answer 2`.cwd(directory).quiet();
		await answer();
		const { task } = await $`bun ${command} task view ${id} --json`.cwd(directory).json();
		expect(task.needsFeedback).toBe(false);
		expect(task.questions[0]).toMatchObject({
			answers: [
				{ index: 1, body: "Use UTC.", author: "@alex" },
				{ index: 2, body: "Use local time.", author: "@sam" },
				{ index: 3, body: "Use UTC.", author: "@alex" },
			],
			decisionAnswer: 2,
		});
		expect((await core.promoteTaskAnswer(id, 1, { answer: 2 })).decision).toBe("Use local time.");
		await expect(core.promoteTaskAnswer(id, 1, { answer: 1 })).rejects.toThrow("A2");
		expect(await core.fs.listDecisions()).toHaveLength(1);
	});

	it("CLI promotion and a repeated promotion retain one decision, its backlink and the original answer", async () => {
		await answer();
		const command = getTestCliPath();
		await $`bun ${command} task promote-answer ${id} 1 --title "Export in UTC" --decision "Store and export dates in UTC."`
			.cwd(directory)
			.quiet();
		const cli = await $`bun ${command} task view ${id} --json`.cwd(directory).json();
		const q = cli.task.questions[0];
		expect(q.answers[0].body).toBe("Use UTC.");
		expect(q.decisionId).toBe("decision-1");
		const record = await core.getDecision(q.decisionId);
		expect(record).toMatchObject({
			title: "Export in UTC",
			decision: "Store and export dates in UTC.",
			sourceQuestion: { taskId: id, index: 1 },
			status: "proposed",
		});
		await core.updateDecisionFromInput("1", { title: "New title" });
		const repeated = await core.promoteTaskAnswer(id, 1, { title: "Do not overwrite" });
		expect(repeated).toMatchObject({
			id: q.decisionId,
			title: "New title",
			sourceQuestion: { taskId: id, index: 1 },
		});
		expect(await core.fs.listDecisions()).toHaveLength(1);
		await answer();
		const updated = await core.fs.loadTask(id);
		expect(updated?.rawContent).toContain("Decision: decision-1 (A1)");
	});

	it("hides a decision source if only another branch can open the question", async () => {
		await answer();
		const decision = await core.promoteTaskAnswer(id, 1);
		const task = await core.fs.loadTask(id);
		const config = await core.fs.loadConfig();
		if (!task?.filePath || !config) throw new Error("Missing test task or config");
		await core.fs.saveConfig({ ...config, filesystemOnly: false, checkActiveBranches: true, remoteOperations: false });
		await $`git init -b main`.cwd(directory).quiet();
		await $`git config user.name Test`.cwd(directory).quiet();
		await $`git config user.email test@example.com`.cwd(directory).quiet();
		await $`git add .`.cwd(directory).quiet();
		await $`git commit -m "Save the answer and decision"`.cwd(directory).quiet();
		await $`git branch with-answer`.cwd(directory).quiet();
		await $`git rm ${task.filePath}`.cwd(directory).quiet();
		await $`git commit -m "Remove source from this branch"`.cwd(directory).quiet();
		const view = await $`bun ${getTestCliPath()} decision view ${decision.id} --json`.cwd(directory).json();
		expect(view.decision.sourceQuestion).toBeUndefined();
	});

	it("shows a decision without its source when the source task file cannot be read", async () => {
		await answer();
		const decision = await core.promoteTaskAnswer(id, 1);
		const path = (await core.fs.loadTask(id))?.filePath;
		if (!path) throw new Error("Missing test task");
		await Bun.write(path, (await Bun.file(path).text()).replace("title: Export dates", "title: Export: dates"));

		const view = await $`bun ${getTestCliPath()} decision view ${decision.id} --json`.cwd(directory).json();
		expect(view.decision.id).toBe(decision.id);
		expect(view.decision.sourceQuestion).toBeUndefined();
	});

	it("refuses unanswered questions and empty decision text before changing either record", async () => {
		await expect(core.promoteTaskAnswer(id, 1)).rejects.toThrow("no answered question");
		await answer();
		await expect(core.promoteTaskAnswer(id, 1, { decision: " " })).rejects.toThrow("cannot be empty");
		expect(await core.fs.listDecisions()).toEqual([]);
		expect((await core.fs.loadTask(id))?.questions?.[0]?.pendingDecisionId).toBeUndefined();
	});

	it("finishes an interrupted link without replacing the decision or adopting an older task's decision", async () => {
		await answer();
		// A deleted task ID may be reissued. A source backlink alone never claims this new answer.
		const historical = await core.createDecisionFromInput({ title: "Older task" });
		await core.createDecision({
			...historical,
			id: "decision-2",
			title: "Old answer",
			sourceQuestion: { taskId: id, index: 1 },
		});
		const cli = getTestCliPath();
		const historicalView = await $`bun ${cli} decision view 2 --json`.cwd(directory).json();
		expect(historicalView.decision.sourceQuestion).toBeUndefined();
		const save = core.fs.saveTask.bind(core.fs);
		const failFinal = spyOn(core.fs, "saveTask").mockImplementation(async (task, source) => {
			if (task.questions?.[0]?.decisionId) throw new Error("Failed to save the return link");
			return await save(task, source);
		});
		try {
			await expect(core.promoteTaskAnswer(id, 1, { title: "The new rule" })).rejects.toThrow("Failed to save");
		} finally {
			failFinal.mockRestore();
		}
		const pending = (await core.fs.loadTask(id))?.questions?.[0]?.pendingDecisionId;
		expect(pending).toBe("decision-3");
		const retried = await new Core(directory).promoteTaskAnswer(id, 1);
		expect(retried).toMatchObject({ id: pending, title: "The new rule", decision: "Use UTC." });
		const repaired = await core.fs.loadTask(id);
		expect(repaired?.questions?.[0]).toMatchObject({ decisionId: pending, answers: [{ body: "Use UTC." }] });
		expect(repaired?.questions?.[0]?.pendingDecisionId).toBeUndefined();
		expect(await core.fs.listDecisions()).toHaveLength(3);
	});

	it("refuses a completed answer link after its decision ID is released and reissued", async () => {
		await answer();
		const decision = await core.promoteTaskAnswer(id, 1);
		await core.archiveContentRecord("decision", decision.id);
		await core.deleteContentRecord("decision", decision.id);
		const other = await core.createDecisionFromInput({ title: "Unrelated" });
		expect(other.id).toBe(decision.id);
		await expect(core.promoteTaskAnswer(id, 1)).rejects.toThrow("no longer available for this answer");
		const cli = getTestCliPath();
		const view = await $`bun ${cli} task view ${id} --json`.cwd(directory).json();
		expect(view.task.questions[0].decisionId).toBeUndefined();
		const plain = await $`bun ${cli} task view ${id} --plain`.cwd(directory).text();
		expect(plain).toContain("Project decision unavailable");
		expect(await core.fs.listDecisions()).toHaveLength(1);
	});
});
