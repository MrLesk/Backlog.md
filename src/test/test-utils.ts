/**
 * Test utilities for creating isolated test environments
 * Designed to handle Windows-specific file system quirks and prevent parallel test interference
 */

import type { ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { chmod, copyFile, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { $ } from "bun";
import type { Core } from "../core/backlog.ts";
import { initializeProject as initializeProjectShared } from "../core/init.ts";
import type { FileSystem } from "../file-system/operations.ts";
import type { GitTreeBlob } from "../git/operations.ts";
import { serializeTask } from "../markdown/serializer.ts";
import type { BacklogServer } from "../server/index.ts";
import type { Task } from "../types/index.ts";

export function standaloneProjectOf(server: BacklogServer | null) {
	if (!server?.standaloneProject) throw new Error("Expected a single-project test server.");
	return server.standaloneProject;
}

const CANONICAL_TMP_DIR = realpathSync.native(tmpdir());

/**
 * Creates a unique test directory name outside the repository to avoid conflicts in parallel
 * execution and prevent parent-directory backlog discovery from ever reaching the live repository.
 */
export function createUniqueTestDir(prefix: string): string {
	const uuid = randomUUID().slice(0, 8); // Short UUID for readability
	const timestamp = Date.now().toString(36); // Base36 timestamp
	const pid = process.pid.toString(36); // Process ID for additional uniqueness
	return join(CANONICAL_TMP_DIR, "backlog-tests", `${prefix}-${timestamp}-${pid}-${uuid}`);
}

/**
 * Creates a test project directory outside the repository, for tests that run destructive CLI
 * commands. The CLI finds its project by walking up from the working directory, so a command that
 * outlives a directory under the repository's own tmp/ would act on the repository's backlog.
 */
export async function createTestDirOutsideRepository(prefix: string): Promise<string> {
	return await mkdtemp(join(CANONICAL_TMP_DIR, `${prefix}-`));
}

export async function commitSamePathBranchTaskVariant(
	core: Core,
	localTask: Task,
	branchTask: Task,
	distinctBranchPath?: string,
): Promise<void> {
	const taskPath = await core.filesystem.saveTask(localTask);
	await $`git add .`.cwd(core.filesystem.rootDir).quiet();
	await $`git commit -m "Add local task"`.cwd(core.filesystem.rootDir).quiet();

	await $`git switch -c progressed-task-variant`.cwd(core.filesystem.rootDir).quiet();
	if (distinctBranchPath) {
		await $`git rm -- ${taskPath}`.cwd(core.filesystem.rootDir).quiet();
	}
	const branchTaskPath = distinctBranchPath ?? taskPath;
	await Bun.write(branchTaskPath, serializeTask(branchTask));
	await $`git add -- ${branchTaskPath}`.cwd(core.filesystem.rootDir).quiet();
	await $`git commit -m "Progress padded task variant"`.cwd(core.filesystem.rootDir).quiet();
	await $`git switch main`.cwd(core.filesystem.rootDir).quiet();
}

/**
 * Give each mocked commit/path a distinct blob ID unless a test explicitly shares content.
 */
export function treeBlobs(commit: string, ...paths: string[]): Map<string, GitTreeBlob> {
	return new Map(paths.map((path) => [path, { id: `${commit}:${path}`, isSymlink: false }]));
}

/**
 * Sleep utility for tests that need to wait
 */
export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Rejects if an operation does not settle in time and always clears its timer
 * when the operation resolves or rejects first.
 */
export function withTimeout<T>(operation: Promise<T>, label: string, timeoutMs: number): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => {
			clearTimeout(timer);
			reject(new Error(`Timed out waiting for ${label}`));
		}, timeoutMs);

		operation.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error: unknown) => {
				clearTimeout(timer);
				reject(error);
			},
		);
	});
}

export type ChildCloseResult = { code: number | null; signal: NodeJS.Signals | null };

/**
 * Observes a child process immediately so close/error events cannot be missed,
 * while letting callers start the bounded shutdown timer only when cleanup begins.
 */
