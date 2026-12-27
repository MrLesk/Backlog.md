import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { rename } from "node:fs/promises";
import { join, relative } from "node:path";
import { $ } from "bun";
import type { ContentStore } from "../core/content-store.ts";
import { FileSystem } from "../file-system/operations.ts";
import { serializeTask } from "../markdown/serializer.ts";
import { BacklogServer } from "../server/index.ts";
import type { BacklogConfig, Task } from "../types/index.ts";
import { archiveTaskFile, createUniqueTestDir, retry, safeCleanup, standaloneProjectOf } from "./test-utils.ts";

let TEST_DIR: string;
let filesystem: FileSystem;
let server: BacklogServer | null = null;
let serverPort = 0;
let auxiliaryWorktreeDir: string | null = null;
let remoteRepoDir: string | null = null;

const routedTask: Task = {
	id: "BACK-001.02",
	title: "Fix labels and docs",
	status: "In Progress",
	assignee: ["@alex"],
	labels: ["web"],
	dependencies: [],
	createdDate: "2026-07-10",
};

async function request(path: string, init: RequestInit = {}, timeoutMs = 5000): Promise<Response> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);
	try {
		return await fetch(`http://127.0.0.1:${serverPort}${path}`, { ...init, signal: controller.signal });
	} finally {
		clearTimeout(timeout);
	}
}

async function replaceWatchedConfigFile(configPath: string, content: string): Promise<void> {
	const replacementPath = `${configPath}.replacement`;
	await Bun.write(replacementPath, content);
	await retry(
		async () => {
			await rename(replacementPath, configPath);
			return true;
		},
		10,
		25,
	);
}

async function startServer(): Promise<void> {
	server = new BacklogServer(TEST_DIR);
	await server.start(0, false);
	const port = server.getPort();
	expect(port).not.toBeNull();
	serverPort = port ?? 0;

	await retry(
		async () => {
			const statusResponse = await request("/api/status", {}, 500);
			if (!statusResponse.ok) throw new Error("server status endpoint not ready");
			return true;
		},
		10,
		50,
	);
}

async function restartWithActiveBranchCollision(
	branchTaskId: "BACK-1" | "BACK-001",
	includeBranchOnlyTask = false,
	useSamePath = branchTaskId === "BACK-1",
): Promise<void> {
	await server?.stop();
	server = null;

	const config = await filesystem.loadConfig();
	if (!config) {
		throw new Error("Expected test config");
	}
	await filesystem.saveConfig({ ...config, checkActiveBranches: true });
	const mainTask = { ...routedTask, id: "BACK-1", title: "Main collision task" };
	const mainTaskPath = await filesystem.saveTask(mainTask);
	await filesystem.saveTask({
		...mainTask,
		id: "BACK-002",
		title: "Inherited unchanged task",
		createdDate: "2026-07-10T08:21:37Z",
	});

	await $`git init -b main`.cwd(TEST_DIR).quiet();
	await $`git add backlog`.cwd(TEST_DIR).quiet();
	await $`git commit -m "Add main task"`.cwd(TEST_DIR).quiet();
	await $`git switch -c collision-shadow`.cwd(TEST_DIR).quiet();

	if (useSamePath) {
		const title = branchTaskId === "BACK-1" ? "Exact branch collision" : "Padded same-path version";
		await Bun.write(mainTaskPath, serializeTask({ ...mainTask, id: branchTaskId, title }));
	} else {
		await $`git rm -- ${relative(TEST_DIR, mainTaskPath)}`.cwd(TEST_DIR).quiet();
		await Bun.write(
			join(filesystem.tasksDir, "back-001 - Padded branch collision.md"),
			serializeTask({ ...mainTask, id: branchTaskId, title: "Padded branch collision" }),
		);
	}
	if (includeBranchOnlyTask) {
		await Bun.write(
			join(filesystem.tasksDir, "back-099 - Branch-only task.md"),
			serializeTask({ ...mainTask, id: "BACK-099", title: "Branch-only task" }),
		);
	}

	await $`git add backlog`.cwd(TEST_DIR).quiet();
	await $`git commit -m "Add branch collision"`.cwd(TEST_DIR).quiet();
	await $`git switch main`.cwd(TEST_DIR).quiet();
	await startServer();
}

async function restartWithActiveRemoteCollision(useSamePath = false): Promise<void> {
	await server?.stop();
	server = null;

	const config = await filesystem.loadConfig();
	if (!config) {
		throw new Error("Expected test config");
	}
	await filesystem.saveConfig({ ...config, checkActiveBranches: true, remoteOperations: true });
	const mainTask = { ...routedTask, id: "BACK-1", title: "Main collision task" };
	const mainTaskPath = await filesystem.saveTask(mainTask);

	await $`git init -b main`.cwd(TEST_DIR).quiet();
	await $`git add backlog`.cwd(TEST_DIR).quiet();
	await $`git commit -m "Add main task"`.cwd(TEST_DIR).quiet();

	remoteRepoDir = createUniqueTestDir("server-task-collision-remote");
	await $`git init --bare -b main ${remoteRepoDir}`.cwd(TEST_DIR).quiet();
	await $`git remote add origin ${remoteRepoDir}`.cwd(TEST_DIR).quiet();
	await $`git push -u origin main`.cwd(TEST_DIR).quiet();

	await $`git switch -c remote-update`.cwd(TEST_DIR).quiet();
	if (useSamePath) {
		await Bun.write(
			mainTaskPath,
			serializeTask({ ...mainTask, id: "BACK-001", title: "Remote same-path version", status: "Done" }),
		);
	} else {
		await $`git rm -- ${relative(TEST_DIR, mainTaskPath)}`.cwd(TEST_DIR).quiet();
		await Bun.write(
			join(filesystem.tasksDir, "back-1 - Remote-path-collision.md"),
			serializeTask({ ...mainTask, title: "Remote path collision" }),
		);
	}
	await $`git add backlog`.cwd(TEST_DIR).quiet();
	await $`git commit -m "Move task on remote main"`.cwd(TEST_DIR).quiet();
	await $`git push origin HEAD:main`.cwd(TEST_DIR).quiet();
	await $`git switch main`.cwd(TEST_DIR).quiet();
	await $`git branch -D remote-update`.cwd(TEST_DIR).quiet();
	await startServer();
}

