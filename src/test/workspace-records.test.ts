import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, readFile, realpath, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import {
	demoteWorkspaceDecision,
	demoteWorkspaceDocument,
	openWorkspaceRecords,
	promoteWorkspaceDecision,
	promoteWorkspaceDocument,
} from "../core/workspace-records.ts";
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
	});
});
