import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../core/backlog.ts";
import type { DuplicateRepairPlan, DuplicateRepairResult } from "../core/duplicate-task-repair.ts";
import { serializeTask } from "../markdown/serializer.ts";
import { BacklogServer } from "../server/index.ts";
import type { SearchResult, Task } from "../types/index.ts";
import { createUniqueTestDir, retry, safeCleanup, sleep, standaloneProjectOf, withTimeout } from "./test-utils.ts";

let testDir: string;
let server: BacklogServer | null = null;
let serverPort = 0;
let setupCore: Core;

function makeTask(id: string, title: string): Task {
	return {
		id,
		title,
		status: "To Do",
		assignee: [],
		createdDate: "2026-01-01",
		labels: [],
		dependencies: [],
		rawContent: `## Description\n\n${title} refers to TASK-1.`,
	};
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await fetch(`http://127.0.0.1:${serverPort}${path}`, init);
}

beforeEach(async () => {
	testDir = createUniqueTestDir("server-duplicate-repair");
	await mkdir(testDir, { recursive: true });
	setupCore = new Core(testDir);
	setupCore.filesystem.setBacklogDirectory("planning/custom-backlog");
	setupCore.filesystem.setConfigLocation("root");
	await setupCore.filesystem.ensureBacklogStructure();
	await setupCore.filesystem.saveConfig({
		projectName: "Server duplicate repair",
		backlogDirectory: "planning/custom-backlog",
		statuses: ["To Do", "In Progress", "Done"],
		labels: [],
		dateFormat: "YYYY-MM-DD",
		remoteOperations: false,
		checkActiveBranches: false,
		autoCommit: false,
	});
	await Bun.write(join(setupCore.filesystem.tasksDir, "task-1 - Alpha.md"), serializeTask(makeTask("TASK-1", "Alpha")));
	await Bun.write(join(setupCore.filesystem.tasksDir, "task-01 - Beta.md"), serializeTask(makeTask("TASK-01", "Beta")));
	await Bun.write(
		join(setupCore.filesystem.archiveTasksDir, "task-001 - Gamma.md"),
		serializeTask(makeTask("TASK-001", "Gamma")),
	);

	server = new BacklogServer(testDir);
	await server.start(0, false);
	serverPort = server.getPort() ?? 0;
	await retry(async () => {
		const response = await request("/api/tasks/duplicates");
		if (!response.ok) throw new Error(await response.text());
	});
});

afterEach(async () => {
	if (server) {
		await server.stop();
		server = null;
	}
	await safeCleanup(testDir);
});

