import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Core } from "../core/backlog.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { BacklogServer } from "../server/index.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let root: string;
let workspaceDir: string;
let apiDir: string;
let server: BacklogServer;
let origin: string;
let apiCore: Core;

beforeEach(async () => {
	root = await createTestDirOutsideRepository("server-records-2-0");
	workspaceDir = join(root, "workspace");
	apiDir = join(root, "api");
	await Promise.all([mkdir(workspaceDir, { recursive: true }), mkdir(apiDir, { recursive: true })]);
	await writeFile(join(workspaceDir, "backlog.config.yml"), "backlog_directory: records\nprojects:\n  - ../api\n");
	apiCore = new Core(apiDir);
	await initializeFilesystemTestProject(apiCore, "API Service");
	const projects = await readWorkspaceProjects(workspaceDir);
	server = new BacklogServer({
		root: workspaceDir,
		file: join(workspaceDir, "backlog.config.yml"),
		projects,
	});
	await server.start(0, false);
	origin = `http://127.0.0.1:${server.getPort()}`;
});

afterEach(async () => {
	await server?.stop();
	apiCore?.disposeSearchService();
	apiCore?.disposeContentStore();
	await safeCleanup(root);
});

async function jsonRequest(path: string, method: string, body?: unknown) {
	return await fetch(`${origin}${path}`, {
		method,
		...(body !== undefined
			? {
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}
			: {}),
	});
}

