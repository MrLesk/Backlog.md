import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { rewriteAssetFilenameReferences } from "../core/assets.ts";
import { Core, RecordRefusedError } from "../core/backlog.ts";
import { loadTaskDetail } from "../core/task-detail.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup, waitUntil } from "./test-utils.ts";

let testDir: string;
let core: Core;

beforeEach(async () => {
	testDir = createUniqueTestDir("core-records-lifecycle");
	await mkdir(testDir, { recursive: true });
	core = new Core(testDir);
	await initializeFilesystemTestProject(core, "Core Records Lifecycle");
});

afterEach(async () => {
	core.disposeSearchService();
	core.disposeContentStore();
	await safeCleanup(testDir);
});

describe("Core decision state machine and lineage", () => {
	it("accepts, rejects, supersedes atomically across multi-hop chains, and refuses cycles", async () => {
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Expected config");
		await core.filesystem.saveConfig({
			...config,
			decisionStatuses: ["Proposed", "Accepted", "Rejected", "Superseded"],
		});

		const first = await core.createDecisionFromInput({
			title: "Use REST v1",
			context: "Initial API style",
			decision: "Use REST v1 endpoints",
		});
		expect(first.status).toBe("Proposed");

		const detailProposed = await core.getDecisionDetail(first.id);
		expect(detailProposed?.capabilities).toMatchObject({
			canEdit: true,
			canAccept: true,
			canReject: true,
			canSupersede: true,
			canArchive: true,
			canRestore: false,
		});

		const accepted = await core.acceptDecision(first.id);
		expect(accepted.status).toBe("Accepted");

		const step1 = await core.supersedeDecision(first.id, {
			title: "Use GraphQL",
			context: "Client flexibility",
			decision: "Adopt GraphQL gateway",
		});
		expect(step1.createdSuccessor).toBe(true);
		expect(step1.superseded.status).toBe("Superseded");
		expect(step1.superseded.supersededBy).toBe(step1.successor.id);
		expect(step1.successor.status).toBe("Accepted");

		const step2 = await core.supersedeDecision(step1.successor.id, {
			title: "Use OpenAPI 3.1 RPC",
			decision: "Standardize on typed OpenAPI 3.1",
		});

		// Cycle detection: step2.successor cannot be superseded by first (1 -> 2 -> 3 -> 1)
		await expect(core.updateDecisionFromInput(step2.successor.id, { supersededBy: first.id })).rejects.toThrow(
			RecordRefusedError,
		);

		// Superseded decisions cannot be accepted or rejected
		await expect(core.acceptDecision(first.id)).rejects.toThrow(RecordRefusedError);
		await expect(core.rejectDecision(first.id)).rejects.toThrow(RecordRefusedError);

		// Rejected decisions cannot supersede or be superseded
		const rejected = await core.createDecisionFromInput({ title: "Use SOAP" });
		await core.rejectDecision(rejected.id);
		await expect(core.supersedeDecision(rejected.id, { title: "Never" })).rejects.toThrow(RecordRefusedError);
		await expect(core.supersedeDecision(step2.successor.id, { existingId: rejected.id })).rejects.toThrow(
			RecordRefusedError,
		);

		// Multi-hop lineage walks 1 -> 2 -> 3 to identify activeSuccessor = 3
		const firstDetail = await core.getDecisionDetail(first.id);
		expect(firstDetail?.lineage.supersededBy?.id).toBe(step1.successor.id);
		expect(firstDetail?.lineage.activeSuccessor?.id).toBe(step2.successor.id);
		expect(firstDetail?.capabilities.canAccept).toBe(false);
		expect(firstDetail?.capabilities.canSupersede).toBe(false);

		const secondDetail = await core.getDecisionDetail(step1.successor.id);
		expect(secondDetail?.lineage.supersedes.map((d) => d.id)).toEqual([first.id]);
		expect(secondDetail?.lineage.supersededBy?.id).toBe(step2.successor.id);
	});
});

