import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { BACKLOG_DATA_VERSION } from "../constants/index.ts";
import { Core } from "../core/backlog.ts";
import type { MilestoneRow } from "../core/milestone-progress.ts";
import { MilestoneHandlers } from "../core/milestones.ts";
import { loadWorkspaceStatistics } from "../core/statistics-loader.ts";
import { collectSuperprojectTasks } from "../core/superproject-queries.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { formatStatisticsPlainText } from "../formatters/statistics-plain-text.ts";
import { BacklogServer } from "../server/index.ts";
import { buildDeliveryGridRows } from "../ui/statistics-tui-model.ts";
import { subtreeProjectsOfScope } from "../utils/subproject-tree.ts";
import { projectField } from "../web/lib/workspace-milestones.ts";
import type { WorkspaceProjectView } from "../web/lib/workspace-overview.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, safeCleanup } from "./test-utils.ts";

const cliPath = getTestCliPath();

/**
 * One Git repository with the workspace `platform` and a project next to it:
 *   platform -> web, shop -> pay, web
 *            -> ../billing
 * Both `platform` and `shop` have a project called `web`. Billing finishes its tasks with "Shipped".
 */
let root: string;
let platform: string;

async function createProject(folder: string, name: string, options: { projects?: string[]; lastStatus?: string } = {}) {
	const { projects = [], lastStatus = "Done" } = options;
	const config = [
		`project_name: ${name}`,
		`backlog_data_version: ${BACKLOG_DATA_VERSION}`,
		`statuses: ["To Do", "${lastStatus}"]`,
		"auto_commit: true",
		"remote_operations: false",
		...(projects.length > 0 ? ["projects:", ...projects.map((project) => `  - ${project}`)] : []),
	];
	await mkdir(join(root, folder, "backlog"), { recursive: true });
	await writeFile(join(root, folder, "backlog", "config.yml"), `${config.join("\n")}\n`);
}

async function addTasks(folder: string, milestone: string, statuses: string[]) {
	const core = new Core(join(root, folder));
	for (const status of statuses) await core.createTaskFromInput({ title: `${folder} work`, milestone, status }, false);
}

/** Prepares milestones without the CLI, which would start a process for each one. */
const milestonesOf = (folder: string) => new MilestoneHandlers(new Core(join(root, folder)));

/** Runs the CLI in a folder below the test root. */
async function backlogIn(folder: string, ...args: string[]) {
	const cwd = join(root, folder);
	const result = await $`bun ${cliPath} ${args}`
		.cwd(cwd)
		.env({ ...process.env, BACKLOG_CWD: cwd })
		.quiet()
		.nothrow();
	return { exitCode: result.exitCode, stdout: result.stdout.toString(), stderr: result.stderr.toString() };
}

const backlog = (...args: string[]) => backlogIn("platform", ...args);

/** The output of a command that must succeed, line by line. */
async function linesOf(...args: string[]): Promise<string[]> {
	const result = await backlog(...args);
	expect(result.exitCode, result.stderr).toBe(0);
	return result.stdout.trimEnd().split("\n");
}

async function milestoneTitles(folder: string): Promise<string[]> {
	const milestones = await new Core(join(root, folder)).filesystem.listMilestones();
	return milestones.map(({ id, title, dueDate }) => [id, title, dueDate].filter(Boolean).join(" "));
}

/** The files of each commit after `base`, oldest first. */
async function commitsSince(base: string): Promise<string[][]> {
	const log = await $`git log --reverse --format=tformat:-- --name-only --no-renames ${base}..HEAD`.cwd(root).text();
	return log
		.split("--\n")
		.map((files) => files.trim().split("\n"))
		.filter(([first]) => first);
}

const headCommit = async () => (await $`git rev-parse HEAD`.cwd(root).text()).trim();
const changedFiles = async () => (await $`git status --porcelain`.cwd(root).text()).trim();

