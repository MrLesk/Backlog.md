import { AsyncLocalStorage } from "node:async_hooks";
import { lstat, mkdtemp, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { $ } from "bun";
import lockfile from "proper-lockfile";
import type { BacklogConfig } from "../types/index.ts";
import { buildGitHubFileUrl } from "../utils/github-file-url.ts";
import { refreshOrigin } from "./refresh.ts";

type GitPathContext = {
	repoRoot: string;
	relativePath: string;
};

type GitConfigLoader = () => Promise<BacklogConfig | null>;

const FETCH_TIMEOUT_MS = 10_000;

export function getBranchHistoryCutoff(activeBranchDays: number, now = Date.now()): Date | undefined {
	if (!activeBranchDays) return undefined;
	const cutoff = new Date(now);
	cutoff.setUTCHours(0, 0, 0, 0);
	cutoff.setUTCDate(cutoff.getUTCDate() - activeBranchDays);
	return cutoff;
}

// "scheme://" and the user information after it, up to the last "@" before the host: a password may hold a raw "@".
// User information never holds whitespace, "/", "?" or "#", so the match stops there.
const URL_USER_INFO = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/?#]+@/gi;

/**
 * Git prints a remote's URL as it is configured, so a token or password in it would reach the error message. This
 * keeps the scheme and host of every URL in `text` and drops the user information.
 */
export function withoutUrlCredentials(text: string): string {
	return text.replace(URL_USER_INFO, "$1");
}

export interface GitBranchTip {
	name: string;
	commit: string;
	current: boolean;
	ref?: string;
	tree?: string;
	timestamp?: number;
	/** Detect a switch away and back to the same commit during a single read. */
	checkoutVersion?: string;
	/** Absolute checkout root, present for a linked worktree. */
	worktree?: string;
	changes?: GitDiskChange[];
}

export interface GitDiskChange {
	path: string;
	mtime: number;
	version: string;
}

export interface GitTreeBlob {
	id: string;
	isSymlink: boolean;
}

export interface GitIndexEntry {
	mode: string;
	objectId: string;
	stage: number;
}

/** --name-status -z writes a path after D and a pair after R. A reused path has no unique destination. */
function fileMoves(output: string): Map<string, string | undefined> {
	const fields = output.split("\0");
	const moves = new Map<string, string | undefined>();
	for (let i = 0; i < fields.length - 1; ) {
		const status = fields[i++];
		const from = fields[i++];
		const to = status?.startsWith("R") ? fields[i++] : undefined;
		if (!from) continue;
		if (!to || moves.has(from)) {
			moves.set(from, undefined);
		} else {
			// Git lists the newest changes first. Only later moves can affect this destination.
			moves.set(from, moves.has(to) ? moves.get(to) : to);
		}
	}
	return moves;
}

function indexEntriesEqual(left: readonly GitIndexEntry[], right: readonly GitIndexEntry[]): boolean {
	return (
		left.length === right.length &&
		left.every(
			(entry, index) =>
				entry.mode === right[index]?.mode &&
				entry.objectId === right[index]?.objectId &&
				entry.stage === right[index]?.stage,
		)
	);
}

type SelectedEntries = Map<string, GitIndexEntry[]>;

function parseIndexEntries(output: string, paths: readonly string[]): SelectedEntries {
	const entries: SelectedEntries = new Map(paths.map((path) => [path, []]));
	for (const record of output.split("\0")) {
		const tab = record.indexOf("\t");
		if (tab < 0) continue;
		const [mode, objectId, stageText] = record.slice(0, tab).split(" ");
		const stage = Number(stageText);
		if (!mode || !objectId || !Number.isInteger(stage)) continue;
		entries.get(record.slice(tab + 1))?.push({ mode, objectId, stage });
	}
	return entries;
}

async function readBytes(
	reader: ReadableStreamDefaultReader<Uint8Array>,
	accept: (data: Buffer) => void,
): Promise<string> {
	const chunks: Uint8Array[] = [];
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
	}
	accept(Buffer.concat(chunks));
	return "";
}

export class GitOperations {
	private projectRoot: string;
	private config: BacklogConfig | null = null;
	private readonly configLoader?: GitConfigLoader;
	private hookRunSupported?: boolean;
	private readonly repositories = new Set<string>();
	private readonly repositoryChecks = new Map<string, Promise<boolean>>();
	private readonly fetches = new Map<string, Promise<void>>();

	constructor(projectRoot: string, config: BacklogConfig | null = null, configLoader?: GitConfigLoader) {
		this.projectRoot = projectRoot;
		this.config = config;
		this.configLoader = configLoader;
	}

	setConfig(config: BacklogConfig | null): void {
		this.config = config;
	}

	private async loadConfigIfNeeded(): Promise<void> {
		if (this.config || !this.configLoader) {
			return;
		}
		try {
			this.config = await this.configLoader();
		} catch {
			this.config = null;
		}
	}

	async isRepository(cwd = this.projectRoot): Promise<boolean> {
		await this.loadConfigIfNeeded();
		if (this.config?.filesystemOnly) {
			return false;
		}

		const cacheKey = resolve(cwd);
		if (this.repositories.has(cacheKey)) {
			return true;
		}

		let check = this.repositoryChecks.get(cacheKey);
		if (!check) {
			check = this.detectRepository(cwd);
			this.repositoryChecks.set(cacheKey, check);
		}

		try {
			const isRepository = await check;
			if (isRepository) {
				this.repositories.add(cacheKey);
			}
			return isRepository;
		} finally {
			if (this.repositoryChecks.get(cacheKey) === check) {
				this.repositoryChecks.delete(cacheKey);
			}
		}
	}

	private async detectRepository(cwd: string): Promise<boolean> {
		return await isGitRepository(cwd);
	}

	// One index per checkout. Backlog writers wait here, while readers and edits
	// to other files remain independent. Git still guards against external writers.
	private readonly lockedIndex = new AsyncLocalStorage<{ root: string; gitDir: string }>();