describe("Core document lifecycle, adoption, and unified validation", () => {
	it("changes only the exclusion marker in an existing header", async () => {
		const path = join(core.fs.docsDir, "guide.md");
		for (const [selector, header] of [
			["./guide.md", "# Keep this comment"],
			["doc-7", "id: doc-7\nowner: team # keep"],
		] as const) {
			const original = `---\n${header}\n---\n# Guide\n`;
			await writeFile(path, original);
			await core.setDocumentExcluded(selector, true);
			expect(await core.getDocument(selector)).toBeNull();
			await core.setDocumentExcluded(selector, false);
			expect(await readFile(path, "utf8")).toBe(original);
		}
		await writeFile(path, "---\n# Keep\nexclude-from-backlog: true\n---\n# Guide\n");
		await core.setDocumentExcluded("./guide.md", false);
		expect(await readFile(path, "utf8")).toBe("---\n# Keep\n---\n# Guide\n");
	});

	it("hides marked documents from live reads and search while keeping their IDs reserved", async () => {
		const path = join(core.fs.docsDir, "index.md");
		const original = "---\nid: doc-7\ntitle: Handbook\n---\n# Notes\n";
		const hidden = original.replace("id:", "exclude-from-backlog: true\nid:");
		await writeFile(path, original);
		const session = new Core(testDir, { enableWatchers: true });
		try {
			const store = await session.getContentStore();
			expect(store.getDocuments().map((doc) => doc.id)).toEqual(["doc-7"]);
			await writeFile(path, hidden);
			await waitUntil(() => store.getDocuments().length === 0, "remove the marked document from the live list", 4000);
			expect(await core.getDocument("doc-7")).toBeNull();
			expect(await core.searchRecords({ query: "Handbook", types: ["document"] })).toEqual([]);
			expect((await core.createDocumentFromInput({ title: "Next" })).id).toBe("doc-8");
			await writeFile(path, original.replace("id:", "exclude-from-backlog: false\nid:"));
			await waitUntil(() => store.getDocuments().some((doc) => doc.id === "doc-7"), "show the document again", 4000);
		} finally {
			session.disposeContentStore();
		}
	});

	it("assigns IDs to stable Markdown at startup and after creation without changing invalid IDs or hidden files", async () => {
		const notes = join(core.fs.docsDir, "notes");
		await mkdir(notes, { recursive: true });
		const existing = join(notes, "hello.md");
		await writeFile(existing, "# Hello");
		const invalid = join(notes, "invalid.md");
		await writeFile(invalid, "---\nid: ''\n---\nFix me");
		const excluded = join(notes, "directory.md");
		const guide = "---\nexclude-from-backlog: true\n---\n# Directory";
		await writeFile(excluded, guide);
		const hidden = join(core.fs.docsDir, ".scratch.md");
		await writeFile(hidden, "# Private");
		const session = new Core(testDir, { enableWatchers: true });
		try {
			const store = await session.getContentStore();
			const read = () => core.getDocument("./notes/hello.md");
			await waitUntil(
				() => store.getDocuments().some((doc) => doc.path === "notes/hello.md" && !!doc.id),
				"adopt existing Markdown",
			);
			expect((await read())?.id).toBe("doc-1");
			const created = join(notes, "README.MD");
			await writeFile(created, "# New");
			await waitUntil(
				() => store.getDocuments().some((doc) => doc.path === "notes/README.MD" && !!doc.id),
				"adopt new Markdown",
			);
			expect((await core.getDocument("doc-2"))?.path).toBe("notes/README.MD");
			expect(await readFile(invalid, "utf8")).toBe("---\nid: ''\n---\nFix me");
			expect(await readFile(excluded, "utf8")).toBe(guide);
			expect(await readFile(hidden, "utf8")).toBe("# Private");
		} finally {
			session.disposeContentStore();
		}
	});

	it("rechecks a changed document after a second notification during ID allocation", async () => {
		const path = join(core.fs.docsDir, "new.md");
		await writeFile(path, "# First draft");
		const session = new Core(testDir, { enableWatchers: true });
		const prepare = session.prepareAllocation.bind(session);
		let changed = false;
		session.prepareAllocation = async (type) => {
			if (!changed) {
				changed = true;
				await writeFile(path, "# Complete draft");
				await (await session.getContentStore()).refreshContentRecords();
				// A slow fetch can outlast the second notification's debounce.
				await Bun.sleep(550);
			}
			return prepare(type);
		};
		try {
			const store = await session.getContentStore();
			await waitUntil(
				() => store.getDocuments().some((doc) => doc.path === "new.md" && !!doc.id),
				"adopt the latest draft",
				4000,
			);
			expect(changed).toBe(true);
			expect(await readFile(path, "utf8")).toContain("# Complete draft");
		} finally {
			session.disposeContentStore();
		}
	});

	it("retains a BOM, custom fields, line endings and links when giving a README an ID", async () => {
		const folder = join(core.fs.docsDir, "notes");
		await mkdir(folder, { recursive: true });
		const path = join(folder, "README.MD");
		const raw =
			"\uFEFF---\r\n# My notes\r\nowner: 'Alex'  # preserve\r\nlabels: [team]\r\n---\r\n# Hello\r\n\r\n[Link](../a.md)";
		await writeFile(path, raw);
		const doc = await core.adoptDocument("./notes/README.MD");
		expect(doc).toMatchObject({ title: "Hello", id: "doc-1", labels: ["team"], path: "notes/README.MD" });
		expect((await readFile(path, "utf8")).replace("id: doc-1\r\n", "")).toBe(raw);
		await core.archiveContentRecord("document", doc.id, false);
		expect((await core.getDocument("doc-1"))?.archived).toBe(true);
		await core.restoreContentRecord("document", doc.id, false);
		expect((await core.getDocument("./notes/README.MD"))?.id).toBe(doc.id);
	});

	it("preserves spaces in the stored path when editing a document after adoption", async () => {
		await mkdir(join(core.fs.docsDir, " A "));
		const name = " A / Guide.md";
		const original = join(core.fs.docsDir, name);
		await writeFile(original, "# Original\n");
		const doc = await core.adoptDocument(`./${name}`);
		const updated = await core.updateDocumentFromInput({ id: doc.id, title: "Edited" });
		expect(updated.path).toBe(name);
		expect(await readFile(original, "utf8")).toContain("title: Edited");
		await core.archiveContentRecord("document", doc.id, false);
		await core.restoreContentRecord("document", doc.id, false);
		expect((await core.getDocument(`./${name}`))?.id).toBe(doc.id);
	});

	it("reads arbitrary decision names and keeps the filename independent of title and ID", async () => {
		const path = join(core.fs.decisionsDir, "Choice.MD");
		await writeFile(path, "---\nid: decision-54\ntitle: Before\nstatus: proposed\n---\n## Decision\nChoose one.\n");
		expect((await core.getDecision("54"))?.title).toBe("Before");
		const edited = await core.updateDecisionFromInput("decision-54", { title: "After" }, false);
		expect(edited.path).toBe("Choice.MD");
		const created = await core.createDecisionFromInput({ title: "After", context: "Work", decision: "New" });
		expect(created).toMatchObject({ id: "decision-55", path: "After.md" });
		expect(await Bun.file(path).text()).toContain("title: After");
	});

	it("avoids a filename collision without renaming either file on a title edit", async () => {
		const first = await core.createDocumentFromInput({ title: "How to" });
		const second = await core.createDocumentFromInput({ title: "How to" });
		expect(first.path).toBe("How-to.md");
		expect(second.path).toBe("How-to-2.md");
		await core.updateDocumentFromInput({ id: "./How-to.md", title: "New title" });
		expect(await core.getDocument("doc-1")).toMatchObject({ path: "How-to.md", title: "New title" });
		expect((await core.getDocument("./How-to-2.md"))?.id).toBe(second.id);
	});

	it("adopts an ordinary Markdown file into a managed document preserving folder and custom frontmatter", async () => {
		const guidesDir = join(core.filesystem.docsDir, "guides");
		await mkdir(guidesDir, { recursive: true });
		const rawPath = join(guidesDir, "onboarding.md");
		await writeFile(
			rawPath,
			"---\ntitle: Team Onboarding\nowner: platform\n---\n\n# Team Onboarding\n\nFollow these steps.\n",
		);

		const beforeDetail = await core.getDocumentDetail("./guides/onboarding.md");
		expect(beforeDetail?.document.kind).toBe("file");
		expect(beforeDetail?.capabilities).toMatchObject({
			canEdit: true,
			canEditMetadata: false,
			canAdopt: true,
			canArchive: false,
		});

		const adopted = await core.adoptDocument("./guides/onboarding.md", {
			labels: ["guide", "onboarding", "team"],
		});
		expect(adopted.id).toBe("doc-1");
		expect(adopted.labels).toEqual(["guide", "onboarding", "team"]);
		expect(adopted.path).toBe("guides/onboarding.md");
		expect((await core.getDocument("./guides/onboarding.md"))?.id).toBe(adopted.id);
		expect((await core.adoptDocument("./guides/onboarding.md")).id).toBe(adopted.id);
		expect(await Bun.file(rawPath).exists()).toBe(true);

		const savedSource = await readFile(join(core.filesystem.docsDir, ...(adopted.path ?? "").split("/")), "utf8");
		expect(savedSource).toContain("owner: platform");
		expect(savedSource).toContain("Follow these steps.");

		await expect(core.adoptDocument("doc-1")).rejects.toThrow(RecordRefusedError);
		await expect(core.createDocumentFromInput({ title: "Bad", path: "../escape" })).rejects.toThrow(RecordRefusedError);
		await expect(
			core.createDocumentFromInput({ title: "Bad Labels", labels: [42 as unknown as string] }),
		).rejects.toThrow(RecordRefusedError);
	});
});

