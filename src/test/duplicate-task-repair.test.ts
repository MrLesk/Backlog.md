import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { chmod, mkdir, readdir, rename, rmdir, symlink, unlink } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import {
	applyDuplicateTaskIdRepair,
	findLocalDuplicateTaskIds,
	installFileNoReplace,
} from "../core/duplicate-task-repair.ts";
import { serializeTask } from "../markdown/serializer.ts";
import type { Task } from "../types/index.ts";
import { AmbiguousTaskIdError } from "../utils/task-path.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, getPlatformTimeout, isWindows, safeCleanup, waitUntil } from "./test-utils.ts";

let testDir: string;
let core: Core;

function makeTask(id: string, title: string, description = `${title} body`): Task {
	return {
		id,
		title,
		status: "To Do",
		assignee: [],
		createdDate: "2026-01-01",
		labels: [],
		dependencies: [],
		description,
		rawContent: `## Description\n\n${description}\n\nCustom content for ${title}.`,
	};
}

async function writeTask(directory: string, filename: string, task: Task): Promise<string> {
	await mkdir(directory, { recursive: true });
	const path = join(directory, filename);
	await Bun.write(path, serializeTask(task));
	return path;
}

beforeEach(async () => {
	testDir = createUniqueTestDir("duplicate-task-repair");
	core = new Core(testDir);
	await core.filesystem.ensureBacklogStructure();
	await core.filesystem.saveConfig({
		projectName: "Duplicate repair",
		statuses: ["To Do", "In Progress", "Done"],
		labels: [],
		dateFormat: "YYYY-MM-DD",
		remoteOperations: false,
		checkActiveBranches: false,
		autoCommit: false,
	});
});

afterEach(async () => {
	core.disposeSearchService();
	core.disposeContentStore();
	await safeCleanup(testDir);
});

