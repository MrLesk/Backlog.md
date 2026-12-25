import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { chmod, mkdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { FileSystem } from "../file-system/operations.ts";
import { BacklogServer } from "../server/index.ts";
import { closeServer, createTestDirOutsideRepository, listenOnEphemeralPort, safeCleanup } from "./test-utils.ts";

// The browser reads and opens files of the project through /api/project-file. These tests run a real server on a
// temporary project with a folder beside it, "outside", that the browser must never reach.

const SECRET = "Content outside the project";
const isWindows = process.platform === "win32";

let testRoot: string;
let projectRoot: string;
let outsideRoot: string;
let server: BacklogServer | null = null;
let port: number;
let originalEditor: string | undefined;

async function startServer(): Promise<void> {
	const { server: probe, port: freePort } = await listenOnEphemeralPort();
	await closeServer(probe);
	port = freePort;
	server = new BacklogServer(projectRoot);
	await server.start(port, false);
}

async function readProjectFile(
	path: string,
): Promise<{ status: number; body: { path?: string; content?: string; error?: string } }> {
	const response = await fetch(`http://127.0.0.1:${port}/api/project-file?path=${encodeURIComponent(path)}`);
	return { status: response.status, body: await response.json() };
}

async function openInEditor(path: string): Promise<{ status: number; body: { error?: string; path?: string } }> {
	const response = await fetch(`http://127.0.0.1:${port}/api/project-file/open-in-editor`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ path }),
	});
	return { status: response.status, body: await response.json() };
}

/** A GET with a Host header that fetch would not send, as a page on another name pointed at this machine would. */
async function statusWithHost(path: string, host: string): Promise<number> {
	return await new Promise((resolve, reject) => {
		const request = httpRequest({ hostname: "127.0.0.1", port, path, headers: { Host: host } }, (response) => {
			response.resume();
			resolve(response.statusCode ?? 0);
		});
		request.on("error", reject);
		request.end();
	});
}

/**
 * A stand-in editor: a shell script that writes its working directory and its file argument to a log, then runs
 * `rest` (for example "exit 3"). The server starts it like the editor the person configured.
 */
async function fakeEditor(name: string, rest = "exit 0"): Promise<{ command: string; log: string }> {
	const folder = join(testRoot, "editors");
	await mkdir(folder, { recursive: true });
	const command = join(folder, name);
	const log = join(folder, `${name}.log`);
	await writeFile(command, `#!/bin/sh\nprintf '%s\\n%s\\n' "$(pwd -P)" "$1" > '${log}'\n${rest}\n`);
	await chmod(command, 0o755);
	return { command, log };
}

async function exists(path: string): Promise<boolean> {
	return await Bun.file(path).exists();
}

beforeEach(async () => {
	testRoot = await createTestDirOutsideRepository("server-project-files");
	projectRoot = join(testRoot, "project");
	outsideRoot = join(testRoot, "outside");
	await mkdir(join(projectRoot, "src"), { recursive: true });
	await mkdir(outsideRoot, { recursive: true });
	const filesystem = new FileSystem(projectRoot);
	await filesystem.ensureBacklogStructure();
	await filesystem.saveConfig({
		projectName: "Project Files",
		statuses: ["To Do", "Done"],
		labels: [],
		dateFormat: "yyyy-mm-dd",
		remoteOperations: false,
		checkActiveBranches: false,
	});
	await writeFile(join(projectRoot, "src", "app.ts"), "export const answer = 42;\n");
	await writeFile(join(outsideRoot, "secret.txt"), SECRET);
	originalEditor = process.env.EDITOR;
	delete process.env.EDITOR;
});

afterEach(async () => {
	if (server) {
		await server.stop();
		server = null;
	}
	if (originalEditor === undefined) delete process.env.EDITOR;
	else process.env.EDITOR = originalEditor;
	await safeCleanup(testRoot);
});

