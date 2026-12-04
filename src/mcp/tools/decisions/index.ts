import type { Core } from "../../../core/backlog.ts";
import { formatDecisionPlainText } from "../../../formatters/decision-plain-text.ts";
import { decisionListJson, decisionViewJson } from "../../../formatters/json-output.ts";
import type { DecisionCreateInput, DecisionUpdateInput } from "../../../types/index.ts";
import { decisionNotFoundMessage } from "../../../utils/decision-id.ts";
import { BacklogToolError, runCoreOperation } from "../../errors/mcp-errors.ts";
import type { McpServer } from "../../server.ts";
import type { CallToolResult } from "../../types.ts";
import { createSimpleValidatedTool } from "../../validation/tool-wrapper.ts";
import type { JsonSchema } from "../../validation/validators.ts";

const idField: JsonSchema = { type: "string", minLength: 1 };
const markdown: JsonSchema = { type: "string", preserveWhitespace: true };
const fields = {
	title: { type: "string", minLength: 1 },
	status: { type: "string", description: "A configured decision status." },
	context: markdown,
	decision: markdown,
	consequences: markdown,
	alternatives: markdown,
};

/** Resolve the owning Core at call time so project selection and workspace records stay separate. */
export function registerDecisionTools(
	server: McpServer,
	getCore: () => Promise<Core>,
	scope: "project" | "workspace",
): void {
	const prefix = scope === "workspace" ? "workspace_decision" : "decision";
	function register<Input>(
		action: string,
		description: string,
		properties: Record<string, JsonSchema>,
		required: string[],
		readOnly: boolean,
		handler: (core: Core, input: Input) => Promise<CallToolResult>,
	) {
		const inputSchema: JsonSchema = { type: "object", properties, required, additionalProperties: false };
		server.addTool(
			createSimpleValidatedTool(
				{
					name: `${prefix}_${action}`,
					description,
					inputSchema,
					annotations: { readOnlyHint: readOnly, destructiveHint: false },
				},
				inputSchema,
				async (input) => runCoreOperation(async () => handler(await getCore(), input as Input)),
			),
		);
	}

	register("list", `List active ${scope} decisions.`, {}, [], true, async (core) => {
		const decisions = await core.listDecisions();
		const lines = decisions.map((record) => `${record.id} - ${record.title} (${record.status})`);
		return {
			content: [{ type: "text", text: lines.join("\n") || "No decisions found." }],
			structuredContent: decisionListJson(decisions),
		};
	});
	register<{ id: string }>(
		"view",
		`Read a ${scope} decision, including archived decisions.`,
		{ id: idField },
		["id"],
		true,
		async (core, { id }) => {
			const record = await core.getDecisionForView(id);
			if (!record) throw new BacklogToolError(decisionNotFoundMessage(id), "DECISION_NOT_FOUND");
			return {
				content: [{ type: "text", text: formatDecisionPlainText(record) }],
				structuredContent: decisionViewJson(record),
			};
		},
	);
	register<DecisionCreateInput>(
		"create",
		`Create a ${scope} decision. Status defaults to proposed when configured, otherwise the first status.`,
		fields,
		["title"],
		false,
		async (core, input) => {
			const record = await core.createDecisionFromInput(input);
			return {
				content: [{ type: "text", text: `Created decision ${record.id}` }],
				structuredContent: { id: record.id, status: record.status },
			};
		},
	);
	register<DecisionUpdateInput & { id: string }>(
		"update",
		`Edit named fields of a ${scope} decision. Empty section text clears it.`,
		{
			id: idField,
			...fields,
			supersededBy: {
				type: "string",
				description: "ID of the replacement decision, or empty to clear. This does not change status.",
			},
		},
		["id"],
		false,
		async (core, { id, ...changes }) => {
			if (!Object.keys(changes).length)
				throw new BacklogToolError("Provide at least one decision field to update.", "VALIDATION_ERROR");
			try {
				const record = await core.updateDecisionFromInput(id, changes);
				return {
					content: [{ type: "text", text: `Updated decision ${record.id}` }],
					structuredContent: { id: record.id, status: record.status },
				};
			} catch (error) {
				if (error instanceof Error && error.message === `Decision ${id} not found`)
					throw new BacklogToolError(decisionNotFoundMessage(id), "DECISION_NOT_FOUND");
				throw error;
			}
		},
	);
}
