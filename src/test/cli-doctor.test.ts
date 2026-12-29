import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { chmod, mkdir, readdir, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { serializeDecision, serializeDocument, serializeTask } from "../markdown/serializer.ts";
import { EntityType, type Task } from "../types/index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, safeCleanup } from "./test-utils.ts";

const cliPath = getTestCliPath();
let testDir: string;
let core: Core;

function makeTask(id: string, title: string): Task {
	return {
		id,
		title,
		status: "To Do",
		assignee: [],
		createdDate: "2026-01-01",
		labels: [],
		dependencies: [],
		rawContent: `## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\n${title} content with TASK-1 reference.\n<!-- SECTION:DESCRIPTION:END -->`,
	};
}

async function removeDuplicateTasks(): Promise<void> {
	await unlink(join(core.filesystem.tasksDir, "task-01 - Beta.md"));
	await unlink(join(core.filesystem.archiveTasksDir, "task-001 - Gamma.md"));
}

async function writeDocument(relativePath: string, id: string, title: string): Promise<void> {
	const filePath = join(core.filesystem.docsDir, ...relativePath.split("/"));
	await mkdir(join(filePath, ".."), { recursive: true });
	await Bun.write(filePath, serializeDocument({ id, title, createdDate: "2026-01-01 00:00", rawContent: title }));
}

async function writeDecision(filename: string, id: string, title: string): Promise<void> {
	await mkdir(core.filesystem.decisionsDir, { recursive: true });
	await Bun.write(
		join(core.filesystem.decisionsDir, filename),
		serializeDecision({
			id,
			title,
			date: "2026-01-01 00:00",
			status: "proposed",
			context: "",
			decision: "",
			consequences: "",
			rawContent: "",
		}),
	);
}

/** The header that Git leaves after two branches changed the status of one task. */
function conflictedTask(id: string, title: string): string {
	return serializeTask(makeTask(id, title)).replace(
		"status: To Do\n",
		"<<<<<<< HEAD\nstatus: Done\n=======\nstatus: In Progress\n>>>>>>> feature\n",
	);
}

async function readTaskFolders(): Promise<Map<string, string>> {
	const files = new Map<string, string>();
	for (const folder of [core.filesystem.tasksDir, core.filesystem.archiveTasksDir]) {
		for (const name of await readdir(folder)) files.set(name, await Bun.file(join(folder, name)).text());
	}
	return files;
}

async function writeDuplicateTasks(): Promise<void> {
	await Bun.write(join(core.filesystem.tasksDir, "task-1 - Alpha.md"), serializeTask(makeTask("TASK-1", "Alpha")));
	await Bun.write(join(core.filesystem.tasksDir, "task-01 - Beta.md"), serializeTask(makeTask("TASK-01", "Beta")));
	await Bun.write(
		join(core.filesystem.archiveTasksDir, "task-001 - Gamma.md"),
		serializeTask(makeTask("TASK-001", "Gamma")),
	);
}

beforeEach(async () => {
	testDir = createUniqueTestDir("cli-doctor");
	await mkdir(testDir, { recursive: true });
	core = new Core(testDir);
	await core.filesystem.ensureBacklogStructure();
	await core.filesystem.saveConfig({
		projectName: "CLI doctor",
		statuses: ["To Do", "In Progress", "Done"],
		labels: [],
		dateFormat: "YYYY-MM-DD",
		remoteOperations: false,
		checkActiveBranches: false,
		autoCommit: false,
	});
	await writeDuplicateTasks();
});

afterEach(async () => {
	core.disposeSearchService();
	core.disposeContentStore();
	await safeCleanup(testDir);
});

describe("backlog doctor", () => {
	it("prints a path-qualified human repair preview without agent instructions", async () => {
		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Repair preview (no files changed)");
		expect(output).toContain("backlog/tasks/task-01 - Beta.md");
		expect(output).toContain("backlog/archive/tasks/task-001 - Gamma.md");
		expect(output).toContain("References requiring human review");
		expect(output.toLowerCase()).not.toContain("copy repair instructions");
		expect(output.toLowerCase()).not.toContain("agent");
	});

	it("repairs all duplicates noninteractively only with explicit --fix --yes", async () => {
		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(0);
		expect(output).toContain("Repaired 2 duplicate task files");
		expect(output).toContain("Verification passed");
		expect((await core.previewDuplicateTaskIdRepair()).groups).toEqual([]);
	});

	it("keeps a non-zero exit when repairable task duplicates are fixed but draft findings remain", async () => {
		const draftsDir = await core.filesystem.getDraftsDir();
		await Bun.write(
			join(draftsDir, "draft-1 - Alpha.md"),
			serializeTask({ ...makeTask("DRAFT-1", "Alpha"), status: "Draft" }),
		);
		await Bun.write(
			join(draftsDir, "draft-01 - Beta.md"),
			serializeTask({ ...makeTask("DRAFT-01", "Beta"), status: "Draft" }),
		);

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Repaired 2 duplicate task files");
		expect(output).toContain("Duplicate draft IDs (diagnostic only):");
		expect(output).toContain("draft-01 - Beta.md");
		expect(output).toContain("Rename one file to a distinct numeric id, then make its frontmatter agree.");
		expect(output).toContain("Draft identity findings remain diagnostic-only and still require manual review.");
		expect((await core.previewDuplicateTaskIdRepair()).groups).toEqual([]);

		const remainingDrafts = (await readdir(draftsDir)).sort();
		expect(remainingDrafts).toEqual(["draft-01 - Beta.md", "draft-1 - Alpha.md"]);
	});

	it("accepts a checkout without a drafts directory and leaves it absent", async () => {
		await removeDuplicateTasks();
		const draftsDir = await core.filesystem.getDraftsDir();
		await rmdir(draftsDir);

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		expect(result.exitCode).toBe(0);
		await expect(readdir(draftsDir)).rejects.toMatchObject({ code: "ENOENT" });
	});

	it.skipIf(process.platform === "win32")(
		"surfaces an unscannable drafts directory as a finding instead of reporting healthy",
		async () => {
			await removeDuplicateTasks();
			const draftsDir = await core.filesystem.getDraftsDir();
			// chmod is a no-op for root, so confirm the directory really became unreadable first.
			await chmod(draftsDir, 0o000);
			const reallyLocked = await Array.fromAsync(new Bun.Glob("draft-*.md").scan({ cwd: draftsDir }))
				.then(() => false)
				.catch(() => true);

			if (!reallyLocked) {
				// Permissions could not block the scan here; assert doctor stays healthy either way.
				const healthy = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
				await chmod(draftsDir, 0o755);
				expect(healthy.exitCode).toBe(0);
				return;
			}

			let result: { exitCode: number; stdout: Uint8Array; stderr: Uint8Array };
			try {
				result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
			} finally {
				await chmod(draftsDir, 0o755);
			}
			const output = `${result.stdout}${result.stderr}`;
			expect(result.exitCode).toBe(1);
			expect(output).not.toContain("No duplicate IDs, self-referential dependencies, or dependency cycles found.");
			expect(output).toContain("Unreadable draft files or directories");
			expect(output).toContain("backlog/drafts");
		},
	);

	it("requires --fix when --yes is supplied", async () => {
		const result = await $`bun ${cliPath} doctor --yes`.cwd(testDir).quiet().nothrow();
		expect(result.exitCode).toBe(1);
		expect(result.stderr.toString()).toContain("--yes can only be used together with --fix");
	});

	it("reports cross-branch collisions as diagnostic-only", async () => {
		await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet();
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Missing test config");
		config.checkActiveBranches = true;
		config.activeBranchDays = 30;
		config.remoteOperations = false;
		await core.filesystem.saveConfig(config);
		await $`git init -b main`.cwd(testDir).quiet();
		const alphaPath = join(core.filesystem.tasksDir, "task-20 - Branch Alpha.md");
		await Bun.write(alphaPath, serializeTask(makeTask("TASK-20", "Branch Alpha")));
		await $`git add .`.cwd(testDir).quiet();
		await $`git commit -m "main task"`.cwd(testDir).quiet();
		await $`git switch -c feature`.cwd(testDir).quiet();
		await unlink(alphaPath);
		await Bun.write(
			join(core.filesystem.tasksDir, "task-20 - Branch Beta.md"),
			serializeTask(makeTask("TASK-20", "Branch Beta")),
		);
		await $`git add -A`.cwd(testDir).quiet();
		await $`git commit -m "feature task"`.cwd(testDir).quiet();
		await $`git switch main`.cwd(testDir).quiet();

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Possible cross-branch ID collisions (diagnostic only)");
		expect(output).toContain("feature:backlog/tasks/task-20 - Branch Beta.md");
		expect(output).toContain("will not edit another branch");
	});

	it.skipIf(process.platform === "win32")(
		"reports an incomplete reference scan instead of claiming no references",
		async () => {
			const docsDir = join(core.filesystem.backlogDir, "docs");
			const unreadablePath = join(docsDir, "unreadable.md");
			await mkdir(docsDir, { recursive: true });
			await Bun.write(unreadablePath, "See TASK-1");
			await chmod(unreadablePath, 0o000);

			const result = await (async () => {
				try {
					return await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
				} finally {
					await chmod(unreadablePath, 0o600);
				}
			})();

			const output = `${result.stdout}${result.stderr}`;
			expect(result.exitCode).toBe(1);
			expect(output).toContain("Reference scan incomplete; repair is blocked");
			expect(output).toContain("Reference scan could not read backlog/docs/unreadable.md");
			expect(output).not.toContain("No textual references");
			expect(output).toContain("Resolve the blocked reasons above");
			expect(output).not.toContain("backlog doctor --fix");
		},
	);

	it("mentions a task prefix that collides with a reserved system prefix", async () => {
		await removeDuplicateTasks();
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Missing test config");
		config.prefixes = { task: "draft" };
		await core.filesystem.saveConfig(config);

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain('Task prefix "draft" collides with a reserved prefix');
		expect(output).toContain("There is no automated migration");
		expect(output.toLowerCase()).not.toContain("re-initialize");
		expect(output).not.toContain("No duplicate IDs, self-referential dependencies, or dependency cycles found.");
	});

	it("does not auto-repair duplicates when the task prefix is reserved", async () => {
		await unlink(join(core.filesystem.tasksDir, "task-1 - Alpha.md"));
		await unlink(join(core.filesystem.tasksDir, "task-01 - Beta.md"));
		await unlink(join(core.filesystem.archiveTasksDir, "task-001 - Gamma.md"));
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Missing test config");
		config.prefixes = { task: "draft" };
		await core.filesystem.saveConfig(config);

		const draftTaskAlpha = join(core.filesystem.tasksDir, "draft-1 - Alpha.md");
		const draftTaskBeta = join(core.filesystem.tasksDir, "draft-01 - Beta.md");
		const realDraft = join(await core.filesystem.getDraftsDir(), "draft-2 - Real draft.md");
		await Bun.write(draftTaskAlpha, serializeTask(makeTask("DRAFT-1", "Alpha")));
		await Bun.write(draftTaskBeta, serializeTask(makeTask("DRAFT-01", "Beta")));
		await Bun.write(realDraft, serializeTask(makeTask("DRAFT-2", "Real draft")));
		const alphaBefore = await Bun.file(draftTaskAlpha).text();
		const betaBefore = await Bun.file(draftTaskBeta).text();
		const draftBefore = await Bun.file(realDraft).text();

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain('Task prefix "draft" collides with a reserved prefix');
		expect(output).toContain("Resolve the reserved task prefix before running --fix.");
		expect(output).not.toContain("Repaired");
		expect(await Bun.file(draftTaskAlpha).text()).toBe(alphaBefore);
		expect(await Bun.file(draftTaskBeta).text()).toBe(betaBefore);
		expect(await Bun.file(realDraft).text()).toBe(draftBefore);
	});

	it("does not fail task list solely because the task prefix is reserved", async () => {
		await unlink(join(core.filesystem.tasksDir, "task-1 - Alpha.md"));
		await unlink(join(core.filesystem.tasksDir, "task-01 - Beta.md"));
		await unlink(join(core.filesystem.archiveTasksDir, "task-001 - Gamma.md"));
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Missing test config");
		config.prefixes = { task: "draft" };
		await core.filesystem.saveConfig(config);
		await Bun.write(join(core.filesystem.tasksDir, "draft-1 - Hello.md"), serializeTask(makeTask("DRAFT-1", "Hello")));

		const result = await $`bun ${cliPath} task list --plain`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(0);
		expect(output).toContain("Hello");
	});
});

describe("unreadable task files", () => {
	it("lists each file on the board, completed or archived with the reason", async () => {
		await removeDuplicateTasks();
		await mkdir(core.filesystem.completedTasksDir, { recursive: true });
		await Bun.write(join(core.filesystem.tasksDir, "task-2 - Conflict.md"), conflictedTask("TASK-2", "Conflict"));
		await Bun.write(
			join(core.filesystem.completedTasksDir, "task-3 - Colon.md"),
			"---\nid: TASK-3\ntitle: Colon: in the title\nstatus: Done\n---\n",
		);
		await Bun.write(
			join(core.filesystem.archiveTasksDir, "task-4 - Mapping.md"),
			"---\nid: TASK-4\ntitle: Mapping\nstatus: To Do\ndependencies:\n  - task: TASK-1\n---\n",
		);

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).not.toContain("No duplicate IDs");
		expect(output).toMatch(/backlog\/tasks\/task-2 - Conflict\.md: .+\(line 5\)/);
		expect(output).toMatch(/backlog\/completed\/task-3 - Colon\.md: .+\(line 3\)/);
		expect(output).toMatch(/backlog\/archive\/tasks\/task-4 - Mapping\.md: .+dependencies/);
	});

	it("does not repair duplicate task IDs while the ID in an unreadable task file is unknown", async () => {
		// Without the check, the repair gives the free-looking TASK-2 to one of the duplicates.
		await Bun.write(join(core.filesystem.tasksDir, "task-2 - Conflict.md"), conflictedTask("TASK-2", "Conflict"));
		const before = await readTaskFolders();

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(await readTaskFolders()).toEqual(before);
		expect(result.exitCode).toBe(1);
		expect(output.slice(output.indexOf("Repair is blocked"))).toContain("backlog/tasks/task-2 - Conflict.md");
	});

	it("repairs duplicate documents but keeps a non-zero exit for an unreadable task file", async () => {
		await removeDuplicateTasks();
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		await writeDocument("doc-01 - Beta.md", "doc-01", "Beta");
		await Bun.write(join(core.filesystem.tasksDir, "task-2 - Conflict.md"), conflictedTask("TASK-2", "Conflict"));

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		expect(result.stdout.toString()).toContain("Repaired 1 duplicate document file");
		expect(result.exitCode).toBe(1);
	});

	it("names the files on stderr of task list and search and keeps the output of the readable tasks", async () => {
		await removeDuplicateTasks();
		const reads = [
			["task", "list", "--plain"],
			["task", "list", "--json"],
			["search", "Alpha", "--plain"],
			["search", "Alpha", "--json"],
		];
		const read = (args: string[]) => $`bun ${cliPath} ${args}`.cwd(testDir).quiet().nothrow();
		const healthy = await Promise.all(reads.map(read));
		await Bun.write(join(core.filesystem.tasksDir, "task-2 - Conflict.md"), conflictedTask("TASK-2", "Conflict"));
		const damaged = await Promise.all(reads.map(read));

		for (const [index, args] of reads.entries()) {
			const [before, after] = [healthy[index], damaged[index]];
			expect(before?.stderr.toString(), args.join(" ")).toBe("");
			expect(after?.exitCode, args.join(" ")).toBe(0);
			expect(after?.stdout.toString(), args.join(" ")).toBe(before?.stdout.toString() ?? "");
			expect(after?.stderr.toString(), args.join(" ")).toContain("backlog/tasks/task-2 - Conflict.md");
			expect(after?.stderr.toString(), args.join(" ")).toContain("Run 'backlog doctor'");
		}
	});
});

