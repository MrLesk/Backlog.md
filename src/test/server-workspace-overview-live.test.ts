import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { WorkspaceProjectData } from "../core/workspace.ts";
import { BacklogServer } from "../server/index.ts";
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
	appBacklog = join(root, "app", "backlog");
	libRoot = join(root, "lib");
	await mkdir(appBacklog, { recursive: true });
	await mkdir(libRoot);
	await writeFile(join(appBacklog, "config.yml"), appConfig);
	await writeFile(join(libRoot, "backlog.config.yml"), libConfig);
	server = new BacklogServer([
		{ id: "app", path: join(root, "app") },
		{ id: "lib", path: libRoot },
	]);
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
	expect(await readdir(libRoot)).toEqual(["backlog.config.yml"]);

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
