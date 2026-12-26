import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;

describe("CLI search command", () => {
	const cliPath = getTestCliPath();

	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli-search");
		await mkdir(TEST_DIR, { recursive: true });

		const core = new Core(TEST_DIR);
		await initializeFilesystemTestProject(core, "Search Command Project");

		await core.createTask(
			{
				id: "task-1",
				title: "Central search integration",
				status: "To Do",
				assignee: ["@codex"],
				createdDate: "2025-09-18",
				labels: ["search"],
				dependencies: [],
				rawContent: "Implements central search module",
				description: "Implements central search module",
				modifiedFiles: ["src/web/App.tsx"],
			},
			false,
		);

		await core.createTask(
			{
				id: "task-2",
				title: "High priority follow-up",
				status: "In Progress",
				assignee: ["@codex"],
				createdDate: "2025-09-18",
				labels: ["search"],
				dependencies: [],
				rawContent: "Follow-up work",
				description: "Follow-up work",
				priority: "high",
				modifiedFiles: ["src/core/search-service.ts"],
			},
			false,
		);

		await core.filesystem.saveDocument({
			id: "doc-1",
			title: "Search Architecture Notes",
			createdDate: "2025-09-18",
			rawContent: "# Search Architecture Notes\nCentral search design",
		});

		await core.filesystem.saveDecision({
			id: "decision-1",
			title: "Adopt centralized search",
			date: "2025-09-18",
			status: "accepted",
			context: "Discussed search consolidation",
			decision: "Adopt shared Fuse index",
			consequences: "Unified search paths",
			rawContent: "## Context\nDiscussed search consolidation\n\n## Decision\nAdopt shared Fuse index",
		});
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("returns matching tasks, documents, and decisions in plain output", async () => {
		const result = await $`bun ${cliPath} search central --plain`.cwd(TEST_DIR).quiet();

		expect(result.exitCode).toBe(0);
		const stdout = result.stdout.toString();
		expect(stdout).toContain("Tasks:");
		expect(stdout).toContain("TASK-1 - Central search integration");
		expect(stdout).toContain("Documents:");
		expect(stdout).toContain("doc-1 - Search Architecture Notes");
		expect(stdout).toContain("Decisions:");
		expect(stdout).toContain("decision-1 - Adopt centralized search");
	});

	it("honors status and priority filters for task results", async () => {
		const statusResult = await $`bun ${cliPath} search follow-up --type task --status "In Progress" --plain`
			.cwd(TEST_DIR)
			.quiet();
		expect(statusResult.exitCode).toBe(0);
		const statusStdout = statusResult.stdout.toString();
		expect(statusStdout).toContain("TASK-2 - High priority follow-up");
		expect(statusStdout).not.toContain("TASK-1 - Central search integration");

		const priorityResult = await $`bun ${cliPath} search follow-up --type task --priority high --plain`
			.cwd(TEST_DIR)
			.quiet();
		expect(priorityResult.exitCode).toBe(0);
		const priorityStdout = priorityResult.stdout.toString();
		expect(priorityStdout).toContain("TASK-2 - High priority follow-up");
	});

	it("rejects a status that the project does not have", async () => {
		const result = await $`bun ${cliPath} search central --status Bogus --json`.cwd(TEST_DIR).nothrow().quiet();

		expect(result.exitCode).toBe(1);
		expect(result.stdout.toString()).toBe("");
		expect(result.stderr.toString()).toContain("Invalid status: Bogus. Valid statuses are: To Do, In Progress, Done");
	});

	it("applies result limit", async () => {
		const result = await $`bun ${cliPath} search search --plain --limit 1`.cwd(TEST_DIR).quiet();
		expect(result.exitCode).toBe(0);
		const stdout = result.stdout.toString();
		const taskMatches = stdout.match(/TASK-\d+ -/g) || [];
		expect(taskMatches.length).toBeLessThanOrEqual(1);
	});

	it("rejects invalid result limits with a help hint", async () => {
		const result = await $`bun ${cliPath} search search --plain --limit 0`.cwd(TEST_DIR).nothrow().quiet();
		const output = result.stdout.toString() + result.stderr.toString();

		expect(result.exitCode).toBe(1);
		expect(output).toContain("--limit must be a positive integer (1 or greater).");
		expect(output).toContain("Try 'backlog search --help' for options.");
	});

	it("finds tasks by modified file path", async () => {
		const queryResult = await $`bun ${cliPath} search "src/web/App.tsx" --type task --plain`.cwd(TEST_DIR).quiet();
		expect(queryResult.exitCode).toBe(0);
		const queryStdout = queryResult.stdout.toString();
		expect(queryStdout).toContain("TASK-1 - Central search integration");

		const filterResult = await $`bun ${cliPath} search --modified-file core/search-service --plain`
			.cwd(TEST_DIR)
			.quiet();
		expect(filterResult.exitCode).toBe(0);
		const filterStdout = filterResult.stdout.toString();
		expect(filterStdout).toContain("TASK-2 - High priority follow-up");
		expect(filterStdout).not.toContain("TASK-1 - Central search integration");
		expect(filterStdout).not.toContain("Documents:");
	});

	it("filters by assignee and labels across single-project and workspace CLI search", async () => {
		const core = new Core(TEST_DIR);
		await core.createTask(
			{
				id: "task-3",
				title: "OAuth search audit",
				status: "To Do",
				assignee: ["@sara"],
				createdDate: "2025-09-18",
				labels: ["search", "security"],
				dependencies: [],
				rawContent: "Central search security audit",
				description: "Central search security audit",
			},
			false,
		);
		await core.filesystem.saveDocument({
			id: "doc-2",
			title: "Search Security Runbook",
			createdDate: "2025-09-18",
			labels: ["search", "security"],
			rawContent: "# Search Security Runbook\nCentral security policy",
		});

		const assigneeOut = (await $`bun ${cliPath} search central -a @sara --plain`.cwd(TEST_DIR).text()).trim();
		expect(assigneeOut).toContain("TASK-3 - OAuth search audit");
		expect(assigneeOut).not.toContain("TASK-1");
		expect(assigneeOut).not.toContain("Documents:");
		expect(assigneeOut).not.toContain("Decisions:");

		const labelsOut = (await $`bun ${cliPath} search central -l search,security --plain`.cwd(TEST_DIR).text()).trim();
		expect(labelsOut).toContain("TASK-3 - OAuth search audit");
		expect(labelsOut).not.toContain("TASK-1");
		expect(labelsOut).toContain("doc-2 - Search Security Runbook");
		expect(labelsOut).not.toContain("doc-1");
		expect(labelsOut).not.toContain("Decisions:");

		const badAssigneeType = await $`bun ${cliPath} search central -a @sara --type document --plain`
			.cwd(TEST_DIR)
			.nothrow()
			.quiet();
		expect(badAssigneeType.exitCode).toBe(1);
		expect(badAssigneeType.stderr.toString()).toContain("--assignee filters task results.");

		const badLabelType = await $`bun ${cliPath} search central -l security --type decision --plain`
			.cwd(TEST_DIR)
			.nothrow()
			.quiet();
		expect(badLabelType.exitCode).toBe(1);
		expect(badLabelType.stderr.toString()).toContain("--labels filters task and document results.");

		const workspaceDir = createUniqueTestDir("test-cli-workspace-search-filters");
		await mkdir(join(workspaceDir, "backlog"), { recursive: true });
		try {
			const relProjectPath = relative(workspaceDir, TEST_DIR).replace(/\\/g, "/");
			await Bun.write(
				join(workspaceDir, "backlog", "config.yml"),
				`project_name: "Search WS"\nprojects: ["${relProjectPath}"]\n`,
			);
			const wsAssignee = await $`bun ${cliPath} search central -a @sara --plain`.cwd(workspaceDir).text();
			expect(wsAssignee).toContain("TASK-3");
			expect(wsAssignee).not.toContain("TASK-1");
			expect(wsAssignee).not.toContain("doc-2");

			const wsLabels = await $`bun ${cliPath} search central -l search,security --plain`.cwd(workspaceDir).text();
			expect(wsLabels).toContain("TASK-3");
			expect(wsLabels).toContain("doc-2");
			expect(wsLabels).not.toContain("decision-1");
		} finally {
			await safeCleanup(workspaceDir);
		}
	});
});
