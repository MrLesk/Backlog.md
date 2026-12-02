import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { copyFile, mkdir, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { openWorkspaceRecords } from "../core/workspace-records.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

const cliPath = getTestCliPath();
let root: string;
let team: string;
let web: Core;

async function cli(cwd: string, ...args: string[]) {
	return await $`bun ${cliPath} ${args}`
		.cwd(cwd)
		.env({ ...process.env, BACKLOG_CWD: cwd })
		.quiet()
		.nothrow();
}

async function search(...args: string[]) {
	return await cli(team, "workspace", "search", ...args);
}

async function createProject(folder: string, name: string): Promise<Core> {
	const path = join(root, folder);
	await mkdir(path);
	const core = new Core(path);
	await initializeFilesystemTestProject(core, name);
	return core;
}

/** Each heading of the plain output with the text under it, without the indentation of the group. */
function plainGroups(output: string): Map<string, string> {
	const groups = new Map<string, string[]>();
	let lines: string[] = [];
	for (const line of output.trimEnd().split("\n")) {
		if (line && !line.startsWith(" ")) {
			lines = [];
			groups.set(line, lines);
		} else {
			lines.push(line.slice(2));
		}
	}
	return new Map([...groups].map(([heading, body]) => [heading, body.join("\n").trim()]));
}

/** Every folder and file under the test root, with the file contents. */
async function snapshot() {
	const entries = new Map<string, string | null>();
	for await (const path of new Bun.Glob("**/*").scan({ cwd: root, dot: true, onlyFiles: false })) {
		const entry = join(root, path);
		entries.set(path, (await stat(entry)).isDirectory() ? null : await Bun.file(entry).text());
	}
	return entries;
}

beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("workspace-search"));
	team = join(root, "team");
	await mkdir(team);
	await mkdir(join(root, "empty"));
	const api = await createProject("api", "API");
	web = await createProject("web", "Web");
	await writeFile(
		join(team, "backlog-workspace.yml"),
		[
			"projects:",
			"  api: {path: ../api, name: Platform API}",
			"  web: {path: ../web}",
			"  missing: {path: ../missing}",
			"  empty: {path: ../empty}",
		].join("\n"),
	);
	await api.createTaskFromInput({ title: "Export invoices as CSV", description: "Monthly invoice export" });
	await api.createTaskFromInput({ title: "Invoice totals are rounded" });
	await api.createTaskFromInput({ title: "Rotate API keys" });
	await api.createDocumentFromInput({ title: "Invoice API", content: "Endpoints for invoices" });
	await api.createDecisionFromInput({ title: "Number invoices per year" });
	await web.createTaskFromInput({ title: "Invoice page" });
	await web.createDecisionFromInput({ title: "Show invoices in the account" });
	const records = await openWorkspaceRecords(join(team, "backlog-workspace.yml"));
	await records.createDocumentFromInput({ title: "Invoice process", content: "Who sends invoices" });
	await records.createDecisionFromInput({ title: "Send invoices in UTC" });
});

afterEach(async () => {
	await safeCleanup(root);
});

