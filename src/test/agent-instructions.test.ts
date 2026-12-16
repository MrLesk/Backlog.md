import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { refreshAgentInstructions } from "../agent-instructions.ts";
import { Core } from "../core/backlog.ts";
import { addAgentInstructions, CLI_AGENT_NUDGE, CLI_AGENT_NUDGE_VERSION } from "../index.ts";
import { createUniqueTestDir, initializeTestProject, isWindows, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;
const currentBlock = `<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->\n${CLI_AGENT_NUDGE}\n<!-- BACKLOG.MD GUIDELINES END -->`;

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

	it("points agents to the guide for Backlog work and the CLI for record changes", async () => {
		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();

		expect(agents).toMatch(/`backlog agent-instructions`.*Backlog work/i);
		expect(agents).toMatch(/`backlog <command> --help`.*CLI only/i);
		expect(agents).not.toContain("<CRITICAL_INSTRUCTION>");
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

	it("keeps CRLF line endings when it replaces or appends the block", async () => {
		const agentsPath = join(TEST_DIR, "AGENTS.md");
		const claudePath = join(TEST_DIR, "CLAUDE.md");
		const crlf = (text: string) => text.replaceAll("\n", "\r\n");
		await Bun.write(
			agentsPath,
			crlf("Header\n<!-- BACKLOG.MD GUIDELINES START -->\nOld\n<!-- BACKLOG.MD GUIDELINES END -->\nFooter\n"),
		);
		await Bun.write(claudePath, crlf("# Claude\n"));

		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md", "CLAUDE.md"]);

		expect(await Bun.file(agentsPath).text()).toBe(crlf(`Header\n${currentBlock}\nFooter\n`));
		expect(await Bun.file(claudePath).text()).toBe(crlf(`# Claude\n\n${currentBlock}\n`));
	});

	it("keeps each file's line endings when the bundled template has CRLF, as in a Windows build", async () => {
		await Bun.write(join(TEST_DIR, "AGENTS.md"), "# Agents\n");
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Claude\r\n");

		const script = join(import.meta.dir, "crlf-template-init.ts");
		const output = await $`${process.execPath} ${script}`.cwd(TEST_DIR).text();

		expect(JSON.parse(output)).toEqual([
			["updated", "updated"],
			["unchanged", "unchanged"],
		]);
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).text()).toBe(`# Agents\n\n${currentBlock}\n`);
		expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).text()).toBe(
			`# Claude\n\n${currentBlock}\n`.replaceAll("\n", "\r\n"),
		);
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

	it("writes and refreshes the embedded instruction version inside the guidelines block", async () => {
		const versionMarker = `<!-- backlog.md-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->`;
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

describe("1.x MCP instruction blocks", () => {
	// Backlog.md 1.16 to 1.57 wrote this block for its MCP server. Releases before 1.48 wrote no version line.
	const mcpBlock = (versionLine = "<!-- backlog.md-instructions-version: 1.57.4 -->\n") =>
		`<!-- BACKLOG.MD MCP GUIDELINES START -->\n${versionLine}Read backlog://workflow/overview first.\n<!-- BACKLOG.MD MCP GUIDELINES END -->`;
	const header = "# Project\n\n";
	const footer = "\n<!-- groma:start -->\nKeep this\n<!-- groma:end -->\n";

	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-agent-instructions-mcp");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("refresh replaces the MCP block in place and keeps each file's line endings", async () => {
		const agentsPath = join(TEST_DIR, "AGENTS.md");
		const claudePath = join(TEST_DIR, "CLAUDE.md");
		await Bun.write(agentsPath, `${header}${mcpBlock()}${footer}`);
		await Bun.write(claudePath, `${header}${mcpBlock("")}${footer}`.replaceAll("\n", "\r\n"));
		const expected = `${header}${currentBlock}${footer}`;
		const readFiles = async () => [await Bun.file(agentsPath).text(), await Bun.file(claudePath).text()];

		await refreshAgentInstructions(TEST_DIR);
		expect(await readFiles()).toEqual([expected, expected.replaceAll("\n", "\r\n")]);

		await refreshAgentInstructions(TEST_DIR);
		expect(await readFiles()).toEqual([expected, expected.replaceAll("\n", "\r\n")]);
	});

	it("init replaces the MCP block in place and reports the file as updated once", async () => {
		const agentsPath = join(TEST_DIR, "AGENTS.md");
		// The quoted start marker has no end marker of its own. Init must not cut from it to the new block.
		const quotingHeader =
			"# Project\n\nDo not edit the text after <!-- BACKLOG.MD GUIDELINES START --> by hand.\n\nKeep this paragraph.\n\n";
		await Bun.write(agentsPath, `${quotingHeader}${mcpBlock()}${footer}`);

		const first = await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const second = await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);

		expect(first.map((result) => result.action)).toEqual(["updated"]);
		expect(second.map((result) => result.action)).toEqual(["unchanged"]);
		expect(await Bun.file(agentsPath).text()).toBe(`${quotingHeader}${currentBlock}${footer}`);
	});

	it("keeps the Backlog block and removes the MCP block when a file holds both", async () => {
		const agentsPath = join(TEST_DIR, "AGENTS.md");
		// Earlier 2.0 builds ran init on an MCP project this way: they appended their block below the MCP block.
		const both = `${header}${mcpBlock()}\n\n${currentBlock}\n`;
		const expected = `${header}\n${currentBlock}\n`;

		await Bun.write(agentsPath, both);
		await refreshAgentInstructions(TEST_DIR);
		expect(await Bun.file(agentsPath).text()).toBe(expected);

		await Bun.write(agentsPath, both);
		const results = await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		expect(results.map((result) => result.action)).toEqual(["updated"]);
		expect(await Bun.file(agentsPath).text()).toBe(expected);
	});

	it("leaves an MCP start marker without its own end marker and quoted marker names alone", async () => {
		const claudePath = join(TEST_DIR, "CLAUDE.md");
		// The complete MCP block after the dangling start marker is deliberately kept too: Backlog cannot tell
		// where the dangling block ends, so it changes nothing from that marker on, like the refresh does for Backlog blocks.
		const content = [
			"Quote <!-- BACKLOG.MD MCP GUIDELINES START --> and <!-- BACKLOG.MD MCP GUIDELINES END --> in a sentence.",
			"<!-- BACKLOG.MD MCP GUIDELINES START -->",
			"Hand-written notes",
			mcpBlock(),
			"",
		].join("\n");
		await Bun.write(claudePath, content);

		await refreshAgentInstructions(TEST_DIR);
		expect(await Bun.file(claudePath).text()).toBe(content);
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).exists()).toBe(false);

		await addAgentInstructions(TEST_DIR, undefined, ["CLAUDE.md"]);
		expect(await Bun.file(claudePath).text()).toBe(`${content}\n${currentBlock}\n`);
	});
});