describe("Task governing decisions and AST-aware dynamic backlinks", () => {
	it("computes backlinks ignoring code blocks and flags superseded governing decisions on tasks", async () => {
		const spec = await core.createDocumentFromInput({
			title: "Auth Spec",
			labels: ["specification"],
			content: "Implements #decision-1. Example in code: `decision-2` and:\n```md\nSee doc-2 and decision-2\n```",
		});
		const otherDoc = await core.createDocumentFromInput({
			title: "Unreferenced Guide",
			labels: ["guide"],
			content: "Refers back to doc-1 in prose.",
		});
		const d1 = await core.createDecisionFromInput({
			title: "Session Tokens",
			status: "accepted",
			decision: "Use opaque session tokens (see doc-1).",
		});
		const d2 = await core.createDecisionFromInput({
			title: "Unreferenced ADR",
			status: "accepted",
			decision: "Only mentioned inside code fences.",
		});

		const { task } = await core.createTaskFromInput({
			title: "Implement login endpoint",
			documentation: [spec.id],
			decisions: ["1"],
			description: "Follow #doc-1 and decision-1. Ignore `doc-2` in inline code.",
		});
		expect(task.decisions).toEqual(["decision-1"]);

		// Verify backlinks on doc-1 and decision-1, and absence of code-fence false positives on doc-2 / decision-2
		const specDetail = await core.getDocumentDetail(spec.id);
		expect(specDetail?.referencedBy.tasks.map((t) => ({ id: t.id, relation: t.relation }))).toEqual([
			{ id: task.id, relation: "explicit" },
		]);
		expect(specDetail?.referencedBy.documents.map((d) => d.id)).toEqual([otherDoc.id]);
		expect(specDetail?.referencedBy.decisions.map((d) => d.id)).toEqual([d1.id]);

		const otherDocDetail = await core.getDocumentDetail(otherDoc.id);
		expect(otherDocDetail?.referencedBy.tasks).toEqual([]);
		expect(otherDocDetail?.referencedBy.documents).toEqual([]);

		const d2Detail = await core.getDecisionDetail(d2.id);
		expect(d2Detail?.referencedBy.documents).toEqual([]);
		expect(d2Detail?.referencedBy.tasks).toEqual([]);

		// Supersede d1 -> d3 and verify TaskDetail reports stale governing decision notice with activeSuccessorId
		const supersededResult = await core.supersedeDecision(d1.id, {
			title: "OAuth 2.1 PKCE",
			decision: "Replace session tokens with PKCE",
		});
		const loadedTask = await core.filesystem.loadTask(task.id);
		if (!loadedTask) throw new Error("Expected task");
		const taskDetail = await loadTaskDetail(core, loadedTask);
		expect(taskDetail.decisionNotices).toEqual([
			{
				decisionId: d1.id,
				title: "Session Tokens",
				status: "superseded",
				supersededBy: supersededResult.successor.id,
				activeSuccessorId: supersededResult.successor.id,
				activeSuccessorTitle: "OAuth 2.1 PKCE",
			},
		]);

		// Update task decisions via addDecisions / removeDecisions
		const updatedTask = await core.updateTaskFromInput(task.id, {
			addDecisions: [supersededResult.successor.id],
			removeDecisions: [d1.id],
		});
		expect(updatedTask.decisions).toEqual([supersededResult.successor.id]);
		const cleanTaskDetail = await loadTaskDetail(core, updatedTask);
		expect(cleanTaskDetail.decisionNotices).toBeUndefined();
	});

	it("finds the records that mention a document or decision, also when they write the ID with leading zeros", async () => {
		const guide = await core.createDocumentFromInput({ title: "Guide", content: "Follows decision-01." });
		const rule = await core.createDecisionFromInput({ title: "Rule", decision: "Explained in DOC-001." });
		const { task } = await core.createTaskFromInput({ title: "Both", description: "Read _doc-01_ and #decision-1." });
		await core.createTaskFromInput({ title: "Neither", description: "Read doc-10, decision-11 and `doc-1`." });

		expect((await core.getDocumentDetail(guide.id))?.referencedBy).toMatchObject({
			tasks: [{ id: task.id, relation: "mention" }],
			decisions: [{ id: rule.id }],
		});
		expect((await core.getDecisionDetail(rule.id))?.referencedBy).toMatchObject({
			tasks: [{ id: task.id, relation: "mention" }],
			documents: [{ id: guide.id }],
		});
	});
});