	private async withIndexLock<T>(repoRoot: string, apply: (gitDir: string) => Promise<T>): Promise<T> {
		// Adding a task or reconciling changes from hooks can nest index operations.
		const root = await realpath(repoRoot);
		const held = this.lockedIndex.getStore();
		if (held?.root === root) return apply(held.gitDir);
		const { stdout } = await this.execGit(["rev-parse", "--absolute-git-dir"], { cwd: root, readOnly: true });
		const gitDir = stdout.trimEnd();
		const release = await lockfile.lock(join(gitDir, "backlog-index"), {
			realpath: false,
			stale: 10_000,
			retries: { retries: 400, minTimeout: 50, maxTimeout: 100, randomize: true, factor: 1 },
		});
		try {
			return await this.lockedIndex.run({ root, gitDir }, apply, gitDir);
		} finally {
			await release();
		}
	}

	private async updateIndex(args: string[], root = this.projectRoot): Promise<void> {
		await this.withIndexLock(root, () => this.execGit(args, { cwd: root }));
	}

	async addFile(filePath: string): Promise<void> {
		const context = await this.getPathContext(filePath);
		if (context) {
			await this.updateIndex(["add", "--", context.relativePath], context.repoRoot);
			return;
		}
		if (!(await this.isRepository())) {
			return;
		}

		// Convert absolute paths to relative paths from project root to avoid Windows encoding issues
		const relativePath = relative(this.projectRoot, filePath).replace(/\\/g, "/");
		await this.updateIndex(["add", "--", relativePath]);
	}

	async addFiles(filePaths: string[]): Promise<void> {
		for (const filePath of filePaths) await this.addFile(filePath);
	}

	async commitTaskChange(taskId: string, message: string, filePath: string): Promise<void> {
		const commitMessage = `${taskId} - ${message}`;
		await this.commitFiles(commitMessage, [filePath]);
	}

	async commitChanges(message: string, repoRoot?: string | null): Promise<void> {
		if (!(await this.isRepository(repoRoot ?? this.projectRoot))) {
			return;
		}
		const args = ["commit", "-m", message];
		if (this.config?.bypassGitHooks) {
			args.push("--no-verify");
		}
		await this.updateIndex(args, repoRoot ?? this.projectRoot);
	}

	async commitFiles(message: string, filePaths: string[], repoRoot?: string | null): Promise<void> {
		const uniqueFilePaths = Array.from(new Set(filePaths.map((path) => path.trim()).filter((path) => path.length > 0)));
		if (uniqueFilePaths.length === 0) {
			return;
		}
		let requestedRepoRoot = repoRoot;
		if (requestedRepoRoot == null) {
			const pathsByRepo = new Map<string, string[]>();
			for (const filePath of uniqueFilePaths) {
				const pathRepoRoot = (await this.getPathContext(filePath))?.repoRoot ?? this.projectRoot;
				const repoPaths = pathsByRepo.get(pathRepoRoot) ?? [];
				repoPaths.push(filePath);
				pathsByRepo.set(pathRepoRoot, repoPaths);
			}
			if (pathsByRepo.size > 1) {
				for (const [pathRepoRoot, repoPaths] of pathsByRepo) {
					await this.commitFiles(message, repoPaths, pathRepoRoot);
				}
				return;
			}
			requestedRepoRoot = pathsByRepo.keys().next().value;
		}

		const resolvedRepoRoot =
			requestedRepoRoot ?? (await this.getPathContext(uniqueFilePaths[0] ?? ""))?.repoRoot ?? this.projectRoot;
		if (!(await this.isRepository(resolvedRepoRoot))) {
			return;
		}
		const relativePaths: string[] = [];
		for (const filePath of uniqueFilePaths) {
			const relativePath = await this.getRelativePathForRepo(filePath, resolvedRepoRoot);
			if (relativePath === null) {
				throw new Error(`Cannot commit ${filePath}: the path cannot be addressed in repository ${resolvedRepoRoot}.`);
			}
			relativePaths.push(relativePath);
		}
		const uniqueRelativePaths = Array.from(new Set(relativePaths.filter((path) => path.length > 0)));
		if (uniqueRelativePaths.length === 0) {
			return;
		}

		return this.withIndexLock(resolvedRepoRoot, (gitDir) =>
			this.commitStagedPaths(message, uniqueRelativePaths, resolvedRepoRoot, gitDir),
		);
	}

	private async commitStagedPaths(
		message: string,
		uniqueRelativePaths: string[],
		resolvedRepoRoot: string,
		gitDir: string,
	): Promise<void> {
		const [{ stdout: staged }, initial, signCommit, hooks] = await Promise.all([
			this.execGit(["--literal-pathspecs", "diff", "--name-only", "--cached", "--", ...uniqueRelativePaths], {
				cwd: resolvedRepoRoot,
				readOnly: true,
			}),
			this.readSelectedIndexEntries(uniqueRelativePaths, resolvedRepoRoot),
			this.shouldSignCommit(resolvedRepoRoot),
			this.hasCommitHooks(resolvedRepoRoot),
		]);
		if (!staged.trim()) return;

		let ownedEntries = initial;
		let commitEntries = initial;
		const temporaryDirectory = await mkdtemp(join(tmpdir(), "backlog-git-commit-"));
		const temporaryIndexEnv = { GIT_INDEX_FILE: join(temporaryDirectory, "index") };
		const messagePath = join(temporaryDirectory, "message");
		try {
			await writeFile(messagePath, `${message}\n`);
			// Only hooks need an editable copy of the index before the final tree.
			if (hooks) {
				await this.assertNoCommitOperationInProgress(gitDir);
				const head = await this.resolveHead(resolvedRepoRoot);
				await this.populateTemporaryIndex(resolvedRepoRoot, temporaryIndexEnv, head, commitEntries);
				if (!this.config?.bypassGitHooks) {
					await this.runCommitHook("pre-commit", [], resolvedRepoRoot, temporaryIndexEnv);
				}
				commitEntries = await this.readSelectedIndexEntries(uniqueRelativePaths, resolvedRepoRoot, temporaryIndexEnv);
				await this.runCommitHook("prepare-commit-msg", [messagePath, "message"], resolvedRepoRoot, temporaryIndexEnv);
				if (!this.config?.bypassGitHooks) {
					await this.runCommitHook("commit-msg", [messagePath], resolvedRepoRoot, temporaryIndexEnv);
				}
			}
			let lastHeadUpdateError: Error | undefined;

			for (let attempt = 1; attempt <= 3; attempt += 1) {
				await this.assertNoCommitOperationInProgress(gitDir);
				const baseHead = await this.resolveHead(resolvedRepoRoot);
				await this.populateTemporaryIndex(resolvedRepoRoot, temporaryIndexEnv, baseHead, commitEntries);
				const { stdout: treeOutput } = await this.execGit(["write-tree"], {
					cwd: resolvedRepoRoot,
					env: temporaryIndexEnv,
				});
				const treeId = treeOutput.trim();
				if (baseHead) {
					const { stdout: baseTreeOutput } = await this.execGit(["rev-parse", `${baseHead}^{tree}`], {
						cwd: resolvedRepoRoot,
						readOnly: true,
					});
					if (treeId === baseTreeOutput.trim()) {
						throw new Error("No staged changes to commit for the selected paths");
					}
				}

				const commitArgs = ["commit-tree", ...(signCommit ? ["-S"] : []), treeId];
				if (baseHead) commitArgs.push("-p", baseHead);
				commitArgs.push("-F", messagePath);
				const { stdout: commitOutput } = await this.execGit(commitArgs, {
					cwd: resolvedRepoRoot,
					env: temporaryIndexEnv,
				});
				const commitId = commitOutput.trim();

				// Recheck every selected entry together before publishing HEAD. Use
				// the original index paths even if a hook changed a link on disk.
				const conflict = await this.restoreIndexEntriesIfMatches(resolvedRepoRoot, ownedEntries, commitEntries);
				if (conflict) throw new Error(`Git index changed before the selected commit could be finalized: ${conflict}`);
				ownedEntries = commitEntries;

				try {
					await this.execGit(
						["update-ref", "-m", `commit: ${message.split("\n", 1)[0]}`, "HEAD", commitId, baseHead ?? ""],
						{
							cwd: resolvedRepoRoot,
						},
					);
					if (hooks) await this.runCommitHook("post-commit", [], resolvedRepoRoot, {}).catch(() => undefined);
					return;
				} catch (error) {
					lastHeadUpdateError = error instanceof Error ? error : new Error(String(error));
					if ((await this.resolveHead(resolvedRepoRoot)) === baseHead) throw lastHeadUpdateError;
				}
			}

			throw new Error(`Git HEAD kept changing while committing selected paths: ${lastHeadUpdateError?.message}`);
		} finally {
			await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
		}
	}