describe("GEMINI.md and .github/copilot-instructions.md", () => {
	// Backlog.md 1.x could write its CLI block into either file, and its MCP block into GEMINI.md.
	const cliBlock =
		"<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: 1.57.4 -->\nRun backlog instructions overview.\n<!-- BACKLOG.MD GUIDELINES END -->";
	const mcpBlock =
		"<!-- BACKLOG.MD MCP GUIDELINES START -->\n<!-- backlog.md-instructions-version: 1.57.4 -->\nRead backlog://workflow/overview first.\n<!-- BACKLOG.MD MCP GUIDELINES END -->";
	const header = "# Team notes\n\n";
	const footer = "\nKeep this paragraph.\n";
	let gemini: string;
	let copilot: string;

	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-agent-instructions-update-only");
		await mkdir(TEST_DIR, { recursive: true });
		gemini = join(TEST_DIR, "GEMINI.md");
		copilot = join(TEST_DIR, ".github", "copilot-instructions.md");
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("refresh brings an existing 1.x CLI or MCP block current in place, once", async () => {
		await Bun.write(gemini, `${header}${mcpBlock}${footer}`);
		await Bun.write(copilot, `${header}${cliBlock}${footer}`.replaceAll("\n", "\r\n"));
		const expected = `${header}${currentBlock}${footer}`;

		expect(await refreshAgentInstructions(TEST_DIR)).toEqual({ updated: [gemini, copilot], failed: [] });
		expect(await Bun.file(gemini).text()).toBe(expected);
		expect(await Bun.file(copilot).text()).toBe(expected.replaceAll("\n", "\r\n"));

		expect(await refreshAgentInstructions(TEST_DIR)).toEqual({ updated: [], failed: [] });
	});

	it("refresh and init never create either file or add a block to one that has none", async () => {
		await Bun.write(gemini, "# Gemini notes\n");

		expect(await refreshAgentInstructions(TEST_DIR)).toEqual({ updated: [], failed: [] });
		const results = await addAgentInstructions(TEST_DIR);

		expect(results.map((result) => result.fileName)).toEqual(["AGENTS.md"]);
		expect(await Bun.file(gemini).text()).toBe("# Gemini notes\n");
		expect(await Bun.file(copilot).exists()).toBe(false);
	});
});

describe("refreshAgentInstructions", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-agent-instructions-refresh");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("replaces only older or unversioned Backlog sections and returns the files it updated", async () => {
		const agents = join(TEST_DIR, "AGENTS.md");
		const claude = join(TEST_DIR, "CLAUDE.md");
		const block = (version: string) =>
			`<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: ${version} -->\nOld\n<!-- BACKLOG.MD GUIDELINES END -->`;
		const header =
			"Keep <!-- BACKLOG.MD GUIDELINES START --> and <!-- BACKLOG.MD GUIDELINES END -->.\n" +
			"<!-- groma:start -->\nKeep this\n<!-- groma:end -->\n";
		await Bun.write(agents, `${header}${block("0.0.1")}\nFooter`);
		await Bun.write(claude, block("999.0.0"));

		expect(await refreshAgentInstructions(TEST_DIR)).toEqual({ updated: [agents], failed: [] });
		expect(await Bun.file(agents).text()).toBe(`${header}${currentBlock}\nFooter`);
		expect(await Bun.file(claude).text()).toBe(block("999.0.0"));

		const current = currentBlock.replace(CLI_AGENT_NUDGE, "Locally edited");
		await Bun.write(agents, current);
		await Bun.write(claude, "<!-- BACKLOG.MD GUIDELINES START -->\nLegacy\n<!-- BACKLOG.MD GUIDELINES END -->");

		expect(await refreshAgentInstructions(TEST_DIR)).toEqual({ updated: [claude], failed: [] });
		expect(await Bun.file(agents).text()).toBe(current);
		expect(await Bun.file(claude).text()).toBe(currentBlock);
	});

	it("never adds a section or creates AGENTS.md, so removing the section opts out", async () => {
		const claude = join(TEST_DIR, "CLAUDE.md");
		await Bun.write(claude, "# Claude\n");

		expect(await refreshAgentInstructions(TEST_DIR)).toEqual({ updated: [], failed: [] });
		expect(await Bun.file(claude).text()).toBe("# Claude\n");
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).exists()).toBe(false);
	});
});