async function restartWithActiveLegacyCollision(): Promise<void> {
	await server?.stop();
	server = null;

	const config = await filesystem.loadConfig();
	if (!config) {
		throw new Error("Expected test config");
	}
	await filesystem.saveConfig({ ...config, checkActiveBranches: true });
	const localTask = { ...routedTask, id: "BACK-PREFIXED", title: "Local legacy task" };
	const localTaskPath = await filesystem.saveTask(localTask);

	await $`git init -b main`.cwd(TEST_DIR).quiet();
	await $`git add backlog`.cwd(TEST_DIR).quiet();
	await $`git commit -m "Add local legacy task"`.cwd(TEST_DIR).quiet();
	await $`git switch -c legacy-collision-shadow`.cwd(TEST_DIR).quiet();
	await Bun.write(localTaskPath, serializeTask({ ...localTask, title: "Changed legacy branch task" }));
	await $`git add backlog`.cwd(TEST_DIR).quiet();
	await $`git commit -m "Change legacy task on branch"`.cwd(TEST_DIR).quiet();
	await $`git switch main`.cwd(TEST_DIR).quiet();
	await startServer();
}

async function replaceCollisionBranchTask(replacementId: string, title: string): Promise<void> {
	auxiliaryWorktreeDir = createUniqueTestDir("server-task-collision-worktree");
	await $`git worktree add ${auxiliaryWorktreeDir} collision-shadow`.cwd(TEST_DIR).quiet();
	const branchFilesystem = new FileSystem(auxiliaryWorktreeDir);
	const branchTask = await branchFilesystem.loadTask("BACK-1");
	if (!branchTask?.filePath) {
		throw new Error("Expected colliding branch task");
	}
	await $`git rm -- ${relative(auxiliaryWorktreeDir, branchTask.filePath)}`.cwd(auxiliaryWorktreeDir).quiet();
	await Bun.write(
		join(branchFilesystem.tasksDir, `${replacementId.toLowerCase()} - Branch-replacement.md`),
		serializeTask({ ...routedTask, id: replacementId, title }),
	);
	await $`git add backlog`.cwd(auxiliaryWorktreeDir).quiet();
	await $`git commit -m "Replace colliding branch task"`.cwd(auxiliaryWorktreeDir).quiet();
	await $`git worktree remove --force ${auxiliaryWorktreeDir}`.cwd(TEST_DIR).quiet();
	await safeCleanup(auxiliaryWorktreeDir);
	auxiliaryWorktreeDir = null;
}

async function addCollisionBranchTask(task: Task): Promise<void> {
	auxiliaryWorktreeDir = createUniqueTestDir("server-task-collision-worktree");
	await $`git worktree add ${auxiliaryWorktreeDir} collision-shadow`.cwd(TEST_DIR).quiet();
	try {
		const branchFilesystem = new FileSystem(auxiliaryWorktreeDir);
		await branchFilesystem.saveTask(task);
		await $`git add backlog`.cwd(auxiliaryWorktreeDir).quiet();
		await $`git commit -m "Add branch task"`.cwd(auxiliaryWorktreeDir).quiet();
	} finally {
		await $`git worktree remove --force ${auxiliaryWorktreeDir}`.cwd(TEST_DIR).quiet().nothrow();
		await safeCleanup(auxiliaryWorktreeDir);
		auxiliaryWorktreeDir = null;
	}
}

