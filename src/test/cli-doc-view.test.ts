import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../index.ts";
import { getTestCliPath } from "./test-cli.ts";
import {
	createUniqueTestDir,
	HAS_PSEUDO_TERMINAL,
	initializeFilesystemTestProject,
	runCliInPseudoTerminal,
	safeCleanup,
} from "./test-utils.ts";

let TEST_DIR: string;

describe("CLI doc view command", () => {
	const cliPath = getTestCliPath();

	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli-doc-view");
		await mkdir(TEST_DIR, { recursive: true });

		const core = new Core(TEST_DIR);
		await initializeFilesystemTestProject(core, "Doc View Project");

		await core.createDocument({
			id: "doc-1",
			title: "Architecture Overview",
			type: "guide",
			createdDate: "2026-07-04",
			rawContent: "Service topology and indexing architecture details.",
		});
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it.each([false, true])("fails for a missing document (plain: %s)", async (plain) => {
		const options = plain ? ["--plain"] : [];
		const result = await $`bun ${cliPath} doc view doc-9999 ${options}`.cwd(TEST_DIR).quiet().nothrow();

		expect(result.exitCode).toBe(1);
		expect(result.stdout.toString()).toBe("");
		expect(result.stderr.toString()).toBe("Document doc-9999 not found.\n");
	});

	it("prints document content with --plain", async () => {
		const result = await $`bun ${cliPath} doc view doc-1 --plain`.cwd(TEST_DIR).quiet();

		expect(result.exitCode).toBe(0);
		const stdout = result.stdout.toString();
		expect(stdout).toContain("Architecture Overview");
		expect(stdout).toContain("Service topology and indexing architecture details.");
	});

	it.skipIf(!HAS_PSEUDO_TERMINAL)("opens the chosen README among equal document titles", async () => {
		const docs = new Core(TEST_DIR).filesystem.docsDir;
		for (const folder of ["clients", "services/{bold}"]) {
			await mkdir(join(docs, folder), { recursive: true });
			await Bun.write(join(docs, folder, "README.md"), `---\ntitle: API\n---\n\nhttps://example.org/${folder}\n`);
		}

		const viewer = await runCliInPseudoTerminal(
			cliPath,
			["doc", "list"],
			TEST_DIR,
			{ question: "Select", keys: "j\r" },
			{ question: "https://example.org/services", keys: "q" },
		);

		expect(viewer.output).toContain("clients/README.md");
		expect(viewer.output).toContain("services/{bold}/README.md");
		expect(viewer.output).toContain("https://example.org/services");
		expect(viewer.timedOut).toBe(false);
		expect(viewer.exitCode).toBe(0);
	});

	it.skipIf(!HAS_PSEUDO_TERMINAL).each([
		["End", "\u001b[F"],
		["the mouse wheel", "\u001b[<65;10;10M"],
	])("scrolls to the last line of a long document with %s", async (_control, keys) => {
		const content = ["StartOfDocument", ...Array(40).fill("."), "EndOfDocument"].join("\n");
		await new Core(TEST_DIR).updateDocumentFromInput({ id: "doc-1", content }, false);

		const viewer = await runCliInPseudoTerminal(
			cliPath,
			["doc", "view", "doc-1"],
			TEST_DIR,
			{ question: "StartOfDocument", keys },
			{ question: "EndOfDocument", keys: "q" },
		);

		expect(viewer.timedOut).toBe(false);
		expect(viewer.exitCode).toBe(0);
		expect(viewer.output).toContain("EndOfDocument");
	});

	it.skipIf(!HAS_PSEUDO_TERMINAL)("edits an ordinary document from the terminal reader", async () => {
		const file = join(new Core(TEST_DIR).filesystem.docsDir, ".guide.md");
		await Bun.write(file, "# Original title\n\nKeep these steps.");
		const viewer = await runCliInPseudoTerminal(
			cliPath,
			["doc", "view", "./.guide.md"],
			TEST_DIR,
			{ question: "Edit", keys: "e" },
			{ question: "Document title", keys: " revised\r" },
			{ question: "Document body", keys: " More.\t\r" },
			{ question: "More.", keys: "q" },
		);
		expect(viewer.timedOut).toBe(false);
		expect(viewer.exitCode).toBe(0);
		expect(await Bun.file(file).text()).toBe(
			"---\ntitle: Original title revised\n---\n# Original title\n\nKeep these steps. More.",
		);
	});

	it("falls back to plain output without --plain when not attached to a TTY", async () => {
		const result = await $`bun ${cliPath} doc view doc-1`.cwd(TEST_DIR).quiet();

		expect(result.exitCode).toBe(0);
		const stdout = result.stdout.toString();
		expect(stdout).toContain("Service topology and indexing architecture details.");
		expect(stdout).not.toContain("[");
	});
});
