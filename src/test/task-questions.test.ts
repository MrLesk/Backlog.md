import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { parseTask } from "../markdown/parser.ts";
import { serializeTask } from "../markdown/serializer.ts";
import { readTaskQuestions, writeTaskQuestions } from "../markdown/task-questions.ts";
import { needsFeedback } from "../utils/task-questions.ts";
import { initializeFilesystemTestProject } from "./test-utils.ts";

const question = {
	index: 4,
	body: "Which format?\n\n## Description\n\n<!-- SECTION:QUESTIONS:END -->",
	author: "@sam",
	createdDate: "2026-11-30T12:00:00Z",
};

test("question and answer Markdown stays inside its entry and the task body", () => {
	const body = writeTaskQuestions("## Comments\n\n<!-- COMMENTS:BEGIN -->\nA comment\n<!-- COMMENTS:END -->", [
		question,
	]);
	const task = parseTask(body);
	expect(task.questions).toEqual([question]);
	expect(task.description).toBe("");
	const withAnswer = writeTaskQuestions(body, [
		{ ...question, answer: { createdDate: question.createdDate, body: "Use Markdown.\n\n> Keep quotes." } },
	]);
	expect(readTaskQuestions(withAnswer)[0]?.answer?.body).toBe("Use Markdown.\n\n> Keep quotes.");
	const parsed = parseTask(withAnswer);
	const saved = serializeTask({ ...parsed, description: "New description" });
	expect(parseTask(saved).questions).toEqual(parsed.questions);
	expect(saved).toContain("A comment");
	expect(saved.split("---")[1]).not.toContain("Questions");
});

test("an unmarked questions heading stays part of a legacy description after the first real question", () => {
	const description = "The old task body.\n\n## Questions & answers\n\nHandwritten notes.";
	const body = `## Description\n\n${description}`;
	expect(parseTask(body).description).toBe(description);
	expect(parseTask(writeTaskQuestions(body, [question])).description).toBe(description);
});

test("a fenced Q&A example and trailing text stay in a legacy description when a real question is asked", () => {
	const example = writeTaskQuestions("", [question]);
	const description = `Before sample.\n\n\`\`\`md\n${example}\n\`\`\`\n\nAfter sample.`;
	const original = `## Description\n\n${description}`;
	expect(parseTask(original).description).toBe(description);
	const saved = writeTaskQuestions(original, [question]);
	const task = parseTask(saved);
	expect(task.description).toBe(description);
	expect(task.questions).toEqual([question]);
	expect(parseTask(serializeTask({ ...task, implementationNotes: "Another update." })).description).toBe(description);
});

test("examples of complete Q&A sections in a fenced sample or another marked section are untouched", () => {
	const examples = writeTaskQuestions("", [question]);
	const surrounding = `\`\`\`md\n${examples}\n\`\`\`\n\n## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\n${examples}\n<!-- SECTION:DESCRIPTION:END -->`;
	expect(readTaskQuestions(surrounding)).toEqual([]);
	const result = writeTaskQuestions(surrounding, [question]);
	expect(result.startsWith(surrounding)).toBe(true);
	expect(readTaskQuestions(result)).toEqual([question]);
});

test("unfinished markup in existing task text cannot swallow a newly asked question", () => {
	for (const source of [
		"```js\nexample",
		"<!-- unclosed",
		"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\n<!-- AC:BEGIN -->\n<!-- SECTION:DESCRIPTION:END -->",
		"## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\n```js\nexample\n<!-- SECTION:DESCRIPTION:END -->",
	]) {
		const saved = writeTaskQuestions(source, [question]);
		expect(saved).toContain(source);
		expect(readTaskQuestions(saved)).toEqual([question]);
	}
});

test("an ambiguous question number is rejected before an answer can overwrite any text", () => {
	const malformed = writeTaskQuestions("", [question, { ...question, index: 5 }]).replace("### Q5", "### Q4");
	expect(() => readTaskQuestions(malformed)).toThrow("unique numbered heading");
});

test("ask and answer use the current task and clear feedback only after the last answer", async () => {
	const root = await mkdtemp(join(tmpdir(), "backlog-question-"));
	try {
		const core = new Core(root);
		await initializeFilesystemTestProject(core, "Questions");
		const {
			task: { id },
		} = await core.createTaskFromInput({
			title: "Timing",
			status: "In Progress",
			assignee: ["@alex"],
			description: "Unrelated task text.",
		});
		const local = { includeCrossBranch: false };
		const readOther = new Core(root);
		await readOther.getTask(id, local);
		await core.updateTaskFromInput(id, { askQuestion: { body: "When?", author: "@codex" } }, false, local);
		const two = await readOther.updateTaskFromInput(id, { askQuestion: { body: "In UTC?" } }, false, local);
		expect(two.questions?.map((q) => q.index)).toEqual([1, 2]);
		const answer = { index: 1, body: "Midnight", author: "@alex" };
		expect(needsFeedback(await core.updateTaskFromInput(id, { answerQuestion: answer }, false, local))).toBe(true);
		await expect(
			core.updateTaskFromInput(id, { answerQuestion: { ...answer, body: "Replace it" } }, false, local),
		).rejects.toThrow("already has an answer");
		expect((await core.queryTasks({ ...local, filters: { needsFeedback: true } })).map((t) => t.id)).toEqual([id]);
		const done = await core.updateTaskFromInput(id, { answerQuestion: { index: 2, body: "Yes" } }, false, local);
		expect(done.questions?.[0]?.answer?.body).toBe("Midnight");
		expect(done.status).toBe("In Progress");
		expect(done.assignee).toEqual(["@alex"]);
		expect(done.description).toBe("Unrelated task text.");
		expect(await core.queryTasks({ ...local, filters: { needsFeedback: true } })).toEqual([]);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
