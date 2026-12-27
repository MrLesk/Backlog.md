import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readdir, readFile, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import {
	demoteWorkspaceDecision,
	demoteWorkspaceDocument,
	openWorkspaceRecords,
	promoteWorkspaceDecision,
	promoteWorkspaceDocument,
} from "../core/workspace-records.ts";
import { FileSystem } from "../file-system/operations.ts";
import { GitOperations } from "../git/operations.ts";
import { findBacklogRoot } from "../utils/find-backlog-root.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

const cli = getTestCliPath();
let root: string;
let folder: string;
let project: Core;

beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("workspace-records"));
	folder = join(root, "team");
	await mkdir(folder);
	const path = join(root, "api");
	await mkdir(path);
	project = new Core(path);
	await initializeFilesystemTestProject(project, "API");
	await writeFile(join(folder, "backlog.config.yml"), "projects:\n  - ../api\n");
});

afterEach(async () => {
	await safeCleanup(root);
});

async function run(cwd: string, ...args: string[]) {
	return await $`bun ${cli} ${args}`
		.cwd(cwd)
		.env({ ...process.env, BACKLOG_CWD: cwd })
		.quiet()
		.text();
}

describe("workspace-owned records", () => {
	it("does not return an ID already reused on another branch when demoting a record", async () => {
		const cwd = project.fs.rootDir;
		await $`git init -b main`.cwd(cwd).quiet();
		await $`git config user.name Tester`.cwd(cwd).quiet();
		await $`git config user.email test@example.com`.cwd(cwd).quiet();
		const config = await project.fs.loadConfig();
		if (!config) throw new Error("Missing config");
		await project.fs.saveConfig({
			...config,
			filesystemOnly: false,
			checkActiveBranches: true,
			remoteOperations: false,
		});
		await $`git add .`.cwd(cwd).quiet();
		await $`git commit -m initial`.cwd(cwd).quiet();
		const doc = await project.createDocumentFromInput({ title: "Source note", content: "Keep this." });
		const decision = await project.createDecisionFromInput({ title: "Source decision" });
		const note = await promoteWorkspaceDocument(folder, "api", doc.id);
		const choice = await promoteWorkspaceDecision(folder, "api", decision.id);
		await $`git switch -c other`.cwd(cwd).quiet();
		expect((await project.createDocumentFromInput({ title: "Different note", content: "New" })).id).toBe(doc.id);
		expect((await project.createDecisionFromInput({ title: "Different choice" })).id).toBe(decision.id);
		await $`git add .`.cwd(cwd).quiet();
		await $`git commit -m replacements`.cwd(cwd).quiet();
		await $`git switch main`.cwd(cwd).quiet();
		const returned = await demoteWorkspaceDocument(folder, note.id);
		const restored = await demoteWorkspaceDecision(folder, choice.id);
		expect(returned.document.id).toBe("doc-2");
		expect(restored.decision.id).toBe("decision-2");
		expect((await project.getDocument(doc.id))?.title).toBe("Different note");
		expect((await project.getDecision(decision.id))?.title).toBe("Different choice");
	});

	it("reads before initialization and keeps workspace docs separate from projects", async () => {
		expect(await run(folder, "doc", "list", "--plain")).toContain("No docs");
		expect(await run(folder, "doc", "create", "Shared notes", "-c", "Applies across projects")).toContain("doc-1");
		expect(await run(folder, "doc", "view", "doc-1", "--plain")).toContain("Applies across projects");
		expect(await findBacklogRoot(folder)).toBeNull();
		expect(await run(project.filesystem.rootDir, "doc", "list", "--plain")).toContain("No docs");
		expect(await run(folder, "workspace", "list", "--plain")).toContain("API (api)");
	});

	it.each([".backlog", "knowledge/shared"])("stores records in the configured %s folder", async (path) => {
		await writeFile(join(folder, "backlog.config.yml"), `backlog_directory: ${path}\nprojects:\n  - ../api\n`);
		await run(folder, "decision", "create", "Use UTC");
		await run(folder, "decision", "edit", "decision-1", "--decision", "Use UTC everywhere");
		expect(await readFile(join(folder, path, "decisions", "Use-UTC.md"), "utf8")).toContain("Use UTC everywhere");
	});

	it("promotes and demotes a project decision atomically, retaining its Markdown and preventing ID collisions", async () => {
		const workspace = await openWorkspaceRecords(folder);
		const own = await workspace.createDecisionFromInput({ title: "Existing workspace choice" });
		const source = await project.createDecisionFromInput({
			title: "Keep timestamps in UTC",
			status: "accepted",
			decision: "Use UTC.",
		});
		expect(own.id).toBe(source.id);
		const storedSource = await project.getDecision(source.id);
		if (!storedSource) throw new Error("Source decision is missing");
		const file = project.filesystem.contentRecordFilePath("decision", storedSource);
		const original =
			(await readFile(file, "utf8")).replace("---\n", "---\nreviewed_by: alex # keep this\n") +
			"\n## Evidence\n\nA custom section.\n";
		await writeFile(file, original);
		expect(await run(folder, "decision", "promote", source.id, "--project", "api")).toContain("decision-2");
		expect(await project.getDecision(source.id)).toBeNull();
		expect(await workspace.getDecision(own.id)).toMatchObject({ title: own.title });
		const moved = await workspace.getDecision("decision-2");
		expect(moved).toMatchObject({
			title: source.title,
			status: source.status,
			date: source.date,
			sourceProject: "api",
			rawContent: expect.stringContaining("## Evidence"),
		});
		if (!moved) throw new Error("Moved decision is missing");
		const stored = await readFile(workspace.filesystem.contentRecordFilePath("decision", moved), "utf8");
		expect(stored).toContain("reviewed_by: alex # keep this");
		await expect(promoteWorkspaceDecision(folder, "api", source.id)).rejects.toThrow("No active decision");
		expect((await workspace.listDecisions()).length).toBe(2);

		// Demoting without --project returns decision-2 to its recorded source_project (api).
		expect(await run(folder, "decision", "demote", "decision-2")).toContain("api/");
		expect(await workspace.getDecision("decision-2")).toBeNull();
		const restored = (await project.listDecisions())[0];
		expect(restored).toMatchObject({
			title: source.title,
			status: source.status,
			rawContent: expect.stringContaining("## Evidence"),
		});

		// A workspace-native decision with no source_project requires --project <project> on demote.
		const missingTarget = await $`bun ${cli} decision demote ${own.id}`
			.cwd(folder)
			.env({ ...process.env, BACKLOG_CWD: folder })
			.quiet()
			.nothrow();
		expect(missingTarget.exitCode).toBe(1);
		expect(missingTarget.stderr.toString()).toContain("--project");

		expect(await run(folder, "decision", "demote", own.id, "--project", "api")).toContain("api/");
		expect(await workspace.getDecision(own.id)).toBeNull();
		expect((await project.listDecisions()).map((d) => d.title)).toContain("Existing workspace choice");
	});

	it("rejects a changed subproject path before moving anything", async () => {
		const source = await project.createDecisionFromInput({ title: "Private choice" });
		await expect(promoteWorkspaceDecision(folder, "api", source.id, join(root, "other"))).rejects.toThrow(
			"different checkout",
		);
		expect(await project.getDecision(source.id)).toMatchObject({ title: "Private choice" });
	});

	it("keeps task, draft and Markdown links attached across moves and number reuse", async () => {
		const shared = await openWorkspaceRecords(folder);
		await shared.createDocumentFromInput({ title: "Shared index", content: "Own doc-1" });
		await shared.createDecisionFromInput({ title: "Existing rule" });
		const choice = await project.createDecisionFromInput({ title: "UTC", decision: "Follow doc-1." });
		const doc = await project.createDocumentFromInput({ title: "Export guide", content: "Follow decision-1." });
		const stored = await project.getDocument(doc.id);
		if (!stored) throw new Error("Missing export guide");
		const path = project.fs.contentRecordProjectPath("document", stored);
		const link = "https://example.org/doc-1";
		const examples =
			"`doc-1`, https://example.org/?ref=doc-1, https://example.org/path#doc-1 and https://example.org/?decision=decision-1, doc-1/file.md and mailto:doc-1@example.org";
		const { task } = await project.createTaskFromInput({
			title: "Export orders",
			description: `See #Doc-001 and decision-01. Preserve ${examples}`,
			documentation: [`./${path}#export`, link],
			decisions: [choice.id],
		});
		const history = await project.createTaskFromInput({ title: "Past exports", documentation: [doc.id] });
		await project.archiveTask(history.task.id);
		await run(folder, "--project", "api", "draft", "create", "Future exports");
		await run(folder, "--project", "api", "draft", "edit", "draft-1", "--doc", doc.id, "--decision", choice.id);
		const move = await promoteWorkspaceDocument(folder, "api", doc.id);
		expect((await project.fs.loadTask(task.id))?.documentation).toEqual([`.::${move.id}#export`, link]);
		expect(move.rawContent).toContain("api::decision-1");
		const rule = await promoteWorkspaceDecision(folder, "api", choice.id);
		expect((await shared.getDocument(move.id))?.rawContent).toContain("Follow decision-2.");
		expect(rule.rawContent).toContain("Follow doc-2.");
		await project.createDocumentFromInput({ title: "Password guide", content: "Other" });
		await project.createDecisionFromInput({ title: "Password rule" });
		const view = async () => JSON.parse(await run(folder, "--project", "api", "task", "view", task.id, "--json")).task;
		expect(await view()).toMatchObject({
			decisions: [".::decision-2"],
			resolvedDecisions: [{ title: "UTC" }],
			resolvedDocuments: [{ title: "Export guide" }],
			description: `See #.::doc-2 and .::decision-2. Preserve ${examples}`,
		});
		expect((await shared.getDocumentDetail(move.id))?.referencedBy.tasks).toMatchObject([
			{ id: `api::${task.id}`, relation: "explicit" },
		]);
		expect((await shared.getDocument("doc-1"))?.rawContent).toBe("Own doc-1");
		expect((await project.fs.listDrafts())[0]).toMatchObject({
			documentation: [".::doc-2"],
			decisions: [".::decision-2"],
		});
		expect((await project.fs.listArchivedTasks())[0]?.documentation).toEqual([".::doc-2"]);

		const sharedTask = await shared.createTaskFromInput({
			title: "All exports",
			documentation: [move.id],
			decisions: [rule.id],
		});
		await demoteWorkspaceDecision(folder, rule.id);
		await demoteWorkspaceDocument(folder, move.id);
		expect(await view()).toMatchObject({
			documentation: ["doc-2#export", link],
			decisions: ["decision-2"],
			resolvedDecisions: [{ title: "UTC" }],
			resolvedDocuments: [{ title: "Export guide" }],
		});
		expect(await shared.fs.loadTask(sharedTask.task.id)).toMatchObject({
			documentation: ["api::doc-2"],
			decisions: ["api::decision-2"],
		});
		expect((await project.getDocument("doc-2"))?.rawContent).toContain("Follow decision-2.");
	});

	it("distinguishes project file references from documentation paths relative to docs", async () => {
		const doc = await project.createDocumentFromInput({ title: "Guide", content: "Local" });
		const source = await project.getDocument(doc.id);
		if (!source) throw new Error("Missing guide");
		await rename(project.fs.contentRecordFilePath("document", source), join(project.fs.docsDir, "README.md"));
		const { task: readme } = await project.createTaskFromInput({ title: "Edit root", references: ["README.md"] });
		const { task } = await project.createTaskFromInput({
			title: "Edit guide",
			references: ["./README.md", "backlog/docs/README.md#api"],
			documentation: ["README.md"],
		});
		const links = (await project.getDocumentDetail(doc.id))?.referencedBy.tasks;
		expect(links?.map((link) => link.id)).toEqual([task.id]);
		const moved = await promoteWorkspaceDocument(folder, "api", doc.id);
		expect((await project.fs.loadTask(readme.id))?.references).toEqual(["README.md"]);
		expect(await project.fs.loadTask(task.id)).toMatchObject({
			references: ["./README.md", `.::${moved.id}#api`],
			documentation: [`.::${moved.id}`],
		});
	});

	it("commits the changed links on retry without including unrelated staged edits", async () => {
		const doc = await project.createDocumentFromInput({ title: "Guide", content: "Local" });
		const { task } = await project.createTaskFromInput({ title: "Edit guide", documentation: [doc.id] });
		const config = await project.fs.loadConfig();
		const path = (await project.fs.loadTask(task.id))?.filePath;
		if (!config || !path) throw new Error("Missing project or task");
		await project.fs.saveConfig({ ...config, filesystemOnly: false, autoCommit: true });
		const cwd = project.fs.rootDir;
		await $`git init -q`.cwd(cwd).quiet();
		await $`git config user.name test`.cwd(cwd).quiet();
		await $`git config user.email test@example.com`.cwd(cwd).quiet();
		await $`git add backlog`.cwd(cwd).quiet();
		await $`git -c commit.gpgsign=false commit -qm initial`.cwd(cwd).quiet();
		await writeFile(join(cwd, "unrelated.md"), "Unrelated");
		await $`git add unrelated.md`.cwd(cwd).quiet();
		const fail = spyOn(GitOperations.prototype, "commitFiles").mockRejectedValueOnce(new Error("Cannot commit"));
		try {
			await expect(promoteWorkspaceDocument(folder, "api", doc.id)).rejects.toThrow("Retry");
		} finally {
			fail.mockRestore();
		}
		const moved = await promoteWorkspaceDocument(folder, "api", doc.id);
		const committed = await $`git show ${`HEAD:${relative(cwd, path)}`}`.cwd(cwd).text();
		expect(committed).toContain(`.::${moved.id}`);
		expect((await $`git diff --cached --name-only`.cwd(cwd).text()).trim()).toBe("unrelated.md");
	});

	it("keeps local links separate when the destination is a different project", async () => {
		const other = new Core(join(root, "store"));
		await mkdir(other.fs.rootDir);
		await initializeFilesystemTestProject(other, "Store");
		await writeFile(join(folder, "backlog.config.yml"), "projects:\n  - ../api\n  - ../store\n");
		const doc = await project.createDocumentFromInput({ title: "Guide", content: "Use decision-1" });
		await other.createDocumentFromInput({ title: "A local guide", content: "See doc-1 and api::doc-1" });
		const { task } = await other.createTaskFromInput({
			title: "Deploy",
			references: ["doc-1", "api::doc-1"],
			description: "Compare doc-1 and api::doc-1. Keep `api::doc-1` and [doc-1](https://example.org/doc-1).",
		});
		const hidden = join(project.fs.docsDir, "instructions.md");
		const excluded = "---\nexclude-from-backlog: true\n---\nSee doc-1.";
		await writeFile(hidden, excluded);
		const workspace = await openWorkspaceRecords(folder);
		const promoted = await promoteWorkspaceDocument(folder, "api", doc.id);
		expect((await workspace.getDocumentDetail(promoted.id))?.referencedBy).toMatchObject({
			tasks: [{ id: `store::${task.id}`, relation: "explicit" }],
			documents: [{ id: "store::doc-1" }],
		});
		const result = await demoteWorkspaceDocument(folder, promoted.id, "store");
		expect(result.document.id).toBe("doc-2");
		expect(await other.fs.loadTask(task.id)).toMatchObject({
			references: ["doc-1", "doc-2"],
			description: "Compare doc-1 and doc-2. Keep `api::doc-1` and [doc-1](https://example.org/doc-1).",
		});
		expect((await other.getDocument("doc-2"))?.rawContent).toContain("Use api::decision-1");
		expect(await readFile(hidden, "utf8")).toBe(excluded);
	});

	it("removes a deleted project decision from the other projects that name it with its project", async () => {
		const other = new Core(join(root, "store"));
		await mkdir(other.fs.rootDir);
		await initializeFilesystemTestProject(other, "Store");
		await writeFile(join(folder, "backlog.config.yml"), "projects:\n  - ../api\n  - ../store\n");
		const decision = await project.createDecisionFromInput({ title: "Use UTC" });
		await other.createDecisionFromInput({ title: "A local rule" });
		await other.createDecisionFromInput({ title: "An older local rule" });
		await other.updateDecisionFromInput("decision-2", { supersededBy: "decision-1" });
		const { task } = await other.createTaskFromInput({
			title: "Deploy",
			description: "Follow api::decision-1.",
			decisions: ["decision-1", "api::decision-1"],
			references: ["api::decision-1#why"],
		});
		const workspace = await openWorkspaceRecords(folder);
		const { task: plan } = await workspace.createTaskFromInput({ title: "Plan", decisions: ["api::decision-1"] });
		await run(folder, "--project", "api", "decision", "archive", decision.id);

		const output = await run(folder, "--project", "api", "decision", "delete", decision.id);

		expect(output).toBe(
			"Deleted decision decision-1\nRemoved references to decision-1 from .::TASK-1, store::TASK-1\n",
		);
		expect(await other.fs.loadTask(task.id)).toMatchObject({
			description: "Follow api::decision-1.",
			decisions: ["decision-1"],
			references: [],
		});
		expect((await other.getDecision("decision-2"))?.supersededBy).toBe("decision-1");
		expect((await workspace.fs.loadTask(plan.id))?.decisions).toEqual([]);
	});

	it("keeps the link to a shared document when a project deletes its own document inside its folder", async () => {
		const doc = await project.createDocumentFromInput({ title: "API notes", content: "Only for this project" });
		const { task } = await project.createTaskFromInput({ title: "Ship", documentation: [doc.id, ".::doc-1"] });
		await run(project.fs.rootDir, "doc", "archive", doc.id);

		await run(project.fs.rootDir, "doc", "delete", doc.id);

		expect((await project.fs.loadTask(task.id))?.documentation).toEqual([".::doc-1"]);
	});

	it("keeps the links to a shared document when --project names a project that has projects of its own", async () => {
		const inner = new Core(join(project.fs.rootDir, "store"));
		await mkdir(inner.fs.rootDir);
		await initializeFilesystemTestProject(inner, "Store");
		const config = await project.fs.loadConfig();
		if (!config) throw new Error("Missing config");
		await project.fs.saveConfig({ ...config, projects: ["./store"] });
		const workspace = await openWorkspaceRecords(folder);
		await workspace.createDocumentFromInput({ title: "Shared guide", content: "For all projects" });
		await project.createDocumentFromInput({ title: "API notes", content: "Only for this project" });
		const { task } = await project.createTaskFromInput({ title: "Ship", documentation: ["doc-1", ".::doc-1"] });
		const { task: sale } = await inner.createTaskFromInput({
			title: "Sell",
			documentation: ["api::doc-1", ".::doc-1"],
		});

		const view = JSON.parse(await run(folder, "--project", "api", "task", "view", task.id, "--json")).task;
		expect(view.resolvedDocuments).toMatchObject([{ title: "API notes" }, { title: "Shared guide" }]);
		await run(folder, "--project", "api", "doc", "archive", "doc-1");
		const output = await run(folder, "--project", "api", "doc", "delete", "doc-1");

		expect(output).toBe("Deleted document doc-1\nRemoved references to doc-1 from TASK-1, store::TASK-1\n");
		expect((await project.fs.loadTask(task.id))?.documentation).toEqual([".::doc-1"]);
		expect((await inner.fs.loadTask(sale.id))?.documentation).toEqual([".::doc-1"]);
	});

	describe("while a missing project has the same folder name as a later one", () => {
		beforeEach(async () => {
			// ../gone/api comes first, so the name `api` in links belongs to it.
			await writeFile(join(folder, "backlog.config.yml"), "projects:\n  - ../gone/api\n  - ../api\n");
		});

		it("leaves a link to the missing project alone when the later one has a record with this number", async () => {
			const workspace = await openWorkspaceRecords(folder);
			await project.createDocumentFromInput({ title: "Another guide", content: "Nobody else links this" });
			const { task: plan } = await workspace.createTaskFromInput({ title: "Plan", documentation: ["api::doc-1"] });
			const { task } = await project.createTaskFromInput({ title: "Build", documentation: ["doc-1"] });

			const view = JSON.parse(await run(folder, "--project", ".", "task", "view", plan.id, "--json")).task;
			expect(view.documentation).toEqual(["api::doc-1"]);
			expect(view.resolvedDocuments).toBeUndefined();
			const later = new Core(project.fs.rootDir, { workspaceRoot: folder });
			expect((await later.getDocumentDetail("doc-1"))?.referencedBy.tasks).toMatchObject([{ id: "TASK-1" }]);

			await run(folder, "--project", "../api", "doc", "archive", "doc-1");
			const output = await run(folder, "--project", "../api", "doc", "delete", "doc-1");

			expect(output).toBe("Deleted document doc-1\nRemoved references to doc-1 from TASK-1\n");
			expect((await project.fs.loadTask(task.id))?.documentation).toEqual([]);
			expect((await workspace.fs.loadTask(plan.id))?.documentation).toEqual(["api::doc-1"]);
		});

		it("still updates the links of the later project when a shared document moves or is deleted", async () => {
			const store = new Core(join(root, "store"));
			await mkdir(store.fs.rootDir);
			await initializeFilesystemTestProject(store, "Store");
			await appendFile(join(folder, "backlog.config.yml"), "  - ../store\n");
			const workspace = await openWorkspaceRecords(folder);
			await workspace.createDocumentFromInput({ title: "Shared guide", content: "For all projects" });
			await workspace.createDocumentFromInput({ title: "Shared notes", content: "For all projects" });
			const { task } = await project.createTaskFromInput({ title: "Build", documentation: [".::doc-1", ".::doc-2"] });
			const detail = await workspace.getDocumentDetail("doc-1");
			expect(detail?.referencedBy.tasks).toMatchObject([{ id: "api::TASK-1", relation: "explicit" }]);

			const { document } = await demoteWorkspaceDocument(folder, "doc-1", "store");
			await run(folder, "--project", ".", "doc", "archive", "doc-2");
			const output = await run(folder, "--project", ".", "doc", "delete", "doc-2");

			expect(output).toBe("Deleted document doc-2\nRemoved references to doc-2 from api::TASK-1\n");
			expect((await project.fs.loadTask(task.id))?.documentation).toEqual([`store::${document.id}`]);
		});

		it("does not take the answer to a question of the missing project for an answer of the later one", async () => {
			const workspace = await openWorkspaceRecords(folder);
			const decision = await workspace.createDecisionFromInput({ title: "Use UTC" });
			const later = new Core(project.fs.rootDir, { workspaceRoot: folder });
			// This decision does not answer any question yet.
			expect(await later.getAnswerDecision(".::decision-1")).toBeNull();

			const path = workspace.fs.contentRecordFilePath("decision", decision);
			const header = "---\nsource_question: api::TASK-1#q1\n";
			await writeFile(path, (await readFile(path, "utf8")).replace("---\n", header));
			expect(await later.getAnswerDecision(".::decision-1")).toBeNull();

			await writeFile(join(folder, "backlog.config.yml"), "projects:\n  - ../api\n");
			expect(await later.getAnswerDecision(".::decision-1")).toMatchObject({ title: "Use UTC" });
		});

		it("refuses to move records to or from the later project before anything changes", async () => {
			const workspace = await openWorkspaceRecords(folder);
			for (const core of [workspace, project]) {
				const assets = join(core.fs.backlogDir, "assets");
				await mkdir(assets, { recursive: true });
				await writeFile(join(assets, "plan.png"), `Image of ${core.fs.rootDir}`);
				await core.createDocumentFromInput({ title: "Guide", content: "![Plan](assets/plan.png)" });
				await core.createDecisionFromInput({ title: "Rule" });
			}
			const readFiles = async () => {
				const entries = await readdir(root, { recursive: true, withFileTypes: true });
				const paths = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
				return await Promise.all(paths.sort().map(async (path) => [path, await readFile(path, "utf8")]));
			};
			const before = await readFiles();

			const refusal = 'cannot move to or from ../api. The name "api" belongs to ../gone/api, which cannot be read.';
			await expect(promoteWorkspaceDocument(folder, "../api", "doc-1")).rejects.toThrow(refusal);
			await expect(promoteWorkspaceDecision(folder, "../api", "decision-1")).rejects.toThrow(refusal);
			await expect(demoteWorkspaceDocument(folder, "doc-1", "../api")).rejects.toThrow(refusal);
			await expect(demoteWorkspaceDecision(folder, "decision-1", "../api")).rejects.toThrow(refusal);

			expect(await readFiles()).toEqual(before);
		});
	});

	it("leaves all records in place if a linked task is being edited", async () => {
		const doc = await project.createDocumentFromInput({ title: "Guide", content: "Instructions" });
		const first = await project.createTaskFromInput({ title: "Update", documentation: [doc.id] });
		const next = await project.createTaskFromInput({ title: "Check", documentation: [doc.id] });
		const locked = await project.fs.loadTask(next.task.id);
		if (!locked) throw new Error("Missing task");
		await project.fs.withTaskLock(locked, async () => {
			await expect(promoteWorkspaceDocument(folder, "api", doc.id)).rejects.toThrow();
		});
		expect((await project.fs.loadTask(first.task.id))?.documentation).toEqual([doc.id]);
		expect(await project.getDocument(doc.id)).toBeTruthy();
		expect(await (await openWorkspaceRecords(folder)).listDocuments()).toHaveLength(0);
	});

	it.each(["before writing", "during rollback", "before source removal"])(
		"protects concurrent edits %s",
		async (conflict) => {
			const doc = await project.createDocumentFromInput({ title: "Guide", content: "Instructions" });
			const first = await project.createTaskFromInput({ title: "Update", documentation: [doc.id] });
			const second = await project.createTaskFromInput({ title: "Prepare", documentation: [doc.id] });
			const last = await project.createTaskFromInput({ title: "Check", documentation: [doc.id] });
			const secondPath = (await project.fs.loadTask(second.task.id))?.filePath;
			if (!secondPath) throw new Error("Missing task file");
			const previous = await readFile(secondPath, "utf8");
			const original = FileSystem.prototype.writeRecordIfUnchanged;
			const write = spyOn(FileSystem.prototype, "writeRecordIfUnchanged").mockImplementation(async function (
				this: FileSystem,
				path,
				before,
				after,
				record,
			) {
				// A text editor can change a file outside Backlog's locks, even after its link was updated.
				if (record === `Task ${last.task.id}` && after.includes(".::doc-1")) {
					if (conflict === "before source removal") {
						await writeFile(secondPath, `${previous}\nSeparate edit\n`);
					} else {
						await writeFile(path, `${before}\nConcurrent notes\n`);
						if (conflict === "during rollback") {
							await writeFile(secondPath, `${await readFile(secondPath, "utf8")}\nSeparate edit\n`);
						}
					}
				}
				return original.call(this, path, before, after, record);
			});
			try {
				const move = promoteWorkspaceDocument(folder, "api", doc.id);
				if (conflict !== "before writing") await expect(move).rejects.toThrow("both copies");
				else await expect(move).rejects.toThrow();
			} finally {
				write.mockRestore();
			}
			expect((await project.fs.loadTask(first.task.id))?.documentation).toEqual([doc.id]);
			const lastTask = await project.fs.loadTask(last.task.id);
			expect(lastTask?.documentation).toEqual([doc.id]);
			if (conflict !== "before source removal") expect(lastTask?.rawContent).toContain("Concurrent notes");
			expect(await project.getDocument(doc.id)).toBeTruthy();
			const destination = await (await openWorkspaceRecords(folder)).listDocuments();
			if (conflict !== "before writing") {
				const edited = await project.fs.loadTask(second.task.id);
				expect(edited?.rawContent).toContain("Separate edit");
				expect(edited?.documentation).toEqual([conflict === "during rollback" ? ".::doc-1" : doc.id]);
				expect(destination.map((item) => item.title)).toEqual(["Guide"]);
			} else {
				expect((await project.fs.loadTask(second.task.id))?.documentation).toEqual([doc.id]);
				expect(destination).toHaveLength(0);
			}
		},
	);

	it.each([true, false])(
		"finishes an interrupted promotion without allocating a second ID (source still present: %s)",
		async (sourcePresent) => {
			const workspace = await openWorkspaceRecords(folder);
			const created = await project.createDecisionFromInput({ title: "Use UTC" });
			const source = await project.getDecision(created.id);
			if (!source) throw new Error("Missing decision fixture");
			const from = project.filesystem.contentRecordFilePath("decision", source);
			const original = await readFile(from, "utf8");
			const hash = createHash("sha256").update(original).digest("hex");
			await mkdir(workspace.filesystem.decisionsDir, { recursive: true });
			const destination = join(workspace.filesystem.decisionsDir, "decision-7 - Use-UTC.md");
			await writeFile(
				destination,
				original
					.replace(
						"---\n",
						`---\nsource_project: api\nsource_decision: ${source.id}\npromotion_pending: {sourceHash: "${hash}", sourceFile: ${JSON.stringify(source.path)}}\n`,
					)
					.replace(`id: ${source.id}`, "id: decision-7"),
			);
			if (!sourcePresent) {
				const config = await project.filesystem.loadConfig();
				if (!config) throw new Error("Missing project config");
				await project.filesystem.saveConfig({ ...config, filesystemOnly: false, autoCommit: true });
				const cwd = project.filesystem.rootDir;
				await $`git init -q`.cwd(cwd).quiet();
				await $`git config user.name test`.cwd(cwd).quiet();
				await $`git config user.email test@example.com`.cwd(cwd).quiet();
				await $`git add -- ${from}`.cwd(cwd).quiet();
				await $`git -c commit.gpgsign=false commit -qm initial`.cwd(cwd).quiet();
				await unlink(from);
			}
			expect(await promoteWorkspaceDecision(folder, "api", source.id)).toMatchObject({
				id: "decision-7",
				sourceDecisionId: source.id,
			});
			expect(await workspace.listDecisions()).toHaveLength(1);
			expect(await project.getDecision(source.id)).toBeNull();
			expect(await readFile(destination, "utf8")).not.toContain("promotion_pending");
			if (!sourcePresent)
				expect(await $`git status --porcelain -- ${from}`.cwd(project.filesystem.rootDir).text()).toBe("");
		},
	);

	it("waits for the project answer to finish linking before moving its decision", async () => {
		const { task } = await project.createTaskFromInput({ title: "Export dates" });
		const local = { includeCrossBranch: false };
		await project.updateTaskFromInput(
			task.id,
			{ askQuestion: { author: "@agent", body: "Which timezone?" } },
			false,
			local,
		);
		await project.updateTaskFromInput(
			task.id,
			{ answerQuestion: { index: 1, author: "@alex", body: "Use UTC." } },
			false,
			local,
		);
		const source = await project.promoteTaskAnswer(task.id, 1);
		const linked = await project.fs.loadTask(task.id);
		const question = linked?.questions?.[0];
		if (!linked || !question) throw new Error("Missing linked question");
		await project.fs.saveTask({
			...linked,
			questions: [{ ...question, decisionId: undefined, pendingDecisionId: source.id }],
		});
		await expect(promoteWorkspaceDecision(folder, "api", source.id)).rejects.toThrow("Finish promoting");
		expect(await (await openWorkspaceRecords(folder)).listDecisions()).toHaveLength(0);
		await project.promoteTaskAnswer(task.id, 1);
		expect(await promoteWorkspaceDecision(folder, "api", source.id)).toMatchObject({
			sourceQuestion: { taskId: task.id, index: 1 },
			sourceDecisionId: source.id,
			sourceProject: "api",
		});
		async function linkedTask() {
			const result = await run(folder, "--project", "api", "task", "view", task.id, "--json");
			return JSON.parse(result).task;
		}
		expect((await linkedTask()).questions[0].decisionId).toBe(".::decision-1");
		await project.createDecisionFromInput({ title: "A local decision with the old ID" });
		expect(await run(folder, "--project", "api", "task", "promote-answer", task.id, "1")).toContain(".::decision-1");
		const shared = await openWorkspaceRecords(folder);
		expect((await shared.getDecisionForView("decision-1"))?.sourceQuestion).toMatchObject({
			taskId: task.id,
			index: 1,
		});
		const backlinks = (await shared.getDecisionDetail("decision-1"))?.referencedBy.tasks;
		expect(backlinks).toMatchObject([{ id: `api::${task.id}`, relation: "origin" }]);
		const { decision } = await demoteWorkspaceDecision(folder, "decision-1");
		expect(decision.id).toBe("decision-2");
		expect((await linkedTask()).questions[0].decisionId).toBe("decision-2");
		expect((await project.promoteTaskAnswer(task.id, 1)).title).toBe(source.title);
	});
});