	private async assertNoCommitOperationInProgress(gitDir: string): Promise<void> {
		const operationMarkers = [
			{ path: "MERGE_HEAD", name: "merge" },
			{ path: "rebase-merge", name: "rebase" },
			{ path: "rebase-apply", name: "rebase" },
			{ path: "CHERRY_PICK_HEAD", name: "cherry-pick" },
			{ path: "REVERT_HEAD", name: "revert" },
		] as const;

		for (const marker of operationMarkers) {
			const markerPath = join(gitDir, marker.path);
			if (await stat(markerPath).catch(() => null)) {
				throw new Error(`Cannot auto-commit selected files while a Git ${marker.name} is in progress`);
			}
		}
	}

	private async resolveHead(repoRoot: string): Promise<string | null> {
		try {
			const { stdout } = await this.execGit(["rev-parse", "--verify", "HEAD"], { cwd: repoRoot, readOnly: true });
			return stdout.trim() || null;
		} catch {
			return null;
		}
	}

	private async shouldSignCommit(repoRoot: string): Promise<boolean> {
		const { stdout } = await this.execGit(["config", "--bool", "--get", "commit.gpgSign"], {
			cwd: repoRoot,
			readOnly: true,
			acceptedExitCodes: [1],
		});
		return stdout.trim() === "true";
	}

	private async readSelectedIndexEntries(
		relativePaths: readonly string[],
		repoRoot: string,
		env?: Record<string, string>,
	): Promise<SelectedEntries> {
		const { stdout } = await this.execGit(["--literal-pathspecs", "ls-files", "-s", "-z", "--", ...relativePaths], {
			cwd: repoRoot,
			readOnly: true,
			env,
		});
		return parseIndexEntries(stdout, relativePaths);
	}

	// All selected paths are replaced in one index update. A zero mode clears
	// any old stages, including the old name of a renamed task.
	private async writeIndexEntries(
		repoRoot: string,
		updates: SelectedEntries,
		hashLength: number,
		env?: Record<string, string>,
	): Promise<void> {
		const zeroId = "0".repeat(hashLength);
		const records: string[] = [];
		for (const [path, entries] of updates) {
			records.push(`0 ${zeroId}\t${path}\0`);
			for (const entry of entries) {
				records.push(`${entry.mode} ${entry.objectId} ${entry.stage}\t${path}\0`);
			}
		}
		await this.execGit(["update-index", "-z", "--index-info"], { cwd: repoRoot, env, input: records.join("") });
	}

	private async populateTemporaryIndex(
		repoRoot: string,
		env: Record<string, string>,
		baseHead: string | null,
		selectedEntries: SelectedEntries,
	): Promise<void> {
		await this.execGit(baseHead ? ["read-tree", baseHead] : ["read-tree", "--empty"], { cwd: repoRoot, env });
		const first = [...selectedEntries.values()].find((entries) => entries.length)?.[0];
		await this.writeIndexEntries(repoRoot, selectedEntries, baseHead?.length ?? first?.objectId.length ?? 40, env);
	}

	/** Return the conflicting path without changing any entry if another
	 * process staged a different version. */
	async restoreIndexEntriesIfMatches(
		repoRoot: string,
		expected: SelectedEntries,
		desired: SelectedEntries,
	): Promise<string | undefined> {
		return this.withIndexLock(repoRoot, async () => {
			const current = await this.readSelectedIndexEntries([...expected.keys()], repoRoot);
			const changes: SelectedEntries = new Map();
			let hashLength = 40;
			for (const [path, before] of expected) {
				if (!indexEntriesEqual(current.get(path) ?? [], before)) return path;
				const after = desired.get(path) ?? [];
				if (indexEntriesEqual(before, after)) continue;
				changes.set(path, after);
				hashLength = (before[0] ?? after[0])?.objectId.length ?? hashLength;
			}
			if (changes.size) await this.writeIndexEntries(repoRoot, changes, hashLength);
		});
	}

