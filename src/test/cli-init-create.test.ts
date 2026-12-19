import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { chmod, mkdir, stat, writeFile } from "node:fs/promises";
import { join, parse } from "node:path";
import { $ } from "bun";
import { CLI_AGENT_NUDGE, CLI_AGENT_NUDGE_VERSION, Core } from "../index.ts";
import { BACKLOG_CWD_ENV } from "../utils/runtime-cwd.ts";
import { LOCAL_TASK_LOOKUP_HINT } from "../utils/task-path.ts";
import { getTestCliPath } from "./test-cli.ts";
import {
	createUniqueTestDir,
	HAS_PSEUDO_TERMINAL,
	initializeTestProject,
	runCliInPseudoTerminal,
	safeCleanup,
} from "./test-utils.ts";

let TEST_DIR: string;
const CLI_PATH = getTestCliPath();

describe("CLI Integration", () => {
	// Every CLI subprocess below inherits this process's environment. A BACKLOG_CWD exported in
	// the developer's shell would otherwise pin them to a real board outside the test directory,
	// so it is removed here and restored afterwards; tests that need it set it explicitly.
	let originalBacklogCwd: string | undefined;

	beforeAll(() => {
		originalBacklogCwd = process.env[BACKLOG_CWD_ENV];
		delete process.env[BACKLOG_CWD_ENV];
	});

	afterAll(() => {
		if (originalBacklogCwd === undefined) {
			delete process.env[BACKLOG_CWD_ENV];
		} else {
			process.env[BACKLOG_CWD_ENV] = originalBacklogCwd;
		}
	});

	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	describe("backlog init command", () => {
		it("should create all required directories", async () => {
			// Set up a git repository
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "Directory Test");

			// Check all expected directories exist
			const expectedDirs = [
				"backlog",
				"backlog/tasks",
				"backlog/drafts",
				"backlog/archive",
				"backlog/archive/tasks",
				"backlog/archive/drafts",
				"backlog/archive/milestones",
				"backlog/milestones",
				"backlog/docs",
				"backlog/decisions",
			];

			for (const dir of expectedDirs) {
				try {
					const stats = await stat(join(TEST_DIR, dir));
					expect(stats.isDirectory()).toBe(true);
				} catch {
					// If stat fails, directory doesn't exist
					expect(false).toBe(true);
				}
			}
		});

		it("should handle project names with special characters", async () => {
			// Set up a git repository
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const specialProjectName = "My-Project_2024 (v1.0)";
			await initializeTestProject(core, specialProjectName);

			const config = await core.filesystem.loadConfig();
			expect(config?.projectName).toBe(specialProjectName);
		});

		it("should print minimal summary when advanced settings are skipped", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const output = await $`bun ${CLI_PATH} init SummaryProj --defaults`.cwd(TEST_DIR).text();

			expect(output).toContain("Initialization Summary");
			expect(output).toContain("Project Name: SummaryProj");
			expect(output).toContain("Agent instructions: AGENTS.md");
			expect(output).toContain("Advanced settings: unchanged");
			expect(output).not.toContain("Remote operations:");
			expect(output).not.toContain("Zero-padded IDs:");
		});

		it.skipIf(!HAS_PSEUDO_TERMINAL)(
			"offers the folder name at the name prompt, and the existing name when init runs again",
			async () => {
				const projectDir = join(TEST_DIR, "my-shop");
				await mkdir(projectDir);
				await $`git init -b main`.cwd(projectDir).quiet();

				const firstRun = await runCliInPseudoTerminal(CLI_PATH, ["init", "--defaults"], projectDir, {
					question: "Project name (default: my-shop):",
					keys: "\r",
				});
				expect(firstRun.timedOut, firstRun.output).toBe(false);
				expect(firstRun.exitCode, firstRun.output).toBe(0);
				expect((await new Core(projectDir).filesystem.loadConfig())?.projectName).toBe("my-shop");

				await $`bun ${CLI_PATH} config set projectName "Corner Shop"`.cwd(projectDir).quiet();
				const secondRun = await runCliInPseudoTerminal(CLI_PATH, ["init", "--defaults"], projectDir, {
					question: "Project name (default: Corner Shop):",
					keys: "\r",
				});
				expect(secondRun.timedOut, secondRun.output).toBe(false);
				expect(secondRun.exitCode, secondRun.output).toBe(0);
				expect((await new Core(projectDir).filesystem.loadConfig())?.projectName).toBe("Corner Shop");
			},
			30_000,
		);

		it("creates only AGENTS.md by default when neither AGENTS.md nor CLAUDE.md exists", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const output = await $`bun ${CLI_PATH} init DefaultCliProj --defaults`.cwd(TEST_DIR).text();

			expect(output).toContain("Agent instructions: AGENTS.md");
			expect(output).toContain("Created: AGENTS.md");
			expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).exists()).toBe(false);
			const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
			expect(agents).toContain(CLI_AGENT_NUDGE);
			expect(agents).toContain("`backlog agent-instructions`");
			expect(agents).toContain("`backlog <command> --help`");
			expect(agents).not.toContain("<CRITICAL_INSTRUCTION>");
		});

		it("updates existing AGENTS.md without touching Cursor user rules or creating CLAUDE.md", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();
			await Bun.write(join(TEST_DIR, "AGENTS.md"), "Existing team instructions\n");
			await mkdir(join(TEST_DIR, ".cursor", "rules"), { recursive: true });
			const userRulePath = join(TEST_DIR, ".cursor", "rules", "team-owned.mdc");
			await Bun.write(userRulePath, "User-managed Cursor rule\n");

			const firstOutput = await $`bun ${CLI_PATH} init CursorProj --defaults`.cwd(TEST_DIR).text();
			const secondOutput = await $`bun ${CLI_PATH} init CursorProj --defaults`.cwd(TEST_DIR).text();

			const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
			expect(firstOutput).toContain("Agent instructions: AGENTS.md");
			expect(firstOutput).toContain("Updated: AGENTS.md");
			expect(secondOutput).toContain("Unchanged: AGENTS.md");
			expect(agents).toContain("Existing team instructions");
			expect(agents).toContain(CLI_AGENT_NUDGE);
			expect((agents.match(/<!-- BACKLOG\.MD GUIDELINES START -->/g) || []).length).toBe(1);
			expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).exists()).toBe(false);
			expect(await Bun.file(userRulePath).text()).toBe("User-managed Cursor rule\n");
		});

		it("creates AGENTS.md and updates CLAUDE.md when CLAUDE.md already exists", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();
			await Bun.write(join(TEST_DIR, "CLAUDE.md"), "Existing Claude instructions\n");

			const output = await $`bun ${CLI_PATH} init ClaudeProj --defaults`.cwd(TEST_DIR).text();

			expect(output).toContain("Agent instructions: AGENTS.md, CLAUDE.md");
			expect(output).toContain("Created: AGENTS.md");
			expect(output).toContain("Updated: CLAUDE.md");
			const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
			const claude = await Bun.file(join(TEST_DIR, "CLAUDE.md")).text();
			expect(agents).toContain(CLI_AGENT_NUDGE);
			expect(claude).toContain("Existing Claude instructions");
			expect(claude).toContain(CLI_AGENT_NUDGE);
		});

		describe("a 1.x block in GEMINI.md, with auto_commit on", () => {
			const olderBlock =
				"<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: 1.57.4 -->\nOld\n<!-- BACKLOG.MD GUIDELINES END -->";
			const olderGemini = `# Gemini notes\n\n${olderBlock}\n`;
			let gemini: string;

			// A project set up by 1.x, where init runs again: AGENTS.md and GEMINI.md hold the older block.
			beforeEach(async () => {
				gemini = join(TEST_DIR, "GEMINI.md");
				await $`git init -b main`.cwd(TEST_DIR).quiet();
				await $`bun ${CLI_PATH} init GeminiProj --defaults`.cwd(TEST_DIR).quiet();
				await $`bun ${CLI_PATH} config set autoCommit true`.cwd(TEST_DIR).quiet();
				await Bun.write(join(TEST_DIR, "AGENTS.md"), `${olderBlock}\n`);
				await Bun.write(gemini, olderGemini);
			});

			const commitAll = async () => {
				await $`git add -A`.cwd(TEST_DIR).quiet();
				await $`git commit -m "1.x project"`.cwd(TEST_DIR).quiet();
			};
			const lastCommitFiles = async () =>
				(await $`git show --name-only --pretty=format: HEAD`.cwd(TEST_DIR).text()).trim();

			it("brings it current and names it, but leaves the file out of the commit", async () => {
				// People often keep personal agent files out of git. Init must not try to commit one.
				await Bun.write(join(TEST_DIR, ".gitignore"), "GEMINI.md\n");
				await commitAll();

				const firstOutput = await $`bun ${CLI_PATH} init GeminiProj --defaults`.cwd(TEST_DIR).text();
				const secondOutput = await $`bun ${CLI_PATH} init GeminiProj --defaults`.cwd(TEST_DIR).text();

				expect(firstOutput).toContain("Updated: AGENTS.md, GEMINI.md");
				expect(await lastCommitFiles()).toBe("AGENTS.md");
				expect(secondOutput).toContain("Unchanged: AGENTS.md");
				expect(secondOutput).not.toContain("GEMINI.md");
				const geminiText = await Bun.file(gemini).text();
				expect(geminiText.startsWith("# Gemini notes\n\n<!-- BACKLOG.MD GUIDELINES START -->")).toBe(true);
				expect(geminiText).toContain(`<!-- backlog.md-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->`);
				expect(geminiText).toContain(CLI_AGENT_NUDGE);
			});

			it("warns when it cannot write the file and still finishes init", async () => {
				await commitAll();
				await chmod(gemini, 0o444);
				let result: { exitCode: number; stdout: Buffer; stderr: Buffer };
				try {
					result = await $`bun ${CLI_PATH} init GeminiProj --defaults`.cwd(TEST_DIR).quiet().nothrow();
				} finally {
					await chmod(gemini, 0o644);
				}

				expect(result.exitCode).toBe(0);
				expect(result.stderr.toString()).toContain("Could not update Backlog instructions in GEMINI.md: ");
				expect(result.stdout.toString()).toContain("Updated: AGENTS.md");
				expect(await lastCommitFiles()).toBe("AGENTS.md");
				expect(await Bun.file(gemini).text()).toBe(olderGemini);
			});
		});

		it("documents reserved task prefixes and zero-prompt agent file writes in init help", async () => {
			const help = await $`bun ${CLI_PATH} init --help`.cwd(TEST_DIR).text();

			expect(help).toContain("--task-prefix");
			expect(help).toContain("draft, doc, and decision are reserved");
			expect(help).toContain("AGENTS.md (plus CLAUDE.md when already present)");
			expect(help).not.toContain("Input schema:");
			expect(help).not.toContain("--integration-mode");
			expect(help).not.toContain("--agent-instructions");
		});

		it("should support non-interactive .backlog selection via --backlog-dir", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const output = await $`bun ${CLI_PATH} init HiddenProj --defaults --backlog-dir .backlog`.cwd(TEST_DIR).text();

			expect(output).toContain("Backlog directory: .backlog");
			expect(await Bun.file(join(TEST_DIR, ".backlog", "config.yml")).exists()).toBe(true);
			expect(await Bun.file(join(TEST_DIR, "backlog", "config.yml")).exists()).toBe(false);
		});

		it("should store custom non-interactive backlog dir in root backlog.config.yml", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const output = await $`bun ${CLI_PATH} init CustomProj --defaults --backlog-dir planning/backlog-data`
				.cwd(TEST_DIR)
				.text();

			expect(output).toContain("Backlog directory: planning/backlog-data");
			expect(output).toContain("Config location: backlog.config.yml");
			expect(await Bun.file(join(TEST_DIR, "backlog.config.yml")).exists()).toBe(true);
			const rootConfig = await Bun.file(join(TEST_DIR, "backlog.config.yml")).text();
			expect(rootConfig).toContain('backlog_directory: "planning/backlog-data"');
		});

		it("should reject invalid --backlog-dir values", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const result = await $`bun ${CLI_PATH} init InvalidDirProj --defaults --backlog-dir ../outside`
				.cwd(TEST_DIR)
				.nothrow();
			const output = result.stdout.toString() + result.stderr.toString();
			expect(result.exitCode).toBe(1);
			expect(output).toContain("Invalid --backlog-dir value");
		});

		it("should reject --backlog-dir during re-initialization", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			await $`bun ${CLI_PATH} init ReinitProj --defaults`.cwd(TEST_DIR).quiet();

			const result = await $`bun ${CLI_PATH} init ReinitProj --defaults --backlog-dir .backlog`.cwd(TEST_DIR).nothrow();
			const output = result.stdout.toString() + result.stderr.toString();
			expect(result.exitCode).toBe(1);
			expect(output).toContain("fixed after initialization");
		});

		describe("BACKLOG_CWD", () => {
			async function createSiblingRepos(): Promise<{ pinnedDir: string; processDir: string }> {
				const pinnedDir = join(TEST_DIR, "pinned");
				const processDir = join(TEST_DIR, "process-dir");
				await mkdir(pinnedDir, { recursive: true });
				await mkdir(processDir, { recursive: true });
				await $`git init -b main`.cwd(pinnedDir).quiet();
				await $`git init -b main`.cwd(processDir).quiet();
				return { pinnedDir, processDir };
			}

			it("initializes the pinned directory and leaves the process directory untouched", async () => {
				const { pinnedDir, processDir } = await createSiblingRepos();

				const output = await $`bun ${CLI_PATH} init PinnedProj --defaults`
					.cwd(processDir)
					.env({ ...process.env, [BACKLOG_CWD_ENV]: pinnedDir })
					.text();

				expect(output).toContain("Initialized backlog project: PinnedProj");
				expect(await Bun.file(join(pinnedDir, "backlog", "config.yml")).exists()).toBe(true);
				expect(await Bun.file(join(pinnedDir, "AGENTS.md")).exists()).toBe(true);
				expect(await Bun.file(join(processDir, "backlog", "config.yml")).exists()).toBe(false);
				expect(await Bun.file(join(processDir, "AGENTS.md")).exists()).toBe(false);
			});

			it("initializes the process directory when the override is absent", async () => {
				const { pinnedDir, processDir } = await createSiblingRepos();

				const output = await $`bun ${CLI_PATH} init ProcessProj --defaults`.cwd(processDir).text();

				expect(output).toContain("Initialized backlog project: ProcessProj");
				expect(await Bun.file(join(processDir, "backlog", "config.yml")).exists()).toBe(true);
				expect(await Bun.file(join(processDir, "AGENTS.md")).exists()).toBe(true);
				expect(await Bun.file(join(pinnedDir, "backlog", "config.yml")).exists()).toBe(false);
			});

			it("fails without initializing anything when the override points at a missing directory", async () => {
				const { processDir } = await createSiblingRepos();
				const missingDir = join(TEST_DIR, "missing");

				const result = await $`bun ${CLI_PATH} init MissingProj --defaults`
					.cwd(processDir)
					.env({ ...process.env, [BACKLOG_CWD_ENV]: missingDir })
					.nothrow();
				const output = result.stdout.toString() + result.stderr.toString();

				expect(result.exitCode).toBe(1);
				expect(output).toContain(`Invalid directory from ${BACKLOG_CWD_ENV}`);
				expect(await Bun.file(join(processDir, "backlog", "config.yml")).exists()).toBe(false);
			});
		});

		for (const reservedPrefix of ["draft", "DRAFT", "doc", "Doc", "decision", "DECISION"]) {
			it(`should reject reserved --task-prefix value ${reservedPrefix}`, async () => {
				await $`git init -b main`.cwd(TEST_DIR).quiet();

				const result = await $`bun ${CLI_PATH} init ReservedPrefixProj --defaults --task-prefix ${reservedPrefix}`
					.cwd(TEST_DIR)
					.nothrow();
				const output = result.stdout.toString() + result.stderr.toString();

				expect(result.exitCode).toBe(1);
				expect(output).toContain("is reserved for drafts, docs, or decisions");
				expect(await Bun.file(join(TEST_DIR, "backlog", "config.yml")).exists()).toBe(false);
			});
		}

		it("should reject a padded --task-prefix instead of persisting the padding", async () => {
			// init writes --task-prefix into task_prefix verbatim, so accepting " JIRA " produced
			// a config of task_prefix: " JIRA " and task files named ' jira -jira -1 - Title.md'.
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const result = await $`bun ${CLI_PATH} init PaddedPrefixProj --defaults --task-prefix ${" JIRA "}`
				.cwd(TEST_DIR)
				.nothrow();
			const output = result.stdout.toString() + result.stderr.toString();

			expect(result.exitCode).toBe(1);
			expect(output).toContain("Task prefix must contain only letters (a-z, A-Z).");
			expect(await Bun.file(join(TEST_DIR, "backlog", "config.yml")).exists()).toBe(false);
		});
	});

	it("upgrades 1.x once and keeps later text commands quiet", async () => {
		await $`bun ${CLI_PATH} init Shop --defaults --no-git`.cwd(TEST_DIR).quiet();
		const olderInstructions =
			"<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: 0.0.1 -->\nOld\n<!-- BACKLOG.MD GUIDELINES END -->";
		const instructionFiles = [join(TEST_DIR, "AGENTS.md"), join(TEST_DIR, "CLAUDE.md")];
		for (const file of instructionFiles) await Bun.write(file, olderInstructions);
		const nested = join(TEST_DIR, "src");
		await mkdir(nested);

		const first = await $`bun ${CLI_PATH} agent-instructions`.cwd(nested).quiet();
		expect(first.stderr.toString()).toContain("Updated Backlog instructions");
		expect(first.stdout.toString()).not.toContain("Updated Backlog instructions");
		for (const file of instructionFiles) expect(await Bun.file(file).text()).toContain(CLI_AGENT_NUDGE);
		// The current AGENTS.md is the upgrade marker. A stale secondary file alone does not retrigger it.
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
		const claude = join(TEST_DIR, "CLAUDE.md");
		await Bun.write(claude, olderInstructions);
		const runs: Array<[string, string[]]> = [
			[nested, ["agent-instructions"]],
			[TEST_DIR, ["--plain"]],
			[TEST_DIR, ["task", "list", "--plain"]],
		];
		for (const [cwd, args] of runs) {
			const result = await $`bun ${[CLI_PATH, ...args]}`.cwd(cwd).quiet();
			expect([args.join(" "), result.stderr.toString()]).toEqual([args.join(" "), ""]);
		}
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).text()).toBe(agents);
		expect(await Bun.file(claude).text()).toBe(olderInstructions);
	});

	describe("backlog mcp", () => {
		const notice = [
			"The Backlog.md MCP server is no longer supported. Agents now use the backlog CLI: run backlog agent-instructions.",
			"Remove the Backlog.md MCP server entry from your agent client.",
		];
		// The block Backlog.md 1.x wrote into AGENTS.md or CLAUDE.md for a project set up for its MCP server.
		const mcpBlock =
			"<!-- BACKLOG.MD MCP GUIDELINES START -->\n<!-- backlog.md-instructions-version: 1.57.4 -->\nRead backlog://workflow/overview first.\n<!-- BACKLOG.MD MCP GUIDELINES END -->\n";
		const currentBlock = `<!-- BACKLOG.MD GUIDELINES START -->\n<!-- backlog.md-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->\n${CLI_AGENT_NUDGE}\n<!-- BACKLOG.MD GUIDELINES END -->\n`;

		/** Starts `backlog mcp start` as a 1.x MCP client did: in the client's folder, with its arguments and environment. */
		const startMcp = (cwd: string, args: string[] = [], env: Record<string, string> = {}) =>
			$`bun ${[CLI_PATH, "mcp", "start", ...args]}`
				.cwd(cwd)
				.env({ ...process.env, ...env })
				.nothrow()
				.quiet();

		/**
		 * Every `backlog mcp` call exits with 1 and prints nothing on standard output, which an MCP client reads as
		 * protocol messages. Standard error holds the removal notice, then `refreshLines`.
		 */
		const expectMcpAnswer = (
			result: { exitCode: number; stdout: Buffer; stderr: Buffer },
			refreshLines: string[] = [],
		) => {
			const expectedStderr = [...notice, ...refreshLines].map((line) => `${line}\n`).join("");
			expect(result.exitCode).toBe(1);
			expect(result.stdout.toString()).toBe("");
			expect(result.stderr.toString()).toBe(expectedStderr);
		};

		it("answers every call with the MCP removal notice wherever it runs", async () => {
			// Sibling folders, so walking up from one of them never finds another.
			const project = join(TEST_DIR, "shop");
			const workspace = join(TEST_DIR, "platform");
			const outside = join(TEST_DIR, "outside");
			const missing = join(TEST_DIR, "missing");

			await mkdir(project);
			// Init writes the current instructions, so these calls have nothing to refresh.
			await $`bun ${CLI_PATH} init Shop --defaults --no-git`.cwd(project).quiet();

			await mkdir(join(workspace, "backlog"), { recursive: true });
			await Bun.write(join(workspace, "backlog", "config.yml"), "project_name: Platform\nprojects:\n  - ./api\n");
			// Proves the folder is a workspace root: other commands refuse to run there without --project.
			const workspaceCommand = await $`bun ${CLI_PATH} task create x`.cwd(workspace).nothrow().quiet();
			expect(workspaceCommand.stderr.toString()).toContain("Choose a project with --project");

			await mkdir(outside);

			// Whatever follows the name, the answer is the notice. The folder does not change how arguments
			// are read, so only the project gets every form.
			for (const args of [["start"], [], ["start", "--debug", "--cwd", missing], ["--help"]]) {
				expectMcpAnswer(await $`bun ${[CLI_PATH, "mcp", ...args]}`.cwd(project).nothrow().quiet());
			}
			// At a workspace root it does not ask for --project, and outside any project it still answers.
			for (const dir of [workspace, outside]) {
				expectMcpAnswer(await startMcp(dir));
			}

			// A command entry in the help list starts with two spaces and the command name.
			const helpLines = (await $`bun ${CLI_PATH} --help`.cwd(outside).text()).split("\n");
			expect(helpLines.some((line) => line.startsWith("  agent-instructions "))).toBe(true);
			expect(helpLines.some((line) => line.startsWith("  mcp"))).toBe(false);
		});

		it("replaces 1.x MCP blocks in place in the project the client starts in", async () => {
			const project = join(TEST_DIR, "shop");
			await initializeTestProject(new Core(project), "Shop");
			const agents = join(project, "AGENTS.md");
			const claude = join(project, "CLAUDE.md");
			await Bun.write(agents, `# Shop\n\n${mcpBlock}\nFooter\n`);
			await Bun.write(claude, mcpBlock);
			// A client started in a subfolder: 1.x walked up from the client's folder to the project. The files lie
			// outside the client's folder, so the line names them by absolute path.
			const subfolder = join(project, "src");
			await mkdir(subfolder);

			expectMcpAnswer(await startMcp(subfolder), [`Updated Backlog instructions: ${agents}, ${claude}`]);
			expect(await Bun.file(agents).text()).toBe(`# Shop\n\n${currentBlock}\nFooter\n`);
			expect(await Bun.file(claude).text()).toBe(currentBlock);

			// The next session's start finds nothing left to replace.
			expectMcpAnswer(await startMcp(subfolder));
		});

		it("refreshes the project that BACKLOG_CWD or --cwd names, as 1.x client configurations passed it", async () => {
			const project = join(TEST_DIR, "shop");
			const clientFolder = join(TEST_DIR, "client");
			await initializeTestProject(new Core(project), "Shop");
			await mkdir(clientFolder);
			const agents = join(project, "AGENTS.md");

			const launches: Array<[string, string[], Record<string, string>]> = [
				// The manual setup in the 1.x README, with a client that starts servers in the filesystem root.
				[parse(project).root, [], { [BACKLOG_CWD_ENV]: project }],
				[clientFolder, ["--debug", "--cwd", project], {}],
			];
			for (const [cwd, args, env] of launches) {
				await Bun.write(agents, mcpBlock);
				// The file lies outside the client's folder, so the line names it by absolute path.
				expectMcpAnswer(await startMcp(cwd, args, env), [`Updated Backlog instructions: ${agents}`]);
				expect(await Bun.file(agents).text()).toBe(currentBlock);
			}
		});

		it("refreshes only a workspace root's own files and names a file it cannot update", async () => {
			const workspace = join(TEST_DIR, "platform");
			const api = join(workspace, "api");
			await mkdir(join(workspace, "backlog"), { recursive: true });
			await Bun.write(join(workspace, "backlog", "config.yml"), "project_name: Platform\nprojects:\n  - ./api\n");
			await initializeTestProject(new Core(api), "API");
			for (const dir of [workspace, api]) await Bun.write(join(dir, "AGENTS.md"), mcpBlock);
			// A folder named CLAUDE.md cannot be read as a file on any platform, so this file cannot be updated.
			await mkdir(join(workspace, "CLAUDE.md"));

			const result = await startMcp(workspace);

			expect(result.exitCode).toBe(1);
			expect(result.stdout.toString()).toBe("");
			// The notice, the updated file, and one line with the file that failed and the reason. The client started
			// in the folder that holds both files, so the lines name them by short path.
			const stderrLines = result.stderr.toString().trimEnd().split("\n");
			expect(stderrLines.slice(0, 3)).toEqual([...notice, "Updated Backlog instructions: AGENTS.md"]);
			expect(stderrLines.slice(3)).toEqual([
				expect.stringMatching(/^Could not update Backlog instructions in CLAUDE\.md: ./),
			]);
			expect(await Bun.file(join(workspace, "AGENTS.md")).text()).toBe(currentBlock);
			expect(await Bun.file(join(api, "AGENTS.md")).text()).toBe(mcpBlock);
		});

		it("writes nothing outside a project or when BACKLOG_CWD or --cwd names a missing folder", async () => {
			const project = join(TEST_DIR, "shop");
			const outside = join(TEST_DIR, "outside");
			const missing = join(TEST_DIR, "missing");
			await initializeTestProject(new Core(project), "Shop");
			// A repository that does not use Backlog. Its Git folder ends the walk up, as in a real checkout.
			await mkdir(outside);
			await $`git init -q`.cwd(outside).quiet();
			for (const dir of [project, outside]) await Bun.write(join(dir, "AGENTS.md"), mcpBlock);

			// 1.x did not start for a missing folder, so the project the client runs in is not refreshed either.
			const launches: Array<[string, string[], Record<string, string>]> = [
				[outside, [], {}],
				[project, [], { [BACKLOG_CWD_ENV]: missing }],
				[project, ["--cwd", missing], {}],
			];
			for (const [cwd, args, env] of launches) {
				expectMcpAnswer(await startMcp(cwd, args, env));
			}
			for (const dir of [project, outside]) {
				expect(await Bun.file(join(dir, "AGENTS.md")).text()).toBe(mcpBlock);
			}
		});
	});

	describe("git integration", () => {
		beforeEach(async () => {
			// Set up a git repository
			await $`git init -b main`.cwd(TEST_DIR).quiet();
		});

		it("should create initial commit with backlog structure", async () => {
			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "Git Integration Test", true);

			const lastCommit = await core.gitOps.getLastCommitMessage();
			expect(lastCommit).toBe("backlog: Initialize backlog project: Git Integration Test");

			// Verify git status is clean after initialization
			const isClean = await core.gitOps.isClean();
			expect(isClean).toBe(true);
		});
	});

	describe("create commands", () => {
		beforeEach(async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "Create Command Test", true);

			const config = await core.filesystem.loadConfig();
			if (!config) {
				throw new Error("Expected backlog config to exist");
			}

			config.autoCommit = true;
			await core.filesystem.saveConfig(config);
			const git = await core.getGitOps();
			await git.addFile(join(TEST_DIR, "backlog", "config.yml"));
			await git.commitChanges("backlog: Enable autoCommit for CLI create tests");
		});

		it("should honor autoCommit config for task create", async () => {
			const beforeCount = Number((await $`git rev-list --count HEAD`.cwd(TEST_DIR).text()).trim());
			const output = await $`bun ${CLI_PATH} task create "CLI Auto Commit Task"`.cwd(TEST_DIR).text();
			const afterCount = Number((await $`git rev-list --count HEAD`.cwd(TEST_DIR).text()).trim());

			const core = new Core(TEST_DIR);
			const git = await core.getGitOps();
			const task = await core.filesystem.loadTask("task-1");

			expect(task).not.toBeNull();
			expect(output).toContain(`Created task ${task?.id}`);
			expect(afterCount).toBe(beforeCount + 1);
			expect(await git.isClean()).toBe(true);
			expect(await git.getLastCommitMessage()).toContain(`Create task ${task?.id}`);
			expect(task?.title).toBe("CLI Auto Commit Task");
		});

		it("should honor autoCommit config for draft create", async () => {
			const beforeCount = Number((await $`git rev-list --count HEAD`.cwd(TEST_DIR).text()).trim());
			const output = await $`bun ${CLI_PATH} draft create "CLI Auto Commit Draft"`.cwd(TEST_DIR).text();
			const afterCount = Number((await $`git rev-list --count HEAD`.cwd(TEST_DIR).text()).trim());

			const core = new Core(TEST_DIR);
			const git = await core.getGitOps();
			const draft = await core.filesystem.loadDraft("draft-1");

			expect(draft).not.toBeNull();
			expect(output).toContain(`Created draft ${draft?.id}`);
			expect(afterCount).toBe(beforeCount + 1);
			expect(await git.isClean()).toBe(true);
			expect(await git.getLastCommitMessage()).toContain(`Create draft ${draft?.id}`);
			expect(draft?.title).toBe("CLI Auto Commit Draft");
		});

		it("should split comma-separated assignees on task create", async () => {
			await $`bun ${CLI_PATH} task create "Comma assignee task" -a "@alice,@bob"`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const task = await core.filesystem.loadTask("task-1");
			expect(task?.assignee).toEqual(["@alice", "@bob"]);
		});

		it("should collect repeated assignee flags on task create", async () => {
			await $`bun ${CLI_PATH} task create "Repeated assignee task" -a @alice -a @bob,@carol`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const task = await core.filesystem.loadTask("task-1");
			expect(task?.assignee).toEqual(["@alice", "@bob", "@carol"]);
		});

		it("should split comma-separated labels on task create", async () => {
			await $`bun ${CLI_PATH} task create "Comma label task" -l "ui,bug"`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const task = await core.filesystem.loadTask("task-1");
			expect(task?.labels).toEqual(["ui", "bug"]);
		});

		it("should collect repeated label flags on task create", async () => {
			await $`bun ${CLI_PATH} task create "Repeated label task" -l ui -l bug,api`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const task = await core.filesystem.loadTask("task-1");
			expect(task?.labels).toEqual(["ui", "bug", "api"]);
		});

		it("accepts --label and the older --labels spelling on every create command", async () => {
			await writeFile(join(TEST_DIR, "backlog", "docs", "notes.md"), "# Notes\n");
			const create = (command: string[]) =>
				$`bun ${CLI_PATH} ${command} --label ui --labels bug`.cwd(TEST_DIR).quiet().nothrow();

			for (const command of [
				["task", "create", "Labelled task"],
				["draft", "create", "Labelled draft"],
				["doc", "create", "Labelled doc"],
				["doc", "adopt", "./notes.md"],
			]) {
				const result = await create(command);
				expect({ command, exitCode: result.exitCode, stderr: result.stderr.toString() }).toEqual({
					command,
					exitCode: 0,
					stderr: "",
				});
			}

			const core = new Core(TEST_DIR);
			expect((await core.filesystem.loadTask("task-1"))?.labels).toEqual(["ui", "bug"]);
			expect((await core.filesystem.loadDraft("draft-1"))?.labels).toEqual(["ui", "bug"]);
			const documents = await core.listDocuments();
			expect(documents.map(({ title, labels }) => ({ title, labels }))).toEqual([
				{ title: "Labelled doc", labels: ["ui", "bug"] },
				{ title: "Notes", labels: ["ui", "bug"] },
			]);
		});

		it("should apply the configured defaultAssignee when task create has no -a", async () => {
			await $`bun ${CLI_PATH} config set defaultAssignee ${"@alice,@bob"}`.cwd(TEST_DIR).quiet();
			await $`bun ${CLI_PATH} task create "Default assignee task"`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const task = await core.filesystem.loadTask("task-1");
			expect(task?.assignee).toEqual(["@alice", "@bob"]);
		});

		it("should let an explicit -a override the configured defaultAssignee on task create", async () => {
			await $`bun ${CLI_PATH} config set defaultAssignee ${"@alice,@bob"}`.cwd(TEST_DIR).quiet();
			await $`bun ${CLI_PATH} task create "Explicit assignee task" -a @carol`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const task = await core.filesystem.loadTask("task-1");
			expect(task?.assignee).toEqual(["@carol"]);
		});

		it("should leave a task unassigned when -a is empty while defaultAssignee is set", async () => {
			await $`bun ${CLI_PATH} config set defaultAssignee ${"@alice,@bob"}`.cwd(TEST_DIR).quiet();
			await $`bun ${CLI_PATH} task create "Explicitly unassigned task" -a ${""}`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			const task = await core.filesystem.loadTask("task-1");
			expect(task?.assignee).toEqual([]);
		});

		// Dependency validation shares the working-copy corpus with every other task lookup, so a
		// dependency the CLI could never resolve afterwards is refused up front.
		it("should reject dependencies that exist only on another active branch", async () => {
			const core = new Core(TEST_DIR);

			const remoteDir = join(TEST_DIR, "remote.git");
			await $`git init --bare -b main ${remoteDir}`.quiet();
			await $`git remote add origin ${remoteDir}`.cwd(TEST_DIR).quiet();
			await $`git push -u origin main`.cwd(TEST_DIR).quiet();

			await $`git checkout -b feature`.cwd(TEST_DIR).quiet();
			await core.createTask(
				{
					id: "task-1",
					title: "Cross-branch dependency target",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-09",
					labels: [],
					dependencies: [],
					rawContent: "Created on feature branch",
				},
				true,
			);
			await $`git push -u origin feature`.cwd(TEST_DIR).quiet();
			await $`git remote update origin --prune`.cwd(TEST_DIR).quiet();
			await $`git checkout main`.cwd(TEST_DIR).quiet();
			await core.gitOps.fetch();

			const visibleTasks = await core.queryTasks();
			expect(visibleTasks.some((task) => task.id === "TASK-1")).toBe(true);
			expect((await core.filesystem.listTasks()).some((task) => task.id === "TASK-1")).toBe(false);

			const result = await $`bun ${CLI_PATH} task create "Depends on feature task" --depends-on task-1`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();
			const output = `${result.stdout.toString()}${result.stderr.toString()}`;

			expect(result.exitCode).toBe(1);
			expect(output).toContain("task-1");
			expect(output).toContain(LOCAL_TASK_LOOKUP_HINT);
			expect(await core.filesystem.loadTask("task-2")).toBeNull();
		});
	});
});