describe("duplicate task diagnosis", () => {
	it.each(isWindows() ? ["regular", "separate CLI"] : ["regular", "separate CLI", "tracked link", "dangling link"])(
		"publishes the resolved ID after retitling a %s with a warm branch cache",
		async (kind) => {
			core = new Core(testDir, { enableWatchers: true });
			await $`git init -b main`.cwd(testDir).quiet();
			const config = await core.filesystem.loadConfig();
			if (!config) throw new Error("Missing test config");
			await core.filesystem.saveConfig({ ...config, checkActiveBranches: true });
			const oldPath = await writeTask(core.filesystem.tasksDir, "task-1 - Original.md", {
				...makeTask("TASK-1", "Original"),
				createdDate: "2026-07-01T12:30:51Z",
				updatedDate: "2099-01-01T12:00:00Z",
			});
			const target = join(testDir, "notes", "task.md");
			if (kind === "tracked link" || kind === "dangling link") {
				await mkdir(dirname(target));
				await rename(oldPath, target);
				await symlink(relative(dirname(oldPath), target), oldPath);
			}
			await $`git add .`.cwd(testDir).quiet();
			await $`git commit -m "Original task"`.cwd(testDir).quiet();
			await $`git switch -c original`.cwd(testDir).quiet();
			if (kind === "dangling link") {
				await $`git rm notes/task.md`.cwd(testDir).quiet();
				await $`git commit -m "Remove target from this branch"`.cwd(testDir).quiet();
			}
			await $`git switch main`.cwd(testDir).quiet();
			expect((await core.getTask("1"))?.title).toBe("Original");
			const store = await core.getContentStore();
			expect(store.resolveTaskForRead("1")).toMatchObject({ status: "found", task: { title: "Original" } });
			// A filesystem rename can notify the board before the CLI writes the new title.
			// Record what changes on screen, including any return to the old title.
			const titleChanges = ["Original"];
			const unsubscribe = store.subscribe((event) => {
				if (event.type !== "tasks") return;
				const resolved = store.resolveTaskForRead("1");
				const title = resolved.status === "found" ? resolved.task.title : resolved.status;
				if (title !== titleChanges.at(-1)) titleChanges.push(title);
			});
			if (kind === "separate CLI") {
				await $`bun ${getTestCliPath()} task edit 1 --title Renamed`.cwd(testDir).quiet();
			} else {
				await core.editTask("1", { title: "Renamed" }, false, { includeCrossBranch: false });
			}
			await waitUntil(() => titleChanges.length > 1, "retitled task publication", getPlatformTimeout(3000));
			unsubscribe();
			const expected = kind === "dangling link" ? "ambiguous" : "found";
			expect(titleChanges).toEqual(["Original", expected === "found" ? "Renamed" : "ambiguous"]);
			expect(store.resolveTaskForMutation("1").status).toBe(expected);
			const plan = await core.previewDuplicateTaskIdRepair({ includeBranches: true });
			expect(plan.crossBranchFindings.map((finding) => finding.id)).toEqual(expected === "ambiguous" ? ["TASK-1"] : []);
		},
	);

	it("publishes a genuine duplicate change once while unchanged previews stay silent", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const store = await core.getContentStore();
		const events: string[] = [];
		const unsubscribe = store.subscribe((event) => events.push(event.type));
		events.length = 0;

		const unchangedPlan = await core.previewDuplicateTaskIdRepair();
		expect(unchangedPlan.groups).toEqual([]);
		expect(events).toEqual([]);

		await writeTask(core.filesystem.tasksDir, "task-01 - Beta.md", makeTask("TASK-01", "Beta"));
		const changedPlan = await core.previewDuplicateTaskIdRepair();
		expect(changedPlan.groups).toHaveLength(1);
		expect(changedPlan.groups[0]?.tasks).toHaveLength(2);
		expect(events).toEqual(["tasks"]);
		events.length = 0;

		const stablePlan = await core.previewDuplicateTaskIdRepair();
		expect(stablePlan.fingerprint).toBe(changedPlan.fingerprint);
		expect(events).toEqual([]);

		unsubscribe();
	});

	it("detects three-way, zero-padded, and active/archived collisions, including an archived ID a new task reused", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		await writeTask(core.filesystem.tasksDir, "task-01 - Beta.md", makeTask("TASK-01", "Beta"));
		await writeTask(core.filesystem.archiveTasksDir, "task-001 - Gamma.md", makeTask("TASK-001", "Gamma"));
		await writeTask(core.filesystem.archiveTasksDir, "task-2 - Archived.md", makeTask("TASK-2", "Archived"));
		await writeTask(core.filesystem.tasksDir, "task-2 - Reused.md", makeTask("TASK-2", "Reused"));

		const groups = await findLocalDuplicateTaskIds(core);
		expect(groups.map((group) => group.id)).toEqual(["TASK-1", "TASK-2"]);
		expect(groups[0]?.tasks.map((task) => task.filePath)).toEqual([
			"backlog/archive/tasks/task-001 - Gamma.md",
			"backlog/tasks/task-01 - Beta.md",
			"backlog/tasks/task-1 - Alpha.md",
		]);
		expect(groups[1]?.tasks.map((task) => task.filePath)).toEqual([
			"backlog/archive/tasks/task-2 - Archived.md",
			"backlog/tasks/task-2 - Reused.md",
		]);
	});

	it("fails closed when an exact ID lookup matches active and archived files", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Active.md", makeTask("TASK-1", "Active"));
		await writeTask(core.filesystem.archiveTasksDir, "task-01 - Archived.md", makeTask("TASK-01", "Archived"));

		await expect(core.filesystem.loadTask("TASK-1")).rejects.toBeInstanceOf(AmbiguousTaskIdError);
		try {
			await core.filesystem.loadTask("TASK-1");
		} catch (error) {
			const message = String(error).replaceAll("\\", "/");
			expect(message).toContain("backlog/tasks/task-1 - Active.md");
			expect(message).toContain("backlog/archive/tasks/task-01 - Archived.md");
			expect(message).toContain("backlog doctor");
		}
	});

	it("fails closed when frontmatter IDs collide even if one filename differs", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		await writeTask(core.filesystem.tasksDir, "task-2 - Misnamed.md", makeTask("TASK-1", "Misnamed"));

		await expect(core.filesystem.loadTask("TASK-1")).rejects.toBeInstanceOf(AmbiguousTaskIdError);
	});

	it("ignores ID padding across branches and reports both padded paths when one branch contains both", async () => {
		await $`git init -b main`.cwd(testDir).quiet();
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Missing test config");
		await core.filesystem.saveConfig({ ...config, checkActiveBranches: true });
		const task = { ...makeTask("TASK-1", "Shared"), updatedDate: "2099-01-01T00:00:00Z" };
		const plainPath = await writeTask(core.filesystem.tasksDir, "task-1 - Shared.md", task);
		const paddedPath = join(core.filesystem.tasksDir, "task-01 - Shared.md");
		await $`git add .`.cwd(testDir).quiet();
		await $`git commit -m "Shared task"`.cwd(testDir).quiet();
		await $`git switch -c padded`.cwd(testDir).quiet();
		await $`git mv -- ${plainPath} ${paddedPath}`.cwd(testDir).quiet();
		await $`git commit -m "Pad filename ID"`.cwd(testDir).quiet();
		await $`git switch main`.cwd(testDir).quiet();

		expect((await core.previewDuplicateTaskIdRepair({ includeBranches: true })).crossBranchFindings).toEqual([]);
		expect((await core.getTask("1"))?.title).toBe("Shared");

		await $`git switch padded`.cwd(testDir).quiet();
		await writeTask(core.filesystem.tasksDir, "task-1 - Shared.md", task);
		await $`git add .`.cwd(testDir).quiet();
		await $`git commit -m "Introduce a second real file"`.cwd(testDir).quiet();
		await $`git switch main`.cwd(testDir).quiet();
		const conflict = await core.previewDuplicateTaskIdRepair({ includeBranches: true });
		expect(
			conflict.crossBranchFindings[0]?.locations
				.filter((entry) => entry.branch === "padded")
				.map((entry) => entry.path),
		).toEqual(["backlog/tasks/task-01 - Shared.md", "backlog/tasks/task-1 - Shared.md"]);
		await expect(core.getTask("1")).rejects.toBeInstanceOf(AmbiguousTaskIdError);
	});

	it("does not overwrite or remove either file through the low-level save path", async () => {
		const alphaPath = await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const betaPath = await writeTask(core.filesystem.tasksDir, "task-01 - Beta.md", makeTask("TASK-01", "Beta"));
		const before = await Promise.all([alphaPath, betaPath].map(async (path) => await Bun.file(path).text()));

		// A task that was not loaded from a file is written as a new file; it never takes over a file
		// that shares its ID.
		const savedPath = await core.filesystem.saveTask(makeTask("TASK-1", "Replacement"));

		expect(savedPath).toBe(join(core.filesystem.tasksDir, "task-1 - Replacement.md"));
		expect(await Promise.all([alphaPath, betaPath].map(async (path) => await Bun.file(path).text()))).toEqual(before);
	});

	it.each([
		["task-1", "2026-01-01", "2026-01-01", true],
		["task-1", "2026-01-01T12:01:31Z", "2026-01-01T13:01:31+01:00", false],
		["task-1", "2026-01-01T12:01:31Z", "2026-01-01T12:01:32Z", true],
		["task-2", "2026-01-01T12:01:31Z", "2026-01-01T12:01:31Z", true],
	] as const)(
		"checks a local %s filename and cross-branch creation dates %s and %s",
		async (filenameId, firstDate, secondDate, conflict) => {
			await $`git init -b main`.cwd(testDir).quiet();
			const config = await core.filesystem.loadConfig();
			if (!config) throw new Error("Missing test config");
			config.checkActiveBranches = true;
			config.activeBranchDays = 30;
			config.remoteOperations = false;
			await core.filesystem.saveConfig(config);
			const alphaPath = await writeTask(core.filesystem.tasksDir, `${filenameId} - Alpha.md`, {
				...makeTask("TASK-1", "Alpha"),
				createdDate: firstDate,
			});
			await $`git add .`.cwd(testDir).quiet();
			await $`git commit -m "main task"`.cwd(testDir).quiet();
			await $`git switch -c feature`.cwd(testDir).quiet();
			await unlink(alphaPath);
			await writeTask(core.filesystem.tasksDir, "task-1 - Beta.md", {
				...makeTask("TASK-1", "Beta"),
				createdDate: secondDate,
			});
			await $`git add -A`.cwd(testDir).quiet();
			await $`git commit -m "feature task"`.cwd(testDir).quiet();
			await $`git switch main`.cwd(testDir).quiet();

			const plan = await core.previewDuplicateTaskIdRepair({ includeBranches: true });
			expect(plan.groups).toEqual([]);
			expect(plan.changes).toEqual([]);
			expect(plan.crossBranchFindings.map((finding) => finding.id)).toEqual(conflict ? ["TASK-1"] : []);
			if (conflict) {
				expect(plan.crossBranchFindings[0]?.locations.map((location) => location.branch).sort()).toEqual([
					"feature",
					"main",
				]);
				await expect(core.getTask("1")).rejects.toBeInstanceOf(AmbiguousTaskIdError);
				await expect(core.editTask("1", { title: "Would change the wrong task" })).rejects.toBeInstanceOf(
					AmbiguousTaskIdError,
				);
			} else {
				expect((await core.getTask("1"))?.title).toBe("Beta");
				expect((await core.fs.loadTask("1"))?.title).toBe("Alpha");
			}
			expect(plan.repairable).toBe(false);
		},
	);
});

