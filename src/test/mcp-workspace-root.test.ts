import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ListRootsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { $ } from "bun";
import { createMcpServer, McpServer } from "../mcp/server.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;

async function createProject(projectRoot: string, projectName: string): Promise<void> {
	await $`mkdir -p ${projectRoot}`.quiet();

	const bootstrap = new McpServer(projectRoot, "Bootstrap");
	await bootstrap.filesystem.ensureBacklogStructure();
	await $`git init -b main`.cwd(projectRoot).quiet();
	await initializeTestProject(bootstrap, projectName);
	await bootstrap.stop();
}

async function connectRootsClient(
	server: McpServer,
	rootsRef: { current: string[] },
	onListRoots?: () => void | Promise<void>,
): Promise<{ client: Client; getRootsRequestCount: () => number }> {
	let rootsRequestCount = 0;

	const client = new Client(
		{ name: "Workspace Test Client", version: "1.0.0" },
		{ capabilities: { roots: { listChanged: true } } },
	);

	client.setRequestHandler(ListRootsRequestSchema, async () => {
		rootsRequestCount += 1;
		const roots = rootsRef.current.map((uri) => ({ uri }));
		await onListRoots?.();
		return { roots };
	});

	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await server.getServer().connect(serverTransport);
	await client.connect(clientTransport);

	return { client, getRootsRequestCount: () => rootsRequestCount };
}

async function listTaskFiles(projectRoot: string): Promise<string[]> {
	try {
		return await readdir(join(projectRoot, "backlog", "tasks"));
	} catch {
		return [];
	}
}

afterEach(async () => {
	if (TEST_DIR) {
		await safeCleanup(TEST_DIR);
	}
});