	// Ask Git for the hooks folder so custom paths and linked worktrees
	// work. Configured hooks can also exist without any executable here.
	private async hasCommitHooks(repoRoot: string): Promise<boolean> {
		const cwd = { cwd: repoRoot, readOnly: true };
		const [{ stdout: path }, { stdout: configured }] = await Promise.all([
			this.execGit(["rev-parse", "--git-path", "hooks"], cwd),
			this.execGit(["config", "--name-only", "--get-regexp", "^hook\\."], { ...cwd, acceptedExitCodes: [1] }),
		]);
		if (configured) return true;
		const names = await readdir(resolve(repoRoot, path.trimEnd())).catch((error: NodeJS.ErrnoException) => {
			// A hooks path such as /dev/null disables directory hooks.
			if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
			throw error;
		});
		const hooks = ["pre-commit", "prepare-commit-msg", "commit-msg", "post-commit"];
		return names.some((name) => hooks.includes(name.toLowerCase()));
	}

	private async runCommitHook(
		hook: string,
		args: readonly string[],
		repoRoot: string,
		env: Record<string, string>,
	): Promise<void> {
		const hookEnv = { ...env, GIT_EDITOR: ":" };
		if (await this.supportsHookRun(repoRoot)) {
			await this.execGit(["hook", "run", "--ignore-missing", hook, ...(args.length > 0 ? ["--", ...args] : [])], {
				cwd: repoRoot,
				env: hookEnv,
			});
			return;
		}
		await this.runLegacyCommitHook(hook, args, repoRoot, hookEnv);
	}

	private async supportsHookRun(repoRoot: string): Promise<boolean> {
		if (this.hookRunSupported !== undefined) return this.hookRunSupported;
		try {
			const { stdout } = await this.execGit(["version"], { cwd: repoRoot, readOnly: true });
			const match = stdout.match(/git version (\d+)\.(\d+)/);
			const major = Number(match?.[1]);
			const minor = Number(match?.[2]);
			this.hookRunSupported =
				Number.isInteger(major) && Number.isInteger(minor) && (major > 2 || (major === 2 && minor >= 36));
		} catch {
			this.hookRunSupported = false;
		}
		return this.hookRunSupported;
	}

	private async runLegacyCommitHook(
		hook: string,
		args: readonly string[],
		repoRoot: string,
		env: Record<string, string>,
	): Promise<void> {
		const { stdout } = await this.execGit(["rev-parse", "--git-path", `hooks/${hook}`], {
			cwd: repoRoot,
			readOnly: true,
		});
		const configuredPath = stdout.trim();
		const hookPath = isAbsolute(configuredPath) ? configuredPath : join(repoRoot, configuredPath);
		const hookStat = await stat(hookPath).catch((error) => {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
			throw error;
		});
		if (!hookStat) return;
		if (!hookStat.isFile() || (process.platform !== "win32" && (hookStat.mode & 0o111) === 0)) return;

		await this.execGit(["-c", 'alias.backlog-run-hook=!f() { "$@" 1>&2; }; f', "backlog-run-hook", hookPath, ...args], {
			cwd: repoRoot,
			env,
		});
	}

	async resetPaths(filePaths: string[], repoRoot?: string | null): Promise<void> {
		const uniqueFilePaths = Array.from(new Set(filePaths.map((path) => path.trim()).filter((path) => path.length > 0)));
		if (uniqueFilePaths.length === 0) {
			return;
		}

		const resolvedRepoRoot =
			repoRoot ?? (await this.getPathContext(uniqueFilePaths[0] ?? ""))?.repoRoot ?? this.projectRoot;
		if (!(await this.isRepository(resolvedRepoRoot))) {
			return;
		}
		const relativePaths: string[] = [];
		for (const filePath of uniqueFilePaths) {
			const relativePath = await this.getRelativePathForRepo(filePath, resolvedRepoRoot);
			relativePaths.push(relativePath ?? filePath);
		}
		const uniqueRelativePaths = Array.from(new Set(relativePaths.filter((path) => path.length > 0)));
		if (uniqueRelativePaths.length === 0) {
			return;
		}

		await this.updateIndex(["reset", "HEAD", "--", ...uniqueRelativePaths], resolvedRepoRoot);
	}

	async getIndexEntries(filePath: string): Promise<GitIndexEntry[]> {
		const context = await this.getPathContext(filePath);
		if (!context || !(await this.isRepository(context.repoRoot))) {
			return [];
		}
		const entries = await this.readSelectedIndexEntries([context.relativePath], context.repoRoot);
		return entries.get(context.relativePath) ?? [];
	}

	async restoreFileIndex(
		filePath: string,
		expectedEntries: readonly GitIndexEntry[],
		restoreEntries: readonly GitIndexEntry[],
	): Promise<boolean> {
		const context = await this.getPathContext(filePath);
		if (!context || !(await this.isRepository(context.repoRoot))) return false;
		const conflict = await this.restoreIndexEntriesIfMatches(
			context.repoRoot,
			new Map([[context.relativePath, [...expectedEntries]]]),
			new Map([[context.relativePath, [...restoreEntries]]]),
		);
		return !conflict;
	}

	async retryGitOperation<T>(operation: () => Promise<T>, operationName: string, maxRetries = 3): Promise<T> {
		let lastError: Error | undefined;

		for (let attempt = 1; attempt <= maxRetries; attempt++) {
			try {
				return await operation();
			} catch (error) {
				lastError = error instanceof Error ? error : new Error(String(error));

				if (process.env.DEBUG) {
					console.warn(
						`Git operation '${operationName}' failed on attempt ${attempt}/${maxRetries}:`,
						lastError.message,
					);
				}

				// Don't retry on the last attempt
				if (attempt === maxRetries) {
					break;
				}

				// Wait briefly before retrying (exponential backoff)
				await new Promise((resolve) => setTimeout(resolve, 2 ** (attempt - 1) * 100));
			}
		}

		throw new Error(`Git operation '${operationName}' failed after ${maxRetries} attempts: ${lastError?.message}`);
	}

	async getStatus(): Promise<string> {
		if (!(await this.isRepository())) {
			return "";
		}
		const { stdout } = await this.execGit(["status", "--porcelain"], { readOnly: true });
		return stdout;
	}

	async isClean(): Promise<boolean> {
		const status = await this.getStatus();
		return status.trim() === "";
	}

	async getCurrentBranch(): Promise<string> {
		if (!(await this.isRepository())) {
			return "";
		}
		const { stdout } = await this.execGit(["branch", "--show-current"], { readOnly: true });
		return stdout.trim();
	}