describe("duplicate task repair", () => {
	it("preserves dotted subtask identity with parent-aware allocation", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Parent.md", makeTask("TASK-1", "Parent"));
		await writeTask(core.filesystem.tasksDir, "task-1.1 - Plain.md", {
			...makeTask("TASK-1.1", "Plain"),
			parentTaskId: "TASK-1",
		});
		await writeTask(core.filesystem.tasksDir, "task-1.01 - Padded.md", {
			...makeTask("TASK-1.01", "Padded"),
			parentTaskId: "TASK-1",
		});

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.blockedReasons).toEqual([]);
		expect(plan.repairable).toBe(true);
		expect(plan.changes).toHaveLength(1);
		expect(plan.changes[0]).toMatchObject({
			oldId: "TASK-1.01",
			newId: "TASK-1.2",
			targetPath: "backlog/tasks/task-1.2 - Padded.md",
		});
		await core.repairDuplicateTaskIds(plan.fingerprint);
		const repaired = await core.filesystem.loadTask("TASK-1.2");
		expect(repaired?.parentTaskId).toBe("TASK-1");
	});

	it("blocks dotted repair when parent identity is missing or mismatched", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1.1 - Missing.md", makeTask("TASK-1.1", "Missing"));
		await writeTask(core.filesystem.tasksDir, "task-1.01 - Mismatched.md", {
			...makeTask("TASK-1.01", "Mismatched"),
			parentTaskId: "TASK-9",
		});

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.repairable).toBe(false);
		expect(plan.changes).toEqual([]);
		expect(plan.blockedReasons.join("\n")).toContain("has no parent_task_id");
		expect(plan.blockedReasons.join("\n")).toContain("expected TASK-1");
	});

	it("keeps the ID spelling that matches the configured padding style", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Plain.md", makeTask("TASK-1", "Plain"));
		await writeTask(core.filesystem.tasksDir, "task-01 - Padded.md", makeTask("TASK-01", "Padded"));

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.changes).toHaveLength(1);
		expect(plan.changes[0]?.sourcePath).toBe("backlog/tasks/task-01 - Padded.md");
	});

	it("keeps the padded ID spelling when padding is configured", async () => {
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Missing test config");
		config.zeroPaddedIds = 3;
		await core.filesystem.saveConfig(config);
		await writeTask(core.filesystem.tasksDir, "task-1 - Plain.md", makeTask("TASK-1", "Plain"));
		await writeTask(core.filesystem.tasksDir, "task-001 - Padded.md", makeTask("TASK-001", "Padded"));

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.changes).toHaveLength(1);
		expect(plan.changes[0]?.sourcePath).toBe("backlog/tasks/task-1 - Plain.md");
		expect(plan.changes[0]?.newId).toBe("TASK-002");
	});

	it("keeps the zero padding of the parent when it renumbers a duplicate subtask", async () => {
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Missing test config");
		config.zeroPaddedIds = 4;
		await core.filesystem.saveConfig(config);
		await writeTask(core.filesystem.tasksDir, "task-0002 - Parent.md", makeTask("TASK-0002", "Parent"));
		for (const title of ["First", "Second"]) {
			await writeTask(core.filesystem.tasksDir, `task-0002.01 - ${title}.md`, {
				...makeTask("TASK-0002.01", title),
				parentTaskId: "TASK-0002",
			});
		}

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.changes).toHaveLength(1);
		expect(plan.changes[0]).toMatchObject({
			newId: "TASK-0002.02",
			targetPath: "backlog/tasks/task-0002.02 - Second.md",
		});
	});

	it("allocates adjacent, padded, and dotted huge repair IDs without precision loss", async () => {
		await writeTask(
			core.filesystem.tasksDir,
			"task-9007199254740992 - Huge.md",
			makeTask("TASK-9007199254740992", "Huge"),
		);
		await writeTask(
			core.filesystem.tasksDir,
			"task-09007199254740992 - Huge padded.md",
			makeTask("TASK-09007199254740992", "Huge padded"),
		);
		await writeTask(
			core.filesystem.tasksDir,
			"task-9007199254740993 - Huge neighbor.md",
			makeTask("TASK-9007199254740993", "Huge neighbor"),
		);

		const parentId = "TASK-999999999999999999999999999999999999999";
		const childId = `${parentId}.999999999999999999999999999999999999999`;
		await writeTask(
			core.filesystem.tasksDir,
			"task-999999999999999999999999999999999999999 - Parent.md",
			makeTask(parentId, "Parent"),
		);
		await writeTask(
			core.filesystem.tasksDir,
			"task-999999999999999999999999999999999999999.999999999999999999999999999999999999999 - Child.md",
			{ ...makeTask(childId, "Child"), parentTaskId: parentId },
		);
		await writeTask(
			core.filesystem.tasksDir,
			"task-0999999999999999999999999999999999999999.0999999999999999999999999999999999999999 - Child padded.md",
			{
				...makeTask(
					"TASK-0999999999999999999999999999999999999999.0999999999999999999999999999999999999999",
					"Child padded",
				),
				parentTaskId: "TASK-0999999999999999999999999999999999999999",
			},
		);

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.blockedReasons).toEqual([]);
		expect(plan.repairable).toBe(true);
		expect(plan.changes.map((change) => change.newId)).toEqual([
			"TASK-1000000000000000000000000000000000000000",
			"TASK-999999999999999999999999999999999999999.1000000000000000000000000000000000000000",
		]);
		expect(plan.changes.some((change) => change.newId.toLowerCase().includes("e+"))).toBe(false);

		await core.repairDuplicateTaskIds(plan.fingerprint);
		expect(await findLocalDuplicateTaskIds(core)).toEqual([]);
	});

	it("repairs an exact legacy duplicate and reports only exact legacy references", async () => {
		await writeTask(core.filesystem.tasksDir, "task-prefixed - Alpha.md", makeTask("TASK-PREFIXED", "Alpha"));
		const betaPath = await writeTask(
			core.filesystem.tasksDir,
			"task-prefixed - Beta.md",
			makeTask("TASK-PREFIXED", "Beta"),
		);
		await writeTask(
			core.filesystem.tasksDir,
			"task-prefixed-extra - Longer.md",
			makeTask("TASK-PREFIXED-EXTRA", "Longer"),
		);
		await mkdir(core.filesystem.docsDir, { recursive: true });
		await Bun.write(
			join(core.filesystem.docsDir, "legacy-reference.md"),
			"See TASK-PREFIXED.\nDo not confuse TASK-PREFIXED-EXTRA.\n",
		);
		const betaBefore = await Bun.file(betaPath).text();

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.repairable).toBe(true);
		expect(plan.groups.map((group) => group.id)).toEqual(["TASK-PREFIXED"]);
		expect(plan.changes).toHaveLength(1);
		expect(plan.changes[0]).toMatchObject({
			sourcePath: "backlog/tasks/task-prefixed - Beta.md",
			targetPath: "backlog/tasks/task-1 - Beta.md",
			newId: "TASK-1",
		});
		expect(plan.references.filter((reference) => reference.path.endsWith("legacy-reference.md"))).toEqual([
			{
				path: "backlog/docs/legacy-reference.md",
				line: 1,
				text: "See TASK-PREFIXED.",
				ids: ["TASK-PREFIXED"],
			},
		]);

		await core.repairDuplicateTaskIds(plan.fingerprint);
		expect(await Bun.file(join(core.filesystem.tasksDir, "task-1 - Beta.md")).text()).toBe(
			betaBefore.replace("id: TASK-PREFIXED", "id: TASK-1"),
		);
		expect(await core.filesystem.loadTask("TASK-PREFIXED-EXTRA")).not.toBeNull();
	});

	it("previews and applies deterministic human repair without changing task bodies", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const betaPath = await writeTask(
			core.filesystem.tasksDir,
			"task-1 - Beta.md",
			makeTask("TASK-1", "Beta", "Keep this exact body"),
		);
		await writeTask(core.filesystem.archiveTasksDir, "task-001 - Gamma.md", makeTask("TASK-001", "Gamma"));
		await writeTask(core.filesystem.tasksDir, "task-9 - Reference.md", {
			...makeTask("TASK-9", "Reference", "Depends on TASK-1"),
			dependencies: ["TASK-1"],
		});
		const betaBefore = await Bun.file(betaPath).text();

		const plan = await core.previewDuplicateTaskIdRepair();
		expect(plan.repairable).toBe(true);
		expect(plan.changes).toHaveLength(2);
		expect(plan.changes.map((change) => [change.sourcePath, change.newId])).toEqual([
			["backlog/tasks/task-1 - Beta.md", "TASK-10"],
			["backlog/archive/tasks/task-001 - Gamma.md", "TASK-11"],
		]);
		expect(plan.references.some((reference) => reference.path.endsWith("task-9 - Reference.md"))).toBe(true);

		const result = await core.repairDuplicateTaskIds(plan.fingerprint);
		expect(result.repairedFiles).toBe(2);
		expect(result.remainingGroups).toEqual([]);
		expect(await findLocalDuplicateTaskIds(core)).toEqual([]);

		const betaAfter = await Bun.file(join(core.filesystem.tasksDir, "task-10 - Beta.md")).text();
		expect(betaAfter).toBe(betaBefore.replace(/^id:\s*TASK-1$/m, "id: TASK-10"));
		expect(await Bun.file(betaPath).exists()).toBe(false);
		for (const directory of [core.filesystem.tasksDir, core.filesystem.archiveTasksDir]) {
			const files = await readdir(directory);
			expect(files.filter((file) => file.includes(".backlog-doctor-"))).toEqual([]);
		}
	});

	it("changes only the ID line when a task contains mixed line endings", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const betaPath = join(core.filesystem.tasksDir, "task-01 - Beta.md");
		const betaContent = serializeTask(makeTask("TASK-01", "Beta"))
			.replaceAll("\n", "\r\n")
			.replace("## Description\r\n\r\n", "## Description\n\n");
		await Bun.write(betaPath, betaContent);

		const plan = await core.previewDuplicateTaskIdRepair();
		const change = plan.changes[0];
		if (!change) throw new Error("Expected one repair change");
		await core.repairDuplicateTaskIds(plan.fingerprint);

		const repaired = await Bun.file(join(testDir, change.targetPath)).text();
		expect(repaired).toBe(betaContent.replace("id: TASK-01", `id: ${change.newId}`));
	});

	it("repairs a duplicate whose filename is near the filesystem filename limit", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const title = "Z".repeat(240);
		const sourcePath = await writeTask(core.filesystem.tasksDir, `task-01 - ${title}.md`, makeTask("TASK-01", title));
		const original = await Bun.file(sourcePath).text();
		const plan = await core.previewDuplicateTaskIdRepair();
		const change = plan.changes[0];
		if (!change) throw new Error("Expected one repair change");

		const result = await core.repairDuplicateTaskIds(plan.fingerprint);

		expect(result.repairedFiles).toBe(1);
		expect(await Bun.file(join(testDir, change.targetPath)).text()).toBe(
			original.replace("id: TASK-01", `id: ${change.newId}`),
		);
		expect(await Bun.file(sourcePath).exists()).toBe(false);
		expect(await findLocalDuplicateTaskIds(core)).toEqual([]);
		expect((await readdir(core.filesystem.tasksDir)).filter((file) => file.includes(".backlog-doctor-"))).toEqual([]);
	});

	it("leaves every original file in place when a preview becomes stale", async () => {
		const alphaPath = await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const betaPath = await writeTask(core.filesystem.tasksDir, "task-1 - Beta.md", makeTask("TASK-1", "Beta"));
		const plan = await core.previewDuplicateTaskIdRepair();
		const alphaBefore = await Bun.file(alphaPath).text();
		const betaBefore = await Bun.file(betaPath).text();
		await Bun.write(betaPath, `${betaBefore}\nConcurrent edit\n`);

		await expect(core.repairDuplicateTaskIds(plan.fingerprint)).rejects.toThrow("changed after the preview");
		expect(await Bun.file(alphaPath).text()).toBe(alphaBefore);
		expect(await Bun.file(betaPath).text()).toBe(`${betaBefore}\nConcurrent edit\n`);
		const files = await readdir(core.filesystem.tasksDir);
		expect(files.filter((file) => file.endsWith(".tmp") || file.endsWith(".bak"))).toEqual([]);
	});

	it("rolls back every file when an atomic repair fails after the transaction starts", async () => {
		const alphaPath = await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const betaPath = await writeTask(core.filesystem.tasksDir, "task-01 - Beta.md", makeTask("TASK-01", "Beta"));
		const gammaPath = await writeTask(
			core.filesystem.archiveTasksDir,
			"task-001 - Gamma.md",
			makeTask("TASK-001", "Gamma"),
		);
		const before = await Promise.all([alphaPath, betaPath, gammaPath].map(async (path) => await Bun.file(path).text()));
		const plan = await core.previewDuplicateTaskIdRepair();
		const fixedTime = 1_800_000_000_000;
		const originalNow = Date.now;
		const secondChange = plan.changes[1];
		if (!secondChange) throw new Error("Expected two repair changes");
		const blockingBackupPath = join(
			testDir,
			dirname(secondChange.sourcePath),
			`.backlog-doctor-${process.pid}-${fixedTime}-1.bak`,
		);
		await mkdir(blockingBackupPath);
		Date.now = () => fixedTime;

		try {
			await expect(core.repairDuplicateTaskIds(plan.fingerprint)).rejects.toThrow();
		} finally {
			Date.now = originalNow;
			await rmdir(blockingBackupPath);
		}

		expect(
			await Promise.all([alphaPath, betaPath, gammaPath].map(async (path) => await Bun.file(path).text())),
		).toEqual(before);
		for (const change of plan.changes) {
			expect(await Bun.file(join(testDir, change.targetPath)).exists()).toBe(false);
		}
		for (const directory of [core.filesystem.tasksDir, core.filesystem.archiveTasksDir]) {
			const files = await readdir(directory);
			expect(files.filter((file) => file.includes(".backlog-doctor-"))).toEqual([]);
		}
	});

	it("atomically refuses a destination that appears after preflight", async () => {
		const stagedPath = join(core.filesystem.tasksDir, "late-target.tmp");
		const targetPath = join(core.filesystem.tasksDir, "late-target.md");
		await Bun.write(stagedPath, "staged repair content");
		expect(await Bun.file(targetPath).exists()).toBe(false);

		// Models an external writer winning after the preview/preflight check.
		await Bun.write(targetPath, "external content");
		try {
			await installFileNoReplace(stagedPath, targetPath);
			throw new Error("Expected no-replace install to fail");
		} catch (error) {
			expect((error as NodeJS.ErrnoException).code).toBe("EEXIST");
		}

		expect(await Bun.file(targetPath).text()).toBe("external content");
		expect(await Bun.file(stagedPath).text()).toBe("staged repair content");
	});

	it("rolls back the whole transaction when an external writer wins the second target", async () => {
		const alphaPath = await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const title = "Z".repeat(240);
		const betaPath = await writeTask(core.filesystem.tasksDir, `task-01 - ${title}.md`, makeTask("TASK-01", title));
		const gammaPath = await writeTask(
			core.filesystem.archiveTasksDir,
			"task-001 - Gamma.md",
			makeTask("TASK-001", "Gamma"),
		);
		const originals = await Promise.all(
			[alphaPath, betaPath, gammaPath].map(async (path) => await Bun.file(path).text()),
		);
		const plan = await core.previewDuplicateTaskIdRepair();
		const firstTarget = join(testDir, plan.changes[0]?.targetPath ?? "");
		const secondTarget = join(testDir, plan.changes[1]?.targetPath ?? "");

		await expect(
			applyDuplicateTaskIdRepair(core, plan.fingerprint, {
				installFile: async (stagedPath, targetPath, index) => {
					if (index === 1) {
						await Bun.write(targetPath, "external winner");
					}
					await installFileNoReplace(stagedPath, targetPath);
				},
			}),
		).rejects.toThrow("now exists; no files were changed");

		expect(
			await Promise.all([alphaPath, betaPath, gammaPath].map(async (path) => await Bun.file(path).text())),
		).toEqual(originals);
		expect(await Bun.file(firstTarget).exists()).toBe(false);
		expect(await Bun.file(secondTarget).text()).toBe("external winner");
		for (const directory of [core.filesystem.tasksDir, core.filesystem.archiveTasksDir]) {
			const files = await readdir(directory);
			expect(files.filter((file) => file.includes(".backlog-doctor-"))).toEqual([]);
		}
	});

	it("preserves a recreated source and its recoverable backup when rollback loses ownership", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		await writeTask(core.filesystem.tasksDir, "task-01 - Beta.md", makeTask("TASK-01", "Beta"));
		await writeTask(core.filesystem.archiveTasksDir, "task-001 - Gamma.md", makeTask("TASK-001", "Gamma"));
		const plan = await core.previewDuplicateTaskIdRepair();
		const firstChange = plan.changes[0];
		if (!firstChange) throw new Error("Expected a first repair change");
		const firstSource = join(testDir, firstChange.sourcePath);
		const originalSource = await Bun.file(firstSource).text();
		const externalSource = "external source winner\n";
		let failure: unknown;

		try {
			await applyDuplicateTaskIdRepair(core, plan.fingerprint, {
				installFile: async (stagedPath, targetPath, index) => {
					if (index === 1) {
						await Bun.write(firstSource, externalSource);
						throw new Error("forced later failure");
					}
					await installFileNoReplace(stagedPath, targetPath);
				},
			});
		} catch (error) {
			failure = error;
		}

		expect(String(failure)).toContain(firstChange.sourcePath);
		expect(String(failure)).toContain("preserved");
		expect(await Bun.file(firstSource).text()).toBe(externalSource);
		const backupFilename = (await readdir(core.filesystem.tasksDir)).find(
			(file) => file.startsWith(".backlog-doctor-") && file.endsWith(".bak"),
		);
		expect(backupFilename).toBeDefined();
		expect(await Bun.file(join(core.filesystem.tasksDir, backupFilename ?? "")).text()).toBe(originalSource);
	});

	it("preserves an externally edited installed target when a later install fails", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		const betaPath = await writeTask(core.filesystem.tasksDir, "task-01 - Beta.md", makeTask("TASK-01", "Beta"));
		const gammaPath = await writeTask(
			core.filesystem.archiveTasksDir,
			"task-001 - Gamma.md",
			makeTask("TASK-001", "Gamma"),
		);
		const [betaOriginal, gammaOriginal] = await Promise.all([Bun.file(betaPath).text(), Bun.file(gammaPath).text()]);
		const plan = await core.previewDuplicateTaskIdRepair();
		const firstChange = plan.changes[0];
		if (!firstChange) throw new Error("Expected a first repair change");
		const firstTarget = join(testDir, firstChange.targetPath);
		const externalTarget = "external target edit\n";
		let failure: unknown;

		try {
			await applyDuplicateTaskIdRepair(core, plan.fingerprint, {
				installFile: async (stagedPath, targetPath, index) => {
					if (index === 1) {
						await Bun.write(firstTarget, externalTarget);
						throw new Error("forced later failure");
					}
					await installFileNoReplace(stagedPath, targetPath);
				},
			});
		} catch (error) {
			failure = error;
		}

		expect(String(failure)).toContain(firstChange.targetPath);
		expect(String(failure)).toContain("preserved");
		expect(await Bun.file(firstTarget).text()).toBe(externalTarget);
		expect(await Bun.file(betaPath).text()).toBe(betaOriginal);
		expect(await Bun.file(gammaPath).text()).toBe(gammaOriginal);
		for (const directory of [core.filesystem.tasksDir, core.filesystem.archiveTasksDir]) {
			const files = await readdir(directory);
			expect(files.filter((file) => file.includes(".backlog-doctor-"))).toEqual([]);
		}
	});

	it.skipIf(process.platform === "win32")("blocks repair when a reference file cannot be read", async () => {
		await writeTask(core.filesystem.tasksDir, "task-1 - Alpha.md", makeTask("TASK-1", "Alpha"));
		await writeTask(core.filesystem.tasksDir, "task-01 - Beta.md", makeTask("TASK-01", "Beta"));
		const docsDir = join(core.filesystem.backlogDir, "docs");
		const unreadablePath = join(docsDir, "unreadable.md");
		await mkdir(docsDir, { recursive: true });
		await Bun.write(unreadablePath, "See TASK-1");
		await chmod(unreadablePath, 0o000);

		const plan = await (async () => {
			try {
				return await core.previewDuplicateTaskIdRepair();
			} finally {
				await chmod(unreadablePath, 0o600);
			}
		})();

		expect(plan.referenceScanComplete).toBe(false);
		expect(plan.repairable).toBe(false);
		expect(plan.blockedReasons.join("\n")).toContain("Reference scan could not read backlog/docs/unreadable.md");
	});
});
