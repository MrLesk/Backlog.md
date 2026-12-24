import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { BacklogServer } from "../server/index.ts";
import {
	createTestDirOutsideRepository,
	initializeFilesystemTestProject,
	safeCleanup,
	withTimeout,
} from "./test-utils.ts";

async function createProject(root: string, id: string, name: string) {
	const path = join(root, id);
	await mkdir(path);
	const core = new Core(path);
	await initializeFilesystemTestProject(core, name);
	const { filePath } = await core.createTaskFromInput({ title: name, status: "To Do" });
	if (!filePath) throw new Error("Expected a stored task");
	await Bun.write(join(core.filesystem.backlogDir, "assets", "note.txt"), name);
	return { entry: { id, name, path }, core, filePath };
}

type Project = Awaited<ReturnType<typeof createProject>>;
type Message = { projectId: string; event: string | { type: string } };

describe("workspace browser server", () => {
	let root: string;
	let app: Project;
	let lib: Project;
	let server: BacklogServer | undefined;
	let origin: string;
	const sockets: WebSocket[] = [];

	beforeEach(async () => {
		root = await createTestDirOutsideRepository("backlog-server-workspace");
		[app, lib] = await Promise.all([createProject(root, "app", "App"), createProject(root, "lib", "Library")]);
		server = new BacklogServer({
			file: join(root, "backlog-workspace.yml"),
			projects: [
				{ id: app.entry.id, path: app.entry.path },
				{ ...lib.entry, name: "Documentation" },
				{ id: "removed", path: join(root, "removed"), error: "Project directory is missing" },
			],
		});
		await server.start(0, false);
		origin = `http://127.0.0.1:${server.getPort()}`;
	});

	afterEach(async () => {
		for (const socket of sockets.splice(0)) socket.close();
		await server?.stop();
		server = undefined;
		for (const project of [app, lib]) {
			project?.core.disposeSearchService();
			project?.core.disposeContentStore();
		}
		await safeCleanup(root);
	});

	function put(path: string, changes: object, headers?: Record<string, string>) {
		return fetch(origin + path, {
			method: "PUT",
			headers: { "Content-Type": "application/json", ...headers },
			body: JSON.stringify(changes),
		});
	}

	function openSocket(path: string) {
		const socket = new WebSocket(origin.replace("http:", "ws:") + path);
		sockets.push(socket);
		return socket;
	}

	it("protects a finished 1.x archive even when the mounted project has not been opened yet", async () => {
		// An unopened 1.x project has no data version, regardless of its agent setup.
		await Bun.write(app.core.fs.configFilePath, "project_name: App\nfilesystem_only: true\n");
		const instructions = join(app.entry.path, "AGENTS.md");
		const path = join(app.core.fs.archiveTasksDir, "task-2 - Shipped.md");
		const record = "---\nid: TASK-2\ntitle: Shipped\nstatus: Done\n---\n";
		await Bun.write(path, record);
		const url = `${origin}/projects/app/api/tasks/TASK-2/delete`;
		const response = await fetch(url, { method: "POST" });
		expect(response.status).toBe(400);
		expect((await response.json()).error).toContain("--force");
		expect(await Bun.file(path).text()).toBe(record);
		expect(await Bun.file(instructions).exists()).toBe(false);

		const forced = await fetch(`${url}?force=true`, { method: "POST" });
		expect(forced.status).toBe(200);
		expect(await Bun.file(path).exists()).toBe(false);
	});

	it("returns only the project name and open count for a sidebar summary", async () => {
		const config = await app.core.filesystem.loadConfig();
		if (!config) throw new Error("Expected the fixture config");
		await app.core.filesystem.saveConfig({ ...config, statuses: ["Queued", "Review", "Published"] });
		await app.core.createTaskFromInput({ title: "Private completed record", status: "Published" });
		await app.core.createTaskFromInput({ title: "Private active record", status: "Review" });
		const response = await fetch(`${origin}/projects/app/api/overview?records=false`);
		expect(response.ok).toBe(true);
		// The original task keeps its unconfigured To Do status, which also counts as open.
		expect(await response.json()).toEqual({ projectName: "App", openTasks: 2 });
		await app.core.createTaskFromInput({ title: "Private draft", status: "Draft" });
		const selected = await fetch(`${origin}/projects/app/api/overview?records=false&draftCount=true`);
		expect(await selected.json()).toEqual({ projectName: "App", openTasks: 2, draftCount: 1 });
	});

	it("uses the current project name and keeps explicit workspace aliases when Settings renames a project", async () => {
		expect((await put("/projects/app/api/config", { projectName: "Product" })).status).toBe(200);
		expect((await put("/projects/lib/api/config", { projectName: "Shared library" })).status).toBe(200);
		const { projects } = await (await fetch(`${origin}/api/workspace`)).json();
		expect(projects[0]).toEqual({ id: "app", path: app.entry.path, projectName: "Product" });
		expect(projects[1]).toEqual({
			id: "lib",
			path: lib.entry.path,
			name: "Documentation",
			projectName: "Shared library",
		});
		expect(projects[2].error).toContain("missing");
	});

	it("reports external changes to an unvisited project's configuration without hiding its neighbors", async () => {
		const appConfig = await app.core.filesystem.loadConfig();
		if (!appConfig) throw new Error("Expected the workspace fixture's configuration");
		await app.core.filesystem.saveConfig({ ...appConfig, projectName: "External rename" });
		await unlink(lib.core.filesystem.configFilePath);

		const { projects } = await (await fetch(`${origin}/api/workspace`)).json();
		expect(projects[0].projectName).toBe("External rename");
		expect(projects[1].name).toBe("Documentation");
		expect(projects[1].error).toContain("No Backlog project configuration");
	});

	it("promotes an answer in its own project even when the other project has the same task and question", async () => {
		for (const project of [app, lib]) {
			await project.core.updateTaskFromInput("TASK-1", { askQuestion: { body: "Which storage?" } });
			await project.core.updateTaskFromInput("TASK-1", { answerQuestion: { index: 1, body: project.entry.name } });
		}
		const url = `${origin}/projects/lib/api/tasks/TASK-1/promote-answer`;
		const response = await fetch(url, { method: "POST", body: JSON.stringify({ index: 1 }) });
		expect(response.status).toBe(200);
		const decision = await response.json();
		expect(decision).toMatchObject({ decision: "Library", sourceQuestion: { taskId: "TASK-1", index: 1 } });
		expect(await app.core.getDecision(decision.id)).toBeNull();
		expect((await lib.core.getTask("TASK-1"))?.questions?.[0]?.decisionId).toBe(decision.id);
	});

	it("matches Groma mounts by checkout and uses the selected map's own keys for descendants", async () => {
		const previous = process.env.GROMA_BIN;
		const cli = join(root, "groma.js");
		await Bun.write(
			cli,
			`const path = require("node:path");
			const args = process.argv.slice(2).join(" ");
			if (args === "web --help") console.log("--no-scan");
			if (args === "project list --json") {
				const projects = process.cwd() === __dirname
					? [["sales", "app"], ["sales-store", "lib"], ["app", "unrelated"]]
					: [["store", "lib"]];
				console.log(JSON.stringify({ projects: projects.map(([key, folder]) => ({
					key, root: path.join(__dirname, folder), found: true,
					treePath: key === "sales-store" ? "sales/sales-store" : key
				})) }));
			}`,
		);
		try {
			process.env.GROMA_BIN = `bun ${cli}`;
			const workspace = await (await fetch(`${origin}/api/groma/status`)).json();
			expect(workspace.projectLinks).toEqual([
				{ backlogId: "app", gromaKey: "sales" },
				{ backlogId: "lib", gromaKey: "sales-store" },
			]);
			const nested = await (await fetch(`${origin}/api/groma/status?project=app`)).json();
			expect(nested.mountKey).toBe("sales");
			expect(nested.projectLinks).toEqual([{ backlogId: "lib", gromaKey: "store" }]);
		} finally {
			if (previous === undefined) delete process.env.GROMA_BIN;
			else process.env.GROMA_BIN = previous;
		}
	});

	it("reads what each reference names only in the project that owns the task", async () => {
		const references = [
			"wishlist",
			"src/App.tsx",
			"https://example.com",
			"unrelated",
			"Makefile",
			"decision-1",
			"checkout",
		];
		for (const project of [app, lib]) {
			await project.core.updateTaskFromInput("TASK-1", { references });
		}
		await Bun.write(join(app.entry.path, "Makefile"), "all:\n");
		const bundle = join(app.entry.path, ".groma");
		await Bun.write(join(bundle, "index.md"), "# Contents\n");
		const components = join(bundle, "systems/shop/containers/web/components");
		await Bun.write(
			join(components, "wishlist.md"),
			"---\ntype: C4 Component\ntitle: Wishlist\nstatus: draft\ngroma:\n  id: wishlist\n  parent: web\n---\n",
		);
		await Bun.write(join(components, "unrelated.md"), "---\ntype: C4 Component\ngroma:\n  id: other\n---\n");
		await Bun.write(
			join(bundle, "flows/checkout.md"),
			"---\ntype: Groma Flow\ntitle: Check out\ngroma:\n  id: checkout\n---\n",
		);

		const storefront = await (await fetch(`${origin}/projects/app/api/task/TASK-1`)).json();
		expect(storefront.resolvedReferences).toEqual([
			{ value: "wishlist", kind: "element", element: { id: "wishlist", kind: "component" } },
			{ value: "src/App.tsx", kind: "path" },
			{ value: "https://example.com", kind: "url" },
			{ value: "unrelated", kind: "text" },
			{ value: "Makefile", kind: "path" },
			{ value: "decision-1", kind: "record" },
			{ value: "checkout", kind: "flow" },
		]);
		// A save answers with the same detail, so the browser keeps its links after the save.
		const saved = await (await put("/projects/app/api/tasks/TASK-1", { title: "Save products" })).json();
		expect(saved.resolvedReferences).toEqual(storefront.resolvedReferences);
		expect(saved.recordState).toBe("active");
		const library = await (await fetch(`${origin}/projects/lib/api/task/TASK-1`)).json();
		expect(library.resolvedReferences.map((reference: { kind: string }) => reference.kind)).toEqual([
			"text",
			"path",
			"url",
			"text",
			"text",
			"record",
			"text",
		]);
	});

	it("reads and edits the selected project when both have TASK-1 and the same asset name", async () => {
		const descriptor = await (await fetch(`${origin}/api/workspace`)).json();
		expect(descriptor.mode).toBe("workspace");
		expect(descriptor.projects.map((entry: { id: string }) => entry.id)).toEqual(["app", "lib", "removed"]);
		expect(descriptor.projects[2].error).toContain("missing");

		for (const address of ["/projects/lib", "/projects/lib/"]) {
			const page = await fetch(origin + address);
			expect(page.status).toBe(200);
			expect(page.headers.get("content-type")).toContain("text/html");
		}

		for (const project of [app, lib]) {
			const base = `${origin}/projects/${project.entry.id}`;
			const detail = await (await fetch(`${base}/api/task/TASK-1`)).json();
			expect(detail.title).toBe(project.entry.name);
			expect(await (await fetch(`${base}/assets/note.txt`)).text()).toBe(project.entry.name);
		}

		const originalAppTask = await Bun.file(app.filePath).text();
		const originalAppConfig = await Bun.file(app.core.filesystem.configFilePath).text();
		expect((await put("/projects/lib/api/tasks/TASK-1", { status: "Done" })).status).toBe(200);
		expect((await put("/projects/lib/api/config", { projectName: "Renamed library" })).status).toBe(200);
		expect((await lib.core.filesystem.loadTask("TASK-1"))?.status).toBe("Done");
		lib.core.filesystem.invalidateConfigCache();
		expect((await lib.core.filesystem.loadConfig())?.projectName).toBe("Renamed library");
		expect(await Bun.file(app.filePath).text()).toBe(originalAppTask);
		expect(await Bun.file(app.core.filesystem.configFilePath).text()).toBe(originalAppConfig);
	});

	it("rejects missing, unknown or unavailable projects and keeps request validation on project routes", async () => {
		const before = await Promise.all([app, lib].map(({ filePath }) => Bun.file(filePath).text()));
		for (const prefix of ["", "/projects/unknown", "/projects/removed"]) {
			const rejected = await put(`${prefix}/api/tasks/TASK-1`, { status: "Done" });
			expect(rejected.ok).toBe(false);
			expect((await rejected.json()).error).toMatch(/project/i);
			const socket = openSocket(prefix ? `${prefix}/ws` : "/");
			const opened = await withTimeout(
				new Promise<boolean>((resolve) => {
					socket.onopen = () => resolve(true);
					socket.onerror = () => resolve(false);
				}),
				"project selection during the WebSocket handshake",
				3000,
			);
			expect(opened).toBe(false);
		}
		expect(
			(await put("/projects/app/api/tasks/TASK-1", { status: "Done" }, { Origin: "https://other.example" })).status,
		).toBe(403);
		expect(await Promise.all([app, lib].map(({ filePath }) => Bun.file(filePath).text()))).toEqual(before);
	});

	it("sends a page address without a project to the Overview and keeps JSON errors for API addresses", async () => {
		for (const address of ["/docs", "/settings", "/workspace/settings", "/workspace/drafts"]) {
			const response = await fetch(origin + address, { redirect: "manual" });
			expect(response.status).toBe(302);
			expect(response.headers.get("location")).toBe("/");
		}
		expect((await fetch(`${origin}/docs`, { method: "HEAD", redirect: "manual" })).status).toBe(302);
		for (const address of ["/statistics", "/milestones", "/workspace/decisions/decision-1"]) {
			const page = await fetch(origin + address, { redirect: "manual" });
			expect(page.status).toBe(200);
			expect(page.headers.get("content-type")).toContain("text/html");
		}
		for (const address of ["/api/tasks", "/workspace/api/tasks"]) {
			const response = await fetch(origin + address, { redirect: "manual" });
			expect(response.status).toBe(400);
			expect((await response.json()).error).toMatch(/project/i);
		}
	});

	it("opens a workspace project page without rewriting config files on disk", async () => {
		const untouchedApp = await Bun.file(app.core.filesystem.configFilePath).text();
		const untouchedLib = await Bun.file(lib.core.filesystem.configFilePath).text();
		expect((await fetch(`${origin}/api/workspace`)).status).toBe(200);
		const open = () => fetch(`${origin}/projects/app/api/open`, { method: "POST" });
		const responses = await Promise.all([open(), open()]);
		expect(responses.map((response) => response.status)).toEqual([204, 204]);
		expect(await Bun.file(app.core.filesystem.configFilePath).text()).toBe(untouchedApp);
		expect(await Bun.file(lib.core.filesystem.configFilePath).text()).toBe(untouchedLib);
	});

	it("notifies an overview when another checkout creates an untracked task", async () => {
		const path = app.entry.path;
		const sibling = join(root, "checkout");
		await $`git init -b main`.cwd(path).quiet();
		const config = await app.core.fs.loadConfig();
		if (!config) throw new Error("Missing test config");
		await app.core.fs.saveConfig({
			...config,
			filesystemOnly: false,
			checkActiveBranches: true,
			remoteOperations: false,
		});
		await $`git add .`.cwd(path).quiet();
		await $`git commit -m initial`.cwd(path).quiet();
		await $`git worktree add -b working ${sibling}`.cwd(path).quiet();
		try {
			const socket = openSocket("/projects/app/ws?view=overview");
			const ready = Promise.withResolvers<void>();
			const update = Promise.withResolvers<void>();
			socket.onmessage = (message) => {
				const { event }: Message = JSON.parse(String(message.data));
				if (typeof event === "object" && event.type === "loaded") ready.resolve();
				if (event === "tasks-updated") update.resolve();
			};
			await withTimeout(ready.promise, "workspace socket", 3000);
			const count = async () =>
				(await (await fetch(`${origin}/projects/app/api/overview?records=false`)).json()).openTasks;
			expect(await count()).toBe(1);
			await new Core(sibling).createTaskFromInput({ title: "A linked task" }, false);
			await withTimeout(update.promise, "linked task notification", 4000);
			expect(await count()).toBe(2);
		} finally {
			await $`git worktree remove --force ${sibling}`.cwd(path).quiet();
		}
	});

	it("notifies an overview when a milestone changes in a project without Git", async () => {
		await app.core.createMilestone("Release 1.0");
		const socket = openSocket("/projects/app/ws?view=overview");
		const loaded = Promise.withResolvers<void>();
		const updated = Promise.withResolvers<void>();
		socket.onmessage = (message) => {
			const { event }: Message = JSON.parse(String(message.data));
			if (typeof event === "object" && event.type === "loaded") loaded.resolve();
			if (event === "tasks-updated") updated.resolve();
		};
		await withTimeout(loaded.promise, "workspace socket", 3000);
		await app.core.createMilestone("Release 2.0");
		await withTimeout(updated.promise, "milestone notification", 3000);
	});

	it("delivers an external task edit only to the project whose file changed", async () => {
		function listen(id: string) {
			const socket = openSocket(`/projects/${id}/ws`);
			const messages: Message[] = [];
			const loaded = Promise.withResolvers<void>();
			const updated = Promise.withResolvers<void>();
			socket.onmessage = (message) => {
				const data: Message = JSON.parse(String(message.data));
				messages.push(data);
				if (typeof data.event === "object" && data.event.type === "loaded") loaded.resolve();
				if (data.event === "tasks-updated") updated.resolve();
			};
			return { messages, loaded: loaded.promise, updated: updated.promise };
		}

		const appTab = listen("app");
		const libTab = listen("lib");
		await withTimeout(Promise.all([appTab.loaded, libTab.loaded]), "project watchers to finish loading", 3000);
		await lib.core.updateTaskFromInput("TASK-1", { status: "Done" });
		await withTimeout(libTab.updated, "external task edit notification", 3000);
		const tasks = await (await fetch(`${origin}/projects/lib/api/tasks`)).json();
		expect(tasks[0].status).toBe("Done");
		expect(libTab.messages.every(({ projectId }) => projectId === "lib")).toBe(true);
		expect(appTab.messages.every(({ projectId }) => projectId === "app")).toBe(true);
		expect(appTab.messages.some(({ event }) => event === "tasks-updated")).toBe(false);
	});
});