describe("CLI collision safety", () => {
	it("diagnoses collisions in plain list and search output", async () => {
		const list = await $`bun ${cliPath} task list --plain`.cwd(testDir).quiet().nothrow();
		const search = await $`bun ${cliPath} search Alpha --plain`.cwd(testDir).quiet().nothrow();
		for (const result of [list, search]) {
			const output = `${result.stdout}${result.stderr}`;
			expect(result.exitCode).toBe(1);
			expect(output).toContain("duplicate task ID");
			expect(output).toContain("backlog doctor");
			expect(output).toContain("backlog/tasks/task-1 - Alpha.md");
		}
	});

	it("blocks ambiguous reads and mutations without changing either file", async () => {
		const alphaPath = join(core.filesystem.tasksDir, "task-1 - Alpha.md");
		const betaPath = join(core.filesystem.tasksDir, "task-01 - Beta.md");
		const alphaBefore = await Bun.file(alphaPath).text();
		const betaBefore = await Bun.file(betaPath).text();
		const view = await $`bun ${cliPath} task view TASK-1 --plain`.cwd(testDir).quiet().nothrow();
		const edit = await $`bun ${cliPath} task edit TASK-1 --title Changed`.cwd(testDir).quiet().nothrow();

		for (const result of [view, edit]) {
			const output = `${result.stdout}${result.stderr}`;
			expect(result.exitCode).toBe(1);
			expect(output).toContain("is ambiguous");
			expect(output).toContain("task-1 - Alpha.md");
			expect(output).toContain("task-01 - Beta.md");
		}
		expect(await Bun.file(alphaPath).text()).toBe(alphaBefore);
		expect(await Bun.file(betaPath).text()).toBe(betaBefore);
	});

	it("blocks board export before a collapsed view can overwrite the destination", async () => {
		const outputPath = join(testDir, "Collision-board.md");
		await Bun.write(outputPath, "sentinel board content");

		const result = await $`bun ${cliPath} board export Collision-board.md --force`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("duplicate task ID");
		expect(output).toContain("backlog/tasks/task-1 - Alpha.md");
		expect(output).toContain("backlog/archive/tasks/task-001 - Gamma.md");
		expect(await Bun.file(outputPath).text()).toBe("sentinel board content");
	});
});