describe("Core.saveAsset", () => {
	it("preserves original sanitized filenames, deduplicates identical bytes, hashes collisions, and blocks unsafe SVGs", async () => {
		const pngA = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02]);
		const pngB = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x99, 0x88]);

		const saved1 = await core.saveAsset({ filename: "Checkout Flow!.PNG", bytes: pngA });
		expect(saved1.filename).toBe("Checkout-Flow.png");
		expect(saved1.relativePath).toBe("assets/Checkout-Flow.png");
		expect(saved1.markdown).toBe("![Checkout Flow](assets/Checkout-Flow.png)");
		expect(saved1.deduplicated).toBe(false);

		const savedSame = await core.saveAsset({ filename: "Checkout Flow!.PNG", bytes: pngA });
		expect(savedSame.filename).toBe("Checkout-Flow.png");
		expect(savedSame.deduplicated).toBe(true);

		const savedCollision = await core.saveAsset({ filename: "Checkout Flow!.PNG", bytes: pngB });
		expect(savedCollision.filename).toMatch(/^Checkout-Flow-[0-9a-f]{8}\.png$/);
		expect(savedCollision.deduplicated).toBe(false);

		const safeSvg = new TextEncoder().encode(
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
		);
		const savedSvg = await core.saveAsset({ filename: "diagram.svg", bytes: safeSvg });
		expect(savedSvg.filename).toBe("diagram.svg");

		const evilSvg = new TextEncoder().encode('<svg onload="alert(1)"><script>evil()</script></svg>');
		await expect(core.saveAsset({ filename: "evil.svg", bytes: evilSvg })).rejects.toThrow(RecordRefusedError);
		await expect(core.saveAsset({ filename: "payload.html", bytes: pngA })).rejects.toThrow(RecordRefusedError);
	});
});

describe("rewriteAssetFilenameReferences", () => {
	it("renames every reference and keeps the folder written in front of it", () => {
		const markdownFor = (filename: string) =>
			`![a](assets/${filename}) ![b](./assets/${filename}) ![c](../assets/${filename})`;

		const rewritten = rewriteAssetFilenameReferences(
			markdownFor("flow.png"),
			new Map([["flow.png", "flow-1a2b3c4d.png"]]),
		);

		expect(rewritten).toBe(markdownFor("flow-1a2b3c4d.png"));
	});
});
