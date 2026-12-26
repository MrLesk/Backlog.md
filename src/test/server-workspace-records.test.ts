import { afterEach, beforeEach, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { copyFile, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { openWorkspaceRecords } from "../core/workspace-records.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { BacklogServer } from "../server/index.ts";
import { projectIdFromPath, projectPageBase } from "../web/lib/workspace.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let root: string;
let workspaceDir: string;
let file: string;
let origin: string;
let server: BacklogServer;
let standalone: BacklogServer | undefined;
let project: Core;

beforeEach(async () => {
	root = await createTestDirOutsideRepository("workspace-record-web");
	const checkout = join(root, "api");
	workspaceDir = join(root, "team");
	file = join(workspaceDir, "backlog.config.yml");
	await Promise.all([mkdir(workspaceDir), mkdir(checkout)]);
	await writeFile(file, "backlog_directory: records\nprojects:\n  - ../api\n");
	project = new Core(checkout);
	await initializeFilesystemTestProject(project, "API");
	server = new BacklogServer({ root: workspaceDir, file, projects: await readWorkspaceProjects(workspaceDir) });
	await server.start(0, false);
	origin = `http://127.0.0.1:${server.getPort()}`;
});

afterEach(async () => {
	await Promise.all([server?.stop(), standalone?.stop()]);
	standalone = undefined;
	project?.disposeSearchService();
	project?.disposeContentStore();
	await safeCleanup(root);
});

function post(path: string, value?: unknown) {
	return fetch(origin + path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(value),
	});
}

it("updates project routes and removes stale write targets when workspace membership changes", async () => {
	const path = join(root, "peer");
	await mkdir(path);
	const peer = new Core(path);
	await initializeFilesystemTestProject(peer, "Peer");
	await peer.createTaskFromInput({ title: "Peer task" });
	const membership = async () =>
		(await (await fetch(`${origin}/api/workspace`)).json()).projects.map((entry: { id: string }) => entry.id);
	try {
		await writeFile(file, "backlog_directory: records\nprojects:\n  - ../api\n  - ../peer\n");
		expect(await membership()).toEqual(["api", "peer"]);
		const response = await fetch(`${origin}/projects/peer/api/task/TASK-1`);
		expect(response.status).toBe(200);
		expect((await response.json()).title).toBe("Peer task");
		await writeFile(file, "backlog_directory: records\nprojects:\n  - ../api\n");
		const stale = await fetch(`${origin}/projects/peer/api/tasks/TASK-1`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ status: "Done" }),
		});
		expect(stale.ok).toBe(false);
		expect(await membership()).toEqual(["api"]);
		expect((await fetch(`${origin}/projects/peer/api/tasks`)).status).toBe(404);
		expect((await peer.fs.loadTask("TASK-1"))?.status).toBe("To Do");
	} finally {
		peer.disposeContentStore();
	}
});

it("serves a parent project's workspace page when the browser reloads it", async () => {
	const servicePath = join(root, "api", "service");
	await mkdir(servicePath);
	const service = new Core(servicePath);
	await initializeFilesystemTestProject(service, "Service");
	try {
		const config = await project.filesystem.loadConfig();
		if (!config) throw new Error("Expected the fixture config");
		await project.filesystem.saveConfig({ ...config, projects: ["./service"] });
		const workspace = await (await fetch(`${origin}/api/workspace`)).json();
		expect(workspace.projects.find((entry: { id: string }) => entry.id === "api")?.isSuperproject).toBe(true);

		const page = await fetch(`${origin}${projectPageBase("api")}/decisions/decision-1`, { redirect: "manual" });
		expect(page.status).toBe(200);
		expect(page.headers.get("content-type")).toContain("text/html");
	} finally {
		service.disposeContentStore();
	}
});