describe("dependency defects", () => {
	beforeEach(async () => {
		await removeDuplicateTasks();
	});

	it("reports existing self-dependencies and cycles without changing files", async () => {
		await Bun.write(
			join(core.filesystem.tasksDir, "task-2 - Selfy.md"),
			serializeTask({ ...makeTask("TASK-2", "Selfy"), dependencies: ["task-2"] }),
		);
		await Bun.write(
			join(core.filesystem.tasksDir, "task-3 - CycleA.md"),
			serializeTask({ ...makeTask("TASK-3", "CycleA"), dependencies: ["TASK-4", "TASK-5"] }),
		);
		await Bun.write(
			join(core.filesystem.tasksDir, "task-4 - CycleB.md"),
			serializeTask({ ...makeTask("TASK-4", "CycleB"), dependencies: ["TASK-3"] }),
		);
		await Bun.write(
			join(core.filesystem.tasksDir, "task-5 - CycleC.md"),
			serializeTask({ ...makeTask("TASK-5", "CycleC"), dependencies: ["TASK-3"] }),
		);

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Self-referential dependencies (diagnostic only):");
		expect(output).toContain('TASK-2 depends on itself (recorded as "task-2")');
		expect(output).toContain("Dependency cycles (diagnostic only):");
		expect(output).toContain("TASK-3 -> TASK-4 -> TASK-3");
		// One cycle is one finding, not one per participating task.
		expect(output).not.toContain("TASK-4 -> TASK-3 -> TASK-4");
		// A distinct cycle sharing TASK-3 is still its own finding.
		expect(output).toContain("TASK-5 -> TASK-3 -> TASK-5");
		expect(output).not.toContain("No duplicate IDs, self-referential dependencies, or dependency cycles found.");

		// Report-only: the defective files are untouched.
		expect((await core.filesystem.loadTask("TASK-2"))?.dependencies).toEqual(["task-2"]);
		expect((await core.filesystem.loadTask("TASK-3"))?.dependencies).toEqual(["TASK-4", "TASK-5"]);
	});

	it("points at restore for a dependency defect on an archived task, and following the advice clears it", async () => {
		await Bun.write(
			join(core.filesystem.archiveTasksDir, "task-2 - Archived-selfy.md"),
			serializeTask({ ...makeTask("TASK-2", "Archived selfy"), dependencies: ["TASK-2"] }),
		);

		const report = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${report.stdout}${report.stderr}`;
		expect(report.exitCode).toBe(1);
		expect(output).toContain("TASK-2 depends on itself");
		expect(output).toContain(
			"'backlog task edit <id> --dep <ids>' (or --clear-deps). Restore an archived task first: 'backlog task restore <id>'.",
		);
		expect(output).not.toContain("edit the file directly");

		expect(await core.restoreTask("task-2")).toBe(true);
		await core.updateTaskFromInput("task-2", { dependencies: [] }, false);
		const clean = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		expect(clean.exitCode).toBe(0);
		expect(`${clean.stdout}${clean.stderr}`).not.toContain("depends on itself");
	});

	it("keeps a non-zero exit when duplicates are repaired but dependency findings remain", async () => {
		await writeDuplicateTasks();
		await Bun.write(
			join(core.filesystem.tasksDir, "task-7 - Selfy.md"),
			serializeTask({ ...makeTask("TASK-7", "Selfy"), dependencies: ["TASK-7"] }),
		);

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Repaired 2 duplicate task files");
		expect(output).toContain("Dependency findings remain diagnostic-only and still require manual repair.");
		expect((await core.filesystem.loadTask("TASK-7"))?.dependencies).toEqual(["TASK-7"]);
	});

	it("exits zero when the duplicate repair itself resolves the dependency finding", async () => {
		await writeDuplicateTasks();
		// Beta depends on its own duplicate ID; renaming Beta re-points the reference at Alpha.
		await Bun.write(
			join(core.filesystem.tasksDir, "task-01 - Beta.md"),
			serializeTask({ ...makeTask("TASK-01", "Beta"), dependencies: ["TASK-01"] }),
		);

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(0);
		expect(output).toContain("Repaired 2 duplicate task files");
		expect(output).toContain("TASK-01 depends on itself");
		expect(output).not.toContain("Dependency findings remain diagnostic-only");
	});

	it("prints the dependency defect the repair itself materializes", async () => {
		await writeDuplicateTasks();
		// Beta's dangling reference names the ID the repair allocates to Beta, so the defect exists
		// only in the repaired corpus; the post-repair report must name it.
		await Bun.write(
			join(core.filesystem.tasksDir, "task-01 - Beta.md"),
			serializeTask({ ...makeTask("TASK-01", "Beta"), dependencies: ["TASK-2"] }),
		);

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Repaired 2 duplicate task files");
		expect(output).toContain("TASK-2 depends on itself");
		expect(output).toContain("Dependency findings remain diagnostic-only and still require manual repair.");
	});

	it("refuses --fix for dependency findings instead of repairing them", async () => {
		await Bun.write(
			join(core.filesystem.tasksDir, "task-2 - Selfy.md"),
			serializeTask({ ...makeTask("TASK-2", "Selfy"), dependencies: ["TASK-2"] }),
		);

		const result = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("The reported findings cannot be repaired automatically; resolve them by hand.");
		expect((await core.filesystem.loadTask("TASK-2"))?.dependencies).toEqual(["TASK-2"]);
	});
});

describe("document and decision identity", () => {
	beforeEach(async () => {
		await removeDuplicateTasks();
	});

	it("reports a project with no colliding IDs as healthy", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		await writeDecision("decision-1 - Alpha.md", "decision-1", "Alpha");

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(0);
		expect(output).toContain("No duplicate IDs, self-referential dependencies, or dependency cycles found.");
	});

	it("reports duplicate and drifted draft identities and contributes to the exit code", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		await writeDecision("decision-1 - Alpha.md", "decision-1", "Alpha");

		const draftsDir = await core.filesystem.getDraftsDir();
		await Bun.write(
			join(draftsDir, "draft-1 - Alpha.md"),
			serializeTask({ ...makeTask("DRAFT-1", "Alpha"), status: "Draft" }),
		);
		await Bun.write(
			join(draftsDir, "draft-01 - Beta.md"),
			serializeTask({ ...makeTask("DRAFT-01", "Beta"), status: "Draft" }),
		);
		await Bun.write(join(draftsDir, "draft-2 - Drifted.md"), "---\nid: DRAFT-9\ntitle: Drifted\n---\ndrifted body");

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Duplicate draft IDs (diagnostic only):");
		expect(output).toContain("draft-01 - Beta.md");
		expect(output).toContain("draft-1 - Alpha.md");
		expect(output).toContain("Drifted draft files (frontmatter id does not match filename):");
		expect(output).toContain("frontmatter declares DRAFT-9, filename declares DRAFT-2");
		expect(output).toContain("Fix the frontmatter id or rename each file so they agree.");
	});

	it("detects and previews duplicate document and decision IDs", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		await writeDocument("nested/doc-01 - Beta.md", "doc-01", "Beta");
		await writeDecision("decision-2 - Gamma.md", "decision-2", "Gamma");
		await writeDecision("decision-002 - Delta.md", "decision-002", "Delta");

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Duplicate document IDs:");
		expect(output).not.toContain("Duplicate document IDs (diagnostic only)");
		expect(output).toContain("backlog/docs/doc-1 - Alpha.md");
		expect(output).toContain("backlog/docs/nested/doc-01 - Beta.md");
		expect(output).toContain("Duplicate decision IDs:");
		expect(output).not.toContain("Duplicate decision IDs (diagnostic only)");
		expect(output).toContain("backlog/decisions/decision-2 - Gamma.md");
		expect(output).toContain("backlog/decisions/decision-002 - Delta.md");
		expect(output).toContain("Document and decision repair preview (no files changed):");
		expect(output).toContain("doc-01 -> doc-2");
		expect(output).toContain("decision-002 -> decision-3");
	});

	it("surfaces documents and decisions without an id as malformed", async () => {
		await writeDocument("orphan.md", "", "Orphan doc");
		await writeDecision("decision-orphan.md", "", "Orphan decision");

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).toContain("Malformed document files without an id in frontmatter");
		expect(output).toContain("backlog/docs/orphan.md");
		expect(output).toContain("Malformed decision files without an id in frontmatter");
		expect(output).toContain("backlog/decisions/decision-orphan.md");
	});

	it("never reports healthy when a document or decision file cannot be parsed", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		// gray-matter rejects an unterminated flow collection, so these files cannot be parsed at all.
		await Bun.write(
			join(core.filesystem.docsDir, "doc-2 - Broken.md"),
			"---\nid: doc-2\ntitle: [unterminated\n---\n\ndoc body\n",
		);
		await Bun.write(
			join(core.filesystem.decisionsDir, "decision-2 - Broken.md"),
			"---\nid: decision-2\ntitle: [unterminated\n---\n\ndecision body\n",
		);

		const result = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).not.toContain("No duplicate IDs, self-referential dependencies, or dependency cycles found.");
		expect(output).toContain("Unreadable document files");
		expect(output).toContain("backlog/docs/doc-2 - Broken.md");
		expect(output).toContain("Unreadable decision files");
		expect(output).toContain("backlog/decisions/decision-2 - Broken.md");
	});

	it.skipIf(process.platform === "win32")("reports a document directory it cannot scan", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		// chmod is a no-op for root, so confirm the directory really became unreadable first.
		await chmod(core.filesystem.docsDir, 0o000);
		const reallyLocked = await Array.fromAsync(new Bun.Glob("*.md").scan({ cwd: core.filesystem.docsDir }))
			.then(() => false)
			.catch(() => true);
		if (!reallyLocked) {
			await chmod(core.filesystem.docsDir, 0o755);
			return;
		}

		const result = await (async () => {
			try {
				return await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
			} finally {
				await chmod(core.filesystem.docsDir, 0o755);
			}
		})();

		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(1);
		expect(output).not.toContain("No duplicate IDs, self-referential dependencies, or dependency cycles found.");
		expect(output).toContain("Unreadable document files or directories");
		expect(output).toContain("backlog/docs");
	});

	it("keeps valid documents readable when a sibling file cannot be parsed", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		await Bun.write(
			join(core.filesystem.docsDir, "doc-2 - Broken.md"),
			"---\nid: doc-2\ntitle: [unterminated\n---\n\ndoc body\n",
		);

		const result = await $`bun ${cliPath} doc view doc-1 --plain`.cwd(testDir).quiet().nothrow();
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode).toBe(0);
		expect(output).toContain("Alpha");
		expect(output).not.toContain("not found");
	});

	it("repairs duplicate document and decision IDs (including non-standard filenames) with --fix --yes while refusing malformed findings", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		await writeDocument("nested/my-copy.md", "doc-1", "Copied Spec");
		await writeDecision("decision-2 - Gamma.md", "decision-2", "Gamma");
		await writeDecision("decision-002 - Delta.md", "decision-002", "Delta");
		await Bun.write(
			join(core.filesystem.tasksDir, "task-5 - Ref.md"),
			serializeTask({ ...makeTask("TASK-5", "Ref"), rawContent: "See doc-1 and decision-2." }),
		);

		const repaired = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const repairedOutput = `${repaired.stdout}${repaired.stderr}`;
		expect(repaired.exitCode).toBe(0);
		expect(repairedOutput).toContain("Repaired 1 duplicate document file and 1 duplicate decision file.");
		expect(repairedOutput).toContain("Review the 1 reported reference line");
		expect(await Bun.file(join(core.filesystem.docsDir, "doc-1 - Alpha.md")).exists()).toBe(true);
		expect(await Bun.file(join(core.filesystem.docsDir, "nested", "doc-2 - Copied-Spec.md")).exists()).toBe(true);
		expect(await Bun.file(join(core.filesystem.docsDir, "nested", "my-copy.md")).exists()).toBe(false);
		expect((await core.getDocument("doc-1"))?.title).toBe("Alpha");
		expect((await core.getDocument("doc-2"))?.title).toBe("Copied Spec");
		expect((await core.getDecision("decision-2"))?.title).toBe("Gamma");
		expect((await core.getDecision("decision-3"))?.title).toBe("Delta");
		expect(await Bun.file(join(core.filesystem.tasksDir, "task-5 - Ref.md")).text()).toContain(
			"See doc-1 and decision-2.",
		);

		const clean = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		expect(clean.exitCode).toBe(0);

		await writeDocument("orphan.md", "", "Orphan doc");
		const malformed = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		expect(malformed.exitCode).toBe(1);
		expect(`${malformed.stdout}${malformed.stderr}`).toContain("cannot be repaired automatically");
	});

	it("reserves document and decision IDs across sibling git worktrees and preserves leading --- bodies", async () => {
		const worktreeDir = createUniqueTestDir("cli-doctor-worktree");
		try {
			await $`git init -b main`.cwd(testDir).quiet();
			await $`git config user.name test`.cwd(testDir).quiet();
			await $`git config user.email test@example.com`.cwd(testDir).quiet();
			const ruleBody = "---\n\nRule paragraph\n\n---\n\nkey: value\n---\n\nTail text";
			const doc = await core.createDocumentFromInput({ title: "Rule Doc", content: ruleBody });
			expect(doc.id).toBe("doc-1");
			expect((await core.getDocument("doc-1"))?.rawContent).toBe(ruleBody);
			const updatedDoc = await core.updateDocumentFromInput({ id: "doc-1", title: "Renamed Rule Doc" });
			expect(updatedDoc.rawContent).toBe(ruleBody);

			const dec = await core.createDecisionFromInput({ title: "Rule Decision", context: ruleBody });
			expect(dec.id).toBe("decision-1");
			expect((await core.getDecision("decision-1"))?.context).toBe(ruleBody);

			await $`git add .`.cwd(testDir).quiet();
			await $`git -c commit.gpgsign=false commit -m "initial"`.cwd(testDir).quiet();
			await $`git worktree add -b sibling ${worktreeDir}`.cwd(testDir).quiet();

			const siblingCore = new Core(worktreeDir);
			const siblingDoc = await siblingCore.createDocumentFromInput({ title: "Sibling Uncommitted Doc" });
			const siblingDec = await siblingCore.createDecisionFromInput({ title: "Sibling Uncommitted Decision" });
			expect(siblingDoc.id).toBe("doc-2");
			expect(siblingDec.id).toBe("decision-2");

			expect(await core.generateNextId(EntityType.Document)).toBe("doc-3");
			expect(await core.generateNextId(EntityType.Decision)).toBe("decision-3");
		} finally {
			await $`git worktree remove --force ${worktreeDir}`.cwd(testDir).quiet().nothrow();
			await safeCleanup(worktreeDir);
		}
	});

	it("blocks ambiguous document reads and mutations instead of picking a winner", async () => {
		await writeDocument("doc-1 - Alpha.md", "doc-1", "Alpha");
		await writeDocument("nested/doc-01 - Beta.md", "doc-01", "Beta");
		const alphaPath = join(core.filesystem.docsDir, "doc-1 - Alpha.md");
		const alphaBefore = await Bun.file(alphaPath).text();

		const view = await $`bun ${cliPath} doc view doc-1 --plain`.cwd(testDir).quiet().nothrow();
		const update = await $`bun ${cliPath} doc edit doc-1 --title Changed`.cwd(testDir).quiet().nothrow();

		for (const result of [view, update]) {
			const output = `${result.stdout}${result.stderr}`;
			expect(result.exitCode).toBe(1);
			expect(output).toContain("Document ID doc-1 is ambiguous");
			expect(output).toContain("doc-1 - Alpha.md");
			expect(output).toContain("nested/doc-01 - Beta.md");
			expect(output).toContain("backlog doctor");
		}
		expect(await Bun.file(alphaPath).text()).toBe(alphaBefore);
	});

	it("reports and repairs unambiguous unmarked task sections while leaving ambiguous ones for review", async () => {
		const cleanTaskPath = join(core.filesystem.tasksDir, "task-10 - Legacy.md");
		const ambigTaskPath = join(core.filesystem.tasksDir, "task-11 - Ambiguous.md");
		const cleanContent = [
			"---",
			"id: TASK-10",
			"title: Legacy",
			"status: To Do",
			"---",
			"",
			"## Description",
			"",
			"Legacy body",
			"",
			"```md",
			"## Description",
			"",
			"Fenced example",
			"```",
			"",
			"## Acceptance Criteria",
			"",
			"- [ ] First criterion",
			"- [x] Second criterion",
			"",
		].join("\n");
		const ambigContent = [
			"---",
			"id: TASK-11",
			"title: Ambiguous",
			"status: To Do",
			"---",
			"",
			"## Description",
			"",
			"Intro text",
			"",
			"## Overview",
			"",
			"Custom subheading",
			"",
		].join("\n");
		await Bun.write(cleanTaskPath, cleanContent);
		await Bun.write(ambigTaskPath, ambigContent);

		const preview = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		const previewOut = `${preview.stdout}${preview.stderr}`;
		expect(preview.exitCode).toBe(1);
		expect(previewOut).toContain("Unmarked task or draft sections (repairable):");
		expect(previewOut).toContain("backlog/tasks/task-10 - Legacy.md: Description, Acceptance Criteria");
		expect(previewOut).toContain("Ambiguous unmarked task or draft sections (manual review required):");
		expect(previewOut).toContain("backlog/tasks/task-11 - Ambiguous.md");
		expect(previewOut).toContain('followed by unrecognized heading "## Overview"');

		const fixed = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const fixedOut = `${fixed.stdout}${fixed.stderr}`;
		expect(fixed.exitCode).toBe(1);
		expect(fixedOut).toContain("Added section markers to 1 task or draft");
		expect(fixedOut).toContain("Ambiguous unmarked section findings still require manual review.");

		const repairedText = await Bun.file(cleanTaskPath).text();
		expect(repairedText).toContain(
			"<!-- SECTION:DESCRIPTION:BEGIN -->\nLegacy body\n\n```md\n## Description\n\nFenced example\n```\n<!-- SECTION:DESCRIPTION:END -->",
		);
		expect(repairedText).toContain(
			"<!-- AC:BEGIN -->\n- [ ] #1 First criterion\n- [x] #2 Second criterion\n<!-- AC:END -->",
		);
		expect(await Bun.file(ambigTaskPath).text()).toBe(ambigContent);

		await unlink(ambigTaskPath);
		await Bun.write(
			join(core.filesystem.tasksDir, "task-12 - Fenced.md"),
			[
				"---",
				"id: TASK-12",
				"title: Fenced",
				"status: To Do",
				"---",
				"",
				"## Description",
				"",
				"<!-- SECTION:DESCRIPTION:BEGIN -->",
				"Real description",
				"<!-- SECTION:DESCRIPTION:END -->",
				"",
				"## Template",
				"",
				"```md",
				"## Description",
				"",
				"Fenced example",
				"```",
				"",
			].join("\n"),
		);
		const healthy = await $`bun ${cliPath} doctor`.cwd(testDir).quiet().nothrow();
		expect(healthy.exitCode).toBe(0);
		expect(healthy.stdout.toString()).toContain(
			"No duplicate IDs, self-referential dependencies, or dependency cycles found.",
		);
	});

	it("refreshes the unmarked section plan after repairing duplicate task IDs in the same --fix run", async () => {
		const alphaPath = join(core.filesystem.tasksDir, "task-1 - Alpha.md");
		const betaPath = join(core.filesystem.tasksDir, "task-01 - Beta.md");
		await Bun.write(alphaPath, "---\nid: TASK-1\ntitle: Alpha\nstatus: To Do\n---\n\n## Description\n\nAlpha body\n");
		await Bun.write(betaPath, "---\nid: TASK-01\ntitle: Beta\nstatus: To Do\n---\n\n## Description\n\nBeta body\n");

		const fixed = await $`bun ${cliPath} doctor --fix --yes`.cwd(testDir).quiet().nothrow();
		const output = `${fixed.stdout}${fixed.stderr}`;
		expect(fixed.exitCode).toBe(0);
		expect(output).toContain("Repaired 1 duplicate task");
		expect(output).toContain("Added section markers to 2 task or draft files");

		const alphaAfter = await Bun.file(alphaPath).text();
		expect(alphaAfter).toContain("<!-- SECTION:DESCRIPTION:BEGIN -->\nAlpha body\n<!-- SECTION:DESCRIPTION:END -->");
		const renamedPath = join(core.filesystem.tasksDir, "task-2 - Beta.md");
		expect(await Bun.file(renamedPath).text()).toContain(
			"<!-- SECTION:DESCRIPTION:BEGIN -->\nBeta body\n<!-- SECTION:DESCRIPTION:END -->",
		);
	});
});
