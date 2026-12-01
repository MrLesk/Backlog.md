import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { WorkspaceProjectData } from "../core/workspace.ts";
import { DEFAULT_WORKSPACE_FILE, readWorkspaceProjects } from "../file-system/workspace.ts";
import { BacklogServer } from "../server/index.ts";
import type { TaskUpdateInput } from "../types/index.ts";
import { createTestDirOutsideRepository, safeCleanup, withTimeout } from "./test-utils.ts";

let root: string;
let server: BacklogServer;
let appBacklog: string;
let libRoot: string;
const sockets: WebSocket[] = [];
const appConfig = "project_name: App\nfilesystem_only: true\n";
const libConfig = "project_name: Library\nbacklog_directory: tracker\nfilesystem_only: true\n";

beforeEach(async () => {
	root = await createTestDirOutsideRepository("overview-subscription");
	libRoot = join(root, "lib");
	appBacklog = join(libRoot, "app", "backlog");
	await mkdir(appBacklog, { recursive: true });
	await writeFile(join(appBacklog, "config.yml"), appConfig);
	await writeFile(join(libRoot, "backlog.config.yml"), libConfig);
	const manifest = join(root, DEFAULT_WORKSPACE_FILE);
	await writeFile(manifest, "projects:\n  app: {path: lib/app}\n  lib: {path: lib}\n");
	server = new BacklogServer({ file: manifest, projects: await readWorkspaceProjects(manifest) });
	await server.start(0, false);
});

afterEach(async () => {
	for (const socket of sockets.splice(0)) socket.close();
	await server?.stop();
	await safeCleanup(root);
});

function subscribe(projectId: string) {
	const socket = new WebSocket(`ws://127.0.0.1:${server.getPort()}/projects/${projectId}/ws?view=overview`);
	sockets.push(socket);
	const events: string[] = [];
	const messages = new EventTarget();
	socket.onmessage = (message) => {
		const data = JSON.parse(String(message.data));
		const event = typeof data.event === "string" ? data.event : data.event.type;
		events.push(`${data.projectId}:${event}`);
		messages.dispatchEvent(new Event(`${data.projectId}:${event}`));
	};
	function next(event: string): Promise<void> {
		return withTimeout(
			new Promise<void>((resolve) =>
				messages.addEventListener(`${projectId}:${event}`, () => resolve(), { once: true }),
			),
			`${projectId} Overview ${event}`,
			3000,
		);
	}
	return { socket, events, next, loaded: next("loaded") };
}

it("opens the Overview read-only and reports the first externally created draft to its own project", async () => {
	async function readOverview(id: string): Promise<WorkspaceProjectData> {
		const response = await fetch(`http://127.0.0.1:${server.getPort()}/projects/${id}/api/overview?records=true`);
		expect(response.status).toBe(200);
		return response.json();
	}
	const initialTree = (await readdir(root, { recursive: true })).sort();
	async function checkEmptyProjects() {
		for (const id of ["app", "lib"]) expect((await readOverview(id)).drafts).toEqual([]);
		expect((await readdir(root, { recursive: true })).sort()).toEqual(initialTree);
		expect(await readFile(join(appBacklog, "config.yml"), "utf8")).toBe(appConfig);
		expect(await readFile(join(libRoot, "backlog.config.yml"), "utf8")).toBe(libConfig);
	}
	await checkEmptyProjects();
	const app = subscribe("app");
	const lib = subscribe("lib");
	await Promise.all([app.loaded, lib.loaded]);
	await checkEmptyProjects();

	// Install a complete first drafts folder in one filesystem event.
	const newDrafts = join(root, "new-drafts");
	await mkdir(newDrafts);
	await writeFile(join(newDrafts, "draft-1 - First.md"), "---\nid: DRAFT-1\ntitle: First\nstatus: Draft\n---\n");
	const draftChanged = app.next("tasks-updated");
	await rename(newDrafts, join(appBacklog, "drafts"));
	await draftChanged;
	expect((await readOverview("app")).drafts.map((draft) => draft.title)).toEqual(["First"]);
	expect((await readOverview("lib")).drafts).toEqual([]);

	const configChanged = lib.next("config-updated");
	await writeFile(join(libRoot, "backlog.config.yml"), libConfig.replace("Library", "New library"));
	await configChanged;
	expect((await readOverview("lib")).config.projectName).toBe("New library");
	expect(lib.events).not.toContain("lib:tasks-updated");
	expect(lib.events.some((entry) => entry.startsWith("app:"))).toBe(false);
	expect(app.events.some((entry) => entry.startsWith("lib:"))).toBe(false);
	expect((await readdir(libRoot)).sort()).toEqual(["app", "backlog.config.yml"]);

	const draftEdited = app.next("tasks-updated");
	await writeFile(
		join(appBacklog, "drafts", "draft-1 - First.md"),
		"---\nid: DRAFT-1\ntitle: Edited\nstatus: Draft\n---\n",
	);
	await draftEdited;
	expect((await readOverview("app")).drafts.map((draft) => draft.title)).toEqual(["Edited"]);

	// The other project's custom data root itself was missing when its tab connected.
	const newTracker = join(root, "new-tracker");
	await mkdir(join(newTracker, "tasks"), { recursive: true });
	await writeFile(join(newTracker, "tasks", "task-1 - Plan.md"), "---\nid: TASK-1\ntitle: Plan\nstatus: To Do\n---\n");
	const trackerCreated = lib.next("tasks-updated");
	await rename(newTracker, join(libRoot, "tracker"));
	await trackerCreated;
	expect((await readOverview("lib")).tasks.map((task) => task.title)).toEqual(["Plan"]);
});

