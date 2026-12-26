import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { FileSystem } from "../file-system/operations.ts";
import { serializeDecision, serializeDocument } from "../markdown/serializer.ts";
import { BacklogServer } from "../server/index.ts";
import type { Document } from "../types/index.ts";
import { createUniqueTestDir, initializeTestProject, retry, safeCleanup, standaloneProjectOf } from "./test-utils.ts";

let TEST_DIR: string;
let server: BacklogServer | null = null;
let serverPort = 0;

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`http://127.0.0.1:${serverPort}${path}`, init);
	if (!response.ok) {
		throw new Error(`${response.status}: ${await response.text()}`);
	}
	return response.json();
}

describe("BacklogServer document endpoints", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("server-documents");
		const filesystem = new FileSystem(TEST_DIR);
		await filesystem.ensureBacklogStructure();
		await filesystem.saveConfig({
			projectName: "Server Documents",
			statuses: ["To Do", "In Progress", "Done"],
			labels: [],
			dateFormat: "YYYY-MM-DD",
			remoteOperations: false,
		});

		server = new BacklogServer(TEST_DIR);
		await server.start(0, false);
		const port = server.getPort();
		expect(port).not.toBeNull();
		serverPort = port ?? 0;

		await retry(async () => {
			await fetchJson<Document[]>("/api/docs");
		});
	});

	afterEach(async () => {
		if (server) {
			await server.stop();
			server = null;
		}
		await safeCleanup(TEST_DIR);
	});

	it("addresses ordinary documents by exact path and keeps managed IDs out of that endpoint", async () => {
		const docs = new FileSystem(TEST_DIR).docsDir;
		await mkdir(join(docs, "guides"));
		await mkdir(join(docs, "policy"));
		const header = "---\nowner: support\n---\n";
		const first = join(docs, "guides", "README.md");
		const second = join(docs, "policy", "README.md");
		await writeFile(first, `${header}# Install\n`);
		await writeFile(second, "# Review\n");

		const endpoint = "/api/document-files?path=guides%2FREADME.md";
		const read = await fetchJson<Document>(endpoint);
		expect(read.path).toBe("guides/README.md");
		expect(read.rawContent).toContain("Install");
		await fetchJson(endpoint, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ content: "# Configure\n" }),
		});
		expect(await readFile(first, "utf8")).toBe(`${header}# Configure\n`);
		await fetchJson(endpoint, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "Installation guide" }),
		});
		expect((await fetchJson<Document>(endpoint)).title).toBe("Installation guide");
		expect(await readFile(second, "utf8")).toBe("# Review\n");

		const beforeRefusal = await readFile(first, "utf8");
		const refused = await fetch(`http://127.0.0.1:${serverPort}${endpoint}`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ labels: ["public"] }),
		});
		expect(refused.status).toBe(400);
		expect(await refused.json()).toEqual({ error: "Only the title and body of a Markdown file can be edited." });
		expect(await readFile(first, "utf8")).toBe(beforeRefusal);

		const cleared = await fetchJson<Document>(endpoint, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ clearContent: true }),
		});
		expect(cleared.rawContent).toBe("");
		expect(await readFile(first, "utf8")).toContain("owner: support");
		expect((await fetchJson<Document>(endpoint)).rawContent).toBe("");

		const wrongKind = await fetch(`http://127.0.0.1:${serverPort}/api/document-files?path=doc-1`);
		expect(wrongKind.status).toBe(400);
	});

	it("keeps a .md document ID distinct from a file named with the same string", async () => {
		const docs = new FileSystem(TEST_DIR).docsDir;
		await writeFile(
			join(docs, "release-record.md"),
			"---\nid: doc-release.md\ntitle: Managed release\n---\nManaged body\n",
		);
		const file = join(docs, "doc-release.md");
		await writeFile(file, "Plain file body\n");

		const byId = "/api/docs/doc-release.md";
		const byFile = "/api/document-files?path=doc-release.md";
		expect((await fetchJson<Document>(byId)).rawContent).toContain("Managed body");
		expect((await fetchJson<Document>(byFile)).rawContent).toContain("Plain file body");
		await fetchJson(byId, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ content: "Edited managed body" }),
		});
		expect(await readFile(file, "utf8")).toBe("Plain file body\n");
		await fetchJson(byFile, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ content: "Edited file body\n" }),
		});
		expect((await fetchJson<Document>(byId)).rawContent).toContain("Edited managed body");
		expect(await readFile(file, "utf8")).toBe("---\ntitle: doc-release\n---\nEdited file body\n");
	});

	it("creates, lists, views, and moves documents with path metadata", async () => {
		const created = await fetchJson<Document & { success: boolean }>("/api/docs", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Setup Guide",
				content: "# Setup",
				path: "guides / setup",
				labels: ["setup"],
			}),
		});

		expect(created.success).toBe(true);
		expect(created.id).toBe("doc-1");
		expect(created.path).toBe("guides/setup/Setup-Guide.md");
		expect(created.labels).toEqual(["setup"]);

		const list = await fetchJson<Document[]>("/api/docs");
		expect(list[0]?.path).toBe("guides/setup/Setup-Guide.md");
		expect(list[0]?.labels).toEqual(["setup"]);

		const viewed = await fetchJson<Document>("/api/docs/doc-1");
		expect(viewed.rawContent).toBe("# Setup");
		expect(viewed.path).toBe("guides/setup/Setup-Guide.md");

		const updated = await fetchJson<Document & { success: boolean }>("/api/docs/doc-1", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Install Guide",
				content: "# Install",
				path: "runbooks",
			}),
		});

		expect(updated.success).toBe(true);
		expect(updated.title).toBe("Install Guide");
		expect(updated.path).toBe("runbooks/Setup-Guide.md");
	});

	it("changes document properties without replacing the current text", async () => {
		const document = await fetchJson<Document>("/api/docs", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "Runbook", content: "Current instructions", labels: ["old"] }),
		});
		const path = `/api/docs/${document.id}`;
		const update = (changes: object) =>
			fetchJson<Document>(path, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(changes),
			});

		const added = await update({ addLabels: ["team"] });
		expect(added.labels).toEqual(["old", "team"]);
		await update({ labels: ["team"] });

		const saved = await fetchJson<Document>(path);
		expect(saved).toMatchObject({ labels: ["team"], rawContent: "Current instructions" });
	});

	it("rejects unsafe document paths", async () => {
		const response = await fetch(`http://127.0.0.1:${serverPort}/api/docs`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Unsafe",
				content: "Content",
				path: "../outside",
			}),
		});

		expect(response.status).toBe(400);
		expect(await response.text()).toContain("Document path cannot include traversal segments.");
	});

	it("rejects invalid document metadata", async () => {
		const invalidCreateLabels = await fetch(`http://127.0.0.1:${serverPort}/api/docs`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Invalid Labels",
				content: "Content",
				labels: [{ label: "setup" }],
			}),
		});
		expect(invalidCreateLabels.status).toBe(400);
		expect(await invalidCreateLabels.text()).toContain("Document labels must be an array of strings.");

		const created = await fetchJson<Document & { success: boolean }>("/api/docs", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Valid Metadata",
				content: "Content",
				labels: ["setup"],
			}),
		});

		const invalidUpdateLabels = await fetch(`http://127.0.0.1:${serverPort}/api/docs/${created.id}`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				content: "Updated",
				labels: [{ label: "setup" }],
			}),
		});
		expect(invalidUpdateLabels.status).toBe(400);
		expect(await invalidUpdateLabels.text()).toContain("Document labels must be an array of strings.");

		const conflictingLabels = await fetch(`http://127.0.0.1:${serverPort}/api/docs/${created.id}`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				labels: ["setup"],
				addLabels: ["ops"],
			}),
		});
		expect(conflictingLabels.status).toBe(400);

		for (const body of [
			{ labels: ["changed"], content: null },
			{ labels: ["changed"], content: "  " },
			{ labels: ["changed"], clearContent: "true" },
			{},
		]) {
			const response = await fetch(`http://127.0.0.1:${serverPort}/api/docs/${created.id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			expect(response.status).toBe(400);
		}
		const unchanged = await fetchJson<Document>(`/api/docs/${created.id}`);
		expect(unchanged).toMatchObject({ labels: ["setup"], rawContent: "Content" });
	});

	it("preserves 500 status for unexpected document create and update failures", async () => {
		if (!server) {
			throw new Error("Expected server to be started");
		}
		const core = (
			standaloneProjectOf(server) as unknown as {
				core: {
					createDocumentFromInput: (...args: unknown[]) => Promise<Document>;
					updateDocumentFromInput: (...args: unknown[]) => Promise<Document>;
				};
			}
		).core;

		core.createDocumentFromInput = async () => {
			throw new Error("disk full");
		};
		const createResponse = await fetch(`http://127.0.0.1:${serverPort}/api/docs`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Create Failure",
				content: "Content",
			}),
		});
		expect(createResponse.status).toBe(500);
		expect(await createResponse.text()).toContain("Failed to create document");

		core.updateDocumentFromInput = async () => {
			throw new Error("rename failed");
		};
		const updateResponse = await fetch(`http://127.0.0.1:${serverPort}/api/docs/doc-1`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				content: "Updated",
			}),
		});
		expect(updateResponse.status).toBe(500);
		expect(await updateResponse.text()).toContain("Failed to update document");
	});
});

