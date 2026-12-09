import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runStatisticsCommand } from "../commands/statistics.ts";
import { Core } from "../core/backlog.ts";
import type { StatisticsSnapshot } from "../core/statistics.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { BacklogServer } from "../server/index.ts";

let tempRoots: string[] = [];
let activeServers: BacklogServer[] = [];

afterEach(async () => {
	for (const srv of activeServers) {
		await srv.stop();
	}
	activeServers = [];
	for (const dir of tempRoots) {
		await rm(dir, { recursive: true, force: true });
	}
	tempRoots = [];
});

async function createTempDir(prefix: string): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), prefix));
	tempRoots.push(dir);
	return dir;
}

async function initLeafProject(
	root: string,
	name: string,
	prefix: string,
	statuses: string[] = ["To Do", "In Progress", "Done"],
): Promise<Core> {
	await mkdir(join(root, "backlog", "tasks"), { recursive: true });
	await mkdir(join(root, "backlog", "drafts"), { recursive: true });
	await mkdir(join(root, "backlog", "docs"), { recursive: true });
	await mkdir(join(root, "backlog", "decisions"), { recursive: true });
	const statusYaml = statuses.map((s) => `  - "${s}"`).join("\n");
	await writeFile(
		join(root, "backlog", "config.yml"),
		`project_name: "${name}"\nstatuses:\n${statusYaml}\npriorities:\n  - high\n  - medium\n  - low\ntypes:\n  - feature\n  - bug\nprefixes:\n  task: "${prefix}"\n`,
		"utf8",
	);
	return new Core(root);
}

async function captureStdout(fn: () => Promise<void>): Promise<string> {
	let output = "";
	const origWrite = process.stdout.write.bind(process.stdout);
	const origLog = console.log;
	process.stdout.write = ((chunk: string | Uint8Array) => {
		output += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
		return true;
	}) as typeof process.stdout.write;
	console.log = (...args: unknown[]) => {
		output += `${args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")}\n`;
	};
	try {
		await fn();
	} finally {
		process.stdout.write = origWrite;
		console.log = origLog;
	}
	return output;
}

