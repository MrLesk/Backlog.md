import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { symlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { Core } from "../core/backlog.ts";
import type { TaskDetail } from "../core/task-detail.ts";
import { FileSystem } from "../file-system/operations.ts";
import { serializeTask } from "../markdown/serializer.ts";
import { BacklogServer } from "../server/index.ts";
import type { Task } from "../types/index.ts";
import { createUniqueTestDir, retry, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;
let core: Core;
let server: BacklogServer | null = null;
let serverPort = 0;

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await fetch(`http://127.0.0.1:${serverPort}${path}`, init);
}

async function put(path: string, body: unknown): Promise<Response> {
	return await request(path, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("BacklogServer draft task endpoints", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("server-drafts");
		const filesystem = new FileSystem(TEST_DIR);
		await filesystem.ensureBacklogStructure();
		await filesystem.saveConfig({
			projectName: "Server Drafts",
			statuses: ["To Do", "In Progress", "Done"],
			labels: [],
			dateFormat: "YYYY-MM-DD",
			remoteOperations: false,
			autoCommit: false,
		});

		core = new Core(TEST_DIR);

		server = new BacklogServer(TEST_DIR);
		await server.start(0, false);
		const port = server.getPort();
		expect(port).not.toBeNull();
		serverPort = port ?? 0;

		await retry(async () => {
			const response = await request("/api/drafts");
			expect(response.status).toBe(200);
		});
	});

	afterEach(async () => {
		if (server) {
			await server.stop();
			server = null;
		}
		await safeCleanup(TEST_DIR);
	});

	it("archives a draft through its own lifecycle", async () => {
		const { task } = await core.createTaskFromInput({ title: "Archive from browser", status: "Draft" });
		const stored = await core.filesystem.loadDraft(task.id);
		if (!stored?.filePath) throw new Error("Expected the record file");
		const before = await Bun.file(stored.filePath).text();

		const response = await request(`/api/tasks/${task.id}/archive`, { method: "POST" });

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ success: true });
		expect(await Bun.file(stored.filePath).exists()).toBe(false);
		expect(await Bun.file(join(TEST_DIR, "backlog", "archive", "drafts", basename(stored.filePath))).text()).toBe(
			before,
		);
		const list = (await (await request("/api/drafts")).json()) as Task[];
		expect(list.some((record) => record.id === task.id)).toBe(false);
	});

	it.each(["file", "symlink"])("leaves an existing archive %s and the source draft unchanged", async (kind) => {
		const { task } = await core.createTaskFromInput({ title: "Archive collision", status: "Draft" });
		const draft = await core.filesystem.loadDraft(task.id);
		if (!draft?.filePath) throw new Error("Expected the draft file");
		const before = await Bun.file(draft.filePath).text();
		const archivePath = join(TEST_DIR, "backlog", "archive", "drafts", basename(draft.filePath));
		const existingPath = kind === "symlink" ? join(TEST_DIR, "outside-archive.md") : archivePath;
		await Bun.write(existingPath, "Keep this content");
		if (kind === "symlink") await symlink(existingPath, archivePath);

		const response = await request(`/api/tasks/${task.id}/archive`, { method: "POST" });

		expect(response.ok).toBe(false);
		expect(await Bun.file(existingPath).text()).toBe("Keep this content");
		expect(await Bun.file(draft.filePath).text()).toBe(before);
	});

	it("reports 409 when archiving contends with a held draft lock", async () => {
		await core.createTaskFromInput({ title: "Contended archive", status: "Draft" });
		const reference = await core.filesystem.resolveDraftReference("DRAFT-1");
		if (!reference) throw new Error("Expected the draft reference");
		let release: () => void = () => {};
		let held: Promise<unknown> | undefined;
		try {
			await new Promise<void>((ready) => {
				held = core.filesystem.withDraftLock(reference, async () => {
					ready();
					await new Promise<void>((resolve) => {
						release = resolve;
					});
				});
			});
			const response = await request("/api/tasks/DRAFT-1/archive", { method: "POST" });
			expect(response.status).toBe(409);
			expect(((await response.json()) as { error: string }).error).toContain("being modified by another process");
			expect(await Bun.file(reference.filePath).exists()).toBe(true);
		} finally {
			release();
			await held;
		}
	});

	it("rejects multiline Definition of Done edits before removing checked items or changing notes", async () => {
		await core.createTaskFromInput({ title: "Keep me", status: "Draft", definitionOfDoneAdd: ["Checked"] });
		const url = "/api/tasks/DRAFT-1";
		expect((await put(url, { definitionOfDoneCheck: [1], implementationNotes: "Keep these notes" })).status).toBe(200);
		const before = await core.filesystem.loadDraft("DRAFT-1");
		expect(before?.definitionOfDoneItems?.[0]?.checked).toBe(true);
		for (const change of [{ definitionOfDoneAdd: ["a\nb"] }, { addDefinitionOfDone: [{ text: "invalid\r" }] }]) {
			const result = await put(url, { ...change, definitionOfDoneRemove: [1], implementationNotes: "Lost" });
			expect(result.status).toBe(400);
			expect(await core.filesystem.loadDraft("DRAFT-1")).toEqual(before);
		}
	});

	// Reporter flow from issue #915: create a draft, then edit it from the web Drafts page.
	it("saves an edit to the second draft instead of reporting it as a missing task", async () => {
		await core.createTaskFromInput({ title: "First draft", status: "Draft" });
		await core.createTaskFromInput({ title: "Second draft", status: "Draft" });

		const read = await request("/api/tasks/DRAFT-2");
		expect(read.status).toBe(200);
		expect(((await read.json()) as Task).title).toBe("Second draft");

		const saved = await put("/api/tasks/DRAFT-2", {
			title: "Second draft edited",
			description: "Edited from the drafts page",
			status: "Draft",
			acceptanceCriteriaItems: [{ text: "Draft edits persist", checked: false }],
		});
		expect(saved.status).toBe(200);
		const updated = (await saved.json()) as Task;
		expect(updated.id).toBe("DRAFT-2");
		expect(updated.title).toBe("Second draft edited");
		expect(updated.status).toBe("Draft");

		const stored = await core.filesystem.loadDraft("DRAFT-2");
		expect(stored?.title).toBe("Second draft edited");
		expect(stored?.description).toContain("Edited from the drafts page");
		expect(stored?.acceptanceCriteriaItems?.[0]?.text).toBe("Draft edits persist");

		// The edit must not move the draft into the task folder.
		expect(await core.filesystem.loadTask("DRAFT-2")).toBeNull();
		const drafts = (await (await request("/api/drafts")).json()) as Task[];
		expect(drafts.map((draft) => draft.title)).toEqual(["First draft", "Second draft edited"]);
	});

	it("promotes a draft when the request sets a configured status", async () => {
		await core.createTaskFromInput({ title: "Promote me", status: "Draft" });

		const response = await put("/api/tasks/DRAFT-1", { title: "Promote me", status: "To Do" });
		expect(response.status).toBe(200);
		const promoted = (await response.json()) as Task;
		expect(promoted.id).toBe("TASK-1");
		expect(promoted.status).toBe("To Do");

		expect(await core.filesystem.loadDraft("DRAFT-1")).toBeNull();
		expect((await request("/api/tasks/TASK-1")).status).toBe(200);
	});

	it("reports the changed records for both move buttons and status edits", async () => {
		await core.createTaskFromInput({ title: "Work" });
		await core.createTaskFromInput({ title: "Waiter", dependencies: ["TASK-1"] });
		const post = async (path: string) => (await request(path, { method: "POST" })).json();
		const report = (newId: string) => ({ newId, cleanedRecordIds: ["TASK-2"], notCleaned: [] });
		expect(await post("/api/tasks/TASK-1/demote")).toMatchObject(report("DRAFT-1"));
		expect(await post("/api/drafts/DRAFT-1/promote")).toMatchObject(report("TASK-3"));
		expect(await (await put("/api/tasks/TASK-3", { status: "Draft" })).json()).toMatchObject({
			linkChanges: report("DRAFT-1"),
		});
		expect(await (await put("/api/tasks/DRAFT-1", { status: "To Do" })).json()).toMatchObject({
			linkChanges: report("TASK-3"),
		});
		expect((await core.filesystem.loadTask("TASK-2"))?.dependencies).toEqual(["TASK-3"]);
	});

	it("reports 409 when promotion contends with a held draft lock", async () => {
		await core.createTaskFromInput({ title: "Contended promotion", status: "Draft" });
		const reference = await core.filesystem.resolveDraftReference("DRAFT-1");
		if (!reference) throw new Error("expected draft reference");

		let release: () => void = () => {};
		try {
			const held = new Promise<void>((resolveHeld) => {
				void core.filesystem.withDraftLock(reference, async () => {
					resolveHeld();
					await new Promise<void>((resolveRelease) => {
						release = resolveRelease;
					});
				});
			});
			await held;

			const response = await request("/api/drafts/DRAFT-1/promote", { method: "POST" });
			expect(response.status).toBe(409);
			const body = (await response.json()) as { error: string };
			expect(body.error).toContain("being modified by another process");
			expect((await core.filesystem.loadDraft("DRAFT-1"))?.title).toBe("Contended promotion");
		} finally {
			release();
		}
	});

	it("reports 409 when a status-promotion edit contends with a held draft lock", async () => {
		await core.createTaskFromInput({ title: "Contended status promotion", status: "Draft" });
		const reference = await core.filesystem.resolveDraftReference("DRAFT-1");
		if (!reference) throw new Error("expected draft reference");

		let release: () => void = () => {};
		try {
			const held = new Promise<void>((resolveHeld) => {
				void core.filesystem.withDraftLock(reference, async () => {
					resolveHeld();
					await new Promise<void>((resolveRelease) => {
						release = resolveRelease;
					});
				});
			});
			await held;

			const response = await put("/api/tasks/DRAFT-1", { status: "To Do" });
			expect(response.status).toBe(409);
			const body = (await response.json()) as { error: string };
			expect(body.error).toContain("being modified by another process");

			expect((await core.filesystem.loadDraft("DRAFT-1"))?.status).toBe("Draft");
			expect((await request("/api/tasks/TASK-1")).status).toBe(404);

			release();
			const retried = await put("/api/tasks/DRAFT-1", { status: "To Do" });
			expect(retried.status).toBe(200);
		} finally {
			release();
		}
	});

	it("keeps a prefix-less id pointing at the task with that number", async () => {
		await core.createTaskFromInput({ title: "Real task one", status: "To Do" });
		await core.createTaskFromInput({ title: "Only draft", status: "Draft" });

		const read = await request("/api/tasks/1");
		expect(read.status).toBe(200);
		expect(((await read.json()) as Task).id).toBe("TASK-1");

		const response = await put("/api/tasks/1", { title: "Real task one edited" });
		expect(response.status).toBe(200);
		expect(((await response.json()) as Task).id).toBe("TASK-1");
		expect((await core.filesystem.loadDraft("DRAFT-1"))?.title).toBe("Only draft");
	});

	it("fails closed on duplicate numeric draft identities instead of mutating an arbitrary match", async () => {
		await core.createTaskFromInput({ title: "Alpha one", status: "Draft" });
		const draftsDir = await core.filesystem.getDraftsDir();
		const twinPath = join(draftsDir, "draft-001 - Alpha two.md");
		await Bun.write(
			twinPath,
			serializeTask({
				id: "DRAFT-001",
				title: "Alpha two",
				status: "Draft",
				assignee: [],
				createdDate: "2026-08-24 10:00",
				labels: [],
				dependencies: [],
			}),
		);

		const read = await request("/api/tasks/DRAFT-1");
		expect(read.status).toBe(409);
		const readBody = (await read.json()) as { error: string };
		expect(readBody.error).toContain("is ambiguous");
		expect(readBody.error).toContain("draft-1 - Alpha-one.md");
		expect(readBody.error).toContain("draft-001 - Alpha two.md");

		const edit = await put("/api/tasks/DRAFT-1", { title: "Hijacked" });
		expect(edit.status).toBe(409);
		expect(((await edit.json()) as { error: string }).error).toContain("is ambiguous");
		const archive = await request("/api/tasks/DRAFT-1/archive", { method: "POST" });
		expect(archive.status).toBe(409);
		expect(((await archive.json()) as { error: string }).error).toContain("is ambiguous");

		expect(await Bun.file(join(draftsDir, "draft-1 - Alpha-one.md")).text()).toContain("Alpha one");
		expect(await Bun.file(twinPath).text()).toContain("Alpha two");

		// The promote endpoint surfaces the same conflict instead of moving either file.
		const promote = await request("/api/drafts/DRAFT-001/promote", { method: "POST" });
		expect(promote.status).toBe(409);
		expect(((await promote.json()) as { error: string }).error).toContain("is ambiguous");
		expect(await Bun.file(join(draftsDir, "draft-1 - Alpha-one.md")).exists()).toBe(true);
		expect(await Bun.file(twinPath).exists()).toBe(true);
	});

	it("reports an unknown draft id as missing", async () => {
		const read = await request("/api/tasks/DRAFT-9");
		expect(read.status).toBe(404);

		const write = await put("/api/tasks/DRAFT-9", { title: "Nope" });
		expect(write.status).toBe(400);
		expect((await request("/api/tasks/DRAFT-9/archive", { method: "POST" })).status).toBe(404);
	});

	it("exposes TaskCapabilities, resolvedQuestions view-models, and task/draft restore and delete endpoints", async () => {
		const { task: upstream } = await core.createTaskFromInput({ title: "Upstream task", status: "To Do" });
		const { task: dependent } = await core.createTaskFromInput({
			title: "Dependent task",
			status: "To Do",
			dependencies: [upstream.id],
		});
		await core.updateTaskFromInput(upstream.id, {
			askQuestion: { body: "Which protocol?" },
		});
		await core.updateTaskFromInput(upstream.id, {
			answerQuestion: { index: 1, body: "Use HTTP JSON." },
		});
		const promotedDecision = await core.promoteTaskAnswer(upstream.id, 1, {
			title: "Use HTTP JSON",
			decision: "Use HTTP JSON.",
		});

		const activeDetail = (await (await request(`/api/tasks/${upstream.id}`)).json()) as TaskDetail;
		expect(activeDetail.capabilities).toEqual({
			canEdit: true,
			canChangeProperties: true,
			canPromote: false,
			canDemote: true,
			canArchive: true,
			canRestore: false,
			canDelete: false,
		});
		expect(activeDetail.resolvedQuestions).toEqual([
			{
				index: 1,
				status: "promoted",
				canAnswer: false,
				canPromote: false,
				linkedDecision: {
					id: promotedDecision.id,
					title: "Use HTTP JSON",
					status: "proposed",
					archived: false,
				},
			},
		]);

		// Archive, inspect archived capabilities, restore, re-archive, and delete (cleaning dependent task links).
		expect((await request(`/api/tasks/${upstream.id}/archive`, { method: "POST" })).status).toBe(200);
		const archivedDetail = (await (await request(`/api/tasks/${upstream.id}`)).json()) as TaskDetail;
		expect(archivedDetail.capabilities.readOnlyReason).toBe("archived");
		expect(archivedDetail.capabilities.canRestore).toBe(true);
		expect(archivedDetail.capabilities.canDelete).toBe(true);

		expect((await request(`/api/tasks/${upstream.id}/restore`, { method: "POST" })).status).toBe(200);
		expect((await core.filesystem.loadTask(upstream.id))?.title).toBe("Upstream task");

		expect((await request(`/api/tasks/${upstream.id}/archive`, { method: "POST" })).status).toBe(200);
		const deleteTaskResponse = await request(`/api/tasks/${upstream.id}/delete`, { method: "POST" });
		expect(deleteTaskResponse.status).toBe(200);
		expect((await deleteTaskResponse.json()) as { cleanedRecordIds: string[] }).toMatchObject({
			cleanedRecordIds: [dependent.id],
		});

		// Draft archive, list?archived=true, restore, and delete via HTTP
		const { task: createdDraft } = await core.createTaskFromInput({ title: "Archivable draft", status: "Draft" });
		expect((await request(`/api/tasks/${createdDraft.id}/archive`, { method: "POST" })).status).toBe(200);

		const archivedDrafts = (await (await request("/api/drafts?archived=true")).json()) as Task[];
		expect(archivedDrafts.map((item) => item.id)).toEqual([createdDraft.id]);

		const archivedDraftDetail = (await (await request(`/api/tasks/${createdDraft.id}`)).json()) as TaskDetail;
		expect(archivedDraftDetail.capabilities.readOnlyReason).toBe("archived");
		expect(archivedDraftDetail.capabilities.canRestore).toBe(true);

		expect((await request(`/api/drafts/${createdDraft.id}/restore`, { method: "POST" })).status).toBe(200);
		expect((await (await request("/api/drafts")).json()) as Task[]).toHaveLength(1);

		await core.updateTaskFromInput(dependent.id, { addDependencies: [createdDraft.id] });
		expect((await request(`/api/tasks/${createdDraft.id}/archive`, { method: "POST" })).status).toBe(200);
		const deleteDraftResponse = await request(`/api/drafts/${createdDraft.id}/delete`, { method: "POST" });
		expect(deleteDraftResponse.status).toBe(200);
		expect((await deleteDraftResponse.json()) as { cleanedRecordIds: string[] }).toMatchObject({
			cleanedRecordIds: [dependent.id],
		});
		expect((await (await request("/api/drafts?archived=true")).json()) as Task[]).toHaveLength(0);
		expect((await core.filesystem.loadTask(dependent.id))?.dependencies).toEqual([]);
	});
});
