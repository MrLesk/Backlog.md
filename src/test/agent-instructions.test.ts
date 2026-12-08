import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { addAgentInstructions, CLI_AGENT_NUDGE } from "../index.ts";
import { createUniqueTestDir, initializeTestProject, isWindows, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;

describe("addAgentInstructions", () => {
	const itIfSymlinks = isWindows() ? it.skip : it;
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-agent-instructions");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("creates only AGENTS.md when neither AGENTS.md nor CLAUDE.md exists", async () => {
		const results = await addAgentInstructions(TEST_DIR);

		expect(results).toEqual([
			{
				action: "created",
				fileName: "AGENTS.md",
				filePath: join(TEST_DIR, "AGENTS.md"),
			},
		]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
		expect(agents).toContain("<!-- BACKLOG.MD GUIDELINES START -->");
		expect(agents).toContain("<!-- BACKLOG.MD GUIDELINES END -->");
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).exists()).toBe(false);
		expect(await Bun.file(join(TEST_DIR, "GEMINI.md")).exists()).toBe(false);
		expect(await Bun.file(join(TEST_DIR, ".github/copilot-instructions.md")).exists()).toBe(false);
	});

	it("updates only AGENTS.md when only AGENTS.md exists", async () => {
		await Bun.write(join(TEST_DIR, "AGENTS.md"), "Existing\n");
		const results = await addAgentInstructions(TEST_DIR);

		expect(results.map((result) => [result.fileName, result.action])).toEqual([["AGENTS.md", "updated"]]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
		expect(agents.startsWith("Existing\n")).toBe(true);
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).exists()).toBe(false);
	});

	it("creates AGENTS.md and appends to CLAUDE.md when only CLAUDE.md exists", async () => {
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Claude instructions\n");
		const results = await addAgentInstructions(TEST_DIR);

		expect(results.map((result) => [result.fileName, result.action])).toEqual([
			["AGENTS.md", "created"],
			["CLAUDE.md", "updated"],
		]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
		const claude = await Bun.file(join(TEST_DIR, "CLAUDE.md")).text();
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(claude.startsWith("# Claude instructions\n")).toBe(true);
		expect(claude).toContain(CLI_AGENT_NUDGE);
	});

	it("appends to both AGENTS.md and CLAUDE.md when both exist", async () => {
		await Bun.write(join(TEST_DIR, "AGENTS.md"), "# Agents\n");
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Claude\n");
		const results = await addAgentInstructions(TEST_DIR);

		expect(results.map((result) => [result.fileName, result.action])).toEqual([
			["AGENTS.md", "updated"],
			["CLAUDE.md", "updated"],
		]);
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).text()).toContain(CLI_AGENT_NUDGE);
		expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).text()).toContain(CLI_AGENT_NUDGE);
	});

	it("auto-commit preserves unrelated staged work (BACK-563)", async () => {
		await $`git init`.cwd(TEST_DIR).quiet();

		const core = new Core(TEST_DIR);
		await initializeTestProject(core, "Agent Instructions Scope", true);
		await Bun.write(join(TEST_DIR, "UNRELATED.txt"), "baseline\n");
		await $`git add UNRELATED.txt`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Add unrelated file"`.cwd(TEST_DIR).quiet();
		await Bun.write(join(TEST_DIR, "UNRELATED.txt"), "peer edit\n");
		await $`git add UNRELATED.txt`.cwd(TEST_DIR).quiet();

		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Team Claude notes\n");
		await addAgentInstructions(TEST_DIR, core.gitOps, ["CLAUDE.md"], true);

		const committed = await $`git show --name-only --pretty=format:`.cwd(TEST_DIR).text();
		expect(committed).toContain("CLAUDE.md");
		expect(committed).not.toContain("UNRELATED.txt");
		expect(await $`git diff --cached --name-only`.cwd(TEST_DIR).text()).toContain("UNRELATED.txt");
	});

	itIfSymlinks("auto-commits instruction files in each resolved repository", async () => {
		const externalRepo = createUniqueTestDir("test-agent-instructions-external");
		try {
			await mkdir(externalRepo, { recursive: true });
			for (const repo of [TEST_DIR, externalRepo]) {
				await $`git init -b main`.cwd(repo).quiet();
				await Bun.write(join(repo, "README.md"), "baseline\n");
				await $`git add README.md`.cwd(repo).quiet();
				await $`git commit -m baseline`.cwd(repo).quiet();
			}
			await Bun.write(join(externalRepo, "CLAUDE.md"), "# Shared Claude\n");
			await $`git add CLAUDE.md`.cwd(externalRepo).quiet();
			await $`git commit -m "Add shared Claude"`.cwd(externalRepo).quiet();
			await symlink(join(externalRepo, "CLAUDE.md"), join(TEST_DIR, "CLAUDE.md"));
			await $`git add CLAUDE.md`.cwd(TEST_DIR).quiet();
			await $`git commit -m "Add instruction symlink"`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await addAgentInstructions(TEST_DIR, core.gitOps, ["AGENTS.md", "CLAUDE.md"], true);

			expect(await $`git show --name-only --pretty=format:`.cwd(TEST_DIR).text()).toContain("AGENTS.md");
			expect(await $`git show --name-only --pretty=format:`.cwd(externalRepo).text()).toContain("CLAUDE.md");
			expect((await $`git status --short`.cwd(TEST_DIR).text()).trim()).toBe("");
			expect((await $`git status --short`.cwd(externalRepo).text()).trim()).toBe("");
		} finally {
			await safeCleanup(externalRepo);
		}
	});

	it("generated CLI nudge references backlog agent-instructions and phase-specific workflow guides", async () => {
		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();

		expect(agents).toContain("run `backlog agent-instructions` before answering or taking action");
		expect(agents).toContain("read the matching detailed guide before lifecycle actions:");
		expect(agents).toContain(
			"`backlog agent-instructions task-execution` before planning, changing status or assignee, adding a plan or implementation notes, or implementing task work",
		);
		expect(agents).toContain(
			"`backlog agent-instructions task-finalization` before checking acceptance criteria, writing final summaries, or moving tasks to terminal statuses",
		);
	});

	it("reports unchanged guideline files when the selected block already exists", async () => {
		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const results = await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);

		expect(results).toEqual([
			{
				action: "unchanged",
				fileName: "AGENTS.md",
				filePath: join(TEST_DIR, "AGENTS.md"),
			},
		]);
	});

	it("replaces stale generated CLI guideline blocks", async () => {
		const agentsPath = join(TEST_DIR, "AGENTS.md");
		await Bun.write(
			agentsPath,
			[
				"Existing header",
				"<!-- BACKLOG.MD GUIDELINES START -->",
				"Old generated Backlog guidance",
				"<!-- BACKLOG.MD GUIDELINES END -->",
				"Existing footer",
				"",
			].join("\n"),
		);

		const results = await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const agents = await Bun.file(agentsPath).text();

		expect(results).toEqual([
			{
				action: "updated",
				fileName: "AGENTS.md",
				filePath: agentsPath,
			},
		]);
		expect(agents).toContain("Existing header");
		expect(agents).toContain("Existing footer");
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(agents).not.toContain("Old generated Backlog guidance");
		expect((agents.match(/<!-- BACKLOG\.MD GUIDELINES START -->/g) || []).length).toBe(1);
	});

	it("preserves existing content and adds Backlog.md content only once", async () => {
		const existingContent = "# My Existing Claude Instructions\n\nThis is my custom content.\n";
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), existingContent);

		await addAgentInstructions(TEST_DIR, undefined, ["CLAUDE.md"]);
		const firstRun = await Bun.file(join(TEST_DIR, "CLAUDE.md")).text();

		await addAgentInstructions(TEST_DIR, undefined, ["CLAUDE.md"]);
		const secondRun = await Bun.file(join(TEST_DIR, "CLAUDE.md")).text();

		expect(firstRun).toBe(secondRun);
		expect(firstRun).toContain(existingContent);
		expect((firstRun.match(/<!-- BACKLOG\.MD GUIDELINES START -->/g) || []).length).toBe(1);
		expect((firstRun.match(/<!-- BACKLOG\.MD GUIDELINES END -->/g) || []).length).toBe(1);
	});

	it("writes and refreshes a version marker matching package.json inside the guidelines block (BACK-267)", async () => {
		const { version } = await Bun.file(join(__dirname, "../../package.json")).json();
		const versionMarker = `<!-- backlog.md-instructions-version: ${version} -->`;
		const agentsPath = join(TEST_DIR, "AGENTS.md");

		await addAgentInstructions(TEST_DIR);
		const initial = await Bun.file(agentsPath).text();
		expect(initial).toContain(versionMarker);
		expect(initial.indexOf(versionMarker)).toBeGreaterThan(initial.indexOf("<!-- BACKLOG.MD GUIDELINES START -->"));
		expect(initial.indexOf(versionMarker)).toBeLessThan(initial.indexOf("<!-- BACKLOG.MD GUIDELINES END -->"));

		await Bun.write(
			agentsPath,
			[
				"Existing header",
				"<!-- BACKLOG.MD GUIDELINES START -->",
				"<!-- backlog.md-instructions-version: 0.0.1 -->",
				"Old generated Backlog guidance",
				"<!-- BACKLOG.MD GUIDELINES END -->",
				"",
			].join("\n"),
		);

		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const refreshed = await Bun.file(agentsPath).text();
		expect(refreshed).not.toContain("backlog.md-instructions-version: 0.0.1");
		expect(refreshed).toContain(versionMarker);
		expect(refreshed).toContain("Existing header");
	});
});