	async getRepositoryRoot(cwd = this.projectRoot): Promise<string | null> {
		return await this.resolveRepoRoot(cwd);
	}

	/** The file's path inside the project's repository, following symlinks. Null when the file is not in it. */
	async getRepositoryRelativePath(filePath: string): Promise<string | null> {
		const repositoryRoot = await this.getRepositoryRoot();
		return repositoryRoot ? await this.getRelativePathForRepo(filePath, repositoryRoot) : null;
	}

	/** The GitHub page of a file on the current branch. Null without a GitHub `origin` or a named branch. */
	async getGitHubFileUrl(repositoryRelativePath: string): Promise<string | null> {
		const [branch, remoteUrl] = await Promise.all([this.getCurrentBranch(), this.getRemoteUrl("origin")]);
		return remoteUrl ? buildGitHubFileUrl(remoteUrl, branch, repositoryRelativePath) : null;
	}

	private async getRemoteUrl(remoteName: string): Promise<string | null> {
		try {
			const { stdout } = await this.execGit(["config", "--get", `remote.${remoteName}.url`], { readOnly: true });
			return stdout.trim() || null;
		} catch {
			return null;
		}
	}

	async listWorktrees(): Promise<Array<{ path: string; branch?: string; commit: string }>> {
		if (!(await this.isRepository())) return [];
		const { stdout } = await this.execGit(["worktree", "list", "--porcelain", "-z"], { readOnly: true });
		return stdout.split("\0\0").flatMap((record) => {
			const entries = record.split("\0");
			const path = entries.find((line) => line.startsWith("worktree "))?.slice(9);
			const commit = entries.find((line) => line.startsWith("HEAD "))?.slice(5);
			const branch = entries.find((line) => line.startsWith("branch refs/heads/"))?.slice(18);
			if (!path || !commit || entries.includes("bare") || entries.some((line) => line.startsWith("prunable")))
				return [];
			return [{ path, commit: /^0+$/.test(commit) ? "" : commit, branch }];
		});
	}

	/** A repository can join histories which have no older common root. */
	async commonAncestor(commits: string[]): Promise<string | undefined> {
		if (commits.length < 2) return commits[0];
		const { stdout } = await this.execGit(["merge-base", "--octopus", ...commits], {
			readOnly: true,
			acceptedExitCodes: [1],
		});
		return stdout.trim() || undefined;
	}

	/** Read-only plumbing for the record reader. All paths are relative to cwd. */
	async readGit(args: string[], input?: string, cwd = this.projectRoot): Promise<string> {
		return (await this.execGit(args, { readOnly: true, input, cwd })).stdout;
	}

	/** A batch is framed by byte length, even when a file contains non-ASCII text or NULs. */
	async readBlobs(keys: readonly string[]): Promise<Map<string, string>> {
		const result = new Map<string, string>();
		if (!keys.length) return result;
		let bytes: Buffer = Buffer.alloc(0);
		await this.execGit(["cat-file", "--batch", "--follow-symlinks", "-z"], {
			input: `${keys.join("\0")}\0`,
			readOnly: true,
			bytes: (data) => {
				bytes = data;
			},
		});
		let offset = 0;
		for (const key of keys) {
			// A missing path is echoed verbatim before " missing", including
			// newlines. A successful response starts with the resolved object ID.
			const length = key.includes("\n") ? Buffer.byteLength(key) : 0;
			const echoed = length > 0 && bytes.toString("utf8", offset, offset + length) === key;
			const end = bytes.indexOf(10, echoed ? offset + length : offset);
			if (end === -1) throw new Error("Incomplete Git object batch.");
			const header = bytes.toString("utf8", offset, end);
			offset = end + 1;
			if (header.endsWith(" missing") || header.endsWith(" ambiguous")) continue;
			const size = Number(header.split(" ").at(-1));
			if (!Number.isSafeInteger(size) || size < 0 || bytes[offset + size] !== 10)
				throw new Error("Invalid Git object batch.");
			if (header.includes(" blob ")) result.set(key, bytes.toString("utf8", offset, offset + size));
			offset += size + 1;
		}
		return result;
	}

	async hasUncommittedChanges(): Promise<boolean> {
		const status = await this.getStatus();
		return status.trim() !== "";
	}

	async getLastCommitMessage(): Promise<string> {
		if (!(await this.isRepository())) {
			return "";
		}
		const { stdout } = await this.execGit(["log", "-1", "--pretty=format:%s"], { readOnly: true });
		return stdout.trim();
	}

	async fetch(remote = "origin", policy?: { force: boolean }): Promise<void> {
		let fetch = this.fetches.get(remote);
		if (!fetch) {
			fetch = this.fetchConfiguredRemote(remote, policy);
			this.fetches.set(remote, fetch);
		}

		try {
			await fetch;
		} finally {
			if (this.fetches.get(remote) === fetch) {
				this.fetches.delete(remote);
			}
		}
	}