export function observeChildClose(child: ChildProcess, label: string, timeoutMs: number) {
	let startTimeout = () => {};
	const result = new Promise<ChildCloseResult>((resolve, reject) => {
		const gracefulTimeoutMs = Math.max(1, Math.floor(timeoutMs / 2));
		const forcedTimeoutMs = Math.max(1, timeoutMs - gracefulTimeoutMs);
		let settled = false;
		let timeoutStarted = false;
		let timeoutError: Error | undefined;
		let processError: Error | undefined;
		let terminalTimer: ReturnType<typeof setTimeout> | undefined;
		let timeoutTimer: ReturnType<typeof setTimeout> | undefined;

		const cleanup = () => {
			settled = true;
			if (timeoutTimer) clearTimeout(timeoutTimer);
			if (terminalTimer) clearTimeout(terminalTimer);
			child.off("error", onError);
			child.off("close", onClose);
		};
		const rejectErrors = (errors: Error[]) => {
			cleanup();
			reject(errors.length === 1 ? errors[0] : new AggregateError(errors, `${label} cleanup failed`));
		};
		const onError = (error: Error) => {
			child.off("error", onError);
			processError = error;
		};
		const onClose = (code: number | null, signal: NodeJS.Signals | null) => {
			const errors = [timeoutError, processError].filter((error): error is Error => error !== undefined);
			if (errors.length > 0) {
				rejectErrors(errors);
				return;
			}
			cleanup();
			resolve({ code, signal });
		};

		child.once("error", onError);
		child.once("close", onClose);
		startTimeout = () => {
			if (settled || timeoutStarted) return;
			timeoutStarted = true;
			timeoutTimer = setTimeout(() => {
				timeoutError = new Error(`Timed out waiting for ${label} to close`);
				terminalTimer = setTimeout(
					() =>
						rejectErrors(
							[timeoutError as Error, processError, new Error(`${label} did not close after SIGKILL`)].filter(
								(error): error is Error => error !== undefined,
							),
						),
					forcedTimeoutMs,
				);
				try {
					child.kill("SIGKILL");
				} catch (error) {
					onError(error as Error);
				}
			}, gracefulTimeoutMs);
		};
	});
	return { result, startTimeout: () => startTimeout() };
}

/**
 * Retry utility for operations that might fail intermittently
 * Particularly useful for Windows file operations
 */
export async function retry<T>(fn: () => Promise<T>, maxAttempts = 3, delay = 100): Promise<T> {
	let lastError: Error | undefined;

	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			return await fn();
		} catch (error) {
			lastError = error as Error;
			if (attempt < maxAttempts) {
				await sleep(delay * attempt); // Exponential backoff
			}
		}
	}

	throw lastError || new Error("Retry failed");
}

/** Move a task file into the archive folder directly, for a test that has a FileSystem but no Core. */
export async function archiveTaskFile(filesystem: FileSystem, taskId: string): Promise<boolean> {
	const task = await filesystem.loadTask(taskId);
	if (!task?.filePath) return false;
	await mkdir(filesystem.archiveTasksDir, { recursive: true });
	await rename(task.filePath, join(filesystem.archiveTasksDir, basename(task.filePath)));
	return true;
}

/** Bun can run a command in a pseudo-terminal everywhere except Windows. */
export const HAS_PSEUDO_TERMINAL = process.platform !== "win32";

/**
 * Run the CLI in a pseudo-terminal, so the command sees a terminal on both its input and its output.
 *
 * Each answer sends its keys once the corresponding text appears in the terminal.
 */
export async function runCliInPseudoTerminal(
	cliPath: string,
	args: string[],
	cwd: string,
	...answers: { question: string; keys: string }[]
): Promise<{ exitCode: number; output: string; timedOut: boolean }> {
	const decoder = new TextDecoder();
	const terminalClosed = Promise.withResolvers<void>();
	let output = "";
	let nextAnswer = 0;
	const term = process.env.TERM && process.env.TERM !== "dumb" ? process.env.TERM : "xterm-256color";
	const child = Bun.spawn([process.execPath, cliPath, ...args], {
		cwd,
		env: { ...process.env, TERM: term },
		terminal: {
			cols: 120,
			rows: 40,
			data(terminal, chunk) {
				output += decoder.decode(chunk, { stream: true });
				const answer = answers[nextAnswer];
				if (answer && stripVTControlCharacters(output).includes(answer.question)) {
					nextAnswer++;
					terminal.write(answer.keys);
				}
			},
			// The terminal closes once the command has exited and everything it drew has been read.
			exit: () => terminalClosed.resolve(),
		},
	});
	let timedOut = false;
	const timeout = setTimeout(() => {
		timedOut = true;
		child.kill();
	}, getPlatformTimeout());
	const [exitCode] = await Promise.all([child.exited, terminalClosed.promise]);
	clearTimeout(timeout);
	child.terminal?.close();
	return { exitCode, output, timedOut };
}

/**
 * Windows-safe directory cleanup with retry logic
 * Windows can have file locking issues that prevent immediate deletion
 */
export async function safeCleanup(dir: string): Promise<void> {
	await retry(
		async () => {
			await rm(dir, { recursive: true, force: true });
		},
		5,
		50,
	); // More attempts for cleanup
}

/**
 * Detects if we're running on Windows (useful for conditional test behavior)
 */
export function isWindows(): boolean {
	return process.platform === "win32";
}