describe("Reading a project file for the viewer", () => {
	it("reads the same relative file from the project selected by each Core", async () => {
		await mkdir(join(outsideRoot, "src"));
		await writeFile(join(outsideRoot, "src", "app.ts"), "export const answer = 17;\n");
		const first = new Core(projectRoot);
		const second = new Core(outsideRoot);

		expect((await first.readProjectFile("src/app.ts")).content).toBe("export const answer = 42;\n");
		expect((await second.readProjectFile("src/app.ts")).content).toBe("export const answer = 17;\n");
	});
	it("reads a file by its path from the project root and by its absolute path", async () => {
		await startServer();

		expect(await readProjectFile("src/app.ts")).toEqual({
			status: 200,
			body: { path: "src/app.ts", content: "export const answer = 42;\n" },
		});
		const absolute = await readProjectFile(join(projectRoot, "src", "app.ts"));
		expect(absolute.status).toBe(200);
		expect(absolute.body.content).toBe("export const answer = 42;\n");
	});

	it("opens the current task file after a commit and a staged rename until the recorded path exists again", async () => {
		await $`git init -b main`.cwd(projectRoot).quiet();
		await $`git add src`.cwd(projectRoot).quiet();
		await $`git commit -m initial`.cwd(projectRoot).quiet();
		await $`git mv src/app.ts src/listing.ts`.cwd(projectRoot).quiet();
		await $`git commit -m moved`.cwd(projectRoot).quiet();
		await $`git mv src/listing.ts "src/current app.ts"`.cwd(projectRoot).quiet();
		const editor = isWindows ? null : await fakeEditor("editor");
		if (editor) process.env.EDITOR = editor.command;
		await startServer();

		if (editor) {
			expect((await openInEditor("src/app.ts")).status).toBe(200);
			expect(await readFile(editor.log, "utf8")).toContain(await realpath(join(projectRoot, "src/current app.ts")));
		}
		expect(await readProjectFile("src/app.ts")).toEqual({
			status: 200,
			body: { path: "src/current app.ts", content: "export const answer = 42;\n" },
		});

		await writeFile(join(projectRoot, "src/app.ts"), "new file");
		expect((await readProjectFile("src/app.ts")).body).toEqual({ path: "src/app.ts", content: "new file" });
	});

	it("refuses a path that leads out of the project", async () => {
		await startServer();

		for (const path of ["../outside/secret.txt", "src/../../outside/secret.txt", join(outsideRoot, "secret.txt")]) {
			const { status, body } = await readProjectFile(path);
			expect(status).toBe(403);
			expect(body.error).toBe(`${path} is outside the project folder.`);
			expect(JSON.stringify(body)).not.toContain(SECRET);
		}
	});

	it.skipIf(isWindows)("refuses a symbolic link to a file outside the project", async () => {
		await symlink(join(outsideRoot, "secret.txt"), join(projectRoot, "src", "secret-link.txt"));
		await startServer();

		const { status, body } = await readProjectFile("src/secret-link.txt");
		expect(status).toBe(403);
		expect(JSON.stringify(body)).not.toContain(SECRET);
	});

	it("refuses a file in a linked folder outside the project", async () => {
		await symlink(outsideRoot, join(projectRoot, "linked-outside"), "junction");
		await startServer();

		const { status, body } = await readProjectFile("linked-outside/secret.txt");
		expect(status).toBe(403);
		expect(JSON.stringify(body)).not.toContain(SECRET);
	});

	it("reads the same file as the host filesystem when a parent segment follows a linked folder", async () => {
		await mkdir(join(projectRoot, "samples", "nested"), { recursive: true });
		await symlink(join(projectRoot, "samples", "nested"), join(projectRoot, "examples"), "junction");
		await writeFile(join(projectRoot, "guide.md"), "Project guide");
		await writeFile(join(projectRoot, "samples", "guide.md"), "Sample guide");
		const path = "examples/../guide.md";

		const core = new Core(projectRoot);
		expect((await core.readProjectFile(path)).content).toBe(await readFile(`${projectRoot}/${path}`, "utf8"));
	});

	it("follows a linked folder that stays inside the project", async () => {
		await symlink(join(projectRoot, "src"), join(projectRoot, "linked-src"), "junction");
		await startServer();

		const { status, body } = await readProjectFile("linked-src/app.ts");
		expect(status).toBe(200);
		expect(body.content).toBe("export const answer = 42;\n");
	});

	it.skipIf(isWindows)("follows a linked file that stays inside the project", async () => {
		await symlink(join(projectRoot, "src", "app.ts"), join(projectRoot, "app-link.ts"));
		await startServer();

		const { status, body } = await readProjectFile("app-link.ts");
		expect(status).toBe(200);
		expect(body.content).toBe("export const answer = 42;\n");
	});

	it.skipIf(isWindows)("answers at once for links that form a loop", async () => {
		await symlink(join(projectRoot, "loop-b"), join(projectRoot, "loop-a"));
		await symlink(join(projectRoot, "loop-a"), join(projectRoot, "loop-b"));
		await symlink(join(projectRoot, "self"), join(projectRoot, "self"));
		await startServer();

		expect(await readProjectFile("loop-a")).toEqual({
			status: 422,
			body: { error: "loop-a cannot be opened: its symbolic links form a loop." },
		});
		expect((await readProjectFile("self")).status).toBe(422);
	});

	it("says when a file is not in this checkout, also for a link to a missing file", async () => {
		if (!isWindows) await symlink(join(projectRoot, "gone.ts"), join(projectRoot, "dangling.ts"));
		await startServer();

		expect(await readProjectFile("src/missing.ts")).toEqual({
			status: 404,
			body: { error: "src/missing.ts is not in this checkout." },
		});
		if (!isWindows) expect((await readProjectFile("dangling.ts")).status).toBe(404);
	});

	it("does not show a folder, a binary file or a file over the size limit", async () => {
		await writeFile(join(projectRoot, "image.png"), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x0d]));
		await writeFile(join(projectRoot, "large.log"), "x".repeat(1024 * 1024 + 1));
		await startServer();

		expect(await readProjectFile("src")).toEqual({ status: 422, body: { error: "src is a folder, not a file." } });
		expect(await readProjectFile("image.png")).toEqual({
			status: 422,
			body: { error: "image.png is a binary file, so the viewer does not show it." },
		});
		expect(await readProjectFile("large.log")).toEqual({
			status: 422,
			body: { error: "large.log is 1.1 MB. The viewer shows files up to 1 MB." },
		});
	});

	it("rejects cross-site requests to read a file or open it in the editor", async () => {
		await startServer();
		const editor = isWindows ? null : await fakeEditor("cross-site-editor");
		if (editor) process.env.EDITOR = editor.command;

		expect(await statusWithHost("/api/project-file?path=src/app.ts", `attacker.example:${port}`)).toBe(403);
		const read = await fetch(`http://127.0.0.1:${port}/api/project-file?path=src/app.ts`, {
			headers: { Origin: "http://attacker.example" },
		});
		expect(read.status).toBe(403);
		const open = await fetch(`http://127.0.0.1:${port}/api/project-file/open-in-editor`, {
			method: "POST",
			headers: { Origin: "http://attacker.example", "Content-Type": "application/json" },
			body: JSON.stringify({ path: "src/app.ts" }),
		});
		expect(open.status).toBe(403);
		if (editor) expect(await exists(editor.log)).toBe(false);
	});
});

