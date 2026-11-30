import { afterEach, beforeEach, describe, expect, it } from "bun:test";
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
		const api = await createProject("API", ["New", "Done"]);
		const webTask = await web.createTaskFromInput({ title: "Review page", status: "Review" });
		const apiTask = await api.createTaskFromInput({ title: "Release API", status: "Done" });
		expect(webTask.task.id).toBe(apiTask.task.id);
		const archived = await api.createTaskFromInput({ title: "Old release", status: "Done" });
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
				{ id: "api", name: "Public API", path: join(root, "API"), taskPrefix: "wk", statusCounts: { New: 0, Done: 1 } },
			],
		});
		const plain = await list(root, "--file", "manager/backlog-workspace.yml", "--plain");
		expect(plain.exitCode).toBe(0);
		expect(plain.text()).toContain("Public API");
		expect(plain.text()).toMatch(/Review\D+1/);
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

	it("refuses an ambiguous project key in the workspace file", async () => {
		await writeFile(join(root, "backlog-workspace.yml"), "projects:\n  api: {path: one}\n  api: {path: two}\n");
		const result = await list(root, "--json");
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr.toString()).toMatch(/duplicate|unique/i);
		expect(result.stdout.toString()).toBe("");
	});
});
