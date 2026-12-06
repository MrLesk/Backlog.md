import { afterEach, beforeEach, expect, it } from "bun:test";
import { copyFile, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { openWorkspaceRecords, promoteWorkspaceDecision } from "../core/workspace-records.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { BacklogServer } from "../server/index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let root: string;
let file: string;
let origin: string;
let server: BacklogServer;
let standalone: BacklogServer | undefined;
let project: Core;

beforeEach(async () => {
	root = await createTestDirOutsideRepository("workspace-record-web");
	const checkout = join(root, "api");
	const workspace = join(root, "team");
	file = join(workspace, "workspace.yml");
	await Promise.all([mkdir(workspace), mkdir(checkout)]);
	await writeFile(file, "backlog_directory: records\nprojects:\n  api: {path: ../api}\n");
	project = new Core(checkout);
	await initializeFilesystemTestProject(project, "API");
	server = new BacklogServer({ file, projects: await readWorkspaceProjects(file) });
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
it("reads and edits workspace records separately and moves only the selected project's decision", async () => {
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
	const peerEntry = "  peer: {path: ../peer}\n";
	await writeFile(file, `backlog_directory: records\nprojects:\n  api: {path: ../api}\n${peerEntry}`);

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
	const plain = await $`bun ${getTestCliPath()} workspace decision view ${moved.id} --file ${file} --plain`.text();
	expect(plain).toContain(`Source question: api/${source.sourceQuestion.taskId}#q1`);

	const task = await project.filesystem.loadTask(source.sourceQuestion.taskId);
	if (!task?.filePath || !task.questions?.[0]) throw new Error("Missing source question in test project.");
	const duplicate = join(project.filesystem.tasksDir, `${task.id.toLowerCase()} - Duplicate.md`);
	await copyFile(task.filePath, duplicate);
	expect((await read()).sourceQuestion).toBeUndefined();
	await unlink(duplicate);
	await project.filesystem.saveTask({ ...task, questions: [{ ...task.questions[0], decisionId: moved.id }] });
	expect((await read()).sourceQuestion).toBeUndefined();

	await project.filesystem.saveTask(task);
	expect((await read()).sourceQuestion).toEqual(source.sourceQuestion);
	await writeFile(file, `backlog_directory: records\nprojects:\n${peerEntry}`);
	expect((await read()).sourceQuestion).toBeUndefined();
	const stored = await (await openWorkspaceRecords(file)).getDecision(moved.id);
	expect(stored?.sourceQuestion).toEqual(source.sourceQuestion);
});

it("never opens a replacement question even after both project IDs were reused and moved again", async () => {
	const first = await promoteAnswer(project);
	const moved = await promoteWorkspaceDecision(file, "api", first.id);
	if (!first.sourceQuestion) throw new Error("Missing promoted question.");
	const originalTaskId = first.sourceQuestion.taskId;
	const cli = getTestCliPath();
	const sourceShown = async (manifest: string, id: string) => {
		const view = await $`bun ${cli} workspace decision view ${id} --file ${manifest} --json`.json();
		return view.decision.sourceQuestion;
	};
	const owner = await openWorkspaceRecords(file);
	await owner.updateDecisionFromInput(moved.id, { title: "Revised workspace title" });
	await project.updateTaskFromInput(originalTaskId, { title: "New task title" }, false, { includeCrossBranch: false });
	expect(await sourceShown(file, moved.id)).toEqual(first.sourceQuestion);

	await project.archiveTask(originalTaskId, false, { includeCrossBranch: false });
	await project.deleteTask(originalTaskId, false, { includeCrossBranch: false });
	const replacement = await promoteAnswer(project);
	expect(replacement.id).toBe(first.id);
	expect(replacement.sourceQuestion).toEqual(first.sourceQuestion);
	expect(await sourceShown(file, moved.id)).toBeUndefined();

	const other = join(root, "other.yml");
	await writeFile(other, "backlog_directory: shared-records\nprojects:\n  api: {path: api}\n");
	const second = await promoteWorkspaceDecision(other, "api", replacement.id);
	expect(await sourceShown(other, second.id)).toEqual(replacement.sourceQuestion);
	expect(await sourceShown(file, moved.id)).toBeUndefined();
});

it("keeps an untagged project question readable and its unverified origin in the moved file", async () => {
	const decision = await promoteAnswer(project);
	const source = decision.sourceQuestion;
	if (!source) throw new Error("Missing promoted question.");
	const task = await project.filesystem.loadTask(source.taskId);
	if (!task?.questions?.[0]) throw new Error("Missing task question.");
	// Simulate the documented two-way link in files which predate promotion IDs.
	await project.filesystem.saveTask({ ...task, questions: [{ ...task.questions[0], promotionId: undefined }] });
	const path = project.filesystem.contentRecordFilePath("decision", decision);
	const original = await Bun.file(path).text();
	await writeFile(path, original.replace(/^answer_promotion: .+\r?\n/m, ""));

	expect((await project.getDecisionForView(decision.id))?.sourceQuestion).toEqual(source);
	expect((await project.promoteTaskAnswer(task.id, 1)).id).toBe(decision.id);
	const moved = await promoteWorkspaceDecision(file, "api", decision.id);
	const workspace = await openWorkspaceRecords(file);
	expect((await workspace.getDecision(moved.id))?.sourceQuestion).toEqual(source);
	expect((await workspace.getDecisionForView(moved.id))?.sourceQuestion).toBeUndefined();
});