// The second file's raw frontmatter ID is a parameter: `doc-01` differs from `doc-1` as a raw
// map key, while an identical `doc-1` also collides inside the ContentStore's by-ID maps.
async function startServerWithColliding(secondDocumentId: string, secondDecisionId: string): Promise<void> {
	TEST_DIR = createUniqueTestDir("server-content-identity");
	const filesystem = new FileSystem(TEST_DIR);
	await filesystem.ensureBacklogStructure();
	await filesystem.saveConfig({
		projectName: "Server Content Identity",
		statuses: ["To Do", "In Progress", "Done"],
		labels: [],
		dateFormat: "YYYY-MM-DD",
		remoteOperations: false,
	});

	const document = (id: string, title: string): string =>
		serializeDocument({ id, title, createdDate: "2026-01-01 00:00", rawContent: title });
	const decision = (id: string, title: string): string =>
		serializeDecision({
			id,
			title,
			date: "2026-01-01 00:00",
			status: "proposed",
			context: "",
			decision: "",
			consequences: "",
			rawContent: "",
		});
	await Bun.write(join(filesystem.docsDir, "doc-1 - Alpha.md"), document("doc-1", "Alpha"));
	await Bun.write(join(filesystem.docsDir, "nested", "doc-01 - Beta.md"), document(secondDocumentId, "Beta"));
	await Bun.write(join(filesystem.decisionsDir, "decision-1 - Alpha.md"), decision("decision-1", "Alpha"));
	await Bun.write(join(filesystem.decisionsDir, "decision-01 - Beta.md"), decision(secondDecisionId, "Beta"));

	server = new BacklogServer(TEST_DIR);
	await server.start(0, false);
	const port = server.getPort();
	expect(port).not.toBeNull();
	serverPort = port ?? 0;

	await retry(async () => {
		await fetchJson<Document[]>("/api/docs");
	});
}