describe("CLI statistics command and workspace HTTP endpoints", () => {
	it("outputs versioned JSON and plain-text reports for both single projects and 3-level nested workspaces", async () => {
		const root = await createTempDir("backlog-stats-ws-");
		const platformDir = join(root, "platform");
		const apiDir = join(platformDir, "api");
		const workerDir = join(platformDir, "worker");
		const mobileDir = join(root, "mobile");

		await mkdir(join(root, "backlog"), { recursive: true });
		await writeFile(
			join(root, "backlog", "config.yml"),
			`project_name: "Acme Cloud"\nprojects:\n  - ./platform\n  - ./mobile\n`,
			"utf8",
		);
		await mkdir(join(platformDir, "backlog"), { recursive: true });
		await writeFile(
			join(platformDir, "backlog", "config.yml"),
			`project_name: "Platform Domain"\nprojects:\n  - ./api\n  - ./worker\n`,
			"utf8",
		);

		const apiCore = await initLeafProject(apiDir, "API Gateway", "api");
		const workerCore = await initLeafProject(workerDir, "Worker Engine", "wrk");
		const mobileCore = await initLeafProject(mobileDir, "Mobile App", "mob");

		const createdApiTask = await apiCore.createTaskFromInput({
			title: "Auth token rotation",
			status: "In Progress",
			priority: "high",
			type: "feature",
			assignee: ["@alice"],
			modifiedFiles: ["src/auth/tokens.ts"],
			implementationPlan: "1. Rotate signing keys",
		});
		await apiCore.createTaskFromInput({
			title: "Gateway rate limiter",
			status: "To Do",
			priority: "medium",
			dependencies: [createdApiTask.task.id],
			modifiedFiles: ["src/auth/tokens.ts"],
		});
		await workerCore.createTaskFromInput({
			title: "Batch queue retry",
			status: "Done",
			priority: "low",
			type: "bug",
			finalSummary: "Fixed retry backoff",
		});
		await mobileCore.createTaskFromInput({
			title: "Offline cache sync",
			status: "To Do",
			priority: "high",
			assignee: ["@bob"],
		});

		// 1. Workspace JSON contract
		const wsJsonRaw = await captureStdout(() =>
			runStatisticsCommand({
				kind: "workspace",
				root,
				outputMode: "json",
				windowDays: 14,
			}),
		);
		const wsEnvelope = JSON.parse(wsJsonRaw) as Omit<StatisticsSnapshot, "schemaVersion"> & {
			schemaVersion: number;
			kind: string;
		};
		expect(wsEnvelope.schemaVersion).toBe(1);
		expect(wsEnvelope.kind).toBe("statistics");
		expect(wsEnvelope.scope.kind).toBe("workspace");
		expect(wsEnvelope.scope.projectCount).toBe(3);
		expect(wsEnvelope.trends.windowDays).toBe(14);
		expect(wsEnvelope.summary.totalTasks).toBe(4);
		expect(wsEnvelope.summary.completedTasks).toBe(1);
		expect(wsEnvelope.summary.blockedCount).toBe(1);
		expect(wsEnvelope.portfolio?.nodes.some((n) => n.id === "platform" && n.isSuperproject)).toBe(true);

		// 2. Workspace plain-text contract
		const wsPlain = await captureStdout(() =>
			runStatisticsCommand({
				kind: "workspace",
				root,
				outputMode: "plain",
				windowDays: 30,
			}),
		);
		expect(wsPlain).toContain("Acme Cloud");
		expect(wsPlain).toContain("Workspace Portfolio:");
		expect(wsPlain).toContain("API Gateway");
		expect(wsPlain).toContain("Worker Engine");
		expect(wsPlain).toContain("Mobile App");

		// 3. Single-project JSON contract (unbounded All window)
		const apiJsonRaw = await captureStdout(() =>
			runStatisticsCommand({
				kind: "project",
				root: apiDir,
				outputMode: "json",
				windowDays: null,
			}),
		);
		const apiEnvelope = JSON.parse(apiJsonRaw) as StatisticsSnapshot & { kind: string };
		expect(apiEnvelope.kind).toBe("statistics");
		expect(apiEnvelope.scope.kind).toBe("project");
		expect(apiEnvelope.scope.windowDays).toBeNull();
		expect(apiEnvelope.summary.totalTasks).toBe(2);
		expect(apiEnvelope.bottlenecks.unblockers.total).toBe(1);
		expect(apiEnvelope.bottlenecks.unblockers.items[0]?.id).toBe(createdApiTask.task.id);

		// 4. Workspace HTTP server routes (/workspace/api/statistics, /projects/platform/api/statistics, /statistics)
		const server = new BacklogServer({
			root,
			file: join(root, "backlog", "config.yml"),
			projects: await readWorkspaceProjects(root),
		});
		activeServers.push(server);
		await server.start(0, false);
		const port = server.getPort();
		expect(port).toBeTruthy();

		const allStatsRes = await fetch(`http://127.0.0.1:${port}/workspace/api/statistics?days=all`);
		expect(allStatsRes.status).toBe(200);
		const allStats = (await allStatsRes.json()) as StatisticsSnapshot;
		expect(allStats.trends.windowDays).toBeNull();

		const rootStatsRes = await fetch(`http://127.0.0.1:${port}/workspace/api/statistics?days=90`);
		expect(rootStatsRes.status).toBe(200);
		const rootStats = (await rootStatsRes.json()) as StatisticsSnapshot;
		expect(rootStats.scope.kind).toBe("workspace");
		expect(rootStats.scope.projectCount).toBe(3);
		expect(rootStats.trends.windowDays).toBe(90);

		const domainStatsRes = await fetch(`http://127.0.0.1:${port}/projects/platform/api/statistics?days=30`);
		expect(domainStatsRes.status).toBe(200);
		const domainStats = (await domainStatsRes.json()) as StatisticsSnapshot;
		expect(domainStats.scope.kind).toBe("workspace");
		expect(domainStats.scope.projectCount).toBe(2);
		expect(domainStats.summary.totalTasks).toBe(3);

		const spaRes = await fetch(`http://127.0.0.1:${port}/statistics`);
		expect(spaRes.status).toBe(200);
		expect(spaRes.headers.get("content-type")).toContain("text/html");

		const domainSpaRes = await fetch(`http://127.0.0.1:${port}/projects/platform/statistics`);
		expect(domainSpaRes.status).toBe(200);
		expect(domainSpaRes.headers.get("content-type")).toContain("text/html");
	});
});
