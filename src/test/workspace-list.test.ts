import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, realpath, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

const cliPath = getTestCliPath();
let root: string;

async function list(cwd: string, ...args: string[]) {
	return await $`bun ${cliPath} workspace list ${args}`
		.cwd(cwd)
		.env({ ...process.env, BACKLOG_CWD: cwd })
		.quiet()
		.nothrow();
}

async function createProject(name: string, statuses: string[], folder?: string) {
	const path = join(root, name);
	await mkdir(path);
	const core = new Core(path);
	await initializeFilesystemTestProject(core, name, folder);
	const config = await core.filesystem.loadConfig();
	if (!config) throw new Error("Expected initialized project");
	await core.filesystem.saveConfig({ ...config, statuses, prefixes: { task: "wk" } });
	return core;
}

async function snapshotWorkspace() {
	const entries = new Map<string, string | null>();
	for await (const path of new Bun.Glob("**/*").scan({ cwd: root, dot: true, onlyFiles: false })) {
		const entry = join(root, path);
		entries.set(path, (await stat(entry)).isDirectory() ? null : await Bun.file(entry).text());
	}
	return entries;
}

beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("workspace-list"));
});

afterEach(async () => {
	await safeCleanup(root);
});

describe("workspace list", () => {
	it("counts active tasks separately in each checkout and leaves the invoking project and listed projects untouched", async () => {
		const web = await createProject("Web", ["Queued", "Review", "Shipped"], "tracker");
		const api = await createProject("API", ["2", "1"]);
		const webTask = await web.createTaskFromInput({ title: "Review page", status: "Review" });
		const apiTask = await api.createTaskFromInput({ title: "Release API", status: "2" });
		expect(webTask.task.id).toBe(apiTask.task.id);
		const archived = await api.createTaskFromInput({ title: "Old release", status: "1" });
		await api.archiveTask(archived.task.id);

		const invoking = join(root, "manager");
		await mkdir(join(invoking, "backlog"), { recursive: true });
		// A regular CLI command would migrate this old milestones setting into a new file.
		await writeFile(join(invoking, "backlog", "config.yml"), 'project_name: Manager\nmilestones: ["Legacy release"]\n');
		await writeFile(
			join(invoking, "backlog-workspace.yml"),
			`projects:\n  web:\n    path: ../Web\n  api:\n    name: Public API\n    path: ${JSON.stringify(join(root, "API"))}\n`,
		);
		const before = await snapshotWorkspace();

		const result = await list(invoking, "--json");
		expect(result.exitCode).toBe(0);
		expect(result.json()).toEqual({
			schemaVersion: 1,
			kind: "workspace-list",
			projects: [
				{
					id: "web",
					name: "Web",
					path: join(root, "Web"),
					taskPrefix: "wk",
					statusCounts: { Queued: 0, Review: 1, Shipped: 0 },
				},
				{ id: "api", name: "Public API", path: join(root, "API"), taskPrefix: "wk", statusCounts: { "2": 1, "1": 0 } },
			],
		});
		const plain = await list(root, "--file", "manager/backlog-workspace.yml", "--plain");
		expect(plain.exitCode).toBe(0);
		expect(plain.text()).toContain("Public API");
		expect(plain.text()).toMatch(/Review\D+1/);
		expect(plain.text()).toMatch(/\b2: 1\s+1: 0\b/);
		expect(await snapshotWorkspace()).toEqual(before);
	});

	it("reports missing, uninitialized and duplicate checkouts while continuing to list a healthy project", async () => {
		await createProject("Duplicate", ["Open"]);
		await symlink(join(root, "Duplicate"), join(root, "alias"), "junction");
		await mkdir(join(root, "empty"));
		await createProject("Healthy", ["Open"]);
		await writeFile(
			join(root, "backlog-workspace.yml"),
			[
				"projects:",
				"  absent: {path: missing}",
				"  empty: {path: empty}",
				"  original: {path: Duplicate}",
				"  alias: {path: alias}",
				"  healthy: {path: Healthy}",
			].join("\n"),
		);

		const result = await list(root, "--json");
		expect(result.exitCode).toBe(0);
		const { projects } = result.json();
		expect(projects.map((project: { id: string }) => project.id)).toEqual([
			"absent",
			"empty",
			"original",
			"alias",
			"healthy",
		]);
		expect(projects[0].error).toBeTruthy();
		expect(projects[1].error).toBeTruthy();
		for (const duplicate of projects.slice(2, 4)) {
			expect(duplicate.error).toMatch(/duplicate|same (project|checkout|path|directory)/i);
		}
		expect(projects[4].statusCounts).toEqual({ Open: 0 });
	});

	it("reads bare numeric and boolean-looking project keys as written in the workspace", async () => {
		await writeFile(join(root, "backlog-workspace.yml"), "projects:\n  123: {path: one}\n  true: {path: two}\n");
		const result = await list(root, "--json");
		expect(result.exitCode).toBe(0);
		expect(result.json().projects.map((project: { id: string }) => project.id)).toEqual(["123", "true"]);
	});

	it("rejects different checkout roots that configure the same Backlog data folder", async () => {
		await mkdir(join(root, "parent"));
		const nested = await createProject("parent/app", ["Open"]);
		await nested.createTaskFromInput({ title: "Shared task", status: "Open" });
		await writeFile(join(root, "parent/backlog.config.yml"), "project_name: Parent\nbacklog_directory: app/backlog\n");
		await writeFile(
			join(root, "backlog-workspace.yml"),
			"projects:\n  parent: {path: parent}\n  app: {path: parent/app}\n",
		);
		const result = await list(root, "--json");
		expect(result.exitCode).toBe(0);
		const [parent, app] = result.json().projects;
		expect(parent.error).toMatch(/same.*app/i);
		expect(app.error).toMatch(/same.*parent/i);
	});

	it("lists projects with a config and no data directory, while detecting a shared future data directory", async () => {
		const child = join(root, "parent/app");
		await mkdir(child, { recursive: true });
		await writeFile(
			join(child, "backlog.config.yml"),
			"project_name: New app\nbacklog_directory: tracker\nstatuses: [Open]\n",
		);
		const workspace = join(root, "backlog-workspace.yml");
		await writeFile(workspace, "projects:\n  app: {path: parent/app}\n");
		const listed = await list(root, "--json");
		expect(listed.exitCode).toBe(0);
		expect(listed.json().projects[0]).toMatchObject({ name: "New app", statusCounts: { Open: 0 } });
		expect(existsSync(join(child, "tracker"))).toBe(false);

		await writeFile(join(root, "parent/backlog.config.yml"), "project_name: Parent\nbacklog_directory: app/tracker\n");
		await writeFile(workspace, "projects:\n  app: {path: parent/app}\n  parent: {path: parent}\n");
		const duplicate = await list(root, "--json");
		expect(duplicate.exitCode).toBe(0);
		const [app, parent] = duplicate.json().projects;
		expect(app.error).toMatch(/same.*parent/i);
		expect(parent.error).toMatch(/same.*app/i);
		expect(existsSync(join(child, "tracker"))).toBe(false);
	});

	it("reports alternate letter casing as a duplicate only when both paths point to one directory", async () => {
		await createProject("Client", ["Open"]);
		const sameDirectory = existsSync(join(root, "client"));
		if (!sameDirectory) await createProject("client", ["Waiting"]);
		await writeFile(
			join(root, "backlog-workspace.yml"),
			"projects:\n  first: {path: Client}\n  second: {path: client}\n",
		);
		const result = await list(root, "--json");
		expect(result.exitCode).toBe(0);
		const [first, second] = result.json().projects;
		if (sameDirectory) {
			expect(first.error).toMatch(/duplicate|same (project|checkout|path|directory)/i);
			expect(second.error).toMatch(/duplicate|same (project|checkout|path|directory)/i);
		} else {
			expect(first.statusCounts).toEqual({ Open: 0 });
			expect(second.statusCounts).toEqual({ Waiting: 0 });
		}
	});

	it("refuses an ambiguous project key in the workspace file", async () => {
		await writeFile(join(root, "backlog-workspace.yml"), "projects:\n  api: {path: one}\n  api: {path: two}\n");
		const result = await list(root, "--json");
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr.toString()).toMatch(/duplicate|unique/i);
		expect(result.stdout.toString()).toBe("");
	});
});