describe("Backlog 2.0 server records, assets, and workspace routes", () => {
	it("uploads, deduplicates, collision-suffixes, and sandboxes assets across project and workspace scopes", async () => {
		// The workspace has a configured records folder that does not exist until the first write.
		expect((await fetch(`${origin}/workspace/assets/diagram.svg`)).status).toBe(404);

		const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
		const form1 = new FormData();
		form1.append("file", new Blob([pngBytes], { type: "image/png" }), "architecture.png");
		const res1 = await fetch(`${origin}/projects/api/api/assets`, { method: "POST", body: form1 });
		expect(res1.status).toBe(201);
		const saved1 = await res1.json();
		expect(saved1).toMatchObject({
			filename: "architecture.png",
			relativePath: "assets/architecture.png",
			markdown: "![architecture](assets/architecture.png)",
			deduplicated: false,
		});

		// Same bytes deduplicate without renaming
		const formDup = new FormData();
		formDup.append("file", new Blob([pngBytes], { type: "image/png" }), "architecture.png");
		const savedDup = await (await fetch(`${origin}/projects/api/api/assets`, { method: "POST", body: formDup })).json();
		expect(savedDup.filename).toBe("architecture.png");
		expect(savedDup.deduplicated).toBe(true);

		// Different bytes under the same filename append a short content hash
		const otherBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9, 9, 9]);
		const formCollision = new FormData();
		formCollision.append("file", new Blob([otherBytes], { type: "image/png" }), "architecture.png");
		const savedCollision = await (
			await fetch(`${origin}/projects/api/api/assets`, { method: "POST", body: formCollision })
		).json();
		expect(savedCollision.filename).toMatch(/^architecture-[0-9a-f]{8}\.png$/);

		// Unsafe SVG with script is refused with 400
		const badSvgForm = new FormData();
		badSvgForm.append(
			"file",
			new Blob(["<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"], {
				type: "image/svg+xml",
			}),
			"xss.svg",
		);
		const badSvgRes = await fetch(`${origin}/workspace/api/assets`, { method: "POST", body: badSvgForm });
		expect(badSvgRes.status).toBe(400);

		// Safe SVG uploaded to /workspace/api/assets is served at /workspace/assets/* with CSP sandbox
		const safeSvgForm = new FormData();
		safeSvgForm.append(
			"file",
			new Blob(["<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><rect width='10' height='10'/></svg>"], {
				type: "image/svg+xml",
			}),
			"diagram.svg",
		);
		const safeSvgRes = await fetch(`${origin}/workspace/api/assets`, { method: "POST", body: safeSvgForm });
		expect(safeSvgRes.status).toBe(201);
		const servedSvg = await fetch(`${origin}/workspace/assets/diagram.svg`);
		expect(servedSvg.status).toBe(200);
		expect(servedSvg.headers.get("content-security-policy")).toBe("sandbox");
		expect(servedSvg.headers.get("x-content-type-options")).toBe("nosniff");
	});

	it("exposes document adopt, archive listing, restore, delete, backlinks, and workspace promote/demote with assets", async () => {
		await mkdir(join(apiDir, "backlog", "docs"), { recursive: true });
		await writeFile(join(apiDir, "backlog", "docs", "runbook.md"), "# Ops Runbook\n\n![Flow](assets/flow.png)\n");
		await mkdir(join(apiDir, "backlog", "assets"), { recursive: true });
		await writeFile(join(apiDir, "backlog", "assets", "flow.png"), new Uint8Array([1, 2, 3]));

		const adoptRes = await jsonRequest("/projects/api/api/document-files/adopt?path=runbook.md", "POST", {
			labels: ["guide"],
		});
		expect(adoptRes.status).toBe(200);
		const adopted = await adoptRes.json();
		expect(adopted.id).toBe("doc-1");
		expect(adopted.labels).toEqual(["guide"]);

		// Link a task mentioning doc-1 and verify backlinks + capabilities on GET /api/docs/doc-1
		const taskRes = await jsonRequest("/projects/api/api/tasks", "POST", {
			title: "Follow runbook",
			description: "Follow steps in doc-1 (`doc-999` in code ignored).",
		});
		expect(taskRes.status).toBe(201);

		const detail = await (await fetch(`${origin}/projects/api/api/docs/doc-1`)).json();
		expect(detail.capabilities).toMatchObject({ canEdit: true, canArchive: true, canRestore: false });
		expect(detail.referencedBy.tasks).toHaveLength(1);
		expect(detail.referencedBy.tasks[0]).toMatchObject({ title: "Follow runbook", relation: "mention" });

		// Archive, list ?archived=true, restore, then promote to workspace (moving exclusive flow.png) and demote back
		expect((await jsonRequest("/projects/api/api/docs/doc-1/archive", "POST")).status).toBe(200);
		const archivedList = await (await fetch(`${origin}/projects/api/api/docs?archived=true`)).json();
		expect(archivedList.map((d: { id: string }) => d.id)).toEqual(["doc-1"]);
		const archivedDetail = await (await fetch(`${origin}/projects/api/api/docs/doc-1`)).json();
		expect(archivedDetail.capabilities).toMatchObject({ canEdit: false, canRestore: true, canDelete: true });

		expect((await jsonRequest("/projects/api/api/docs/doc-1/restore", "POST")).status).toBe(200);

		const promoteRes = await jsonRequest("/projects/api/api/docs/doc-1/move-to-workspace", "POST");
		expect(promoteRes.status).toBe(200);
		const promoted = await promoteRes.json();
		expect(existsSync(join(apiDir, "backlog", "assets", "flow.png"))).toBe(false);
		expect(existsSync(join(workspaceDir, "records", "assets", "flow.png"))).toBe(true);

		// Workspace aggregated record-index?scope=all lists records with projectScope
		const allIndex = await (await fetch(`${origin}/workspace/api/record-index?scope=all`)).json();
		expect(
			allIndex.docs.some(
				(d: { id: string; projectScope?: { id: string } }) => d.id === promoted.id && d.projectScope?.id === ".",
			),
		).toBe(true);

		// Demote back to api project
		const demoteRes = await jsonRequest(`/workspace/api/docs/${promoted.id}/demote`, "POST", { projectId: "api" });
		expect(demoteRes.status).toBe(200);
		const demoted = await demoteRes.json();
		expect(demoted.projectId).toBe("api");
		expect(existsSync(join(apiDir, "backlog", "assets", "flow.png"))).toBe(true);

		// Archive and permanently delete
		expect((await jsonRequest(`/projects/api/api/docs/${demoted.document.id}/archive`, "POST")).status).toBe(200);
		expect((await jsonRequest(`/projects/api/api/docs/${demoted.document.id}/delete`, "POST")).status).toBe(200);
		expect((await fetch(`${origin}/projects/api/api/docs/${demoted.document.id}`)).status).toBe(404);
	});

	it("manages decision accept, supersede lineage, cycle refusal, archive/restore/delete, and task governing notices", async () => {
		const d1 = await (
			await jsonRequest("/projects/api/api/decisions", "POST", {
				title: "Use SQLite",
				decision: "Start with SQLite",
			})
		).json();
		expect(d1.status).toBe("proposed");

		const accepted = await (await jsonRequest(`/projects/api/api/decisions/${d1.id}/accept`, "POST")).json();
		expect(accepted.status).toBe("accepted");

		// Attach d1 as governing decision on a task
		const task = await (
			await jsonRequest("/projects/api/api/tasks", "POST", {
				title: "Implement persistence",
				decisions: [d1.id],
			})
		).json();

		// Supersede d1 -> d2, then d2 -> d3 (multi-hop lineage)
		const sup1 = await (
			await jsonRequest(`/projects/api/api/decisions/${d1.id}/supersede`, "POST", {
				title: "Use Postgres",
				decision: "Move to Postgres",
			})
		).json();
		expect(sup1.createdSuccessor).toBe(true);
		const d2 = sup1.successor;

		const sup2 = await (
			await jsonRequest(`/projects/api/api/decisions/${d2.id}/supersede`, "POST", {
				title: "Use Managed Postgres",
				decision: "Use Cloud SQL",
			})
		).json();
		const d3 = sup2.successor;

		// Cycle refusal: d3 cannot be superseded by d1
		const cycleRes = await jsonRequest(`/projects/api/api/decisions/${d3.id}/supersede`, "POST", {
			existingId: d1.id,
		});
		expect(cycleRes.status).toBe(400);

		const d1Detail = await (await fetch(`${origin}/projects/api/api/decisions/${d1.id}`)).json();
		expect(d1Detail.lineage.supersededBy.id).toBe(d2.id);
		expect(d1Detail.lineage.activeSuccessor.id).toBe(d3.id);
		expect(d1Detail.referencedBy.tasks.map((t: { id: string }) => t.id)).toContain(task.id);

		// Task detail reports superseded governing decision pointing directly to activeSuccessor d3
		const taskDetail = await (await fetch(`${origin}/projects/api/api/task/${task.id}`)).json();
		expect(taskDetail.decisionNotices).toEqual([
			{
				decisionId: d1.id,
				title: "Use SQLite",
				status: "superseded",
				supersededBy: d2.id,
				activeSuccessorId: d3.id,
				activeSuccessorTitle: "Use Managed Postgres",
			},
		]);
	});

	it.each([
		[
			"task",
			"tasks/TASK-1",
			"description",
			"tasks/task-1 - Export.md",
			"---\nid: TASK-1\ntitle: Export\nstatus: To Do\n---\n\n## Description\n\nFirst line.\n",
		],
		["document", "docs/doc-1", "content", "docs/guide.md", "---\nid: doc-1\ntitle: Guide\n---\n\nFirst line.\n"],
		["Markdown file", "document-files?path=notes.md", "content", "docs/notes.md", "First line.\n"],
		[
			"decision",
			"decisions/decision-1",
			"context",
			"decisions/use-utc.md",
			"---\nid: decision-1\ntitle: Use UTC\nstatus: proposed\n---\n\n## Context\n\nFirst line.\n",
		],
	])(
		"refuses an outdated save of a %s and accepts saves of the current version",
		async (kind, endpoint, field, file, text) => {
			const path = join(apiDir, "backlog", file);
			await mkdir(dirname(path), { recursive: true });
			await writeFile(path, text);
			const url = `/projects/api/api/${endpoint}`;
			const readRevision = async () => (await (await jsonRequest(url, "GET")).json()).revision;
			const opened = await readRevision();
			await appendFile(path, "Added outside.\n");

			const refused = await jsonRequest(url, "PUT", { [field]: "Typed in the browser.", expectedRevision: opened });
			expect(refused.status).toBe(409);
			expect((await refused.json()).code).toBe("RECORD_CHANGED");
			expect(await readFile(path, "utf8")).toBe(`${text}Added outside.\n`);

			for (const typed of ["Second version.", "Third version."]) {
				const saved = await jsonRequest(url, "PUT", { [field]: typed, expectedRevision: await readRevision() });
				expect(saved.status).toBe(200);
				// The task and document pages save again with the revision in this answer. The decision page reads the decision first.
				if (kind !== "decision") expect((await saved.json()).revision).toBe(await readRevision());
			}
			expect(await readFile(path, "utf8")).toContain("Third version.");
		},
	);

	it("answers Decision not found only for a missing decision, not for a failure whose reason says not found", async () => {
		const missing = await jsonRequest("/projects/api/api/decisions/decision-99/supersede", "POST", { title: "Next" });
		expect(missing.status).toBe(404);

		const decision = await (await jsonRequest("/projects/api/api/decisions", "POST", { title: "Use SQLite" })).json();
		// Git's reason for a failed fetch can say "not found", as it does for a missing repository.
		const fetchFailure = new Error("Cannot check origin.\nfatal: repository 'https://example.com/repo.git/' not found");
		const supersede = spyOn(Core.prototype, "supersedeDecision").mockRejectedValue(fetchFailure);
		const logged = spyOn(console, "error").mockImplementation(() => {});
		try {
			const failed = await jsonRequest(`/projects/api/api/decisions/${decision.id}/supersede`, "POST", {
				title: "Next",
			});
			expect(failed.status).toBe(500);
			expect(await failed.json()).toEqual({ error: "Failed to supersede decision" });
		} finally {
			supersede.mockRestore();
			logged.mockRestore();
		}
	});
});
