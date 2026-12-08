import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Core, RecordRefusedError } from "../core/backlog.ts";
import { loadTaskDetail } from "../core/task-detail.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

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
			type: "guide",
			tags: ["onboarding", "team"],
		});
		expect(adopted.id).toBe("doc-1");
		expect(adopted.type).toBe("guide");
		expect(adopted.tags).toEqual(["onboarding", "team"]);
		expect(adopted.path).toBe("guides/doc-1 - Team-Onboarding.md");
		expect(await Bun.file(rawPath).exists()).toBe(false);

		const savedSource = await readFile(join(core.filesystem.docsDir, ...(adopted.path ?? "").split("/")), "utf8");
		expect(savedSource).toContain("owner: platform");
		expect(savedSource).toContain("Follow these steps.");

		await expect(core.adoptDocument("doc-1")).rejects.toThrow(RecordRefusedError);
		await expect(core.createDocumentFromInput({ title: "Bad", path: "../escape" })).rejects.toThrow(RecordRefusedError);
		await expect(core.createDocumentFromInput({ title: "Bad Type", type: "invalid" as "other" })).rejects.toThrow(
			RecordRefusedError,
		);
	});
});

describe("Task governing decisions and AST-aware dynamic backlinks", () => {
	it("computes backlinks ignoring code blocks and flags superseded governing decisions on tasks", async () => {
		const spec = await core.createDocumentFromInput({
			title: "Auth Spec",
			type: "specification",
			content: "Implements #decision-1. Example in code: `decision-2` and:\n```md\nSee doc-2 and decision-2\n```",
		});
		const otherDoc = await core.createDocumentFromInput({
			title: "Unreferenced Guide",
			type: "guide",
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
