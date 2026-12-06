import { afterEach, describe, expect, it } from "bun:test";
import { $ } from "bun";
import {
	MCP_TASK_CREATION_GUIDE,
	MCP_TASK_EXECUTION_GUIDE,
	MCP_TASK_FINALIZATION_GUIDE,
	MCP_WORKFLOW_OVERVIEW,
	MCP_WORKFLOW_OVERVIEW_TOOLS,
} from "../guidelines/mcp/index.ts";
import { registerWorkflowResources } from "../mcp/resources/workflow/index.ts";
import { createMcpServer, McpServer } from "../mcp/server.ts";
import { taskListSchema } from "../mcp/tools/tasks/index.ts";
import { registerWorkflowTools } from "../mcp/tools/workflow/index.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

// Helpers to extract text from MCP responses (handles union types)
const getText = (content: unknown[] | undefined, index = 0): string => {
	const item = content?.[index] as { text?: string } | undefined;
	return item?.text ?? "";
};
const getContentsText = (contents: unknown[] | undefined, index = 0): string => {
	const item = contents?.[index] as { text?: string } | undefined;
	return item?.text ?? "";
};

let TEST_DIR: string;

async function bootstrapServer(): Promise<McpServer> {
	TEST_DIR = createUniqueTestDir("mcp-server");
	// Use normal mode instructions for bootstrapped test server
	const server = new McpServer(TEST_DIR, "Test instructions");

	await server.filesystem.ensureBacklogStructure();
	await $`git init -b main`.cwd(TEST_DIR).quiet();

	await initializeTestProject(server, "Test Project");

	// Register workflow resources and tools manually (normally done in createMcpServer)
	registerWorkflowResources(server);
	registerWorkflowTools(server);

	return server;
}