describe.skipIf(isWindows)("Opening a file in the editor", () => {
	it("waits for Rider to save a terminal task edit but launches it directly from the browser", async () => {
		const editor = await fakeEditor("rider", 'if [ "$1" = "--wait" ]; then echo "Saved in Rider" >> "$2"; fi');
		process.env.EDITOR = editor.command;
		const core = new Core(projectRoot);
		const { task, filePath } = await core.createTaskFromInput({ title: "Original" }, false);
		if (!filePath) throw new Error("Missing task file");

		const result = await core.editTaskInTui(task.id, undefined);
		expect(result.changed).toBe(true);
		expect(await readFile(filePath, "utf8")).toContain("Saved in Rider");

		await startServer();
		expect((await openInEditor("src/app.ts")).status).toBe(200);
		expect(await readFile(editor.log, "utf8")).toContain(await realpath(join(projectRoot, "src", "app.ts")));
	});

	it("starts the editor the CLI would use on the file, in the project folder", async () => {
		const editor = await fakeEditor("editor");
		process.env.EDITOR = "../editors/editor";
		await startServer();

		expect(await openInEditor("src/app.ts")).toEqual({ status: 200, body: { success: true } } as never);
		const [workingDirectory, file] = (await readFile(editor.log, "utf8")).trim().split("\n");
		expect(workingDirectory).toBe(await realpath(projectRoot));
		expect(file).toBe(await realpath(join(projectRoot, "src", "app.ts")));
	});

	it("names a terminal editor and where it was set instead of starting it", async () => {
		const editor = await fakeEditor("nano");
		const filesystem = new FileSystem(projectRoot);
		const config = await filesystem.loadConfig();
		if (!config) throw new Error("The test project has no configuration.");
		await filesystem.saveConfig({ ...config, defaultEditor: editor.command });
		await startServer();

		const { status, body } = await openInEditor("src/app.ts");
		expect(status).toBe(422);
		expect(body.error).toBe(
			"nano runs in a terminal, so the browser cannot open it. It is set by defaultEditor in the Backlog.md configuration.",
		);
		expect(body.path).toBe("src/app.ts");
		expect(await exists(editor.log)).toBe(false);
	});

	it("reports an editor that is not installed or stops with an error at once", async () => {
		await startServer();

		process.env.EDITOR = "backlog-test-editor-that-does-not-exist --wait";
		expect((await openInEditor("src/app.ts")).body.error).toBe(
			"backlog-test-editor-that-does-not-exist is not installed or not on the PATH of the server. " +
				"It is set by the EDITOR environment variable.",
		);

		const failing = await fakeEditor("failing-editor", "exit 3");
		process.env.EDITOR = failing.command;
		const { status, body } = await openInEditor("src/app.ts");
		expect(status).toBe(422);
		expect(body.error).toStartWith(`${failing.command} stopped with exit code 3.`);
	});

	it("answers without waiting for an editor that keeps running", async () => {
		const pidFile = join(testRoot, "editor.pid");
		const editor = await fakeEditor("waiting-editor", `echo $$ > '${pidFile}'\nexec sleep 30`);
		process.env.EDITOR = editor.command;
		await startServer();

		const started = performance.now();
		try {
			expect((await openInEditor("src/app.ts")).status).toBe(200);
			expect(performance.now() - started).toBeLessThan(3000);
		} finally {
			const pid = Number((await readFile(pidFile, "utf8").catch(() => "")).trim());
			if (pid) process.kill(pid);
		}
	});

	it("applies the viewer's rules on which files can be opened", async () => {
		const editor = await fakeEditor("editor");
		process.env.EDITOR = editor.command;
		await startServer();

		expect(await openInEditor("../outside/secret.txt")).toEqual({
			status: 403,
			body: { error: "../outside/secret.txt is outside the project folder.", path: "../outside/secret.txt" },
		});
		expect((await openInEditor("src/missing.ts")).status).toBe(404);
		expect(await exists(editor.log)).toBe(false);
	});

	it("opens the file of a document or a decision, found by its ID", async () => {
		const editor = await fakeEditor("editor");
		process.env.EDITOR = editor.command;
		const core = new Core(projectRoot);
		const { id: documentId } = await core.createDocumentFromInput({ title: "Runbook", content: "Steps." });
		const { id: decisionId } = await core.createDecisionFromInput({ title: "Use Bun" });
		// The records as listed from disk, which name their files.
		const document = await core.getDocument(documentId);
		const decision = await core.getDecision(decisionId);
		if (!document || !decision) throw new Error("The document and the decision were not created.");
		await startServer();

		const documentResponse = await fetch(`http://127.0.0.1:${port}/api/docs/${document.id}/open-in-editor`, {
			method: "POST",
		});
		expect(documentResponse.status).toBe(200);
		const documentFile = (await readFile(editor.log, "utf8")).trim().split("\n")[1];
		expect(documentFile).toBe(core.filesystem.contentRecordFilePath("document", document));

		const decisionResponse = await fetch(`http://127.0.0.1:${port}/api/decisions/${decision.id}/open-in-editor`, {
			method: "POST",
		});
		expect(decisionResponse.status).toBe(200);
		const decisionFile = (await readFile(editor.log, "utf8")).trim().split("\n")[1];
		expect(decisionFile).toBe(core.filesystem.contentRecordFilePath("decision", decision));

		const unknown = await fetch(`http://127.0.0.1:${port}/api/docs/doc-404/open-in-editor`, { method: "POST" });
		expect(unknown.status).toBe(404);
	});
});
