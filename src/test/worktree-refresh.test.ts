import { afterEach, beforeEach, describe, expect, it, setSystemTime, spyOn } from "bun:test";
import { mkdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { loadTaskDetail, loadTaskListItems } from "../core/task-detail.ts";
import { TaskAssignmentConflict, taskRevision } from "../core/task-fields.ts";
import { readProjectTaskList } from "../core/workspace.ts";
import type { Task } from "../types/index.ts";
import { RecordChangedError } from "../utils/revision.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup, waitUntil } from "./test-utils.ts";

let TEST_DIR: string;
let WORKTREE_DIR: string;
let mainCore: Core | undefined;
let featureCore: Core | undefined;
let worktreeAdded = false;

describe("worktree task refresh", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-worktree-refresh");
		WORKTREE_DIR = `${TEST_DIR}-feature`;
		worktreeAdded = false;
		await mkdir(TEST_DIR, { recursive: true });
		await $`git init -b main`.cwd(TEST_DIR).quiet();
	});

	afterEach(async () => {
		mainCore?.disposeContentStore();
		featureCore?.disposeContentStore();
		mainCore = undefined;
		featureCore = undefined;

		const cleanupErrors: unknown[] = [];
		if (worktreeAdded) {
			try {
				await $`git worktree remove --force ${WORKTREE_DIR}`.cwd(TEST_DIR).quiet();
			} catch (error) {
				cleanupErrors.push(error);
			}
			worktreeAdded = false;
		}
		for (const directory of [WORKTREE_DIR, TEST_DIR]) {
			try {
				await safeCleanup(directory);
			} catch (error) {
				cleanupErrors.push(error);
			}
		}
		if (cleanupErrors.length === 1) {
			throw cleanupErrors[0];
		}
		if (cleanupErrors.length > 1) {
			throw new AggregateError(cleanupErrors, "Worktree teardown failed");
		}
	});

	it("publishes an untracked task in a newly opened worktree without another UI read", async () => {
		mainCore = new Core(TEST_DIR, { enableWatchers: true });
		await initializeTestProject(mainCore, "Live", true);
		const config = await mainCore.fs.loadConfig();
		if (!config) throw new Error("Missing config");
		await mainCore.fs.saveConfig({ ...config, checkActiveBranches: true, remoteOperations: false });
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m base`.cwd(TEST_DIR).quiet();
		const store = await mainCore.getContentStore();
		await $`git worktree add ${WORKTREE_DIR} -b feature`.cwd(TEST_DIR).quiet();
		worktreeAdded = true;
		featureCore = new Core(WORKTREE_DIR);
		await featureCore.createTaskFromInput({ title: "Unpublished work" }, false);
		await waitUntil(
			() => store.getTasks().some((task) => task.title === "Unpublished work"),
			"sibling discovery",
			4000,
		);
		await featureCore.archiveTask("TASK-1", false);
		await waitUntil(() => store.getTasks().length === 0, "sibling removal", 4000);
	});

	it("shares an adoption only for the same tracked Markdown and keeps both checkouts' files in place", async () => {
		mainCore = new Core(TEST_DIR);
		await initializeTestProject(mainCore, "Document identities", true);
		await writeFile(`${mainCore.fs.docsDir}/README.md`, "# Our common guide\n");
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Track a shared guide"`.cwd(TEST_DIR).quiet();
		await $`git worktree add ${WORKTREE_DIR} -b feature`.cwd(TEST_DIR).quiet();
		worktreeAdded = true;
		featureCore = new Core(WORKTREE_DIR);
		for (const core of [mainCore, featureCore])
			await writeFile(`${core.fs.docsDir}/local.md`, `# Local draft in ${core.fs.rootDir}\n`);
		const [mainPlan, featurePlan] = await Promise.all([
			mainCore.previewDocumentAdoption(),
			featureCore.previewDocumentAdoption(),
		]);
		await Promise.all([
			mainCore.adoptPendingDocuments(mainPlan.revision),
			featureCore.adoptPendingDocuments(featurePlan.revision),
		]);
		const main = await mainCore.fs.listDocuments();
		const feature = await featureCore.fs.listDocuments();
		expect(main).toHaveLength(2);
		expect(feature).toHaveLength(2);
		const shared = main.find((doc) => doc.path === "README.md")?.id;
		expect(shared).toBeTruthy();
		expect(feature.find((doc) => doc.path === "README.md")?.id).toBe(shared);
		const ids = [...main, ...feature].map((doc) => doc.id);
		expect(new Set(ids).size).toBe(3);
		for (const core of [mainCore, featureCore])
			expect(await readFile(`${core.fs.docsDir}/local.md`, "utf8")).toContain(core.fs.rootDir);
	});

	async function setupPair(checkActiveBranches = true) {
		const main = new Core(TEST_DIR);
		mainCore = main;
		await initializeTestProject(main, "Concurrent checkouts", true);
		const config = await main.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await main.fs.saveConfig({ ...config, checkActiveBranches, remoteOperations: false });
		await main.createTaskFromInput({ title: "A" }, false);
		await main.createTaskFromInput({ title: "B" }, false);
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m initial`.cwd(TEST_DIR).quiet();
		await $`git worktree add ${WORKTREE_DIR} -b secondary`.cwd(TEST_DIR).quiet();
		worktreeAdded = true;
		featureCore = new Core(WORKTREE_DIR);
		return { main, sibling: featureCore };
	}

	it.skipIf(process.platform === "win32")(
		"keeps Unicode and newline document paths separate in a sibling Git batch",
		async () => {
			const { main, sibling } = await setupPair();
			await mkdir(sibling.fs.docsDir, { recursive: true });
			const name = "Über\nmehrere Zeilen.md";
			await writeFile(`${sibling.fs.docsDir}/${name}`, "---\nid: doc-8\n---\n# Niederschrift\n");
			await writeFile(`${sibling.fs.docsDir}/Other.md`, "---\nid: doc-9\n---\n# Other\n");
			const library = await main.readLibrary();
			expect(library.documents.find((doc) => doc.id === "doc-8")?.path).toBe(name);
			expect(library.documents.find((doc) => doc.id === "doc-9")?.title).toBe("Other");
		},
	);

	it("finishes a local title edit while a linked checkout commits a burst of status changes", async () => {
		const { main, sibling } = await setupPair();
		const read = main.fs.readWorkingCopyTaskLists.bind(main.fs);
		const updates = ["In Progress", "Done", "To Do", "In Progress", "Done"];
		const scan = spyOn(main.fs, "readWorkingCopyTaskLists").mockImplementation(async (readActive) => {
			const rows = await read(readActive);
			const status = updates.shift();
			if (status) {
				// Commit from a second checkout without nesting another cross-branch
				// scan inside every read of the first checkout.
				const task = await sibling.fs.loadTask("1");
				if (!task) throw new Error("Missing sibling task");
				const path = await sibling.updateTask({ ...task, status }, false);
				await $`git commit -m ${status} -- ${path}`.cwd(WORKTREE_DIR).quiet();
			}
			return rows;
		});
		try {
			const saved = await main.updateTaskFromInput("1", { title: "Edited locally" }, false);
			expect(updates).toEqual([]);
			expect((await $`git rev-list --count main..HEAD`.cwd(WORKTREE_DIR).text()).trim()).toBe("5");
			expect(saved).toMatchObject({ title: "Edited locally", status: "Done" });
			expect(await main.fs.loadTask("1")).toMatchObject({ title: "Edited locally", status: "To Do" });
			expect(await sibling.fs.loadTask("1")).toMatchObject({ title: "A", status: "Done" });
		} finally {
			scan.mockRestore();
		}
	});

	it("preserves the time of a hand-edited status when a later CLI edit only adds a label", async () => {
		const { main, sibling } = await setupPair();
		const manualStatus = async (core: Core, id: string, value: string, when: Date) => {
			const path = (await core.fs.loadTask(id))?.filePath;
			if (!path) throw new Error("Missing file");
			await writeFile(path, (await readFile(path, "utf8")).replace("status: To Do", `status: ${value}`));
			await utimes(path, when, when);
		};
		const first = new Date(Date.now() - 120_000);
		const second = new Date(Date.now() - 60_000);
		for (const id of ["TASK-1", "TASK-2"]) await manualStatus(main, id, "In Progress", first);
		await manualStatus(sibling, "TASK-1", "Done", second);
		const visible = { status: "Done", labels: ["review"] };
		expect((await main.getTask("1"))?.status).toBe("Done");
		const result = await main.updateTaskFromInput("1", { addLabels: ["review"] }, false);
		await main.updateTaskFromInput("2", { addLabels: ["review"] }, false);
		// The second worktree change is only discovered after the label edit.
		await manualStatus(sibling, "TASK-2", "Done", second);

		expect(result).toMatchObject(visible);
		for (const id of ["TASK-1", "TASK-2"]) {
			expect(await main.getTask(id)).toMatchObject(visible);
			expect(await sibling.getTask(id)).toMatchObject(visible);
			expect((await main.fs.loadTask(id))?.status).toBe("In Progress");
		}
	});

	it("returns the displayed assignment and labels after board moves and an editor save without copying them here", async () => {
		const { main, sibling } = await setupPair();
		const elsewhere = { assignee: ["@owner"], labels: ["review"] };
		await sibling.updateTaskFromInput("1", elsewhere, false);
		const move = (targetStatus: string) =>
			main.moveTasksToStatus({ taskIds: ["TASK-1"], targetStatus, autoCommit: false });
		const unchanged = await move("To Do");
		expect(unchanged.changedTasks).toEqual([]);

		const reorder = await main.reorderTask({
			taskId: "TASK-1",
			targetStatus: "In Progress",
			orderedTaskIds: ["TASK-1"],
			autoCommit: false,
		});
		const batch = await move("Done");
		main.openEditor = async (path) => {
			await writeFile(path, `${await readFile(path, "utf8")}\nEdited locally\n`);
			return true;
		};
		const edit = await main.editTaskInTui("1", undefined);
		expect(edit.changed).toBe(true);
		expect(unchanged.movedTasks[0]).toMatchObject({ ...elsewhere, status: "To Do" });
		expect(reorder.updatedTask).toMatchObject({ ...elsewhere, status: "In Progress" });
		expect(reorder.changedTasks).toMatchObject([{ ...elsewhere, status: "In Progress" }]);
		expect(batch.movedTasks).toMatchObject([{ ...elsewhere, status: "Done" }]);
		expect(batch.changedTasks).toMatchObject([{ ...elsewhere, status: "Done" }]);
		expect(edit.task).toMatchObject({ ...elsewhere, status: "Done" });
		expect(edit.task?.rawContent).toContain("Edited locally");
		expect(await main.fs.loadTask("TASK-1")).toMatchObject({ labels: [], assignee: [], status: "Done" });
		expect(await sibling.fs.loadTask("TASK-1")).toMatchObject({ ...elsewhere, status: "To Do" });
	});

	it("keeps an editor copy when the branch changes even though the next branch has identical bytes", async () => {
		const { main } = await setupPair();
		main.openEditor = async (path) => {
			await writeFile(path, `${await readFile(path, "utf8")}\nKeep this draft\n`);
			await $`git switch -c different`.cwd(TEST_DIR).quiet();
			return true;
		};
		const result = await main.editTaskInTui("1", undefined);
		try {
			expect(result.changed).toBe(false);
			expect(result.error).toContain("checkout");
			expect(result.recoveryPath && (await readFile(result.recoveryPath, "utf8"))).toContain("Keep this draft");
			expect((await $`git diff --name-only`.cwd(TEST_DIR).text()).trim()).toBe("");
		} finally {
			if (result.recoveryPath) await rm(dirname(result.recoveryPath), { recursive: true, force: true });
		}
	});

	it("keeps numbers from staged, unstaged and ignored files when allocating across checkouts", async () => {
		const { main, sibling } = await setupPair();
		await Bun.write(join(sibling.fs.docsDir, "policies", "rules.MD"), "---\nid: doc-12\ntitle: Policy\n---\n");
		await $`git add backlog/docs`.cwd(WORKTREE_DIR).quiet();
		await Bun.write(join(sibling.fs.decisionsDir, "data store.md"), "---\nid: decision-18\ntitle: Storage\n---\n");
		await Bun.write(join(WORKTREE_DIR, ".gitignore"), "backlog/tasks/*.md\n");
		await Bun.write(
			join(sibling.fs.tasksDir, "task-27 - Local.md"),
			"---\nid: TASK-27\ntitle: Local\nstatus: To Do\n---\n",
		);
		expect((await main.createDocumentFromInput({ title: "Next guide" })).id).toBe("doc-13");
		expect((await main.createDecisionFromInput({ title: "Next decision" })).id).toBe("decision-19");
		await main.archiveTask("2", false);
		await sibling.updateTaskFromInput("1", { ordinal: 90000 }, false);
		expect((await main.createTaskFromInput({ title: "Next task" }, false)).task).toMatchObject({
			id: "TASK-28",
			ordinal: 2000,
		});
		await main.updateTaskFromInput("1", { ordinal: 3000 }, false);
		expect((await main.createTaskFromInput({ title: "Last task" }, false)).task.ordinal).toBe(4000);
	});

	it("names a malformed decision in a sibling worktree when it blocks a new decision ID", async () => {
		const { main, sibling } = await setupPair();
		await Bun.write(join(sibling.fs.decisionsDir, "decision-7 - Broken.md"), "---\nid: [decision-7\n---\n");
		await expect(main.createDecisionFromInput({ title: "Next decision" })).rejects.toThrow(
			`Cannot allocate an ID. Check unreadable records in ${join(WORKTREE_DIR, "backlog")}: decision-7 - Broken.md`,
		);
	});

	it("keeps live sessions on one complete checkout while Git replaces several tasks", async () => {
		const { main } = await setupPair();
		const store = await main.openLiveSession();
		const counts: number[] = [];
		const changed = () => store.getTasks().filter((task) => task.status === "In Progress").length;
		const stop = store.subscribe((event) => {
			if (event.type === "tasks") counts.push(changed());
		});
		const paths = store.getTasks().map((task) => task.filePath);
		const lock = join(TEST_DIR, ".git", "index.lock");
		await writeFile(lock, "");
		try {
			for (const path of paths) {
				if (!path) throw new Error("Missing task path");
				await writeFile(path, (await readFile(path, "utf8")).replace("status: To Do", "status: In Progress"));
				await Bun.sleep(200);
			}
		} finally {
			await rm(lock);
		}
		await waitUntil(() => changed() === 2, "complete checkout published", 4000);
		stop();
		expect(counts).not.toContain(1);
	});

	it("never lists a partially populated task directory while Git is switching the checkout", async () => {
		const { main } = await setupPair();
		const path = (await main.fs.loadTask("1"))?.filePath;
		if (!path) throw new Error("Missing working copy");
		const original = await readFile(path);
		const lock = join(TEST_DIR, ".git", "index.lock");
		await writeFile(lock, "");
		await rm(path);
		const switching = main.queryTasks();
		try {
			await Bun.sleep(200);
			await writeFile(path, original);
		} finally {
			await rm(lock);
		}
		const tasks = await switching;
		expect(tasks.map((task) => task.id).sort()).toEqual(["TASK-1", "TASK-2"]);
	});

	it("keeps a deleted worktree dependency out of its branch task's readiness", async () => {
		const { main, sibling } = await setupPair();
		const { task: target } = await sibling.createTaskFromInput({ title: "Prerequisite", status: "Done" }, false);
		const { task: child } = await sibling.createTaskFromInput({ title: "Child", dependencies: [target.id] }, false);
		await $`git add backlog`.cwd(WORKTREE_DIR).quiet();
		await $`git commit -m "Both tasks"`.cwd(WORKTREE_DIR).quiet();
		const path = (await sibling.fs.loadTask(target.id))?.filePath;
		if (!path) throw new Error("Missing prerequisite");
		await rm(path);
		const rows = await readProjectTaskList(main);
		expect(rows.tasks.some((task) => task.id === target.id)).toBe(false);
		expect(rows.tasks.find((task) => task.id === child.id)).toMatchObject({
			isReady: false,
			flow: { missing: [target.id] },
		});
	});

	it("dates a clean status by its commit when an older linked checkout has a newer manual edit", async () => {
		const { main, sibling } = await setupPair();
		const here = (await main.fs.loadTask("1"))?.filePath;
		const there = (await sibling.fs.loadTask("1"))?.filePath;
		if (!here || !there) throw new Error("Missing working copies");
		const initial = await readFile(here, "utf8");
		await writeFile(here, initial.replace("status: To Do", "status: Done"));
		await $`git commit -am "Finished"`.cwd(TEST_DIR).quiet();
		await writeFile(there, initial.replace("status: To Do", "status: In Progress"));
		// A checkout changes file times even if nothing has changed in the task.
		const editTime = new Date(Date.now() + 10_000);
		const checkoutTime = new Date(Date.now() + 20_000);
		await utimes(there, editTime, editTime);
		await utimes(here, checkoutTime, checkoutTime);
		for (const project of [main, sibling]) expect((await project.getTask("1"))?.status).toBe("In Progress");
	});

	it("removes the last label in a sibling where the stored label list is already empty", async () => {
		const { main, sibling } = await setupPair();
		await main.updateTaskFromInput("1", { addLabels: ["urgent"] }, false);
		const cleared = await sibling.updateTaskFromInput("1", { removeLabels: ["urgent"] }, false);
		expect(cleared.labels).toEqual([]);
		expect((await main.getTask("1"))?.labels).toEqual([]);
		expect((await sibling.fs.loadTask("1"))?.fieldUpdatedAt?.labels).toBeDefined();
		expect((await main.fs.loadTask("1"))?.labels).toEqual(["urgent"]);
	});

	it("does not copy an unchanged sibling label into a local status edit", async () => {
		const { main, sibling } = await setupPair();
		await main.updateTaskFromInput("1", { addLabels: ["urgent"] }, false);
		await sibling.updateTaskFromInput("1", { addLabels: ["urgent"], status: "In Progress" }, false);
		const local = await sibling.fs.loadTask("1");
		expect(local?.labels).toEqual([]);
		expect(local?.fieldUpdatedAt?.labels).toBeUndefined();
		expect(await main.getTask("1")).toMatchObject({ status: "In Progress", labels: ["urgent"] });
	});

	it("checks the displayed criteria for status moves and newly edited criteria in the terminal editor", async () => {
		const { main, sibling } = await setupPair();
		await sibling.updateTaskFromInput("1", { acceptanceCriteria: [{ text: "Sibling check" }] }, false);
		await expect(main.updateTaskFromInput("1", { status: "Done" }, false)).rejects.toThrow("--force");
		expect((await main.fs.loadTask("1"))?.status).toBe("To Do");

		main.openEditor = async (path) => {
			await sibling.updateTaskFromInput("2", { description: "Sibling text" }, false);
			expect((await main.getTask("2"))?.description).toBe("Sibling text");
			const content = (await readFile(path, "utf8")).replace("status: To Do", "status: Done");
			await writeFile(
				path,
				`${content}\n## Acceptance Criteria\n<!-- AC:BEGIN -->\n- [ ] #1 Local check\n<!-- AC:END -->\n`,
			);
			return true;
		};
		const prompts: string[] = [];
		const result = await main.editTaskInTui("2", undefined, undefined, async (prompt) => {
			prompts.push(prompt);
			return true;
		});
		expect(result.changed, result.reason ?? result.error).toBe(true);
		expect(prompts).toHaveLength(1);
		expect((await main.fs.loadTask("2"))?.acceptanceCriteriaItems?.[0]?.checked).toBe(false);
	});

	it("refuses to replace a different local body using a sibling's latest description", async () => {
		const { main, sibling } = await setupPair();
		await sibling.updateTaskFromInput("1", { description: "Owned by secondary" }, false);
		expect((await main.getTask("1"))?.description).toBe("Owned by secondary");
		await expect(
			main.updateTaskFromInput("1", { description: "Overwritten", addLabels: ["unsafe"] }, false),
		).rejects.toThrow("secondary");
		const applied = await main.updateTaskFromInput("1", { addLabels: ["safe"] }, false);
		expect(applied).toMatchObject({ labels: ["safe"], description: "Owned by secondary" });
		expect((await main.fs.loadTask("1"))?.description).toBeFalsy();
		expect((await sibling.fs.loadTask("1"))?.labels).toEqual([]);
	});

	it("shows Done from a sibling without declaring a local dependent ready before its prerequisite arrives", async () => {
		const { main, sibling } = await setupPair();
		await main.updateTaskFromInput("2", { dependencies: ["TASK-1"] }, false);
		await sibling.updateTaskFromInput("1", { status: "Done" }, false);
		const rows = await main.queryTasks();
		expect(rows.find((task) => task.id === "TASK-1")?.status).toBe("Done");
		const dependent = rows.find((task) => task.id === "TASK-2");
		if (!dependent) throw new Error("Missing dependent");
		const detail = await loadTaskDetail(main, dependent);
		expect(detail.readiness).toMatchObject({ isReady: false, blockingDependencies: ["TASK-1"] });
		expect(detail.dependencyGraph.nodes.find((node) => node.id === "TASK-1")).toMatchObject({
			status: "To Do",
			completed: false,
		});
		expect((await loadTaskListItems(main, [dependent]))[0]?.isBlocked).toBe(true);
		expect((await readProjectTaskList(main)).tasks.find((task) => task.id === "TASK-2")?.isReady).toBe(false);
		await main.updateTaskFromInput("1", { status: "Done" }, false);
		expect((await readProjectTaskList(main)).tasks.find((task) => task.id === "TASK-2")?.isReady).toBe(true);
	});

	it.each([true, false])(
		"catches a dependency cycle split across linked checkouts after the first writer releases the lock (branch checks: %s)",
		async (checkActiveBranches) => {
			const { main, sibling } = await setupPair(checkActiveBranches);
			await main.updateTaskFromInput("1", { addDependencies: ["TASK-2"] }, false);
			const dependencies = ["TASK-1"];
			for (const input of [{ dependencies }, { dependencies, assignee: ["@me"] }]) {
				await expect(sibling.updateTaskFromInput("2", input, false)).rejects.toThrow("cycle");
			}
			expect((await sibling.fs.loadTask("2"))?.dependencies).toEqual([]);

			// TASK-1 depends on TASK-2. As a draft it would get the ID of a draft that TASK-2 needs in the other checkout.
			const { task: draft } = await sibling.createTaskFromInput({ title: "C", status: "Draft" }, false);
			await sibling.updateTaskFromInput("2", { dependencies: [draft.id] }, false);
			await expect(main.updateTaskFromInput("1", { status: "Draft" }, false)).rejects.toThrow("cycle");
		},
	);

	it("changes the links of a task that has different text on another branch when branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		await main.createTaskFromInput({ title: "C" }, false);
		const elsewhere = { description: "Sibling text", labels: ["sibling"], status: "Done" };
		await sibling.updateTaskFromInput("1", elsewhere, false);
		const here = { title: "A", description: "", labels: [], status: "To Do" };

		const dependencies = ["TASK-2", "TASK-3"];
		const linked = await main.updateTaskFromInput("1", { addDependencies: dependencies }, false);
		expect(linked).toMatchObject({ ...here, dependencies });

		const branches = spyOn(main.git, "listRecentBranchTips");
		const references = ["https://example.com/design"];
		const referenced = await main.updateTaskFromInput("1", { addReferences: references }, false);
		expect(referenced).toMatchObject({ ...here, dependencies, references });
		// The browser sends the whole list when it removes one dependency.
		const shortened = await main.updateTaskFromInput("1", { dependencies: ["TASK-2"] }, false);
		expect(shortened).toMatchObject({ ...here, dependencies: ["TASK-2"], references });
		const demotion = { removeDependencies: ["TASK-2"], status: "Draft" };
		const draft = await main.updateTaskFromInput("1", demotion, false);
		expect(draft).toMatchObject({ ...here, status: "Draft", dependencies: [], references });
		expect(branches).not.toHaveBeenCalled();
	});

	it("reads other branches in the terminal editor just for a new dependency or assignment when branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		await main.createTaskFromInput({ title: "C" }, false);
		await main.updateTaskFromInput("1", { dependencies: ["TASK-2", "TASK-3"] }, false);
		const prompts: string[] = [];
		const edit = (before: string, after: string) => {
			main.openEditor = async (path) => {
				await writeFile(path, (await readFile(path, "utf8")).replace(before, after));
				return true;
			};
			return main.editTaskInTui("1", undefined, undefined, async (prompt) => {
				prompts.push(prompt);
				return true;
			});
		};
		const branches = spyOn(main.git, "listRecentBranchTips");
		expect((await edit("  - TASK-2\n", "")).task?.dependencies).toEqual(["TASK-3"]);
		expect(branches).not.toHaveBeenCalled();

		await sibling.updateTaskFromInput("2", { addDependencies: ["TASK-1"] }, false);
		const refused = await edit("  - TASK-3\n", "  - TASK-3\n  - TASK-2\n");
		if (refused.recoveryPath) await rm(dirname(refused.recoveryPath), { recursive: true, force: true });
		expect(refused.error).toContain("cycle");
		expect((await main.fs.loadTask("1"))?.dependencies).toEqual(["TASK-3"]);

		await sibling.updateTaskFromInput("1", { assignee: ["@owner"], title: "A of the owner" }, false);
		const taken = await edit("assignee: []", "assignee: ['@me']");
		expect(prompts).toEqual([expect.stringContaining("@owner")]);
		expect(taken.task).toMatchObject({ title: "A", assignee: ["@me"] });
	});

	it("saves a new dependency when another read ends during its check and branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		await main.createTaskFromInput({ title: "C" }, false);
		const commitThere = async (description: string) => {
			await sibling.updateTaskFromInput("2", { description }, false);
			await $`git commit -am ${description}`.cwd(WORKTREE_DIR).quiet();
		};
		await commitThere("First text");
		await main.updateTaskFromInput("1", { addDependencies: ["TASK-2"] }, false);

		// The next check has the first text in its cache and waits for the second one. Meanwhile this program reads its own
		// tasks, as a browser server does.
		await commitThere("Second text");
		const readBlobs = main.git.readBlobs.bind(main.git);
		main.git.readBlobs = async (keys) => {
			await main.loadTasks();
			return readBlobs(keys);
		};
		const saved = await main.updateTaskFromInput("1", { addDependencies: ["TASK-3"] }, false);
		expect(saved.dependencies).toEqual(["TASK-2", "TASK-3"]);
	});

	it("does not read remote branches for a check while another read runs and branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		const config = await main.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await main.fs.saveConfig({ ...config, remoteOperations: true });
		for (const title of ["First", "Second"]) await main.createDecisionFromInput({ title }, false);
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m decisions`.cwd(TEST_DIR).quiet();
		await $`git merge --ff-only main`.cwd(WORKTREE_DIR).quiet();
		// Only a fetched branch of another clone has a holder for TASK-1 and a newer text of the first decision.
		await sibling.updateTaskFromInput("1", { assignee: ["@remote"] }, false);
		await sibling.updateDecisionFromInput("1", { context: "Changed in another clone" }, false);
		await $`git commit -am "Work in another clone"`.cwd(WORKTREE_DIR).quiet();
		await $`git update-ref refs/remotes/origin/work HEAD`.cwd(WORKTREE_DIR).quiet();
		await $`git reset --hard HEAD~1`.cwd(WORKTREE_DIR).quiet();

		// Each time before a check lists the branches, this program reads its own tasks, as a browser server does.
		const repositoryRoot = main.git.getRepositoryRoot.bind(main.git);
		let reading = false;
		main.git.getRepositoryRoot = async () => {
			if (!reading) {
				reading = true;
				await main.loadTasks();
				reading = false;
			}
			return repositoryRoot();
		};
		expect((await main.updateTaskFromInput("1", { assignee: ["@me"] }, false)).assignee).toEqual(["@me"]);
		await main.updateDecisionFromInput("1", { supersededBy: "decision-2" }, false);
		expect((await main.getStoredDecision("1"))?.supersededBy).toBe("decision-2");
	});

	it("reads other branches in a draft edit just for a new dependency when branch checks are off", async () => {
		const { main } = await setupPair(false);
		const dependencies = ["TASK-1", "TASK-2"];
		const { task } = await main.createTaskFromInput({ title: "C", status: "Draft", dependencies }, false);
		const branches = spyOn(main.git, "listRecentBranchTips");
		// The browser sends the whole list when it removes one dependency.
		const shortened = await main.editTaskOrDraft(task.id, { dependencies: ["TASK-1"] }, false);
		expect(shortened.task.dependencies).toEqual(["TASK-1"]);
		expect(branches).not.toHaveBeenCalled();

		await main.editTaskOrDraft(task.id, { dependencies }, false);
		expect(branches).toHaveBeenCalled();
	});

	it("does not allow two local checkouts to make a cycle of replacement decisions", async () => {
		const { main, sibling } = await setupPair();
		await main.createDecisionFromInput({ title: "First" }, false);
		await main.createDecisionFromInput({ title: "Second" }, false);
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m decisions`.cwd(TEST_DIR).quiet();
		await $`git merge --ff-only main`.cwd(WORKTREE_DIR).quiet();
		await main.updateDecisionFromInput("1", { supersededBy: "decision-2" }, false);
		await expect(sibling.updateDecisionFromInput("2", { supersededBy: "decision-1" }, false)).rejects.toThrow("cycle");
		expect((await sibling.getStoredDecision("2"))?.supersededBy).toBeUndefined();
	});

	it("reconciles an untracked sibling rename between discovery and the contents read", async () => {
		const { main, sibling } = await setupPair();
		const { task } = await sibling.createTaskFromInput({ title: "Before" }, false);
		const original = main.fs.listTasks.bind(main.fs);
		let moved = false;
		main.fs.listTasks = async () => {
			if (!moved) {
				moved = true;
				await sibling.updateTaskFromInput(task.id, { title: "After", labels: ["saved"] }, false);
			}
			return original();
		};
		const read = await main.queryTasks();
		expect(moved).toBe(true);
		expect(read.filter((row) => row.id === task.id)).toMatchObject([{ title: "After", labels: ["saved"] }]);
	});

	/** Runs `change` every time `main` starts to look for changed files in the sibling checkout. A read looks for them
	 * twice: before it opens the files, and again after that to check whether the result is still right. */
	function duringSiblingScans(main: Core, change: (scan: number) => Promise<unknown>) {
		const readGit = main.gitOps.readGit.bind(main.gitOps);
		let scans = 0;
		return spyOn(main.gitOps, "readGit").mockImplementation(async (args, input, cwd) => {
			if (args[0] === "diff" && cwd === WORKTREE_DIR) await change(++scans);
			return readGit(args, input, cwd);
		});
	}

	it.each(["task", "document"] as const)("finishes a list while a sibling saves a %s in every scan", async (kind) => {
		const { main, sibling } = await setupPair();
		const guide = await sibling.createDocumentFromInput({ title: "Guide" }, false);
		const taskFile = (await sibling.fs.loadTask("1"))?.filePath ?? "";
		const file = kind === "task" ? taskFile : sibling.fs.contentRecordFilePath("document", guide);
		const list = async () => {
			const records = kind === "task" ? await main.queryTasks() : await main.listDocuments();
			return records.map((record) => record.title);
		};
		let lastSaved = "";
		const saves = duringSiblingScans(main, async (scan) => {
			lastSaved = `Save ${scan}`;
			const text = await readFile(file, "utf8");
			await sibling.fs.writeRecordIfUnchanged(
				file,
				text,
				text.replace(/^title: .*$/m, `title: ${lastSaved}`),
				"Task TASK-1",
			);
		});
		expect(await list()).toContainEqual(expect.stringMatching(/^Save \d+$/));
		saves.mockRestore();
		// The first list can show an earlier save. The next one must notice the last save.
		expect(await list()).toContain(lastSaved);
	});

	it("shows a document that a sibling saved before the request, although a list was already running", async () => {
		const { main, sibling } = await setupPair();
		await sibling.createDocumentFromInput({ title: "Guide", content: "Old text" }, false);
		const list = async () => (await main.listDocuments()).map((document) => document.rawContent);
		let requested: Promise<string[]> | undefined;
		duringSiblingScans(main, async (scan) => {
			if (scan !== 2) return;
			await sibling.updateDocumentFromInput({ id: "doc-1", content: "New text" }, false);
			requested = list();
		});
		expect(await list()).toEqual(["Old text"]);
		expect(await requested).toEqual(["New text"]);
	});

	it.each([
		{ name: "renames an uncommitted task", id: "3", commit: false },
		{ name: "renames a committed task", id: "1", commit: false },
		{ name: "renames a task and commits it", id: "1", commit: true },
	])("starts a list again when a sibling $name after its files were read", async ({ id, commit }) => {
		const { main, sibling } = await setupPair();
		await sibling.createTaskFromInput({ title: "C" }, false);
		duringSiblingScans(main, async (scan) => {
			if (scan === 2) await sibling.updateTaskFromInput(id, { title: "New name" }, commit);
		});
		expect((await main.queryTasks()).map((task) => task.title)).toContain("New name");
	});

	it("refuses an edit when a sibling saves the same task or document during the checks", async () => {
		const { main, sibling } = await setupPair();
		await main.createDocumentFromInput({ title: "Guide" }, false);
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m guide`.cwd(TEST_DIR).quiet();
		await $`git merge --ff-only main`.cwd(WORKTREE_DIR).quiet();

		const withSharedTaskLocks = main.fs.withSharedTaskLocks.bind(main.fs);
		main.fs.withSharedTaskLocks = async (ids, edit) => {
			await sibling.updateTaskFromInput("1", { assignee: ["@sibling"] }, false);
			return withSharedTaskLocks(ids, edit);
		};
		await expect(main.updateTaskFromInput("1", { assignee: ["@main"] }, false)).rejects.toThrow("@sibling");

		duringSiblingScans(main, async (scan) => {
			if (scan === 2) await sibling.updateDocumentFromInput({ id: "doc-1", content: "Newer text" }, false);
		});
		await expect(main.updateDocumentFromInput({ id: "doc-1", content: "Older text" }, false)).rejects.toThrow(
			"Edit it on secondary",
		);
	});

	it("combines actual field changes, including a reopen to the stored value, before either worktree commits", async () => {
		mainCore = new Core(TEST_DIR);
		await initializeTestProject(mainCore, "Two live checkouts", true);
		const config = await mainCore.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await mainCore.fs.saveConfig({ ...config, checkActiveBranches: true, remoteOperations: false });
		await mainCore.createTaskFromInput({ title: "Shared" }, false);
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Initial task"`.cwd(TEST_DIR).quiet();
		await $`git worktree add ${WORKTREE_DIR} -b feature/HEADERS`.cwd(TEST_DIR).quiet();
		worktreeAdded = true;
		featureCore = new Core(WORKTREE_DIR);
		const read = async (core: Core) => (await core.queryTasks()).find((row) => row.id === "TASK-1");
		expect((await read(mainCore))?.status).toBe("To Do");
		await featureCore.updateTaskFromInput("TASK-1", { status: "In Progress" }, false);
		await mainCore.updateTaskFromInput("TASK-1", { addLabels: ["urgent"] }, false);
		for (const core of [mainCore, featureCore]) {
			expect(await read(core)).toMatchObject({ status: "In Progress", labels: ["urgent"] });
		}
		expect((await mainCore.fs.loadTask("TASK-1"))?.status).toBe("To Do");
		expect((await featureCore.fs.loadTask("TASK-1"))?.labels).toEqual([]);
		await featureCore.updateTaskFromInput("TASK-1", { status: "Done" }, false);
		expect((await read(mainCore))?.status).toBe("Done");
		await mainCore.updateTaskFromInput("TASK-1", { status: "To Do" }, false);
		for (const core of [mainCore, featureCore, new Core(TEST_DIR)]) {
			expect(await read(core)).toMatchObject({ status: "To Do", labels: ["urgent"] });
		}
		await featureCore.updateTaskFromInput("TASK-1", { status: "Done", addLabels: ["feature"] }, false);
		await mainCore.moveTasksToStatus({ taskIds: ["TASK-1"], targetStatus: "To Do", autoCommit: false });
		expect(await read(featureCore)).toMatchObject({ status: "To Do", labels: ["urgent", "feature"] });
		expect((await mainCore.fs.loadTask("TASK-1"))?.labels).toEqual(["urgent"]);
		await featureCore.createTaskFromInput({ title: "Untracked on feature" }, false);
		expect((await mainCore.queryTasks()).map((row) => row.title)).toContain("Untracked on feature");
		await $`git add backlog`.cwd(WORKTREE_DIR).quiet();
		await $`git commit -m "Commit feature tasks"`.cwd(WORKTREE_DIR).quiet();
		expect(await read(mainCore)).toMatchObject({ status: "To Do", labels: ["urgent", "feature"] });
		await featureCore.archiveTask("TASK-2", false);
		expect((await mainCore.queryTasks()).map((row) => row.title)).not.toContain("Untracked on feature");
	});

	it("allows one assignee, confirms the exact holder and rejects stale takeovers across worktrees", async () => {
		mainCore = new Core(TEST_DIR);
		await initializeTestProject(mainCore, "Claims", true);
		const config = await mainCore.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await mainCore.fs.saveConfig({ ...config, checkActiveBranches: true, remoteOperations: false });
		await mainCore.createTaskFromInput({ title: "One owner" }, false);
		await $`git add backlog`.cwd(TEST_DIR).quiet();
		await $`git commit -m initial`.cwd(TEST_DIR).quiet();
		await $`git worktree add ${WORKTREE_DIR} -b feature`.cwd(TEST_DIR).quiet();
		worktreeAdded = true;
		featureCore = new Core(WORKTREE_DIR);
		const take = (core: Core, assignee: string, takeOver?: string) =>
			core.updateTaskFromInput("1", { assignee: [assignee], takeOver }, false);
		const requests = await Promise.allSettled([take(mainCore, "@same"), take(featureCore, "@same")]);
		expect(requests.filter((request) => request.status === "fulfilled")).toHaveLength(1);
		const loser = requests[0]?.status === "rejected" ? mainCore : featureCore;
		const refused = await loser
			.updateTaskFromInput("1", { assignee: ["@same"], labels: ["blocked"], status: "Done" }, false)
			.catch((error: Error) => error);
		if (!(refused instanceof Error)) throw new Error("Missing confirmation");
		const revision = refused.message.match(/--take-over ([a-f0-9]+)/)?.[1];
		expect(revision).toBeTruthy();
		expect(await loser.fs.loadTask("1")).toMatchObject({ labels: [], assignee: [], status: "To Do" });
		await take(loser, "@second", revision);
		await expect(take(mainCore, "@third", revision)).rejects.toThrow("@second");
		expect((await featureCore.getTask("1"))?.assignee).toEqual(["@second"]);
		await expect(loser.updateTaskFromInput("1", { assignee: [] }, false)).rejects.toThrow("--take-over");
	});

	/** The revision of the task as a view in this checkout prints it. */
	async function shownRevision(core: Core, id = "1") {
		const task = await core.getTask(id);
		if (!task) throw new Error("Missing task");
		return (await loadTaskDetail(core, task)).revision;
	}

	it("refuses an edit when another checkout changed the status after the read, but not when a card moved", async () => {
		const { main, sibling } = await setupPair();
		const read = await shownRevision(main);
		await sibling.updateTaskFromInput("1", { ordinal: 5000 }, false);
		expect(await shownRevision(main)).toBe(read);
		await main.updateTaskFromInput("1", { implementationPlan: "First plan", expectedRevision: read }, false);

		const outdated = await shownRevision(main);
		await sibling.updateTaskFromInput("1", { status: "In Progress" }, false);
		const lateEdit = { implementationPlan: "Late plan", expectedRevision: outdated };
		await expect(main.updateTaskFromInput("1", lateEdit, false)).rejects.toThrow(RecordChangedError);
		const lateDemotion = { ...lateEdit, status: "Draft" };
		await expect(main.editTaskOrDraft("TASK-1", lateDemotion, false)).rejects.toThrow(RecordChangedError);
		expect(await main.fs.loadTask("1")).toMatchObject({ implementationPlan: "First plan", status: "To Do" });
	});

	it("accepts the shown revision for a status while another checkout has the newest text", async () => {
		const { main, sibling } = await setupPair();
		await sibling.updateTaskFromInput("1", { description: "Newest text" }, false);
		const saved = await main.updateTaskFromInput(
			"1",
			{ status: "Done", expectedRevision: await shownRevision(main) },
			false,
		);
		expect(saved).toMatchObject({ status: "Done", description: "Newest text" });
		expect(taskRevision(saved)).toBe(await shownRevision(main));
		// The revision is right, but this checkout has older text. The refusal says where to edit it.
		const textEdit = { description: "Other text", expectedRevision: await shownRevision(main) };
		await expect(main.updateTaskFromInput("1", textEdit, false)).rejects.toThrow('branch "secondary"');
	});

	it.each([
		["branch checks are off", { checkActiveBranches: false }],
		["the branch is older than the age limit", { checkActiveBranches: true, activeBranchDays: 1 }],
	])("uses the revision of the shown task when an edit also reads hidden branches because %s", async (_, settings) => {
		const { main, sibling } = await setupPair();
		const config = await main.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await main.fs.saveConfig({ ...config, ...settings });
		await $`git switch -c claims`.cwd(WORKTREE_DIR).quiet();
		await sibling.updateTaskFromInput("1", { assignee: ["@owner"] }, false);
		await sibling.updateTaskFromInput("2", { status: "In Progress", description: "Hidden text" }, false);
		await $`git add backlog`.cwd(WORKTREE_DIR).quiet();
		const lastWeek = new Date(Date.now() - 7 * 86_400_000).toISOString();
		await $`git commit -m claim`
			.cwd(WORKTREE_DIR)
			.env({ ...process.env, GIT_AUTHOR_DATE: lastWeek, GIT_COMMITTER_DATE: lastWeek })
			.quiet();
		await $`git switch secondary`.cwd(WORKTREE_DIR).quiet();

		expect((await main.getTask("1"))?.assignee).toEqual([]);
		const claim = (expectedRevision: string) =>
			main.updateTaskFromInput("1", { assignee: ["@me"], expectedRevision }, false);
		const read = await shownRevision(main);
		await expect(claim(read)).rejects.toThrow(TaskAssignmentConflict);
		await main.updateTaskFromInput("1", { labels: ["urgent"] }, false);
		await expect(claim(read)).rejects.toThrow(RecordChangedError);

		// Nobody holds task 2, so this edit changes nothing. It answers with the shown task, without the hidden text.
		const unchanged = await main.updateTaskFromInput("2", { assignee: [] }, false);
		expect(taskRevision(unchanged)).toBe(await shownRevision(main, "2"));
		const dependent = { dependencies: ["TASK-1"], expectedRevision: taskRevision(unchanged) };
		const saved = await main.updateTaskFromInput("2", dependent, false);
		expect(taskRevision(saved)).toBe(await shownRevision(main, "2"));
	});

	it("protects claims on other branches and takes them over in this checkout's text when branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		const owner = ["@owner"];
		// TASK-2 is claimed on a branch without a checkout, TASK-1 in an uncommitted file of the linked checkout.
		await $`git switch -c claims`.cwd(WORKTREE_DIR).quiet();
		await sibling.updateTaskFromInput("2", { assignee: owner, title: "B of the owner" }, false);
		await $`git add backlog`.cwd(WORKTREE_DIR).quiet();
		await $`git commit -m claim`.cwd(WORKTREE_DIR).quiet();
		await $`git switch secondary`.cwd(WORKTREE_DIR).quiet();
		// The clock of this owner is an hour ahead.
		setSystemTime(new Date(Date.now() + 3_600_000));
		try {
			await sibling.updateTaskFromInput("1", { assignee: owner, title: "A of the owner" }, false);
		} finally {
			setSystemTime();
		}

		const takeOver = async (id: string) => {
			const refused = await main.updateTaskFromInput(id, { assignee: ["@me"] }, false).catch((error) => error);
			if (!(refused instanceof TaskAssignmentConflict)) throw refused;
			return main.updateTaskFromInput(id, { assignee: ["@me"], takeOver: refused.revision }, false);
		};
		const demotion = { assignee: ["@me"], status: "Draft" };
		await expect(main.updateTaskFromInput("1", demotion, false)).rejects.toThrow("@owner");
		expect(await takeOver("1")).toMatchObject({ title: "A", assignee: ["@me"] });
		expect(await takeOver("2")).toMatchObject({ title: "B", assignee: ["@me"] });
		await expect(sibling.updateTaskFromInput("1", { assignee: owner }, false)).rejects.toThrow("@me");
	});

	it("reads only the copies of the assigned task when branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		for (const id of ["1", "2"]) await sibling.updateTaskFromInput(id, { description: "Sibling text" }, false);
		await sibling.updateTaskFromInput("1", { dependencies: ["TASK-2"] }, false);
		// The other branch writes the number of the assigned task with more digits.
		await $`git mv "task-1 - A.md" "task-001 - A.md"`.cwd(sibling.fs.tasksDir).quiet();
		await $`git commit -am "Both tasks"`.cwd(WORKTREE_DIR).quiet();
		// The other task has an uncommitted change that cannot be read, because a folder replaces its file.
		const unreadable = join(sibling.fs.tasksDir, "task-2 - B.md");
		await rm(unreadable);
		await mkdir(unreadable);

		const contents: string[] = [];
		const readBlobs = main.git.readBlobs.bind(main.git);
		main.git.readBlobs = async (keys) => {
			const files = await readBlobs(keys);
			contents.push(...files.values());
			return files;
		};
		expect((await main.updateTaskFromInput("1", { assignee: ["@me"] }, false)).assignee).toEqual(["@me"]);
		expect(contents.filter((content) => content.includes("Sibling text"))).toHaveLength(1);
		expect(contents.filter((content) => content.includes("id: TASK-2"))).toEqual([]);
	});

	it("protects a claim on a task whose file name has another ID when branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		await $`git mv "task-1 - A.md" "task-7 - A.md"`.cwd(main.fs.tasksDir).quiet();
		await $`git commit -m "Rename by hand"`.cwd(TEST_DIR).quiet();
		await $`git merge --ff-only main`.cwd(WORKTREE_DIR).quiet();
		await sibling.updateTaskFromInput("1", { assignee: ["@owner"] }, false);
		await expect(main.updateTaskFromInput("1", { assignee: ["@me"] }, false)).rejects.toThrow("@owner");
	});

	it("refuses an assignment when just one of the two branches renamed the file by hand and branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		// The other branch renames the file of TASK-1, and this one renames the file of TASK-2.
		await $`git mv "task-1 - A.md" "task-7 - A.md"`.cwd(sibling.fs.tasksDir).quiet();
		await $`git mv "task-2 - B.md" "task-8 - B.md"`.cwd(main.fs.tasksDir).quiet();
		for (const id of ["1", "2"]) {
			await sibling.updateTaskFromInput(id, { assignee: ["@owner"] }, false);
			const assignment = main.updateTaskFromInput(id, { assignee: ["@me"] }, false);
			await expect(assignment).rejects.toThrow(`TASK-${id} is ambiguous`);
		}
	});

	it("refuses an assignment when a held file on another branch may be a copy of the task and branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		// Older versions stored a creation date without a time.
		const oldFile = join(sibling.fs.tasksDir, "task-2 - B.md");
		const oldText = (await readFile(oldFile, "utf8")).replace(/^created_date: .*$/m, "created_date: '2025-06-08'");
		await writeFile(oldFile, oldText);
		for (const id of ["1", "2"]) {
			await sibling.updateTaskFromInput(id, { assignee: ["@owner"], title: "New title" }, false);
		}
		// A merge can keep the old file of a task next to the renamed one.
		await $`git checkout -- "task-1 - A.md"`.cwd(sibling.fs.tasksDir).quiet();

		const assign = async (id: string) => await main.updateTaskFromInput(id, { assignee: ["@me"] }, false);
		for (const id of ["1", "2"]) await expect(assign(id)).rejects.toThrow(`TASK-${id} is ambiguous`);

		// Files that nobody holds do not stop an assignment.
		for (const name of ["task-1 - New-title.md", "task-2 - New-title.md"]) {
			const file = join(sibling.fs.tasksDir, name);
			await writeFile(file, (await readFile(file, "utf8")).replace(/^assignee:\n {2}- .*$/m, "assignee: []"));
		}
		for (const id of ["1", "2"]) expect((await assign(id)).assignee).toEqual(["@me"]);
	});

	it("edits a task when another branch created its own task with the same ID and branch checks are off", async () => {
		const { main, sibling } = await setupPair(false);
		await main.createTaskFromInput({ title: "Created here" }, false);
		await writeFile(
			join(sibling.fs.tasksDir, "task-3 - Created-there.md"),
			"---\nid: TASK-3\ntitle: Created there\nstatus: To Do\nassignee: ['@other']\ncreated_date: '2025-08-09 10:11'\n---\n",
		);
		await main.updateTaskFromInput("3", { assignee: ["@me"] }, false);
		const saved = await main.updateTaskFromInput("3", { addDependencies: ["TASK-1"] }, false);
		expect(saved).toMatchObject({ title: "Created here", assignee: ["@me"], dependencies: ["TASK-1"] });
	});

	it("refreshes tasks committed in another worktree after startup when active branch checks are enabled", async () => {
		const setupCore = new Core(TEST_DIR);
		await initializeTestProject(setupCore, "Worktree Refresh", true);
		const config = await setupCore.filesystem.loadConfig();
		if (!config) {
			throw new Error("Expected initialized config");
		}
		await setupCore.filesystem.saveConfig({
			...config,
			checkActiveBranches: true,
			remoteOperations: false,
		});
		await $`git add backlog/config.yml`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Configure active branch scanning"`.cwd(TEST_DIR).quiet();

		mainCore = new Core(TEST_DIR, { enableWatchers: true });
		expect(await mainCore.queryTasks()).toEqual([]);
		expect(await mainCore.queryTasks({ query: "Created elsewhere" })).toEqual([]);

		await $`git worktree add ${WORKTREE_DIR} -b feature`.cwd(TEST_DIR).quiet();
		worktreeAdded = true;
		featureCore = new Core(WORKTREE_DIR);
		const worktreeTask: Task = {
			id: "task-1",
			title: "Created elsewhere",
			status: "To Do",
			assignee: [],
			createdDate: "2026-07-01",
			labels: [],
			dependencies: [],
			rawContent: "## Description\nCreated after the main Core initialized.",
		};
		await featureCore.createTask(worktreeTask, true);

		const searchResults = await mainCore.queryTasks({ query: "Created elsewhere" });
		expect(searchResults.map((task) => task.id)).toContain("TASK-1");

		const listedTasks = await mainCore.queryTasks();
		expect(listedTasks.map((task) => task.id)).toContain("TASK-1");
	});

	it("reconciles missed working-copy changes on warm list and search reads", async () => {
		mainCore = new Core(TEST_DIR, { enableWatchers: true });
		await initializeTestProject(mainCore, "Missed Working Copy Refresh", true);
		const config = await mainCore.filesystem.loadConfig();
		if (!config) throw new Error("Expected initialized config");
		await mainCore.filesystem.saveConfig({
			...config,
			checkActiveBranches: true,
			remoteOperations: false,
		});

		expect(await mainCore.queryTasks({ includeCrossBranch: true })).toEqual([]);
		const store = await mainCore.getContentStore();
		const fullRefreshSpy = spyOn(store, "refreshTasks");
		let localTasks: Task[] = [
			{
				id: "TASK-1",
				title: "Recovered by list",
				status: "To Do",
				assignee: [],
				createdDate: "2026-08-10",
				labels: [],
				dependencies: [],
			},
		];
		mainCore.fs.listTasks = async () => localTasks.map((task) => ({ ...task }));

		expect((await mainCore.queryTasks({ includeCrossBranch: true })).map((task) => task.title)).toEqual([
			"Recovered by list",
		]);

		const listedTask = localTasks[0];
		if (!listedTask) throw new Error("Expected the list task");
		localTasks = [{ ...listedTask, title: "Recovered by search" }];
		expect(
			(await mainCore.queryTasks({ query: "Recovered by search", includeCrossBranch: true })).map((task) => task.title),
		).toEqual(["Recovered by search"]);

		const searchService = await mainCore.getSearchService();
		localTasks = [{ ...listedTask, title: "Recovered by direct refresh" }];
		expect(await mainCore.refreshTasksForTaskRead()).toBe(false);
		expect(
			searchService
				.search({ query: "Recovered by direct refresh", types: ["task"] })
				.flatMap((result) => (result.type === "task" ? [result.task.title] : [])),
		).toEqual(["Recovered by direct refresh"]);
		expect(fullRefreshSpy).toHaveBeenCalledTimes(0);
	});

	it("serves repeated cross-branch reads from an unchanged watcher-backed corpus", async () => {
		mainCore = new Core(TEST_DIR, { enableWatchers: true });
		await initializeTestProject(mainCore, "Stable Browser Reads", true);
		const config = await mainCore.filesystem.loadConfig();
		if (!config) {
			throw new Error("Expected initialized config");
		}
		await mainCore.filesystem.saveConfig({
			...config,
			checkActiveBranches: false,
			remoteOperations: false,
		});

		await mainCore.queryTasks({ includeCrossBranch: true });
		const store = await mainCore.getContentStore();
		const refreshSpy = spyOn(store, "refreshTasks");
		const taskEvents: string[] = [];
		const unsubscribe = store.subscribe((event) => {
			if (event.type === "tasks") taskEvents.push(event.type);
		});

		await mainCore.queryTasks({ includeCrossBranch: true });
		await mainCore.queryTasks({ query: "missing", includeCrossBranch: true });
		await mainCore.previewDuplicateTaskIdRepair();

		expect(refreshSpy).toHaveBeenCalledTimes(0);
		expect(taskEvents).toEqual([]);
		unsubscribe();
	});

	it("does not rebuild the task corpus when only the current branch commit changes", async () => {
		mainCore = new Core(TEST_DIR, { enableWatchers: true });
		await initializeTestProject(mainCore, "Current Branch Commit", true);
		const config = await mainCore.filesystem.loadConfig();
		if (!config) throw new Error("Expected initialized config");
		await mainCore.filesystem.saveConfig({
			...config,
			checkActiveBranches: true,
			remoteOperations: false,
		});
		await $`git add backlog/config.yml`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Configure branch loading"`.cwd(TEST_DIR).quiet();

		expect(await mainCore.queryTasks({ includeCrossBranch: true })).toEqual([]);
		const store = await mainCore.getContentStore();
		const refreshSpy = spyOn(store, "refreshTasks");

		await Bun.write(`${TEST_DIR}/README.md`, "Unrelated current-branch change\n");
		await $`git add README.md`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Update readme"`.cwd(TEST_DIR).quiet();

		expect(await mainCore.queryTasks({ includeCrossBranch: true })).toEqual([]);
		expect(refreshSpy).toHaveBeenCalledTimes(0);
	});

	it("refreshes remote refs once when the browser read lease expires", async () => {
		mainCore = new Core(TEST_DIR, { enableWatchers: true });
		await initializeTestProject(mainCore, "Remote Ref Refresh", true);
		const config = await mainCore.filesystem.loadConfig();
		if (!config) {
			throw new Error("Expected initialized config");
		}
		await mainCore.filesystem.saveConfig({
			...config,
			checkActiveBranches: true,
			remoteOperations: true,
		});

		await mainCore.queryTasks({ includeCrossBranch: true });
		const fetchSpy = spyOn(mainCore.gitOps, "fetch");
		const refreshSpy = spyOn(await mainCore.getContentStore(), "refreshTasks");
		(mainCore as unknown as { lastRemoteRefRefreshAt: number }).lastRemoteRefRefreshAt = 0;

		await mainCore.queryTasks({ includeCrossBranch: true });
		await mainCore.queryTasks({ includeCrossBranch: true });

		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(refreshSpy).toHaveBeenCalledTimes(0);
	});

	it("keeps browser reads available when a leased remote refresh fails", async () => {
		mainCore = new Core(TEST_DIR, { enableWatchers: true });
		await initializeTestProject(mainCore, "Remote Ref Failure", true);
		const config = await mainCore.filesystem.loadConfig();
		if (!config) {
			throw new Error("Expected initialized config");
		}
		await mainCore.filesystem.saveConfig({
			...config,
			checkActiveBranches: true,
			remoteOperations: true,
		});

		await mainCore.queryTasks({ includeCrossBranch: true });
		const fetchSpy = spyOn(mainCore.gitOps, "fetch").mockRejectedValue(new Error("remote unavailable"));
		const errorSpy = spyOn(console, "error").mockImplementation(() => {});
		(mainCore as unknown as { lastRemoteRefRefreshAt: number }).lastRemoteRefRefreshAt = 0;

		await expect(mainCore.queryTasks({ includeCrossBranch: true })).resolves.toBeArray();
		await expect(mainCore.queryTasks({ includeCrossBranch: true })).resolves.toBeArray();

		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("showing the last fetched branches"));
	});
});