/**
 * Lays out an npm install of the launcher in dir. writeBinary, when given, creates the platform package binary at the
 * path it receives. Returns the launcher script path.
 */
export async function createLauncherInstall(
	dir: string,
	writeBinary?: (path: string) => Promise<void>,
): Promise<string> {
	const { getCandidatePackageNames } = require("../../scripts/resolveBinary.cjs");
	const scriptsDir = join(import.meta.dir, "..", "..", "scripts");
	// A package.json and node_modules dir keep Bun's auto-install from resolving real packages
	await mkdir(join(dir, "node_modules"), { recursive: true });
	await writeFile(join(dir, "package.json"), "{}");
	for (const file of ["cli.cjs", "resolveBinary.cjs"]) {
		await copyFile(join(scriptsDir, file), join(dir, file));
	}
	if (writeBinary) {
		const packageDir = join(dir, "node_modules", getCandidatePackageNames()[0]);
		await mkdir(packageDir, { recursive: true });
		const binaryPath = join(packageDir, isWindows() ? "backlog.exe" : "backlog");
		await writeBinary(binaryPath);
		await chmod(binaryPath, 0o755);
	}
	return join(dir, "cli.cjs");
}

/**
 * Gets appropriate timeout for the current platform
 * Windows operations tend to be slower due to file system overhead
 */
export function getPlatformTimeout(baseTimeout = 5000): number {
	return isWindows() ? baseTimeout * 2 : baseTimeout;
}

/**
 * Polls a predicate until it is true, for asserting on async/watcher-driven state.
 */
export async function waitUntil(
	predicate: () => boolean,
	label: string,
	timeout = getPlatformTimeout(15000),
): Promise<void> {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline) {
		if (predicate()) return;
		await sleep(25);
	}
	throw new Error(`Timed out waiting for ${label}`);
}

/**
 * Gets the exit code from a spawnSync result, handling Windows quirks
 * On Windows, result.status can be undefined even for successful processes
 */
export function getExitCode(result: { status: number | null; error?: Error }): number {
	return result.status ?? (result.error ? 1 : 0);
}

export async function listenOnEphemeralPort(): Promise<{ server: net.Server; port: number }> {
	const server = net.createServer();
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		// Bind the loopback interface like the production Bun.serve does, so port
		// fixtures collide with the same binds the real browser server would.
		server.listen(0, "127.0.0.1", () => {
			server.off("error", reject);
			resolve();
		});
	});
	const address = server.address();
	if (!address || typeof address === "string") {
		throw new Error("Expected TCP server address");
	}
	return { server, port: address.port };
}

export async function closeServer(server: net.Server): Promise<void> {
	await new Promise<void>((resolve, reject) => {
		server.close((error) => {
			if (error) {
				reject(error);
				return;
			}
			resolve();
		});
	});
}

/**
 * Shared test helper for project initialization.
 * Uses the same init path as CLI/web and optionally mirrors the legacy auto-commit behavior
 * needed by tests that assert against the post-init commit state.
 */
export async function initializeTestProject(
	core: Core,
	projectName: string,
	autoCommit = false,
	backlogDirectory?: string,
): Promise<void> {
	await initializeTestProjectWithOptions(core, projectName, { autoCommit, backlogDirectory });
}

export async function initializeFilesystemTestProject(
	core: Core,
	projectName: string,
	backlogDirectory?: string,
): Promise<void> {
	await initializeTestProjectWithOptions(core, projectName, { backlogDirectory, filesystemOnly: true });
}

async function initializeTestProjectWithOptions(
	core: Core,
	projectName: string,
	options: { autoCommit?: boolean; backlogDirectory?: string; filesystemOnly?: boolean },
): Promise<void> {
	const { autoCommit = false, backlogDirectory, filesystemOnly = false } = options;
	const backlogDirectorySource = backlogDirectory
		? backlogDirectory === "backlog" || backlogDirectory === ".backlog"
			? (backlogDirectory as "backlog" | ".backlog")
			: "custom"
		: undefined;
	const configLocation = backlogDirectorySource === "custom" ? "root" : "folder";

	const initResult = await initializeProjectShared(core, {
		projectName,
		backlogDirectory,
		backlogDirectorySource,
		configLocation,
		filesystemOnly,
		advancedConfig: {
			autoCommit: false,
		},
	});

	if (autoCommit) {
		const repoRoot = await core.gitOps.stageBacklogDirectory(core.filesystem.backlogDirName);
		const agentPaths = initResult.agentInstructionResults.map((entry) => entry.filePath);
		if (agentPaths.length > 0) {
			await core.gitOps.addFiles(agentPaths);
		}
		await core.gitOps.commitChanges(`backlog: Initialize backlog project: ${projectName}`, repoRoot);
	}
}