describe("milestones of a workspace", () => {
	beforeEach(async () => {
		root = await realpath(await createTestDirOutsideRepository("workspace-milestones"));
		platform = join(root, "platform");
		await $`git init -q -b main && git config user.name Tester && git config user.email tester@example.com`.cwd(root);
		await createProject("platform", "Platform", { projects: ["./web", "./shop", "../billing"] });
		await createProject("platform/web", "Web");
		await createProject("platform/shop", "Shop", { projects: ["./pay", "./web"] });
		await createProject("platform/shop/pay", "Pay");
		await createProject("platform/shop/web", "Shop web");
		await createProject("billing", "Billing", { lastStatus: "Shipped" });
		await $`git add . && git commit -q -m "Projects"`.cwd(root);
	});

	afterEach(async () => {
		await safeCleanup(root);
	});

	it("links a milestone in each project, also through a nested workspace, and counts each task once", async () => {
		await new Core(join(root, "billing")).createMilestone("Release 1.0", undefined, "2027-01-20");
		await new Core(join(root, "billing")).createMilestone("Invoices");
		await $`git add . && git commit -q -m "Billing milestones"`.cwd(root);
		const base = await headCommit();

		const inShop = await backlogIn("platform/shop", "milestone", "add", "Release 1.0", "--link", "pay,web");
		expect(inShop.stdout).toContain("Linked web: created milestone m-0.");
		const added = await linesOf(
			...["milestone", "add", "Release 1.0", "--due-date", "2027-01-15"],
			...["--link", "web,shop", "--link", "../billing", "--link", "shop/pay"],
		);
		expect(added).toEqual([
			'Created milestone "Release 1.0" (m-0).',
			"Due: 2027-01-15",
			"Linked web: created milestone m-0.",
			"Linked shop: existing milestone m-0.",
			"Linked billing: existing milestone m-0.",
			"Linked shop/pay: existing milestone m-0.",
		]);
		expect(await commitsSince(base)).toEqual([
			["platform/shop/pay/backlog/milestones/m-0 - release-1.0.md"],
			["platform/shop/web/backlog/milestones/m-0 - release-1.0.md"],
			["platform/shop/backlog/milestones/m-0 - release-1.0.md"],
			["platform/web/backlog/milestones/m-0 - release-1.0.md"],
			["platform/backlog/milestones/m-0 - release-1.0.md"],
		]);

		await addTasks("platform", "m-0", ["Done"]);
		await addTasks("platform/web", "m-0", ["To Do", "Done"]);
		await addTasks("platform/shop/pay", "m-0", ["To Do"]);
		await addTasks("platform/shop/web", "m-0", ["To Do", "Done", "Done"]);
		await addTasks("billing", "m-0", ["To Do", "Shipped"]);
		const linkedRows = [
			"[web] m-0: Release 1.0 (1/2 done, due 2027-01-15)",
			"[shop] m-0: Release 1.0 (2/4 done)",
			"  [shop/pay] m-0: Release 1.0 (0/1 done)",
			"  [shop/web] m-0: Release 1.0 (2/3 done)",
			"[billing] m-0: Release 1.0 (1/2 done, due 2027-01-20)",
			"[shop/pay] m-0: Release 1.0 (0/1 done)",
		].map((row) => `    ${row}`);
		const release = "m-0: Release 1.0 (5/9 done, due 2027-01-15)";
		expect(await linesOf("milestone", "list")).toEqual([
			"Active milestones (2):",
			`  [.] ${release}`,
			...linkedRows,
			"  [billing] m-1: Invoices (0/0 done)",
			"",
			"Completed milestones (0):",
			"  (none)",
		]);
		expect((await linesOf("--project", ".", "milestone", "list")).slice(1, 8)).toEqual([`  ${release}`, ...linkedRows]);
		expect((await backlogIn("platform/shop", "milestone", "list")).stdout).toContain(
			[
				"  [.] m-0: Release 1.0 (2/4 done)",
				"    [pay] m-0: Release 1.0 (0/1 done)",
				"    [web] m-0: Release 1.0 (2/3 done)",
			].join("\n"),
		);

		const json = JSON.parse((await backlog("milestone", "list", "--json", "--max-count", "1")).stdout);
		expect(json).toMatchObject({ kind: "milestone-list", total: 2, nextSkip: 1 });
		expect(json.milestones).toHaveLength(1);
		expect(json.milestones[0]).toMatchObject({ project: ".", projectName: "Platform", total: 9, doneCount: 5 });
		const shop = json.milestones[0].linkedMilestones[1];
		expect(shop).toMatchObject({ project: "shop", treePath: "shop", id: "m-0", total: 4, archived: false });
		expect(shop.linkedMilestones[1]).toEqual({
			...{ project: "web", treePath: "shop/web", projectName: "Shop web" },
			...{ id: "m-0", title: "Release 1.0", dueDate: null, archived: false },
			...{ total: 3, doneCount: 2, progress: 67, isCompleted: false },
		});
	});

	it("tells the browser which tasks each milestone counts, also after a task changed in an open project", async () => {
		await milestonesOf("platform/web").addMilestone({ name: "Redesign" });
		await milestonesOf("platform/shop").addMilestone({ name: "Release 1.0", linkProjects: ["pay", "web"] });
		await milestonesOf("platform").addMilestone({ name: "Release 1.0", linkProjects: ["shop"] });
		await addTasks("platform", "m-0", ["Done"]);
		await addTasks("platform/web", "m-0", ["To Do"]);
		await addTasks("platform/shop/pay", "m-0", ["To Do", "Done"]);
		await addTasks("platform/shop/web", "m-0", ["To Do"]);

		const file = join(platform, "backlog", "config.yml");
		const server = new BacklogServer({ root: platform, file, projects: await readWorkspaceProjects(platform) });
		await server.start(0, false);
		const origin = `http://127.0.0.1:${server.getPort()}`;
		const loadPay = () => fetch(`${origin}/projects/pay/api/overview?records=true`);
		const readRows = async (scope = ""): Promise<MilestoneRow[]> =>
			(await fetch(`${origin}/workspace/api/milestones${scope}`)).json();
		try {
			await loadPay();
			// The two projects called web both have a TASK-1. Their place in the workspace tells them apart.
			const inShop = [
				{ treePath: "shop/pay", ids: ["TASK-1", "TASK-2"] },
				{ treePath: "shop/web", ids: ["TASK-1"] },
			];
			const withTasks = (row?: MilestoneRow) => row?.tasks.filter(({ ids }) => ids.length > 0);
			const [release, redesign] = await readRows();
			expect(release).toMatchObject({ treePath: ".", title: "Release 1.0", total: 4, doneCount: 2 });
			expect(withTasks(release)).toEqual([{ treePath: ".", ids: ["TASK-1"] }, ...inShop]);
			expect(redesign).toMatchObject({ treePath: "web", title: "Redesign", total: 1 });
			expect(withTasks(redesign)).toEqual([{ treePath: "web", ids: ["TASK-1"] }]);
			// A nested workspace has its own rows, with the projects named as in the whole workspace.
			const nested = await readRows("?scope=shop");
			expect(nested).toHaveLength(1);
			expect(nested[0]).toMatchObject({ treePath: "shop", total: 3, doneCount: 1 });
			expect(withTasks(nested[0])).toEqual(inShop);

			await new Core(join(platform, "shop/pay")).updateTaskFromInput("TASK-1", { status: "Done" });
			await loadPay();
			expect((await readRows())[0]).toMatchObject({ total: 4, doneCount: 3 });
		} finally {
			await server.stop();
		}
	});

	it("lists completed work under the workspace milestone and shows archived and broken links with the reason", async () => {
		await milestonesOf("platform").addMilestone({ name: "Release 1.0", linkProjects: ["web", "shop", "billing"] });
		await addTasks("platform/web", "m-0", ["Done"]);
		// The release is complete. Shop and billing have no tasks, but they are not active milestones of their own.
		for (const flags of [[], ["--show-completed"]]) {
			expect(await linesOf("milestone", "list", ...flags)).toContain("Active milestones (0):");
		}
		await addTasks("platform/shop", "m-0", ["Done"]);
		await addTasks("billing", "m-0", ["To Do"]);
		await milestonesOf("platform/web").archiveMilestone({ name: "m-0" });
		// Web and shop are done, but they stay below the release, which is not.
		expect(await linesOf("milestone", "list", "--show-completed")).toEqual([
			"Active milestones (1):",
			"  [.] m-0: Release 1.0 (2/3 done)",
			"    [web] m-0: Release 1.0 (1/1 done, archived)",
			"    [shop] m-0: Release 1.0 (1/1 done)",
			"    [billing] m-0: Release 1.0 (0/1 done)",
			"",
			"Completed milestones (0):",
			"  (none)",
		]);

		await milestonesOf("billing").archiveMilestone({ name: "m-0" });
		await milestonesOf("billing").deleteMilestone({ name: "m-0" });
		await rm(join(platform, "shop"), { recursive: true });
		const broken = await linesOf("milestone", "list");
		// Everything that can be counted is done, but the release is not complete while links are broken.
		expect(broken.slice(0, 5)).toEqual([
			"Active milestones (1):",
			"  [.] m-0: Release 1.0 (1/1 done)",
			"    [web] m-0: Release 1.0 (1/1 done, archived)",
			"    [shop] m-0: The project folder is missing.",
			"    [billing] m-0: The project has no milestone with this ID.",
		]);

		await createProject("platform", "Platform", { projects: ["./web", "./shop"] });
		expect(await linesOf("milestone", "list")).toContain("    [billing] m-0: The project is not in this workspace.");
		// The key in the link names billing, although another project is called the same now.
		await createProject("platform/web", "Billing");
		expect(await linesOf("milestone", "unlink", "Release 1.0", "billing")).toEqual([
			"Unlinked billing: milestone m-0. The project itself is not changed.",
		]);
		expect(await linesOf("milestone", "unlink", "Release 1.0", "shop", "web")).toHaveLength(2);
		expect((await linesOf("milestone", "list")).slice(0, 3)).toEqual([
			"Active milestones (1):",
			"  [.] m-0: Release 1.0 (0/0 done)",
			"",
		]);
		expect((await linesOf("milestone", "list", "--archived")).slice(1)).toEqual(["  [web] m-0: Release 1.0"]);
	});

	it("filters tasks and counts statistics by a workspace milestone and all milestones it is linked to", async () => {
		await milestonesOf("platform").addMilestone({ name: "Release 1.0", linkProjects: ["web", "shop", "billing"] });
		await milestonesOf("platform/shop").linkMilestone({ name: "Release 1.0", projects: ["pay", "web"] });
		await milestonesOf("billing").renameMilestone({ from: "m-0", to: "Invoices" });
		await milestonesOf("billing").addMilestone({ name: "Release 2.0" });
		await milestonesOf("billing").addMilestone({ name: "Audit" });
		await milestonesOf("platform").addMilestone({ name: "Security review" });
		await addTasks("platform", "Security review", ["Done"]);
		await addTasks("platform/web", "m-0", ["To Do", "Done"]);
		await addTasks("platform/shop/pay", "m-0", ["Done"]);
		await addTasks("platform/shop/web", "m-0", ["To Do"]);
		await addTasks("billing", "Invoices", ["To Do", "Shipped"]);
		await addTasks("billing", "Release 2.0", ["To Do"]);
		await milestonesOf("platform/web").archiveMilestone({ name: "m-0" });

		// Billing's milestone has another title, so its tasks are found through the link. Release 2.0 is not a typo.
		// The list leaves out shop/web, because the workspace already has a project called web.
		const linkedTasks = [
			"[web] TASK-1 - platform/web work (To Do)",
			"[web] TASK-2 - platform/web work (Done)",
			"[shop/pay] TASK-1 - platform/shop/pay work (Done)",
			"[billing] TASK-1 - billing work (To Do)",
			"[billing] TASK-2 - billing work (Shipped)",
		];
		expect(await linesOf("task", "list", "-m", "Release 1.0", "--plain")).toEqual(linkedTasks);
		expect(await linesOf("task", "list", "-m", "Release 1.0", "--ready", "--plain")).toEqual([
			"[web] TASK-1 - platform/web work (To Do)",
			"[billing] TASK-1 - billing work (To Do)",
		]);
		// No project has this title, so each one uses its closest title. In Billing that is Release 2.0.
		const withTypo = await linesOf("task", "list", "-m", "Relese 1.0", "--plain");
		expect(withTypo).toEqual([...linkedTasks, "[billing] TASK-3 - billing work (To Do)"]);
		expect(await linesOf("--project", "shop", "task", "list", "-m", "Release 1.0", "--plain")).toEqual([
			"[shop/pay] TASK-1 - platform/shop/pay work (Done)",
			"[shop/web] TASK-1 - platform/shop/web work (To Do)",
		]);
		const inBilling = { subprojectFilter: "billing" };
		const narrowed = await collectSuperprojectTasks({ root: platform }, { milestone: "Release 1.0" }, inBilling);
		expect(narrowed.map(({ task }) => task.id)).toEqual(["TASK-1", "TASK-2"]);
		const flow = JSON.parse((await linesOf("task", "flow", "-m", "Release 1.0", "--json")).join("\n"));
		const openTasks = flow.projects.map(({ project, nodes }: { project: string; nodes: { id: string }[] }) => [
			project,
			nodes.map(({ id }) => id),
		]);
		expect(openTasks).toEqual([
			[".", []],
			["web", ["TASK-1"]],
			["shop", []],
			["pay", []],
			["billing", ["TASK-1"]],
		]);

		const statistics = await loadWorkspaceStatistics(platform);
		const [release, security] = statistics.delivery.milestones;
		// The numbers include shop/web, as in the milestone list. Web, Pay and Billing finished one of these tasks each this
		// week. The workspace finished one too, but for another milestone, so it does not count for the forecast.
		expect(release).toMatchObject({ total: 6, done: 3, ready: 3, projectedWeeksRemaining: 1 });
		expect(security).toMatchObject({ total: 1, done: 1 });
		expect(statistics.summary.totalTasks).toBe(7);
		// Shop has only a milestone and no tasks.
		const plain = formatStatisticsPlainText(statistics);
		expect(plain).toContain("  [.] Release 1.0 (m-0): 3/6 (50%)");
		expect(plain).toContain("  [shop] Release 1.0 (m-0): 1/2 (50%)");
		expect(plain).toContain("  No Assigned Tasks: [billing] Audit (m-2)");
		const { rows, emptyMilestoneLabels } = buildDeliveryGridRows(statistics);
		expect(rows.map((row) => row.title)).toContain("[billing] Invoices (m-0)");
		expect(emptyMilestoneLabels).toEqual(["[billing] Audit (m-2)"]);
	});

	it("does not use the closest title when a project has the milestone only as a value in its tasks", async () => {
		await milestonesOf("billing").addMilestone({ name: "Release 2.0" });
		await addTasks("billing", "Release 2.0", ["To Do"]);
		const web = new Core(join(platform, "web"));
		const { task } = await web.createTaskFromInput({ title: "Old value" }, false);
		await web.filesystem.saveTask({ ...task, milestone: "Release 1.0" });
		expect(await linesOf("task", "list", "-m", "Release 1.0", "--plain")).toEqual(["[web] TASK-1 - Old value (To Do)"]);
	});

	it("renames the linked milestones that still have the old title or date, each in a commit of its project", async () => {
		const linkProjects = ["web", "shop", "billing"];
		await milestonesOf("platform").addMilestone({ name: "Release 1.0", dueDate: "2027-01-15", linkProjects });
		await milestonesOf("platform/shop").linkMilestone({ name: "Release 1.0", projects: ["web"] });
		await milestonesOf("platform/web").renameMilestone({ from: "m-0", to: "Release 1.0", dueDate: "2027-02-01" });
		await milestonesOf("billing").renameMilestone({ from: "m-0", to: "Invoices" });
		await addTasks("platform/shop/web", "m-0", ["To Do"]);
		await $`git add . && git commit -q -m "Tasks"`.cwd(root);

		const shopWeb = new Core(join(platform, "shop/web"));
		const blocker = await shopWeb.createMilestone("Release 2.0");
		const refused = await backlog("milestone", "rename", "Release 1.0", "Release 2.0");
		expect(refused.exitCode).toBe(1);
		expect(refused.stderr).toContain("[shop/web] Milestone alias conflict");
		expect(await milestoneTitles("platform/web")).toEqual(["m-0 Release 1.0 2027-02-01"]);
		await shopWeb.archiveMilestone(blocker.id, false);
		await $`git add . && git commit -q -m "Archive blocker"`.cwd(root);

		const base = await headCommit();
		const renamed = await linesOf("milestone", "rename", "Release 1.0", "Release 2.0", "--due-date", "2027-03-01");
		expect(renamed.slice(-4)).toEqual([
			'[web] m-0: renamed to "Release 2.0", keeps its due date (2027-02-01).',
			'[shop] m-0: renamed to "Release 2.0", due date changed to 2027-03-01.',
			'[shop/web] m-0: renamed to "Release 2.0", due date changed to 2027-03-01.',
			'[billing] m-0: keeps its title "Invoices", due date changed to 2027-03-01.',
		]);
		expect(await milestoneTitles("platform")).toEqual(["m-0 Release 2.0 2027-03-01"]);
		expect(await milestoneTitles("platform/web")).toEqual(["m-0 Release 2.0 2027-02-01"]);
		expect(await milestoneTitles("platform/shop/web")).toEqual(["m-0 Release 2.0 2027-03-01"]);
		expect(await milestoneTitles("billing")).toEqual(["m-0 Invoices 2027-03-01"]);
		const projectOf = (file = "") => file.slice(0, file.indexOf("/backlog/"));
		const committedProjects = (await commitsSince(base)).map((files) => [...new Set(files.map(projectOf))]);
		expect(committedProjects).toEqual([
			["platform/web"],
			["platform/shop"],
			["platform/shop/web"],
			["billing"],
			["platform"],
		]);
		expect(await changedFiles()).toBe("");
	});

	it("changes title, due date and linked projects in one edit, or nothing at all", async () => {
		await milestonesOf("platform").addMilestone({ name: "Release 1.0", linkProjects: ["web", "shop"] });
		await milestonesOf("platform/shop").linkMilestone({ name: "Release 1.0", projects: ["web"] });
		await milestonesOf("platform/shop").addMilestone({ name: "Release 2.0" });
		await milestonesOf("billing").addMilestone({ name: "Release 2.0" });
		const edit = { from: "Release 1.0", to: "Release 2.0", dueDate: "2027-03-01" };

		const base = await headCommit();
		const refusals: [string[], string][] = [
			[["shop", "billing"], "[shop] Milestone alias conflict"],
			[["billing", "nope"], 'Unknown project "nope"'],
		];
		for (const [linkedProjects, message] of refusals) {
			await expect(milestonesOf("platform").editMilestone({ ...edit, linkedProjects })).rejects.toThrow(message);
		}
		expect(await headCommit()).toBe(base);
		expect(await changedFiles()).toBe("");

		await milestonesOf("platform/shop").archiveMilestone({ name: "Release 2.0" });
		await milestonesOf("platform").editMilestone({ ...edit, linkedProjects: ["shop", "billing", "shop/pay"] });
		const [release] = await new Core(platform).filesystem.listMilestones();
		expect(release).toMatchObject({ title: "Release 2.0", dueDate: "2027-03-01" });
		expect(release?.projectMilestones).toEqual(["shop::m-0", "billing::m-0", "pay::m-0"]);
		// Web is not linked any more, so its milestone stays. Shop's own link to its web still follows the rename.
		expect(await milestoneTitles("platform/web")).toEqual(["m-0 Release 1.0"]);
		expect(await milestoneTitles("platform/shop")).toEqual(["m-0 Release 2.0 2027-03-01"]);
		expect(await milestoneTitles("platform/shop/web")).toEqual(["m-0 Release 2.0 2027-03-01"]);
		expect(await milestoneTitles("platform/shop/pay")).toEqual(["m-0 Release 2.0 2027-03-01"]);
		expect(await milestoneTitles("billing")).toEqual(["m-0 Release 2.0"]);
	});

	it("links the projects that a browser page of a nested workspace names", async () => {
		await milestonesOf("platform/shop").addMilestone({ name: "Release 1.0", linkProjects: ["web"] });
		await milestonesOf("platform/shop").addMilestone({ name: "Old plan" });
		await milestonesOf("platform/shop").archiveMilestone({ name: "Old plan" });
		for (const _ of ["m-0", "m-1"]) await new Core(join(root, "billing")).createMilestone("Release 3.0");
		const file = join(platform, "backlog", "config.yml");
		const server = new BacklogServer({ root: platform, file, projects: await readWorkspaceProjects(platform) });
		await server.start(0, false);
		const origin = `http://127.0.0.1:${server.getPort()}`;
		const read = async (path: string) => (await fetch(origin + path)).json();
		const send = async (method: string, path: string, body: object) =>
			await fetch(origin + path, { method, body: JSON.stringify(body) });
		try {
			const { projects }: { projects: WorkspaceProjectView[] } = await read("/api/workspace");
			const [release]: MilestoneRow[] = await read("/workspace/api/milestones?scope=shop");
			const pageProjects = subtreeProjectsOfScope(projects, "shop");
			const { choices, linked } = projectField(pageProjects, "shop", release?.linkedMilestones);
			// Not the workspace's own project called web, which is not a project of the shop.
			const [pay, shopWeb] = [join(platform, "shop/pay"), join(platform, "shop/web")];
			expect(choices.map(({ value }) => value)).toEqual([pay, shopWeb]);
			expect(linked).toEqual([shopWeb]);

			const edit = { title: "Release 2.0", linkedProjects: [pay] };
			const edited = await send("PUT", "/projects/shop/api/milestones/m-0", edit);
			expect(edited.status, await edited.text()).toBe(200);
			const [shopRelease] = await new Core(join(platform, "shop")).filesystem.listMilestones();
			expect(shopRelease).toMatchObject({ title: "Release 2.0", projectMilestones: ["pay::m-0"] });
			expect(await milestoneTitles("platform/shop/pay")).toEqual(["m-0 Release 2.0"]);
			expect(await milestoneTitles("platform/shop/web")).toEqual(["m-0 Release 1.0"]);
			expect(await milestoneTitles("platform/web")).toEqual([]);
			const archived = await read("/workspace/api/milestones?scope=shop&archived=true");
			expect(archived).toMatchObject([{ treePath: "shop", title: "Old plan" }]);

			const inBilling = { title: "Release 3.0", linkedProjects: [join(root, "billing")] };
			const refused = await send("POST", "/projects/@root/api/milestones", inBilling);
			expect(refused.status).toBe(400);
			expect(await refused.text()).toContain("[billing] Several milestones have the title");
		} finally {
			await server.stop();
		}
	});

	it("archives and restores a workspace milestone with its links and leaves the projects unchanged", async () => {
		await milestonesOf("platform").addMilestone({ name: "Release 1.0", linkProjects: ["web", "billing"] });
		const linkedRows = ["    [web] m-0: Release 1.0 (0/0 done)", "    [billing] m-0: Release 1.0 (0/0 done)"];
		const base = await headCommit();
		await linesOf("milestone", "archive", "Release 1.0");
		expect(await linesOf("milestone", "list", "--archived")).toEqual([
			"Archived milestones (1):",
			"  [.] m-0: Release 1.0",
		]);
		await linesOf("milestone", "restore", "Release 1.0");
		expect((await linesOf("milestone", "list")).slice(1, 4)).toEqual([
			"  [.] m-0: Release 1.0 (0/0 done)",
			...linkedRows,
		]);
		const changed = (await commitsSince(base)).flat();
		expect(changed.filter((file) => !file.startsWith("platform/backlog/"))).toEqual([]);
	});

	it("refuses a link before anything is written", async () => {
		await milestonesOf("platform").addMilestone({ name: "Release 1.0" });
		await milestonesOf("platform").addMilestone({ name: "m-7" });
		const billing = new Core(join(root, "billing"));
		await billing.createMilestone("Release 1.0");
		await billing.createMilestone("Release 1.0");
		await mkdir(join(platform, "shop", "backlog", "milestones"), { recursive: true });
		await writeFile(
			join(platform, "shop", "backlog", "milestones", "m-7 - payments.md"),
			'---\nid: m-7\ntitle: "Payments"\n---\n\n## Description\n\nPayments\n',
		);
		await $`git add . && git commit -q -m "Milestones"`.cwd(root);

		const refusals: [string[], string][] = [
			[["link", "Release 1.0", "web", "nope"], 'Unknown project "nope"'],
			[
				["link", "Release 1.0", "web", "billing"],
				'[billing] Several milestones have the title "Release 1.0": m-0, m-1.',
			],
			[
				["link", "m-7", "web", "shop"],
				'[shop] Milestone alias conflict: "m-7" matches existing milestone "Payments" (m-7).',
			],
			[["link", "Release 1.0", "web", "shop/web"], 'Duplicate project name "web"'],
			[["add", "Release 3.0", "--link", "web,nope"], 'Unknown project "nope"'],
			[["add", "Release 3.0", "--link", " "], "Cannot use an empty value with --link."],
			[["unlink", "Release 1.0", "nope"], 'Unknown project "nope"'],
		];
		for (const [args, message] of refusals) {
			const result = await backlog("milestone", ...args);
			expect(result.exitCode, args.join(" ")).toBe(1);
			expect(result.stderr).toContain(message);
		}
		for (const args of [
			["link", "Release 1.0", "web"],
			["add", "Release 3.0", "--link", "web"],
		]) {
			const result = await backlog("--project", "billing", "milestone", ...args);
			expect(result.exitCode).toBe(1);
			expect(result.stderr).toContain("this project is not a workspace");
		}
		expect(await changedFiles()).toBe("");

		await linesOf("milestone", "link", "Release 1.0", "web");
		expect(await linesOf("milestone", "link", "Release 1.0", "web")).toEqual(["web is already linked: milestone m-0."]);
		expect(await changedFiles()).toBe("");
	});

	it("names the link command when a task uses a milestone that only the workspace has", async () => {
		await milestonesOf("platform").addMilestone({ name: "Release 1.0" });
		const create = ["task", "create", "Checkout", "-m", "Release 1.0"];
		const fromWorkspace = await backlog("--project", "web", ...create);
		expect(fromWorkspace.exitCode).toBe(1);
		expect(fromWorkspace.stderr).toContain(`backlog milestone link "Release 1.0" web`);
		const insideProject = await backlogIn("platform/web", ...create);
		expect(insideProject.exitCode).toBe(1);
		expect(insideProject.stderr).toContain('Milestone "Release 1.0" was not found in this project.');
		expect(insideProject.stderr).not.toContain("milestone link");

		await linesOf("milestone", "link", "Release 1.0", "web");
		await linesOf("--project", "web", ...create);
	});
});
