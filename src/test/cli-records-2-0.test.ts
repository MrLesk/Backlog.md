import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { openWorkspaceRecords } from "../core/workspace-records.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

const cli = getTestCliPath();
const PNG_1 = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);
const PNG_2 = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

let root: string;

async function runCli(cwd: string, ...args: string[]) {
	return await $`bun ${cli} ${args}`
		.cwd(cwd)
		.env({ ...process.env, BACKLOG_CWD: cwd })
		.quiet()
		.nothrow();
}

beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("cli-records-2-0"));
});

afterEach(async () => {
	await safeCleanup(root);
});

describe("Backlog 2.0 CLI docs, decisions, task governance, and workspace mobility", () => {
	it.each([
		{ record: "task", create: ["Export"], id: "TASK-1", edit: "--plan", file: "tasks/task-1 - Export.md" },
		{ record: "draft", create: ["Export"], id: "DRAFT-1", edit: "--notes", file: "drafts/draft-1 - Export.md" },
		{ record: "doc", create: ["Export", "-c", "Steps"], id: "doc-1", edit: "--content", file: "docs/Export.md" },
		{ record: "decision", create: ["Export"], id: "decision-1", edit: "--context", file: "decisions/Export.md" },
	])("refuses a $record edit with an outdated --revision", async ({ record, create, id, edit, file }) => {
		await initializeFilesystemTestProject(new Core(root), "Revisions");
		const run = (...args: string[]) => runCli(root, record, ...args);
		const revisionIn = (output: Buffer) => output.toString().match(/^Revision: (\S+)$/m)?.[1] ?? "";
		const stored = () => readFile(join(root, "backlog", file), "utf8");
		expect((await run("create", ...create)).exitCode).toBe(0);
		const view = async () => {
			const { stdout, stderr } = await run("view", id, "--plain");
			if (record !== "doc") return revisionIn(stdout);
			// stdout of a document is its file. The console adds the last line ending.
			expect(stdout.toString()).toBe(`${await stored()}\n`);
			return revisionIn(stderr);
		};
		const read = await view();
		expect(read).toBeTruthy();

		const other = await run("edit", id, edit, "Text of another agent");
		expect(other.exitCode).toBe(0);
		expect(revisionIn(other.stdout)).toBe(await view());

		if (record !== "draft") {
			const json = await run("view", id, "--json");
			expect(json.stdout.toString()).toContain(`"revision": "${revisionIn(other.stdout)}"`);
		}

		const before = await stored();
		const refused = await run("edit", id, edit, "Text from an old read", "--revision", read);
		expect(refused.exitCode).toBe(1);
		// An empty shell variable must not turn the check off.
		expect((await run("edit", id, edit, "Text from an old read", "--revision", "")).exitCode).toBe(1);
		expect(await stored()).toBe(before);

		const saved = await run("edit", id, edit, "Both texts", "--revision", revisionIn(other.stdout));
		expect(saved.exitCode).toBe(0);
		expect(await stored()).toContain("Both texts");
	});

	it("excludes a guide by frontmatter and brings it back without changing its Markdown", async () => {
		const core = new Core(root);
		await initializeFilesystemTestProject(core, "Docs");
		const guide = join(core.fs.docsDir, "README.md");
		const body = "# Directory index\r\n\r\n[Guide](guides/README.md)\r\n";
		await writeFile(guide, body);
		await mkdir(join(core.fs.docsDir, "guides"));
		await writeFile(join(core.fs.docsDir, "guides", "README.md"), "# Guide");

		expect((await runCli(root, "doc", "exclude", "./README.md")).exitCode).toBe(0);
		const marked = `---\r\nexclude-from-backlog: true\r\n---\r\n${body}`;
		expect(await readFile(guide, "utf8")).toBe(marked);
		expect((await core.listDocuments()).map((doc) => doc.path)).toEqual(["guides/README.md"]);
		expect((await runCli(root, "doc", "view", "./README.md")).exitCode).not.toBe(0);
		expect((await runCli(root, "doc", "adopt", "./README.md")).exitCode).not.toBe(0);
		expect((await core.previewDocumentAdoption()).files.map((entry) => entry.document.path)).toEqual([
			"guides/README.md",
		]);
		expect(await readFile(guide, "utf8")).toBe(marked);

		expect((await runCli(root, "doc", "exclude", "./README.md", "--undo")).exitCode).toBe(0);
		expect(await readFile(guide, "utf8")).toBe(body);
		expect((await core.getDocument("./README.md"))?.title).toBe("Directory index");
	});

	it("previews existing files, requires a fresh confirmation and preserves paths after adoption", async () => {
		const core = new Core(root);
		await initializeFilesystemTestProject(core, "Existing");
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await core.fs.saveConfig({ ...config, autoAssignDocumentIds: undefined });
		const file = join(core.fs.docsDir, "notes.md");
		await writeFile(file, "# Notes\n");
		const preview = async () => {
			const result = await runCli(root, "doc", "adopt", "--all");
			expect(result.exitCode).toBe(0);
			expect(result.stdout.toString()).toContain("notes.md");
			const token = result.stdout.toString().match(/--confirm ([a-f0-9]+)/)?.[1];
			if (!token) throw new Error("Missing confirmation");
			return token;
		};
		const first = await preview();
		expect(await readFile(file, "utf8")).toBe("# Notes\n");
		await writeFile(file, "# Changed\n");
		expect((await runCli(root, "doc", "adopt", "--all", "--confirm", first)).exitCode).not.toBe(0);
		expect(await readFile(file, "utf8")).toBe("# Changed\n");
		expect((await runCli(root, "doc", "adopt", "--all", "--confirm", await preview())).exitCode).toBe(0);
		expect(await new Core(root).getDocument("./notes.md")).toMatchObject({ id: "doc-1", title: "Changed" });
		expect((await new Core(root).fs.loadConfig())?.autoAssignDocumentIds).toBe(true);
		const next = join(core.fs.docsDir, "next.md");
		await writeFile(next, "# Next");
		expect((await runCli(root, "doc", "list", "--plain")).exitCode).toBe(0);
		expect(await readFile(next, "utf8")).toBe("# Next");
	});

	it("supports doc adopt, doc edit, --json/--archived parity, decision accept/reject/supersede/search, and task governing decisions", async () => {
		const projectDir = join(root, "single");
		await mkdir(projectDir, { recursive: true });
		const core = new Core(projectDir);
		await initializeFilesystemTestProject(core, "Single Project");

		await mkdir(join(projectDir, "backlog", "docs", "guides"), { recursive: true });
		await writeFile(
			join(projectDir, "backlog", "docs", "guides", "onboarding.md"),
			"---\nowner: platform\n---\n# Onboarding Notes\n\nFollow decision-1 when configuring storage.\n",
		);

		const adopted = await runCli(projectDir, "doc", "adopt", "./guides/onboarding.md", "-l", "guide, ops, onboarding");
		expect(adopted.exitCode).toBe(0);
		expect(adopted.stdout.toString()).toContain("Adopted document doc-1");
		expect(existsSync(join(projectDir, "backlog", "docs", "guides", "onboarding.md"))).toBe(true);

		const edited = await runCli(
			projectDir,
			"doc",
			"edit",
			"doc-1",
			"--title",
			"Platform Onboarding",
			"--content",
			"Follow decision-1 when configuring storage.",
		);
		expect(edited.exitCode).toBe(0);
		expect(edited.stdout.toString()).toContain("Updated document doc-1");

		const createdDec = await runCli(
			projectDir,
			"decision",
			"create",
			"Use PostgreSQL",
			"--context",
			"Need transactional guarantees",
			"--decision",
			"Use PostgreSQL 16",
		);
		expect(createdDec.exitCode).toBe(0);
		expect(createdDec.stdout.toString()).toContain("Created decision decision-1");

		const accepted = await runCli(projectDir, "decision", "accept", "decision-1");
		expect(accepted.exitCode).toBe(0);
		expect(accepted.stdout.toString()).toContain("Accepted decision decision-1");

		const taskCreated = await runCli(
			projectDir,
			"task",
			"create",
			"Build storage adapter",
			"--doc",
			"doc-1",
			"--decision",
			"decision-1",
		);
		expect(taskCreated.exitCode).toBe(0);

		const docViewJsonRes = await runCli(projectDir, "doc", "view", "doc-1", "--json");
		expect(docViewJsonRes.exitCode).toBe(0);
		const docViewPayload = JSON.parse(docViewJsonRes.stdout.toString());
		expect(docViewPayload.kind).toBe("document-view");
		expect(docViewPayload.document.title).toBe("Platform Onboarding");
		expect(docViewPayload.document.labels).toEqual(["guide", "ops", "onboarding"]);
		expect(docViewPayload.document.capabilities).toMatchObject({
			canEdit: true,
			canArchive: true,
			canAdopt: false,
		});
		expect(docViewPayload.document.referencedBy.tasks.map((t: { id: string }) => t.id)).toEqual(["TASK-1"]);

		const superseded = await runCli(
			projectDir,
			"decision",
			"supersede",
			"decision-1",
			"Use SQLite for embedded mode",
			"--decision",
			"Embed SQLite via Bun",
		);
		expect(superseded.exitCode).toBe(0);
		expect(superseded.stdout.toString()).toContain("Superseded decision decision-1 with decision-2 (created)");

		// Cycle prevention in CLI supersede
		const cycle = await runCli(projectDir, "decision", "supersede", "decision-2", "--with", "decision-1");
		expect(cycle.exitCode).toBe(1);
		expect(cycle.stderr.toString()).toContain("cycle");

		// Task view warns when governing decision-1 was superseded by decision-2
		const taskPlain = await runCli(projectDir, "task", "view", "TASK-1", "--plain");
		expect(taskPlain.exitCode).toBe(0);
		expect(taskPlain.stdout.toString()).toContain("Decisions: decision-1");
		expect(taskPlain.stdout.toString()).toContain("Decision warning:");
		expect(taskPlain.stdout.toString()).toContain("decision-2");

		const taskJson = JSON.parse((await runCli(projectDir, "task", "view", "TASK-1", "--json")).stdout.toString());
		expect(taskJson.task.decisions).toEqual(["decision-1"]);
		expect(taskJson.task.decisionNotices).toEqual([
			expect.objectContaining({
				decisionId: "decision-1",
				status: "superseded",
				activeSuccessorId: "decision-2",
			}),
		]);

		// Incremental task decision link edits
		expect((await runCli(projectDir, "task", "edit", "TASK-1", "--add-decision", "decision-2")).exitCode).toBe(0);
		expect((await runCli(projectDir, "task", "edit", "TASK-1", "--remove-decision", "decision-1")).exitCode).toBe(0);
		const updatedTaskJson = JSON.parse(
			(await runCli(projectDir, "task", "view", "TASK-1", "--json")).stdout.toString(),
		);
		expect(updatedTaskJson.task.decisions).toEqual(["decision-2"]);
		expect(updatedTaskJson.task.decisionNotices).toEqual([]);

		expect((await runCli(projectDir, "task", "edit", "TASK-1", "--clear-decisions")).exitCode).toBe(0);
		expect(
			JSON.parse((await runCli(projectDir, "task", "view", "TASK-1", "--json")).stdout.toString()).task.decisions,
		).toEqual([]);

		// Decision view JSON includes capabilities, lineage, and dynamic backlinks from doc-1 prose
		const dec1Json = JSON.parse(
			(await runCli(projectDir, "decision", "view", "decision-1", "--json")).stdout.toString(),
		);
		expect(dec1Json.decision.status).toBe("superseded");
		expect(dec1Json.decision.lineage).toEqual({
			supersedes: [],
			supersededBy: {
				id: "decision-2",
				title: "Use SQLite for embedded mode",
				status: "accepted",
			},
			activeSuccessor: {
				id: "decision-2",
				title: "Use SQLite for embedded mode",
				status: "accepted",
			},
		});
		expect(dec1Json.decision.referencedBy.documents.map((d: { id: string }) => d.id)).toEqual(["doc-1"]);

		const dec2Json = JSON.parse(
			(await runCli(projectDir, "decision", "view", "decision-2", "--json")).stdout.toString(),
		);
		expect(dec2Json.decision.lineage.supersedes).toEqual([
			{
				id: "decision-1",
				title: "Use PostgreSQL",
				status: "superseded",
			},
		]);

		// Decision search (--plain and --json)
		const decSearchPlain = await runCli(projectDir, "decision", "search", "SQLite");
		expect(decSearchPlain.exitCode).toBe(0);
		expect(decSearchPlain.stdout.toString()).toContain("decision-2 - Use SQLite for embedded mode");
		expect(decSearchPlain.stdout.toString()).toMatch(/\[score [0-1]\.\d{3}]/);
		expect(decSearchPlain.stdout.toString()).not.toContain("View:");

		const decSearchJson = JSON.parse(
			(await runCli(projectDir, "decision", "search", "SQLite", "--json")).stdout.toString(),
		);
		expect(decSearchJson.kind).toBe("decision-search");
		expect(decSearchJson.results[0].decision.id).toBe("decision-2");

		// Decision reject + archive + --archived list
		const dec3 = await runCli(projectDir, "decision", "create", "Use MongoDB");
		expect(dec3.stdout.toString()).toContain("decision-3");
		expect((await runCli(projectDir, "decision", "reject", "decision-3")).exitCode).toBe(0);
		expect((await runCli(projectDir, "decision", "archive", "decision-3")).exitCode).toBe(0);
		const archivedDecisions = JSON.parse(
			(await runCli(projectDir, "decision", "list", "--archived", "--json")).stdout.toString(),
		);
		expect(archivedDecisions.decisions.map((d: { id: string }) => d.id)).toEqual(["decision-3"]);
		expect(archivedDecisions.decisions[0].archived).toBe(true);

		expect((await runCli(projectDir, "doc", "archive", "doc-1")).exitCode).toBe(0);
		const archivedDocs = JSON.parse(
			(await runCli(projectDir, "doc", "list", "--archived", "--json")).stdout.toString(),
		);
		expect(archivedDocs.documents.map((d: { id: string }) => d.id)).toEqual(["doc-1"]);
		expect(archivedDocs.documents[0].archived).toBe(true);
	});

	it("aggregates workspace docs and decisions, resolves unique views, refuses ambiguous views, and promotes/demotes docs with exclusive assets", async () => {
		const workspaceDir = join(root, "workspace");
		const feDir = join(workspaceDir, "shop-fe");
		const beDir = join(workspaceDir, "shop-be");
		await mkdir(feDir, { recursive: true });
		await mkdir(beDir, { recursive: true });

		const feCore = new Core(feDir);
		const beCore = new Core(beDir);
		await initializeFilesystemTestProject(feCore, "Shop Frontend");
		await initializeFilesystemTestProject(beCore, "Shop Backend");

		await mkdir(join(workspaceDir, "backlog"), { recursive: true });
		await writeFile(
			join(workspaceDir, "backlog", "config.yml"),
			'project_name: "Commerce Workspace"\nprojects:\n  - ./shop-fe\n  - ./shop-be\n',
		);

		const wsCore = await openWorkspaceRecords(workspaceDir);
		await wsCore.createDocumentFromInput({ title: "Workspace Charter", content: "Shared rules" });
		await feCore.createDocumentFromInput({
			title: "Frontend Architecture",
			path: "guides",
			labels: ["architecture", "frontend"],
			content: "FE doc",
		});
		await feCore.createDocumentFromInput({
			title: "Unique Frontend Runbook",
			content: "![exclusive](assets/exclusive.png)\n![shared](assets/shared.png)",
			path: "runbooks",
		});
		await feCore.createDocumentFromInput({
			title: "Keep Shared Asset",
			content: "Still uses ![shared](assets/shared.png)",
		});
		await beCore.createDocumentFromInput({ title: "Backend Architecture", content: "BE doc" });

		await feCore.saveAsset({ filename: "exclusive.png", bytes: PNG_1 });
		await feCore.saveAsset({ filename: "shared.png", bytes: PNG_2 });

		await wsCore.createDecisionFromInput({ title: "Use Monorepo", status: "accepted" });
		await feCore.createDecisionFromInput({ title: "Use React", status: "accepted" });
		await feCore.createDecisionFromInput({ title: "Unique FE State Choice", status: "proposed" });

		// Aggregated workspace doc list
		const docListRes = await runCli(workspaceDir, "doc", "list", "--json");
		expect(docListRes.exitCode).toBe(0);
		const docListPayload = JSON.parse(docListRes.stdout.toString());
		expect(docListPayload.kind).toBe("document-list");
		expect(docListPayload.documents.map((d: { project: string; id: string }) => `${d.project}:${d.id}`)).toEqual([
			".:doc-1",
			"shop-fe:doc-1",
			"shop-fe:doc-3",
			"shop-fe:doc-2",
			"shop-be:doc-1",
		]);

		// Aggregated workspace doc list filtered by --labels
		const labeledWsDocs = JSON.parse(
			(await runCli(workspaceDir, "doc", "list", "--labels", "FRONTEND,architecture", "--json")).stdout.toString(),
		);
		expect(labeledWsDocs.documents.map((d: { project: string; id: string }) => `${d.project}:${d.id}`)).toEqual([
			"shop-fe:doc-1",
		]);

		// Narrowing to workspace root only (--project .) vs child project (--project shop-be)
		const rootOnlyDocs = JSON.parse(
			(await runCli(workspaceDir, "--project", ".", "doc", "list", "--json")).stdout.toString(),
		);
		expect(rootOnlyDocs.kind).toBe("document-list");
		expect(rootOnlyDocs.documents.map((d: { id: string }) => d.id)).toEqual(["doc-1"]);

		const beOnlyDocs = JSON.parse(
			(await runCli(workspaceDir, "--project", "shop-be", "doc", "list", "--json")).stdout.toString(),
		);
		expect(beOnlyDocs.documents.map((d: { id: string }) => d.id)).toEqual(["doc-1"]);

		// Ambiguous doc-1 fails closed listing matching projects
		const ambiguousDocView = await runCli(workspaceDir, "doc", "view", "doc-1", "--plain");
		expect(ambiguousDocView.exitCode).toBe(1);
		expect(ambiguousDocView.stderr.toString()).toContain("exists in multiple projects (., shop-fe, shop-be)");
		expect(ambiguousDocView.stderr.toString()).toContain("--project");

		// Unique doc-2 in shop-fe resolves automatically from workspace root
		const uniqueDocView = await runCli(workspaceDir, "doc", "view", "doc-2", "--json");
		expect(uniqueDocView.exitCode).toBe(0);
		expect(JSON.parse(uniqueDocView.stdout.toString())).toMatchObject({
			project: "shop-fe",
			treePath: "shop-fe",
			kind: "document-view",
			document: { id: "doc-2", title: "Unique Frontend Runbook" },
		});

		// Aggregated workspace decision list + view resolution
		const decListPayload = JSON.parse((await runCli(workspaceDir, "decision", "list", "--json")).stdout.toString());
		expect(decListPayload.kind).toBe("decision-list");
		expect(decListPayload.decisions.map((d: { project: string; id: string }) => `${d.project}:${d.id}`)).toEqual([
			".:decision-1",
			"shop-fe:decision-1",
			"shop-fe:decision-2",
		]);

		const ambiguousDecView = await runCli(workspaceDir, "decision", "view", "decision-1", "--plain");
		expect(ambiguousDecView.exitCode).toBe(1);
		expect(ambiguousDecView.stderr.toString()).toContain("exists in multiple projects (., shop-fe)");

		const uniqueDecView = await runCli(workspaceDir, "decision", "view", "decision-2", "--json");
		expect(uniqueDecView.exitCode).toBe(0);
		expect(JSON.parse(uniqueDecView.stdout.toString())).toMatchObject({
			project: "shop-fe",
			decision: { id: "decision-2", title: "Unique FE State Choice" },
		});

		const wsDocSearch = await runCli(workspaceDir, "doc", "search", "Runbook");
		expect(wsDocSearch.exitCode).toBe(0);
		expect(wsDocSearch.stdout.toString()).toContain("doc-2 - Unique Frontend Runbook");
		expect(wsDocSearch.stdout.toString()).toMatch(/\[score [0-1]\.\d{3}]/);
		expect(wsDocSearch.stdout.toString()).not.toContain("View:");

		const wsDecSearch = await runCli(workspaceDir, "decision", "search", "Monorepo");
		expect(wsDecSearch.exitCode).toBe(0);
		expect(wsDecSearch.stdout.toString()).toContain("decision-1 - Use Monorepo");
		expect(wsDecSearch.stdout.toString()).toMatch(/\[score [0-1]\.\d{3}]/);
		expect(wsDecSearch.stdout.toString()).not.toContain("View:");

		// Promote shop-fe/doc-2 to workspace: moves exclusive.png to workspace and copies shared.png while keeping shared.png in shop-fe!
		const promoted = await runCli(workspaceDir, "doc", "promote", "doc-2", "--project", "shop-fe");
		expect(promoted.exitCode).toBe(0);
		expect(promoted.stdout.toString()).toContain("Promoted shop-fe/doc-2 to workspace as doc-2.");

		expect(await feCore.getDocument("doc-2")).toBeNull();
		const wsDoc2 = await wsCore.getDocument("doc-2");
		expect(wsDoc2).toMatchObject({
			id: "doc-2",
			title: "Unique Frontend Runbook",
			path: "runbooks/Unique-Frontend-Runbook.md",
			sourceProject: "shop-fe",
			sourceDocumentId: "doc-2",
		});
		expect(existsSync(join(feDir, "backlog", "assets", "exclusive.png"))).toBe(false);
		expect(existsSync(join(feDir, "backlog", "assets", "shared.png"))).toBe(true);
		expect(existsSync(join(workspaceDir, "backlog", "assets", "exclusive.png"))).toBe(true);
		expect(existsSync(join(workspaceDir, "backlog", "assets", "shared.png"))).toBe(true);

		// Demote workspace doc-2 without --project returns it to shop-fe (its recorded source_project) along with exclusive assets!
		const demoted = await runCli(workspaceDir, "doc", "demote", "doc-2");
		expect(demoted.exitCode).toBe(0);
		expect(demoted.stdout.toString()).toContain("Demoted doc-2 to shop-fe/doc-2.");
		expect(await wsCore.getDocument("doc-2")).toBeNull();
		expect(await feCore.getDocument("doc-2")).toMatchObject({
			id: "doc-2",
			title: "Unique Frontend Runbook",
			path: "runbooks/Unique-Frontend-Runbook.md",
		});
		expect(existsSync(join(workspaceDir, "backlog", "assets", "exclusive.png"))).toBe(false);
		expect(existsSync(join(feDir, "backlog", "assets", "exclusive.png"))).toBe(true);
		expect(await readFile(join(feDir, "backlog", "assets", "exclusive.png"))).toEqual(PNG_1);
	});
});
