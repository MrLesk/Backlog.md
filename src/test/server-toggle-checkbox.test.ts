import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import { taskRevision } from "../core/task-fields.ts";
import { BacklogServer } from "../server/index.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let root: string;
let core: Core;
let server: BacklogServer;
let origin: string;

beforeEach(async () => {
	root = await createTestDirOutsideRepository("server-toggle-checkbox");
	await mkdir(root, { recursive: true });
	core = new Core(root);
	await initializeFilesystemTestProject(core, "Toggle Checkboxes");
	server = new BacklogServer(root);
	await server.start(0, false);
	origin = `http://127.0.0.1:${server.getPort()}`;
});

afterEach(async () => {
	await server?.stop();
	core?.disposeSearchService();
	core?.disposeContentStore();
	await safeCleanup(root);
});

async function postJson(path: string, body: unknown) {
	return fetch(`${origin}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("atomic Markdown checkbox toggle endpoints", () => {
	it("toggles task fields atomically, advances revision, and refuses stale revisions", async () => {
		const created = await core.createTaskFromInput({
			title: "Checklist task",
			description: "- [ ] First\n- [ ] Second",
			implementationPlan: "- [ ] Step one",
			implementationNotes: "<!-- note -->\n- [ ] Note item",
			finalSummary: "- [x] Done item",
		});

		const initialRev = taskRevision(created.task);
		const res1 = await postJson(`/api/tasks/${created.task.id}/toggle-checkbox`, {
			field: "implementationPlan",
			index: 0,
			checked: true,
			expectedRevision: initialRev,
		});
		expect(res1.status).toBe(200);
		const updated1 = await res1.json();
		expect(updated1.implementationPlan).toBe("- [x] Step one");
		expect(updated1.revision).not.toBe(initialRev);

		// Old revision must be rejected without modifying the file.
		const stale = await postJson(`/api/tasks/${created.task.id}/toggle-checkbox`, {
			field: "description",
			index: 0,
			checked: true,
			expectedRevision: initialRev,
		});
		expect(stale.status).toBe(409);

		// Subsequent toggle with latest revision succeeds and keeps HTML comment intact.
		const res2 = await postJson(`/api/tasks/${created.task.id}/toggle-checkbox`, {
			field: "implementationNotes",
			index: 0,
			checked: true,
			expectedRevision: updated1.revision,
		});
		expect(res2.status).toBe(200);
		const updated2 = await res2.json();
		expect(updated2.implementationNotes).toBe("<!-- note -->\n- [x] Note item");
	});

	it("toggles draft checkboxes and rejects invalid fields or indices", async () => {
		const draft = await core.createTaskFromInput({
			title: "Checklist draft",
			status: "Draft",
			description: "- [ ] Draft step",
		});
		const draftRev = taskRevision(draft.task);

		const badField = await postJson(`/api/tasks/${draft.task.id}/toggle-checkbox`, {
			field: "title",
			index: 0,
			checked: true,
			expectedRevision: draftRev,
		});
		expect(badField.status).toBe(400);

		const ok = await postJson(`/api/tasks/${draft.task.id}/toggle-checkbox`, {
			field: "description",
			index: 0,
			checked: true,
			expectedRevision: draftRev,
		});
		expect(ok.status).toBe(200);
		const updated = await ok.json();
		expect(updated.description).toBe("- [x] Draft step");
		expect(updated.revision).not.toBe(draftRev);
	});

	it("toggles managed docs and plain doc files atomically with revision checks", async () => {
		const doc = await core.createDocumentFromInput({
			title: "Guide",
			content: "Intro\n\n- [ ] Managed A\n- [ ] Managed B",
		});
		const docRes = await postJson(`/api/docs/${doc.id}/toggle-checkbox`, {
			index: 1,
			checked: true,
			expectedRevision: doc.revision,
		});
		expect(docRes.status).toBe(200);
		const docUpdated = await docRes.json();
		expect(docUpdated.rawContent).toBe("Intro\n\n- [ ] Managed A\n- [x] Managed B");

		const docStale = await postJson(`/api/docs/${doc.id}/toggle-checkbox`, {
			index: 0,
			checked: true,
			expectedRevision: doc.revision,
		});
		expect(docStale.status).toBe(409);

		const plainPath = join(core.filesystem.docsDir, "notes.md");
		await writeFile(plainPath, "# Notes\n\n- [ ] Plain item\n", "utf8");
		const loaded = await core.getDocument("notes.md", "file");
		expect(loaded).not.toBeNull();
		const plainRes = await postJson(`/api/document-files/toggle-checkbox?path=${encodeURIComponent("notes.md")}`, {
			index: 0,
			checked: true,
			expectedRevision: loaded?.revision,
		});
		expect(plainRes.status).toBe(200);
		expect(await readFile(plainPath, "utf8")).toBe("---\ntitle: Notes\n---\n# Notes\n\n- [x] Plain item\n");
	});
});
