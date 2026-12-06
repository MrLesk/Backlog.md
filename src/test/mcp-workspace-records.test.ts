import { expect, it } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { createMcpServer, type McpServer } from "../mcp/server.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

it("opens workspace documents and moves only the named project's decision when IDs overlap", async () => {
	const root = await createTestDirOutsideRepository("mcp-workspace-records");
	let server: McpServer | undefined;
	try {
		const workspace = join(root, "workspace");
		await mkdir(workspace);
		await writeFile(
			join(workspace, "backlog-workspace.yml"),
			"backlog_directory: knowledge\nprojects:\n  api:\n    path: ../api\n  web:\n    path: ../web\n",
		);
		async function makeProject(key: string) {
			const path = join(root, key);
			await mkdir(path);
			const core = new Core(path);
			await initializeFilesystemTestProject(core, key);
			await core.createDecisionFromInput({ title: `${key} policy` });
			return core;
		}
		const api = await makeProject("api");
		const web = await makeProject("web");
		server = await createMcpServer(workspace);
		const tools = server.testInterface;
		async function call(name: string, args: Record<string, unknown> = {}) {
			const result = await tools.callTool({ params: { name, arguments: args } });
			const text = result.content.flatMap((item) => (item.type === "text" ? [item.text] : [])).join("\n");
			expect(result.isError, text).not.toBe(true);
			return text;
		}
		await call("workspace_document_create", { title: "Team guide", content: "Shared conventions" });
		expect(await call("workspace_document_view", { id: "doc-1" })).toContain("Shared conventions");
		expect(await api.getDocument("doc-1")).toBeNull();
		await call("workspace_decision_create", { title: "Existing team policy" });
		const moved = await call("workspace_decision_promote", { projectId: "api", id: "decision-1" });
		expect(moved).toContain("api policy");
		expect(await api.getDecision("decision-1")).toBeNull();
		expect((await web.getDecision("decision-1"))?.title).toBe("web policy");
		const decisions = await call("workspace_decision_list");
		expect(decisions).toContain("Existing team policy");
		expect(decisions).toContain("api policy");
	} finally {
		await server?.stop();
		await safeCleanup(root);
	}
});
