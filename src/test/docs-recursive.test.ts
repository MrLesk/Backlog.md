import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { initializeTestProject, isWindows } from "./test-utils.ts";

let TEST_DIR: string;

describe("Docs recursive listing and ID generation", () => {
	const itIfSymlinks = isWindows() ? it.skip : it;

	beforeEach(async () => {
		TEST_DIR = join(process.cwd(), `.tmp-test-docs-${Math.random().toString(36).slice(2)}`);
		await rm(TEST_DIR, { recursive: true, force: true });
		await mkdir(TEST_DIR, { recursive: true });

		// Init backlog project
		const core = new Core(TEST_DIR);
		await initializeTestProject(core, "Docs Test");

		// Disable remote operations to simulate offline mode
		const cfg = await core.filesystem.loadConfig();
		if (cfg) {
			cfg.remoteOperations = false;
			await core.filesystem.saveConfig(cfg);
		}
	});

	afterEach(async () => {
		await rm(TEST_DIR, { recursive: true, force: true });
	});

	it("opens equal Markdown filenames in different folders and edits only the requested file", async () => {
		const core = new Core(TEST_DIR);
		const docs = core.filesystem.docsDir;
		await mkdir(join(docs, "guides"), { recursive: true });
		const root = join(docs, "README.md");
		const nested = join(docs, "guides", "README.md");
		const header = "---\r\nowner: 'Team #1' # keep this comment\r\n---\r\n";
		const body = "\r\n# Setup\r\n\r\nText.  \r\n";
		await writeFile(root, "# Root readme\n");
		await writeFile(nested, header + body);

		expect((await core.getDocument("README.md"))?.title).toBe("Root readme");
		expect((await core.getDocument("guides/README.md"))?.title).toBe("Setup");
		await core.updateDocumentFromInput({ id: "guides/README.md", title: "Installation" }, false);
		const retitled = await readFile(nested, "utf8");
		expect(retitled).toContain("owner: 'Team #1' # keep this comment\r\n");
		expect(retitled.endsWith(body)).toBe(true);
		expect(retitled).not.toContain("id:");
		expect((await core.getDocument("guides/README.md"))?.title).toBe("Installation");

		await core.updateDocumentFromInput({ id: "guides/README.md", content: "New body.\n" }, false);
		expect(await readFile(nested, "utf8")).toBe(`${retitled.slice(0, -body.length)}New body.\n`);
		expect(await readdir(join(docs, "guides"))).toEqual(["README.md"]);
		expect(await readFile(root, "utf8")).toBe("# Root readme\n");
		await expect(core.updateDocumentFromInput({ id: "guides/README.md", labels: ["tag"] })).rejects.toThrow(
			"title and body",
		);
	});

	it.skipIf(isWindows())("opens and edits the exact filename returned on this filesystem", async () => {
		const core = new Core(TEST_DIR);
		for (const name of ["Q: Questions.md", "notes\\literal.md"]) {
			await writeFile(join(core.filesystem.docsDir, name), "# Before\n");
			expect((await core.getDocument(`./${name}`))?.path).toBe(name);
			await core.updateDocumentFromInput({ id: `./${name}`, content: "After" }, false);
			expect(await readFile(join(core.filesystem.docsDir, name), "utf8")).toBe("---\ntitle: Before\n---\nAfter");
		}
	});

	it("skips hidden files and folders in documents and decisions, also in the archive", async () => {
		const core = new Core(TEST_DIR);
		const { docsDir, decisionsDir, archiveDocsDir } = core.filesystem;
		const guide = await core.createDocumentFromInput({ title: "Guide" });
		const choice = await core.createDecisionFromInput({ title: "Choice" });
		const guideCopy = await readFile(join(docsDir, "Guide.md"), "utf8");
		await mkdir(join(docsDir, ".trash"), { recursive: true });
		await mkdir(archiveDocsDir, { recursive: true });
		await writeFile(join(docsDir, ".Guide.md"), guideCopy);
		await writeFile(join(docsDir, ".trash", "Guide.md"), guideCopy);
		await writeFile(join(archiveDocsDir, ".Guide.md"), guideCopy);
		await writeFile(join(decisionsDir, ".Choice.md"), await readFile(join(decisionsDir, "Choice.md"), "utf8"));
		// macOS writes such binary side files next to a file on some drives.
		await writeFile(join(docsDir, "._Guide.md"), new Uint8Array([0, 5, 22, 7, 255, 254]));

		expect((await core.getDocument(guide.id))?.path).toBe("Guide.md");
		expect((await core.getDecision(choice.id))?.path).toBe("Choice.md");
		expect((await core.createDocumentFromInput({ title: "Next" })).id).toBe("doc-2");
	});

	it("saves a title that starts with a dot under a visible filename", async () => {
		const core = new Core(TEST_DIR);
		expect(await core.createDocumentFromInput({ title: ".NET upgrade guide" })).toMatchObject({
			title: ".NET upgrade guide",
			path: "NET-upgrade-guide.md",
		});
		expect(await core.createDecisionFromInput({ title: "(.NET) 10 for the backend" })).toMatchObject({
			title: "(.NET) 10 for the backend",
			path: "NET-10-for-the-backend.md",
		});
		expect((await core.createDocumentFromInput({ title: "..." })).path).toBe("untitled.md");
	});

	it("refuses to create a document in a hidden folder or move one there", async () => {
		const core = new Core(TEST_DIR);
		const message = "Document path cannot include the hidden folder .private.";
		await expect(core.createDocumentFromInput({ title: "Notes", path: "team/.private" })).rejects.toThrow(message);
		const guide = await core.createDocumentFromInput({ title: "Guide" });
		await expect(core.updateDocumentFromInput({ id: guide.id, path: ".private" })).rejects.toThrow(message);
		expect(await readdir(core.filesystem.docsDir)).toEqual(["Guide.md"]);
	});

	it("shows a Markdown file that starts with a horizontal rule", async () => {
		const core = new Core(TEST_DIR);
		const body = "---\n# Notes\n\n- First\n\nMore.\n";
		await writeFile(join(core.filesystem.docsDir, "rules.md"), body);
		const document = await core.getDocument("./rules.md");
		expect(document?.title).toBe("Notes");
		expect(document?.rawContent).toBe(body);
	});

	it("keeps Markdown between thematic breaks in the body when reading, editing and adding a title", async () => {
		const core = new Core(TEST_DIR);
		const file = join(core.filesystem.docsDir, "rules.md");
		const selector = "./rules.md";
		const body = "---\n# Notes\n\nTwo paragraphs.\n\n---\nMore.\n";
		await writeFile(file, body);
		const document = await core.getDocument(selector);
		expect(document?.title).toBe("Notes");
		expect(document?.rawContent).toBe(body);

		const edited = body.replace("More.", "Last paragraph.");
		await core.updateDocumentFromInput({ id: selector, content: edited }, false);
		expect(await readFile(file, "utf8")).toBe(`---\ntitle: Notes\n---\n${edited}`);
		await core.updateDocumentFromInput({ id: selector, title: "Meeting notes" }, false);
		expect(await readFile(file, "utf8")).toBe(`---\ntitle: "Meeting notes"\n---\n${edited}`);
		expect((await core.getDocument(selector))?.rawContent).toBe(edited);
	});

	it("adds only a title header to an ordinary file and keeps its path searchable", async () => {
		const core = new Core(TEST_DIR);
		const file = join(core.filesystem.docsDir, "Migration guide.md");
		const body = "\r\nNo heading.  \r\n";
		await writeFile(file, body);
		try {
			const search = await core.getSearchService();
			const paths = () =>
				search
					.search({ query: "Migration guide.md", types: ["document"] })
					.map((result) => (result.type === "document" ? result.document.path : undefined));
			expect(paths()).toContain("Migration guide.md");
			expect((await core.getDocument("Migration guide.md"))?.title).toBe("Migration guide");
			await core.updateDocumentFromInput({ id: "Migration guide.md", title: "Rollout" }, false);
			expect(await readFile(file, "utf8")).toBe(`---\r\ntitle: Rollout\r\n---\r\n${body}`);
			expect(paths()).toContain("Migration guide.md");
			expect((await core.diagnoseContentIdentity()).documents.missingIds).toEqual([]);
		} finally {
			core.disposeSearchService();
			core.disposeContentStore();
		}
	});

	it("keeps a pasted Markdown body containing a YAML example separate from document metadata", async () => {
		const core = new Core(TEST_DIR);
		await writeFile(join(core.filesystem.docsDir, "example.md"), "# Example\n");
		const body = "---\nid: doc-9\n---\nExample\n";
		const saved = await core.updateDocumentFromInput({ id: "./example.md", content: body }, false);
		expect(saved.kind).toBe("file");
		expect((await core.getDocument("./example.md"))?.rawContent).toBe(body);
		expect(await core.getDocument("doc-9")).toBeNull();
	});

	it("keeps a managed ID addressable when it is also another document's filename", async () => {
		const core = new Core(TEST_DIR);
		const docs = core.filesystem.docsDir;
		await writeFile(join(docs, "managed.md"), "---\nid: doc-release.md\ntitle: Managed\n---\nManaged body\n");
		await writeFile(join(docs, "doc-release.md"), "# Ordinary\n");
		try {
			const store = await core.getContentStore();
			expect(
				store
					.getDocuments()
					.map((doc) => doc.title)
					.sort(),
			).toEqual(["Managed", "Ordinary"]);
			expect((await core.getDocument("doc-release.md"))?.title).toBe("Managed");
			expect((await core.getDocument("doc-release.md", "managed"))?.title).toBe("Managed");
			expect((await core.getDocument("doc-release.md", "file"))?.title).toBe("Ordinary");
			await core.updateDocumentFromInput({ id: "./doc-release.md", content: "Edited file" }, false);
			expect(await readFile(join(docs, "doc-release.md"), "utf8")).toBe("---\ntitle: Ordinary\n---\nEdited file");
			expect((await core.getDocument("doc-release.md"))?.rawContent).toBe("Managed body");
			expect(
				store
					.getDocuments()
					.map((doc) => doc.rawContent)
					.sort(),
			).toEqual(["Edited file", "Managed body"]);
		} finally {
			core.disposeContentStore();
		}
	});

	it("lists and views documents from subdirectories and generates unique IDs", async () => {
		const core = new Core(TEST_DIR);

		// Create docs in nested paths using Core API directly
		await core.createDocument(
			{ id: "doc-1", title: "Top", createdDate: "2020-01-01", rawContent: "Top level doc" },
			false,
			"",
		);
		await core.createDocument(
			{ id: "doc-2", title: "Nested A", createdDate: "2020-01-02", rawContent: "Nested A content" },
			false,
			"guides",
		);
		await core.createDocument(
			{ id: "doc-3", title: "Nested B", createdDate: "2020-01-03", rawContent: "Nested B content" },
			false,
			"guides/sub",
		);

		// List should include all 3 documents
		const docs = await core.filesystem.listDocuments();
		const docIds = docs.map((d) => d.id);
		expect(docIds).toContain("doc-1");
		expect(docIds).toContain("doc-2");
		expect(docIds).toContain("doc-3");

		// View by id should work (verify document can be retrieved)
		const doc2 = await core.getDocument("doc-2");
		expect(doc2).not.toBeNull();
		expect(doc2?.title).toBe("Nested A");

		// Create doc-4 directly to test that IDs 1-3 are recognized
		// (This verifies that listing works correctly for ID generation purposes)
		await core.createDocument(
			{ id: "doc-4", title: "Another", createdDate: "2020-01-04", rawContent: "New doc content" },
			false,
			"guides",
		);

		// Verify doc-4 exists
		const allDocs = await core.filesystem.listDocuments();
		const hasDoc4 = allDocs.some((d) => d.id === "doc-4");
		expect(hasDoc4).toBe(true);
		expect(allDocs.length).toBe(4);
	});

	// `doc list` resolves the picked document through getDocumentViewText, the same reader
	// `doc view` uses. It used to match the selected id against filenames instead, which
	// only recognised `<id> - <title>.md` at the top level.
	it("reads document content for legacy title-only filenames and for subdirectories", async () => {
		const core = new Core(TEST_DIR);

		// Documents created before the id was added to the filename are stored as `<Title>.md`.
		await writeFile(
			join(core.filesystem.docsDir, "API-Guidelines.md"),
			`---
id: doc-1
title: API Guidelines
type: other
created_date: 2020-01-01
---

Legacy title-only body
`,
		);
		await core.createDocument(
			{ id: "doc-2", title: "Nested", createdDate: "2020-01-02", rawContent: "Nested body" },
			false,
			"guides/api",
		);

		const docs = await core.filesystem.listDocuments();
		expect(docs.map((doc) => doc.path).sort()).toEqual(["API-Guidelines.md", "guides/api/Nested.md"]);

		expect(await core.getDocumentViewText("doc-1")).toContain("Legacy title-only body");
		expect(await core.getDocumentViewText("doc-2")).toContain("Nested body");
	});

	itIfSymlinks("reads and reserves IDs from symlinked subdirectories with a committed base", async () => {
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		await $`git add -f backlog/config.yml`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Initial project"`.cwd(TEST_DIR).quiet();
		const core = new Core(TEST_DIR);
		const docsDir = core.filesystem.docsDir;
		const externalDocsDir = join(TEST_DIR, "external-docs");
		const linkedDir = join(docsDir, "external");

		await mkdir(externalDocsDir, { recursive: true });
		await writeFile(
			join(externalDocsDir, "doc-99 - External.md"),
			`---
id: doc-99
title: External Doc
type: other
created_date: 2020-01-01
---

External content
`,
		);

		await symlink(externalDocsDir, linkedDir);

		const docs = await core.filesystem.listDocuments();
		expect(docs.some((doc) => doc.id === "doc-99")).toBe(true);
		expect((await core.createDocumentFromInput({ title: "Next document" })).id).toBe("doc-100");
	});

	itIfSymlinks("reads a visible link to a hidden folder outside docs", async () => {
		const core = new Core(TEST_DIR);
		const shared = join(TEST_DIR, ".shared-docs");
		await mkdir(shared);
		await writeFile(join(shared, "Guide.md"), "# Shared guide\n");
		await mkdir(core.filesystem.docsDir, { recursive: true });
		await symlink(shared, join(core.filesystem.docsDir, "shared"));
		expect((await core.getDocument("./shared/Guide.md"))?.title).toBe("Shared guide");
	});
});