describe("duplicate repair server boundary", () => {
	it("publishes a real preview refresh once before queued watcher reconciliation", async () => {
		const messages: string[] = [];
		const socket = new WebSocket(`ws://127.0.0.1:${serverPort}`);
		const serverCore = standaloneProjectOf(server).core;
		const originalListTasks = serverCore.filesystem.listTasks.bind(serverCore.filesystem);
		await withTimeout(
			new Promise<void>((resolve, reject) => {
				socket.onopen = () => resolve();
				socket.onerror = () => reject(new Error("WebSocket failed to open"));
			}),
			"duplicate preview WebSocket",
			2000,
		);
		socket.onmessage = (event) => messages.push(String(event.data));

		try {
			const store = await serverCore.getContentStore();
			(store as unknown as { stopRootWatchers: () => void }).stopRootWatchers();
			let markHeldLoadStarted: () => void = () => {};
			let releaseHeldLoad: () => void = () => {};
			const heldLoadStarted = new Promise<void>((resolve) => {
				markHeldLoadStarted = resolve;
			});
			const heldLoadRelease = new Promise<void>((resolve) => {
				releaseHeldLoad = resolve;
			});
			let holdNextLoad = true;
			serverCore.filesystem.listTasks = async (...args) => {
				const tasks = await originalListTasks(...args);
				if (holdNextLoad) {
					holdNextLoad = false;
					markHeldLoadStarted();
					await heldLoadRelease;
				}
				return tasks;
			};

			const staleRefresh = store.refreshTasks();
			await withTimeout(heldLoadStarted, "held stale task refresh", 2000);
			await Bun.write(
				join(serverCore.filesystem.tasksDir, "task-1 - Alpha.md"),
				serializeTask(makeTask("TASK-1", "Alpha refreshed")),
			);

			const previewRequest = request("/api/tasks/duplicates");
			await sleep(25);
			releaseHeldLoad();
			await staleRefresh;
			const previewResponse = await previewRequest;
			expect(previewResponse.status).toBe(200);
			await retry(async () => {
				if (!messages.includes("tasks-updated")) throw new Error("Preview refresh was not published");
			});

			const searchResponse = await request("/api/search?query=refreshed&type=task");
			const searchResults = (await searchResponse.json()) as SearchResult[];
			expect(searchResults.some((result) => result.type === "task" && result.task.title === "Alpha refreshed")).toBe(
				true,
			);

			await sleep(100);
			expect(messages.filter((message) => message === "tasks-updated")).toHaveLength(1);
		} finally {
			serverCore.filesystem.listTasks = originalListTasks;
			socket.close();
		}
	});

	it("builds one preview from one Core-owned active and archived snapshot", async () => {
		const serverCore = standaloneProjectOf(server).core;
		const originalListTasks = serverCore.filesystem.listTasks.bind(serverCore.filesystem);
		const originalListArchivedTasks = serverCore.filesystem.listArchivedTasks.bind(serverCore.filesystem);
		let activeLoads = 0;
		let archivedLoads = 0;
		serverCore.filesystem.listTasks = async (...args) => {
			activeLoads += 1;
			return await originalListTasks(...args);
		};
		serverCore.filesystem.listArchivedTasks = async (...args) => {
			archivedLoads += 1;
			return await originalListArchivedTasks(...args);
		};

		try {
			const response = await request("/api/tasks/duplicates");
			expect(response.status).toBe(200);
			expect(((await response.json()) as DuplicateRepairPlan).groups).toHaveLength(1);
		} finally {
			serverCore.filesystem.listTasks = originalListTasks;
			serverCore.filesystem.listArchivedTasks = originalListArchivedTasks;
		}

		expect(activeLoads).toBe(1);
		expect(archivedLoads).toBe(1);
	});

	it("returns the shared preview and applies it with the preview fingerprint", async () => {
		const previewResponse = await request("/api/tasks/duplicates");
		expect(previewResponse.status).toBe(200);
		const preview = (await previewResponse.json()) as DuplicateRepairPlan;
		expect(preview.groups).toHaveLength(1);
		expect(preview.groups[0]?.tasks).toHaveLength(3);
		expect(preview.groups[0]?.tasks.filter((task) => "rawContent" in task)).toEqual([]);
		expect(preview.changes).toHaveLength(2);
		expect(preview.references.length).toBeGreaterThan(0);

		const repairResponse = await request("/api/tasks/duplicates", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ fingerprint: preview.fingerprint }),
		});
		expect(repairResponse.status).toBe(200);
		const result = (await repairResponse.json()) as DuplicateRepairResult;
		expect(result.repairedFiles).toBe(2);
		expect(result.remainingGroups).toEqual([]);

		const verified = (await (await request("/api/tasks/duplicates")).json()) as DuplicateRepairPlan;
		expect(verified.groups).toEqual([]);
		const activeTasks = (await (await request("/api/tasks")).json()) as Task[];
		expect(new Set(activeTasks.map((task) => task.id)).size).toBe(activeTasks.length);
		expect(activeTasks.map((task) => task.title).sort()).toEqual(["Alpha", "Beta"]);
	});

	it("returns the tasks of remaining duplicate groups without their Markdown source", async () => {
		// A real repair that leaves duplicates rolls back and fails, so the Core answer is stubbed here.
		const serverCore = standaloneProjectOf(server).core;
		const originalRepair = serverCore.repairProjectDuplicateIds;
		serverCore.repairProjectDuplicateIds = async () => ({
			repairedFiles: 0,
			changes: [],
			references: [],
			remainingGroups: [{ id: "TASK-1", tasks: [makeTask("TASK-1", "Alpha"), makeTask("TASK-01", "Beta")] }],
		});
		try {
			const response = await request("/api/tasks/duplicates", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ fingerprint: "stubbed" }),
			});
			expect(response.status).toBe(200);
			const [group] = ((await response.json()) as DuplicateRepairResult).remainingGroups;
			expect(group?.tasks.map((task) => task.id)).toEqual(["TASK-1", "TASK-01"]);
			expect(group?.tasks.filter((task) => "rawContent" in task)).toEqual([]);
		} finally {
			serverCore.repairProjectDuplicateIds = originalRepair;
		}
	});

	it("returns conflict for a stale preview without renaming files", async () => {
		const preview = (await (await request("/api/tasks/duplicates")).json()) as DuplicateRepairPlan;
		const changedPath = join(testDir, preview.changes[0]?.sourcePath ?? "");
		const contentBefore = await Bun.file(changedPath).text();
		await Bun.write(changedPath, `${contentBefore}\nConcurrent edit\n`);

		const response = await request("/api/tasks/duplicates", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ fingerprint: preview.fingerprint }),
		});
		expect(response.status).toBe(409);
		expect(await response.text()).toContain("changed after the preview");
		expect(await Bun.file(changedPath).exists()).toBe(true);
	});

	it("returns conflict for ambiguous task reads and updates", async () => {
		const read = await request("/api/task/TASK-1");
		expect(read.status).toBe(409);
		expect(await read.text()).toContain("is ambiguous");

		const parentFilter = await request("/api/tasks?parent=TASK-1");
		expect(parentFilter.status).toBe(409);
		expect(await parentFilter.text()).toContain("is ambiguous");

		const update = await request("/api/tasks/TASK-1", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "Changed" }),
		});
		expect(update.status).toBe(409);
		expect(await update.text()).toContain("backlog doctor");
	});

	it("keeps custom-root content and search services live while repair, config, and reads overlap", async () => {
		const preview = (await (await request("/api/tasks/duplicates")).json()) as DuplicateRepairPlan;
		const config = await setupCore.filesystem.loadConfig();
		if (!config) throw new Error("Missing custom-root config");

		const [repairResponse, configWrite, concurrentRead] = await Promise.all([
			request("/api/tasks/duplicates", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ fingerprint: preview.fingerprint }),
			}),
			setupCore.filesystem.saveConfig({ ...config, projectName: "Server repair remained live" }),
			request("/api/search"),
		]);
		expect(configWrite).toBeUndefined();
		expect(repairResponse.status).toBe(200);
		expect(concurrentRead.status).toBe(200);

		await retry(async () => {
			const response = await request("/api/config");
			const latest = (await response.json()) as { projectName?: string };
			if (latest.projectName !== "Server repair remained live") throw new Error("Config watcher has not published yet");
		});

		const taskResponse = await request("/api/task/TASK-1");
		expect(taskResponse.status).toBe(200);
		expect(((await taskResponse.json()) as Task).title).toBe("Alpha");

		const searchResponse = await request("/api/search?query=Alpha&type=task");
		expect(searchResponse.status).toBe(200);
		const searchResults = (await searchResponse.json()) as SearchResult[];
		expect(searchResults.some((result) => result.type === "task" && result.task.title === "Alpha")).toBe(true);
		expect(((await (await request("/api/tasks/duplicates")).json()) as DuplicateRepairPlan).groups).toEqual([]);
	});

	it("previews and atomically repairs duplicate doc-N and decision-N IDs via /api/tasks/duplicates", async () => {
		const docsDir = setupCore.filesystem.docsDir;
		const decisionsDir = setupCore.filesystem.decisionsDir;
		await mkdir(docsDir, { recursive: true });
		await mkdir(decisionsDir, { recursive: true });
		await Bun.write(
			join(docsDir, "doc-1 - Spec.md"),
			"---\nid: doc-1\ntitle: Spec\ncreated_date: '2026-01-01'\n---\nPrimary spec.\n",
		);
		await Bun.write(
			join(docsDir, "doc-01 - Duplicate-spec.md"),
			"---\nid: doc-01\ntitle: Duplicate spec\ncreated_date: '2026-01-02'\n---\nDuplicate spec.\n",
		);
		await Bun.write(
			join(decisionsDir, "decision-1 - Format.md"),
			"---\nid: decision-1\ntitle: Format\ndate: '2026-01-01'\nstatus: accepted\n---\n## Decision\nMarkdown.\n",
		);
		await Bun.write(
			join(decisionsDir, "decision-01 - Duplicate-format.md"),
			"---\nid: decision-01\ntitle: Duplicate format\ndate: '2026-01-02'\nstatus: proposed\n---\n## Decision\nYAML.\n",
		);

		const preview = (await (await request("/api/tasks/duplicates")).json()) as DuplicateRepairPlan;
		expect(preview.groups).toHaveLength(1);
		expect(preview.contentGroups).toHaveLength(2);
		expect(preview.repairable).toBe(true);
		expect(preview.changes.map((c) => c.newId)).toEqual(["TASK-2", "TASK-3", "doc-2", "decision-2"]);

		const repairResponse = await request("/api/tasks/duplicates", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ fingerprint: preview.fingerprint }),
		});
		expect(repairResponse.status).toBe(200);
		const repaired = (await repairResponse.json()) as DuplicateRepairResult;
		expect(repaired.repairedFiles).toBe(4);
		expect(repaired.remainingGroups).toEqual([]);
		expect(repaired.remainingContentGroups).toEqual([]);

		const after = (await (await request("/api/tasks/duplicates")).json()) as DuplicateRepairPlan;
		expect(after.groups).toEqual([]);
		expect(after.contentGroups).toEqual([]);
	});
});