it("keeps the nested checkout's records private to its key after a live data directory change", async () => {
	function request(id: string, path: string, init?: RequestInit): Promise<Response> {
		return fetch(`http://127.0.0.1:${server.getPort()}/projects/${id}/api/${path}`, init);
	}
	const changeStatus = {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ status: "Done" }),
	};
	const task = (title: string) => `---\nid: TASK-1\ntitle: ${title}\nstatus: To Do\n---\n`;
	const appFile = join(appBacklog, "tasks", "task-1 - Application.md");
	const libFile = join(libRoot, "tracker", "tasks", "task-1 - Library.md");
	for (const [file, title] of [
		[appFile, "Application"],
		[libFile, "Library"],
	] as const) {
		await mkdir(dirname(file), { recursive: true });
		await writeFile(file, task(title));
	}

	const lib = subscribe("lib");
	const app = subscribe("app");
	await Promise.all([lib.loaded, app.loaded]);
	const config = join(libRoot, "backlog.config.yml");
	const reconfigured = lib.next("config-updated");
	await writeFile(config, libConfig.replace("tracker", "app/backlog"));
	await reconfigured;

	for (const response of [
		await request("lib", "overview?records=true"),
		await request("lib", "tasks/TASK-1", changeStatus),
	]) {
		expect(response.status).toBe(409);
		expect((await response.json()).error).toMatch(/restart/i);
	}
	expect(await readFile(appFile, "utf8")).toBe(task("Application"));
	const newSocket = new WebSocket(`ws://127.0.0.1:${server.getPort()}/projects/lib/ws?view=overview`);
	sockets.push(newSocket);
	const opened = await withTimeout(
		new Promise<boolean>((resolve) => {
			newSocket.onopen = () => resolve(true);
			newSocket.onerror = () => resolve(false);
		}),
		"changed project socket upgrade",
		3000,
	);
	expect(opened).toBe(false);

	const priorLibEvents = lib.events.length;
	const appUpdated = app.next("tasks-updated");
	expect((await request("app", "tasks/TASK-1", changeStatus)).status).toBe(200);
	await appUpdated;
	const appOverview: WorkspaceProjectData = await (await request("app", "overview?records=true")).json();
	expect(appOverview.tasks.map(({ title, status }) => [title, status])).toEqual([["Application", "Done"]]);
	expect(lib.events.slice(priorLibEvents)).not.toContain("lib:tasks-updated");
	expect(await readFile(libFile, "utf8")).toBe(task("Library"));

	const restored = lib.next("config-updated");
	await writeFile(config, libConfig);
	await restored;
	const original: WorkspaceProjectData = await (await request("lib", "overview?records=true")).json();
	expect(original.tasks.map(({ title, status }) => [title, status])).toEqual([["Library", "To Do"]]);

	await server.stop();
	await rename(join(libRoot, "tracker"), join(libRoot, "new-tracker"));
	await writeFile(config, libConfig.replace("tracker", "new-tracker"));
	await server.start(0, false);
	const restarted: WorkspaceProjectData = await (await request("lib", "overview?records=true")).json();
	expect(restarted.tasks.map(({ title, status }) => [title, status])).toEqual([["Library", "To Do"]]);
});

it("carries a task's questions to the Overview and tells it when the last one is answered", async () => {
	const taskFile = join(appBacklog, "tasks", "task-1 - Plan.md");
	await mkdir(dirname(taskFile), { recursive: true });
	await writeFile(taskFile, "---\nid: TASK-1\ntitle: Plan\nstatus: To Do\n---\n");
	const app = subscribe("app");
	await app.loaded;
	const api = `http://127.0.0.1:${server.getPort()}/projects/app/api`;
	// Asks or answers through the project's own task route, then reads the questions the Overview receives.
	async function update(change: Pick<TaskUpdateInput, "askQuestion" | "answerQuestion">) {
		const changed = app.next("tasks-updated");
		const response = await fetch(`${api}/tasks/TASK-1`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(change),
		});
		expect(response.status).toBe(200);
		await changed;
		const overview: WorkspaceProjectData = await (await fetch(`${api}/overview?records=true`)).json();
		return overview.tasks[0]?.questions?.map((question) => [question.body, question.answer?.body]);
	}

	expect(await update({ askQuestion: { body: "Which storage?" } })).toEqual([["Which storage?", undefined]]);
	expect(await update({ answerQuestion: { index: 1, body: "Markdown." } })).toEqual([["Which storage?", "Markdown."]]);
});

it.each([
	["tasks/task-1 - Plan.md", "id: TASK-1\ntitle: Plan\nstatus: To Do"],
	["docs/guides/doc-1 - Guide.md", "id: doc-1\ntitle: Guide\ntype: guide"],
	["decisions/decision-1 - Choose.md", "id: decision-1\ntitle: Choose\nstatus: proposed"],
])("notifies a remaining Overview tab when %s changes", async (relativePath, metadata) => {
	const filePath = join(appBacklog, relativePath);
	await mkdir(dirname(filePath), { recursive: true });
	await writeFile(filePath, `---\n${metadata}\n---\nOriginal text.\n`);
	const first = subscribe("app");
	const remaining = subscribe("app");
	await Promise.all([first.loaded, remaining.loaded]);
	const closed = new Promise<void>((resolve) =>
		first.socket.addEventListener("close", () => resolve(), { once: true }),
	);
	first.socket.close();
	await withTimeout(closed, "first Overview tab to disconnect", 3000);

	const changed = remaining.next("tasks-updated");
	await writeFile(filePath, `---\n${metadata}\n---\nUpdated text.\n`);
	await changed;
	expect(remaining.events).toContain("app:tasks-updated");
});
