import { selectWorkspaceProject } from "../../../core/workspace.ts";
import { readWorkspaceProjects } from "../../../file-system/workspace.ts";
import { McpValidationError } from "../../errors/mcp-errors.ts";
import type { McpServer } from "../../server.ts";
import { createSimpleValidatedTool } from "../../validation/tool-wrapper.ts";
import type { JsonSchema } from "../../validation/validators.ts";
import { registerWorkspaceRecordTools } from "./records.ts";

const workspaceGuide = [
	"Use workspace_list_projects to find project keys and checkout paths.",
	"Use workspace_project_tools with the chosen projectId to read its tool names and input schemas.",
	"Call workspace_project_call with that same projectId, the tool name, and its arguments.",
	"Each project call targets one checkout. If the intended project is unclear, ask the person requesting the work.",
	"Use workspace_document_* and workspace_decision_* for documents and decisions owned by this workspace.",
	"Use workspace_decision_promote with the source project key and its decision ID to move a decision here.",
].join("\n");

const projectId = { type: "string", minLength: 1, description: "Exact project key from workspace_list_projects" };

export function registerWorkspaceTools(server: McpServer, workspaceFile: string): void {
	registerWorkspaceRecordTools(server, workspaceFile);
	server.addResource({
		uri: "backlog://workflow/overview",
		name: "Backlog.md Workspace",
		description: "Choose a project and run its tools",
		mimeType: "text/markdown",
		handler: async (uri) => ({ contents: [{ uri, mimeType: "text/markdown", text: workspaceGuide }] }),
	});
	server.addTool({
		name: "get_backlog_instructions",
		description: "Read the workflow for this workspace",
		inputSchema: { type: "object", properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
		handler: async () => ({ content: [{ type: "text", text: workspaceGuide }] }),
	});
	const listSchema: JsonSchema = { type: "object", properties: {}, additionalProperties: false };
	server.addTool(
		createSimpleValidatedTool(
			{
				name: "workspace_list_projects",
				description: "List project keys and checkout paths from this workspace",
				inputSchema: listSchema,
				annotations: { readOnlyHint: true },
			},
			listSchema,
			async () => {
				const projects = await readWorkspaceProjects(workspaceFile);
				return { content: [{ type: "text", text: JSON.stringify(projects) }], structuredContent: { projects } };
			},
		),
	);

	// A request gets its own project Core. Overlapping calls cannot redirect a write to another checkout.
	async function withProject<T>(key: string, run: (project: McpServer) => Promise<T>): Promise<T> {
		const { path } = await selectWorkspaceProject(workspaceFile, key).catch((error: unknown) => {
			throw new McpValidationError(error instanceof Error ? error.message : String(error));
		});
		const { createMcpServer } = await import("../../server.ts");
		const project = await createMcpServer(path, { pinned: true });
		try {
			return await run(project);
		} finally {
			await project.stop();
		}
	}
	const toolsSchema: JsonSchema = {
		type: "object",
		properties: { projectId },
		required: ["projectId"],
		additionalProperties: false,
	};
	server.addTool(
		createSimpleValidatedTool<{ projectId: string }>(
			{
				name: "workspace_project_tools",
				description: "List tools with the selected project's configured fields and allowed values",
				inputSchema: toolsSchema,
				annotations: { readOnlyHint: true },
			},
			toolsSchema,
			({ projectId }) =>
				withProject(projectId, async (project) => {
					const { tools } = await project.listTools();
					return { content: [{ type: "text", text: JSON.stringify(tools) }], structuredContent: { tools } };
				}),
		),
	);
	const callSchema: JsonSchema = {
		type: "object",
		properties: { projectId, tool: { type: "string", minLength: 1 }, arguments: { type: "object" } },
		required: ["projectId", "tool"],
		additionalProperties: false,
	};
	server.addTool(
		createSimpleValidatedTool<{ projectId: string; tool: string; arguments?: Record<string, unknown> }>(
			{
				name: "workspace_project_call",
				description: "Run one of the selected project's tools. Inspect its schema with workspace_project_tools.",
				inputSchema: callSchema,
			},
			callSchema,
			(input) =>
				withProject(input.projectId, (project) =>
					project.callTool({ params: { name: input.tool, arguments: input.arguments } }),
				),
		),
	);
}
