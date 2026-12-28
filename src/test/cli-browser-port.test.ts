import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { type ChildProcessByStdio, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { $ } from "bun";
import { Core } from "../core/backlog.ts";
import { browserUrl } from "../utils/browser-host.ts";
import {
	closeServer,
	createTestDirOutsideRepository,
	initializeFilesystemTestProject,
	listenOnEphemeralPort,
	safeCleanup,
} from "./test-utils.ts";

// This suite exercises browser assets that are embedded only in the compiled release binary.
const CLI_PATH = join(process.cwd(), "src", "cli.ts");
type BrowserProcess = ChildProcessByStdio<null, Readable, Readable>;

let TEST_DIR: string;

async function waitForBrowser(child: BrowserProcess, requestedPort: number) {
	let output = "";
	const port = await new Promise<number>((resolve, reject) => {
		const timer = setTimeout(() => {
			cleanup();
			reject(new Error(`Timed out waiting for the browser URL. Output:\n${output}`));
		}, 10000);
		const onData = (chunk: Buffer) => {
			output += chunk.toString();
			const ready = output.match(/browser interface running at http:\/\/\S+:(\d+)\r?\n/);
			if (ready) {
				cleanup();
				resolve(Number(ready[1]));
			}
		};
		const onExit = (code: number | null) => {
			cleanup();
			reject(new Error(`Process exited with code ${code} before printing the browser URL. Output:\n${output}`));
		};
		const cleanup = () => {
			clearTimeout(timer);
			child.stdout.off("data", onData);
			child.stderr.off("data", onData);
			child.off("exit", onExit);
		};

		child.stdout.on("data", onData);
		child.stderr.on("data", onData);
		child.once("exit", onExit);
	});

	// Port 0 has no expected port. Another worker can claim a probe port before the CLI binds it.
	if (requestedPort !== 0 && port !== requestedPort) {
		expect(port).toBeGreaterThan(requestedPort);
		expect(output).toContain(`Port ${requestedPort} is already in use. Using port ${port} instead.`);
	}
	return { output, port };
}

async function stopChild(child: BrowserProcess): Promise<void> {
	if (child.exitCode !== null || child.signalCode !== null) return;
	await new Promise<void>((resolve) => {
		const timer = setTimeout(() => {
			if (child.exitCode === null && child.signalCode === null) {
				child.kill("SIGKILL");
			}
			resolve();
		}, 2000);
		child.once("exit", () => {
			clearTimeout(timer);
			resolve();
		});
		child.kill();
	});
}

describe("browser command port selection", () => {
	const oldInstructions = "<!-- BACKLOG.MD GUIDELINES START -->\nOld\n<!-- BACKLOG.MD GUIDELINES END -->\n";

	beforeEach(async () => {
		TEST_DIR = await createTestDirOutsideRepository("test-cli-browser-port");

		const core = new Core(TEST_DIR);
		await initializeFilesystemTestProject(core, "Browser Port Test");
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("auto-selects the next available port without prompting in non-TTY runs", async () => {
		const { server, port } = await listenOnEphemeralPort();
		const child = spawn("bun", [CLI_PATH, "browser", "--port", String(port), "--no-open"], {
			cwd: TEST_DIR,
			env: { ...process.env, NO_COLOR: "1" },
			stdio: ["ignore", "pipe", "pipe"],
		});

		try {
			const { output, port: selectedPort } = await waitForBrowser(child, port);
			expect(selectedPort).toBeGreaterThan(port);
			expect(output).not.toContain("Start on port");
			expect(output).toContain("http://127.0.0.1:");
			expect(output).not.toContain("Opening browser");
			expect((await fetch(`http://127.0.0.1:${selectedPort}/api/tasks`)).status).toBe(200);
		} finally {
			await stopChild(child);
			await closeServer(server);
		}
	});

	it("prints the free port the system picked for --port 0 and serves tasks on it", async () => {
		const child = spawn("bun", [CLI_PATH, "browser", "--port", "0", "--no-open"], {
			cwd: TEST_DIR,
			env: { ...process.env, NO_COLOR: "1" },
			stdio: ["ignore", "pipe", "pipe"],
		});

		try {
			const { output, port } = await waitForBrowser(child, 0);
			expect(output).not.toContain("already in use");
			expect((await fetch(`http://127.0.0.1:${port}/api/tasks`)).status).toBe(200);
		} finally {
			await stopChild(child);
		}
	});

	it.each([
		{ saved: "0.0.0.0", override: undefined, remote: true },
		{ saved: "0.0.0.0", override: "127.0.0.1", remote: false },
		{ saved: "127.0.0.1", override: "0.0.0.0", remote: true },
		// The trailing dot gives loopback a name outside the server's built-in aliases.
		{ saved: "localhost.", override: undefined, remote: false },
		{ saved: "127.0.0.1", override: "localhost.", remote: false },
	])("serves tasks through the selected host and warns for remote access: %j", async ({ saved, override, remote }) => {
		const core = new Core(TEST_DIR);
		const before = await core.filesystem.loadConfig();
		if (!before) throw new Error("Missing fixture config");
		await core.filesystem.saveConfig({ ...before, browserHostname: saved });
		const probe = await listenOnEphemeralPort();
		await closeServer(probe.server);
		const child = spawn(
			"bun",
			[
				CLI_PATH,
				"browser",
				...(override ? ["--host", override] : []),
				"--port",
				String(probe.port),
				"--no-open",
				"--non-interactive",
			],
			{
				cwd: TEST_DIR,
				env: { ...process.env, NO_COLOR: "1" },
				stdio: ["ignore", "pipe", "pipe"],
			},
		);
		let stderr = "";
		child.stderr.on("data", (chunk) => {
			stderr += chunk.toString();
		});
		try {
			const { output, port } = await waitForBrowser(child, probe.port);
			expect(output).not.toContain("Opening browser");
			const url = browserUrl(override ?? saved, port);
			expect((await fetch(`${url}/api/tasks`)).status).toBe(200);
			if (remote) {
				expect(stderr).toContain("INSECURE REMOTE ACCESS");
				expect(stderr).toContain("commands");
			} else {
				expect(stderr).not.toContain("INSECURE REMOTE ACCESS");
			}
			expect(stderr).not.toContain("\u001b[");
			const config = await new Core(TEST_DIR).filesystem.loadConfig();
			expect(config?.browserHostname).toBe(saved);
		} finally {
			await stopChild(child);
		}
	});

	it("leaves instructions alone when the browser cannot open", async () => {
		const agents = join(TEST_DIR, "AGENTS.md");
		await writeFile(agents, oldInstructions);
		const result = await $`bun ${CLI_PATH} browser --port 65536 --no-open`.cwd(TEST_DIR).quiet().nothrow();
		expect(result.exitCode).toBe(1);
		expect(result.stderr.toString()).toContain("Invalid port");
		expect(await readFile(agents, "utf8")).toBe(oldInstructions);
	});

	it("refreshes existing instructions from a subdirectory even when another file is unreadable", async () => {
		const agents = join(TEST_DIR, "AGENTS.md");
		await writeFile(agents, oldInstructions);
		// An unreadable instruction file must not affect browser startup.
		await mkdir(join(TEST_DIR, "CLAUDE.md"));
		const nested = join(TEST_DIR, "src");
		await mkdir(nested);
		const probe = await listenOnEphemeralPort();
		await closeServer(probe.server);
		const child = spawn("bun", [CLI_PATH, "browser", "--port", String(probe.port), "--no-open"], {
			cwd: nested,
			env: { ...process.env, NO_COLOR: "1" },
			stdio: ["ignore", "pipe", "pipe"],
		});
		let stderr = "";
		child.stderr.on("data", (chunk) => {
			stderr += chunk.toString();
		});
		const stderrClosed = new Promise((resolve) => child.stderr.once("close", resolve));

		try {
			const { output } = await waitForBrowser(child, probe.port);
			expect(output).toContain("Updated Backlog instructions");
			expect(await readFile(agents, "utf8")).toContain("backlog.md-instructions-version:");
		} finally {
			await stopChild(child);
		}
		await stderrClosed;
		expect(stderr).toContain("CLAUDE.md");
	});

	it("documents the safe default and the one-run hostname override", async () => {
		const output = await $`bun ${CLI_PATH} browser --help`.cwd(TEST_DIR).text();

		expect(output).toContain("127.0.0.1");
		expect(output).toContain("--host <hostname>");
		expect(output).not.toContain("--file");
		expect(output).not.toContain("browserHostname");
		expect(output).toContain("INSECURE REMOTE ACCESS");
		expect(output).toContain("authentication");
		expect(output).toContain("commands");
		expect(output).toContain("not encrypted");
	});

	it("opens a workspace from BACKLOG_CWD and offers it again only on a local setup screen", async () => {
		const workspace = join(TEST_DIR, "workspace");
		const state = join(TEST_DIR, "settings");
		const product = join(workspace, "product");
		await mkdir(product, { recursive: true });
		await initializeFilesystemTestProject(new Core(product), "Product");
		await writeFile(join(workspace, "backlog.config.yml"), "projects:\n  - ./product\n");

		// Standalone startup would migrate this enclosing project. The workspace owns only its listed roots.
		const configPath = join(TEST_DIR, "backlog", "config.yml");
		const legacy = 'project_name: Outside\nmilestones: ["Previous release"]\n';
		await writeFile(configPath, legacy);
		const probe = await listenOnEphemeralPort();
		await closeServer(probe.server);
		const child = spawn("bun", [CLI_PATH, "--", "browser", "--port", String(probe.port), "--no-open"], {
			cwd: TEST_DIR,
			env: { ...process.env, BACKLOG_CWD: workspace, XDG_STATE_HOME: state },
			stdio: ["ignore", "pipe", "pipe"],
		});

		try {
			const { port } = await waitForBrowser(child, probe.port);
			const result = await fetch(`http://127.0.0.1:${port}/api/workspace`);
			const opened = await result.json();
			expect(opened).toMatchObject({
				mode: "workspace",
				projects: [{ id: "product", projectName: "Product" }],
			});
			expect(await readFile(configPath, "utf8")).toBe(legacy);
			expect(opened.reopenPath).toBeUndefined();

			const fresh = await createTestDirOutsideRepository("browser-setup");
			const setup = spawn("bun", [CLI_PATH, "browser", "--port", "0", "--no-open"], {
				cwd: fresh,
				env: { ...process.env, XDG_STATE_HOME: state },
				stdio: ["ignore", "pipe", "pipe"],
			});
			try {
				const origin = `http://127.0.0.1:${(await waitForBrowser(setup, 0)).port}`;
				const describe = async () => (await fetch(`${origin}/api/workspace`)).json();
				const offer = await describe();
				expect(offer.reopenPath).toBe(workspace);
				expect(offer.viewKey).not.toBe(opened.viewKey);
				const reopen = () => fetch(`${origin}/api/reopen`, { method: "POST" });
				expect((await reopen()).ok).toBe(true);
				const resumed = await describe();
				expect(resumed.mode).toBe("workspace");
				expect(resumed.viewKey).toBe(opened.viewKey);
				expect(resumed.projects[0].projectName).toBe("Product");
				expect(resumed.reopenPath).toBeUndefined();
				expect((await reopen()).ok).toBe(false);
				expect(await new Core(fresh).filesystem.loadConfig()).toBeNull();
			} finally {
				await stopChild(setup);
				await safeCleanup(fresh);
			}
		} finally {
			await stopChild(child);
		}
	});

	it("reports an unknown --project or an invalid projects list without opening a project", async () => {
		const workspace = join(TEST_DIR, "workspace");
		await mkdir(workspace);
		await writeFile(join(workspace, "backlog.config.yml"), "projects: wrong\n");
		const invalid = await $`bun ${CLI_PATH} browser --port 0`.cwd(workspace).nothrow().quiet();
		expect(invalid.exitCode).toBe(1);
		expect(invalid.stderr.toString()).toContain("projects");

		await writeFile(join(workspace, "backlog.config.yml"), "projects:\n  - ./product\n");
		const missing = await $`bun ${CLI_PATH} browser --project absent --port 0`.cwd(workspace).nothrow().quiet();
		expect(missing.exitCode).toBe(1);
	});

	it("launches the initialization server when run in an uninitialized directory", async () => {
		const freshDir = await createTestDirOutsideRepository("test-cli-browser-uninitialized");
		const probe = await listenOnEphemeralPort();
		await closeServer(probe.server);
		const child = spawn("bun", [CLI_PATH, "browser", "--port", String(probe.port), "--no-open"], {
			cwd: freshDir,
			env: { ...process.env, NO_COLOR: "1" },
			stdio: ["ignore", "pipe", "pipe"],
		});

		try {
			const { port } = await waitForBrowser(child, probe.port);
			const response = await fetch(`http://127.0.0.1:${port}/api/status`);
			expect(response.status).toBe(200);
			const status = (await response.json()) as { initialized: boolean; projectPath: string };
			expect(status.initialized).toBe(false);
			expect(status.projectPath).toContain("test-cli-browser-uninitialized");
		} finally {
			await stopChild(child);
			await safeCleanup(freshDir);
		}
	});
});
