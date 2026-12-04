import { formatDecisionPlainText } from "../../../formatters/decision-plain-text.ts";
import { decisionViewJson } from "../../../formatters/json-output.ts";
import type { BacklogConfig } from "../../../types/index.ts";
import type { McpServer } from "../../server.ts";
import type { McpToolHandler } from "../../types.ts";
import {
	generateTaskCreateSchema,
	generateTaskEditSchema,
	generateTaskListSchema,
	generateTaskSearchSchema,
} from "../../utils/schema-generators.ts";
import { createSimpleValidatedTool } from "../../validation/tool-wrapper.ts";
import type { TaskCreateArgs, TaskEditRequest, TaskListArgs, TaskSearchArgs } from "./handlers.ts";
import { TaskHandlers } from "./handlers.ts";
import {
	taskAnswerSchema,
	taskArchiveSchema,
	taskAskSchema,
	taskDeleteSchema,
	taskPromoteAnswerSchema,
	taskRestoreSchema,
	taskViewSchema,
} from "./schemas.ts";

export function registerTaskTools(server: McpServer, config: BacklogConfig): void {
	const handlers = new TaskHandlers(server);

	const taskCreateSchema = generateTaskCreateSchema(config);
	const taskEditSchema = generateTaskEditSchema(config);
	const taskListSchema = generateTaskListSchema(config);
	const taskSearchSchema = generateTaskSearchSchema(config);

	const createTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_create",
			description: "Create a new task using Backlog.md",
			inputSchema: taskCreateSchema,
			annotations: { title: "Create Task", destructiveHint: false },
		},
		taskCreateSchema,
		async (input) => handlers.createTask(input as TaskCreateArgs),
	);

	const listTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_list",
			description:
				"List Backlog.md tasks with optional filtering by status, type, project, assignee (or unassigned: true for tasks with no assignee), milestone, labels, search, or unanswered questions (needsFeedback)",
			inputSchema: taskListSchema,
			annotations: { title: "List Tasks", readOnlyHint: true, destructiveHint: false },
		},
		taskListSchema,
		async (input) => handlers.listTasks(input as TaskListArgs),
	);

	const searchTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_search",
			description: "Search Backlog.md tasks by title, description, task type, project, and modified file path filters",
			inputSchema: taskSearchSchema,
			annotations: { title: "Search Tasks", readOnlyHint: true, destructiveHint: false },
		},
		taskSearchSchema,
		async (input) => handlers.searchTasks(input as TaskSearchArgs),
	);

	const editTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_edit",
			description:
				"Edit a Backlog.md task, including metadata (status, priority, type, project), implementation plan/notes, dependencies, acceptance criteria, and task-specific Definition of Done items",
			inputSchema: taskEditSchema,
			annotations: { title: "Edit Task", destructiveHint: false },
		},
		taskEditSchema,
		async (input) => handlers.editTask(input as unknown as TaskEditRequest),
	);

	const viewTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_view",
			description: "View a Backlog.md task details",
			inputSchema: taskViewSchema,
			annotations: { title: "View Task", readOnlyHint: true, destructiveHint: false },
		},
		taskViewSchema,
		async (input) => handlers.viewTask(input as { id: string }),
	);

	const askTaskTool = createSimpleValidatedTool<{ id: string; body: string; author?: string }>(
		{
			name: "task_ask",
			description:
				"Add a numbered question to the task body. Find tasks with open questions using task_list with needsFeedback.",
			inputSchema: taskAskSchema,
			annotations: { title: "Ask a Task Question", destructiveHint: false },
		},
		taskAskSchema,
		async ({ id, body, author }) => handlers.updateTaskQuestions(id, { askQuestion: { body, author } }),
	);

	const answerTaskTool = createSimpleValidatedTool<{ id: string; number: number; body: string; author?: string }>(
		{
			name: "task_answer",
			description: "Answer an open task question by its number. The question and answer stay on the task.",
			inputSchema: taskAnswerSchema,
			annotations: { title: "Answer a Task Question", destructiveHint: false },
		},
		taskAnswerSchema,
		async ({ id, number, body, author }) =>
			handlers.updateTaskQuestions(id, { answerQuestion: { index: number, body, author } }),
	);

	const archiveTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_archive",
			description:
				"Move a task in any status off the board into the archive; keeps its ID, record, dependencies, and references",
			inputSchema: taskArchiveSchema,
			annotations: { title: "Archive Task", destructiveHint: true },
		},
		taskArchiveSchema,
		async (input) => handlers.archiveTask(input as { id: string }),
	);

	const deleteTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_delete",
			description:
				"Permanently delete an archived task and release its ID once no other branch or worktree still holds the task; removes the dependencies and references other tasks and drafts hold to it. The task must be archived first (task_archive) and must have no subtasks, as tasks or as drafts",
			inputSchema: taskDeleteSchema,
			annotations: { title: "Delete Task", destructiveHint: true },
		},
		taskDeleteSchema,
		async (input) => handlers.deleteTask(input as { id: string }),
	);

	const restoreTaskTool: McpToolHandler = createSimpleValidatedTool(
		{
			name: "task_restore",
			description:
				"Move an archived task back to the board with the same ID and the status it had; archived tasks are read-only until restored",
			inputSchema: taskRestoreSchema,
			annotations: { title: "Restore Task", destructiveHint: false },
		},
		taskRestoreSchema,
		async (input) => handlers.restoreTask(input as { id: string }),
	);

	server.addTool(createTaskTool);
	server.addTool(listTaskTool);
	server.addTool(searchTaskTool);
	server.addTool(editTaskTool);
	server.addTool(viewTaskTool);
	server.addTool(askTaskTool);
	server.addTool(answerTaskTool);
	server.addTool(
		createSimpleValidatedTool<{ id: string; number: number; title?: string; decision?: string }>(
			{
				name: "task_promote_answer",
				description:
					"Create a project decision from an answered question or return its existing decision. Keep the answer on the task.",
				inputSchema: taskPromoteAnswerSchema,
				annotations: { title: "Promote Answer to Project Decision", destructiveHint: false, idempotentHint: true },
			},
			taskPromoteAnswerSchema,
			async ({ id, number, title, decision }) => {
				const record = await server.promoteTaskAnswer(id, number, { title, decision });
				return {
					content: [{ type: "text", text: formatDecisionPlainText(record) }],
					structuredContent: decisionViewJson(record),
				};
			},
		),
	);
	server.addTool(archiveTaskTool);
	server.addTool(deleteTaskTool);
	server.addTool(restoreTaskTool);
}

export type { TaskCreateArgs, TaskEditArgs, TaskListArgs, TaskSearchArgs } from "./handlers.ts";
export {
	taskArchiveSchema,
	taskListSchema,
	taskSearchSchema,
	taskViewSchema,
} from "./schemas.ts";
