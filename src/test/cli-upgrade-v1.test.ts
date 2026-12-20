import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { CLI_AGENT_NUDGE_VERSION } from "../guidelines/index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createTestDirOutsideRepository, safeCleanup } from "./test-utils.ts";

const oldBlock =
	"<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: 1.57.4 -->\nOld\n<!-- BACKLOG.MD GUIDELINES END -->\n";
const currentVersion = `<!-- backlog.md-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->`;
const config = "project_name: Receipts\nfilesystem_only: true\nstatuses: [Open, Released]\n";
const finished = "---\nid: TASK-2\ntitle: Shipped\nstatus: Released\ndependencies: [TASK-1]\n---\nSee [[TASK-1]].\n";

describe("Backlog 1.x first use", () => {
	let root: string;
	const file = (path: string) => join(root, path);
	const read = (path: string) => readFile(file(path), "utf8");
	const cli = (...args: string[]) => $`bun ${getTestCliPath()} ${args}`.cwd(root).quiet();

	beforeEach(async () => {
		root = await createTestDirOutsideRepository("upgrade-v1");
	});
	afterEach(async () => safeCleanup(root));

	it("turns categories and document tags into searchable labels before resolving a workspace", async () => {
		await Bun.write(file("AGENTS.md"), oldBlock);
		await Bun.write(
			file("backlog/config.yml"),
			`${config}projects: [Storefront, Checkout]\nlabels: [urgent]\ncustom: keep\n`,
		);
		const task = "backlog/tasks/task-1 - Receipt.md";
		const doc = "backlog/docs/finance/doc-1 - Payments.md";
		await Bun.write(
			file(task),
			"---\nid: TASK-1\ntitle: Receipt\nstatus: Open\nproject: Storefront\nlabels: [urgent]\n---\n",
		);
		await Bun.write(
			file("backlog/drafts/draft-1 - Draft.md"),
			"---\nid: DRAFT-1\ntitle: Draft\nstatus: Draft\nproject: Checkout\n---\n",
		);
		await Bun.write(
			file(doc),
			"---\r\nid: doc-1\r\ntitle: Payments\r\nlabels: [Prior, Finance]\r\ntags: [receipt, finance]\r\ncustom: 'keep'\r\n---\r\nSee [[TASK-1]].\r\n",
		);
		// A refused edit must not consume the upgrade or rewrite the record it promised to leave alone.
		const beforeEdit = await read(task);
		const refused = await cli("task", "edit", "1", "--label", "").nothrow();
		expect(refused.exitCode).toBe(1);
		expect(refused.stderr.toString()).toContain("--clear-labels");
		expect(await read(task)).toBe(beforeEdit);
		expect(await read("AGENTS.md")).toBe(oldBlock);

		const result = await cli("task", "list", "--labels", "Storefront", "--json");
		expect(result.json().tasks).toMatchObject([{ id: "TASK-1", labels: ["urgent", "Storefront"] }]);
		const drafts = await cli("draft", "list", "--json");
		expect(drafts.json().drafts).toMatchObject([{ id: "DRAFT-1", labels: ["Checkout"] }]);
		const docs = await cli("doc", "list", "--labels", "receipt", "--json");
		expect(docs.json().documents).toMatchObject([{ id: "doc-1", labels: ["Prior", "Finance", "receipt"] }]);
		expect(await read(doc)).toEndWith("custom: 'keep'\r\n---\r\nSee [[TASK-1]].\r\n");

		const upgradedConfig = await read("backlog/config.yml");
		expect(upgradedConfig).toContain("custom: keep");
		expect(Bun.YAML.parse(upgradedConfig)).toMatchObject({ backlog_data_version: "v2.0.2" });
		expect(await read("AGENTS.md")).toContain(currentVersion);

		await cli("task", "edit", "1", "--remove-label", "Storefront");
		const before = await Promise.all([read(doc), read(task)]);
		await unlink(file("AGENTS.md"));
		await cli("task", "list");
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
		expect(await Promise.all([read(doc), read(task)])).toEqual(before);
	});

	for (const version of ["", "backlog_data_version: 2\n"]) {
		it(`marks a ${version ? "2.0.1" : "versionless"} project once even without record changes`, async () => {
			await Bun.write(file("backlog/config.yml"), config + version);
			await Bun.write(file("CLAUDE.md"), oldBlock);
			const archived = "backlog/archive/tasks/task-2 - Shipped.md";
			if (version) await Bun.write(file(archived), finished);

			await cli("task", "list", "--json");
			const updated = await read("backlog/config.yml");
			expect(Bun.YAML.parse(updated)).toMatchObject({ backlog_data_version: "v2.0.2" });
			if (version) expect(await read(archived)).toBe(finished);
			expect(await read("CLAUDE.md")).toContain(currentVersion);
			expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);

			await Bun.write(file("CLAUDE.md"), oldBlock);
			await cli("task", "list", "--plain");
			await cli("task", "list", "--json");
			await cli("task", "create", "Quiet command");
			expect(await read("CLAUDE.md")).toBe(oldBlock);
			expect(await read("backlog/config.yml")).toBe(updated);
		});
	}

	it("repairs only the exact HTML written by the 2.0.0 and 2.0.1 Mac builds", async () => {
		await Bun.write(file("backlog/config.yml"), config);
		const generated = `# Project
<!-- BACKLOG.MD GUIDELINES START -->
<!-- backlog.md-instructions-version: 2.0.0 -->
<h2>Backlog.md</h2>
<p>This project uses Backlog.md for tasks (plans, acceptance criteria, Q&amp;A), drafts, milestones, docs and project decisions.</p>
<ul>
<li><code>backlog agent-instructions</code> — Start here for Backlog work.</li>
<li><code>backlog &lt;command&gt; --help</code> — Commands and options (record changes via CLI only).</li>
</ul>
<!-- BACKLOG.MD GUIDELINES END -->
Keep our rules.
`.replaceAll("\n", "\r\n");
		const customized = generated.replace("2.0.0", CLI_AGENT_NUDGE_VERSION).replace("CLI only", "team policy");
		await Bun.write(file("AGENTS.md"), generated);
		await Bun.write(file("CLAUDE.md"), customized);
		await cli("task", "list", "--json");
		expect(await read("AGENTS.md")).toStartWith(
			`# Project\r\n<!-- BACKLOG.MD GUIDELINES START -->\r\n${currentVersion}\r\n## Backlog.md\r\n`,
		);
		expect(await read("AGENTS.md")).toEndWith("\r\nKeep our rules.\r\n");
		expect(await read("CLAUDE.md")).toBe(customized);
	});

	it("preserves a newer data version on startup and init", async () => {
		await Bun.write(file("backlog/config.yml"), `${config}backlog_data_version: v3.0.0\n`);
		await Bun.write(file("AGENTS.md"), oldBlock);
		await cli("task", "list", "--plain");
		expect(await read("AGENTS.md")).toBe(oldBlock);
		await cli("init", "Receipts", "--defaults", "--no-git");
		expect(Bun.YAML.parse(await read("backlog/config.yml"))).toMatchObject({ backlog_data_version: "v3.0.0" });
		expect(await read("AGENTS.md")).toContain(currentVersion);
	});

	it("routes concurrent creates using the upgraded config and assigns the next IDs once", async () => {
		await Bun.write(file("backlog/config.yml"), `${config}projects: [Checkout]\n`);
		await Bun.write(
			file("backlog/tasks/task-1 - Original.md"),
			"---\nid: TASK-1\ntitle: Original\nstatus: Open\nproject: Checkout\n---\n",
		);
		const created = await Promise.all(
			Array.from({ length: 10 }, (_, i) => cli("task", "create", `Worker ${i}`).nothrow()),
		);
		for (const result of created) expect(result.exitCode).toBe(0);
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
		const tasks = (await cli("task", "list", "--sort", "id", "--json")).json().tasks;
		expect(tasks.map((task: { id: string }) => task.id)).toEqual(Array.from({ length: 11 }, (_, i) => `TASK-${i + 1}`));
	});

	it("protects completed history on the first command in a root-config MCP project", async () => {
		const custom =
			"# Project rules\nA quote: <!-- BACKLOG.MD GUIDELINES START --> in prose.\n<!-- groma:start -->\nGroma\n<!-- groma:end -->\n";
		await Bun.write(file("AGENTS.md"), custom);
		await Bun.write(file("backlog.config.yml"), `${config}backlog_directory: .backlog\n`);
		const parked = finished.replaceAll("TASK-2", "TASK-3").replace("Released", "Open");
		await Bun.write(file(".backlog/archive/tasks/task-2 - Shipped.md"), finished);
		await Bun.write(file(".backlog/archive/tasks/task-3 - Parked.md"), parked);
		const deletion = await cli("task", "delete", "2").nothrow();
		expect(deletion.exitCode).toBe(1);
		expect(deletion.stderr.toString()).toContain("--force");
		expect(await read(".backlog/completed/task-2 - Shipped.md")).toBe(finished);
		expect(await read(".backlog/archive/tasks/task-3 - Parked.md")).toBe(parked);
		expect(Bun.YAML.parse(await read("backlog.config.yml"))).toMatchObject({ backlog_data_version: "v2.0.2" });
		expect(await read("AGENTS.md")).toBe(custom);
		await cli("init", "Receipts", "--defaults", "--no-git");
		expect(await read("AGENTS.md")).toStartWith(custom);
		expect(await read("AGENTS.md")).toContain(currentVersion);
		expect(await read(".backlog/completed/task-2 - Shipped.md")).toBe(finished);
	});

	it("keeps readable documents available and retries a broken document after repair", async () => {
		await Bun.write(file("backlog/config.yml"), config);
		const broken = "backlog/docs/doc-2 - Broken.md";
		await Bun.write(file("backlog/docs/doc-1 - Good.md"), "---\nid: doc-1\ntitle: Good\n---\nVisible\n");
		await Bun.write(file(broken), "---\nid: doc-2\ntitle: [broken\ntags: [receipt]\n---\n");

		const result = await cli("doc", "view", "doc-1", "--plain");
		expect(result.stdout.toString()).toContain("Visible");
		expect(result.stderr.toString()).toContain("doc-2 - Broken.md");
		expect(await read("backlog/config.yml")).toBe(config);
		const init = await cli("init", "Receipts", "--defaults", "--no-git").nothrow();
		expect(init.exitCode).toBe(1);
		expect(init.stderr.toString()).toContain("doc-2 - Broken.md");
		expect(await read("backlog/config.yml")).toBe(config);
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);

		await Bun.write(file(broken), "---\nid: doc-2\ntitle: Fixed\ntags: [receipt]\n---\n");
		const docs = await cli("doc", "list", "--labels", "receipt", "--json");
		expect(docs.json().documents).toMatchObject([{ id: "doc-2", labels: ["receipt"] }]);
		expect(Bun.YAML.parse(await read("backlog/config.yml"))).toMatchObject({ backlog_data_version: "v2.0.2" });
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
	});

	it("leaves a conflicting completed ID and the upgrade marker untouched until the conflict is resolved", async () => {
		const archived = "backlog/archive/tasks/task-2 - Shipped.md";
		const existing = "backlog/completed/task-02 - Different.md";
		await Bun.write(file("backlog/config.yml"), config);
		await Bun.write(file(archived), finished);
		await Bun.write(file(existing), finished.replace("Shipped", "Different"));
		const result = await cli("task", "list").nothrow();
		expect(result.exitCode).toBe(1);
		expect(result.stderr.toString()).toContain("TASK-2");
		expect(await read(archived)).toBe(finished);
		expect(await read(existing)).toContain("Different");
		const doctor = await cli("doctor").nothrow();
		expect(doctor.stdout.toString()).toContain("Repair preview");
		expect(await read("backlog/config.yml")).toBe(config);
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
		await unlink(file(existing));
		const completed = await cli("task", "list", "--completed", "--json");
		expect(completed.json().tasks).toMatchObject([{ id: "TASK-2" }]);
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
	});

	it("keeps explicitly configured offline mounts alongside a legacy category", async () => {
		await Bun.write(file("backlog/config.yml"), `${config}projects: [Checkout, offline/, 'api\\']\n`);
		await Bun.write(
			file("backlog/tasks/task-1 - Receipt.md"),
			"---\nid: TASK-1\ntitle: Receipt\nstatus: Open\nproject: Checkout\n---\n",
		);
		await cli("--project", ".", "task", "list");
		const updated = Bun.YAML.parse(await read("backlog/config.yml"));
		expect(updated).toMatchObject({ projects: ["offline/", "api\\"], labels: ["Checkout"] });
	});

	it("rejects a move when the archive filename claims another completed ID", async () => {
		const archived = "backlog/archive/tasks/task-1 - Shipped.md";
		const existing = "backlog/completed/task-01 - First.md";
		await Bun.write(file("backlog/config.yml"), config);
		await Bun.write(file(archived), finished);
		await Bun.write(file(existing), finished.replace("TASK-2", "TASK-1"));
		const result = await cli("task", "list").nothrow();
		expect(result.exitCode).toBe(1);
		expect(result.stderr.toString()).toContain("TASK-1");
		expect(await read(archived)).toBe(finished);
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
	});

	it("does not mistake current agent instructions for an upgraded project", async () => {
		const edited = oldBlock.replace("1.57.4", CLI_AGENT_NUDGE_VERSION).replace("Old", "Team workflow");
		await Bun.write(file("AGENTS.md"), edited);
		await Bun.write(file("backlog/config.yml"), config);
		await Bun.write(file("backlog/archive/tasks/task-2 - Shipped.md"), finished);
		const completed = await cli("task", "list", "--completed", "--json");
		expect(completed.json().tasks).toMatchObject([{ id: "TASK-2" }]);
		expect(completed.stderr.toString()).toContain("config");
		expect(await read("AGENTS.md")).toBe(edited);
	});

	it("keeps configured children and never repeats a data upgrade when instructions change", async () => {
		const workspace = `${config}projects: [api, ./offline]\n`;
		await Bun.write(file("backlog/config.yml"), workspace);
		await Bun.write(file("api/backlog/config.yml"), "project_name: API\nfilesystem_only: true\n");
		const unversioned = oldBlock.replace(/<!-- backlog.md-instructions-version: .* -->\n/, "");
		await Bun.write(file("AGENTS.md"), unversioned);
		const doc = "backlog/docs/doc-1 - Guide.md";
		await Bun.write(file(doc), "---\nid: doc-1\ntitle: Guide\ntags: [api]\n---\n");
		await cli("--project", ".", "task", "list");
		expect(Bun.YAML.parse(await read("backlog/config.yml"))).toMatchObject({ projects: ["api", "./offline"] });
		expect(await read("AGENTS.md")).toContain(currentVersion);
		expect(await read(doc)).toContain("labels:");
		await cli("--project", ".", "config", "set", "defaultPort", "7001");
		expect(Bun.YAML.parse(await read("backlog/config.yml"))).toMatchObject({ backlog_data_version: "v2.0.2" });
		const archived = "backlog/archive/tasks/task-2 - Shipped.md";
		await Bun.write(file(archived), finished);
		await cli("--project", ".", "task", "list");
		expect(await read(archived)).toBe(finished);
		await Bun.write(file("AGENTS.md"), oldBlock);
		await cli("--project", ".", "task", "list");
		expect(await read(archived)).toBe(finished);
		expect(await read("AGENTS.md")).toBe(oldBlock);
	});
});