describe("McpServer bootstrap", () => {
	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("exposes core capabilities before registration", async () => {
		const server = await bootstrapServer();

		const tools = await server.testInterface.listTools();
		expect(tools.tools.map((tool) => tool.name)).toEqual(["get_backlog_instructions"]);
		expect(tools.tools[0]?.inputSchema).toEqual({
			type: "object",
			properties: {
				instruction: {
					type: "string",
					enum: ["overview", "task-creation", "task-execution", "task-finalization"],
				},
			},
			required: [],
			additionalProperties: false,
		});

		const resources = await server.testInterface.listResources();
		expect(resources.resources.map((r) => r.uri)).toEqual([
			"backlog://workflow/overview",
			"backlog://workflow/task-creation",
			"backlog://workflow/task-execution",
			"backlog://workflow/task-finalization",
		]);

		const prompts = await server.testInterface.listPrompts();
		expect(prompts.prompts).toEqual([]);

		const resourceTemplates = await server.testInterface.listResourceTemplates();
		expect(resourceTemplates.resourceTemplates).toEqual([]);

		await server.stop();
	});

	it("workflow overview resource returns correct content", async () => {
		const server = await bootstrapServer();

		const result = await server.testInterface.readResource({
			params: { uri: "backlog://workflow/overview" },
		});

		expect(result.contents).toHaveLength(1);
		expect(getContentsText(result.contents)).toBe(MCP_WORKFLOW_OVERVIEW);
		expect(result.contents[0]?.mimeType).toBe("text/markdown");

		await server.stop();
	});

	it("workflow overview documents task_list schema filters", () => {
		const taskListLine = MCP_WORKFLOW_OVERVIEW.split("\n").find((line) => line.startsWith("- `task_list`"));
		expect(taskListLine).toBeDefined();

		for (const filter of Object.keys(taskListSchema.properties ?? {})) {
			expect(taskListLine).toContain(filter);
		}
	});

	it("task creation guide resource returns correct content", async () => {
		const server = await bootstrapServer();

		const result = await server.testInterface.readResource({
			params: { uri: "backlog://workflow/task-creation" },
		});

		expect(result.contents).toHaveLength(1);
		expect(getContentsText(result.contents)).toBe(MCP_TASK_CREATION_GUIDE);
		expect(getContentsText(result.contents)).toContain(
			"If you will continue from task creation into implementation in the same session, stop and read `backlog://workflow/task-execution` before viewing, assigning, planning, editing, or implementing a task.",
		);

		await server.stop();
	});

	it("task execution guide resource returns correct content", async () => {
		const server = await bootstrapServer();

		const result = await server.testInterface.readResource({
			params: { uri: "backlog://workflow/task-execution" },
		});

		expect(result.contents).toHaveLength(1);
		expect(getContentsText(result.contents)).toBe(MCP_TASK_EXECUTION_GUIDE);

		await server.stop();
	});

	it("task finalization guide resource returns correct content", async () => {
		const server = await bootstrapServer();

		const result = await server.testInterface.readResource({
			params: { uri: "backlog://workflow/task-finalization" },
		});

		expect(result.contents).toHaveLength(1);
		expect(getContentsText(result.contents)).toBe(MCP_TASK_FINALIZATION_GUIDE);

		await server.stop();
	});

	it("workflow guides require objective evidence before finalizing acceptance criteria", () => {
		TEST_DIR = createUniqueTestDir("mcp-server-guides");

		expect(MCP_TASK_EXECUTION_GUIDE).toContain(
			"Do not check acceptance criteria, write the final summary, or move the task to the configured final status from this guide alone",
		);
		expect(MCP_TASK_EXECUTION_GUIDE).toContain("verify each acceptance criterion with objective evidence");
		expect(MCP_TASK_FINALIZATION_GUIDE).toContain("Check only proven items");
		expect(MCP_TASK_FINALIZATION_GUIDE).toContain(
			"For UI or interactive work, exercise the behavior through a browser, DOM script, test runner, or documented manual interaction.",
		);
		expect(MCP_TASK_FINALIZATION_GUIDE).toContain(
			"Code presence, grep output, and implementation intent are not verification evidence.",
		);
	});

	it("workflow guides describe deleting a task as archive first, then delete", () => {
		TEST_DIR = createUniqueTestDir("mcp-server-guides");

		for (const guide of [MCP_WORKFLOW_OVERVIEW, MCP_WORKFLOW_OVERVIEW_TOOLS]) {
			expect(guide).toContain(
				"- `task_delete` — permanently delete an archived task and release its ID once no other branch or worktree still holds the task.",
			);
			expect(guide).toContain("Deleting takes two steps: `task_archive`, then `task_delete`.");
			expect(guide).toContain(
				"It removes the dependencies and references other tasks and drafts hold to the task and names the tasks and drafts it changed.",
			);
			expect(guide).not.toContain("held by drafts");
			expect(guide).toContain("or whose subtasks still exist as tasks or as drafts, is not deleted.");
		}
		expect(MCP_TASK_FINALIZATION_GUIDE).toContain("archive it and then call `task_delete`");
		expect(MCP_TASK_FINALIZATION_GUIDE).toContain(
			"Delete releases the ID once no other branch or worktree still holds the task, and removes the links other tasks and drafts hold to the task",
		);
	});

	it("workflow guides say how archived work comes back to the board", () => {
		TEST_DIR = createUniqueTestDir("mcp-server-guides");

		for (const guide of [MCP_WORKFLOW_OVERVIEW, MCP_WORKFLOW_OVERVIEW_TOOLS]) {
			expect(guide).toContain(
				"- `task_restore` — move an archived task back to the board with the same ID and the status it had.",
			);
			expect(guide).toContain("Restore a task before changing it: `task_edit` on an archived task fails.");
		}
		expect(MCP_TASK_FINALIZATION_GUIDE).toContain("bring it back to the board with `task_restore`");
	});

	it("workflow guides say how a document is archived", () => {
		for (const guide of [MCP_WORKFLOW_OVERVIEW, MCP_WORKFLOW_OVERVIEW_TOOLS]) {
			expect(guide).toContain(
				"- `document_archive` moves a document's file unchanged to the same relative path under `backlog/archive/docs/`.",
			);
			expect(guide).toContain("The ID stays reserved.");
			expect(guide).toContain(
				"An archived document leaves `document_list` and `document_search`, stays viewable with `document_view`, and is read-only: `document_update` on it fails until it is restored.",
			);
			expect(guide).toContain(
				"No task is changed; the result names the tasks and drafts whose documentation list names the moved file.",
			);
		}
	});

	it("workflow guides say how a document is restored and deleted", () => {
		for (const guide of [MCP_WORKFLOW_OVERVIEW, MCP_WORKFLOW_OVERVIEW_TOOLS]) {
			expect(guide).toContain(
				"- `document_restore` moves an archived document's file back, unchanged, to the same relative path under `backlog/docs/`.",
			);
			expect(guide).toContain("Removing a document takes two steps: `document_archive`, then `document_delete`.");
			expect(guide).toContain("Delete works only on an archived document and asks no question.");
			expect(guide).toContain("releases its ID");
			expect(guide).toContain(
				"No task is changed; the result names the tasks and drafts whose documentation list names the removed file",
			);
		}
	});

	it("task creation guide keeps parent task IDs distinct from milestone IDs", () => {
		TEST_DIR = createUniqueTestDir("mcp-server-guides");

		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"Use `parentTaskId` only with an existing task ID returned by `task_create`, `task_list`, or `task_view`.",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"Do not pass milestone IDs such as `m-0` as `parentTaskId`; assign a task to a milestone with the `milestone` field.",
		);
	});

	it("task creation guide demonstrates a description that carries the why", () => {
		TEST_DIR = createUniqueTestDir("mcp-server-guides");

		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"The description must capture why the task exists (the WHY): the problem, trigger, or user value behind it, plus any context a future agent cannot recover from the code.",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"Acceptance criteria already state what will be true when the work is done, so do not restate them in the description.",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"Keeping the description focused means leaving out implementation detail, not leaving out the why.",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			'- Example `description`: "Finding anything means running three separate commands, and matches in the ones you skip are missed silently. One search command covers tasks, docs, and decisions."',
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			'- Too thin: "Users can search tasks, docs, and decisions from one CLI command." states the change but not the need, so a future agent cannot weigh scope or alternatives',
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain("this limits code detail, not the reason the work is needed");
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"**Never embed implementation details** in title, description, or acceptance criteria — this excludes how the work will be built, not why it is needed",
		);
	});

	it("legacy MCP guides preserve just-in-time planning parity with the canonical CLI lifecycle", () => {
		TEST_DIR = createUniqueTestDir("mcp-server-guides");

		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"Do not add implementation research, an implementation plan, or a speculative code approach during creation.",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"creation records only durable intent, context, scope, acceptance criteria, references, and dependencies",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain("CLI instructions");
		expect(MCP_TASK_CREATION_GUIDE).toContain("canonical workflow");
		expect(MCP_TASK_CREATION_GUIDE).toContain("### Durable Context at Creation");
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"Do not inspect implementation code or tests, or perform external implementation research",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain(
			"The execution worker performs current-system research after the task is active and records the plan then",
		);
		expect(MCP_TASK_CREATION_GUIDE).toContain("already-started work created directly in an active status");
		expect(MCP_TASK_CREATION_GUIDE).not.toContain("Inspect relevant code/docs/tests in the repository");
		expect(MCP_TASK_CREATION_GUIDE).not.toContain("so your plan reflects current reality");
		expect(MCP_TASK_EXECUTION_GUIDE).toContain("_after_ taking the task into progress");
		expect(MCP_TASK_EXECUTION_GUIDE).toContain("researching the current system, but before implementation");
		expect(MCP_TASK_EXECUTION_GUIDE).toContain(
			"If the plan contains a material product, architecture, or workflow decision",
		);
		expect(MCP_TASK_EXECUTION_GUIDE).toContain("Routine plans can proceed when no review was requested");
		expect(MCP_TASK_EXECUTION_GUIDE).toContain(
			"Update routine plan adjustments in the task and continue without mandatory human confirmation",
		);
		expect(MCP_TASK_EXECUTION_GUIDE).not.toContain(
			"Do not touch the codebase until the implementation plan is approved _and_ recorded",
		);
		expect(MCP_TASK_EXECUTION_GUIDE).not.toContain("update it first and get confirmation before continuing");
		expect(MCP_TASK_EXECUTION_GUIDE).not.toContain("then get user approval for the revised approach");
		expect(MCP_TASK_EXECUTION_GUIDE).not.toContain("explain why and wait for confirmation");

		const viewIndex = MCP_TASK_EXECUTION_GUIDE.indexOf("Use `task_view` to inspect");
		const eligibilityIndex = MCP_TASK_EXECUTION_GUIDE.indexOf("Confirm eligibility and scope");
		const activateIndex = MCP_TASK_EXECUTION_GUIDE.indexOf("Mark task as In Progress");
		const researchIndex = MCP_TASK_EXECUTION_GUIDE.indexOf("Research the current system");
		const planIndex = MCP_TASK_EXECUTION_GUIDE.indexOf("Draft and record the implementation plan");
		const conditionalReviewIndex = MCP_TASK_EXECUTION_GUIDE.indexOf("Apply proportional review");
		const implementIndex = MCP_TASK_EXECUTION_GUIDE.indexOf("### Execution Workflow");
		expect(viewIndex).toBeGreaterThan(-1);
		expect(eligibilityIndex).toBeGreaterThan(viewIndex);
		expect(activateIndex).toBeGreaterThan(eligibilityIndex);
		expect(researchIndex).toBeGreaterThan(activateIndex);
		expect(planIndex).toBeGreaterThan(researchIndex);
		expect(conditionalReviewIndex).toBeGreaterThan(planIndex);
		expect(implementIndex).toBeGreaterThan(conditionalReviewIndex);
	});

	it("workflow tool returns overview by default and selected guide content when requested", async () => {
		const server = await bootstrapServer();

		const overview = await server.testInterface.callTool({
			params: { name: "get_backlog_instructions", arguments: {} },
		});
		expect(getText(overview.content)).toBe(MCP_WORKFLOW_OVERVIEW_TOOLS);

		const creation = await server.testInterface.callTool({
			params: { name: "get_backlog_instructions", arguments: { instruction: "task-creation" } },
		});
		expect(getText(creation.content)).toBe(MCP_TASK_CREATION_GUIDE);

		await server.stop();
	});

	it("createMcpServer wires stdio-ready instance", async () => {
		TEST_DIR = createUniqueTestDir("mcp-server-factory");

		const bootstrap = new McpServer(TEST_DIR, "Bootstrap instructions");
		await bootstrap.filesystem.ensureBacklogStructure();
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		await initializeTestProject(bootstrap, "Factory Project");
		await bootstrap.stop();

		const server = await createMcpServer(TEST_DIR);

		const tools = await server.testInterface.listTools();
		expect(tools.tools.map((tool) => tool.name)).toEqual([
			"get_backlog_instructions",
			"task_create",
			"task_list",
			"task_search",
			"task_edit",
			"task_view",
			"task_ask",
			"task_answer",
			"task_promote_answer",
			"task_archive",
			"task_delete",
			"task_restore",
			"milestone_list",
			"milestone_add",
			"milestone_rename",
			"milestone_remove",
			"milestone_archive",
			"definition_of_done_defaults_get",
			"definition_of_done_defaults_upsert",
			"document_list",
			"document_view",
			"document_create",
			"document_update",
			"document_archive",
			"document_restore",
			"document_delete",
			"document_search",
			"decision_list",
			"decision_view",
			"decision_create",
			"decision_update",
		]);
		// Direct project entry exposes project records only.
		expect(tools.tools.some((tool) => tool.name.startsWith("workspace_"))).toBe(false);

		const resources = await server.testInterface.listResources();
		expect(resources.resources.map((r) => r.uri)).toEqual([
			"backlog://workflow/overview",
			"backlog://workflow/task-creation",
			"backlog://workflow/task-execution",
			"backlog://workflow/task-finalization",
		]);
		expect(MCP_WORKFLOW_OVERVIEW).toContain("## Backlog.md Overview (MCP)");

		const resourceTemplates = await server.testInterface.listResourceTemplates();
		expect(resourceTemplates.resourceTemplates).toEqual([]);

		await server.connect();
		await server.start();
		await server.stop();
		await safeCleanup(TEST_DIR);
	});
});
