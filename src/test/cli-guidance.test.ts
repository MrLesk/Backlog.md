import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { CLI_AGENT_NUDGE } from "../index.ts";
import { BACKLOG_CWD_ENV } from "../utils/runtime-cwd.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, safeCleanup } from "./test-utils.ts";

const normalizeCliOutput = (output: string) => output.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

let TEST_DIR: string;
const CLI_PATH = getTestCliPath();

describe("CLI Integration", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	describe("root command", () => {
		it("prints the root entry when --plain is passed without a subcommand", async () => {
			const result = await $`bun ${CLI_PATH} --plain`.cwd(TEST_DIR).nothrow().quiet();
			const output = result.stdout.toString() + result.stderr.toString();

			expect(result.exitCode).toBe(0);
			expect(output).toContain("Backlog.md v");
			expect(output).toContain("Local instructions:");
			expect(output).toContain("backlog instructions");
			expect(output).toContain("backlog agent-instructions");
			expect(output).toContain("backlog agent-instructions records");
			expect(output).not.toContain("backlog agent-instructions init-required");
			expect(output).not.toContain("unknown option '--plain'");
			expect(output).not.toContain("\u001B[");
			expect(output).not.toContain("\u001B]");
		});
	});

	describe("backlog instructions (human guides)", () => {
		it("prints human overview and authoring guides in plain Markdown when piped or --plain", async () => {
			const defaultOverview = normalizeCliOutput(await $`bun ${CLI_PATH} instructions`.cwd(TEST_DIR).text());
			const plainOverview = normalizeCliOutput(
				await $`bun ${CLI_PATH} instructions overview --plain`.cwd(TEST_DIR).text(),
			);
			const authoring = normalizeCliOutput(
				await $`bun ${CLI_PATH} instructions authoring --plain`.cwd(TEST_DIR).text(),
			);

			expect(defaultOverview).toBe(plainOverview);
			expect(defaultOverview).toContain("# Overview");
			expect(defaultOverview).toContain("## Core loop");
			expect(defaultOverview).toContain("backlog instructions authoring");
			expect(authoring).toContain("# Authoring");
			expect(authoring).toContain("Task purpose vs implementation:");
		});

		it("rejects unknown human guides with valid options", async () => {
			const result = await $`bun ${CLI_PATH} instructions does-not-exist`.cwd(TEST_DIR).nothrow().quiet();
			const output = result.stdout.toString() + result.stderr.toString();

			expect(result.exitCode).toBe(1);
			expect(output).toContain("Unknown human guide: does-not-exist");
			expect(output).toContain("Valid guides: overview, authoring");
		});
	});

	describe("backlog agent-instructions command", () => {
		it("routes bare agent-instructions by context (project, uninitialized repo, workspace root)", async () => {
			// Uninitialized Git repository -> init-required guide without loading full workflow table
			await $`git init -b main`.cwd(TEST_DIR).quiet();
			const uninitialized = normalizeCliOutput(await $`bun ${CLI_PATH} agent-instructions`.cwd(TEST_DIR).text());
			expect(uninitialized).toContain("## Backlog.md Initialization Required");
			expect(uninitialized).toContain('backlog init "Project Name" --defaults');
			expect(uninitialized).not.toContain("### Guides");

			// Initialized project -> concise Agent Overview + 4-guide table (omitting init-required)
			await $`bun ${CLI_PATH} init GuidanceProj --defaults`.cwd(TEST_DIR).quiet();
			const projectOut = normalizeCliOutput(await $`bun ${CLI_PATH} agent-instructions`.cwd(TEST_DIR).text());
			expect(projectOut).toContain("## Backlog.md Agent Overview");
			expect(projectOut).toContain("### Guides");
			expect(projectOut).toContain("backlog agent-instructions task-creation");
			expect(projectOut).toContain("backlog agent-instructions task-execution");
			expect(projectOut).toContain("backlog agent-instructions task-finalization");
			expect(projectOut).toContain("backlog agent-instructions records");
			expect(projectOut).not.toContain("backlog agent-instructions init-required");
			expect(projectOut).not.toContain("\u001B[");
			expect(projectOut).not.toContain("MCP Tools Quick Reference");
			expect(projectOut).not.toContain("backlog://workflow/");

			// Workspace root -> Workspace Overview + 4-guide table
			const workspaceDir = createUniqueTestDir("test-cli-workspace-router");
			await mkdir(join(workspaceDir, "backlog"), { recursive: true });
			try {
				await Bun.write(join(workspaceDir, "backlog", "config.yml"), 'project_name: "WS"\nprojects: ["app"]\n');
				const workspaceOut = normalizeCliOutput(await $`bun ${CLI_PATH} agent-instructions`.cwd(workspaceDir).text());
				const workspaceRootEntry = normalizeCliOutput(await $`bun ${CLI_PATH} --plain`.cwd(workspaceDir).text());
				expect(workspaceOut).toContain("## Backlog.md Workspace Overview");
				expect(workspaceOut).toContain("--section summary|actions|flow|portfolio");
				expect(workspaceOut).toContain("### Guides");
				expect(workspaceOut).toContain("backlog agent-instructions records");
				expect(workspaceRootEntry).toContain("Open the 9-tab workspace TUI");
				expect(workspaceRootEntry).not.toContain("3-tab");
			} finally {
				await safeCleanup(workspaceDir);
			}
		});

		it("lists available agent instruction guides", async () => {
			const output = await $`bun ${CLI_PATH} agent-instructions --list`.cwd(TEST_DIR).text();

			expect(output).toContain("overview");
			expect(output).toContain("task-creation");
			expect(output).toContain("task-execution");
			expect(output).toContain("task-finalization");
			expect(output).toContain("records");
			expect(output).toContain("init-required");
		});

		it("prints selected agent instruction guides with progressive disclosure", async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();
			await $`bun ${CLI_PATH} init GuidesProj --defaults`.cwd(TEST_DIR).quiet();

			const overview = normalizeCliOutput(await $`bun ${CLI_PATH} agent-instructions overview`.cwd(TEST_DIR).text());
			const taskCreation = normalizeCliOutput(
				await $`bun ${CLI_PATH} agent-instructions task-creation`.cwd(TEST_DIR).text(),
			);
			const taskExecution = normalizeCliOutput(
				await $`bun ${CLI_PATH} agent-instructions task-execution`.cwd(TEST_DIR).text(),
			);
			const taskFinalization = normalizeCliOutput(
				await $`bun ${CLI_PATH} agent-instructions task-finalization`.cwd(TEST_DIR).text(),
			);
			const records = normalizeCliOutput(await $`bun ${CLI_PATH} agent-instructions records`.cwd(TEST_DIR).text());
			const initRequired = normalizeCliOutput(
				await $`bun ${CLI_PATH} agent-instructions init-required`.cwd(TEST_DIR).text(),
			);

			expect(overview).toContain("## Backlog.md Agent Overview");
			expect(overview).toContain("### When to Track Work");
			expect(overview).toContain("### Find and Read Work");
			expect(overview).toContain('backlog search "query"');
			expect(overview).toContain("--modified-file src/path.ts");
			expect(overview).toContain("backlog statistics");
			expect(overview).toContain("--section summary|actions|flow|portfolio");
			expect(overview).toContain("backlog task list --ready");
			expect(overview).toContain("--needs-feedback");
			expect(overview).toContain("--completed");
			expect(overview).toContain("backlog task view TASK-123");
			expect(overview).toContain("50 items per page by default");
			expect(overview).toContain(
				"Never edit task, draft, document, decision, or milestone Markdown files directly; use the `backlog` CLI",
			);
			expect(overview).not.toContain('backlog task create "Title"');
			expect(overview).not.toContain("backlog task edit TASK-123 --plan");
			expect(overview).not.toContain("backlog task edit TASK-123 --check-ac 1");

			expect(taskCreation).toContain("## Task Creation Guide");
			expect(taskCreation).toContain('backlog task create "Add project search"');
			expect(taskCreation).toContain("Capture *why* the task exists: the problem, trigger, or user need behind it");
			expect(taskCreation).toContain(
				'-d "Finding anything means running three separate commands, and matches in the ones you skip are missed silently. One search command covers tasks, docs, and decisions."',
			);
			expect(taskCreation).toContain(
				'Too thin: `-d "Users can search tasks, docs, and decisions from one CLI command."` states the change without the need',
			);
			expect(taskCreation).toContain('backlog search "desktop app"');
			expect(taskCreation).toContain('backlog task list --exclude-status "Done"');
			expect(taskCreation).toContain(
				'backlog task list --type "bug" --search "desktop app" --labels frontend,bug --limit 20',
			);
			expect(taskCreation).toContain('backlog task list --completed --search "desktop app"');
			expect(taskCreation).toContain('backlog task ask TASK-123 "Question?" --author @your-name');
			expect(taskCreation).toContain("omitting `-a` applies configured `defaultAssignee` when set");
			expect(taskCreation).toContain(
				"Do not pass milestone IDs such as `m-0` to `--parent`; assign milestones with `--milestone` (`-m`).",
			);
			expect(taskCreation).toContain(
				"For future work, do **not** add `--plan` or speculative implementation steps at creation time.",
			);
			expect(taskCreation).toContain(
				"The narrow exception is already-started work created directly in a configured active status",
			);
			expect(taskCreation).toContain("### Shell Quoting for Literal Backticks");
			expect(taskCreation).toContain("backlog task create 'Document `backlog init` setup'");
			expect(taskCreation).toContain(
				"Backlog.md cannot recover the original text after the shell has already executed it",
			);
			expect(taskCreation).toContain(
				"If you continue from task creation into implementation in the same session, stop and read `backlog agent-instructions task-execution`",
			);

			const viewIndex = taskExecution.indexOf("backlog task view TASK-123");
			const eligibilityIndex = taskExecution.indexOf("Review its current status");
			const activateIndex = taskExecution.indexOf('backlog task edit TASK-123 -s "In Progress" -a @your-name');
			const researchIndex = taskExecution.indexOf("Research the current system:");
			const planIndex = taskExecution.indexOf("Record the current plan in the task before coding:");
			const conditionalReviewIndex = taskExecution.indexOf(
				"If the plan contains a material product, architecture, or workflow decision",
			);
			const implementIndex = taskExecution.indexOf("### Execution Workflow");
			expect(viewIndex).toBeGreaterThan(-1);
			expect(eligibilityIndex).toBeGreaterThan(viewIndex);
			expect(activateIndex).toBeGreaterThan(eligibilityIndex);
			expect(researchIndex).toBeGreaterThan(activateIndex);
			expect(planIndex).toBeGreaterThan(researchIndex);
			expect(conditionalReviewIndex).toBeGreaterThan(planIndex);
			expect(implementIndex).toBeGreaterThan(conditionalReviewIndex);
			expect(taskExecution).toContain(
				'backlog task edit TASK-123 --plan "1. Revised approach" --append-plan "2. Verify it"',
			);
			expect(taskExecution).toContain("Check `Questions and Answers` for unanswered questions before coding");
			expect(taskExecution).toContain("--comment");
			expect(taskExecution).toContain('backlog task promote-answer TASK-123 1 --title "Use UTC for exports"');
			expect(taskExecution).toContain(
				"Do not check acceptance criteria, write `--final-summary`, or move the task to a terminal status from this guide alone.",
			);
			expect(taskExecution).toContain("verify every criterion with objective evidence first");

			expect(taskFinalization).toContain("Mark configured final status:");
			expect(taskFinalization).toContain("check configured statuses with `backlog task edit --help`");
			expect(taskFinalization).toContain('backlog task edit TASK-123 -s "Done"');
			expect(taskFinalization).toContain("Check only proven items:");
			expect(taskFinalization).toContain(
				"For UI or interactive work, exercise the behavior through a browser, DOM script, test runner, or documented manual interaction.",
			);
			expect(taskFinalization).toContain(
				"Code presence, grep output, and implementation intent are not verification evidence.",
			);

			expect(records).toContain("## Records and Lifecycle Guide");
			expect(records).toContain("backlog decision create");
			expect(records).toContain("backlog doc create");
			expect(records).toContain("backlog draft create");

			expect(initRequired).toContain("Backlog.md is not initialized in this directory.");
			expect(initRequired).toContain('backlog init "Project Name" --defaults');
		}, 15_000);

		it("renders task ID and status examples with configured project values", async () => {
			await mkdir(join(TEST_DIR, "backlog"), { recursive: true });
			await Bun.write(
				join(TEST_DIR, "backlog", "config.yml"),
				[
					'project_name: "Prefix Project"',
					'statuses: ["To Do", "In Progress", "Done"]',
					"labels: []",
					"date_format: yyyy-mm-dd",
					'task_prefix: "feat"',
					"",
				].join("\n"),
			);

			const overview = await $`bun ${CLI_PATH} agent-instructions overview`.cwd(TEST_DIR).text();
			const taskCreation = await $`bun ${CLI_PATH} agent-instructions task-creation`.cwd(TEST_DIR).text();
			const createHelp = await $`bun ${CLI_PATH} task create --help`.cwd(TEST_DIR).text();
			const listHelp = await $`bun ${CLI_PATH} task list --help`.cwd(TEST_DIR).text();
			const editHelp = await $`bun ${CLI_PATH} task edit --help`.cwd(TEST_DIR).text();

			expect(overview).toContain("backlog task view FEAT-123");
			expect(taskCreation).toContain('backlog task create -p FEAT-10 "Wire IPC"');
			expect(taskCreation).toContain('backlog task create "Add bulk update UI" --dep FEAT-21');
			expect(createHelp).toContain('backlog task create -p FEAT-1 "Add tests"');
			expect(createHelp.replace(/\s+/g, " ")).toContain("specify existing parent task ID, not a milestone ID");
			expect(listHelp).toContain("backlog task list --parent FEAT-1");
			expect(editHelp).toContain('backlog task edit FEAT-1 -s "In Progress" -a @sara');
			for (const output of [overview, taskCreation, createHelp, listHelp, editHelp]) {
				expect(output).not.toContain("BACK-");
			}
		}, 15_000);

		it("renders help and instruction examples from BACKLOG_CWD", async () => {
			await mkdir(join(TEST_DIR, "backlog"), { recursive: true });
			await Bun.write(
				join(TEST_DIR, "backlog", "config.yml"),
				[
					'project_name: "Runtime Cwd Schema Project"',
					'statuses: ["Ready", "Review", "Closed"]',
					"labels: []",
					"date_format: yyyy-mm-dd",
					'task_prefix: "feat"',
					"",
				].join("\n"),
			);
			const outsideDir = join(TEST_DIR, "outside");
			await mkdir(outsideDir, { recursive: true });
			const env = { ...process.env, [BACKLOG_CWD_ENV]: TEST_DIR };

			const overview = await $`bun ${CLI_PATH} agent-instructions overview`.cwd(outsideDir).env(env).text();
			const createHelp = (await $`bun ${CLI_PATH} task create --help`.cwd(outsideDir).env(env).text()).replace(
				/\s+/g,
				" ",
			);
			const editHelp = (await $`bun ${CLI_PATH} task edit --help`.cwd(outsideDir).env(env).text()).replace(/\s+/g, " ");

			expect(overview).toContain("backlog task view FEAT-123");
			expect(createHelp).toContain("set status: Draft, Ready, Review, Closed (case-insensitive)");
			expect(createHelp).toContain('backlog task create -p FEAT-1 "Add tests"');
			expect(editHelp).toContain("set status: Ready, Review, Closed (case-insensitive)");
			expect(editHelp).toContain('backlog task edit FEAT-1 -s "Review" -a @sara');
			for (const output of [overview, createHelp, editHelp]) {
				expect(output).not.toContain("BACK-");
			}
		}, 10_000);

		it("explains archive, restore, and two-step delete in the records guide and names no command that does not exist", async () => {
			const records = await $`bun ${CLI_PATH} agent-instructions records`.cwd(TEST_DIR).text();
			const finalization = await $`bun ${CLI_PATH} agent-instructions task-finalization`.cwd(TEST_DIR).text();

			expect(finalization).toContain("periodic cleanup");
			expect(finalization).toContain("backlog agent-instructions records");
			expect(records).toContain("periodic cleanup");
			expect(records).toContain("backlog task archive");
			expect(records).toContain("canceled, duplicate, or invalid work");
			expect(records).toContain("read-only");
			expect(records).toMatch(/ID stays reserved/);
			expect(records).toMatch(/archive first, then `backlog task delete/);
			expect(records).toMatch(/other tasks and drafts hold to (it|the task)/);
			expect(records).not.toContain("held by drafts");
			expect(records).toMatch(/releases the ID once no other (file, )?branch, or worktree still holds/);
			expect(records).toContain("backlog task restore");
			expect(records).toContain("keeping its ID (and status, for tasks)");
			expect(records).toContain("counts as satisfied only when that task is in the final status");
			expect(records).not.toContain("task complete");
			expect(CLI_AGENT_NUDGE).not.toContain("task complete");
		});

		it("rejects unknown agent instruction guides with valid options", async () => {
			const result = await $`bun ${CLI_PATH} agent-instructions does-not-exist`.cwd(TEST_DIR).nothrow().quiet();
			const output = result.stdout.toString() + result.stderr.toString();

			expect(result.exitCode).toBe(1);
			expect(output).toContain("Unknown agent instruction guide: does-not-exist");
			expect(output).toContain("Valid guides:");
			expect(output).toContain("backlog agent-instructions");
		});
	});

	describe("command help descriptions, option groups, and dynamic config values", () => {
		it("fills every top-level command description and omits duplicated Input schema blocks", async () => {
			const rootHelp = await $`bun ${CLI_PATH} --help`.cwd(TEST_DIR).text();
			const initHelp = await $`bun ${CLI_PATH} init --help`.cwd(TEST_DIR).text();
			const instructionsHelp = await $`bun ${CLI_PATH} instructions --help`.cwd(TEST_DIR).text();
			const agentInstructionsHelp = await $`bun ${CLI_PATH} agent-instructions --help`.cwd(TEST_DIR).text();

			for (const cmd of ["task|tasks", "draft", "milestone|milestones", "doc", "decision"]) {
				const line = rootHelp.split("\n").find((entry) => entry.trimStart().startsWith(cmd));
				expect(line).toBeDefined();
				expect((line ?? "").trim().length).toBeGreaterThan(cmd.length + 5);
			}

			for (const help of [rootHelp, initHelp, instructionsHelp, agentInstructionsHelp]) {
				expect(help).not.toContain("Input schema:");
				expect(help).not.toContain("Required fields:");
				expect(help).not.toContain("Optional fields:");
			}

			expect(initHelp).toContain("Arguments:");
			expect(initHelp).toContain('backlog init "My Project" --defaults');
			expect(initHelp).not.toContain("--integration-mode");
			expect(instructionsHelp.replace(/\s+/g, " ")).toContain("one of: overview, authoring");
			expect(agentInstructionsHelp.replace(/\s+/g, " ")).toContain(
				"one of: overview, task-creation, task-execution, task-finalization, records, init-required",
			);
		});

		it("groups task command options and describes lifecycle subcommands clearly", async () => {
			const createHelp = await $`bun ${CLI_PATH} task create --help`.cwd(TEST_DIR).text();
			const listHelp = await $`bun ${CLI_PATH} task list --help`.cwd(TEST_DIR).text();
			const editHelp = await $`bun ${CLI_PATH} task edit --help`.cwd(TEST_DIR).text();
			const createHelpCompact = createHelp.replace(/\s+/g, " ");
			const editHelpCompact = editHelp.replace(/\s+/g, " ");
			const listHelpCompact = listHelp.replace(/\s+/g, " ");
			const archiveHelp = (await $`bun ${CLI_PATH} task archive --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const deleteHelp = (await $`bun ${CLI_PATH} task delete --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const restoreHelp = (await $`bun ${CLI_PATH} task restore --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const taskHelp = await $`bun ${CLI_PATH} task --help`.cwd(TEST_DIR).text();

			expect(createHelp).toContain("create a new task");
			expect(createHelp).toContain("Task fields:");
			expect(createHelp).toContain("Checklists and body:");
			expect(createHelp).toContain("Links and relationships:");
			expect(createHelpCompact).toContain("set status: Draft, To Do, In Progress, Done (case-insensitive)");
			expect(createHelpCompact).toContain("set priority: High, Medium, Low");
			expect(createHelpCompact).toContain(
				'assign one or more @names (comma-separated or repeatable; "" leaves unassigned)',
			);
			expect(createHelpCompact).toContain("Omitting -a applies configured defaultAssignee when set");
			expect(createHelpCompact).toContain(
				"--plan and --notes apply only to already-started work created in an active status; --final-summary applies only to verified work created in a terminal status.",
			);

			expect(listHelp).toContain("Filters:");
			expect(listHelp).toContain("Ordering and paging:");
			expect(listHelpCompact).toContain("filter by status: To Do, In Progress, Done (repeatable or comma-separated)");
			expect(listHelpCompact).not.toContain("Draft, To Do, In Progress, Done");
			expect(listHelpCompact).toContain("filter by priority: High, Medium, Low");
			expect(listHelpCompact).toContain("sort order (priority, id, ordinal; default: ordinal, priority, ID)");

			expect(editHelp).toContain("Core fields:");
			expect(editHelp).toContain("Checklists:");
			expect(editHelp).toContain("Plan, notes, and summary:");
			expect(editHelp).toContain("Labels and links:");
			expect(editHelpCompact).toContain("set title (renames the Markdown file while keeping the ID)");
			expect(editHelpCompact).toContain("set status: To Do, In Progress, Done (case-insensitive)");
			expect(editHelpCompact).not.toContain("Draft, To Do, In Progress, Done");
			expect(editHelpCompact).toContain('replace all assignees with @names (comma-separated or repeatable; "" clears)');
			expect(editHelpCompact).toContain("replace all labels");
			expect(editHelpCompact).toContain("add labels without replacing others");
			expect(editHelpCompact).toContain("remove specific labels");
			expect(editHelpCompact).toContain("remove all labels");

			expect(archiveHelp).toContain("move a task off the board, keeping its ID and links");
			expect(archiveHelp).toContain("backlog/completed/");
			expect(archiveHelp).toContain("Its ID stays reserved");
			expect(deleteHelp).toContain("A task must be moved off the board first (backlog task archive).");
			expect(deleteHelp).toContain("completed records in backlog/completed/ require --force");
			expect(deleteHelp).toContain("removes dependencies and references that other tasks and drafts hold to it");
			expect(restoreHelp).toContain(
				"Completed and archived off-board tasks are read-only, so restore a task before editing it.",
			);
			expect(listHelpCompact).toContain('backlog task list --completed --search "oauth"');
			expect(taskHelp).toContain("archive <taskId>");
			expect(taskHelp).toContain("delete [options] <taskId>");
			expect(taskHelp).toContain("restore <taskId>");
			expect(taskHelp).not.toContain("complete");
		});

		it("documents real-newline handling once for commands with multi-line Markdown flags", async () => {
			const createHelp = await $`bun ${CLI_PATH} task create --help`.cwd(TEST_DIR).text();
			const editHelp = await $`bun ${CLI_PATH} task edit --help`.cwd(TEST_DIR).text();
			const listHelp = await $`bun ${CLI_PATH} task list --help`.cwd(TEST_DIR).text();
			const docHelp = await $`bun ${CLI_PATH} doc edit --help`.cwd(TEST_DIR).text();
			const docCreateHelp = await $`bun ${CLI_PATH} doc create --help`.cwd(TEST_DIR).text();
			const milestoneHelp = await $`bun ${CLI_PATH} milestone add --help`.cwd(TEST_DIR).text();
			const draftHelp = await $`bun ${CLI_PATH} draft create --help`.cwd(TEST_DIR).text();
			const askHelp = await $`bun ${CLI_PATH} task ask --help`.cwd(TEST_DIR).text();
			const answerHelp = await $`bun ${CLI_PATH} task answer --help`.cwd(TEST_DIR).text();

			for (const help of [createHelp, editHelp, milestoneHelp, draftHelp]) {
				expect(help).toContain("Multi-line Markdown values need real newlines");
				expect(help).toContain("--description $'First line\\nSecond line'");
				expect(help).not.toContain("multi-line: include real newlines");
			}
			for (const help of [docHelp, docCreateHelp]) {
				expect(help).toContain("Multi-line Markdown values need real newlines");
				expect(help).toContain("--content $'First line\\nSecond line'");
			}
			for (const help of [askHelp, answerHelp]) {
				expect(help).toContain("Multi-line Markdown values need real newlines");
			}
			expect(listHelp).not.toContain("Multi-line Markdown values need real newlines");
		}, 15_000);

		it("shows configured status values in task and search help", async () => {
			await mkdir(join(TEST_DIR, "backlog"), { recursive: true });
			await Bun.write(
				join(TEST_DIR, "backlog", "config.yml"),
				[
					'project_name: "Schema Project"',
					'statuses: ["Ready", "Review", "Closed"]',
					"labels: []",
					"date_format: yyyy-mm-dd",
					"",
				].join("\n"),
			);

			const createHelp = (await $`bun ${CLI_PATH} task create --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const listHelp = (await $`bun ${CLI_PATH} task list --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const searchHelp = (await $`bun ${CLI_PATH} search --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const editHelp = (await $`bun ${CLI_PATH} task edit --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");

			expect(createHelp).toContain("set status: Draft, Ready, Review, Closed (case-insensitive)");
			expect(listHelp).toContain("filter by status: Ready, Review, Closed (repeatable or comma-separated)");
			expect(searchHelp).toContain(
				"filter task results by status: Ready, Review, Closed (repeatable or comma-separated)",
			);
			expect(editHelp).toContain("set status: Ready, Review, Closed (case-insensitive)");
			for (const output of [listHelp, searchHelp, editHelp]) {
				expect(output).not.toContain("Draft, Ready, Review, Closed");
			}
		});

		it("shows document, config, search, and cleanup details clearly in help", async () => {
			const docHelp = (await $`bun ${CLI_PATH} doc edit --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const docCreateHelp = (await $`bun ${CLI_PATH} doc create --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const docListHelp = (await $`bun ${CLI_PATH} doc list --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const configHelp = (await $`bun ${CLI_PATH} config set --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const searchHelp = (await $`bun ${CLI_PATH} search --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const cleanupHelp = (await $`bun ${CLI_PATH} cleanup --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");
			const draftPromoteHelp = (await $`bun ${CLI_PATH} draft promote --help`.cwd(TEST_DIR).text()).replace(
				/\s+/g,
				" ",
			);
			const draftViewHelp = (await $`bun ${CLI_PATH} draft view --help`.cwd(TEST_DIR).text()).replace(/\s+/g, " ");

			expect(docCreateHelp).toContain("create a new document");
			expect(docCreateHelp).toContain("-p, --path <path> subdirectory under backlog/docs");
			expect(docListHelp).toContain("list documents");
			expect(docHelp).toContain("replace all labels");
			expect(configHelp).toContain("one of: defaultEditor, projectName, defaultAssignee, defaultStatus");
			expect(searchHelp).toContain("limit results to type: task, document, decision");
			expect(searchHelp).toContain("filter task results by status: To Do, In Progress, Done");
			expect(searchHelp).toContain("filter task results by priority: High, Medium, Low");
			expect(searchHelp).toContain("-a, --assignee <assignee>");
			expect(searchHelp).toContain("-l, --labels <labels>");
			expect(searchHelp).toContain("--modified-file <path>");
			expect(draftPromoteHelp).toContain("Active draft ID to promote into a board task");
			expect(draftPromoteHelp).toContain("backlog draft promote DRAFT-1");
			expect(draftViewHelp).toContain("Active or archived draft ID to display");
			expect(draftViewHelp).toContain("backlog draft view DRAFT-1");
			expect(cleanupHelp).toContain("both stdin and stdout must be an interactive TTY");
		});
	});

	describe("self-correcting CLI errors", () => {
		it("suggests likely commands and options", async () => {
			const unknownCommand = await $`bun ${CLI_PATH} tesk list`.cwd(TEST_DIR).nothrow().quiet();
			const unknownOption = await $`bun ${CLI_PATH} task list --statuz To Do`.cwd(TEST_DIR).nothrow().quiet();
			const commandOutput = unknownCommand.stdout.toString() + unknownCommand.stderr.toString();
			const optionOutput = unknownOption.stdout.toString() + unknownOption.stderr.toString();

			expect(unknownCommand.exitCode).not.toBe(0);
			expect(commandOutput).toContain("unknown command 'tesk'");
			expect(commandOutput).toContain("Did you mean task?");
			expect(commandOutput).toContain("Run with --help");
			expect(unknownOption.exitCode).not.toBe(0);
			expect(optionOutput).toContain("unknown option '--statuz'");
			expect(optionOutput).toContain("Did you mean --status?");
			expect(optionOutput).toContain("Run with --help");
		});

		it("points missing required arguments to help", async () => {
			const result = await $`bun ${CLI_PATH} task view`.cwd(TEST_DIR).nothrow().quiet();
			const output = result.stdout.toString() + result.stderr.toString();

			expect(result.exitCode).not.toBe(0);
			expect(output).toContain("missing required argument 'taskId'");
			expect(output).toContain("Run with --help");
		});

		it("keeps validation errors concise and actionable", async () => {
			await $`bun ${CLI_PATH} init ErrorProj --defaults`.cwd(TEST_DIR).quiet();

			const priority = await $`bun ${CLI_PATH} task list --priority urgent`.cwd(TEST_DIR).nothrow().quiet();
			const docPath = await $`bun ${CLI_PATH} doc create "Unsafe" -p ../outside`.cwd(TEST_DIR).nothrow().quiet();
			const priorityOutput = priority.stdout.toString() + priority.stderr.toString();
			const docPathOutput = docPath.stdout.toString() + docPath.stderr.toString();

			expect(priority.exitCode).not.toBe(0);
			expect(priorityOutput).toContain("Invalid priority: urgent. Valid values are: High, Medium, Low");
			expect(priorityOutput).not.toContain("Error:");
			expect(docPath.exitCode).not.toBe(0);
			expect(docPathOutput).toContain("Document path cannot include traversal segments.");
			expect(docPathOutput).not.toContain("Error:");
		});

		it("fails fast with non-zero exit codes and CLI hints on missing drafts, missing tasks, and non-TTY wizards", async () => {
			await $`bun ${CLI_PATH} init NonTtyErrorProj --defaults`.cwd(TEST_DIR).quiet();

			const missingDraft = await $`bun ${CLI_PATH} draft view DRAFT-999`.cwd(TEST_DIR).nothrow().quiet();
			expect(missingDraft.exitCode).toBe(1);
			expect(missingDraft.stderr.toString()).toContain("Draft DRAFT-999 not found.");

			const missingTask = await $`bun ${CLI_PATH} task view TASK-999`.cwd(TEST_DIR).nothrow().quiet();
			expect(missingTask.exitCode).toBe(1);
			expect(missingTask.stderr.toString()).toContain("Run 'backlog task list' or 'backlog search <query>'");
			expect(missingTask.stderr.toString()).not.toContain("backlog browser");

			const nonTtyConfig = await $`bun ${CLI_PATH} config`.cwd(TEST_DIR).nothrow().quiet();
			expect(nonTtyConfig.exitCode).toBe(1);
			expect(nonTtyConfig.stderr.toString()).toContain(
				"Interactive configuration requires a TTY. Use 'backlog config list', 'backlog config get <key>', or 'backlog config set <key> <value>'.",
			);

			const nonTtyOverview = await $`bun ${CLI_PATH} overview`.cwd(TEST_DIR).nothrow().quiet();
			expect(nonTtyOverview.exitCode).toBe(1);
			expect(nonTtyOverview.stderr.toString()).toContain(
				"Interactive overview requires a TTY. Use 'backlog statistics --plain' or 'backlog statistics --json' instead.",
			);

			await Bun.write(join(TEST_DIR, "Backlog.md"), "existing export\n");
			const nonTtyExport = await $`bun ${CLI_PATH} board export Backlog.md`.cwd(TEST_DIR).nothrow().quiet();
			expect(nonTtyExport.exitCode).toBe(1);
			expect(nonTtyExport.stderr.toString()).toContain("already exists. Pass --force to overwrite");
		});
	});
});