it("opens a root task without confusing it with the same task ID in a child", async () => {
	const workspace = new Core(workspaceDir);
	const { task } = await workspace.createTaskFromInput({ title: "Coordinate launch" });
	const child = await project.createTaskFromInput({ title: "Publish API" });
	expect(task.id).toBe(child.task.id);

	const base = projectPageBase(".");
	const page = new URL(`${base}/tasks/${task.id}`, origin);
	expect((await fetch(page)).ok).toBe(true);
	expect(projectIdFromPath(page.pathname)).toBe(".");
	expect((await post(`${base}/api/open`)).ok).toBe(true);
	const detail = await fetch(`${origin}${base}/api/tasks/${task.id}`);
	expect(await detail.json()).toMatchObject({ title: "Coordinate launch" });
	const childDetail = await fetch(`${origin}/projects/api/api/tasks/${task.id}`);
	expect(await childDetail.json()).toMatchObject({ title: "Publish API" });
});

it("reads and edits superproject records separately and moves only the selected project's decision", async () => {
	const source = await project.createDecisionFromInput({
		title: "API convention",
		decision: "Keep the original outcome",
	});
	const shared = await (await post("/workspace/api/decisions", { title: "Workspace convention" })).json();
	expect(source.id).toBe(shared.id);
	const doc = await (await post("/workspace/api/docs", { title: "Team guide", content: "Original" })).json();
	expect(
		(
			await fetch(`${origin}/workspace/api/docs/${doc.id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ content: "Updated" }),
			})
		).ok,
	).toBe(true);
	expect(await (await fetch(`${origin}/workspace/api/docs/${doc.id}`)).json()).toMatchObject({ rawContent: "Updated" });
	expect(await project.getDocument(doc.id)).toBeNull();
	const result = await post(`/projects/api/api/decisions/${source.id}/move-to-workspace`);
	expect(result.status).toBe(200);
	const moved = await result.json();
	expect(moved.id).not.toBe(shared.id);
	expect(await project.getDecision(source.id)).toBeNull();
	const index = await (await fetch(`${origin}/workspace/api/record-index`)).json();
	expect(index.decisions.map((record: { title: string }) => record.title).sort()).toEqual([
		"API convention",
		"Workspace convention",
	]);
	expect(await (await fetch(`${origin}/workspace/api/decisions/${moved.id}`)).json()).toMatchObject({
		decision: "Keep the original outcome",
	});
	standalone = new BacklogServer(project.filesystem.rootDir);
	await standalone.start(0, false);
	const direct = `http://127.0.0.1:${standalone.getPort()}`;
	expect((await fetch(`${direct}/workspace/api/record-index`)).status).toBe(404);
	expect((await fetch(`${direct}/api/decisions/${moved.id}/move-to-workspace`, { method: "POST" })).status).toBe(404);
	expect((await fetch(`${origin}/workspace/api/tasks`)).ok).toBe(false);
});

it("refuses to move records of a project whose name in links belongs to a missing one", async () => {
	await writeFile(file, "backlog_directory: records\nprojects:\n  - ../gone/api\n  - ../api\n");
	await project.createDocumentFromInput({ title: "API guide", content: "Only here" });
	await project.createDecisionFromInput({ title: "API rule" });
	await post("/workspace/api/docs", { title: "Shared guide", content: "For all projects" });
	await post("/workspace/api/decisions", { title: "Shared rule" });

	const refused = await Promise.all([
		post("/projects/api/api/docs/doc-1/move-to-workspace"),
		post("/projects/api/api/decisions/decision-1/move-to-workspace"),
		post("/workspace/api/docs/doc-1/demote", { projectId: "api" }),
		post("/workspace/api/decisions/decision-1/demote", { projectId: "api" }),
	]);

	for (const response of refused) {
		expect(response.status).toBe(409);
		expect((await response.json()).error).toContain('The name "api" belongs to ../gone/api, which cannot be read.');
	}
});

async function promoteAnswer(core: Core) {
	const { task } = await core.createTaskFromInput({ title: "Shipping dates" });
	const local = { includeCrossBranch: false };
	await core.updateTaskFromInput(task.id, { askQuestion: { author: "@agent", body: "Which timezone?" } }, false, local);
	await core.updateTaskFromInput(
		task.id,
		{ answerQuestion: { index: 1, author: "@alex", body: "Use UTC." } },
		false,
		local,
	);
	return await core.promoteTaskAnswer(task.id, 1, {}, false, local);
}

it("validates a moved decision's question in its original project and original decision namespace", async () => {
	const peerPath = join(root, "peer");
	await mkdir(peerPath);
	const peer = new Core(peerPath);
	await initializeFilesystemTestProject(peer, "Peer");
	await writeFile(file, "backlog_directory: records\nprojects:\n  - ../api\n  - ../peer\n");

	const source = await promoteAnswer(project);
	const decoy = await promoteAnswer(peer);
	expect(decoy.id).toBe(source.id);
	expect(decoy.sourceQuestion).toEqual(source.sourceQuestion);
	const shared = await (await post("/workspace/api/decisions", { title: "Existing workspace decision" })).json();
	expect(shared.id).toBe(source.id);
	const moved = await (await post(`/projects/api/api/decisions/${source.id}/move-to-workspace`)).json();
	expect(moved.id).not.toBe(source.id);
	const read = async () => {
		const response = await fetch(`${origin}/workspace/api/decisions/${moved.id}`);
		expect(response.status).toBe(200);
		return await response.json();
	};
	expect(await read()).toMatchObject({
		sourceQuestion: source.sourceQuestion,
		sourceProject: "api",
		sourceDecisionId: source.id,
	});
	if (!source.sourceQuestion) throw new Error("Missing promoted question.");
	const plain = await $`bun ${getTestCliPath()} decision view ${moved.id} --plain`.cwd(workspaceDir).text();
	expect(plain).toContain(`Source question: api/${source.sourceQuestion.taskId}#q1`);

	const task = await project.filesystem.loadTask(source.sourceQuestion.taskId);
	if (!task?.filePath || !task.questions?.[0]) throw new Error("Missing source question in test project.");
	const duplicate = join(project.filesystem.tasksDir, `${task.id.toLowerCase()} - Duplicate.md`);
	await copyFile(task.filePath, duplicate);
	expect((await read()).sourceQuestion).toBeUndefined();
	await unlink(duplicate);
	await project.filesystem.saveTask({ ...task, questions: [{ ...task.questions[0], decisionId: moved.id }] });
	expect((await read()).sourceQuestion).toBeUndefined();

	const current = await project.filesystem.loadTask(task.id);
	if (!current) throw new Error("Missing source task");
	await project.filesystem.saveTask({ ...current, questions: task.questions });
	expect((await read()).sourceQuestion).toEqual(source.sourceQuestion);
	// Now `api` in the decision means the missing project, not the later one with the same folder name.
	await writeFile(file, "backlog_directory: records\nprojects:\n  - ../gone/api\n  - ../api\n  - ../peer\n");
	expect((await read()).sourceQuestion).toBeUndefined();
	await writeFile(file, "backlog_directory: records\nprojects:\n  - ../peer\n");
	expect((await read()).sourceQuestion).toBeUndefined();
	const stored = await (await openWorkspaceRecords(workspaceDir)).getDecision(moved.id);
	expect(stored?.sourceQuestion).toEqual(source.sourceQuestion);
});

it("serves shared docs and decisions for an intermediate superproject without creating task folders", async () => {
	await server.stop();
	const domainDir = join(root, "domain");
	await mkdir(join(domainDir, "backlog"), { recursive: true });
	await writeFile(
		join(domainDir, "backlog", "config.yml"),
		"project_name: Domain\nfilesystem_only: true\nprojects:\n  - ../api\n",
	);
	await writeFile(file, "backlog_directory: records\nprojects:\n  - ../domain\n");
	server = new BacklogServer({ root: workspaceDir, file, projects: await readWorkspaceProjects(workspaceDir) });
	await server.start(0, false);
	origin = `http://127.0.0.1:${server.getPort()}`;

	const createdDoc = await post("/projects/domain/api/docs", {
		title: "Domain Charter",
		content: "Scoped to domain.",
	});
	expect(createdDoc.status).toBe(201);
	const indexResponse = await fetch(`${origin}/projects/domain/api/record-index`);
	expect(indexResponse.status).toBe(200);
	const index = await indexResponse.json();
	expect(index.docs.map((doc: { title: string }) => doc.title)).toEqual(["Domain Charter"]);
	expect(existsSync(join(domainDir, "backlog", "tasks"))).toBe(false);
	expect(existsSync(join(domainDir, "backlog", "drafts"))).toBe(false);
});