describe("MCP workspace root resolution", () => {
	it("refuses ambiguous client projects until the client selects one root", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const first = join(TEST_DIR, "first");
		const second = join(TEST_DIR, "second");
		await createProject(first, "First");
		await createProject(second, "Second");
		const server = await createMcpServer(first);
		const rootsRef = { current: [first, second].map((path) => pathToFileURL(path).toString()) };
		const { client } = await connectRootsClient(server, rootsRef);
		try {
			const write = () => client.callTool({ name: "task_create", arguments: { title: "Chosen" } });
			await expect(write()).rejects.toThrow("Several Backlog roots");
			await expect(write()).rejects.toThrow("Several Backlog roots");
			expect(await listTaskFiles(first)).toHaveLength(0);
			expect(await listTaskFiles(second)).toHaveLength(0);
			rootsRef.current = [pathToFileURL(second).toString()];
			await client.sendRootsListChanged();
			expect((await write()).isError).not.toBe(true);
			expect(await listTaskFiles(second)).toHaveLength(1);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("ignores an obsolete roots response before dispatching a waiting write", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const a = join(TEST_DIR, "a");
		const b = join(TEST_DIR, "b");
		await createProject(a, "A");
		await createProject(b, "B");
		const server = await createMcpServer(a);
		const rootsRef = { current: [pathToFileURL(a).toString()] };
		const capturedA = Promise.withResolvers<void>();
		const releaseA = Promise.withResolvers<void>();
		const { client } = await connectRootsClient(server, rootsRef, () => {
			if (rootsRef.current[0] === pathToFileURL(a).toString()) {
				capturedA.resolve();
				return releaseA.promise;
			}
		});
		const waiting = Promise.withResolvers<void>();
		const call = server.callTool.bind(server);
		const arrival = spyOn(server, "callTool").mockImplementation((...args) => {
			waiting.resolve();
			return call(...args);
		});
		try {
			const discovery = client.listTools();
			await capturedA.promise;
			rootsRef.current = [pathToFileURL(b).toString()];
			await client.sendRootsListChanged();
			const write = client.callTool({ name: "task_create", arguments: { title: "Belongs in B" } });
			await waiting.promise;
			releaseA.resolve();
			await discovery;
			expect((await write).isError).not.toBe(true);
			expect(await listTaskFiles(a)).toHaveLength(0);
			expect(await listTaskFiles(b)).toHaveLength(1);
		} finally {
			releaseA.resolve();
			arrival.mockRestore();
			await client.close();
			await server.stop();
		}
	});

	it("rejects a write when the client cannot confirm its changed roots", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const a = join(TEST_DIR, "a");
		const b = join(TEST_DIR, "b");
		await createProject(a, "A");
		await createProject(b, "B");
		const server = await createMcpServer(a);
		const rootsRef = { current: [pathToFileURL(a).toString()] };
		let unavailable = false;
		const { client } = await connectRootsClient(server, rootsRef, () => {
			if (unavailable) throw new Error("Editor updating roots");
		});
		try {
			await client.listTools();
			rootsRef.current = [pathToFileURL(b).toString()];
			unavailable = true;
			await client.sendRootsListChanged();
			const write = () => client.callTool({ name: "task_create", arguments: { title: "Belongs in B" } });
			await expect(write()).rejects.toThrow("Editor updating roots");
			unavailable = false;
			expect((await write()).isError).not.toBe(true);
			expect(await listTaskFiles(a)).toHaveLength(0);
			expect(await listTaskFiles(b)).toHaveLength(1);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("finishes an in-flight write on its owning project when the client switches roots", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const a = join(TEST_DIR, "a");
		const b = join(TEST_DIR, "b");
		await createProject(a, "First");
		await createProject(b, "Second");
		const server = await createMcpServer(a);
		const rootsRef = { current: [pathToFileURL(a).toString()] };
		const switchRequested = Promise.withResolvers<void>();
		const { client } = await connectRootsClient(server, rootsRef, () => {
			if (rootsRef.current[0] === pathToFileURL(b).toString()) switchRequested.resolve();
		});
		const started = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const create = server.createTaskFromInput.bind(server);
		const pending = spyOn(server, "createTaskFromInput").mockImplementationOnce(async (...args) => {
			started.resolve();
			await release.promise;
			return await create(...args);
		});
		try {
			const first = client.callTool({ name: "task_create", arguments: { title: "First task" } });
			await started.promise;
			rootsRef.current = [pathToFileURL(b).toString()];
			await client.sendRootsListChanged();
			const second = client.callTool({ name: "task_create", arguments: { title: "Second task" } });
			await switchRequested.promise;
			release.resolve();
			const results = await Promise.all([first, second]);
			for (const result of results) expect(result.isError).not.toBe(true);
			expect(await listTaskFiles(a)).toEqual([expect.stringContaining("First-task")]);
			expect(await listTaskFiles(b)).toEqual([expect.stringContaining("Second-task")]);
		} finally {
			release.resolve();
			pending.mockRestore();
			await client.close();
			await server.stop();
		}
	});

	it("dispatches concurrent workspace tool calls to independent project Cores", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const a = join(TEST_DIR, "a");
		const b = join(TEST_DIR, "b");
		await createProject(a, "First");
		await createProject(b, "Second");
		await Bun.write(join(TEST_DIR, "backlog-workspace.yml"), "projects:\n  one: {path: a}\n  two: {path: b}\n");
		const server = await createMcpServer(TEST_DIR);
		const { client } = await connectRootsClient(server, { current: [pathToFileURL(a).toString()] });
		try {
			const toolNames = (await client.listTools()).tools.map((tool) => tool.name);
			expect(toolNames).toContain("workspace_list_projects");
			expect(toolNames).not.toContain("task_create");
			const tools = await client.callTool({ name: "workspace_project_tools", arguments: { projectId: "one" } });
			expect(tools.structuredContent).toMatchObject({
				tools: expect.arrayContaining([expect.objectContaining({ name: "task_create" })]),
			});
			const create = (projectId: string) =>
				client.callTool({
					name: "workspace_project_call",
					arguments: {
						projectId,
						tool: "task_create",
						arguments: { title: `Created in ${projectId}` },
					},
				});
			const pending = await Promise.all([create("one"), create("two")]);
			for (const result of pending) expect(result.isError).not.toBe(true);
			for (const [path, name] of [
				[a, "one"],
				[b, "two"],
			] as const) {
				const files = await listTaskFiles(path);
				expect(files).toHaveLength(1);
				expect(files[0]).toContain(`Created-in-${name}`);
			}
			expect((await create("missing")).isError).toBe(true);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("follows the client workspace when started in an unrelated project (shared/global server)", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const startupProject = join(TEST_DIR, "startup-project");
		const workspaceProject = join(TEST_DIR, "workspace-project");
		await createProject(startupProject, "Startup Project");
		await createProject(workspaceProject, "Workspace Project");

		// Server process starts in startupProject (think: a user-scope server whose
		// cwd is ~ holding ~/.backlog), but the client's workspace is workspaceProject.
		const server = await createMcpServer(startupProject);
		const rootsRef = { current: [pathToFileURL(workspaceProject).toString()] };
		const { client } = await connectRootsClient(server, rootsRef);

		try {
			await client.callTool({
				name: "task_create",
				arguments: { title: "Lands in workspace" },
			});

			expect(server.filesystem.rootDir).toBe(workspaceProject);
			expect(await listTaskFiles(workspaceProject)).toHaveLength(1);
			expect(await listTaskFiles(startupProject)).toHaveLength(0);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("keeps the launch-directory project when the client reports an empty roots list", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const startupProject = join(TEST_DIR, "startup-project");
		await createProject(startupProject, "Startup Project");

		// Roots-capable client that advertises no workspace folders. An empty list
		// means "no workspace opinion right now", not "drop the launch project".
		const server = await createMcpServer(startupProject);
		const rootsRef = { current: [] as string[] };
		const { client, getRootsRequestCount } = await connectRootsClient(server, rootsRef);

		try {
			await client.callTool({
				name: "task_create",
				arguments: { title: "Lands in startup" },
			});

			expect(server.filesystem.rootDir).toBe(startupProject);
			expect(getRootsRequestCount()).toBe(1);
			expect(await listTaskFiles(startupProject)).toHaveLength(1);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("stays pinned and never queries roots when --cwd/BACKLOG_CWD is set", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const pinnedProject = join(TEST_DIR, "pinned-project");
		const workspaceProject = join(TEST_DIR, "workspace-project");
		await createProject(pinnedProject, "Pinned Project");
		await createProject(workspaceProject, "Workspace Project");

		const server = await createMcpServer(pinnedProject, { pinned: true });
		const rootsRef = { current: [pathToFileURL(workspaceProject).toString()] };
		const { client, getRootsRequestCount } = await connectRootsClient(server, rootsRef);

		try {
			await client.callTool({
				name: "task_create",
				arguments: { title: "Lands in pinned" },
			});

			expect(server.filesystem.rootDir).toBe(pinnedProject);
			expect(getRootsRequestCount()).toBe(0);
			expect(await listTaskFiles(pinnedProject)).toHaveLength(1);
			expect(await listTaskFiles(workspaceProject)).toHaveLength(0);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("keeps a startup project nested inside an advertised workspace root (monorepo package)", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const repoRoot = join(TEST_DIR, "monorepo");
		const packageProject = join(repoRoot, "packages", "app");
		await $`mkdir -p ${repoRoot}`.quiet();
		await createProject(packageProject, "Package Project");

		await Bun.write(join(repoRoot, "backlog-workspace.yml"), "projects:\n  app: {path: packages/app}\n");

		// Started in the package (cwd resolved to the nested project), but the client
		// advertises the grouping workspace. The project still exposes only its own records.
		const server = await createMcpServer(packageProject);
		const rootsRef = { current: [pathToFileURL(repoRoot).toString()] };
		const { client } = await connectRootsClient(server, rootsRef);

		try {
			await client.callTool({
				name: "task_create",
				arguments: { title: "Lands in package" },
			});

			expect(server.filesystem.rootDir).toBe(packageProject);
			expect((await client.listTools()).tools.map((tool) => tool.name)).not.toContain("workspace_list_projects");
			expect(await listTaskFiles(packageProject)).toHaveLength(1);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("keeps the launch project when the client workspace has no backlog project", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const startupProject = join(TEST_DIR, "startup-project");
		const emptyWorkspace = join(TEST_DIR, "empty-workspace");
		await createProject(startupProject, "Startup Project");
		await $`mkdir -p ${emptyWorkspace}`.quiet();

		// Client opens a folder with no backlog project. The minimal fix keeps the
		// launch-directory project rather than dropping it to init-required.
		const server = await createMcpServer(startupProject);
		const rootsRef = { current: [pathToFileURL(emptyWorkspace).toString()] };
		const { client } = await connectRootsClient(server, rootsRef);

		try {
			await client.callTool({
				name: "task_create",
				arguments: { title: "Lands in startup" },
			});

			expect(server.filesystem.rootDir).toBe(startupProject);
			expect(await listTaskFiles(startupProject)).toHaveLength(1);
			expect(await listTaskFiles(emptyWorkspace)).toHaveLength(0);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("returns to the launch project after the advertised workspace loses its backlog", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const startupProject = join(TEST_DIR, "startup-project");
		const workspaceProject = join(TEST_DIR, "workspace-project");
		const plainFolder = join(TEST_DIR, "plain");
		await createProject(startupProject, "Startup Project");
		await createProject(workspaceProject, "Workspace Project");
		await $`mkdir -p ${plainFolder}`.quiet();

		const server = await createMcpServer(startupProject);
		const rootsRef = { current: [pathToFileURL(workspaceProject).toString()] };
		const { client } = await connectRootsClient(server, rootsRef);

		try {
			// Client is in workspaceProject -> server follows it there.
			await client.callTool({
				name: "task_create",
				arguments: { title: "In workspace" },
			});
			expect(server.filesystem.rootDir).toBe(workspaceProject);

			// Workspace switches to a folder with no backlog (e.g. the worktree was
			// removed). A launch-directory project must return to the launch project,
			// not keep writing to the now-stale previous one.
			rootsRef.current = [pathToFileURL(plainFolder).toString()];
			await client.sendRootsListChanged();
			await client.callTool({
				name: "task_create",
				arguments: { title: "Back home" },
			});

			expect(server.filesystem.rootDir).toBe(startupProject);
			expect(await listTaskFiles(startupProject)).toHaveLength(1);
			expect(await listTaskFiles(workspaceProject)).toHaveLength(1);
		} finally {
			await client.close();
			await server.stop();
		}
	});

	it("writes to the active git worktree, not the main checkout (#558)", async () => {
		TEST_DIR = createUniqueTestDir("mcp-workspace");
		const mainRepo = join(TEST_DIR, "main-repo");
		await createProject(mainRepo, "Main Repo");
		await $`git add -A`.cwd(mainRepo).nothrow().quiet();
		await $`git commit -m "init backlog" --no-verify`.cwd(mainRepo).nothrow().quiet();

		const worktree = join(TEST_DIR, "worktrees", "feature");
		await $`git worktree add ${worktree} -b feature`.cwd(mainRepo).quiet();

		// Server cwd is the main checkout; the client opened the worktree.
		const server = await createMcpServer(mainRepo);
		const rootsRef = { current: [pathToFileURL(worktree).toString()] };
		const { client } = await connectRootsClient(server, rootsRef);

		try {
			await client.callTool({
				name: "task_create",
				arguments: { title: "Worktree task" },
			});

			expect(server.filesystem.rootDir).toBe(worktree);
			expect(await listTaskFiles(worktree)).toHaveLength(1);
			expect(await listTaskFiles(mainRepo)).toHaveLength(0);
		} finally {
			await client.close();
			await server.stop();
		}
	});
});