describe("workspace search", () => {
	it("lists the workspace records, then each project as its own search lists it, and names the projects it cannot read", async () => {
		const result = await search("invoice", "--plain");
		expect(result.exitCode).toBe(0);
		const groups = plainGroups(result.stdout.toString());
		const headings = {
			workspace: `Workspace — ${team}`,
			api: `Platform API (api) — ${join(root, "api")}`,
			web: `Web (web) — ${join(root, "web")}`,
			missing: `missing (missing) — ${join(root, "missing")}`,
			empty: `empty (empty) — ${join(root, "empty")}`,
		};
		expect([...groups.keys()]).toEqual(Object.values(headings));
		expect(groups.get(headings.workspace)).toContain("doc-1 - Invoice process");
		expect(groups.get(headings.workspace)).toContain("decision-1 - Send invoices in UTC");
		for (const key of ["api", "web"] as const) {
			const own = await cli(team, "--workspace-project", key, "search", "invoice", "--plain");
			expect(groups.get(headings[key])).toBe(own.stdout.toString().trim());
		}
		const listed = (await cli(team, "workspace", "list", "--plain")).stdout.toString();
		for (const key of ["missing", "empty"] as const) {
			const reason = groups.get(headings[key]);
			expect(reason).toBeTruthy();
			expect(listed).toContain(`${headings[key]}\n  ${reason}\n`);
		}
	});

	it("changes no file, also in a Git checkout with a remote and in a project that has only its configuration", async () => {
		// `backlog search` would fetch this remote and create the data folder of the config-only project.
		const config = await web.filesystem.loadConfig();
		if (!config) throw new Error("Expected an initialized project");
		await web.filesystem.saveConfig({
			...config,
			filesystemOnly: false,
			remoteOperations: true,
			checkActiveBranches: true,
		});
		const remote = join(root, "remote.git");
		const checkout = web.filesystem.rootDir;
		await $`git init -q --bare ${remote}`.quiet();
		await $`git init -q`.cwd(checkout).quiet();
		await $`git config user.name test`.cwd(checkout).quiet();
		await $`git config user.email test@example.com`.cwd(checkout).quiet();
		await $`git remote add origin ${remote}`.cwd(checkout).quiet();
		await $`git add -A`.cwd(checkout).quiet();
		await $`git -c commit.gpgsign=false commit -qm initial`.cwd(checkout).quiet();
		await $`git push -q origin HEAD`.cwd(checkout).quiet();
		await mkdir(join(root, "fresh"));
		await writeFile(join(root, "fresh", "backlog.config.yml"), "project_name: Fresh\nbacklog_directory: tracker\n");
		await writeFile(
			join(team, "backlog-workspace.yml"),
			"projects:\n  web: {path: ../web}\n  fresh: {path: ../fresh}\n",
		);

		const before = await snapshot();
		expect((await search("invoice", "--plain")).exitCode).toBe(0);
		expect((await search("invoice", "--json")).exitCode).toBe(0);
		expect(await snapshot()).toEqual(before);
	});

	it("limits the result types and caps the results of each project", async () => {
		const decisions = (await search("invoice", "--type", "decision", "--json")).json();
		for (const store of [decisions.workspace, ...decisions.projects.slice(0, 2)]) {
			expect(store.results.length).toBeGreaterThan(0);
			expect(store.results.every((result: { type: string }) => result.type === "decision")).toBe(true);
		}

		const all = (await search("invoice", "--json")).json();
		const capped = (await search("invoice", "--limit", "1", "--json")).json();
		expect(all.projects[0].results.length).toBeGreaterThan(1);
		expect(capped.workspace.results).toEqual(all.workspace.results.slice(0, 1));
		for (const index of [0, 1]) {
			const firstResult = all.projects[index].results.slice(0, 1);
			expect(capped.projects[index].results).toEqual(firstResult);
		}
	});

	it("prints JSON grouped like the text, each result as `backlog search --json` prints it, from --workspace-file", async () => {
		const result = await cli(
			root,
			"--workspace-file",
			join("team", "backlog-workspace.yml"),
			"workspace",
			"search",
			"invoice",
			"--json",
		);
		expect(result.exitCode).toBe(0);
		const json = result.json();
		expect(json).toMatchObject({ schemaVersion: 1, kind: "workspace-search", workspace: { path: team } });
		expect(json.workspace.results).toContainEqual({
			type: "document",
			data: expect.objectContaining({ id: "doc-1", path: expect.stringMatching(/^backlog\/docs\//) }),
		});
		expect(json.workspace.results).toContainEqual({
			type: "decision",
			data: expect.objectContaining({ id: "decision-1" }),
		});
		const [apiGroup, webGroup, missingGroup, emptyGroup] = json.projects;
		for (const project of [apiGroup, webGroup]) {
			const own = (await cli(team, "--workspace-project", project.id, "search", "invoice", "--json")).json();
			expect(project).toEqual({
				id: project.id,
				name: project.name,
				path: join(root, project.id),
				results: own.results,
			});
		}
		expect(apiGroup.name).toBe("Platform API");
		for (const project of [missingGroup, emptyGroup]) {
			expect(project).toEqual({
				id: project.id,
				name: project.id,
				path: join(root, project.id),
				error: expect.any(String),
			});
		}
	});

	it("refuses a project whose task files claim one ID twice, with the warning of `backlog search`, and lists the others", async () => {
		const tasksDir = web.filesystem.tasksDir;
		const [original] = await readdir(tasksDir);
		if (!original) throw new Error("Expected the web task file");
		await copyFile(join(tasksDir, original), join(tasksDir, original.replace(/\.md$/, " copy.md")));

		const plain = await search("invoice", "--plain");
		expect(plain.exitCode).toBe(0);
		const groups = plainGroups(plain.stdout.toString());
		const warning = (await cli(team, "--workspace-project", "web", "search", "invoice", "--plain")).stderr.toString();
		expect(groups.get(`Web (web) — ${join(root, "web")}`)).toBe(warning.trim());
		expect(groups.get(`Platform API (api) — ${join(root, "api")}`)).toContain("Export invoices as CSV");

		const json = (await search("invoice", "--json")).json();
		const [apiGroup, webGroup] = json.projects;
		expect(webGroup).toEqual({ id: "web", name: "Web", path: join(root, "web"), error: warning.trim() });
		expect(apiGroup.results.length).toBeGreaterThan(0);
	});

	it("is described with an example in its help and in the workspace instructions", async () => {
		expect((await search("--help")).stdout.toString()).toContain('backlog workspace search "invoice"');
		expect((await cli(team, "instructions", "overview")).stdout.toString()).toContain("backlog workspace search");
	});
});