describe("BacklogServer task SPA fallback", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("server-task-spa-fallback");
		filesystem = new FileSystem(TEST_DIR);
		await filesystem.ensureBacklogStructure();
		await filesystem.saveConfig({
			projectName: "Task SPA Fallback",
			statuses: ["To Do", "In Progress", "Done"],
			labels: ["web"],
			dateFormat: "YYYY-MM-DD",
			remoteOperations: false,
			prefixes: { task: "BACK" },
			zeroPaddedIds: 3,
		});
		await filesystem.saveTask(routedTask);

		await startServer();
	});

	afterEach(async () => {
		if (server) {
			await server.stop();
			server = null;
		}
		if (auxiliaryWorktreeDir) {
			await $`git worktree remove --force ${auxiliaryWorktreeDir}`.cwd(TEST_DIR).quiet().nothrow();
			await safeCleanup(auxiliaryWorktreeDir);
			auxiliaryWorktreeDir = null;
		}
		if (remoteRepoDir) {
			await safeCleanup(remoteRepoDir);
			remoteRepoDir = null;
		}
		await safeCleanup(TEST_DIR);
	});

	it("serves task and board namespaces through the SPA for direct and refreshed navigation", async () => {
		// Compile the HTML bundle once before exercising the bounded route requests.
		// The test runner's existing timeout bounds this first-build readiness check;
		// aborting it early can leave Bun's development bundler with a stale socket.
		const shellResponse = await fetch(`http://127.0.0.1:${serverPort}/`);
		expect(shellResponse.status).toBe(200);
		expect(shellResponse.headers.get("content-type")).toContain("text/html");
		expect(await shellResponse.text()).toContain('<div id="root"></div>');

		const paths = [
			"/tasks",
			"/tasks/",
			"/tasks/001.02",
			"/tasks/BACK-001.02/fix-labels",
			"/tasks/BACK%2D001.02/fix-labels?status=In%20Progress",
			"/tasks/BACK-001.02/fix-labels/",
			"/tasks/BACK-001.02/fix-labels/extra",
			"/board",
			"/board/",
			"/board/001.02",
			"/board/001.02/fix-labels",
		];

		for (const path of paths) {
			const response = await request(path);
			expect(response.status, path).toBe(200);
			expect(response.headers.get("content-type"), path).toContain("text/html");
			expect(await response.text(), path).toContain('<div id="root"></div>');
		}
	});

	it("keeps API routes distinct from the SPA wildcard", async () => {
		const listResponse = await request("/api/tasks?crossBranch=false");
		expect(listResponse.status).toBe(200);
		expect(listResponse.headers.get("content-type")).toContain("application/json");
		expect((await listResponse.json()) as Task[]).toHaveLength(1);

		const taskResponse = await request("/api/task/1.2");
		expect(taskResponse.status).toBe(200);
		expect(taskResponse.headers.get("content-type")).toContain("application/json");
		expect(((await taskResponse.json()) as Task).id).toBe(routedTask.id);

		const createResponse = await request("/api/tasks", {
			method: "POST",
			body: JSON.stringify({}),
			headers: { "Content-Type": "application/json" },
		});
		expect(createResponse.status).toBe(400);
		expect(createResponse.headers.get("content-type")).toContain("application/json");
	});

	it("refuses a board move to a missing milestone ID before changing the task", async () => {
		const drop = { targetStatus: "Done", targetMilestone: "m-999", orderedTaskIds: [routedTask.id] };
		for (const [route, ids] of [
			["reorder", { taskId: routedTask.id }],
			["move", { taskIds: [routedTask.id] }],
		] as const) {
			const response = await request(`/api/tasks/${route}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ ...drop, ...ids }),
			});
			expect(response.status).toBe(400);
			expect(await response.text()).toContain("m-999");
		}
		const stored = await filesystem.loadTask(routedTask.id);
		expect(stored?.status).toBe(routedTask.status);
		expect(stored?.milestone).toBeUndefined();
		expect(stored?.ordinal).toBeUndefined();
	});

	it("requires an explicit override before the browser can save or move an unfinished task as done", async () => {
		const write = (route: string, body: object) =>
			request(`/api/tasks${route}`, {
				method: route === `/${routedTask.id}` ? "PUT" : "POST",
				body: JSON.stringify(body),
				headers: { "Content-Type": "application/json" },
			});
		const checklist = { acceptanceCriteriaItems: [{ text: "Verify", checked: false }] };
		const task = { ...checklist, title: "Test", status: "Done" };
		expect((await write("", task)).status).toBe(409);
		expect((await write("", { ...task, force: true })).status).toBe(201);

		const route = `/${routedTask.id}`;
		expect((await write(route, checklist)).status).toBe(200);
		const move = { taskId: routedTask.id, orderedTaskIds: [routedTask.id], targetStatus: "Done" };
		expect((await write("/reorder", move)).status).toBe(409);
		const refused = await write(route, { status: "Done", force: "true" });
		expect(refused.status).toBe(409);
		expect(await refused.json()).toMatchObject({ code: "UNCHECKED_CRITERIA" });
		expect((await filesystem.loadTask(routedTask.id))?.status).toBe(routedTask.status);
		expect((await write(route, { status: "Done", force: true })).status).toBe(200);
		expect((await filesystem.loadTask(routedTask.id))?.acceptanceCriteriaItems?.[0]?.checked).toBe(false);
	});

	it("confirms the current status command before a workspace drop writes the task", async () => {
		const move = (confirmedHook?: string) =>
			request(`/api/tasks/${routedTask.id}`, {
				method: "PUT",
				body: JSON.stringify({ status: "Done", workspaceMove: { confirmedHook } }),
				headers: { "Content-Type": "application/json" },
			});
		const setHook = async (onStatusChange: string) => {
			const stored = await filesystem.loadTask(routedTask.id);
			if (!stored) throw new Error("Missing task");
			await filesystem.saveTask({ ...stored, onStatusChange });
		};
		await setHook("echo first");
		const first = await move();
		expect(first.status).toBe(409);
		const prompt = (await first.json()) as { code: string; revision: string };
		expect(prompt.code).toBe("STATUS_COMMAND");
		await setHook("echo changed");
		const changed = await move(prompt.revision);
		expect(changed.status).toBe(409);
		expect((await filesystem.loadTask(routedTask.id))?.status).toBe(routedTask.status);
		const { revision } = (await changed.json()) as { revision: string };
		expect((await move(revision)).status).toBe(200);
		expect((await filesystem.loadTask(routedTask.id))?.status).toBe("Done");
	});

	it("requires the holder's revision before a combined reassignment and rejects its reuse", async () => {
		const edit = (assignee: string, takeOver?: string) =>
			request(`/api/tasks/${routedTask.id}`, {
				method: "PUT",
				body: JSON.stringify({ assignee: [assignee], status: "Done", takeOver }),
				headers: { "Content-Type": "application/json" },
			});
		const first = await edit("@sam");
		expect(first.status).toBe(409);
		const response = (await first.json()) as { code: string; error: string; revision: string };
		expect(response.code).toBe("TASK_ASSIGNED");
		expect(response.error).toContain("@alex");
		expect((await filesystem.loadTask(routedTask.id))?.status).toBe(routedTask.status);
		expect((await edit("@sam", response.revision)).status).toBe(200);
		expect((await edit("@eve", response.revision)).status).toBe(409);
		expect((await filesystem.loadTask(routedTask.id))?.assignee).toEqual(["@sam"]);
	});

	it("routes browser task reads and mutations through Core without direct task-corpus filesystem calls", async () => {
		const serverInternals = standaloneProjectOf(server);
		const taskFilesystem = serverInternals.core.filesystem;
		const directCalls: string[] = [];
		const originals = {
			listTasks: taskFilesystem.listTasks.bind(taskFilesystem),
			listArchivedTasks: taskFilesystem.listArchivedTasks.bind(taskFilesystem),
			loadTask: taskFilesystem.loadTask.bind(taskFilesystem),
			saveTask: taskFilesystem.saveTask.bind(taskFilesystem),
		};
		const recordDirectServerCall = (operation: string) => {
			const caller = (new Error().stack ?? "")
				.split("\n")
				.find((line) => line.includes("/src/") && !line.includes("server-tasks-spa-fallback.test.ts"));
			if (caller?.includes("/src/server/index.ts")) directCalls.push(operation);
		};
		taskFilesystem.listTasks = async (...args) => {
			recordDirectServerCall("listTasks");
			return await originals.listTasks(...args);
		};
		taskFilesystem.listArchivedTasks = async (...args) => {
			recordDirectServerCall("listArchivedTasks");
			return await originals.listArchivedTasks(...args);
		};
		taskFilesystem.loadTask = async (...args) => {
			recordDirectServerCall("loadTask");
			return await originals.loadTask(...args);
		};
		taskFilesystem.saveTask = async (...args) => {
			recordDirectServerCall("saveTask");
			return await originals.saveTask(...args);
		};

		try {
			expect((await request(`/api/tasks?parent=${routedTask.id}`)).status).toBe(200);
			expect((await request(`/api/task/${routedTask.id}`)).status).toBe(200);
			expect(
				(
					await request(`/api/tasks/${routedTask.id}`, {
						method: "PUT",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ status: "In Progress" }),
					})
				).status,
			).toBe(200);
			expect((await request("/api/tasks/duplicates")).status).toBe(200);
			expect(
				(
					await request("/api/tasks/reorder", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							taskId: routedTask.id,
							targetStatus: "In Progress",
							orderedTaskIds: [routedTask.id],
						}),
					})
				).status,
			).toBe(200);
			expect((await request(`/api/tasks/${routedTask.id}/archive`, { method: "POST" })).status).toBe(200);
		} finally {
			taskFilesystem.listTasks = originals.listTasks;
			taskFilesystem.listArchivedTasks = originals.listArchivedTasks;
			taskFilesystem.loadTask = originals.loadTask;
			taskFilesystem.saveTask = originals.saveTask;
		}

		expect(directCalls).toEqual([]);
	});

	it("serves archived task details through Core", async () => {
		expect(await archiveTaskFile(filesystem, routedTask.id)).toBe(true);

		const response = await request(`/api/task/${routedTask.id}`);

		expect(response.status).toBe(200);
		const task = (await response.json()) as Task;
		expect(task.id).toBe(routedTask.id);
		expect(task.source).toBe("archived");
	});

	it("returns conflict after a frontmatter ID collision appears under an unchanged filename", async () => {
		const siblingPath = await filesystem.saveTask({ ...routedTask, id: "BACK-002", title: "Sibling task" });
		const warm = await request("/api/task/BACK-002");
		expect(warm.status).toBe(200);

		await Bun.write(siblingPath, serializeTask({ ...routedTask, title: "Changed frontmatter identity" }));
		const response = await request(`/api/task/${routedTask.id}`);

		expect(response.status).toBe(409);
		expect(await response.text()).toContain("ambiguous");
	});

	it("prefers the freshly read current-worktree task over stale store content", async () => {
		const contentStore = await (
			standaloneProjectOf(server) as unknown as { getContentStoreInstance: () => Promise<ContentStore> }
		).getContentStoreInstance();
		const originalGetTasks = contentStore.getTasks.bind(contentStore);
		const storedTask = await filesystem.loadTask(routedTask.id);
		const liveTask = { ...routedTask, filePath: storedTask?.filePath, title: "Live current-worktree title" };
		await filesystem.saveTask(liveTask);
		contentStore.getTasks = () => [{ ...routedTask, title: "Stale cached title" }];

		try {
			const response = await request(`/api/task/${routedTask.id}`);
			expect(response.status).toBe(200);
			expect(((await response.json()) as Task).title).toBe(liveTask.title);
		} finally {
			contentStore.getTasks = originalGetTasks;
		}
	});

	it("serves an exact legacy task ID and distinguishes missing from malformed inputs", async () => {
		await Bun.write(
			join(filesystem.tasksDir, "back-prefixed - Legacy task.md"),
			serializeTask({ ...routedTask, id: "BACK-PREFIXED", title: "Legacy task" }),
		);

		const found = await request("/api/task/BACK-PREFIXED");
		expect(found.status).toBe(200);
		expect(((await found.json()) as Task).title).toBe("Legacy task");

		const missing = await request("/api/task/BACK-MISSING");
		expect(missing.status).toBe(404);
		expect((await missing.json()) as { error: string }).toEqual({ error: "Task BACK-MISSING not found" });

		const malformed = await request("/api/task/BACK-%2E%2E");
		expect(malformed.status).toBe(400);
		expect((await malformed.json()) as { error: string }).toEqual({ error: "Invalid task ID: BACK-.." });

		const traversal = await request("/api/task/BACK-PREFIXED%2F..%2Fsecret");
		expect(traversal.status).toBe(400);
		expect((await traversal.json()) as { error: string }).toEqual({
			error: "Invalid task ID: BACK-PREFIXED/../secret",
		});
	});

	it('says that a task file cannot be read instead of "not found"', async () => {
		await Bun.write(
			join(filesystem.tasksDir, "back-50 - Colon.md"),
			"---\nid: BACK-50\ntitle: Colon: in the title\nstatus: To Do\n---\n",
		);

		const read = await request("/api/task/BACK-50");
		const edit = await request("/api/tasks/BACK-50", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "Changed" }),
		});
		for (const response of [read, edit]) {
			expect(((await response.json()) as { error: string }).error).toContain(
				"backlog/tasks/back-50 - Colon.md cannot be read",
			);
		}
		// The browser has its own text for 400, 404 and 409, for example "not found".
		expect(read.status).toBe(500);
	});

	it("fails closed on duplicate exact legacy task IDs", async () => {
		for (const title of ["Legacy one", "Legacy two"]) {
			await Bun.write(
				join(filesystem.tasksDir, `back-prefixed - ${title}.md`),
				serializeTask({ ...routedTask, id: "BACK-PREFIXED", title }),
			);
		}

		const response = await request("/api/task/BACK-PREFIXED");
		expect(response.status).toBe(409);
		const { error } = (await response.json()) as { error: string };
		expect(error).toContain("back-prefixed - Legacy one.md");
		expect(error).toContain("back-prefixed - Legacy two.md");
		expect(error).toContain("backlog doctor");
	});

	it("never returns or mutates an adjacent huge task ID and fails closed on ambiguity", async () => {
		const saveTaskFile = async (id: string, title: string) => {
			await Bun.write(
				join(filesystem.tasksDir, `${id.toLowerCase()} - ${title}.md`),
				serializeTask({ ...routedTask, id, title }),
			);
		};

		await saveTaskFile("BACK-9007199254740993", "Huge neighbor");
		const missing = await request("/api/task/BACK-9007199254740992");
		expect(missing.status).toBe(404);
		const rejectedUpdate = await request("/api/task/BACK-9007199254740992", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "Wrongly mutated" }),
		});
		expect(rejectedUpdate.status).toBe(404);
		expect((await filesystem.loadTask("BACK-9007199254740993"))?.title).toBe("Huge neighbor");

		await saveTaskFile("BACK-9007199254740992", "Huge target");
		const target = await request("/api/task/BACK-9007199254740992");
		expect(target.status).toBe(200);
		expect(((await target.json()) as Task).title).toBe("Huge target");

		await saveTaskFile("BACK-9007199254740992.0002", "Huge dotted target");
		const dotted = await request("/api/task/BACK-09007199254740992.2");
		expect(dotted.status).toBe(200);
		expect(((await dotted.json()) as Task).title).toBe("Huge dotted target");

		await saveTaskFile("BACK-09007199254740992", "Huge padded duplicate");
		const ambiguous = await request("/api/task/BACK-9007199254740992");
		expect(ambiguous.status).toBe(409);
		const { error } = (await ambiguous.json()) as { error: string };
		expect(error).toContain("back-9007199254740992 - Huge target.md");
		expect(error).toContain("back-09007199254740992 - Huge padded duplicate.md");
		expect(error).toContain("backlog doctor");
	});

	it("fails closed instead of opening an arbitrary zero-padded duplicate", async () => {
		await Bun.write(
			join(filesystem.tasksDir, "back-1.2 - Duplicate.md"),
			serializeTask({ ...routedTask, id: "BACK-1.2", title: "Duplicate identity" }),
		);

		const response = await request("/api/task/BACK-1.2");
		expect(response.status).toBe(409);
		expect(response.headers.get("content-type")).toContain("application/json");
		const { error } = (await response.json()) as { error: string };
		expect(error).toContain("back-001.02 - Fix-labels-and-docs.md");
		expect(error).toContain("back-1.2 - Duplicate.md");
		expect(error).toContain("backlog doctor");
	});

	it("fails closed when a visible cross-branch task collides with a local padded ID", async () => {
		const contentStore = await (
			standaloneProjectOf(server) as unknown as { getContentStoreInstance: () => Promise<ContentStore> }
		).getContentStoreInstance();
		const refreshTasks = contentStore.refreshTasks.bind(contentStore);
		contentStore.refreshTasks = async () => {};
		try {
			contentStore.upsertTask(
				{
					...routedTask,
					id: "REMOTE-1.2",
					title: "Cross-branch collision",
					branch: "feature/collision",
					source: "remote",
				},
				{ root: filesystem.backlogDir },
			);

			const response = await request("/api/task/1.2");
			expect(response.status).toBe(409);
			expect((await response.json()) as { error: string }).toEqual({
				error: "Task ID 1.2 is ambiguous. Repair duplicate task IDs before opening it.",
			});
		} finally {
			contentStore.refreshTasks = refreshTasks;
		}
	});

	it("takes exactly two branch-tip snapshots for a cold cross-branch task list", async () => {
		await restartWithActiveBranchCollision("BACK-1", true);
		const coreGit = (
			standaloneProjectOf(server) as unknown as {
				core: {
					git: {
						listRecentBranchTips: (days: number) => Promise<Array<{ name: string; commit: string }>>;
					};
				};
			}
		).core.git;
		const originalListRecentBranchTips = coreGit.listRecentBranchTips.bind(coreGit);
		let tipSnapshotCount = 0;
		coreGit.listRecentBranchTips = async (days) => {
			tipSnapshotCount += 1;
			return await originalListRecentBranchTips(days);
		};

		try {
			const response = await request("/api/tasks?crossBranch=true", {}, 10000);
			expect(response.status).toBe(200);
			expect(((await response.json()) as Task[]).map((task) => task.id)).toContain("BACK-099");
			expect(tipSnapshotCount).toBe(2);
		} finally {
			coreGit.listRecentBranchTips = originalListRecentBranchTips;
		}
	});

	it("refreshes branch tips once for a warm parent-filtered task list", async () => {
		await restartWithActiveBranchCollision("BACK-1");
		expect((await request("/api/tasks?crossBranch=true", {}, 10000)).status).toBe(200);

		const coreGit = (
			standaloneProjectOf(server) as unknown as {
				core: {
					git: {
						listRecentBranchTips: (days: number) => Promise<Array<{ name: string; commit: string }>>;
					};
				};
			}
		).core.git;
		const originalListRecentBranchTips = coreGit.listRecentBranchTips.bind(coreGit);
		let tipSnapshotCount = 0;
		coreGit.listRecentBranchTips = async (days) => {
			tipSnapshotCount += 1;
			return await originalListRecentBranchTips(days);
		};

		try {
			const response = await request("/api/tasks?parent=BACK-1&crossBranch=true", {}, 10000);
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual([]);
			expect(tipSnapshotCount).toBe(1);
		} finally {
			coreGit.listRecentBranchTips = originalListRecentBranchTips;
		}
	});

	it("refreshes search results after an active branch ref moves", async () => {
		await restartWithActiveBranchCollision("BACK-1");
		const searchPath = "/api/search?type=task&query=zirconium";
		const initial = await request(searchPath, {}, 10000);
		expect(initial.status).toBe(200);
		expect(await initial.json()).toEqual([]);

		await addCollisionBranchTask({
			...routedTask,
			id: "BACK-120",
			title: "Zirconium branch ref sentinel",
			status: "To Do",
		});

		const refreshed = await request(searchPath, {}, 10000);
		expect(refreshed.status).toBe(200);
		const results = (await refreshed.json()) as Array<{ type: string; task?: Task }>;
		expect(results.map((result) => result.task?.id)).toContain("BACK-120");
	});

	it("coalesces concurrent ref fingerprints and skips full reloads while refs are unchanged", async () => {
		const serverInternals = standaloneProjectOf(server) as unknown as {
			core: {
				git: {
					listRecentBranchTips: (days: number) => Promise<Array<{ name: string; commit: string }>>;
				};
			};
			getContentStoreInstance: () => Promise<ContentStore>;
		};
		const contentStore = await serverInternals.getContentStoreInstance();
		const originalRefreshTasks = contentStore.refreshTasks.bind(contentStore);
		const originalListRecentBranchTips = serverInternals.core.git.listRecentBranchTips.bind(serverInternals.core.git);
		let refreshCount = 0;
		let fingerprintCount = 0;
		let releaseFingerprint: () => void = () => {};
		let resolveFingerprintStarted: () => void = () => {};
		const fingerprintStarted = new Promise<void>((resolve) => {
			resolveFingerprintStarted = resolve;
		});
		const fingerprintGate = new Promise<void>((resolve) => {
			releaseFingerprint = resolve;
		});
		contentStore.refreshTasks = async () => {
			refreshCount += 1;
			await originalRefreshTasks();
		};
		serverInternals.core.git.listRecentBranchTips = async (days) => {
			fingerprintCount += 1;
			resolveFingerprintStarted();
			await fingerprintGate;
			return await originalListRecentBranchTips(days);
		};

		try {
			const requests = Array.from({ length: 8 }, () => request("/api/task/BACK-001.02", {}, 5000));
			await fingerprintStarted;
			await Bun.sleep(20);
			expect(fingerprintCount).toBe(1);
			releaseFingerprint();
			const responses = await Promise.all(requests);
			expect(responses.every((response) => response.status === 200)).toBe(true);
			expect(refreshCount).toBe(0);

			expect((await request("/api/task/BACK-001.02", {}, 5000)).status).toBe(200);
			expect(refreshCount).toBe(0);
		} finally {
			releaseFingerprint();
			contentStore.refreshTasks = originalRefreshTasks;
			serverInternals.core.git.listRecentBranchTips = originalListRecentBranchTips;
		}
	});

	it("coalesces one full reload when concurrent reads observe a changed ref snapshot", async () => {
		await restartWithActiveBranchCollision("BACK-001");
		const contentStore = await (
			standaloneProjectOf(server) as unknown as { getContentStoreInstance: () => Promise<ContentStore> }
		).getContentStoreInstance();
		const originalRefreshTasks = contentStore.refreshTasks.bind(contentStore);
		let refreshCount = 0;
		let releaseRefresh: () => void = () => {};
		let resolveRefreshStarted: () => void = () => {};
		const refreshStarted = new Promise<void>((resolve) => {
			resolveRefreshStarted = resolve;
		});
		const refreshGate = new Promise<void>((resolve) => {
			releaseRefresh = resolve;
		});
		contentStore.refreshTasks = async () => {
			refreshCount += 1;
			resolveRefreshStarted();
			await refreshGate;
			await originalRefreshTasks();
		};

		try {
			await $`git branch fingerprint-only`.cwd(TEST_DIR).quiet();
			const requests = Array.from({ length: 8 }, () => request("/api/task/BACK-1", {}, 5000));
			await refreshStarted;
			await Bun.sleep(20);
			expect(refreshCount).toBe(1);
			releaseRefresh();
			const responses = await Promise.all(requests);
			expect(responses.every((response) => response.status === 409)).toBe(true);
			expect(refreshCount).toBe(1);
		} finally {
			releaseRefresh();
			contentStore.refreshTasks = originalRefreshTasks;
		}
	});

	it("shows the latest content when a branch changes the same task path", async () => {
		await restartWithActiveBranchCollision("BACK-1");

		const response = await request("/api/task/BACK-1");
		expect(response.status).toBe(200);
		expect(((await response.json()) as Task).title).toBe("Exact branch collision");
	});

	it("matches a newer branch revision with a padded ID at the same task path", async () => {
		await restartWithActiveBranchCollision("BACK-001", false, true);

		const response = await request("/api/task/BACK-1");
		expect(response.status).toBe(200);
		expect(((await response.json()) as Task).title).toBe("Padded same-path version");
	});

	it("fails closed when an active branch uses the same normalized ID at a different task path", async () => {
		await restartWithActiveBranchCollision("BACK-001");

		const response = await request("/api/task/BACK-1");
		expect(response.status).toBe(409);
		expect((await response.json()) as { error: string }).toEqual({
			error: "Task ID BACK-1 is ambiguous. Repair duplicate task IDs before opening it.",
		});
	});

	it("fails closed when active origin/main uses the same ID at a different task path", async () => {
		await restartWithActiveRemoteCollision();

		const response = await request("/api/task/BACK-1");
		expect(response.status).toBe(409);
		expect((await response.json()) as { error: string }).toEqual({
			error: "Task ID BACK-1 is ambiguous. Repair duplicate task IDs before opening it.",
		});
	});

	it("returns the progressed origin/main copy when it has a padded version at the same path", async () => {
		await restartWithActiveRemoteCollision(true);

		// most_progressed: origin/main's copy reached Done, so the detail view shows that copy, as the
		// board does. Its branch source keeps the displayed version read-only in the browser.
		const response = await request("/api/task/BACK-1");
		expect(response.status).toBe(200);
		const task = (await response.json()) as Task;
		expect(task.title).toBe("Remote same-path version");
		expect(task.status).toBe("Done");
		expect(task.source).toBe("remote");
		expect(task.branch).toBe("main");
	});

	it("shows the latest legacy task content at the same task path", async () => {
		await restartWithActiveLegacyCollision();

		const response = await request("/api/task/BACK-PREFIXED");
		expect(response.status).toBe(200);
		expect(((await response.json()) as Task).title).toBe("Changed legacy branch task");
	});

	it("serves the default task list from the content store instead of re-reading the working copy", async () => {
		await restartWithActiveBranchCollision("BACK-001", true);
		// Warm the store so the counted requests measure steady-state list serving.
		expect((await request("/api/tasks")).status).toBe(200);

		const serverFilesystem = standaloneProjectOf(server).core.filesystem;
		const originalListTasks = serverFilesystem.listTasks.bind(serverFilesystem);
		let workingCopyScans = 0;
		serverFilesystem.listTasks = async (...args) => {
			workingCopyScans += 1;
			return await originalListTasks(...args);
		};

		try {
			const defaultList = await request("/api/tasks");
			expect(defaultList.status).toBe(200);
			expect(((await defaultList.json()) as Task[]).map((task) => task.id)).toContain("BACK-099");
			// The response still comes from the store's cross-branch corpus. The single working-copy
			// pass is the cache-validated reconciliation every cross-branch read performs so a missed
			// watcher event cannot leave the browser stale; it is not the read that builds the list.
			expect(workingCopyScans).toBe(1);

			// The explicit local view builds its response from a working-copy read of its own, which is
			// why it must not be the default.
			const localList = await request("/api/tasks?crossBranch=false");
			expect(localList.status).toBe(200);
			expect(((await localList.json()) as Task[]).map((task) => task.id)).not.toContain("BACK-099");
			expect(workingCopyScans).toBeGreaterThan(1);
		} finally {
			serverFilesystem.listTasks = originalListTasks;
		}
	});

	it("reopens the local task after a browser save with an inherited active branch", async () => {
		await restartWithActiveBranchCollision("BACK-1");
		const oldPath = (await filesystem.loadTask("BACK-2"))?.filePath;
		if (!oldPath) throw new Error("The inherited task is missing");

		const saved = await request("/api/tasks/BACK-2", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "Saved through browser API" }),
		});
		expect(saved.status).toBe(200);

		const reopened = await request("/api/task/BACK-2", {}, 5000);
		expect(reopened.status).toBe(200);
		expect((await reopened.json()) as Task).toMatchObject({
			id: "BACK-002",
			title: "Saved through browser API",
			createdDate: "2026-07-10T08:21:37Z",
		});
		expect(await Bun.file(oldPath).exists()).toBe(false);
		expect(await Bun.file(join(filesystem.tasksDir, "back-002 - Saved-through-browser-API.md")).exists()).toBe(true);
	});

	it("uses the current config when active-branch collision checks are toggled", async () => {
		await restartWithActiveBranchCollision("BACK-001", true);

		const initialCollision = await request("/api/task/BACK-1");
		expect(initialCollision.status).toBe(409);
		expect((await initialCollision.json()) as { error: string }).toEqual({
			error: "Task ID BACK-1 is ambiguous. Repair duplicate task IDs before opening it.",
		});
		const initialTasks = await request("/api/tasks?crossBranch=true");
		expect(initialTasks.status).toBe(200);
		expect(((await initialTasks.json()) as Task[]).map((task) => task.id)).toContain("BACK-099");
		const branchOnlyTask = await request("/api/task/BACK-099");
		expect(branchOnlyTask.status).toBe(200);
		expect(((await branchOnlyTask.json()) as Task).title).toBe("Branch-only task");
		const config = await filesystem.loadConfig();
		if (!config) throw new Error("Expected test config");
		await filesystem.saveConfig({ ...config, checkActiveBranches: false });
		const localOnly = await retry(
			async () => {
				const response = await request("/api/task/BACK-1");
				if (response.status !== 200) throw new Error("Active-branch checks have not been disabled yet");
				return response;
			},
			20,
			100,
		);
		const disabledReadback = await request("/api/config");
		expect(disabledReadback.status).toBe(200);
		expect((await disabledReadback.json()) as { checkActiveBranches: boolean }).toMatchObject({
			checkActiveBranches: false,
		});
		expect(((await localOnly.json()) as Task).title).toBe("Main collision task");
		const localTasks = await request("/api/tasks?crossBranch=true");
		expect(localTasks.status).toBe(200);
		expect(((await localTasks.json()) as Task[]).map((task) => task.id)).not.toContain("BACK-099");

		await filesystem.saveConfig({ ...config, checkActiveBranches: true });
		await retry(
			async () => {
				const response = await request("/api/task/BACK-1");
				if (response.status !== 409) throw new Error("Active-branch checks have not been enabled yet");
				return true;
			},
			20,
			100,
		);
		const enabledReadback = await request("/api/config");
		expect(enabledReadback.status).toBe(200);
		expect((await enabledReadback.json()) as { checkActiveBranches: boolean }).toMatchObject({
			checkActiveBranches: true,
		});
		const restoredTasks = await request("/api/tasks?crossBranch=true");
		expect(restoredTasks.status).toBe(200);
		expect(((await restoredTasks.json()) as Task[]).map((task) => task.id)).toContain("BACK-099");
		const restoredCollision = await request("/api/task/BACK-1");
		expect(restoredCollision.status).toBe(409);
		expect((await restoredCollision.json()) as { error: string }).toEqual({
			error: "Task ID BACK-1 is ambiguous. Repair duplicate task IDs before opening it.",
		});
	});

	it("keeps config and duplicate-task reads fail-closed while a watched config is unusable", async () => {
		await server?.stop();
		server = null;
		const cachedConfig = await filesystem.loadConfig();
		if (!cachedConfig) throw new Error("Expected cached test config");
		const customStatuses = ["Queued", "Working", "Complete"];
		await filesystem.saveConfig({ ...cachedConfig, statuses: customStatuses });
		await restartWithActiveBranchCollision("BACK-001");
		expect((await request("/api/task/BACK-1")).status).toBe(409);
		expect((await request("/api/tasks?crossBranch=true")).status).toBe(200);

		const activeServer = standaloneProjectOf(server) as unknown as {
			core: { filesystem: FileSystem };
			contentStore: ContentStore | null;
		};
		const serverFilesystem = activeServer.core.filesystem;
		const contentStore = activeServer.contentStore;
		if (!contentStore) throw new Error("Expected active content store");
		const canonicalContent = await Bun.file(serverFilesystem.configFilePath).text();
		const disabledContent = canonicalContent.replace("check_active_branches: true", "check_active_branches: false");
		const unusableContents = [
			[
				'project_name: "Partial"',
				"statuses: [",
				"labels: []",
				"date_format: YYYY-MM-DD",
				"check_active_branches: false",
				'task_prefix: "BACK"',
				"",
			].join("\n"),
			[
				'project_name: ""',
				'statuses: ["Queued", "Working", "Complete"]',
				'labels: ["web"]',
				"date_format: YYYY-MM-DD",
				"check_active_branches: false",
				'task_prefix: "BACK"',
				"",
			].join("\n"),
			[
				'project_name: "Malformed boolean"',
				'statuses: ["Queued", "Working", "Complete"]',
				'labels: ["web"]',
				"date_format: YYYY-MM-DD",
				"check_active_branches: fals",
				'task_prefix: "BACK"',
				"",
			].join("\n"),
			[
				'project_name: "Malformed active days"',
				'statuses: ["Queued", "Working", "Complete"]',
				'labels: ["web"]',
				"date_format: YYYY-MM-DD",
				"check_active_branches: true",
				"active_branch_days: nope",
				'task_prefix: "BACK"',
				"",
			].join("\n"),
			[
				'project_name: "Malformed task prefix"',
				'statuses: ["Queued", "Working", "Complete"]',
				'labels: ["web"]',
				"date_format: YYYY-MM-DD",
				"check_active_branches: true",
				"active_branch_days: 30",
				'task_prefix: "BACK-2"',
				"",
			].join("\n"),
		];

		const originalParseConfig = serverFilesystem.parseConfig.bind(serverFilesystem);
		const unusableParseAttempts = new Map(unusableContents.map((content) => [content, 0]));
		serverFilesystem.parseConfig = (content) => {
			const attempts = unusableParseAttempts.get(content);
			if (attempts !== undefined) {
				unusableParseAttempts.set(content, attempts + 1);
			}
			// Counted before parsing: a rejected list value throws instead of returning.
			return originalParseConfig(content);
		};

		let publicationAttempts = 0;
		const unsubscribe = contentStore.subscribe((event) => {
			if (event.type === "config") publicationAttempts += 1;
		});

		try {
			for (const unusableContent of unusableContents) {
				await replaceWatchedConfigFile(serverFilesystem.configFilePath, unusableContent);
				await retry(
					async () => {
						if ((unusableParseAttempts.get(unusableContent) ?? 0) < 8) {
							throw new Error("watchers have not exhausted the unusable candidate");
						}
						return true;
					},
					12,
					25,
				);
				expect(publicationAttempts).toBe(0);

				const concurrentReads = await Promise.all(
					Array.from({ length: 8 }, async () => {
						const [configResponse, coreConfig, taskResponse] = await Promise.all([
							request("/api/config", {}, 5000),
							serverFilesystem.loadConfig(),
							request("/api/task/BACK-1", {}, 5000),
						]);
						return {
							apiConfig: (await configResponse.json()) as BacklogConfig,
							configStatus: configResponse.status,
							coreConfig,
							taskStatus: taskResponse.status,
						};
					}),
				);
				for (const read of concurrentReads) {
					expect(read.configStatus).toBe(200);
					expect(read.apiConfig.projectName).toBe("Task SPA Fallback");
					expect(read.apiConfig.statuses).toEqual(customStatuses);
					expect(read.apiConfig.checkActiveBranches).toBe(true);
					expect(read.coreConfig?.projectName).toBe("Task SPA Fallback");
					expect(read.coreConfig?.statuses).toEqual(customStatuses);
					expect(read.coreConfig?.checkActiveBranches).toBe(true);
					expect(read.taskStatus).toBe(409);
				}
				expect(publicationAttempts).toBe(0);
			}

			await replaceWatchedConfigFile(serverFilesystem.configFilePath, disabledContent);
			await retry(
				async () => {
					const [configResponse, taskResponse] = await Promise.all([
						request("/api/config", {}, 5000),
						request("/api/task/BACK-1", {}, 5000),
					]);
					const config = (await configResponse.json()) as BacklogConfig;
					if (publicationAttempts !== 1 || config.checkActiveBranches !== false || taskResponse.status !== 200) {
						throw new Error("valid config has not published coherently");
					}
					return true;
				},
				12,
				25,
			);

			await replaceWatchedConfigFile(serverFilesystem.configFilePath, disabledContent);
			await Bun.sleep(250);
			expect(publicationAttempts).toBe(1);
			expect((await serverFilesystem.loadConfig())?.checkActiveBranches).toBe(false);
		} finally {
			unsubscribe();
			serverFilesystem.parseConfig = originalParseConfig;
		}
	});

	it("drops a cached collision after the active branch is removed", async () => {
		await restartWithActiveBranchCollision("BACK-001");
		expect((await request("/api/task/BACK-1")).status).toBe(409);

		await $`git branch -D collision-shadow`.cwd(TEST_DIR).quiet();

		const response = await request("/api/task/BACK-1", {}, 5000);
		expect(response.status).toBe(200);
		expect(((await response.json()) as Task).title).toBe("Main collision task");
	});

	it("rebuilds cached collision entries after an active branch task changes", async () => {
		await restartWithActiveBranchCollision("BACK-001");
		expect((await request("/api/task/BACK-1")).status).toBe(409);

		await replaceCollisionBranchTask("BACK-100", "Branch replacement");

		const response = await request("/api/task/BACK-1", {}, 5000);
		expect(response.status).toBe(200);
		expect(((await response.json()) as Task).title).toBe("Main collision task");
		const addedTask = await request("/api/task/BACK-100", {}, 5000);
		expect(addedTask.status).toBe(200);
		expect(((await addedTask.json()) as Task).title).toBe("Branch replacement");
	});

	it("retries a branch scan when a ref moves after its tree was indexed", async () => {
		await restartWithActiveBranchCollision("BACK-001");
		expect((await request("/api/task/BACK-1")).status).toBe(409);

		// Advance the branch to an uncached generation first. Unchanged commit trees are
		// intentionally reused, so the movement trigger must run while a new SHA is indexed.
		await replaceCollisionBranchTask("BACK-001", "Uncached collision generation");
		const coreGit = standaloneProjectOf(server).core.git;
		const readBlobs = coreGit.readBlobs.bind(coreGit);
		let movedDuringScan = false;
		coreGit.readBlobs = async (keys) => {
			const files = await readBlobs(keys);
			if (!movedDuringScan) {
				movedDuringScan = true;
				await replaceCollisionBranchTask("BACK-100", "Moved during scan");
			}
			return files;
		};

		try {
			await $`git branch fingerprint-trigger`.cwd(TEST_DIR).quiet();
			const response = await request("/api/task/BACK-1", {}, 10000);
			expect(movedDuringScan).toBe(true);
			expect(response.status).toBe(200);
			expect(((await response.json()) as Task).title).toBe("Main collision task");
			const replacement = await request("/api/task/BACK-100", {}, 5000);
			expect(replacement.status).toBe(200);
			expect(((await replacement.json()) as Task).title).toBe("Moved during scan");
		} finally {
			coreGit.readBlobs = readBlobs;
		}
	});
});
