import { openWorkspaceRecords, promoteWorkspaceDecision } from "../../../core/workspace-records.ts";
import { formatDecisionPlainText } from "../../../formatters/decision-plain-text.ts";
import { BacklogToolError, runCoreOperation } from "../../errors/mcp-errors.ts";
import type { McpServer } from "../../server.ts";
import { createSimpleValidatedTool } from "../../validation/tool-wrapper.ts";
import type { JsonSchema } from "../../validation/validators.ts";
import { registerDecisionTools } from "../decisions/index.ts";
import { registerDocumentReadWriteTools } from "../documents/index.ts";

const promotionSchema: JsonSchema = {
	type: "object",
	properties: {
		projectId: { type: "string", minLength: 1, description: "Project key from the workspace file" },
		id: { type: "string", minLength: 1, description: "Decision ID in that project" },
	},
	required: ["projectId", "id"],
	additionalProperties: false,
};

export function registerWorkspaceRecordTools(server: McpServer, workspaceFile: string): void {
	// Reopen on each request so a changed manifest cannot leave a client writing to the old owner.
	const getCore = () => openWorkspaceRecords(workspaceFile);
	registerDocumentReadWriteTools(server, getCore, "workspace");
	registerDecisionTools(server, getCore, "workspace");
	server.addTool(
		createSimpleValidatedTool(
			{
				name: "workspace_decision_promote",
				description: "Move a decision from the named project to this workspace. The project copy is removed.",
				inputSchema: promotionSchema,
				annotations: { title: "Move Project Decision to Workspace", destructiveHint: true },
			},
			promotionSchema,
			async ({ projectId, id }: { projectId: string; id: string }) => {
				try {
					const moved = await runCoreOperation(() => promoteWorkspaceDecision(workspaceFile, projectId, id));
					return {
						content: [
							{ type: "text", text: `Moved ${projectId}/${id} to the workspace.\n\n${formatDecisionPlainText(moved)}` },
						],
					};
				} catch (error) {
					if (error instanceof BacklogToolError) throw error;
					throw new BacklogToolError(error instanceof Error ? error.message : String(error), "PROMOTION_FAILED");
				}
			},
		),
	);
}
