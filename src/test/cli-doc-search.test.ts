import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

let TEST_DIR: string;

describe("CLI doc search command", () => {
	const cliPath = getTestCliPath();

	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli-doc-search");
		await mkdir(TEST_DIR, { recursive: true });

		const core = new Core(TEST_DIR);
		await initializeFilesystemTestProject(core, "Doc Search Project");

		await core.createDocument(
			{
				id: "doc-1",
				title: "Architecture Overview",
				type: "guide",
				createdDate: "2026-06-13",
				rawContent: "Service topology and indexing architecture details.",
				tags: ["architecture", "search"],
			},
			false,
			"guides",
		);

		await core.createDocument(
			{
				id: "doc-2",
				title: "Architecture Runbook",
				type: "specification",
				createdDate: "2026-06-13",
				rawContent: "Operational architecture procedures.",
			},
			false,
			"runbooks",
		);

		await core.createDocument(
			{
				id: "doc-3",
				title: "Support Playbook",
				type: "other",
				createdDate: "2026-06-13",
				rawContent: "Customer support response steps.",
			},
			false,
		);
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("searches documents with plain agent-readable identity and follow-up context", async () => {
		const result = await $`bun ${cliPath} doc search architecture`.cwd(TEST_DIR).quiet();

		expect(result.exitCode).toBe(0);
		const stdout = result.stdout.toString();
		expect(stdout).toContain("Documents:");
		expect(stdout).toContain(
			"doc-1 - Architecture Overview (path: guides/doc-1 - Architecture-Overview.md, type: guide, tags: architecture, search)",
		);
		expect(stdout).toContain("View: backlog doc view doc-1");
		expect(stdout).toMatch(/\[score [0-1]\.\d{3}]/);
		expect(stdout).not.toContain("Support Playbook");
	});

	it("returns a usable docs-relative selector for an ordinary Markdown file", async () => {
		const parent = "Team docs";
		const path = `${parent}/README.md`;
		const selector = `./${path}`;
		const folder = join(TEST_DIR, "backlog", "docs", parent);
		await mkdir(folder, { recursive: true });
		await Bun.write(
			join(folder, "README.md"),
			"---\ntitle: Deployment instructions\naudience: maintainers\n---\n\nRelease steps.\n",
		);

		const list = await $`bun ${cliPath} doc list --plain`.cwd(TEST_DIR).quiet();
		expect(list.stdout.toString()).toContain(`${selector} - Deployment instructions`);
		const search = await $`bun ${cliPath} doc search "Deployment instructions"`.cwd(TEST_DIR).quiet();
		expect(search.stdout.toString()).toContain(`View: backlog doc view '${selector}'`);
		const json = await $`bun ${cliPath} search "Deployment instructions" --type document --json`.cwd(TEST_DIR).json();
		expect(json.results).toContainEqual({
			type: "document",
			data: { kind: "file", id: null, selector, path: `backlog/docs/${path}`, title: "Deployment instructions" },
		});

		const update = await $`bun ${cliPath} doc update ${selector} --title "Deploy safely"`.cwd(TEST_DIR).quiet();
		expect(update.stdout.toString()).toContain(`Updated document ${selector}`);
		const view = await $`bun ${cliPath} doc view ${selector} --plain`.cwd(TEST_DIR).quiet();
		expect(view.stdout.toString()).toContain("Deploy safely");
		expect(view.stdout.toString()).toContain("Release steps.");
	});

	it("prints distinct follow-up commands for a managed ID and a matching filename", async () => {
		const docs = new Core(TEST_DIR).filesystem.docsDir;
		await Bun.write(
			join(docs, "managed.md"),
			"---\nid: doc-release.md\ntitle: Release policy\n---\nManaged instructions.",
		);
		await Bun.write(join(docs, "doc-release.md"), "---\ntitle: Release guide\n---\nFile instructions.");

		const search = await $`bun ${cliPath} doc search Release`.cwd(TEST_DIR).text();
		expect(search).toContain("View: backlog doc view doc-release.md");
		expect(search).toContain("View: backlog doc view ./doc-release.md");
		const managed = await $`bun ${cliPath} doc view doc-release.md --plain`.cwd(TEST_DIR).text();
		const file = await $`bun ${cliPath} doc view ./doc-release.md --plain`.cwd(TEST_DIR).text();
		expect(managed).toContain("Managed instructions.");
		expect(file).toContain("File instructions.");
	});

	it("prints a query-specific no-result message", async () => {
		const result = await $`bun ${cliPath} doc search zzzzzzzz`.cwd(TEST_DIR).quiet();

		expect(result.exitCode).toBe(0);
		expect(result.stdout.toString().trim()).toBe('No documents found for "zzzzzzzz".');
	});

	it("limits document search results", async () => {
		const result = await $`bun ${cliPath} doc search architecture --limit 1`.cwd(TEST_DIR).quiet();

		expect(result.exitCode).toBe(0);
		const stdout = result.stdout.toString();
		const documentLines = stdout.match(/^ {2}doc-/gm) ?? [];
		expect(documentLines).toHaveLength(1);
		expect(stdout).toContain("View: backlog doc view");
	});

	it("rejects missing or invalid query and limit inputs", async () => {
		const missingQuery = await $`bun ${cliPath} doc search`.cwd(TEST_DIR).nothrow().quiet();
		const emptyQuery = await $`bun ${cliPath} doc search ${""}`.cwd(TEST_DIR).nothrow().quiet();
		const longQuery = await $`bun ${cliPath} doc search ${"a".repeat(201)}`.cwd(TEST_DIR).nothrow().quiet();
		const zeroLimit = await $`bun ${cliPath} doc search architecture --limit 0`.cwd(TEST_DIR).nothrow().quiet();
		const highLimit = await $`bun ${cliPath} doc search architecture --limit 101`.cwd(TEST_DIR).nothrow().quiet();
		const textLimit = await $`bun ${cliPath} doc search architecture --limit many`.cwd(TEST_DIR).nothrow().quiet();

		const missingQueryOutput = missingQuery.stdout.toString() + missingQuery.stderr.toString();
		const emptyQueryOutput = emptyQuery.stdout.toString() + emptyQuery.stderr.toString();
		const longQueryOutput = longQuery.stdout.toString() + longQuery.stderr.toString();
		const zeroLimitOutput = zeroLimit.stdout.toString() + zeroLimit.stderr.toString();
		const highLimitOutput = highLimit.stdout.toString() + highLimit.stderr.toString();
		const textLimitOutput = textLimit.stdout.toString() + textLimit.stderr.toString();

		expect(missingQuery.exitCode).not.toBe(0);
		expect(missingQueryOutput).toContain("missing required argument 'query'");
		expect(missingQueryOutput).toContain("Run with --help");
		expect(emptyQuery.exitCode).not.toBe(0);
		expect(emptyQueryOutput).toContain("Query is required");
		expect(longQuery.exitCode).not.toBe(0);
		expect(longQueryOutput).toContain("Query must be 200 characters or fewer.");
		expect(zeroLimit.exitCode).not.toBe(0);
		expect(zeroLimitOutput).toContain("Limit must be an integer between 1 and 100.");
		expect(highLimit.exitCode).not.toBe(0);
		expect(highLimitOutput).toContain("Limit must be an integer between 1 and 100.");
		expect(textLimit.exitCode).not.toBe(0);
		expect(textLimitOutput).toContain("Invalid limit: many.");
	});

	it("documents the input schema and output shape in help", async () => {
		const help = await $`bun ${cliPath} doc search --help`.cwd(TEST_DIR).text();

		expect(help).toContain("Input schema:");
		expect(help).toContain("Required fields:");
		expect(help).toContain("query: String");
		expect(help).toContain("Optional fields:");
		expect(help).toContain("limit: Integer");
		expect(help).toContain("Reads:");
		expect(help).toContain("Writes:");
		expect(help).toContain("None; this is a read-only command");
		expect(help).toContain("Output:");
		expect(help).toContain("Plain text Documents list");
		expect(help).toContain('backlog doc search "architecture"');
		expect(help).toContain('backlog doc search "runbook" --limit 5');
	});
});
