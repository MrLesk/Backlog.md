import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync } from "node:fs";
import { appendFile, mkdir, realpath, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { BACKLOG_DATA_VERSION } from "../constants/index.ts";
import { Core } from "../core/backlog.ts";
import { collectSuperprojectTasks, openWorkspaceProjects } from "../core/superproject-queries.ts";
import { addConfiguredSubprojects, type WorkspaceProject } from "../file-system/workspace.ts";
import { isLeafOrRecordProject } from "../utils/subproject-tree.ts";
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

async function cli(cwd: string, ...args: string[]) {
	return await $`bun ${cliPath} ${args}`
		.cwd(cwd)
		.env({ ...process.env, BACKLOG_CWD: cwd })
		.quiet()
		.nothrow();
}

async function createProject(name: string, statuses: string[], folder?: string) {
	const path = join(root, name);
	await mkdir(path, { recursive: true });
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

describe("workspace list and recursive discovery", () => {
	it("lists tasks without reading the library of any project", async () => {
		const parent = new Core(root);
		await initializeFilesystemTestProject(parent, "Platform");
		const child = await createProject("api", ["To Do", "Done"]);
		await parent.createTaskFromInput({ title: "Platform work" });
		await child.createTaskFromInput({ title: "API work" });
		await addConfiguredSubprojects(root, ["./api"]);

		const openProjects = await openWorkspaceProjects(root, "warn");
		const reads = [...openProjects.values()].flatMap(({ fs }) => [
			spyOn(fs, "listDocuments"),
			spyOn(fs, "listStoredDocuments"),
			spyOn(fs, "listDecisions"),
		]);
		const tasks = await collectSuperprojectTasks({ root }, {}, { openProjects });
		expect(tasks.map((row) => row.subproject)).toEqual([".", "api"]);
		for (const read of reads) expect(read).not.toHaveBeenCalled();
	});

	it("keeps root, parent and child branch records in one workspace query and refuses an ambiguous lookup", async () => {
		await $`git init -b main`.cwd(root).quiet();
		await $`git config user.name "Workspace tester"`.cwd(root).quiet();
		await $`git config user.email "workspace@example.com"`.cwd(root).quiet();
		const scopes = [".", "domain", "domain/api", "web"];
		const projects = ["  - ./domain\n  - ./web", "  - ./api", "", ""];
		for (const [i, path] of scopes.entries()) {
			await mkdir(join(root, path, "backlog", "tasks"), { recursive: true });
			await writeFile(
				join(root, path, "backlog/config.yml"),
				`project_name: "Scope ${i}"\ncheck_active_branches: true\nremote_operations: false\nstatuses: [To Do, Done]\n${projects[i] ? `projects:\n${projects[i]}` : ""}\n`,
			);
		}
		await $`git add .`.cwd(root).quiet();
		await $`git commit -m "Empty workspace"`.cwd(root).quiet();
		await $`git checkout -b changes`.cwd(root).quiet();
		for (const [i, path] of scopes.entries())
			await new Core(join(root, path)).createTaskFromInput({ title: `Work in project ${i}` }, false);
		await $`git add .`.cwd(root).quiet();
		await $`git commit -m "Branch tasks for four projects"`.cwd(root).quiet();
		await $`git checkout main`.cwd(root).quiet();
		const result = await cli(root, "task", "list", "--json");
		expect(result.exitCode).toBe(0);
		expect(result.json().tasks.map((t: { project: string }) => t.project)).toEqual([".", "domain", "api", "web"]);
		const page = await cli(root, "task", "list", "--json", "--skip", "1", "--max-count", "2");
		expect(page.json().tasks.map((t: { project: string }) => t.project)).toEqual(["domain", "api"]);
		const lookup = await cli(root, "task", "view", "1", "--plain");
		expect(lookup.exitCode).toBe(1);
		expect(lookup.stderr.toString()).toContain("multiple projects");
		const selected = await cli(root, "--project", "api", "task", "view", "1", "--plain");
		expect(selected.stdout.toString()).toContain("Work in project 2");
		const summary = (await list(root, "--json")).json();
		expect(summary.projects.map((p: { openTasks: number }) => p.openTasks)).toEqual([1, 1, 1, 1]);
	});

	it.each([
		{ args: ["task", "list", "--json"], key: "tasks" },
		{ args: ["task", "list", "--json", "--completed"], key: "tasks" },
		{ args: ["task", "list", "--json", "--archived"], key: "tasks" },
		{ args: ["draft", "list", "--json"], key: "drafts" },
		{ args: ["draft", "list", "--json", "--archived"], key: "drafts" },
		{ args: ["milestone", "list", "--json"], key: "milestones" },
		{ args: ["milestone", "list", "--json", "--archived"], key: "milestones" },
		{ args: ["search", "cart", "--json"], key: "results" },
		{ args: ["doc", "list", "--json"], key: "documents" },
		{ args: ["doc", "search", "cart", "--json"], key: "results" },
		{ args: ["decision", "list", "--json"], key: "decisions" },
		{ args: ["decision", "search", "cart", "--json"], key: "results" },
	])(
		"prints workspace JSON with each project's fields first and a matching project envelope for $args",
		async ({ args, key }) => {
			const api = await createProject("api", ["To Do", "Done"]);
			const web = await createProject("web", ["To Do", "Done"]);
			await mkdir(join(root, "backlog"), { recursive: true });
			await writeFile(join(root, "backlog", "config.yml"), "project_name: Platform\nprojects:\n  - ./api\n  - ./web\n");
			await new Core(root).createTaskFromInput({ title: "Plan cart rollout" });
			const blocker = await api.createTaskFromInput({ title: "Cart pricing" });
			await api.createTaskFromInput({
				title: "Cart drawer",
				description: "Slide-over cart body",
				dependencies: [blocker.task.id],
				acceptanceCriteria: [{ text: "Drawer opens", checked: true }, { text: "Drawer closes" }],
			});
			const shipped = await api.createTaskFromInput({ title: "Shipped cart", status: "Done" });
			await api.archiveTask(shipped.task.id);
			const dropped = await api.createTaskFromInput({ title: "Dropped cart" });
			await api.archiveTask(dropped.task.id);
			await api.createTaskFromInput({ title: "Cart experiment", status: "Draft" });
			const oldDraft = await api.createTaskFromInput({ title: "Old cart idea", status: "Draft" });
			await api.archiveDraft(oldDraft.task.id);
			await api.createMilestone("Cart launch");
			const oldMilestone = await api.createMilestone("Cart beta");
			await api.archiveMilestone(oldMilestone.id);
			await api.createDocumentFromInput({ title: "Cart guide", content: "How the cart works." });
			await api.createDecisionFromInput({ title: "Keep the cart client side" });
			await web.createTaskFromInput({ title: "Cart badge" });

			const projects = [
				{ project: ".", treePath: ".", projectName: "Platform" },
				{ project: "api", treePath: "api", projectName: "api" },
				{ project: "web", treePath: "web", projectName: "web" },
			];
			// Serialized entries compare key order too; sorting ignores the order of projects in the list.
			const serialized = (entries: object[]) => entries.map((entry) => JSON.stringify(entry)).sort();
			const workspace = await cli(root, ...args);
			expect(workspace.exitCode, workspace.stderr.toString()).toBe(0);
			expect(workspace.text()).not.toContain("rawContent");
			expect(workspace.text()).not.toContain(root);
			const { [key]: entries, ...envelope } = workspace.json();
			const expected = [];
			for (const fields of projects) {
				const { [key]: ownEntries, ...ownEnvelope } = (await cli(root, "--project", fields.project, ...args)).json();
				expect(envelope, args.join(" ")).toEqual(ownEnvelope);
				expected.push(...ownEntries.map((entry: object) => ({ ...fields, ...entry })));
			}
			expect(expected.length, args.join(" ")).toBeGreaterThan(0);
			expect(serialized(entries), args.join(" ")).toEqual(serialized(expected));
			// `--skip 1` cuts every non-empty list, so the envelope gains the paging fields a project prints.
			const { [key]: _cutEntries, ...cutEnvelope } = (await cli(root, ...args, "--skip", "1")).json();
			expect(cutEnvelope, args.join(" ")).toEqual({ ...envelope, total: expected.length, nextSkip: null });
		},
	);

	it("never resolves an unqualified ID through a duplicate or unavailable project", async () => {
		const api = await createProject("api", ["To Do", "Done"]);
		const web = await createProject("web", ["To Do", "Done"]);
		await mkdir(join(root, "backlog"), { recursive: true });
		const config = join(root, "backlog", "config.yml");
		await writeFile(config, "project_name: Platform\nprojects:\n  - ./api\n  - ./web\n");
		await api.createTaskFromInput({ title: "First copy" });
		await web.createTaskFromInput({ title: "Unrelated copy" });
		const task = await api.fs.loadTask("WK-1");
		if (!task?.filePath) throw new Error("Missing task");
		await writeFile(join(api.fs.tasksDir, "wk-1 - Second-claim.md"), await Bun.file(task.filePath).text());
		const duplicate = await cli(root, "task", "view", "WK-1", "--json");
		expect(duplicate.exitCode).toBe(1);
		expect(duplicate.stdout.toString()).not.toContain("Unrelated copy");
		expect(duplicate.stderr.toString()).toContain("WK-1");
		await writeFile(config, "project_name: Platform\nprojects:\n  - ./missing\n  - ./web\n");
		const unavailable = await cli(root, "task", "view", "WK-1", "--json");
		expect(unavailable.exitCode).toBe(1);
		expect(unavailable.stderr.toString()).toContain("missing");
		expect(unavailable.stderr.toString()).toContain("--project");
		const qualified = await cli(root, "--project", "web", "task", "view", "WK-1", "--plain");
		expect(qualified.stdout.toString()).toContain("Unrelated copy");
	});

	it("prints each project's duplicate task ID warning in task list and search at the workspace root", async () => {
		// `web` sits in the intermediate workspace `shop`, so its project selector is the tree path `shop/web`.
		const projects = [
			await createProject("api", ["To Do", "Done"]),
			await createProject("shop/web", ["To Do", "Done"]),
		];
		await mkdir(join(root, "shop", "backlog"), { recursive: true });
		await writeFile(join(root, "shop", "backlog", "config.yml"), "project_name: Shop\nprojects:\n  - ./web\n");
		await mkdir(join(root, "backlog"), { recursive: true });
		await writeFile(join(root, "backlog", "config.yml"), "project_name: Platform\nprojects:\n  - ./api\n  - ./shop\n");
		for (const project of projects) await project.createTaskFromInput({ title: "Cart" });
		const reads = [
			["task", "list", "--plain"],
			["task", "list", "--json"],
			["search", "cart", "--plain"],
			["search", "cart", "--json"],
		];
		for (const args of reads) {
			const clean = await cli(root, ...args);
			expect(clean.exitCode, args.join(" ")).toBe(0);
			expect(clean.stderr.toString(), args.join(" ")).toBe("");
		}

		for (const project of projects) {
			const task = await project.fs.loadTask("WK-1");
			if (!task?.filePath) throw new Error("Missing task");
			await writeFile(join(project.fs.tasksDir, "wk-1 - Second-claim.md"), await Bun.file(task.filePath).text());
		}
		const warnings = [];
		for (const selector of ["api", "shop/web"]) {
			const own = await cli(root, "--project", selector, "task", "list", "--plain");
			expect(own.exitCode).toBe(1);
			expect(own.stderr.toString()).toContain("Run 'backlog doctor'");
			// At the root `backlog doctor` asks for a project, so the root's warning names the command for this one.
			const doctorCommand = `backlog --project ${selector} doctor`;
			warnings.push(`[${selector}] ${own.stderr.toString().replace("Run 'backlog doctor'", `Run '${doctorCommand}'`)}`);
			const doctor = await cli(root, "--project", selector, "doctor");
			expect(doctor.stdout.toString(), doctorCommand).toContain("Repair preview");
		}
		for (const args of reads) {
			const workspace = await cli(root, ...args);
			expect(workspace.exitCode, args.join(" ")).toBe(1);
			expect(workspace.stderr.toString(), args.join(" ")).toBe(warnings.join(""));
			// As in a project, plain output still lists the rows and JSON output leaves stdout empty.
			if (args.includes("--json")) {
				expect(workspace.stdout.toString(), args.join(" ")).toBe("");
			} else {
				expect(workspace.stdout.toString()).toContain("[api] ");
				expect(workspace.stdout.toString()).toContain("[shop/web] ");
			}
		}
		const documentsOnly = await cli(root, "search", "cart", "--type", "document", "--plain");
		expect(documentsOnly.exitCode).toBe(0);
		expect(documentsOnly.stderr.toString()).toBe("");
	});

	it("names the project of a task file that cannot be read, with a doctor command that works at the root", async () => {
		const web = await createProject("shop/web", ["To Do", "Done"]);
		const api = await createProject("api", ["To Do", "Done"]);
		await mkdir(join(root, "shop", "backlog"), { recursive: true });
		await writeFile(join(root, "shop", "backlog", "config.yml"), "project_name: Shop\nprojects:\n  - ./web\n");
		await mkdir(join(root, "backlog"), { recursive: true });
		await writeFile(join(root, "backlog", "config.yml"), "project_name: Platform\nprojects:\n  - ./api\n  - ./shop\n");
		await api.createTaskFromInput({ title: "Cart" });
		await web.createTaskFromInput({ title: "Cart" });
		await writeFile(
			join(web.fs.tasksDir, "wk-2 - Colon.md"),
			"---\nid: WK-2\ntitle: Colon: in the title\nstatus: To Do\n---\n",
		);

		const reads = [
			["task", "list", "--json"],
			["search", "cart", "--json"],
			["task", "view", "2", "--json"],
			["task", "list", "--parent", "2", "--json"],
		];
		const [list, search, view, children] = await Promise.all(reads.map((args) => cli(root, ...args)));
		for (const result of [list, search, view, children]) {
			const stderr = result?.stderr.toString() ?? "";
			expect(stderr).toContain("[shop/web] ");
			expect(stderr).toContain("backlog/tasks/wk-2 - Colon.md");
			expect(stderr).toContain("Run 'backlog --project shop/web doctor'");
			expect(stderr).not.toContain("Run 'backlog doctor'");
			expect(stderr).not.toContain("[api]");
		}
		expect(list?.exitCode).toBe(0);
		expect(list?.json().tasks).toHaveLength(2);
		expect(search?.exitCode).toBe(0);
		expect(search?.json().results).toHaveLength(2);
		expect(view?.exitCode).toBe(1);
		expect(children?.exitCode).toBe(1);
		const doctor = await cli(root, "--project", "shop/web", "doctor");
		expect(doctor.stdout.toString()).toContain("backlog/tasks/wk-2 - Colon.md");
	});

	it("counts active tasks separately across nested workspaces while leaving checkouts untouched", async () => {
		const web = await createProject("commerce/shop-fe", ["Queued", "Review", "Shipped"], "tracker");
		const api = await createProject("commerce/shop-be", ["2", "1"]);
		const auth = await createProject("identity/auth-api", ["Open", "Done"]);
		const webTask = await web.createTaskFromInput({ title: "Review page", status: "Review" });
		const apiTask = await api.createTaskFromInput({ title: "Release API", status: "2" });
		expect(webTask.task.id).toBe(apiTask.task.id);
		await auth.createTaskFromInput({ title: "Verify JWT", status: "Open" });
		const archived = await api.createTaskFromInput({ title: "Old release", status: "1" });
		await api.archiveTask(archived.task.id);

		await mkdir(join(root, "commerce", "backlog"), { recursive: true });
		await writeFile(
			join(root, "commerce", "backlog", "config.yml"),
			`project_name: Commerce\nbacklog_data_version: ${BACKLOG_DATA_VERSION}\nprojects:\n  - ./shop-fe\n  - ./shop-be\n`,
		);
		await mkdir(join(root, "identity", "backlog"), { recursive: true });
		await writeFile(
			join(root, "identity", "backlog", "config.yml"),
			"project_name: Identity\nprojects:\n  - ./auth-api\n",
		);
		await mkdir(join(root, "backlog"), { recursive: true });
		await writeFile(
			join(root, "backlog", "config.yml"),
			`project_name: Acme Platform\nbacklog_data_version: ${BACKLOG_DATA_VERSION}\nmilestones: ["Legacy release"]\nprojects:\n  - ./commerce\n  - ./identity\n`,
		);

		await new Core(root).createTaskFromInput({ title: "Coordinate launch", status: "To Do" });
		const commerce = new Core(join(root, "commerce"));
		await commerce.createTaskFromInput({ title: "Coordinate checkout", status: "In Progress" });
		await commerce.createTaskFromInput({ title: "Agree on scope", status: "Done" });

		const before = await snapshotWorkspace();
		const result = await list(root, "--json");
		expect(result.exitCode).toBe(0);
		const ids = result.json().projects.map((p: { id: string }) => p.id);
		expect(ids).toEqual([".", "commerce", "shop-fe", "shop-be", "identity", "auth-api"]);
		// The workspace's own project comes first, under the key --project accepts for it.
		expect(result.json().projects[0]).toMatchObject({
			id: ".",
			name: "Acme Platform",
			relativePath: ".",
			treePath: ".",
			taskPrefix: "task",
			statusCounts: { "To Do": 1, "In Progress": 0, Done: 0 },
			subtreeRepositories: 3,
			subtreeOpenTasks: 5,
		});
		// Like the browser's root entry, the root owns records and lists no children. Expanding children
		// from the entries without a parent therefore reaches every project once.
		const listedProjects = result.json().projects as WorkspaceProject[];
		expect(listedProjects.filter(isLeafOrRecordProject).map((p) => p.id)).toContain(".");
		const byId = new Map(listedProjects.map((p) => [p.id, p]));
		const reached: string[] = [];
		const expand = (id: string) => {
			reached.push(id);
			for (const childId of byId.get(id)?.children ?? []) expand(childId);
		};
		for (const project of listedProjects.filter((p) => !p.parentId)) expand(project.id);
		expect(reached.toSorted()).toEqual(ids.toSorted());
		expect(result.json().projects[2]).toMatchObject({
			id: "shop-fe",
			parentId: "commerce",
			domainName: "Commerce",
			relativePath: "./commerce/shop-fe",
			statusCounts: { Queued: 0, Review: 1, Shipped: 0 },
		});
		expect(result.json().projects[3]).toMatchObject({
			id: "shop-be",
			parentId: "commerce",
			statusCounts: { "2": 1, "1": 0 },
		});

		const flow = await cli(root, "task", "flow", "--json");
		expect(flow.exitCode).toBe(0);
		const plans = flow.json().projects;
		expect(plans).toContainEqual(expect.objectContaining({ project: "shop-fe", recommendedId: null }));
		expect(plans).toContainEqual(expect.objectContaining({ project: "shop-be", recommendedId: apiTask.task.id }));
		const scoped = await cli(root, "--project", "shop-fe", "task", "flow", "--json");
		expect(scoped.json().projects).toMatchObject([
			{ project: "shop-fe", nodes: [{ id: webTask.task.id, status: "Review", started: true }] },
		]);

		const plain = await cli(root, "workspace", "list", "--plain");
		expect(plain.exitCode).toBe(0);
		// A parent row says which count includes its mounted projects and which covers only its own tasks.
		const plainLines = plain.text().split("\n");
		expect(plainLines[0]).toBe("Acme Platform (.) - .");
		expect(plainLines[1]).toStartWith("  With mounted projects: ");
		expect(plainLines[2]).toStartWith("  Own tasks: Prefix: task ");
		expect(plainLines[3]).toBe("Commerce (commerce) - ./commerce");
		expect(plainLines[4]).toStartWith("  With mounted projects: ");
		expect(plainLines[5]).toStartWith("  Own tasks: Prefix: task ");
		expect(plain.text()).toContain("  commerce/shop-fe (shop-fe) - ./commerce/shop-fe");
		const overview = await cli(root, "overview");
		expect(overview.text()).toContain("3 repositories · 5 open · 17% completed (1/6)");
		const nested = await cli(join(root, "commerce"), "overview");
		expect(nested.text()).toContain("2 repositories · 3 open · 25% completed (1/4)");
		expect(await snapshotWorkspace()).toEqual(before);
	});

	it("reports missing, uninitialized, and duplicate symlinked checkouts while listing healthy siblings", async () => {
		await createProject("Duplicate", ["Open"]);
		await symlink(join(root, "Duplicate"), join(root, "alias"), "junction");
		await mkdir(join(root, "empty"));
		await createProject("Healthy", ["Open"]);
		await writeFile(
			join(root, "backlog.config.yml"),
			["projects:", "  - ./missing", "  - ./empty", "  - ./Duplicate", "  - ./alias", "  - ./Healthy"].join("\n"),
		);

		const result = await list(root, "--json");
		expect(result.exitCode).toBe(0);
		const { projects } = result.json();
		expect(projects.map((project: { id: string }) => project.id)).toEqual([
			".",
			"missing",
			"empty",
			"duplicate",
			"alias",
			"healthy",
		]);
		expect(projects[1].error).toBeTruthy();
		expect(projects[2].error).toBeTruthy();
		for (const duplicate of projects.slice(3, 5)) {
			expect(duplicate.error).toMatch(/same project data directory/i);
		}
		expect(projects[5].statusCounts).toEqual({ Open: 0 });
	});

	it("enforces unique project IDs and project names across nested workspaces without silent suffixing", async () => {
		const commerceApi = await createProject("commerce/api", ["To Do", "Done"]);
		const cCfg = await commerceApi.filesystem.loadConfig();
		if (!cCfg) throw new Error("Expected commerce/api config");
		await commerceApi.filesystem.saveConfig({ ...cCfg, projectName: "Commerce API" });

		const billingApi = await createProject("billing/api", ["To Do", "Done"]);
		const bCfg = await billingApi.filesystem.loadConfig();
		if (!bCfg) throw new Error("Expected billing/api config");
		await billingApi.filesystem.saveConfig({ ...bCfg, projectName: "Billing API" });

		const sameNameProject = await createProject("analytics/events", ["To Do", "Done"]);
		const aCfg = await sameNameProject.filesystem.loadConfig();
		if (!aCfg) throw new Error("Expected analytics/events config");
		await sameNameProject.filesystem.saveConfig({ ...aCfg, projectName: "commerce api" });

		const addedFirst = await cli(root, "workspace", "add", "./commerce/api");
		expect(addedFirst.exitCode, addedFirst.stderr.toString()).toBe(0);

		// Rejects adding a second project with the same directory ID "api" instead of auto-suffixing to "api-2".
		const duplicateId = await cli(root, "workspace", "add", "./billing/api");
		expect(duplicateId.exitCode).toBe(1);
		expect(duplicateId.stderr.toString()).toContain('"api"');

		// Rejects adding a second project whose project_name collides case-insensitively ("commerce api" vs "Commerce API").
		const duplicateName = await cli(root, "workspace", "add", "./analytics/events");
		expect(duplicateName.exitCode).toBe(1);
		expect(duplicateName.stderr.toString()).toMatch(/commerce api/i);

		// Removed legacy commands and flags fail cleanly.
		expect((await cli(root, "subproject", "list")).exitCode).not.toBe(0);
		expect((await cli(root, "workspace", "browse")).exitCode).not.toBe(0);
		expect((await cli(root, "--in", "api", "task", "list", "--plain")).exitCode).not.toBe(0);
	});

	it("stops upward discovery at an uninitialized .git boundary inside a workspace", async () => {
		await createProject("shop-fe", ["To Do", "Done"]);
		await writeFile(join(root, "backlog.config.yml"), "projects:\n  - ./shop-fe\n");
		const foreignRepo = join(root, "vendor-sdk");
		await mkdir(join(foreignRepo, "src"), { recursive: true });
		await $`git init -q`.cwd(foreignRepo).quiet();

		const leaked = await cli(join(foreignRepo, "src"), "task", "list", "--plain");
		expect(leaked.exitCode).toBe(1);
		expect(leaked.stderr.toString()).toContain("backlog init");
		expect(existsSync(join(foreignRepo, "backlog"))).toBe(false);
	});

	it("supports workspace add/remove, --project before or after subcommands, aggregated reads, and doc create -c", async () => {
		const api = await createProject("api", ["To Do", "Review API", "Done"]);
		const web = await createProject("web", ["To Do", "Done"]);
		const task = (await api.createTaskFromInput({ title: "API endpoint" })).task;
		await web.createTaskFromInput({ title: "Web storefront" });

		const added = await cli(root, "workspace", "add", "./api", "./web");
		expect(added.exitCode, added.stderr.toString()).toBe(0);

		const scopedHelp = await cli(root, "--project", "api", "task", "edit", "--help");
		expect(scopedHelp.text()).toContain(`backlog --project api task edit ${task.id}`);
		expect(scopedHelp.text()).toContain("Review API");
		const createHelp = await cli(root, "task", "create", "--project", "api", "-h");
		expect(createHelp.text()).toContain("Review API");
		expect(createHelp.text()).toContain("backlog --project api task create");

		const overview = await cli(root, "--project", "./api", "agent-instructions");
		expect(overview.text()).toContain("backlog --project api agent-instructions task-creation");
		const guide = await cli(root, "--project", "api", "agent-instructions", "task-creation");
		expect(guide.text()).toContain("backlog --project api task create");
		const rootGuide = await cli(root, "--project", ".", "instructions", "authoring", "--plain");
		expect(rootGuide.text()).toContain("backlog --project . task create");

		const promotionHelp = await cli(root, "--project", "api", "doc", "promote", "--help");
		expect(promotionHelp.text()).toContain("backlog --project api doc promote");

		const aggregated = await cli(root, "task", "list", "--plain");
		expect(aggregated.exitCode).toBe(0);
		expect(aggregated.stdout.toString()).toContain("[api]");
		expect(aggregated.stdout.toString()).toContain("[web]");

		const ambiguousEdit = await cli(root, "task", "edit", task.id, "-t", "Wrong");
		expect(ambiguousEdit.exitCode).toBe(1);
		expect(ambiguousEdit.stderr.toString()).toContain("--project <project>");

		// --project before the subcommand
		const scopedEditBefore = await cli(root, "--project", "api", "task", "edit", task.id, "-t", "Updated API endpoint");
		expect(scopedEditBefore.exitCode, scopedEditBefore.stderr.toString()).toBe(0);
		expect((await api.filesystem.loadTask(task.id))?.title).toBe("Updated API endpoint");

		// --project after the subcommand
		const scopedViewAfter = await cli(root, "task", "view", task.id, "--project", "web", "--plain");
		expect(scopedViewAfter.exitCode, scopedViewAfter.stderr.toString()).toBe(0);
		expect(scopedViewAfter.stdout.toString()).toContain("Web storefront");

		const createdDoc = await cli(
			root,
			"doc",
			"create",
			"Platform Architecture",
			"-c",
			"## Overview\n\nComposable repos.",
		);
		expect(createdDoc.exitCode).toBe(0);
		const viewedDoc = await cli(root, "doc", "view", "doc-1", "--plain");
		expect(viewedDoc.stdout.toString()).toContain("Composable repos.");

		const removed = await cli(root, "workspace", "remove", "web");
		expect(removed.exitCode).toBe(0);
		const afterRemove = await list(root, "--json");
		expect(afterRemove.json().projects.map((p: { id: string }) => p.id)).toEqual([".", "api"]);
	});

	it("preserves 3-level downward lineage and rolls up intermediate workspaces without leaking parents to children", async () => {
		const shopFe = await createProject("commerce/checkout/shop-fe", ["To Do", "In Progress", "Done"]);
		const shopBe = await createProject("commerce/checkout/shop-be", ["To Do", "Done"]);
		const authApi = await createProject("identity/auth-api", ["To Do", "Done"]);
		await shopFe.createTaskFromInput({ title: "Cart drawer", status: "In Progress" });
		await shopBe.createTaskFromInput({ title: "Order webhook", status: "To Do" });
		await shopBe.createTaskFromInput({ title: "Shipped invoice", status: "Done" });
		await authApi.createTaskFromInput({ title: "Rotate signing key", status: "To Do" });

		await mkdir(join(root, "commerce", "checkout", "backlog"), { recursive: true });
		await writeFile(
			join(root, "commerce", "checkout", "backlog", "config.yml"),
			"project_name: Checkout\nprojects:\n  - ./shop-fe\n  - ./shop-be\n",
		);
		await mkdir(join(root, "commerce", "backlog"), { recursive: true });
		await writeFile(
			join(root, "commerce", "backlog", "config.yml"),
			"project_name: Commerce\nprojects:\n  - ./checkout\n",
		);
		await mkdir(join(root, "identity", "backlog"), { recursive: true });
		await writeFile(
			join(root, "identity", "backlog", "config.yml"),
			"project_name: Identity\nprojects:\n  - ./auth-api\n",
		);
		await mkdir(join(root, "backlog"), { recursive: true });
		await writeFile(
			join(root, "backlog", "config.yml"),
			"project_name: Acme Platform\nprojects:\n  - ./commerce\n  - ./identity\n",
		);

		const fromRoot = await list(root, "--json");
		expect(fromRoot.exitCode).toBe(0);
		const projects = fromRoot.json().projects as Array<{
			id: string;
			ancestors?: Array<{ id: string; name: string }>;
			subtreeRepositories?: number;
			subtreeOpenTasks?: number;
		}>;
		const commerce = projects.find((item) => item.id === "commerce");
		const checkout = projects.find((item) => item.id === "checkout");
		const fe = projects.find((item) => item.id === "shop-fe");
		expect(commerce).toMatchObject({ subtreeRepositories: 2, subtreeOpenTasks: 2 });
		expect(checkout).toMatchObject({
			ancestors: [{ id: "commerce", name: "Commerce" }],
			subtreeRepositories: 2,
			subtreeOpenTasks: 2,
		});
		expect(fe?.ancestors).toEqual([
			{ id: "commerce", name: "Commerce" },
			{ id: "checkout", name: "Checkout" },
		]);

		const plainFromRoot = await list(root, "--plain");
		expect(plainFromRoot.text()).toContain("2 repositories · 2 open tasks");
		// A workspace that owns no tasks is still listed, without a line for its own tasks.
		const rootLines = plainFromRoot.text().split("\n");
		expect(rootLines[0]).toBe("Acme Platform (.) - .");
		expect(rootLines[1]).toStartWith("  With mounted projects: ");
		expect(rootLines[2]).toBe("Commerce (commerce) - ./commerce");

		// Running directly inside the intermediate child workspace never sees the parent above it.
		const fromCommerce = await list(join(root, "commerce"), "--json");
		expect(fromCommerce.exitCode).toBe(0);
		const commerceScoped = fromCommerce.json().projects as Array<{
			id: string;
			ancestors?: Array<{ id: string; name: string }>;
		}>;
		expect(commerceScoped.map((item) => item.id)).toEqual([".", "checkout", "shop-fe", "shop-be"]);
		expect(commerceScoped.find((item) => item.id === "checkout")?.ancestors).toBeUndefined();
		expect(commerceScoped.find((item) => item.id === "shop-fe")?.ancestors).toEqual([
			{ id: "checkout", name: "Checkout" },
		]);
	});

	it("supports --project on intermediate workspaces, workspace task pagination/sorting/parent, task view conflict resolution, draft list, and overview", async () => {
		const shopFe = await createProject("commerce/checkout/shop-fe", ["To Do", "In Progress", "Done"]);
		const feCfg = await shopFe.filesystem.loadConfig();
		if (!feCfg) throw new Error("Expected shop-fe config");
		await shopFe.filesystem.saveConfig({ ...feCfg, projectName: "Shop Storefront", prefixes: { task: "fe" } });

		const shopBe = await createProject("commerce/checkout/shop-be", ["To Do", "Done"]);
		const authB = await createProject("identity/auth-api", ["To Do", "Done"]);

		const launch = await shopFe.createMilestone("Storefront launch");
		const parentFe = (
			await shopFe.createTaskFromInput({
				title: "Checkout container",
				status: "In Progress",
				priority: "low",
				milestone: launch.id,
			})
		).task;
		await shopFe.createTaskFromInput({
			title: "Apple Pay button",
			status: "To Do",
			priority: "high",
			parentTaskId: parentFe.id,
		});
		await shopFe.createTaskFromInput({ title: "Saved cart experiment", status: "Draft" });

		// Both shopBe and authB keep prefix "wk" so WK-1 collides across projects while FE-1 is unique.
		await shopBe.createTaskFromInput({ title: "Webhook retry worker", status: "To Do", priority: "medium" });
		await authB.createTaskFromInput({ title: "Token rotation", status: "To Do", priority: "high" });

		await mkdir(join(root, "commerce", "checkout", "backlog"), { recursive: true });
		await writeFile(
			join(root, "commerce", "checkout", "backlog", "config.yml"),
			"project_name: Checkout\nprojects:\n  - ./shop-fe\n  - ./shop-be\n",
		);
		await mkdir(join(root, "commerce", "backlog"), { recursive: true });
		await writeFile(
			join(root, "commerce", "backlog", "config.yml"),
			"project_name: Commerce\nprojects:\n  - ./checkout\n",
		);
		await mkdir(join(root, "identity", "backlog"), { recursive: true });
		await writeFile(
			join(root, "identity", "backlog", "config.yml"),
			"project_name: Identity\nprojects:\n  - ./auth-api\n",
		);
		await mkdir(join(root, "backlog"), { recursive: true });
		await writeFile(
			join(root, "backlog", "config.yml"),
			"project_name: Acme Platform\nprojects:\n  - ./commerce\n  - ./identity\n",
		);

		const childGuide = await cli(root, "--project", "Shop Storefront", "agent-instructions");
		expect(childGuide.text()).toContain("backlog --project shop-fe task view FE-");
		expect(childGuide.text()).toContain("groma --in commerce/checkout/shop-fe view ");

		// --project <intermediate> lists that project first, then its descendants, each as the unscoped list prints it.
		const inCommerceList = await cli(root, "workspace", "list", "--project", "commerce", "--json");
		expect(inCommerceList.exitCode, inCommerceList.stderr.toString()).toBe(0);
		const commerceIds = ["commerce", "checkout", "shop-fe", "shop-be"];
		expect(inCommerceList.json().projects.map((p: { id: string }) => p.id)).toEqual(commerceIds);
		const unscopedList = (await list(root, "--json")).json();
		expect(inCommerceList.json().projects).toEqual(
			unscopedList.projects.filter((p: { id: string }) => commerceIds.includes(p.id)),
		);
		const inCommercePlain = await cli(root, "workspace", "list", "--project", "commerce", "--plain");
		expect(inCommercePlain.text().startsWith("Commerce (commerce) - ./commerce\n")).toBe(true);
		expect((await list(root, "--plain")).text()).toContain(inCommercePlain.text());

		// --project <nested parent> starts that project at the left edge and indents its descendants below it.
		const inCheckoutPlain = await cli(root, "workspace", "list", "--project", "checkout", "--plain");
		expect(inCheckoutPlain.text()).toStartWith("Checkout (checkout) - ./commerce/checkout\n");
		expect(inCheckoutPlain.text()).toContain("\n  Shop Storefront (shop-fe) - ./commerce/checkout/shop-fe\n");

		// Workspace task list supports --sort, --max-count, --skip, relative [treePath] tags, and Next command.
		const paged = await cli(root, "task", "list", "--plain", "--sort", "priority", "--max-count", "2", "--skip", "1");
		expect(paged.exitCode, paged.stderr.toString()).toBe(0);
		const pagedOut = paged.stdout.toString();
		expect(pagedOut).toContain("Showing 2-3 of 4 items.");
		expect(pagedOut).toContain("Next: backlog task list --plain --sort priority --max-count 2 --skip 3");

		// Parent task filter (-p) works across projects and prints relative [treePath].
		const childrenOnly = await cli(root, "task", "list", "--plain", "-p", parentFe.id);
		expect(childrenOnly.exitCode).toBe(0);
		expect(childrenOnly.stdout.toString()).toContain("[commerce/checkout/shop-fe]");
		expect(childrenOnly.stdout.toString()).toContain("Apple Pay button");
		expect(childrenOnly.stdout.toString()).not.toContain("Webhook retry worker");

		// Unambiguous task view resolves without --project; colliding IDs list the unique project IDs and resolve with --project.
		const uniqueView = await cli(root, "task", "view", parentFe.id, "--plain");
		expect(uniqueView.exitCode, uniqueView.stderr.toString()).toBe(0);
		expect(uniqueView.stdout.toString()).toContain("Checkout container");
		// The milestone resolves in the task's own project; the workspace root has no milestones.
		expect(uniqueView.stdout.toString()).toContain("Milestone: Storefront launch (m-0)");

		const collidingView = await cli(root, "task", "view", "WK-1", "--plain");
		expect(collidingView.exitCode).toBe(1);
		expect(collidingView.stderr.toString()).toContain("shop-be");
		expect(collidingView.stderr.toString()).toContain("auth-api");
		expect(collidingView.stderr.toString()).toContain("--project <project>");

		const resolvedCollision = await cli(root, "task", "view", "WK-1", "--project", "shop-be", "--plain");
		expect(resolvedCollision.exitCode, resolvedCollision.stderr.toString()).toBe(0);
		expect(resolvedCollision.stdout.toString()).toContain("Webhook retry worker");

		// Draft list and non-TTY overview aggregate across projects.
		const drafts = await cli(root, "draft", "list", "--plain");
		expect(drafts.exitCode, drafts.stderr.toString()).toBe(0);
		expect(drafts.stdout.toString()).toContain("[commerce/checkout/shop-fe]");
		expect(drafts.stdout.toString()).toContain("Saved cart experiment");

		const overview = await cli(root, "overview");
		expect(overview.exitCode, overview.stderr.toString()).toBe(0);
		expect(overview.stdout.toString()).toContain("Acme Platform");
		expect(overview.stdout.toString()).toContain("Commerce");
	});

	it("runs one-project commands on a parent named with --project and keeps its mounted projects in workspace reads", async () => {
		// Commerce and the shop it mounts both own a WK-1, so a command that reached the shop would change it.
		const shop = await createProject("commerce/shop", ["To Do", "Done"]);
		const commerce = await createProject("commerce", ["To Do", "Done"]);
		await shop.createTaskFromInput({ title: "Checkout cart drawer" });
		await commerce.createTaskFromInput({ title: "Checkout price rules" });
		await addConfiguredSubprojects(join(root, "commerce"), ["./shop"]);
		await mkdir(join(root, "backlog"), { recursive: true });
		await writeFile(join(root, "backlog", "config.yml"), "project_name: Acme\nprojects:\n  - ./commerce\n");
		const shopFiles = async () =>
			[...(await snapshotWorkspace())].filter(([path]) => path.startsWith(join("commerce", "shop")));
		const shopBefore = await shopFiles();
		const inCommerce = (...args: string[]) => cli(root, "--project", "commerce", ...args);
		const exportPath = join(root, "commerce-board.md");

		for (const args of [
			["task", "create", "Checkout tax table"],
			["task", "edit", "WK-1", "--notes", "Agreed with finance"],
			["milestone", "add", "Spring sale"],
			["draft", "create", "Gift cards"],
			["doctor"],
			["board", "export", exportPath],
		]) {
			const result = await inCommerce(...args);
			expect(result.exitCode, `${args.join(" ")}: ${result.stderr.toString()}`).toBe(0);
		}
		expect((await commerce.filesystem.loadTask("WK-1"))?.implementationNotes).toBe("Agreed with finance");
		expect((await commerce.filesystem.loadTask("WK-2"))?.title).toBe("Checkout tax table");
		expect((await commerce.filesystem.listDrafts()).map((draft) => draft.title)).toEqual(["Gift cards"]);
		expect((await inCommerce("milestone", "list", "--plain")).text()).toContain("Spring sale");
		const exported = await Bun.file(exportPath).text();
		expect(exported).toContain("Checkout price rules");
		expect(exported).not.toContain("Checkout cart drawer");
		expect(await shopFiles()).toEqual(shopBefore);
		// Without a terminal these stop with their own message, after the project was chosen.
		for (const args of [["cleanup"], ["board"]]) {
			expect((await inCommerce(...args)).stderr.toString()).not.toContain("Choose a project");
		}

		// Lists, search, statistics and task flow still read the parent together with the shop it mounts.
		const titles = ["Checkout cart drawer", "Checkout price rules", "Checkout tax table"];
		const listed = (await inCommerce("task", "list", "--json")).json();
		expect(listed.tasks.map((task: { title: string }) => task.title).sort()).toEqual(titles);
		const found = (await inCommerce("search", "checkout", "--json")).json();
		expect(found.results.map((result: { data: { title: string } }) => result.data.title).sort()).toEqual(titles);
		const statistics = (await inCommerce("statistics", "--json")).json();
		expect(statistics.summary.totalTasks).toBe(titles.length);
		const flow = (await inCommerce("task", "flow", "--json")).json();
		expect(flow.projects).toContainEqual(
			expect.objectContaining({ project: "shop", nodes: [expect.objectContaining({ id: "WK-1" })] }),
		);
	});
});

/**
 * The rows of a plain list, each with the heading above it. A list with headings ("Tasks:") indents
 * its rows under them; a list without headings prints its rows flat.
 */
function plainListRows(output: string): Array<{ heading: string; row: string }> {
	const rows: Array<{ heading: string; row: string }> = [];
	let heading = "";
	for (const line of output.split("\n")) {
		if (line.startsWith("  ")) rows.push({ heading, row: line.slice(2) });
		else if (line.endsWith(":")) heading = line;
		else if (line) rows.push({ heading: "", row: line });
	}
	return rows;
}

describe("workspace plain rows", () => {
	it("prints each task, draft, search, document and decision row as its project prints it, after the project tag", async () => {
		const api = await createProject("api", ["To Do", "In Progress", "Done"]);
		const web = await createProject("shop/web", ["To Do", "Done"]);
		await mkdir(join(root, "shop", "backlog"), { recursive: true });
		await writeFile(join(root, "shop", "backlog", "config.yml"), "project_name: Shop\nprojects:\n  - ./web\n");
		const platform = new Core(root);
		await initializeFilesystemTestProject(platform, "Platform");
		await addConfiguredSubprojects(root, ["./api", "./shop"]);
		await platform.createTaskFromInput({ title: "Cart rollout", priority: "medium" });
		await platform.createTaskFromInput({ title: "Cart launch idea", status: "Draft" });
		await platform.createDocumentFromInput({ title: "Cart overview", content: "How the cart rolls out." });
		await platform.createDecisionFromInput({ title: "Ship the cart in one release" });
		await api.createTaskFromInput({
			title: "Cart pricing",
			priority: "high",
			type: "bug",
			acceptanceCriteria: [{ text: "Totals add up", checked: true }, { text: "Coupons apply" }],
		});
		await api.createTaskFromInput({ title: "Cart drawer", status: "In Progress", type: "feature" });
		await api.createTaskFromInput({ title: "Cart experiment", status: "Draft", priority: "low" });
		await api.createDocumentFromInput({ title: "Cart guide", content: "How the cart works.", labels: ["cart"] });
		const decision = await api.createDecisionFromInput({ title: "Keep the cart client side" });
		await api.supersedeDecision(decision.id, { title: "Keep the cart on the server" });
		await web.createDocumentFromInput({ title: "Cart badge notes", content: "Where the badge shows." });
		await web.createDecisionFromInput({ title: "Show the cart count on the badge" });
		await web.createTaskFromInput({ title: "Cart badge", status: "Done", priority: "medium" });
		await web.createTaskFromInput({ title: "Cart idea", status: "Draft" });

		// A workspace list has no status headings, so its task rows are the project's flat rows, which
		// `--sort priority` prints. Workspace search names the record type that a project prints as a heading.
		const searchRecordTypes: Record<string, string> = {
			"Tasks:": "(task) ",
			"Documents:": "(document) ",
			"Decisions:": "(decision) ",
		};
		const reads = [
			{ args: ["task", "list", "--plain"], projectArgs: ["--sort", "priority"], namesRecordType: false },
			{ args: ["draft", "list", "--plain"], projectArgs: [], namesRecordType: false },
			{ args: ["search", "cart", "--plain"], projectArgs: [], namesRecordType: true },
			{ args: ["doc", "list", "--plain"], projectArgs: [], namesRecordType: false },
			{ args: ["doc", "search", "cart", "--plain"], projectArgs: [], namesRecordType: false },
			{ args: ["decision", "list", "--plain"], projectArgs: [], namesRecordType: false },
			{ args: ["decision", "search", "cart", "--plain"], projectArgs: [], namesRecordType: false },
		];
		for (const { args, projectArgs, namesRecordType } of reads) {
			const expected: string[] = [];
			// Each tag is the value --project takes to select those rows. "." is the workspace root's own records.
			for (const selector of [".", "api", "shop/web"]) {
				const own = await cli(root, "--project", selector, ...args, ...projectArgs);
				for (const { heading, row } of plainListRows(own.text())) {
					const recordType = namesRecordType ? searchRecordTypes[heading] : "";
					expected.push(`[${selector}] ${recordType}${row}`);
				}
			}
			const workspace = await cli(root, ...args);
			expect(workspace.exitCode, workspace.stderr.toString()).toBe(0);
			const workspaceRows = plainListRows(workspace.text()).map(({ row }) => row);
			expect(workspaceRows.sort(), args.join(" ")).toEqual(expected.sort());
		}
	});
});

describe("unknown --project value", () => {
	it("names --project . for the workspace root and points to backlog workspace list", async () => {
		await createProject("api", ["To Do", "Done"]);
		await initializeFilesystemTestProject(new Core(root), "Platform");
		await addConfiguredSubprojects(root, ["./api"]);

		const result = await cli(root, "--project", "root", "task", "list", "--plain");
		const message = result.stderr.toString();
		expect(result.exitCode).toBe(1);
		expect(result.text()).toBe("");
		expect(message).toContain('Unknown project "root".');
		expect(message).toContain("--project .");
		expect(message).toContain("backlog workspace list");
	});
});

describe("lists scoped to a parent project with --project", () => {
	it("names every project as the folder where the command ran names it", async () => {
		// Commerce mounts shop, and both number their tasks WK-1, so `task view WK-1` finds two projects.
		const shop = await createProject("commerce/shop", ["To Do", "Done"]);
		const commerce = await createProject("commerce", ["To Do", "Done"]);
		await addConfiguredSubprojects(join(root, "commerce"), ["./shop"]);
		const platform = new Core(root);
		await initializeFilesystemTestProject(platform, "Platform");
		await addConfiguredSubprojects(root, ["./commerce"]);
		for (const project of [platform, commerce, shop]) {
			await project.createTaskFromInput({ title: "Cart rollout" });
			await project.createTaskFromInput({ title: "Cart idea", status: "Draft" });
			await project.createDocumentFromInput({ title: "Cart guide", content: "How the cart works." });
			await project.createDecisionFromInput({ title: "Keep the cart" });
		}
		type Entry = { project: string; treePath: string; projectName: string };
		const projectFields = (entries: Entry[]) =>
			entries.map(({ project, treePath, projectName }) => JSON.stringify({ project, treePath, projectName })).sort();

		// With --project commerce, each row is named as the unscoped list at the root names it.
		const reads = [
			{ args: ["task", "list"], entries: "tasks" },
			{ args: ["draft", "list"], entries: "drafts" },
			{ args: ["doc", "list"], entries: "documents" },
			{ args: ["decision", "list"], entries: "decisions" },
			{ args: ["search", "cart"], entries: "results" },
		];
		for (const { args, entries } of reads) {
			const everyProject: Entry[] = (await cli(root, ...args, "--json")).json()[entries];
			const scoped = await cli(root, "--project", "commerce", ...args, "--json");
			expect(scoped.exitCode, scoped.stderr.toString()).toBe(0);
			expect(projectFields(scoped.json()[entries]), args.join(" ")).toEqual(
				projectFields(everyProject.filter((entry) => entry.project !== ".")),
			);
		}

		// The plain tags are the JSON tree paths, and each selects its project with --project from the root.
		const scopedTasks: Entry[] = (await cli(root, "--project", "commerce", "task", "list", "--json")).json().tasks;
		const plain = await cli(root, "--project", "commerce", "task", "list", "--plain");
		const tags = plain
			.text()
			.trim()
			.split("\n")
			.map((row) => row.slice(1, row.indexOf("]")));
		expect(tags).toEqual(scopedTasks.map((entry) => entry.treePath));
		for (const entry of scopedTasks) {
			const selected = await cli(root, "--project", entry.treePath, "config", "get", "projectName");
			expect(selected.text().trim()).toBe(entry.projectName);
		}

		const stats = (await cli(root, "--project", "commerce", "statistics", "--json")).json();
		expect(stats.scope.id).toBe("commerce");
		const scopedReport = (await cli(root, "--project", "commerce", "statistics", "--plain")).text();
		const fullReport = (await cli(root, "statistics", "--plain")).text();
		for (const tag of ["[commerce]", "[commerce/shop]"]) {
			for (const report of [scopedReport, fullReport]) {
				expect(report).toContain(`${tag} decision-1`);
				expect(report).toContain(`${tag} DRAFT-1`);
			}
		}
		expect(fullReport).toContain("[.] decision-1");
		const single = (await cli(root, "--project", ".", "statistics", "--plain")).text();
		expect(single).not.toContain("[.]");

		const flow = (await cli(root, "--project", "commerce", "task", "flow", "--json")).json();
		expect(flow.projects.map((project: { project: string }) => project.project)).toEqual(["commerce", "shop"]);
		// Inside the parent's own folder, the parent is the workspace, so its own records stay ".".
		const inCommerce = (await cli(join(root, "commerce"), "task", "list", "--json")).json();
		expect(inCommerce.tasks.map((entry: Entry) => entry.treePath)).toEqual([".", "shop"]);

		// Editing and viewing the same qualified ID must select the same owner.
		const parent = (...args: string[]) => cli(root, "--project", "commerce", ...args);
		expect((await parent("task", "edit", "WK-1", "-t", "Parent cart")).exitCode).toBe(0);
		for (const command of [["task", "view"], ["task"]]) {
			expect((await parent(...command, "WK-1", "--plain")).text()).toContain("Parent cart");
		}
		for (const [kind, id] of [
			["doc", "doc-1"],
			["decision", "decision-1"],
		] as const) {
			expect((await parent(kind, "view", id, "--plain")).exitCode).toBe(0);
		}
		const orders = await createProject("commerce/orders", ["To Do", "Done"]);
		await addConfiguredSubprojects(join(root, "commerce"), ["./shop", "./orders"]);
		await orders.createTaskFromInput({ title: "Orders rollout" });
		for (const project of [shop, orders]) await project.createTaskFromInput({ title: "Second task" });
		const ambiguous = await parent("task", "view", "WK-2", "--plain");
		expect(ambiguous.stderr.toString()).toContain("Task WK-2 exists in multiple projects (shop, orders).");
	});
});

describe("workspace filters", () => {
	/**
	 * A workspace root with two projects, api and web, that both number their tasks WK-1, WK-2, ... and
	 * differ in statuses: only api has "In Review", and web writes "Todo" for "To Do".
	 */
	async function createFilterWorkspace() {
		await initializeFilesystemTestProject(new Core(root), "Platform");
		const api = await createProject("api", ["To Do", "In Review", "Done"]);
		const web = await createProject("web", ["Todo", "Done"]);
		await addConfiguredSubprojects(root, ["./api", "./web"]);

		const apiSpring = await api.createMilestone("Spring refresh");
		const { task: pricing } = await api.createTaskFromInput({
			title: "Cart pricing",
			priority: "high",
			type: "bug",
			assignee: ["@sam"],
			labels: ["cart", "backend"],
			milestone: apiSpring.id,
			description: "Totals and coupons.",
		});
		const { task: drawer } = await api.createTaskFromInput({
			title: "Cart drawer",
			status: "In Review",
			type: "feature",
			assignee: ["@samantha"],
			labels: ["cart"],
			dependencies: [pricing.id],
		});
		await api.createTaskFromInput({ title: "Drawer animation", parentTaskId: drawer.id, priority: "low" });
		const { task: oldCart } = await api.createTaskFromInput({ title: "Old cart", assignee: ["@sam"] });
		await api.archiveTask(oldCart.id);
		// web has no task with this ID, so only api has children of it.
		const { task: rollout } = await api.createTaskFromInput({ title: "Cart rollout" });
		await api.createTaskFromInput({ title: "Rollout checklist", parentTaskId: rollout.id });

		const webSpring = await web.createMilestone("Spring refresh");
		await web.createTaskFromInput({
			title: "Cart badge",
			status: "Todo",
			priority: "medium",
			assignee: ["@sam"],
			milestone: webSpring.id,
		});
		await web.createTaskFromInput({ title: "Badge count", status: "Done", type: "bug", labels: ["cart", "backend"] });
		const asked = await cli(root, "--project", "api", "task", "ask", pricing.id, "Which coupon wins?");
		expect(asked.exitCode, asked.stderr.toString()).toBe(0);
		return { apiOnlyParentId: rollout.id };
	}

	type JsonEntry = Record<string, unknown>;

	/** The entries a JSON list holds for one project, without the workspace's project fields, in a stable order. */
	function entriesOf(entries: JsonEntry[], project?: string): string[] {
		return entries
			.filter((entry) => project === undefined || entry.project === project)
			.map((entry) => {
				const { project: _project, treePath: _treePath, projectName: _projectName, ...projectEntry } = entry;
				return JSON.stringify(projectEntry);
			})
			.sort();
	}

	/** Runs the read at the root and in each project, and checks that the root holds exactly each project's entries. */
	async function expectRootMatchesProjects(args: string[], listKey: "tasks" | "results") {
		const workspace = await cli(root, ...args, "--json");
		expect(workspace.exitCode, `${args.join(" ")}: ${workspace.stderr.toString()}`).toBe(0);
		const workspaceEntries = workspace.json()[listKey] as JsonEntry[];
		for (const project of ["api", "web"]) {
			const own = await cli(root, "--project", project, ...args, "--json");
			expect(own.exitCode, `${project} ${args.join(" ")}: ${own.stderr.toString()}`).toBe(0);
			expect(entriesOf(workspaceEntries, project), `${project} ${args.join(" ")}`).toEqual(
				entriesOf(own.json()[listKey] as JsonEntry[]),
			);
		}
	}

	it("lists for each project exactly the tasks the same task list filter lists in that project", async () => {
		await createFilterWorkspace();
		for (const filter of [
			["--assignee", "@sam"],
			["--assignee", "sam"],
			["--unassigned"],
			["-m", "spring"],
			["--priority", "high"],
			["--type", "bug"],
			["-s", "To Do"],
		]) {
			await expectRootMatchesProjects(["task", "list", ...filter], "tasks");
		}
	});

	it("applies the remaining task list filters and the search filters as each project does", async () => {
		await createFilterWorkspace();
		for (const filter of [
			["--exclude-status", "Done"],
			["--labels", "cart,backend"],
			["--search", "coupons"],
			["--needs-feedback"],
			["--ready"],
			["--archived"],
		]) {
			await expectRootMatchesProjects(["task", "list", ...filter], "tasks");
		}
		for (const filter of [
			["--priority", "high"],
			["--task-type", "bug"],
			["--assignee", "@sam"],
			["--status", "To Do"],
		]) {
			await expectRootMatchesProjects(["search", "cart", ...filter], "results");
		}
	});

	it("refuses an invalid filter value with the project's message and exit code", async () => {
		await createFilterWorkspace();
		for (const args of [
			["task", "list", "--plain", "--priority", "bogus"],
			["task", "list", "--plain", "--limit", "0"],
			["task", "list", "--plain", "--parent", "WK-99"],
			["search", "cart", "--plain", "--priority", "bogus"],
			["search", "cart", "--plain", "--task-type", "epic"],
		]) {
			const own = await cli(root, "--project", "api", ...args);
			const workspace = await cli(root, ...args);
			expect(own.exitCode, args.join(" ")).toBe(1);
			expect({ exitCode: workspace.exitCode, stderr: workspace.stderr.toString(), stdout: workspace.text() }).toEqual({
				exitCode: 1,
				stderr: own.stderr.toString(),
				stdout: "",
			});
		}

		// A value only some projects accept names the first project that refuses it, so the reader knows where.
		await appendFile(join(root, "web/backlog/config.yml"), 'priorities: ["High", "Medium"]\n');
		const web = await cli(root, "--project", "web", "task", "list", "--plain", "--priority", "low");
		const workspace = await cli(root, "task", "list", "--plain", "--priority", "low");
		expect(web.exitCode).toBe(1);
		expect(workspace.exitCode).toBe(1);
		expect(workspace.stderr.toString()).toBe(`[web] ${web.stderr.toString()}`);
		expect(workspace.text()).toBe("");
	});

	it("accepts a status that at least one project has and refuses one that no project has", async () => {
		await createFilterWorkspace();
		for (const command of [
			["task", "list"],
			["search", "cart"],
		]) {
			// Only api has "In Review". web has no task to list with it and none to leave out.
			const inReview = await cli(root, ...command, "--plain", "--status", "In Review");
			expect(inReview.text(), command.join(" ")).toContain("Cart drawer");
			expect(inReview.text()).not.toContain("[web]");
			const others = await cli(root, ...command, "--plain", "--exclude-status", "In Review");
			expect(others.text(), command.join(" ")).toContain("Cart badge");
			expect(others.text()).not.toContain("Cart drawer");

			for (const flag of ["status", "exclude-status"]) {
				const refused = await cli(root, ...command, "--json", `--${flag}`, "Bogus");
				expect({ exitCode: refused.exitCode, stderr: refused.stderr.toString(), stdout: refused.text() }).toEqual({
					exitCode: 1,
					stderr: `Invalid ${flag}: Bogus. Valid statuses are: To Do, In Progress, Done, In Review\n`,
					stdout: "",
				});
			}
		}

		// The project switch of the terminal view narrows the rows. The status of another project stays valid there.
		const inWeb = { subprojectFilter: "web" };
		expect(await collectSuperprojectTasks({ root }, { status: "In Review" }, inWeb)).toEqual([]);
		expect(await collectSuperprojectTasks({ root }, { excludeStatus: "In Review" }, inWeb)).toHaveLength(2);
	});

	it("lists a --parent task's children from the one project that has it and refuses an ID several projects share", async () => {
		const { apiOnlyParentId } = await createFilterWorkspace();
		const own = await cli(root, "--project", "api", "task", "list", "--parent", apiOnlyParentId, "--json");
		const workspace = await cli(root, "task", "list", "--parent", apiOnlyParentId, "--json");
		expect(own.exitCode, own.stderr.toString()).toBe(0);
		expect(workspace.exitCode, workspace.stderr.toString()).toBe(0);
		const workspaceEntries = workspace.json().tasks as JsonEntry[];
		expect(workspaceEntries).toHaveLength(1);
		expect(entriesOf(workspaceEntries)).toEqual(entriesOf(own.json().tasks as JsonEntry[]));

		// api and web both have WK-2, so the root refuses it the way `task view` refuses an ID several projects share.
		const view = await cli(root, "task", "view", "WK-2", "--plain");
		const shared = await cli(root, "task", "list", "--plain", "--parent", "WK-2");
		expect(view.exitCode).toBe(1);
		expect({ exitCode: shared.exitCode, stderr: shared.stderr.toString(), stdout: shared.text() }).toEqual({
			exitCode: 1,
			stderr: view.stderr.toString(),
			stdout: "",
		});

		// The terminal view's project filter narrows the rows. A parent outside the chosen projects lists nothing.
		expect(await collectSuperprojectTasks({ root }, { parent: apiOnlyParentId }, { subprojectFilter: "web" })).toEqual(
			[],
		);
	});
});
