import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { basename, join } from "node:path";
import { Core } from "../core/backlog.ts";
import { BrowserProject } from "../server/project.ts";
import { createUniqueTestDir, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;

type InitHandler = {
	handleGetStatus(): Promise<Response>;
	handleInit(req: Request): Promise<Response>;
};

function initRequest(body: Record<string, unknown>): Request {
	return new Request("http://127.0.0.1/api/init", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			projectName: "Server Init",
			...body,
		}),
	});
}

describe("BacklogServer init endpoint", () => {
	beforeEach(() => {
		TEST_DIR = createUniqueTestDir("server-init");
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("suggests the folder name until the project has its own name", async () => {
		const server = new BrowserProject(TEST_DIR) as unknown as InitHandler;
		const suggested = async () => (await (await server.handleGetStatus()).json()).defaultProjectName;
		expect(await suggested()).toBe(basename(TEST_DIR));
		expect((await server.handleInit(initRequest({ filesystemOnly: true }))).ok).toBe(true);
		expect(await suggested()).toBe("Server Init");
	});

	it("creates the project from the browser without installing agent instructions", async () => {
		const server = new BrowserProject(TEST_DIR) as unknown as InitHandler;
		const claude = join(TEST_DIR, "CLAUDE.md");
		await Bun.write(claude, "# Team rules\n");
		expect((await server.handleInit(initRequest({ filesystemOnly: true }))).ok).toBe(true);
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).exists()).toBe(false);
		expect(await Bun.file(claude).text()).toBe("# Team rules\n");
	});

	it("parses string false filesystemOnly without enabling filesystem-only mode", async () => {
		const server = new BrowserProject(TEST_DIR) as unknown as InitHandler;
		const response = await server.handleInit(initRequest({ filesystemOnly: "false" }));

		expect(response.status).toBe(200);

		const config = await new Core(TEST_DIR).filesystem.loadConfig();
		expect(config?.filesystemOnly).toBe(false);
		expect(config?.remoteOperations).toBe(true);
		expect(config?.checkActiveBranches).toBe(true);
	});

	it("writes the local hostname default without accepting an init hostname override", async () => {
		const server = new BrowserProject(TEST_DIR) as unknown as InitHandler;
		const response = await server.handleInit(
			initRequest({
				filesystemOnly: true,
				advancedConfig: { browserHostname: "0.0.0.0" },
			}),
		);
		expect(response.status).toBe(200);
		const config = await new Core(TEST_DIR).filesystem.loadConfig();
		expect(config?.browserHostname).toBe("127.0.0.1");
	});

	it("does not save an editor command sent by the browser", async () => {
		// Open in editor runs defaultEditor, so only backlog config sets it, as in Settings.
		const server = new BrowserProject(TEST_DIR) as unknown as InitHandler;
		const response = await server.handleInit(initRequest({ advancedConfig: { defaultEditor: "code --wait" } }));
		expect(response.status).toBe(200);
		const config = await new Core(TEST_DIR).filesystem.loadConfig();
		expect(config?.defaultEditor).toBeUndefined();
	});

	it("rejects reserved task prefixes before writing config", async () => {
		const server = new BrowserProject(TEST_DIR) as unknown as InitHandler;
		const response = await server.handleInit(
			initRequest({
				advancedConfig: { taskPrefix: "draft" },
			}),
		);
		const body = (await response.json()) as { error?: string };

		expect(response.status).toBe(400);
		expect(body.error).toContain("reserved for drafts, docs, or decisions");
		expect(await Bun.file(join(TEST_DIR, "backlog", "config.yml")).exists()).toBe(false);
	});

	it("accepts string true filesystemOnly for loose init callers", async () => {
		const server = new BrowserProject(TEST_DIR) as unknown as InitHandler;
		const response = await server.handleInit(initRequest({ filesystemOnly: "true" }));

		expect(response.status).toBe(200);

		const config = await new Core(TEST_DIR).filesystem.loadConfig();
		expect(config?.filesystemOnly).toBe(true);
		expect(config?.remoteOperations).toBe(false);
		expect(config?.checkActiveBranches).toBe(false);
	});
});
