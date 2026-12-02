import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { openWorkspaceRecords } from "../core/workspace-records.ts";
import { searchWorkspace, type WorkspaceSearch } from "../core/workspace-search.ts";
import { BacklogServer } from "../server/index.ts";
import type { SearchResult } from "../types/index.ts";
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

/** The title of the task, document or decision a search result holds. */
function titleOf(result: SearchResult): string {
	if (result.type === "task") return result.task.title;
	if (result.type === "document") return result.document.title;
	return result.decision.title;
}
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

	it("migrates legacy milestones only when their project page is opened", async () => {
		const legacy = "milestones:\n  - Release\n";
		for (const project of [app, lib]) {
			const config = Bun.file(project.core.filesystem.configFilePath);
			await Bun.write(config, `${await config.text()}\n${legacy}`);
		}
		const untouched = await Bun.file(lib.core.filesystem.configFilePath).text();
		expect((await fetch(`${origin}/api/workspace`)).status).toBe(200);
		const open = () => fetch(`${origin}/projects/app/api/open`, { method: "POST" });
		const responses = await Promise.all([open(), open()]);
		expect(responses.map((response) => response.status)).toEqual([204, 204]);
		const milestones = await (await fetch(`${origin}/projects/app/api/milestones`)).json();
		expect(milestones.map((m: { id: string; title: string }) => [m.id, m.title])).toEqual([["m-0", "Release"]]);
		expect(await Bun.file(lib.core.filesystem.configFilePath).text()).toBe(untouched);
		expect(await lib.core.filesystem.listMilestones()).toEqual([]);
	});

	it("searches every project and the workspace's own records in one request, as `backlog workspace search` does", async () => {
		const file = join(root, "backlog-workspace.yml");
		await writeFile(
			file,
			"projects:\n  app: {path: ./app}\n  lib: {path: ./lib, name: Documentation}\n  removed: {path: ./removed}\n",
		);
		const libConfig = await lib.core.filesystem.loadConfig();
		if (!libConfig) throw new Error("Expected the fixture config");
		await lib.core.filesystem.saveConfig({ ...libConfig, statuses: ["Queued", "Doing", "Shipped"] });
		await app.core.createTaskFromInput({ title: "Export invoices", status: "Done" });
		await app.core.createTaskFromInput({ title: "Invoice totals", status: "To Do" });
		await lib.core.createTaskFromInput({ title: "Invoice page", status: "Shipped" });
		await lib.core.createTaskFromInput({ title: "Invoice reminders", status: "Queued" });
		const records = await openWorkspaceRecords(file);
		await records.createDocumentFromInput({ title: "Invoice process", content: "Who sends invoices" });
		const search = async (params: string): Promise<WorkspaceSearch> =>
			(await fetch(`${origin}/api/workspace/search?${params}`)).json();
		// The titles of the workspace's results, then of each project's, or the reason a project could not be read.
		const titles = ({ workspace, projects }: WorkspaceSearch) =>
			[workspace, ...projects].map((group) => ("error" in group ? group.error : group.results.map(titleOf)));

		// The answer of the core function `backlog workspace search` prints, for every project and the workspace itself.
		const answer = await search("query=invoice&limit=15");
		expect(answer).toEqual(JSON.parse(JSON.stringify(await searchWorkspace(file, { query: "invoice", limit: 15 }))));
		const [workspaceTitles, appTitles, libTitles, removedReason] = titles(answer);
		expect(workspaceTitles).toEqual(["Invoice process"]);
		expect(appTitles).toEqual(expect.arrayContaining(["Export invoices", "Invoice totals"]));
		expect(libTitles).toEqual(expect.arrayContaining(["Invoice page", "Invoice reminders"]));
		expect(removedReason).toEqual(expect.any(String));
		expect(answer.projects[1]).toMatchObject({ name: "Documentation", statuses: ["Queued", "Doing", "Shipped"] });

		// A task filter applies in every project, by each project's own statuses.
		const finished = await search("query=invoice&type=task&status=Done&status=Shipped");
		expect(titles(finished)).toEqual([[], ["Export invoices"], ["Invoice page"], expect.any(String)]);
		const open = await search("query=invoice&type=task&excludeStatus=Done,Shipped");
		expect(titles(open)).toEqual([[], ["Invoice totals"], ["Invoice reminders"], expect.any(String)]);

		// Both search routes read a request alike and refuse a bad one with the same answer.
		for (const refused of ["query=invoice&type=note", "query=invoice&limit=0"]) {
			const fromWorkspace = await fetch(`${origin}/api/workspace/search?${refused}`);
			const fromProject = await fetch(`${origin}/projects/app/api/search?${refused}`);
			expect(fromWorkspace.status).toBe(400);
			expect(await fromWorkspace.json()).toEqual(await fromProject.json());
		}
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
