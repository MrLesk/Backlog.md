import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, realpath, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { openWorkspaceRecords, promoteWorkspaceDecision } from "../core/workspace-records.ts";
import { findBacklogRoot } from "../utils/find-backlog-root.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

const cli = getTestCliPath();
let root: string;
let folder: string;
let manifest: string;
let project: Core;
beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("workspace-records"));
	folder = join(root, "team");
	manifest = join(folder, "backlog-workspace.yml");
	await mkdir(folder);
	const path = join(root, "api");
	await mkdir(path);
	project = new Core(path);
	await initializeFilesystemTestProject(project, "API");
	await writeFile(manifest, "projects:\n  api: {path: ../api}\n");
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
	it("reads before initialization and keeps workspace docs out of project commands after saving", async () => {
		expect(await run(folder, "workspace", "doc", "list", "--plain")).toContain("No docs");
		expect(existsSync(join(folder, "backlog"))).toBe(false);
		expect(await run(folder, "workspace", "doc", "create", "Shared notes")).toContain("doc-1");
		await run(folder, "workspace", "doc", "update", "doc-1", "--content", "Applies across projects");
		expect(await run(folder, "workspace", "doc", "view", "doc-1", "--plain")).toContain("Applies across projects");
		expect(await findBacklogRoot(folder)).toBeNull();
		expect(existsSync(join(folder, "backlog", "config.yml"))).toBe(false);
		expect(await run(project.filesystem.rootDir, "doc", "list", "--plain")).toContain("No docs");
		expect(await run(folder, "workspace", "list", "--plain")).toContain("API (api)");
	});
	it.each([".backlog", "knowledge/shared"])("stores records in the manifest-relative %s folder", async (path) => {
		await writeFile(manifest, `backlog_directory: ${path}\nprojects: {}\n`);
		await run(root, "workspace", "decision", "create", "Use UTC", "--file", manifest);
		await run(
			root,
			"workspace",
			"decision",
			"edit",
			"decision-1",
			"--decision",
			"Use UTC everywhere",
			"--file",
			manifest,
		);
		expect(await readFile(join(folder, path, "decisions", "decision-1 - Use-UTC.md"), "utf8")).toContain(
			"Use UTC everywhere",
		);
		expect(existsSync(join(root, "backlog"))).toBe(false);
	});
	it("moves a single project decision, retaining its Markdown and preventing ID collisions", async () => {
		const workspace = await openWorkspaceRecords(manifest);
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
		expect(await run(folder, "workspace", "decision", "promote", "api", source.id)).toContain("decision-2");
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
		await expect(promoteWorkspaceDecision(manifest, "api", source.id)).rejects.toThrow("No active decision");
		expect((await workspace.listDecisions()).length).toBe(2);
	});
	it("rejects shared project storage and a changed project selection before moving anything", async () => {
		const source = await project.createDecisionFromInput({ title: "Private choice" });
		await expect(promoteWorkspaceDecision(manifest, "api", source.id, join(root, "other"))).rejects.toThrow(
			"different checkout",
		);
		await writeFile(manifest, "projects:\n  collision: {path: .}\n");
		await initializeFilesystemTestProject(new Core(folder), "Colocated project");
		await expect(openWorkspaceRecords(manifest)).rejects.toThrow("overlap");
		expect(await project.getDecision(source.id)).toMatchObject({ title: "Private choice" });
	});
	it("keeps a config-only project from switching its data folder after a workspace write", async () => {
		await writeFile(join(folder, "backlog.config.yml"), "project_name: Independent\n");
		await expect(openWorkspaceRecords(manifest)).rejects.toThrow("overlap");
		expect(existsSync(join(folder, "backlog"))).toBe(false);
	});
	it("refuses a workspace records folder linked into a project", async () => {
		await mkdir(join(folder, "backlog"));
		await symlink(project.filesystem.decisionsDir, join(folder, "backlog", "decisions"), "junction");
		await expect(openWorkspaceRecords(manifest)).rejects.toThrow("overlap");
		expect(await project.listDecisions()).toHaveLength(0);
	});
	it.each([true, false])(
		"finishes an interrupted promotion without allocating a second ID (source still present: %s)",
		async (sourcePresent) => {
			const workspace = await openWorkspaceRecords(manifest);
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
			expect(await promoteWorkspaceDecision(manifest, "api", source.id)).toMatchObject({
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
		await expect(promoteWorkspaceDecision(manifest, "api", source.id)).rejects.toThrow("Finish promoting");
		expect(await (await openWorkspaceRecords(manifest)).listDecisions()).toHaveLength(0);
		await project.promoteTaskAnswer(task.id, 1);
		expect(await promoteWorkspaceDecision(manifest, "api", source.id)).toMatchObject({
			sourceQuestion: { taskId: task.id, index: 1 },
			sourceDecisionId: source.id,
			sourceProject: "api",
		});
	});
	it("keeps incoming project replacements from pointing to a reused ID", async () => {
		const older = await project.createDecisionFromInput({ title: "Original" });
		const newer = await project.createDecisionFromInput({ title: "Replacement" });
		await project.updateDecisionFromInput(older.id, { supersededBy: newer.id });
		await expect(promoteWorkspaceDecision(manifest, "api", newer.id)).rejects.toThrow(
			`Project decision ${older.id} names ${newer.id}`,
		);
		expect(await project.getDecision(newer.id)).toMatchObject({ title: "Replacement" });
		const otherFolder = join(root, "client");
		const otherManifest = join(otherFolder, "backlog-workspace.yml");
		await mkdir(otherFolder);
		await writeFile(otherManifest, "projects:\n  api: {path: ../api}\n");
		await expect(promoteWorkspaceDecision(manifest, "api", older.id)).rejects.toThrow("superseded-by");
		await project.archiveContentRecord("decision", older.id);
		await expect(promoteWorkspaceDecision(otherManifest, "api", "DECISION-0002")).rejects.toThrow("Restore");
		expect(await (await openWorkspaceRecords(manifest)).listDecisions()).toHaveLength(0);
		expect(await (await openWorkspaceRecords(otherManifest)).listDecisions()).toHaveLength(0);

		await run(project.filesystem.rootDir, "decision", "restore", older.id);
		await run(project.filesystem.rootDir, "decision", "edit", older.id, "--superseded-by", "");
		const moved = await promoteWorkspaceDecision(manifest, "api", older.id);
		const replacement = await promoteWorkspaceDecision(manifest, "api", newer.id);
		await run(folder, "workspace", "decision", "edit", moved.id, "--superseded-by", replacement.id);
		expect(await (await openWorkspaceRecords(manifest)).getDecision(moved.id)).toMatchObject({
			supersededBy: replacement.id,
		});
	});
});
