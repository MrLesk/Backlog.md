import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { CommentsManager } from "../markdown/structured-sections.ts";
import type { Task } from "../types/index.ts";
import { createTaskSearchIndex } from "../utils/task-search.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

const CLI_PATH = getTestCliPath();
let TEST_DIR: string;

describe("Task comments", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-comments");
		await mkdir(TEST_DIR, { recursive: true });

		const core = new Core(TEST_DIR);
		await initializeFilesystemTestProject(core, "Task Comments Test Project");
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("persists ordered comments and preserves markdown headings inside comment bodies", async () => {
		const core = new Core(TEST_DIR);
		const task: Task = {
			id: "task-1",
			title: "Commented task",
			status: "To Do",
			assignee: [],
			createdDate: "2026-05-31 10:00",
			labels: [],
			dependencies: [],
			description: "Task description",
			implementationNotes: "Progress note",
			comments: [
				{
					index: 1,
					author: "@lesserevil",
					createdDate: "2026-05-31 10:10",
					body: "First comment\n\n## Nested heading\n\nDetails remain inside the comment.",
				},
			],
			finalSummary: "Summary",
		};

		await core.createTask(task, false);
		const loaded = await core.filesystem.loadTask("task-1");

		expect(loaded?.comments).toEqual([
			{
				index: 1,
				author: "@lesserevil",
				createdDate: "2026-05-31 10:10",
				body: "First comment\n\n## Nested heading\n\nDetails remain inside the comment.",
			},
		]);

		const body = loaded?.rawContent ?? "";
		expect(body.indexOf("## Comments")).toBeGreaterThan(body.indexOf("## Implementation Notes"));
		expect(body.indexOf("## Final Summary")).toBeGreaterThan(body.indexOf("## Comments"));
		expect(CommentsManager.parseAllComments(body)[0]?.body).toContain("## Nested heading");
	});

	it("appends comments through the shared update path and preserves them on unrelated edits", async () => {
		const core = new Core(TEST_DIR);
		await core.createTask(
			{
				id: "task-1",
				title: "Append comments",
				status: "To Do",
				assignee: [],
				createdDate: "2026-05-31 10:00",
				labels: [],
				dependencies: [],
				description: "Task description",
			},
			false,
		);

		await core.updateTaskFromInput(
			"task-1",
			{
				appendComments: [{ body: "needle-comment body", author: "@reviewer", createdDate: "2026-05-31 10:30" }],
			},
			false,
		);
		await core.updateTaskFromInput("task-1", { title: "Renamed with comment" }, false);

		const loaded = await core.filesystem.loadTask("task-1");
		expect(loaded?.title).toBe("Renamed with comment");
		expect(loaded?.comments).toEqual([
			{
				index: 1,
				author: "@reviewer",
				createdDate: "2026-05-31 10:30",
				body: "needle-comment body",
			},
		]);
		expect(loaded?.updatedDate).toBeDefined();

		const memoryMatches = createTaskSearchIndex([loaded as Task]).search({ query: "needle-comment" });
		expect(memoryMatches.map((task) => task.id)).toEqual(["TASK-1"]);

		const searchService = await core.getSearchService();
		const sharedMatches = searchService.search({ query: "needle-comment", types: ["task"] });
		expect(sharedMatches.map((result) => (result.type === "task" ? result.task.id : ""))).toContain("TASK-1");
		core.disposeSearchService();
		core.disposeContentStore();
	});

	it("keeps appended comments before final summary when notes are absent", async () => {
		const core = new Core(TEST_DIR);
		await core.createTask(
			{
				id: "task-1",
				title: "Summary-only task",
				status: "Done",
				assignee: [],
				createdDate: "2026-05-31 10:00",
				labels: [],
				dependencies: [],
				description: "Task description",
				finalSummary: "Completed summary",
				definitionOfDoneItems: [{ index: 1, text: "Validated", checked: true }],
			},
			false,
		);

		await core.updateTaskFromInput("task-1", { appendComments: ["Review note"] }, false);

		const body = (await core.getTaskContent("task-1")) ?? "";
		expect(body.indexOf("## Comments")).toBeGreaterThan(body.indexOf("## Description"));
		expect(body.indexOf("## Final Summary")).toBeGreaterThan(body.indexOf("## Comments"));
	});

	it("keeps appended comments after Definition of Done when no final summary exists", async () => {
		const core = new Core(TEST_DIR);
		await core.createTask(
			{
				id: "task-1",
				title: "Definition-only task",
				status: "To Do",
				assignee: [],
				createdDate: "2026-05-31 10:00",
				labels: [],
				dependencies: [],
				description: "Task description",
				definitionOfDoneItems: [{ index: 1, text: "Validated", checked: false }],
			},
			false,
		);

		await core.updateTaskFromInput("task-1", { appendComments: ["Review note"] }, false);

		const body = (await core.getTaskContent("task-1")) ?? "";
		expect(body.indexOf("## Comments")).toBeGreaterThan(body.indexOf("## Definition of Done"));
	});

	it("formats delimiter comments as ordinary Markdown paragraphs", () => {
		const updated = CommentsManager.updateContent("## Description\n\nTask description", [
			{ index: 1, author: "@reviewer", createdDate: "2026-05-31 10:45", body: "Review note" },
		]);
		const commentsSection = updated.slice(updated.indexOf("## Comments"));

		expect(updated).toContain("## Comments\n\n<!-- COMMENTS:BEGIN -->");
		expect(updated).not.toContain("## Comments\n\n\n<!-- COMMENTS:BEGIN -->");
		expect(commentsSection).toContain("author: @reviewer\ncreated: 2026-05-31 10:45\n\n---\n\nReview note\n\n---");
		expect(commentsSection).not.toContain("<!-- COMMENT:BEGIN -->");
		expect(commentsSection).not.toContain("index:");
		const html = Bun.markdown.html(commentsSection);
		expect(html.match(/<h[1-6]>/g)).toHaveLength(1);
		expect(html).toContain("<p>author: @reviewer\ncreated: 2026-05-31 10:45</p>");
		expect(html).toContain("<p>Review note</p>");
	});

	it("keeps intentional headings and metadata variants through Markdown rendering and parsing", () => {
		const body = "Plain introduction.\n\n## Intended heading\n\n### Details\n\nFinal paragraph.";
		for (const newline of ["\n", "\r\n"]) {
			for (const metadata of [
				{ createdDate: "" },
				{ author: "@reviewer", createdDate: "" },
				{ createdDate: "2026-05-31 10:45" },
				{ author: "@reviewer", createdDate: "2026-05-31 10:45" },
			]) {
				const comments = [{ index: 1, body, ...metadata }];
				const updated = CommentsManager.updateContent(newline, comments);
				const html = Bun.markdown.html(updated);
				expect(html.match(/<h[1-6]>/g)).toHaveLength(3);
				expect(html).toContain("<h2>Intended heading</h2>");
				expect(html).toContain("<h3>Details</h3>");
				expect(html).toContain("<p>Plain introduction.</p>");
				expect(html).toContain("<p>Final paragraph.</p>");
				expect(CommentsManager.parseAllComments(updated)).toEqual(comments);
			}
		}
	});

	it("rewrites older comment formats without losing metadata, body text or order", () => {
		const comments = [
			{ index: 1, author: "Alex", createdDate: "2026-06-07 21:21", body: "First comment" },
			{ index: 2, createdDate: "2026-06-07 21:22", body: "Second comment\n\n## Intended heading\n\nDetails" },
		];
		const legacyBodies = [
			"author: Alex\ncreated: 2026-06-07 21:21\n---\nFirst comment\n---\n\ncreated: 2026-06-07 21:22\n---\nSecond comment\n\n## Intended heading\n\nDetails\n---",
			"<!-- COMMENT:BEGIN -->\nindex: 1\nauthor: Alex\ncreated: 2026-06-07 21:21\n\nFirst comment\n<!-- COMMENT:END -->\n\n<!-- COMMENT:BEGIN -->\nindex: 2\ncreated: 2026-06-07 21:22\n\nSecond comment\n\n## Intended heading\n\nDetails\n<!-- COMMENT:END -->",
		];
		for (const newline of ["\n", "\r\n"]) {
			for (const legacyBody of legacyBodies) {
				const original = `## Comments\n\n<!-- COMMENTS:BEGIN -->\n${legacyBody}\n<!-- COMMENTS:END -->`.replaceAll(
					"\n",
					newline,
				);
				const parsed = CommentsManager.parseAllComments(original);
				expect(parsed).toEqual(comments);
				const appended = [...parsed, { index: 3, author: "@next", createdDate: "", body: "Third comment" }];
				const updated = CommentsManager.updateContent(original, appended);
				expect(CommentsManager.parseAllComments(updated)).toEqual(appended);
				const html = Bun.markdown.html(updated);
				expect(html.match(/<h[1-6]>/g)).toHaveLength(2);
				expect(html).toContain("<p>First comment</p>");
				expect(html).toContain("<h2>Intended heading</h2>");
				expect(html).toContain("<p>Third comment</p>");
			}
		}
	});

	it("parses compact delimiter comments", () => {
		const content = [
			"## Description",
			"",
			"Task description",
			"",
			"## Comments",
			"",
			"<!-- COMMENTS:BEGIN -->",
			"author: Alex",
			"created: 2026-06-07 21:21",
			"---",
			"test",
			"---",
			"",
			"author: Codex",
			"created: 2026-06-07 21:22",
			"---",
			"second comment",
			"---",
			"<!-- COMMENTS:END -->",
		].join("\n");

		expect(CommentsManager.parseAllComments(content)).toEqual([
			{ index: 1, author: "Alex", createdDate: "2026-06-07 21:21", body: "test" },
			{ index: 2, author: "Codex", createdDate: "2026-06-07 21:22", body: "second comment" },
		]);
	});

	it("ignores comment markers nested inside structured description examples", () => {
		const content = [
			"## Description",
			"",
			"<!-- SECTION:DESCRIPTION:BEGIN -->",
			"Example comment storage:",
			"```markdown",
			"## Comments",
			"<!-- COMMENTS:BEGIN -->",
			"<!-- COMMENT:BEGIN -->",
			"index: 1",
			"created: 2026-05-31 10:00",
			"",
			"Example-only comment",
			"<!-- COMMENT:END -->",
			"<!-- COMMENTS:END -->",
			"```",
			"<!-- SECTION:DESCRIPTION:END -->",
			"",
			"## Comments",
			"<!-- COMMENTS:BEGIN -->",
			"<!-- COMMENT:BEGIN -->",
			"index: 1",
			"author: @actual",
			"created: 2026-05-31 10:30",
			"",
			"Actual comment",
			"<!-- COMMENT:END -->",
			"<!-- COMMENTS:END -->",
		].join("\n");

		expect(CommentsManager.parseAllComments(content).map((comment) => comment.body)).toEqual(["Actual comment"]);

		const updated = CommentsManager.updateContent(content, [
			{ index: 1, author: "@actual", createdDate: "2026-05-31 10:30", body: "Actual comment" },
			{ index: 2, createdDate: "2026-05-31 10:45", body: "Follow-up" },
		]);
		expect(updated).toContain("Example-only comment");
		const updatedCommentsSection = updated.slice(updated.lastIndexOf("## Comments"));
		expect(updatedCommentsSection).toContain("---\n\nActual comment\n\n---");
		expect(updatedCommentsSection).not.toContain("<!-- COMMENT:BEGIN -->");
		expect(CommentsManager.parseAllComments(updated).map((comment) => comment.body)).toEqual([
			"Actual comment",
			"Follow-up",
		]);
	});

	it("preserves freeform comments and following unknown sections when adding structured comments", () => {
		const content = [
			"## Description",
			"",
			"Task description",
			"",
			"## Comments",
			"",
			"Existing freeform note.",
			"",
			"## Custom Details",
			"",
			"Keep this unknown section.",
		].join("\n");

		const updated = CommentsManager.updateContent(content, [
			{ index: 1, createdDate: "2026-05-31 10:45", body: "Structured follow-up" },
		]);

		expect(updated).toContain("Existing freeform note.");
		expect(updated).toContain("## Custom Details");
		expect(updated).toContain("Keep this unknown section.");
		expect(CommentsManager.parseAllComments(updated).map((comment) => comment.body)).toEqual(["Structured follow-up"]);
	});

	it("rejects reserved comment markers in comment authors", async () => {
		const core = new Core(TEST_DIR);
		await core.createTask(
			{
				id: "task-1",
				title: "Invalid author marker task",
				status: "To Do",
				assignee: [],
				createdDate: "2026-05-31 10:00",
				labels: [],
				dependencies: [],
				description: "Task description",
			},
			false,
		);

		await expect(
			core.updateTaskFromInput(
				"task-1",
				{ appendComments: [{ body: "Valid body", author: "<!-- COMMENT:END -->" }] },
				false,
			),
		).rejects.toThrow("Comment author cannot contain Backlog comment markers.");

		const loaded = await core.filesystem.loadTask("task-1");
		expect(loaded?.comments ?? []).toEqual([]);
	});

	it("rejects standalone comment delimiters before persisting comments", async () => {
		const core = new Core(TEST_DIR);
		await core.createTask(
			{
				id: "task-1",
				title: "Invalid delimiter comment task",
				status: "To Do",
				assignee: [],
				createdDate: "2026-05-31 10:00",
				labels: [],
				dependencies: [],
				description: "Task description",
			},
			false,
		);

		await expect(
			core.updateTaskFromInput("task-1", { appendComments: ["Valid line\n---\nInvalid delimiter"] }, false),
		).rejects.toThrow("Comment body cannot contain standalone '---' delimiter lines.");

		const loaded = await core.filesystem.loadTask("task-1");
		expect(loaded?.comments ?? []).toEqual([]);
	});

	it("appends and renders comments through CLI plain output", async () => {
		const create = await $`bun ${[CLI_PATH, "task", "create", "CLI comment task"]}`.cwd(TEST_DIR).quiet().nothrow();
		expect(create.exitCode).toBe(0);

		const edit =
			await $`bun ${[CLI_PATH, "task", "edit", "1", "--comment", "CLI comment body", "--comment-author", "@cli", "--plain"]}`
				.cwd(TEST_DIR)
				.quiet()
				.nothrow();
		expect(edit.exitCode).toBe(0);
		expect(edit.stdout.toString()).toBe("Updated task TASK-1\n");

		const view = await $`bun ${[CLI_PATH, "task", "view", "1", "--plain"]}`.cwd(TEST_DIR).quiet().nothrow();
		const output = view.stdout.toString();
		expect(output).toContain("## Comments");
		expect(output).toContain("#1 - @cli");
		expect(output).toContain("CLI comment body");

		const core = new Core(TEST_DIR);
		const loaded = await core.filesystem.loadTask("task-1");
		expect(loaded?.comments?.[0]?.author).toBe("@cli");
		expect(loaded?.comments?.[0]?.body).toBe("CLI comment body");
		const html = Bun.markdown.html(loaded?.rawContent ?? "");
		expect(html).toContain("<p>CLI comment body</p>");
		expect(html).not.toMatch(/<h[1-6]>author: @cli/);
	});

	it("rejects reserved comment markers in CLI comments", async () => {
		const create = await $`bun ${[CLI_PATH, "task", "create", "CLI invalid comment task"]}`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		expect(create.exitCode).toBe(0);

		const edit = await $`bun ${[CLI_PATH, "task", "edit", "1", "--comment", "Invalid <!-- COMMENT:BEGIN --> marker"]}`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		expect(edit.exitCode).not.toBe(0);
		expect(`${edit.stderr}${edit.stdout}`).toContain("Comment body cannot contain Backlog comment markers.");

		const core = new Core(TEST_DIR);
		const loaded = await core.filesystem.loadTask("task-1");
		expect(loaded?.comments ?? []).toEqual([]);
	});

	it("rejects standalone comment delimiters in CLI comments", async () => {
		const create = await $`bun ${[CLI_PATH, "task", "create", "CLI invalid delimiter comment task"]}`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		expect(create.exitCode).toBe(0);

		const edit = await $`bun ${[CLI_PATH, "task", "edit", "1", "--comment", "Invalid\n---\ndelimiter"]}`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		expect(edit.exitCode).not.toBe(0);
		expect(`${edit.stderr}${edit.stdout}`).toContain("Comment body cannot contain standalone '---' delimiter lines.");

		const core = new Core(TEST_DIR);
		const loaded = await core.filesystem.loadTask("task-1");
		expect(loaded?.comments ?? []).toEqual([]);
	});
});