async function stopServer(): Promise<void> {
	if (server) {
		await server.stop();
		server = null;
	}
	await safeCleanup(TEST_DIR);
}

describe("BacklogServer ambiguous content identity", () => {
	beforeEach(async () => {
		await startServerWithColliding("doc-01", "decision-01");
	});

	afterEach(stopServer);

	it("answers 409 instead of picking a winner", async () => {
		const documentResponse = await fetch(`http://127.0.0.1:${serverPort}/api/docs/doc-1`);
		expect(documentResponse.status).toBe(409);
		const documentBody = await documentResponse.text();
		expect(documentBody).toContain("Document ID doc-1 is ambiguous");
		expect(documentBody).toContain("nested/doc-01 - Beta.md");

		const decisionResponse = await fetch(`http://127.0.0.1:${serverPort}/api/decisions/decision-1`);
		expect(decisionResponse.status).toBe(409);
		const decisionBody = await decisionResponse.text();
		expect(decisionBody).toContain("Decision ID decision-1 is ambiguous");
		expect(decisionBody).toContain("decision-01 - Beta.md");
	});

	it("answers 409 on writes and leaves every candidate file untouched", async () => {
		const filesystem = new FileSystem(TEST_DIR);
		const documentPath = join(filesystem.docsDir, "doc-1 - Alpha.md");
		const decisionPath = join(filesystem.decisionsDir, "decision-1 - Alpha.md");
		const documentBefore = await Bun.file(documentPath).text();
		const decisionBefore = await Bun.file(decisionPath).text();

		const documentResponse = await fetch(`http://127.0.0.1:${serverPort}/api/docs/doc-1`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "Changed", content: "Changed body" }),
		});
		expect(documentResponse.status).toBe(409);
		expect(await documentResponse.text()).toContain("Document ID doc-1 is ambiguous");

		const decisionResponse = await fetch(`http://127.0.0.1:${serverPort}/api/decisions/decision-1`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ context: "Changed" }),
		});
		expect(decisionResponse.status).toBe(409);
		expect(await decisionResponse.text()).toContain("Decision ID decision-1 is ambiguous");

		expect(await Bun.file(documentPath).text()).toBe(documentBefore);
		expect(await Bun.file(decisionPath).text()).toBe(decisionBefore);
	});
});