	private async fetchConfiguredRemote(remote: string, policy?: { force: boolean }): Promise<void> {
		await this.loadConfigIfNeeded();
		if (this.config?.remoteOperations === false) {
			if (process.env.DEBUG) {
				console.warn("Remote operations are disabled in config. Skipping fetch.");
			}
			return;
		}
		if (this.config?.filesystemOnly || !(await this.hasRemote(remote))) return;
		const fetch = async () => {
			await this.execGit(["fetch", remote, "--prune", "--quiet", "--no-recurse-submodules"], {
				timeoutMs: FETCH_TIMEOUT_MS,
				env: { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "Never" },
			});
		};
		if (policy && remote === "origin") {
			const directory = (await this.readGit(["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim();
			return refreshOrigin(directory, policy.force, fetch);
		}
		await fetch();
	}

	async addAndCommitTaskFile(
		taskId: string,
		filePath: string,
		action: "create" | "update" | "archive",
		onStaged?: (entries: GitIndexEntry[]) => void,
	): Promise<void> {
		const actionMessages = {
			create: `Create task ${taskId}`,
			update: `Update task ${taskId}`,
			archive: `Archive task ${taskId}`,
		};

		const context = await this.getPathContext(filePath);
		const repoRoot = context?.repoRoot ?? this.projectRoot;
		if (!(await this.isRepository(repoRoot))) {
			return;
		}
		const pathForAdd = context?.relativePath ?? relative(this.projectRoot, filePath).replace(/\\/g, "/");
		return this.withIndexLock(repoRoot, async () => {
			const expectedWorkingHash = await this.hashFile(filePath);
			const initialIndexEntries = await this.getIndexEntries(filePath);
			let expectedIndexEntries = initialIndexEntries;
			let lastError: Error | undefined;

			for (let attempt = 1; attempt <= 3; attempt += 1) {
				if ((await this.hashFile(filePath)) !== expectedWorkingHash) {
					throw lastError ?? new Error(`Task file changed before it could be committed: ${filePath}`);
				}
				try {
					await this.execGit(["add", "--", pathForAdd], { cwd: repoRoot });
					expectedIndexEntries = await this.getIndexEntries(filePath);
					onStaged?.(expectedIndexEntries);
					await this.commitFiles(actionMessages[action], [filePath], repoRoot);
					return;
				} catch (error) {
					lastError = error instanceof Error ? error : new Error(String(error));
					if (attempt === 3) break;
					const workingOwned = (await this.hashFile(filePath)) === expectedWorkingHash;
					const indexOwned = indexEntriesEqual(await this.getIndexEntries(filePath), expectedIndexEntries);
					if (!workingOwned || !indexOwned) throw lastError;
					await new Promise((resolve) => setTimeout(resolve, 2 ** (attempt - 1) * 100));
				}
			}

			throw new Error(`Git operation 'commit task file ${filePath}' failed after 3 attempts: ${lastError?.message}`);
		});
	}

	async stageBacklogDirectory(backlogDir = "backlog"): Promise<string | null> {
		const context = await this.getPathContext(backlogDir);
		if (context) {
			const pathForAdd = context.relativePath === "." ? "." : context.relativePath;
			await this.updateIndex(["add", "--", pathForAdd], context.repoRoot);
			return context.repoRoot;
		}
		if (!(await this.isRepository())) {
			return null;
		}

		await this.updateIndex(["add", "--", `${backlogDir}/`]);
		return null;
	}
	async stageFileMove(fromPath: string, toPath: string): Promise<string | null> {
		// A move stages directory entries. Resolve linked directories, keeping each
		// filename as written even when the entry itself is a link or only changes case.
		const from = resolve(this.projectRoot, fromPath);
		const to = resolve(this.projectRoot, toPath);
		const source = await this.withResolvedFolder(from);
		const destination = await this.withResolvedFolder(to);
		const repoRoot = (destination && (await this.resolveRepoRoot(destination.directory))) ?? this.projectRoot;
		if (!(await this.isRepository(repoRoot))) return null;

		return this.withIndexLock(repoRoot, async () => {
			const oldName = this.normalizeGitPath(relative(repoRoot, source?.path ?? from));
			const newName = this.normalizeGitPath(relative(repoRoot, destination?.path ?? to));
			const paths = [newName];
			if (oldName !== newName && oldName.toLowerCase() === newName.toLowerCase()) {
				// On a case-insensitive disk the old spelling still opens the new file. Remove
				// its exact index entry first so Git can stage the new spelling.
				await this.execGit(["update-index", "--force-remove", "--", oldName], { cwd: repoRoot });
			} else {
				const previous = await this.readSelectedIndexEntries([oldName], repoRoot);
				if (previous.get(oldName)?.length) paths.push(oldName);
			}

			await this.execGit(["--literal-pathspecs", "add", "--all", "--", ...paths], { cwd: repoRoot });
			return repoRoot === this.projectRoot ? null : repoRoot;
		});
	}

	get includeRemoteBranches(): boolean {
		return this.config?.remoteOperations !== false;
	}

	/**
	 * List recent branch names and immutable tips in one Git process.
	 * The result is sorted so callers can use it as a stable ref fingerprint.
	 * Without `includeRemote`, the project's setting decides about remote branches.
	 */
	async listRecentBranchTips(daysAgo: number, includeRemote?: boolean): Promise<GitBranchTip[]> {
		await this.loadConfigIfNeeded();
		if (!(await this.isRepository())) return [];
		const since = getBranchHistoryCutoff(daysAgo)?.getTime() ?? 0;
		const refs = ["refs/heads"];
		if (includeRemote ?? this.includeRemoteBranches) refs.push("refs/remotes/origin");
		const stdout = await this.readGit([
			"for-each-ref",
			"--format=%(HEAD)%00%(refname)%00%(objectname)%00%(committerdate:unix)%00%(symref)%00%(tree)",
			...refs,
		]);
		const tips: GitBranchTip[] = [];
		for (const line of stdout.split("\n")) {
			const [head, ref, commit, seconds, symbolic, tree] = line.split("\0");
			const timestamp = Number(seconds) * 1000;
			const current = head === "*";
			if (!ref || !commit || symbolic || !Number.isFinite(timestamp) || (!current && timestamp < since)) continue;
			const name = ref.replace(/^refs\/(?:heads|remotes)\//, "");
			tips.push({ name, ref, commit, current, tree, timestamp });
		}
		return tips.sort((a, b) => a.name.localeCompare(b.name) || (a.ref ?? "").localeCompare(b.ref ?? ""));
	}

	/**
	 * Returns true if the current repository has any remotes configured
	 */
	async hasAnyRemote(): Promise<boolean> {
		if (!(await this.isRepository())) {
			return false;
		}
		try {
			const { stdout } = await this.execGit(["remote"], { readOnly: true });
			return (
				stdout
					.split("\n")
					.map((s) => s.trim())
					.filter(Boolean).length > 0
			);
		} catch {
			return false;
		}
	}

	/**
	 * Returns true if a specific remote exists (default: origin)
	 */
	async hasRemote(remote = "origin"): Promise<boolean> {
		if (!(await this.isRepository())) {
			return false;
		}
		try {
			const { stdout } = await this.execGit(["remote"], { readOnly: true });
			return stdout.split("\n").some((r) => r.trim() === remote);
		} catch {
			return false;
		}
	}

	/**
	 * The blob id of every file under `path` in `ref`'s tree, by path. One `ls-tree` per tree,
	 * so a caller can tell a copy identical to one it already holds from a changed one without
	 * reading either.
	 */
	async listTreeBlobs(ref: string, path: string | string[]): Promise<Map<string, GitTreeBlob>> {
		const blobs = new Map<string, GitTreeBlob>();
		if (!(await this.isRepository())) {
			return blobs;
		}
		const { stdout } = await this.execGit(
			["ls-tree", "-r", "-z", ref, "--", ...(Array.isArray(path) ? path : [path])],
			{ readOnly: true },
		);
		for (const record of stdout.split("\0")) {
			const tab = record.indexOf("\t");
			if (tab < 0) continue;
			const [mode, type, oid] = record.slice(0, tab).split(" ");
			if (type !== "blob" || !oid) continue;
			blobs.set(record.slice(tab + 1), { id: oid, isSymlink: mode === "120000" });
		}
		return blobs;
	}

	/** Find the current names of missing project files, using only renames reported by Git. */
	async renamedFiles(paths: string[]): Promise<string[]> {
		if (!paths.length || !(await this.isRepository())) return [];
		const flags = ["--relative", "--find-renames", "--diff-filter=RD", "--name-status", "-z"];
		const [staged, history] = await Promise.all([
			this.execGit(["diff", "--cached", ...flags, "HEAD"], { readOnly: true }),
			this.execGit(["log", "--first-parent", "--format=", ...flags], { readOnly: true }),
		]);
		const moves = fileMoves(staged.stdout + history.stdout);
		return paths.map((file) => moves.get(file)).filter((file): file is string => file !== undefined);
	}

	async hashFile(filePath: string): Promise<string | null> {
		await this.loadConfigIfNeeded();
		if (this.config?.filesystemOnly) {
			return null;
		}
		try {
			const context = await this.getPathContext(filePath);
			if (!context) return null;
			const { stdout } = await this.execGit(
				["hash-object", `--path=${context.relativePath}`, "--", context.relativePath],
				{ cwd: context.repoRoot, readOnly: true },
			);
			return stdout.trim() || null;
		} catch {
			return null;
		}
	}
	private async execGit(
		args: string[],
		options?: {
			readOnly?: boolean;
			cwd?: string;
			input?: string;
			env?: NodeJS.ProcessEnv;
			acceptedExitCodes?: readonly number[];
			timeoutMs?: number;
			bytes?: (bytes: Buffer) => void;
		},
	): Promise<{ stdout: string; stderr: string }> {
		// Use Bun.spawn so we can explicitly control stdio behaviour on Windows. When running
		// under the MCP stdio transport, delegating to git with inherited stdin can deadlock.
		const env = {
			...process.env,
			...(options?.readOnly ? { GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "" } : {}),
		} as Record<string, string>;
		for (const [key, value] of Object.entries(options?.env ?? {})) {
			// Replace only explicitly overridden names; preserve unrelated environment
			// and inherited indexed authentication settings with their original spelling.
			for (const inherited of Object.keys(env)) {
				if (process.platform === "win32" ? inherited.toUpperCase() === key.toUpperCase() : inherited === key) {
					delete env[inherited];
				}
			}
			if (value !== undefined) env[key] = value;
		}

		const useProcessGroup = options?.timeoutMs !== undefined && process.platform !== "win32";
		const subprocess = Bun.spawn(["git", ...args], {
			cwd: options?.cwd ?? this.projectRoot,
			stdin: options?.input === undefined ? "ignore" : "pipe",
			stdout: "pipe",
			stderr: "pipe",
			env,
			detached: useProcessGroup,
		});
		const stdoutReader = subprocess.stdout?.getReader();
		const stderrReader = subprocess.stderr?.getReader();
		const readAll = async (reader: ReadableStreamDefaultReader<Uint8Array> | undefined): Promise<string> => {
			if (!reader) return "";
			const decoder = new TextDecoder();
			let output = "";
			while (true) {
				const { done, value } = await reader.read();
				if (done) return `${output}${decoder.decode()}`;
				output += decoder.decode(value, { stream: true });
			}
		};
		// Start draining both pipes before feeding a large batch. Git may fill stdout
		// before it has consumed all of stdin.
		const stdoutText = options?.bytes && stdoutReader ? readBytes(stdoutReader, options.bytes) : readAll(stdoutReader);
		const completion = Promise.all([subprocess.exited, stdoutText, readAll(stderrReader)]);
		if (options?.input !== undefined && subprocess.stdin) {
			subprocess.stdin.write(options.input);
			await subprocess.stdin.end();
		}
		const killDirectly = () => {
			try {
				subprocess.kill("SIGKILL");
			} catch {
				try {
					subprocess.kill();
				} catch {}
			}
		};
		const killProcessTree = () => {
			if (useProcessGroup) {
				try {
					process.kill(-subprocess.pid, "SIGKILL");
					return;
				} catch {
					killDirectly();
					return;
				}
			}
			if (process.platform !== "win32") {
				killDirectly();
				return;
			}

			try {
				const taskkill = Bun.spawn(["taskkill", "/PID", String(subprocess.pid), "/T", "/F"], {
					stdin: "ignore",
					stdout: "ignore",
					stderr: "ignore",
				});
				void taskkill.exited
					.then((exitCode) => {
						if (exitCode !== 0) killDirectly();
					})
					.catch(killDirectly);
			} catch {
				killDirectly();
			}
		};
		let timeout: ReturnType<typeof setTimeout> | undefined;
		let result: Awaited<typeof completion>;
		try {
			result =
				options?.timeoutMs === undefined
					? await completion
					: await Promise.race([
							completion,
							new Promise<never>((_, reject) => {
								timeout = setTimeout(() => {
									killProcessTree();
									void stdoutReader?.cancel().catch(() => undefined);
									void stderrReader?.cancel().catch(() => undefined);
									reject(new Error(`Git command timeout after ${options.timeoutMs}ms: git ${args.join(" ")}`));
								}, options.timeoutMs);
								timeout.unref();
							}),
						]);
		} finally {
			if (timeout) clearTimeout(timeout);
		}
		const [exitCode, stdout, stderr] = result;

		if (exitCode !== 0 && !options?.acceptedExitCodes?.includes(exitCode)) {
			throw new Error(
				withoutUrlCredentials(`Git command failed (exit code ${exitCode}): git ${args.join(" ")}\n${stderr}`),
			);
		}

		return { stdout, stderr };
	}

	private async getPathContext(targetPath: string): Promise<GitPathContext | null> {
		const absolutePath = isAbsolute(targetPath) ? targetPath : join(this.projectRoot, targetPath);
		const resolvedPath = await this.resolveExistingPath(absolutePath);
		if (resolvedPath) {
			return this.buildContext(resolvedPath);
		}

		const reconstructed = await this.withResolvedFolder(absolutePath);
		if (!reconstructed) return null;
		return this.buildContext(reconstructed.path, reconstructed.directory);
	}

	private async getRelativePathForRepo(targetPath: string, repoRoot: string): Promise<string | null> {
		const absolutePath = isAbsolute(targetPath) ? targetPath : join(this.projectRoot, targetPath);
		const resolvedPath = await this.resolveExistingPath(absolutePath);
		const pathForRelative = resolvedPath ?? (await this.withResolvedFolder(absolutePath))?.path;
		if (!pathForRelative) return null;

		const relativePath = this.normalizeGitPath(relative(repoRoot, pathForRelative));
		if (!relativePath || relativePath.startsWith("..")) return null;
		return relativePath === "" ? "." : relativePath;
	}

	private async resolveRepoRoot(startDir: string): Promise<string | null> {
		await this.loadConfigIfNeeded();
		if (this.config?.filesystemOnly) {
			return null;
		}
		try {
			const { stdout } = await this.execGit(["rev-parse", "--show-toplevel"], { readOnly: true, cwd: startDir });
			const root = stdout.trim();
			if (root) this.repositories.add(resolve(startDir));
			return root.length > 0 ? root : null;
		} catch {
			return null;
		}
	}

	/** Resolve the nearest existing folder and keep the missing suffix as it is named. */
	private async withResolvedFolder(absolutePath: string): Promise<{ path: string; directory: string } | null> {
		let folder = dirname(absolutePath);
		while (true) {
			try {
				const directory = await realpath(folder);
				return { path: join(directory, relative(folder, absolutePath)), directory };
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") return null;
				// An existing dangling link cannot supply a real folder for the suffix.
				if (await lstat(folder).catch(() => null)) return null;
			}
			const parent = dirname(folder);
			if (parent === folder) return null;
			folder = parent;
		}
	}

	/**
	 * The real location of an existing path, which is the path Git has to be given. Null when the
	 * path does not exist; the caller then resolves the nearest existing folder and keeps the suffix.
	 *
	 * Every folder on the way is resolved. The backlog folder or one of its subfolders may be a link,
	 * into this repository or into another one, and Git cannot stage a path beyond a link.
	 *
	 * The last component is resolved too, with one exception: a symbolic link to a file whose own
	 * path is new or changed in Git. See {@link changedFileLinkPath}.
	 */
	private async resolveExistingPath(absolutePath: string): Promise<string | null> {
		const entry = await lstat(absolutePath).catch(() => null);
		if (!entry) return null;
		// The caller supplies the filename as spelled in Git. A regular file's last
		// component must keep that spelling on case-insensitive disks during a rename.
		if (entry.isFile()) return (await this.withResolvedFolder(absolutePath))?.path ?? null;
		if (entry.isSymbolicLink()) {
			const linkPath = await this.changedFileLinkPath(absolutePath);
			if (linkPath) return linkPath;
		}
		return await realpath(absolutePath).catch(() => null);
	}

	/**
	 * The path Git tracks a file link under, when that link is what has to be staged. Null for
	 * anything else.
	 *
	 * A file that is a symbolic link is two paths to Git: the link, tracked under the link's own
	 * name, and the file it points to. Which one a caller means shows in Git itself.
	 * - The link is new or changed (untracked, staged or modified). A record file that is a link and
	 *   was just archived or restored is a new link at its new path, and that link has to be staged.
	 *   Resolved, the move would stage the unchanged file it points to and the link would be lost.
	 * - The link is unchanged. An edit written through it changed the file it points to, so the
	 *   path is resolved and that file is staged.
	 *
	 * The answer depends on the Git index and HEAD at the time of the call. Once a commit holds the
	 * new link, the link is unchanged and the same path resolves to the file it points to. So within
	 * one commit, every lookup of a path has to happen before HEAD moves; `commitFiles` makes its last
	 * lookup just before `update-ref`.
	 */
	private async changedFileLinkPath(absolutePath: string): Promise<string | null> {
		// A link to a folder is resolved like any other folder on the way.
		if ((await stat(absolutePath).catch(() => null))?.isDirectory()) return null;

		const linkPath = (await this.withResolvedFolder(absolutePath))?.path;
		const repoRoot = linkPath ? await this.resolveRepoRoot(dirname(linkPath)) : null;
		if (!linkPath || !repoRoot) return null;
		try {
			const { stdout } = await this.execGit(
				["status", "--porcelain", "--untracked-files=all", "--", this.normalizeGitPath(relative(repoRoot, linkPath))],
				// The name is one file, not a pattern, whatever characters it holds.
				{ cwd: repoRoot, readOnly: true, env: { GIT_LITERAL_PATHSPECS: "1" } },
			);
			return stdout.trim().length > 0 ? linkPath : null;
		} catch {
			return null;
		}
	}

	private async buildContext(resolvedPath: string, resolvedDirHint?: string): Promise<GitPathContext | null> {
		let cwd = resolvedDirHint;
		if (!cwd) {
			const stats = await stat(resolvedPath).catch(() => null);
			if (!stats) {
				cwd = dirname(resolvedPath);
			} else {
				cwd = stats.isDirectory() ? resolvedPath : dirname(resolvedPath);
			}
		}

		const repoRoot = cwd ? await this.resolveRepoRoot(cwd) : null;
		if (!repoRoot) return null;

		const relativePath = this.normalizeGitPath(relative(repoRoot, resolvedPath));
		if (!relativePath || relativePath.startsWith("..")) return null;
		return { repoRoot, relativePath: relativePath === "" ? "." : relativePath };
	}

	private normalizeGitPath(pathValue: string): string {
		return pathValue.replace(/\\/g, "/");
	}
}

export async function isGitRepository(projectRoot: string): Promise<boolean> {
	try {
		const subprocess = Bun.spawn(["git", "rev-parse", "--git-dir"], {
			cwd: projectRoot,
			stdin: "ignore",
			stdout: "ignore",
			stderr: "ignore",
		});

		return (await subprocess.exited) === 0;
	} catch {
		return false;
	}
}

export async function initializeGitRepository(projectRoot: string): Promise<void> {
	try {
		await $`git init`.cwd(projectRoot).quiet();
	} catch (error) {
		throw new Error(`Failed to initialize git repository: ${error}`);
	}
}
