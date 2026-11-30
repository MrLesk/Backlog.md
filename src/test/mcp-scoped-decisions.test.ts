import { expect, it } from "bun:test";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { McpServer } from "../mcp/server.ts";
import { registerDecisionTools } from "../mcp/tools/decisions/index.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

it("reads and edits identically numbered decisions in their owning scope", async () => {
	const root = createUniqueTestDir("mcp-scoped-decisions");
	const project = new McpServer(join(root, "project"), "Test instructions");
	const workspace = new Core(join(root, "workspace"));
	const call = (name: string, args: Record<string, unknown> = {}) =>
		project.testInterface.callTool({ params: { name, arguments: args } });
	try {
		await initializeFilesystemTestProject(project, "Project");
		await initializeFilesystemTestProject(workspace, "Workspace records");
		registerDecisionTools(project, async () => project, "project");
		registerDecisionTools(project, async () => workspace, "workspace");
		const created = await call("decision_create", { title: "Project rule" });
		const shared = await call("workspace_decision_create", { title: "Shared rule", decision: "Original text" });
		expect(created.structuredContent).toEqual({ id: "decision-1", status: "proposed" });
		expect(shared.structuredContent).toEqual(created.structuredContent);

		const rejected = await call("workspace_decision_update", { id: "1", status: "invented" });
		expect(rejected.isError).toBe(true);
		expect(rejected.structuredContent).toMatchObject({ code: "VALIDATION_ERROR" });
		const updated = await call("workspace_decision_update", {
			id: "1",
			title: "Revised shared rule",
			status: "Accepted",
		});
		expect(updated.structuredContent).toMatchObject({ id: "decision-1", status: "accepted" });
		const listed = await call("workspace_decision_list");
		expect(listed.structuredContent).toMatchObject({ decisions: [{ title: "Revised shared rule" }] });
		const viewed = await call("workspace_decision_view", { id: "1" });
		expect(viewed.structuredContent).toMatchObject({
			decision: { title: "Revised shared rule", content: expect.stringContaining("Original text") },
		});
		const local = await call("decision_view", { id: "1" });
		expect(local.structuredContent).toMatchObject({ decision: { title: "Project rule", status: "proposed" } });
	} finally {
		await project.stop();
		await safeCleanup(root);
	}
});