describe("BacklogServer identical raw content IDs", () => {
	beforeEach(async () => {
		await startServerWithColliding("doc-1", "decision-1");
	});

	afterEach(stopServer);

	it("still answers 409 when both files carry the exact same frontmatter ID", async () => {
		const documentResponse = await fetch(`http://127.0.0.1:${serverPort}/api/docs/doc-1`);
		expect(documentResponse.status).toBe(409);
		const documentBody = await documentResponse.text();
		expect(documentBody).toContain("Document ID doc-1 is ambiguous; 2 files match:");
		expect(documentBody).toContain("doc-1 - Alpha.md");
		expect(documentBody).toContain("nested/doc-01 - Beta.md");

		const decisionResponse = await fetch(`http://127.0.0.1:${serverPort}/api/decisions/decision-1`);
		expect(decisionResponse.status).toBe(409);
		const decisionBody = await decisionResponse.text();
		expect(decisionBody).toContain("Decision ID decision-1 is ambiguous; 2 files match:");
		expect(decisionBody).toContain("decision-1 - Alpha.md");
		expect(decisionBody).toContain("decision-01 - Beta.md");
	});
});

describe("BacklogServer failed reads", () => {
	afterEach(stopServer);

	it("answers with the reason of a failed read, and with 404 only for a missing record", async () => {
		TEST_DIR = createUniqueTestDir("server-failed-reads");
		const projectDir = join(TEST_DIR, "project");
		const linkedWorktree = join(TEST_DIR, "linked");
		await mkdir(projectDir, { recursive: true });
		await $`git init -b main`.cwd(projectDir).quiet();
		const core = new Core(projectDir);
		await initializeTestProject(core, "Failed Reads", true);
		await core.createDocumentFromInput({ title: "Guide", content: "" });
		await core.createDecisionFromInput({ title: "Choice" });
		await $`git worktree add --detach ${linkedWorktree}`.cwd(projectDir).quiet();

		server = new BacklogServer(projectDir);
		await server.start(0, false);
		const read = async (path: string) => {
			const response = await fetch(`http://127.0.0.1:${server?.getPort()}${path}`);
			return { status: response.status, body: await response.json() };
		};
		expect(await read("/api/docs/doc-2")).toEqual({ status: 404, body: { error: "Document not found" } });
		expect(await read("/api/decisions/decision-2")).toEqual({ status: 404, body: { error: "Decision not found" } });

		const paths = [
			"/api/docs/doc-1",
			"/api/decisions/decision-1",
			"/api/docs?archived=true",
			"/api/decisions?archived=true",
		];
		for (const path of paths) expect((await read(path)).status, path).toBe(200);

		// Every read also looks into the linked worktrees, and Git cannot open one with a broken .git file.
		await writeFile(join(linkedWorktree, ".git"), "gitdir: /nonexistent/gitdir\n");
		const failed = { status: 500, body: { error: expect.stringContaining("Cannot read the Git worktree at") } };
		const logged = spyOn(console, "error").mockImplementation(() => {});
		try {
			for (const path of paths) expect(await read(path), path).toEqual(failed);
		} finally {
			logged.mockRestore();
		}
	});
});
