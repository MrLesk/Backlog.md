import { createHash, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import { link, lstat, mkdir, open, readdir, readFile, realpath, rename, stat, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isMap, isScalar, parseDocument as parseYamlDocument } from "yaml";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES, DEFAULT_STATUSES } from "../constants/index.ts";
import { moveWithoutReplacing } from "../core/archived-task-move.ts";
import { findMilestoneRestoreConflict } from "../core/milestone-lifecycle.ts";
import { attachMutationState } from "../core/mutation-state.ts";
import {
	addDocumentIdentity,
	markdownHeader,
	setDocumentExclusion,
	updateMarkdownFile,
} from "../markdown/document-file.ts";
import { patchFrontmatter } from "../markdown/frontmatter.ts";
import {
	parseDecision,
	parseDocument,
	parseMilestone,
	parseTask,
	parseTaskSummary,
	TaskDependenciesParseError,
} from "../markdown/parser.ts";
import { serializeDecision, serializeDocument, serializeTask } from "../markdown/serializer.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import type {
	BacklogConfig,
	ContentRecord,
	ContentRecordKind,
	Decision,
	Document,
	ManagedDocument,
	MarkdownDocumentFile,
	Milestone,
	Task,
} from "../types/index.ts";
import type { BacklogConfigSource } from "../utils/backlog-directory.ts";
import {
	normalizeProjectBacklogDirectory,
	resolveBacklogDirectory,
	resolveBacklogDirectoryFromRootConfig,
} from "../utils/backlog-directory.ts";
import { normalizeBrowserHostname } from "../utils/browser-host.ts";
import { decisionIdKey, decisionIdsEqual, findDecisionById } from "../utils/decision-id.ts";
import {
	documentIdKey,
	documentIdsEqual,
	documentNotFoundMessage,
	findDocumentBySelector,
	isDocumentFileSelector,
	isHiddenName,
	normalizeDocumentId,
} from "../utils/document-id.ts";
import {
	getDocumentSubPathFromRelativePath,
	normalizeDocumentRelativePath,
	normalizeDocumentSubPath,
} from "../utils/document-path.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import type { DraftIdentityFindings } from "../utils/duplicate-detection.ts";
import { AmbiguousIdError, isAmbiguousIdError, RecordRefusedError } from "../utils/entity-id.ts";
import { assertActiveLocksHeld, verifyActiveLocksHeld, withFileLock, withOrderedLocks } from "../utils/file-lock.ts";
import { isWithin } from "../utils/path-within.ts";
import {
	buildGlobPattern,
	extractAnyPrefix,
	filenameMatchesId,
	idForFilename,
	normalizeId,
} from "../utils/prefix-config.ts";
import { assertRevision, getRevision, RecordChangedError } from "../utils/revision.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import {
	AmbiguousTaskIdError,
	draftIdsMatchLoosely,
	extractDraftIdFromFilename,
	extractTaskIdFromFilename,
	findDuplicateDraftFilenameGroups,
	findTaskFile,
	isAmbiguousTaskIdError,
	normalizeTaskIdentity,
	taskIdsEqual,
	type UnreadableTaskFile,
	UnreadableTaskFileError,
} from "../utils/task-path.ts";
import { sortByTaskId } from "../utils/task-sorting.ts";
import { normalizeStoredTimestamp } from "../utils/utc-timestamp.ts";
import { serializeConfig } from "./config-serialization.ts";
import { replaceRecordFile } from "./replace-record.ts";
import {
	checkoutVersion,
	type GitCheckout,
	listCompletely,
	listMatchingFiles,
	MOVE_LOCK_STALE_MS,
	moveLockPath,
	type RecordCheckouts,
	readStableDirectories,
	stableCheckoutVersion,
} from "./stable-read.ts";

export interface WorkingCopyTaskLists {
	activeTasks: Task[];
	archivedTasks: Task[];
}

type TaskChangeTimes = Map<string, number | null>;

export interface WorkingCopyTaskScan extends WorkingCopyTaskLists {
	directoriesUnchanged(): Promise<boolean>;
	changeTimes?: TaskChangeTimes;
}

interface CreateLockOptions {
	timeoutMs?: number;
	retryDelayMs?: number;
	staleMs?: number;
}

interface CreateLockTarget {
	locksDir: string;
	project: string;
}

interface LockAttemptSettings {
	staleMs: number;
	retries: number;
	retryDelayMs: number;
}

/** Config keys stored as YAML lists. `default_assignee` also accepts a single scalar. */
type ConfigListKey =
	| "statuses"
	| "decision_statuses"
	| "labels"
	| "types"
	| "priorities"
	| "projects"
	| "default_assignee"
	| "definition_of_done";

const CONFIG_VALUE_ERROR_NAME = "ConfigValueError";

/** Reports a config value Backlog refuses to guess at, naming the file and the offending key. */
function configValueError(configPath: string, key: string, problem: string, remedy: string): Error {
	const error = new Error(
		`Backlog could not start because ${configPath} has an invalid value for "${key}"${problem ? `: ${problem}` : ""}. ${remedy}`,
	);
	error.name = CONFIG_VALUE_ERROR_NAME;
	return error;
}

/** Reports a config file that YAML could not parse as a mapping document. */
function configDocumentSyntaxError(configPath: string, reason: unknown): Error {
	const detail = (reason instanceof Error ? reason.message : String(reason)).split("\n")[0]?.trim();
	const error = new Error(
		`Backlog could not start because ${configPath} is not valid YAML${detail ? `: ${detail}` : ""}. Edit the file so it is valid YAML, then run the command again.`,
	);
	error.name = CONFIG_VALUE_ERROR_NAME;
	return error;
}

/** Reports a value YAML could not read at all. */
function configSyntaxError(configPath: string, key: string, reason: unknown): Error {
	const detail = (reason instanceof Error ? reason.message : String(reason)).split("\n")[0]?.trim();
	return configValueError(
		configPath,
		key,
		detail ?? "",
		"Edit that key so its value is valid YAML, then run the command again.",
	);
}

/** Names the shape a rejected value turned out to have, for an error a person has to act on. */
function describeConfigValue(value: unknown): string {
	if (value === undefined) return "no value Backlog could read";
	switch (typeof value) {
		case "string":
			return "a scalar";
		case "number":
			return "a number";
		case "boolean":
			return "a boolean";
		default:
			return "a mapping";
	}
}

/** Reports a value YAML read fine but the key cannot hold, such as a scalar where a list belongs. */
function configTypeError(configPath: string, key: ConfigListKey, value: unknown): Error {
	const expected = key === "default_assignee" ? "a list or a single name" : "a list";
	return configValueError(
		configPath,
		key,
		`expected ${expected}, got ${describeConfigValue(value)}`,
		`Edit that key so its value is ${expected}, then run the command again.`,
	);
}

/** True when an error already explains an unreadable config value, so it needs no extra framing. */
export function isConfigValueError(error: unknown): error is Error {
	return error instanceof Error && error.name === CONFIG_VALUE_ERROR_NAME;
}

function findOffendingYamlKey(
	document: ReturnType<typeof parseYamlDocument>,
	error: { code?: string; pos?: [number, number] },
): string | undefined {
	if (error.code === "TAB_AS_INDENT" || !error.pos || !isMap(document.contents)) {
		return undefined;
	}
	const errorPos = error.pos[0];
	let offendingKey: string | undefined;
	for (const pair of document.contents.items) {
		if (isScalar(pair.key) && typeof pair.key.value === "string" && pair.key.range && pair.key.range[0] <= errorPos) {
			offendingKey = pair.key.value;
		}
	}
	return offendingKey;
}

function readConfigListValue(
	parsedMap: Map<unknown, unknown>,
	key: ConfigListKey,
	configPath: string,
): string[] | undefined {
	if (!parsedMap.has(key)) {
		return undefined;
	}
	const parsed = parsedMap.get(key);
	if (parsed === null) {
		return key === "default_assignee" || key === "definition_of_done" ? [] : undefined;
	}
	if (Array.isArray(parsed)) {
		if (key === "definition_of_done") {
			return parsed
				.filter((item): item is string => typeof item === "string")
				.map((item) => item.trim())
				.filter((item) => item.length > 0);
		}
		return parsed.map((item) => String(item).trim()).filter((item) => item.length > 0);
	}
	if (typeof parsed === "string" && key === "default_assignee") {
		const assignee = parsed.trim();
		return assignee ? [assignee] : [];
	}
	throw configTypeError(configPath, key, parsed);
}

const DEFAULT_CREATE_LOCK_TIMEOUT_MS = 30_000;
const DEFAULT_CREATE_LOCK_RETRY_DELAY_MS = 100;
const DEFAULT_CREATE_LOCK_STALE_MS = 10_000;
const TASK_FILE_READ_CONCURRENCY = 32;

interface ParsedTaskFile {
	content: string;
	task: Task;
}

export const CREATE_LOCK_ERROR_CODE = "ECREATELOCK";
export const CREATE_LOCK_ERROR_MESSAGE =
	"Another task create/promote/demote operation is already in progress. Please try again.";

const CREATE_LOCK_ERROR_NAME = "CreateLockError";
const TASK_LOCK_ERROR_NAME = "TaskLockError";
const TASK_LOCK_ERROR_CODE = "ETASKLOCK";

function lockError(name: string, code: string, message: string, cause?: unknown): Error {
	const error = new Error(message, cause === undefined ? undefined : { cause }) as Error & { code?: string };
	error.name = name;
	error.code = code;
	return error;
}

function isLockError(error: unknown, name: string, code: string): error is Error {
	return error instanceof Error && error.name === name && (error as Error & { code?: string }).code === code;
}

function createLockError(message: string, cause?: unknown): Error {
	return lockError(CREATE_LOCK_ERROR_NAME, CREATE_LOCK_ERROR_CODE, message, cause);
}

function taskLockError(message: string, cause?: unknown): Error {
	return lockError(TASK_LOCK_ERROR_NAME, TASK_LOCK_ERROR_CODE, message, cause);
}

/**
 * Records a directory-level listing failure so callers can report it instead of treating an
 * unreadable directory as an empty one. A directory that does not exist yet is normal and is
 * reported as empty; anything else means the contents could not be inspected. The empty string
 * denotes the content directory itself.
 */
function recordUnreadableDirectory(error: unknown, unreadable?: string[]): void {
	if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return;
	unreadable?.push("");
}

function requireRecordFilename(name: string, recordKind: string): string {
	if (name === "" || name === "." || name === ".." || /[\\/]/.test(name)) {
		throw new Error(`${recordKind} path must be one file name in its folder: ${name}`);
	}
	return name;
}

/** Whether `path` is `directory` itself or lies inside it. Both are real paths, with links resolved. */
function isWithinDirectory(directory: string, path: string): boolean {
	return path === directory || path.startsWith(`${directory}${sep}`);
}

function normalizeRecordTimestamps(record: Task | Document): void {
	record.createdDate = normalizeStoredTimestamp(record.createdDate);
	if (record.updatedDate) record.updatedDate = normalizeStoredTimestamp(record.updatedDate);
}

/**
 * The failure a save reports when the file it would write is taken by another file. The message
 * speaks only about that file: a command that saves several records may have saved others before
 * this save was refused.
 */
function pathTakenError(path: string): Error {
	return new Error(
		`Cannot write ${path}: another file already exists at that path and was left unchanged. Move or rename the existing file, then try again.`,
	);
}

/**
 * Whether `path` holds a file other than the one at `ownPath`. Two different paths can name one
 * file, for example when they differ only in letter case on a case-insensitive file system, so
 * the files are compared by identity and not by name. Links are compared as links, not followed.
 */
async function targetStatus(path: string, ownPath: string): Promise<"free" | "own" | "taken"> {
	const identify = async (filePath: string) => {
		try {
			return await lstat(filePath, { bigint: true });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
	};
	const [taken, own] = await Promise.all([identify(path), identify(ownPath)]);
	if (!taken) return "free";
	return own && taken.dev === own.dev && taken.ino === own.ino ? "own" : "taken";
}

export function isCreateLockError(error: unknown): error is Error {
	return isLockError(error, CREATE_LOCK_ERROR_NAME, CREATE_LOCK_ERROR_CODE);
}

export function isTaskLockError(error: unknown): error is Error {
	return isLockError(error, TASK_LOCK_ERROR_NAME, TASK_LOCK_ERROR_CODE);
}

/** Raises the shared fail-fast lock failure for contention detected outside an acquisition. */
export function newTaskLockError(taskId: string): Error {
	return taskLockError(taskLockErrorMessage(taskId));
}

export function taskLockErrorMessage(taskId: string): string {
	return `Edit failed: ${taskId} is being modified by another process; retry if appropriate.`;
}

/** Recovery needs both copies if an outside edit prevented a link from being restored. */
export class IncompleteMoveError extends RecordRefusedError {}

/** A workspace move publishes the new file before changing links, then removes the original last. */
export interface RecordMoveLinks {
	linkHashes?: Record<string, string>;
	rewriteBody(body: string): string;
	sourceQuestion?: string;
	updateLinks(removeSource: () => Promise<void>): Promise<void>;
}

/**
 * The only handle through which a draft may be read or mutated: the exact file plus the id
 * derived from that file's name. Nothing may re-resolve a draft id to a different path.
 */
export interface DraftFileReference {
	filePath: string;
	canonicalId: string;
}

export class DraftParseError extends Error {
	constructor(filename: string) {
		super(`Draft file ${filename} could not be parsed. Repair or remove the file, then rerun the edit.`);
		this.name = "DraftParseError";
	}
}

export class DraftIdentityError extends Error {
	constructor(filename: string, frontmatterId: string, filenameId: string | null) {
		super(
			`Draft file ${filename} declares frontmatter id ${frontmatterId}, which does not match its filename id ${filenameId ?? "(unreadable)"}. Fix the frontmatter id or rename the file so they agree, then rerun the edit.`,
		);
		this.name = "DraftIdentityError";
	}
}

/** The YAML parser describes a fault in its first line, which ends with the line and column in the file, as "(3:14)". */
function readFaultReason(error: unknown): string {
	const [firstLine = ""] = (error instanceof Error ? error.message : String(error)).split("\n");
	return firstLine.replace(/ \((\d+):\d+\)$/, " (line $1)").replace(/\.$/, "");
}

const PROJECT_FILE_TEXT_LIMIT = 1024 * 1024;

export class ProjectFileError extends Error {
	constructor(
		readonly reason: "invalid" | "outside" | "missing" | "unsupported",
		message: string,
		readonly path?: string,
	) {
		super(message);
	}
}

function formatMegabytes(bytes: number): string {
	return `${Math.ceil((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

export class BacklogDirectoryChangedError extends Error {
	constructor() {
		super(
			"The configured Backlog directory changed. Restore its original value or restart the workspace browser to use the new directory.",
		);
	}
}

/** Git switched the branch during an edit. A new edit must start from the records of the new branch. */
export class CheckoutChangedError extends Error {
	constructor() {
		super("The checkout changed during this edit. Open the task again.");
	}
}

/**
 * The top folder of the Git checkout that has this folder: the closest folder upwards with a `.git` entry, or null. Links
 * are followed. An entry that cannot be checked counts too, so that Git is asked and reports the problem.
 */
async function checkoutRoot(folder: string): Promise<string | null> {
	const current = await realpath(folder).catch(() => folder);
	const hasGitEntry = await lstat(join(current, ".git")).then(
		() => true,
		(error) => error.code !== "ENOENT",
	);
	if (hasGitEntry) return current;
	const parent = dirname(current);
	return parent === current ? null : checkoutRoot(parent);
}

/** An empty .git file can stop Git before it reaches a real checkout further up.
 * Only use a local lock when every .git entry above the project is an empty placeholder. */
async function onlyEmptyGitParents(root: string): Promise<boolean> {
	let current: string | null = root;
	while (current) {
		const entry = join(current, ".git");
		const info = await lstat(entry);
		if (info.isDirectory()) {
			if ((await readdir(entry)).length > 0) return false;
		} else if (!info.isFile() || info.size !== 0) {
			return false;
		}
		const parent = dirname(current);
		current = parent === current ? null : await checkoutRoot(parent);
	}
	return true;
}

export class FileSystem {
	private pinnedBacklogDirectory?: string;
	private resolvedBacklogDir: string;
	private resolvedBacklogDirName: string;
	private resolvedConfigPath: string;
	private configSource: BacklogConfigSource;
	private readonly projectRoot: string;
	private readonly gitCheckouts = new Map<string, GitCheckout>();
	private cachedConfig: BacklogConfig | null = null;
	private cachedConfigSnapshot: { path: string; content: string } | null = null;
	private readonly parsedTaskFiles = new Map<string, ParsedTaskFile>();
	private taskParseCacheEpoch = 0;
	private taskFileReadGeneration = 0;
	private readonly taskFileReadGenerations = new Map<string, number>();
	private activeTaskFileReads = 0;
	private readonly pendingTaskFileReads: Array<() => void> = [];

	constructor(
		projectRoot: string,
		private readonly workspaceRecords?: { directory: string; config: BacklogConfig },
	) {
		this.projectRoot = projectRoot;
		const resolution = workspaceRecords
			? resolveBacklogDirectoryFromRootConfig(projectRoot, workspaceRecords.directory)
			: resolveBacklogDirectory(projectRoot);
		this.resolvedBacklogDirName = resolution.backlogDir ?? DEFAULT_DIRECTORIES.BACKLOG;
		this.resolvedBacklogDir = resolution.backlogPath ?? join(projectRoot, DEFAULT_DIRECTORIES.BACKLOG);
		this.resolvedConfigPath = resolution.configPath ?? join(this.resolvedBacklogDir, DEFAULT_FILES.CONFIG);
		this.configSource = resolution.configSource ?? "folder";
	}

	/** A workspace project key owns one data directory for the lifetime of its Core. */
	pinBacklogDirectory(): void {
		this.pinnedBacklogDirectory = this.resolvedBacklogDir;
	}

	assertBacklogDirectoryBinding(candidate?: string): void {
		if (this.pinnedBacklogDirectory === undefined) return;
		const current =
			candidate ??
			resolveBacklogDirectory(this.projectRoot).backlogPath ??
			join(this.projectRoot, DEFAULT_DIRECTORIES.BACKLOG);
		if (resolve(current) !== resolve(this.pinnedBacklogDirectory)) throw new BacklogDirectoryChangedError();
	}

	private async getBacklogDir(): Promise<string> {
		return this.resolvedBacklogDir;
	}

	// Public accessors for directory paths
	get backlogDir(): string {
		return this.resolvedBacklogDir;
	}
	get backlogDirName(): string {
		return this.resolvedBacklogDirName;
	}
	get tasksDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.TASKS);
	}
	get completedTasksDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.COMPLETED);
	}
	get archiveTasksDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.ARCHIVE_TASKS);
	}
	isTaskInCompletedDir(task: Pick<Task, "filePath">): boolean {
		if (!task.filePath) return false;
		return isWithin(resolve(this.completedTasksDir), resolve(task.filePath));
	}
	get archiveMilestonesDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.ARCHIVE_MILESTONES);
	}
	get decisionsDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.DECISIONS);
	}

	get docsDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.DOCS);
	}

	get archiveDocsDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.ARCHIVE_DOCS);
	}

	get archiveDecisionsDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS);
	}

	get milestonesDir(): string {
		return join(this.resolvedBacklogDir, DEFAULT_DIRECTORIES.MILESTONES);
	}

	get configFilePath(): string {
		return this.resolvedConfigPath;
	}

	/** Get the project root directory */
	get rootDir(): string {
		return this.projectRoot;
	}

	/** Resolves a local or absolute path to a regular file in this project's checkout. */
	async resolveProjectFile(path: string): Promise<{ filePath: string; size: number }> {
		if (!path || path.includes("\0")) throw new ProjectFileError("invalid", "The file path is empty or not valid.");
		try {
			// realpath must follow a directory link before applying a subsequent "..".
			const candidate = isAbsolute(path) ? path : `${this.projectRoot}${sep}${path}`;
			const filePath = await realpath(candidate);
			if (!isWithin(await realpath(this.projectRoot), filePath)) {
				throw new ProjectFileError("outside", `${path} is outside the project folder.`);
			}
			const stats = await stat(filePath);
			if (stats.isDirectory()) throw new ProjectFileError("unsupported", `${path} is a folder, not a file.`);
			if (!stats.isFile()) throw new ProjectFileError("unsupported", `${path} is not a regular file.`);
			return { filePath, size: stats.size };
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (code === "ENOENT" || code === "ENOTDIR")
				throw new ProjectFileError("missing", `${path} is not in this checkout.`);
			if (code === "ELOOP")
				throw new ProjectFileError("unsupported", `${path} cannot be opened: its symbolic links form a loop.`);
			throw error;
		}
	}

	/** Reads small UTF-8 files. As in Git, a NUL in the first 8,000 bytes marks a binary file. */
	async readProjectFileText(path: string): Promise<string> {
		const { filePath, size } = await this.resolveProjectFile(path);
		if (size > PROJECT_FILE_TEXT_LIMIT)
			throw new ProjectFileError(
				"unsupported",
				`${path} is ${formatMegabytes(size)}. The viewer shows files up to ${formatMegabytes(PROJECT_FILE_TEXT_LIMIT)}.`,
			);
		const bytes = await readFile(filePath);
		if (bytes.subarray(0, 8000).includes(0))
			throw new ProjectFileError("unsupported", `${path} is a binary file, so the viewer does not show it.`);
		return new TextDecoder().decode(bytes);
	}

	invalidateConfigCache(): void {
		this.refreshConfigResolution();
		this.cachedConfig = null;
		this.cachedConfigSnapshot = null;
	}

	getCachedConfigContent(sourceConfigPath: string): string | null {
		return this.cachedConfigSnapshot && resolve(this.cachedConfigSnapshot.path) === resolve(sourceConfigPath)
			? this.cachedConfigSnapshot.content
			: null;
	}

	publishConfig(config: BacklogConfig, sourceConfigPath: string, content: string): boolean {
		const rootConfigPath = join(this.projectRoot, DEFAULT_FILES.ROOT_CONFIG);
		if (resolve(sourceConfigPath) === resolve(rootConfigPath)) {
			if (config.backlogDirectory !== undefined && normalizeProjectBacklogDirectory(config.backlogDirectory) === null) {
				return false;
			}
			const resolution = resolveBacklogDirectoryFromRootConfig(this.projectRoot, config.backlogDirectory);
			if (!resolution.backlogDir || !resolution.backlogPath || resolution.configSource !== "root") {
				return false;
			}
			this.applyConfigResolution(resolution);
		}
		this.cachedConfig = config;
		this.cachedConfigSnapshot = { path: sourceConfigPath, content };
		return true;
	}

	private refreshConfigResolution(): void {
		this.applyConfigResolution(resolveBacklogDirectory(this.projectRoot));
	}

	private applyConfigResolution(resolution: ReturnType<typeof resolveBacklogDirectory>): void {
		const backlogDirName = resolution.backlogDir ?? DEFAULT_DIRECTORIES.BACKLOG;
		const backlogDir = resolution.backlogPath ?? join(this.projectRoot, DEFAULT_DIRECTORIES.BACKLOG);
		this.assertBacklogDirectoryBinding(backlogDir);
		if (resolve(backlogDir) !== resolve(this.resolvedBacklogDir)) {
			this.invalidateTaskParseCache();
		}
		this.resolvedBacklogDirName = backlogDirName;
		this.resolvedBacklogDir = backlogDir;
		this.resolvedConfigPath = resolution.configPath ?? join(this.resolvedBacklogDir, DEFAULT_FILES.CONFIG);
		this.configSource = resolution.configSource ?? "folder";
	}

	setBacklogDirectory(backlogDir: string): void {
		const normalized = normalizeProjectBacklogDirectory(backlogDir);
		if (!normalized) {
			throw new Error("Backlog directory must be a project-relative path.");
		}
		const nextBacklogDir = join(this.projectRoot, normalized);
		this.assertBacklogDirectoryBinding(nextBacklogDir);
		if (resolve(nextBacklogDir) !== resolve(this.resolvedBacklogDir)) {
			this.invalidateTaskParseCache();
		}
		this.resolvedBacklogDirName = normalized;
		this.resolvedBacklogDir = nextBacklogDir;
		if (this.configSource === "folder") {
			this.resolvedConfigPath = join(this.resolvedBacklogDir, DEFAULT_FILES.CONFIG);
		}
	}

	private invalidateTaskParseCache(): void {
		this.taskParseCacheEpoch++;
		this.parsedTaskFiles.clear();
		this.taskFileReadGenerations.clear();
	}

	setConfigLocation(configSource: BacklogConfigSource): void {
		this.configSource = configSource;
		this.resolvedConfigPath =
			configSource === "root"
				? join(this.projectRoot, DEFAULT_FILES.ROOT_CONFIG)
				: join(this.resolvedBacklogDir, DEFAULT_FILES.CONFIG);
	}

	resolveBacklogDirectoryInfo() {
		return resolveBacklogDirectory(this.projectRoot);
	}

	private async getTasksDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.TASKS);
	}

	async getDraftsDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.DRAFTS);
	}

	async getCompletedTasksDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.COMPLETED);
	}

	async getArchiveTasksDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_TASKS);
	}

	private async getArchiveMilestonesDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_MILESTONES);
	}

	private async getArchiveDraftsDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_DRAFTS);
	}

	private async getDecisionsDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.DECISIONS);
	}

	private async getDocsDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.DOCS);
	}

	private async getMilestonesDir(): Promise<string> {
		const backlogDir = await this.getBacklogDir();
		return join(backlogDir, DEFAULT_DIRECTORIES.MILESTONES);
	}

	/** Returns the project's existing off-board task directories (`completed` and `archive/tasks`). */
	async getArchivedTaskDirs(scope: "all" | "completed" | "archived" = "all"): Promise<string[]> {
		const backlogDir = await this.getBacklogDir();
		const candidates =
			scope === "completed"
				? [join(backlogDir, DEFAULT_DIRECTORIES.COMPLETED)]
				: scope === "archived"
					? [join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_TASKS)]
					: [join(backlogDir, DEFAULT_DIRECTORIES.COMPLETED), join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_TASKS)];
		const existing: string[] = [];
		for (const directory of candidates) {
			const realDirectory = await realpath(directory).catch(() => null);
			if (realDirectory !== null) existing.push(directory);
		}
		return existing;
	}

	async ensureBacklogStructure(): Promise<void> {
		const backlogDir = await this.getBacklogDir();
		const directories = [
			backlogDir,
			join(backlogDir, DEFAULT_DIRECTORIES.TASKS),
			join(backlogDir, DEFAULT_DIRECTORIES.DRAFTS),
			join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_TASKS),
			join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_DRAFTS),
			join(backlogDir, DEFAULT_DIRECTORIES.MILESTONES),
			join(backlogDir, DEFAULT_DIRECTORIES.ARCHIVE_MILESTONES),
			join(backlogDir, DEFAULT_DIRECTORIES.DOCS),
			join(backlogDir, DEFAULT_DIRECTORIES.DECISIONS),
		];

		for (const dir of directories) {
			try {
				await mkdir(dir, { recursive: true });
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
				if (!(await stat(dir)).isDirectory()) throw error;
			}
		}
	}

	private toCreateLockError(error: unknown): Error {
		if (isCreateLockError(error)) {
			return error;
		}

		const code = (error as NodeJS.ErrnoException | undefined)?.code;
		if (code === "ELOCKED") {
			return createLockError(CREATE_LOCK_ERROR_MESSAGE, error);
		}
		if (code === "ECOMPROMISED") {
			return createLockError("Task creation lock was interrupted. Please try again.", error);
		}
		return error instanceof Error ? error : new Error(String(error));
	}

	private toTaskLockError(error: unknown, taskId: string): Error {
		if (isTaskLockError(error)) {
			return error;
		}

		const code = (error as NodeJS.ErrnoException | undefined)?.code;
		if (code === "ELOCKED") {
			return taskLockError(taskLockErrorMessage(taskId), error);
		}
		if (code === "ENOENT") {
			// The file was moved or removed between loading the snapshot and locking it.
			return taskLockError(`Edit failed: ${taskId} was moved or removed by another process.`, error);
		}
		if (code === "ECOMPROMISED") {
			return taskLockError(`Edit failed: the lock on ${taskId} was interrupted; retry if appropriate.`, error);
		}
		return error instanceof Error ? error : new Error(String(error));
	}

	/** The checkout of a project root, for locks and edits. A read of record files needs `getRecordCheckouts`, because the
	 * files can be in another checkout. */
	async getGitCheckout(projectRoot = this.projectRoot): Promise<GitCheckout | null> {
		if ((await this.loadConfig())?.filesystemOnly) return null;
		return this.findGitCheckout(projectRoot);
	}

	/**
	 * The checkouts that have the record files in these folders. A read must watch them, because Git can replace the files
	 * during the read, also with `filesystem_only: true`. Usually it is only the checkout of the project root. But the
	 * backlog folder, or a folder in it, can be a link into another repository or worktree, or a repository itself.
	 */
	async getRecordCheckouts(folders: string[]): Promise<RecordCheckouts> {
		const checkouts: GitCheckout[] = [];
		for (const root of new Set(await Promise.all(folders.map(checkoutRoot)))) {
			const checkout = await this.findRecordCheckout(root);
			if (checkout === "unknown") return "unknown";
			if (checkout) checkouts.push(checkout);
		}
		return checkouts;
	}

	private async findRecordCheckout(root: string | null): Promise<GitCheckout | null | "unknown"> {
		const isProjectCheckout = root === (await checkoutRoot(this.projectRoot));
		if (isProjectCheckout && !(await this.loadConfig())?.filesystemOnly) return this.getGitCheckout();
		if (!root) return null;
		// In a Git hook these variables make Git answer for the repository of the hook, also in another repository.
		if (!isProjectCheckout && (process.env.GIT_DIR || process.env.GIT_INDEX_FILE)) return "unknown";
		// Edits do not need this checkout, so a read goes on when Git cannot find it.
		const checkout = await this.findGitCheckout(root).catch(() => "unknown" as const);
		if (checkout === null || checkout === "unknown") return checkout;
		return { ...checkout, onlyForReads: true };
	}

	private async findGitCheckout(folder: string): Promise<GitCheckout | null> {
		const known = this.gitCheckouts.get(folder);
		if (known) return known;
		const realFolder = await realpath(folder).catch((error) => {
			if (error.code === "ENOENT") return null;
			throw error;
		});
		if (!realFolder) return null;
		// Avoid invoking Git for ordinary filesystem projects. A checkout with
		// broken metadata must still fail closed before using a private lock.
		const root = process.env.GIT_DIR ? null : await checkoutRoot(realFolder);
		const gitEntry = root ? join(root, ".git") : process.env.GIT_DIR;
		if (!gitEntry) return null;
		try {
			const subprocess = Bun.spawn(
				["git", "rev-parse", "--git-common-dir", "--git-path", "index", "--git-path", "HEAD", "--show-prefix"],
				{
					cwd: folder,
					stdin: "ignore",
					stdout: "pipe",
					stderr: "ignore",
					env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } as Record<string, string>,
				},
			);
			const [exitCode, stdout] = await Promise.all([subprocess.exited, new Response(subprocess.stdout).text()]);
			if (exitCode !== 0 && root && root !== realFolder && (await onlyEmptyGitParents(root))) return null;
			const [commonDir, index, head, prefix = ""] = stdout.split(/\r?\n/);
			if (exitCode !== 0 || !commonDir || !index || !head) throw new Error("Cannot locate the Git checkout.");
			const checkout = {
				directory: await realpath(resolve(folder, commonDir)),
				index: resolve(folder, index),
				head: resolve(folder, head),
				prefix,
			};
			this.gitCheckouts.set(folder, checkout);
			return checkout;
		} catch (cause) {
			throw new Error(`Cannot locate the shared Git lock for ${folder}. Check ${gitEntry}.`, {
				cause,
			});
		}
	}

	/** Bind an edit to the checkout that supplied its input, even if a different
	 * branch has a task with the same ID and identical file bytes. */
	async checkoutGuard(): Promise<(mode?: "no-wait") => Promise<void>> {
		const checkout = await this.getGitCheckout();
		const expected = await stableCheckoutVersion(checkout);
		const directory = this.backlogDir;
		return async (mode) => {
			const readVersion = mode === "no-wait" ? checkoutVersion : stableCheckoutVersion;
			if (directory !== this.backlogDir || expected !== (await readVersion(checkout))) throw new CheckoutChangedError();
		};
	}

	private async getCreateLockTarget(backlogDir: string): Promise<CreateLockTarget> {
		const commonGitDir = await this.getGitCheckout();
		if (commonGitDir) {
			const project = `${commonGitDir.prefix}${this.backlogDirName}`;
			const key = createHash("sha256").update(project).digest("hex");
			return {
				project: join(commonGitDir.directory, key),
				locksDir: join(commonGitDir.directory, "backlog.md", "locks", key),
			};
		}

		return {
			project: backlogDir,
			locksDir: join(backlogDir, ".locks"),
		};
	}

	/** Coordinate the shared fields of one identity across linked checkouts. */
	async withSharedTaskLocks<T>(ids: string[], apply: (project: string) => Promise<T>): Promise<T> {
		const { locksDir, project } = await this.getCreateLockTarget(this.backlogDir);
		const keys = [...new Set(ids.map((id) => canonicalTaskId(id)))].sort();
		return withOrderedLocks(
			keys,
			(id, next) => {
				const key = createHash("sha256").update(id).digest("hex");
				return this.withLockTarget(
					undefined,
					join(locksDir, `fields-${key}`),
					{ staleMs: DEFAULT_CREATE_LOCK_STALE_MS, retries: 0, retryDelayMs: 0 },
					(error) => this.toTaskLockError(error, id),
					next,
				);
			},
			() => apply(project),
		);
	}

	// Uses a maintained lockfile with stale-lock recovery.
	async withCreateLock<T>(fn: () => Promise<T>, options: CreateLockOptions = {}): Promise<T> {
		const backlogDir = await this.getBacklogDir();
		return this.lockAllocation(await this.getCreateLockTarget(backlogDir), fn, options);
	}

	/** Order both allocation locks by the actual shared targets. The two sides
	 * may be opened through different checkout paths in the other process. */
	async withProjectMoveLocks<T>(other: FileSystem, fn: () => Promise<T>): Promise<T> {
		const [a, b] = await Promise.all([
			this.getCreateLockTarget(await this.getBacklogDir()),
			other.getCreateLockTarget(await other.getBacklogDir()),
		]);
		if (a.project === b.project) throw new Error("The source and destination point to the same Backlog project.");
		const [first, second] = a.project < b.project ? ([a, b] as const) : ([b, a] as const);
		return this.lockAllocation(first, () => this.lockAllocation(second, fn));
	}

	private async lockAllocation<T>(
		lockTarget: CreateLockTarget,
		fn: () => Promise<T>,
		options: CreateLockOptions = {},
	): Promise<T> {
		const timeoutMs = options.timeoutMs ?? DEFAULT_CREATE_LOCK_TIMEOUT_MS;
		const retryDelayMs = options.retryDelayMs ?? DEFAULT_CREATE_LOCK_RETRY_DELAY_MS;
		return await this.withLockTarget(
			undefined,
			join(lockTarget.locksDir, "create"),
			{
				staleMs: options.staleMs ?? DEFAULT_CREATE_LOCK_STALE_MS,
				retryDelayMs,
				retries: Math.max(Math.ceil(timeoutMs / retryDelayMs) - 1, 0),
			},
			(error) => this.toCreateLockError(error),
			fn,
		);
	}

	/**
	 * Per-task counterpart of the create lock, used to serialize a task's read-modify-write.
	 * It fails fast instead of waiting: on contention the caller (human or agent) decides
	 * whether to retry, and nothing is merged or overwritten behind their back.
	 *
	 * Unlike the create lock, the lockfile lives under this project's backlog directory rather than
	 * the shared git common dir: an edit protects one file, so sibling worktrees editing their own
	 * copy of a task must not fail each other.
	 */
	async withTaskLock<T>(task: Pick<Task, "id" | "filePath">, fn: () => Promise<T>): Promise<T> {
		const filePath = task.filePath?.trim();
		if (!filePath) {
			throw new Error(`Cannot lock task ${task.id} for editing without its file path.`);
		}
		return await this.withEntityLock("task", canonicalTaskId(task.id), fn, filePath);
	}

	/**
	 * Draft counterpart of the per-task lock. The lock key is namespaced by store so a project
	 * whose task prefix is "draft" does not make an unrelated task contend with its draft twin,
	 * while two editors of the same draft file still fail fast against each other.
	 */
	async withDraftLock<T>(reference: DraftFileReference, fn: () => Promise<T>): Promise<T> {
		return await this.withEntityLock("draft", reference.canonicalId, fn, reference.filePath);
	}

	/** Lock the stable ID before looking up a filename that another edit can change. */
	async withContentRecordLock<T>(
		kind: ContentRecordKind,
		id: string,
		fn: () => Promise<T>,
		documentFilePath?: string,
	): Promise<T> {
		const key = documentFilePath
			? `file:${documentFilePath}`
			: kind === "document"
				? documentIdKey(id)
				: decisionIdKey(id);
		// An empty ID cannot match a record. Let the caller return its usual missing-record result.
		if (!key) return await fn();
		return await this.withEntityLock(kind, key, fn);
	}

	private async withEntityLock<T>(
		scope: "task" | "draft" | ContentRecordKind,
		entityId: string,
		fn: () => Promise<T>,
		filePath?: string,
	): Promise<T> {
		const lockKey = entityId
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9._-]+/g, "-")
			.replace(/^\.+/, "");
		let lockName = `${scope}-${lockKey || "unknown"}`;
		// Content IDs come from Markdown. Hash IDs that cannot keep their exact spelling in a portable lock filename.
		if (filePath === undefined && (lockKey !== entityId || lockName.length > 255 || lockName.endsWith("."))) {
			lockName = `${scope}-${createHash("sha256").update(entityId).digest("hex")}`;
		}
		return await this.withLockTarget(
			filePath,
			join(await this.getBacklogDir(), ".locks", lockName),
			{ staleMs: DEFAULT_CREATE_LOCK_STALE_MS, retries: 0, retryDelayMs: 0 },
			(error) => this.toTaskLockError(error, entityId),
			fn,
		);
	}

	/**
	 * Hold a stable set of task locks for one operation. The callback runs only after every
	 * lock is acquired, so a contended task cannot leave an earlier write from a bulk operation
	 * on disk. Sorting also keeps multi-task operations from acquiring the same locks in opposite
	 * orders and deadlocking each other.
	 */
	async withTaskLocks<T>(tasks: Array<Pick<Task, "id" | "filePath">>, fn: () => Promise<T>): Promise<T> {
		const uniqueTasks = Array.from(new Map(tasks.map((task) => [canonicalTaskId(task.id), task])).values()).sort(
			(left, right) => left.id.localeCompare(right.id),
		);
		return await withOrderedLocks(uniqueTasks, (task, next) => this.withTaskLock(task, next), fn);
	}

	/** Draft counterpart of {@link withTaskLocks}: every draft lock is held, in a stable order, before `fn` runs. */
	async withDraftLocks<T>(references: DraftFileReference[], fn: () => Promise<T>): Promise<T> {
		const ordered = Array.from(new Map(references.map((reference) => [reference.filePath, reference])).values()).sort(
			(left, right) => left.canonicalId.localeCompare(right.canonicalId),
		);
		return await withOrderedLocks(ordered, (reference, next) => this.withDraftLock(reference, next), fn);
	}

	/** Decision counterpart of {@link withTaskLocks}: the lock of every decision ID is held, in a stable order, before `fn` runs. */
	async withDecisionLocks<T>(decisionIds: string[], fn: () => Promise<T>): Promise<T> {
		const ordered = Array.from(new Set(decisionIds.map((id) => decisionIdKey(id) ?? id))).sort();
		return await withOrderedLocks(ordered, (id, next) => this.withContentRecordLock("decision", id, next), fn);
	}

	private async withLockTarget<T>(
		existingTarget: string | undefined,
		lockDir: string,
		settings: LockAttemptSettings,
		toError: (error: unknown) => Error,
		fn: () => Promise<T>,
	): Promise<T> {
		let ran = false;
		try {
			return await withFileLock(
				lockDir,
				{
					requireTarget: existingTarget,
					staleMs: settings.staleMs,
					retries: settings.retries,
					retryDelayMs: settings.retryDelayMs,
				},
				async () => {
					ran = true;
					return await fn();
				},
			);
		} catch (error) {
			const code = (error as NodeJS.ErrnoException | undefined)?.code;
			if (!ran || code === "ECOMPROMISED") throw toError(error);
			throw error;
		}
	}

	// Task operations
	/**
	 * The filename for the record's current title and the source file, if any. A task edit
	 * compares the stored title before moving a file, so other edits preserve legacy paths.
	 * A record that was read stays in its folder: a completed or archived task, or an archived
	 * draft, is written back where it is. A new record goes to the tasks or drafts folder.
	 */
	private async resolveTaskWriteTarget(
		task: Task,
		isDraft = false,
	): Promise<{ id: string; filePath: string; loadedFromPath: string | undefined }> {
		let prefix = isDraft ? "draft" : extractAnyPrefix(task.id);
		if (!prefix) prefix = (await this.loadConfig())?.prefixes?.task ?? "task";
		const id = normalizeId(task.id, prefix);
		const loadedFromPath = task.filePath?.trim() ? task.filePath : undefined;
		let directory = isDraft ? await this.getDraftsDir() : await this.getTasksDir();
		if (loadedFromPath) directory = dirname(loadedFromPath);
		let nameId = id;
		if (!isDraft && loadedFromPath) {
			const filenameId = extractTaskIdFromFilename(basename(loadedFromPath));
			// A title edit can replace the title portion but cannot repair a mismatched file ID.
			if (!filenameId || !taskIdsEqual(filenameId, id)) return { id, filePath: loadedFromPath, loadedFromPath };
			nameId = filenameId;
		}
		const filename = `${idForFilename(nameId)} - ${this.sanitizeFilename(task.title)}.md`;
		return { id, filePath: join(directory, filename), loadedFromPath };
	}

	async getTaskWritePath(task: Task, isDraft = false): Promise<string> {
		return (await this.resolveTaskWriteTarget(task, isDraft)).filePath;
	}

	// Transitions supply source content separately because their destination must be created as new.
	async saveTask(task: Task, sourceContent?: string): Promise<string> {
		const { id: taskId, filePath: namedPath, loadedFromPath } = await this.resolveTaskWriteTarget(task);
		const prefix = extractAnyPrefix(taskId) ?? "task";
		let existingTask: Task | null = null;
		let originalContent = sourceContent;
		let originalBytes: Buffer<ArrayBuffer> | undefined;

		if (loadedFromPath) {
			try {
				if (originalContent === undefined) {
					// Decode like Bun.file().text() for revisions, but keep the BOM in the bytes checked on retry.
					originalBytes = await readFile(loadedFromPath);
					originalContent = await new Blob([originalBytes]).text();
				}
				existingTask = parseTask(originalContent);
			} catch (error) {
				if (error instanceof TaskDependenciesParseError) throw error;
				existingTask = null;
			}
		}

		if (loadedFromPath) assertRevision(`Task ${task.id}`, existingTask?.fileRevision, task.fileRevision);
		const persistedTaskId = existingTask?.id && taskIdsEqual(existingTask.id, task.id) ? existingTask.id : taskId;
		const normalizedParentTaskId = task.parentTaskId
			? normalizeId(task.parentTaskId, extractAnyPrefix(task.parentTaskId) ?? prefix)
			: undefined;
		const persistedParentTaskId =
			existingTask?.parentTaskId && task.parentTaskId && taskIdsEqual(existingTask.parentTaskId, task.parentTaskId)
				? existingTask.parentTaskId
				: normalizedParentTaskId;

		normalizeRecordTimestamps(task);
		// Normalize new task IDs before serialization, but preserve existing file identity on updates.
		const normalizedTask = {
			...task,
			id: persistedTaskId,
			parentTaskId: persistedParentTaskId,
		};
		const content = serializeTask(normalizedTask, originalContent);
		const titleChanged = existingTask && existingTask.title !== task.title;
		const filepath = loadedFromPath && !titleChanged ? loadedFromPath : namedPath;
		// An explicit path on a new task still needs an exclusive create.
		const source = originalContent === undefined ? undefined : loadedFromPath;
		const retry =
			originalBytes && source === filepath ? { bytes: originalBytes, record: `Task ${task.id}` } : undefined;
		await this.writeRecordFile(filepath, content, source, retry);
		if (loadedFromPath) task.filePath = filepath;
		task.fileRevision = getRevision(content);
		return filepath;
	}

	/** Replace only the version that was read. The caller holds its lock. `record` names it in the refusal. */
	async writeRecordIfUnchanged(path: string, before: string, after: string, record: string): Promise<void> {
		if ((await readFile(path, "utf8")) !== before) throw new RecordChangedError(record);
		await this.writeRecordFile(path, after, path);
	}

	// The temporary name is never Markdown. A reader with an open descriptor can finish
	// reading the previous version even after the new directory entry is installed.
	private async writeRecordFile(
		targetPath: string,
		content: string,
		loadedFromPath: string | undefined,
		retry?: { bytes: Buffer; record: string },
	): Promise<string | undefined> {
		const verifyCheckout = await this.checkoutGuard();
		await this.ensureDirectoryExists(dirname(targetPath));
		const source = loadedFromPath && (await realpath(loadedFromPath));
		const temp = join(dirname(source || targetPath), `.backlog-${randomUUID()}.tmp`);
		const file = await open(temp, "wx");
		try {
			try {
				if (source) await file.chmod((await stat(source)).mode & 0o777);
				await file.writeFile(content);
			} finally {
				await file.close();
			}
			await verifyCheckout();
			assertActiveLocksHeld();
			if (!loadedFromPath || !source) {
				// Claim a new name only after writing every byte. Never overwrite an existing file.
				await link(temp, targetPath);
				return;
			}
			if (loadedFromPath === targetPath) {
				const verifyRetry =
					retry &&
					(async () => {
						await verifyCheckout("no-wait");
						if ((await realpath(loadedFromPath)) !== source || !retry.bytes.equals(await readFile(source))) {
							throw new RecordChangedError(retry.record);
						}
						await verifyActiveLocksHeld();
					});
				await replaceRecordFile(temp, source, verifyRetry);
				return;
			}
			await this.withRecordMove(async () => {
				const status = await targetStatus(targetPath, loadedFromPath);
				if (status === "taken") throw pathTakenError(targetPath);
				assertActiveLocksHeld();
				// A case-only rename can already point at the source on this filesystem.
				if (status === "own") {
					await rename(loadedFromPath, targetPath);
				} else {
					await moveWithoutReplacing(loadedFromPath, targetPath);
				}
				try {
					assertActiveLocksHeld();
					await replaceRecordFile(temp, await realpath(targetPath));
				} catch (error) {
					if (status === "own") await rename(targetPath, loadedFromPath);
					else await moveWithoutReplacing(targetPath, loadedFromPath);
					throw error;
				}
			});
			return loadedFromPath;
		} catch (error) {
			// A lock may have been replaced during the last refusal, with no retry left to detect it.
			if (retry) await verifyActiveLocksHeld();
			if ((error as NodeJS.ErrnoException).code === "EEXIST") throw pathTakenError(targetPath);
			throw error;
		} finally {
			await unlink(temp).catch((error) => {
				if (error.code !== "ENOENT") throw error;
			});
		}
	}

	// Directory moves are short. Only movers wait for each other. Ordinary edits on
	// independent files and all stable reads can proceed in parallel.
	async withRecordMove<T>(move: () => Promise<T>): Promise<T> {
		return this.withLockTarget(
			undefined,
			moveLockPath(this.backlogDir),
			{ staleMs: MOVE_LOCK_STALE_MS, retries: 200, retryDelayMs: 10 },
			(error) => this.toTaskLockError(error, "record move"),
			move,
		);
	}

	async withDependencyLock<T>(apply: () => Promise<T>): Promise<T> {
		// Creates, promotions and deletion cleanup also validate the dependency graph.
		const { locksDir } = await this.getCreateLockTarget(this.backlogDir);
		return this.withLockTarget(
			undefined,
			join(locksDir, "create"),
			{ staleMs: DEFAULT_CREATE_LOCK_STALE_MS, retries: 0, retryDelayMs: 0 },
			(error) => this.toTaskLockError(error, "task dependencies"),
			apply,
		);
	}

	async readWorkingCopyTaskLists(
		options: { readActive?: () => Promise<Task[]>; trackChanges?: boolean } = {},
	): Promise<WorkingCopyTaskScan> {
		const folders = [this.tasksDir, this.completedTasksDir, this.archiveTasksDir];
		return readStableDirectories(
			this.backlogDir,
			folders,
			async (directoriesUnchanged) => {
				const changeTimes = options.trackChanges ? new Map<string, number | null>() : undefined;
				const [activeTasks, archivedTasks] = await Promise.all([
					options.readActive ? options.readActive() : this.listTasks(changeTimes),
					this.listArchivedTasks("all", changeTimes),
				]);
				return { activeTasks, archivedTasks, directoriesUnchanged, changeTimes };
			},
			await this.getRecordCheckouts(folders),
		);
	}

	async loadTask(taskId: string): Promise<Task | null> {
		try {
			const { activeTasks, archivedTasks } = await this.readWorkingCopyTaskLists();
			const identityMatches = [...activeTasks, ...archivedTasks].filter((task) => taskIdsEqual(taskId, task.id));
			if (identityMatches.length > 1) {
				throw new AmbiguousTaskIdError(
					taskId,
					identityMatches.map((task) => task.filePath ?? task.id),
				);
			}
			const activeMatch = activeTasks.find((task) => taskIdsEqual(taskId, task.id));
			if (activeMatch?.filePath) return taskWithDetails(activeMatch);
			if (identityMatches.length === 1) return null;
			const match = await this.readNamedTask(taskId);
			return match && taskWithDetails(match);
		} catch (error) {
			if (isAmbiguousTaskIdError(error) || error instanceof UnreadableTaskFileError) throw error;
			return null;
		}
	}

	/**
	 * Lists skip unreadable files. An explicit lookup explains why the file with this ID in its name was skipped, also
	 * for a completed or archived task. It returns active tasks only.
	 */
	async readNamedTask(taskId: string): Promise<Task | null> {
		const file = await findTaskFile(taskId, this);
		if (!file) return null;
		const task = await this.readSkippedTaskFile(file.path);
		return file.isActive ? task : null;
	}

	/** The files that `listTasks` and `listArchivedTasks` left out of the given lists. Reads no other task file. */
	async findUnreadableTaskFiles({ activeTasks, archivedTasks }: WorkingCopyTaskLists): Promise<UnreadableTaskFile[]> {
		const listedPaths = new Set([...activeTasks, ...archivedTasks].map((task) => task.filePath));
		const skippedPaths: string[] = [];
		for (const directory of [await this.getTasksDir(), ...(await this.getArchivedTaskDirs())]) {
			const paths = (await this.listTaskFileNames(directory)).map((name) => join(directory, name));
			skippedPaths.push(...paths.filter((path) => !listedPaths.has(path)));
		}
		const unreadable: UnreadableTaskFile[] = [];
		for (const path of skippedPaths.sort((left, right) => left.localeCompare(right))) {
			try {
				await this.readSkippedTaskFile(path);
			} catch (error) {
				if (!(error instanceof UnreadableTaskFileError)) throw error;
				unreadable.push(error.file);
			}
		}
		return unreadable;
	}

	/** Null when another program has removed the file since it was listed. */
	private async readSkippedTaskFile(filePath: string): Promise<Task | null> {
		try {
			return await this.readActiveTaskFile(filePath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return null;
			throw new UnreadableTaskFileError({
				path: relative(this.projectRoot, filePath).split(sep).join("/"),
				reason: readFaultReason(error),
			});
		}
	}

	/** A same-size edit can restore the modification time without changing the directory.
	 * Check file change times for new links and ID claims, and the exact text of every write target. */
	async recheckLockedTasks(scan: WorkingCopyTaskScan, locked: Task[]): Promise<WorkingCopyTaskLists> {
		if (!scan.changeTimes || !(await scan.directoriesUnchanged())) return this.readWorkingCopyTaskLists();
		const files = [...scan.changeTimes];
		for (let i = 0; i < files.length; i += TASK_FILE_READ_CONCURRENCY) {
			const batch = files.slice(i, i + TASK_FILE_READ_CONCURRENCY);
			const changed = await Promise.all(
				batch.map(async ([path, time]) => {
					const info = await stat(path).catch(() => null);
					return info?.ctimeMs !== time;
				}),
			);
			if (changed.includes(true)) return this.readWorkingCopyTaskLists();
		}
		for (const task of locked) {
			const { filePath, fileRevision } = task;
			if (!filePath || !fileRevision || getRevision(await Bun.file(filePath).text()) !== fileRevision)
				return this.readWorkingCopyTaskLists();
		}
		return (await scan.directoriesUnchanged()) ? scan : this.readWorkingCopyTaskLists();
	}

	private async withTaskFileReadSlot<T>(read: () => Promise<T>): Promise<T> {
		if (this.activeTaskFileReads < TASK_FILE_READ_CONCURRENCY) {
			this.activeTaskFileReads++;
		} else {
			await new Promise<void>((resolve) => this.pendingTaskFileReads.push(resolve));
		}

		try {
			return await read();
		} finally {
			const next = this.pendingTaskFileReads.shift();
			if (next) {
				// Transfer this slot directly to the next reader before it resumes.
				next();
			} else {
				this.activeTaskFileReads--;
			}
		}
	}

	/** Re-read for freshness, but only reparse when the exact text changed. */
	private async readParsedTaskFile(filepath: string, cacheEpoch = this.taskParseCacheEpoch): Promise<Task> {
		const cacheKey = resolve(filepath);
		const generation = ++this.taskFileReadGeneration;
		if (cacheEpoch === this.taskParseCacheEpoch) {
			this.taskFileReadGenerations.set(cacheKey, generation);
		}
		const content = await this.withTaskFileReadSlot(async () => await Bun.file(filepath).text());
		const cached = this.parsedTaskFiles.get(cacheKey);
		if (cached?.content === content) {
			return structuredClone(cached.task);
		}

		const parsed = parseTaskSummary(content);
		if (cacheEpoch === this.taskParseCacheEpoch && this.taskFileReadGenerations.get(cacheKey) === generation) {
			this.parsedTaskFiles.set(cacheKey, { content, task: parsed });
		}
		// Task consumers mutate nested lists while preparing edits and branch metadata.
		return structuredClone(parsed);
	}

	async readActiveTaskFile(filepath: string): Promise<Task> {
		return this.readTaskFile(filepath, this.taskParseCacheEpoch, true);
	}

	private async readTaskFile(
		filepath: string,
		cacheEpoch: number,
		normalize: boolean,
		changeTimes?: TaskChangeTimes,
	): Promise<Task> {
		const metadata = stat(filepath);
		// Record the version before reading the text, including for files the parser skips.
		if (changeTimes) changeTimes.set(filepath, (await metadata).ctimeMs);
		const [task, info] = await Promise.all([this.readParsedTaskFile(filepath, cacheEpoch), metadata]);
		return { ...(normalize ? normalizeTaskIdentity(task) : task), filePath: filepath, lastModified: info.mtime };
	}

	private async readTaskFiles(
		directory: string,
		files: string[],
		options: { normalizeIdentity: boolean; debugLabel: string; changeTimes?: TaskChangeTimes },
		cacheEpoch = this.taskParseCacheEpoch,
	): Promise<Task[]> {
		const directoryPath = resolve(directory);
		const livePaths = new Set(files.map((file) => resolve(directory, file)));
		if (cacheEpoch === this.taskParseCacheEpoch) {
			const trackedPaths = new Set([...this.parsedTaskFiles.keys(), ...this.taskFileReadGenerations.keys()]);
			for (const trackedPath of trackedPaths) {
				if (dirname(trackedPath) === directoryPath && !livePaths.has(trackedPath)) {
					this.parsedTaskFiles.delete(trackedPath);
					this.taskFileReadGenerations.delete(trackedPath);
				}
			}
		}

		const tasks = new Array<Task | undefined>(files.length);
		let nextIndex = 0;
		const worker = async () => {
			while (nextIndex < files.length) {
				const index = nextIndex++;
				const file = files[index];
				if (!file) continue;
				const filepath = join(directory, file);
				try {
					tasks[index] = await this.readTaskFile(filepath, cacheEpoch, options.normalizeIdentity, options.changeTimes);
				} catch (error) {
					if (options.changeTimes && !options.changeTimes.has(filepath)) options.changeTimes.set(filepath, null);
					if (process.env.DEBUG) {
						console.error(`Failed to parse ${options.debugLabel} ${filepath}`, error);
					}
				}
			}
		};

		await Promise.all(Array.from({ length: Math.min(TASK_FILE_READ_CONCURRENCY, files.length) }, () => worker()));
		return tasks.filter((task): task is Task => task !== undefined);
	}

	/** The files in a folder whose name starts with the configured task prefix. A folder that cannot be read has none. */
	private async listTaskFileNames(directory: string): Promise<string[]> {
		const config = await this.loadConfig();
		const taskPrefix = (config?.prefixes?.task ?? "task").toLowerCase();
		return listMatchingFiles(directory, buildGlobPattern(taskPrefix)).catch(() => []);
	}

	async listTasks(changeTimes?: TaskChangeTimes): Promise<Task[]> {
		const cacheEpoch = this.taskParseCacheEpoch;
		let tasksDir: string;
		try {
			tasksDir = await this.getTasksDir();
		} catch (_error) {
			return [];
		}

		const tasks = await this.readTaskFiles(
			tasksDir,
			await this.listTaskFileNames(tasksDir),
			{
				normalizeIdentity: true,
				debugLabel: "task file",
				changeTimes,
			},
			cacheEpoch,
		);

		return sortByTaskId(tasks);
	}

	/**
	 * Every archived task in the working copy. This is the one place archived tasks are loaded:
	 * whatever needs archived tasks calls it, so they all see the same directories. Code that needs
	 * only the file names, such as the task ID step, lists those directories itself and loads nothing.
	 */
	async listArchivedTasks(
		scope: "all" | "completed" | "archived" = "all",
		changeTimes?: TaskChangeTimes,
	): Promise<Task[]> {
		const cacheEpoch = this.taskParseCacheEpoch;
		let archivedTaskDirs: string[];
		try {
			archivedTaskDirs = await this.getArchivedTaskDirs(scope);
		} catch (_error) {
			return [];
		}

		const tasks: Task[] = [];
		for (const directory of archivedTaskDirs) {
			tasks.push(
				...(await this.readTaskFiles(
					directory,
					await this.listTaskFileNames(directory),
					{ normalizeIdentity: false, debugLabel: "archived task file", changeTimes },
					cacheEpoch,
				)),
			);
		}

		return sortByTaskId(tasks);
	}

	async archiveDraft(draftId: string): Promise<{ sourcePath: string; targetPath: string } | null> {
		// Whole-file operation: the argument names the file to move, so filename binding is the
		// identity that matters and frontmatter equivalence is not required. The draft lock spans
		// read-copy-unlink so a concurrent edit cannot be archived in pre-edit form or lost.
		const sourcePath = await this.resolveDraftFilePath(draftId);
		if (!sourcePath) return null;
		const canonicalId = extractDraftIdFromFilename(basename(sourcePath));
		if (!canonicalId) return null;
		const archiveDraftsDir = await this.getArchiveDraftsDir();

		return await this.withDraftLock({ filePath: sourcePath, canonicalId }, async () => {
			const filename = basename(sourcePath);
			const targetPath = join(archiveDraftsDir, filename);

			const content = await Bun.file(sourcePath).text();
			await this.withRecordMove(async () => {
				await this.writeRecordFile(targetPath, content, undefined);
				await unlink(sourcePath);
			});

			return { sourcePath, targetPath };
		});
	}

	async restoreDraft(draftId: string): Promise<{ sourcePath: string; targetPath: string } | null> {
		const sourcePath = await this.resolveArchivedDraftFilePath(draftId);
		if (!sourcePath) return null;
		const canonicalId = extractDraftIdFromFilename(basename(sourcePath));
		if (!canonicalId) return null;
		const draftsDir = await this.getDraftsDir();

		return await this.withDraftLock({ filePath: sourcePath, canonicalId }, async () => {
			const targetPath = join(draftsDir, basename(sourcePath));
			const content = await Bun.file(sourcePath).text();
			await this.withRecordMove(async () => {
				await this.writeRecordFile(targetPath, content, undefined);
				await unlink(sourcePath);
			});
			return { sourcePath, targetPath };
		});
	}

	/**
	 * Parses one exact draft file path without identity validation; whole-file operations
	 * (archive/promote) are bound by filename and must tolerate frontmatter drift.
	 */
	async loadDraftFromFile(filePath: string): Promise<Task | null> {
		try {
			const task = normalizeTaskIdentity(parseTask(await Bun.file(filePath).text()));
			return { ...task, filePath };
		} catch {
			return null;
		}
	}

	/** Publish the new identity before removing the exact file we read. Both
	 * directions use the same move lock so readers never accept both copies. */
	async moveTaskBetweenStates(source: Task, next: Task, destination: "task" | "draft"): Promise<string> {
		const path = source.filePath;
		const record = `${destination === "draft" ? "Task" : "Draft"} ${source.id}`;
		if (!path) throw new RecordChangedError(record);
		return this.withRecordMove(async () => {
			const content = await Bun.file(path).text();
			const fileRevision = getRevision(content);
			assertRevision(record, fileRevision, source.fileRevision);
			next.filePath = undefined;
			const saved = destination === "draft" ? await this.saveDraft(next, content) : await this.saveTask(next, content);
			try {
				assertRevision(record, getRevision(await Bun.file(path).text()), fileRevision);
				await unlink(path);
			} catch (error) {
				try {
					if (getRevision(await Bun.file(saved).text()) !== next.fileRevision) throw new Error(`${saved} has changed.`);
					await unlink(saved);
				} catch (cleanupError) {
					const failure =
						destination === "draft"
							? attachMutationState(error, "demotionState", "partial")
							: new Error(
									`Could not finish promotion. Check the original draft at ${path} and the new task at ${saved}.`,
								);
					failure.cause = cleanupError;
					throw failure;
				}
				throw error;
			}
			return saved;
		});
	}

	// Draft operations
	/**
	 * Write a draft. A draft that was read (with `filePath`) is written back into its own folder, so an
	 * archived draft stays archived; a draft without `filePath` is created in the drafts folder.
	 */
	async saveDraft(task: Task, sourceContent?: string): Promise<string> {
		const { id: draftId, filePath: filepath, loadedFromPath } = await this.resolveTaskWriteTarget(task, true);
		const originalFile = loadedFromPath ? Bun.file(loadedFromPath) : undefined;
		const originalContent = sourceContent ?? ((await originalFile?.exists()) ? await originalFile?.text() : undefined);
		if (loadedFromPath) {
			const fileRevision = originalContent ? getRevision(originalContent) : undefined;
			assertRevision(`Draft ${task.id}`, fileRevision, task.fileRevision);
		}
		normalizeRecordTimestamps(task);
		// Normalize the draft ID to uppercase before serialization
		const content = serializeTask({ ...task, id: draftId }, originalContent);

		await this.writeRecordFile(filepath, content, loadedFromPath);
		task.fileRevision = getRevision(content);
		return filepath;
	}

	async loadDraft(draftId: string): Promise<Task | null> {
		try {
			const filePath = await this.resolveDraftFilePath(draftId);
			if (!filePath) return null;
			return await this.loadDraftFromFile(filePath);
		} catch (error) {
			if (isAmbiguousIdError(error)) throw error;
			return null;
		}
	}

	async loadArchivedDraft(draftId: string): Promise<Task | null> {
		try {
			const filePath = await this.resolveArchivedDraftFilePath(draftId);
			if (!filePath) return null;
			const draft = await this.loadDraftFromFile(filePath);
			return draft ? { ...draft, source: "archived" } : null;
		} catch (error) {
			if (isAmbiguousIdError(error)) throw error;
			return null;
		}
	}

	async listDrafts(): Promise<Task[]> {
		try {
			const draftsDir = await this.getDraftsDir();
			const taskFiles = await Array.fromAsync(
				new Bun.Glob(buildGlobPattern("draft")).scan({ cwd: draftsDir, followSymlinks: true }),
			);

			const tasks: Task[] = [];
			for (const file of taskFiles) {
				const filepath = join(draftsDir, file);
				const content = await Bun.file(filepath).text();
				const task = normalizeTaskIdentity(parseTask(content));
				tasks.push({ ...task, filePath: filepath });
			}

			return sortByTaskId(tasks);
		} catch {
			return [];
		}
	}

	/**
	 * Lists drafts while skipping individual files that fail to parse, so one damaged
	 * file cannot hide the healthy drafts from interactive selection.
	 */
	async listHealthyDrafts(): Promise<Task[]> {
		try {
			const draftsDir = await this.getDraftsDir();
			const taskFiles = (
				await Array.fromAsync(new Bun.Glob(buildGlobPattern("draft")).scan({ cwd: draftsDir, followSymlinks: true }))
			).sort();

			const tasks: Task[] = [];
			for (const file of taskFiles) {
				try {
					const filepath = join(draftsDir, file);
					const content = await Bun.file(filepath).text();
					const task = normalizeTaskIdentity(parseTask(content));
					tasks.push({ ...task, filePath: filepath });
				} catch {}
			}

			return sortByTaskId(tasks);
		} catch {
			return [];
		}
	}

	async listArchivedDrafts(): Promise<Task[]> {
		try {
			const archiveDraftsDir = await this.getArchiveDraftsDir();
			const taskFiles = (
				await Array.fromAsync(
					new Bun.Glob(buildGlobPattern("draft")).scan({ cwd: archiveDraftsDir, followSymlinks: true }),
				)
			).sort();

			const tasks: Task[] = [];
			for (const file of taskFiles) {
				try {
					const filepath = join(archiveDraftsDir, file);
					const content = await Bun.file(filepath).text();
					const task = normalizeTaskIdentity(parseTask(content));
					tasks.push({ ...task, filePath: filepath, source: "archived" });
				} catch {}
			}

			return sortByTaskId(tasks);
		} catch {
			return [];
		}
	}

	/**
	 * The single validation authority for one draft file: parse it and require its frontmatter
	 * id to agree with its filename under the loose matching rules. Throws with actionable
	 * context when the file is damaged or its identity drifted.
	 */
	async draftReferenceFromPath(filePath: string): Promise<DraftFileReference & { task: Task }> {
		const filename = basename(filePath);
		let task: Task;
		try {
			task = normalizeTaskIdentity(parseTask(await Bun.file(filePath).text()));
		} catch {
			throw new DraftParseError(filename);
		}
		const canonicalId = extractDraftIdFromFilename(filename);
		if (!canonicalId || !draftIdsMatchLoosely(task.id, filename)) {
			throw new DraftIdentityError(filename, task.id, canonicalId);
		}
		return { filePath, canonicalId, task: { ...task, filePath } };
	}

	/**
	 * Resolve a user-supplied draft id to a validated reference. Candidate filenames are matched
	 * by exact prefix and loose numeric rules together, so duplicate numeric identities fail
	 * closed; only the matched file is parsed.
	 */
	async resolveDraftReference(draftId: string): Promise<(DraftFileReference & { task: Task }) | null> {
		const filePath = await this.resolveDraftFilePath(draftId);
		if (!filePath) return null;
		return await this.draftReferenceFromPath(filePath);
	}

	/**
	 * Every draft file in the drafts folder and in the archive whose name claims this draft ID, by
	 * the matching rules draft commands use. A damaged file still claims the ID in its name.
	 */
	async listDraftFilesClaiming(draftId: string): Promise<string[]> {
		const [active, archived] = await Promise.all([
			this.draftFilesClaimingIn(await this.getDraftsDir(), draftId),
			this.draftFilesClaimingIn(await this.getArchiveDraftsDir(), draftId),
		]);
		return [...active, ...archived];
	}

	/** The draft files in one folder whose names claim the ID: exact prefix and loose numeric matches together. */
	private async draftFilesClaimingIn(directory: string, draftId: string): Promise<string[]> {
		let files: string[] = [];
		try {
			files = await Array.fromAsync(
				new Bun.Glob(buildGlobPattern("draft")).scan({ cwd: directory, followSymlinks: true }),
			);
		} catch {
			return [];
		}
		const normalizedId = normalizeId(draftId, "draft");
		const candidates = new Set(
			files
				.filter((f) => filenameMatchesId(f, idForFilename(normalizedId)))
				.concat(files.filter((f) => draftIdsMatchLoosely(draftId, f))),
		);
		return [...candidates].sort().map((filename) => join(directory, filename));
	}

	private async resolveDraftFilePathInDirectory(directory: string, draftId: string): Promise<string | null> {
		const matches = await this.draftFilesClaimingIn(directory, draftId);
		if (matches.length > 1) {
			throw new AmbiguousIdError(
				"Draft",
				normalizeId(draftId, "draft"),
				matches.map((match) => basename(match)),
				"Rename one file to a distinct numeric id, then make its frontmatter agree.",
			);
		}
		return matches.at(0) ?? null;
	}

	/**
	 * Filename-bound resolution for whole-file operations (archive, promote). These move or
	 * delete the matched file itself, so frontmatter equivalence does not apply; duplicate
	 * numeric identities still fail closed.
	 */
	async resolveDraftFilePath(draftId: string): Promise<string | null> {
		return await this.resolveDraftFilePathInDirectory(await this.getDraftsDir(), draftId);
	}

	async resolveArchivedDraftFilePath(draftId: string): Promise<string | null> {
		return await this.resolveDraftFilePathInDirectory(await this.getArchiveDraftsDir(), draftId);
	}

	private async listArchivedDraftFilenames(): Promise<string[]> {
		try {
			const archiveDraftsDir = await this.getArchiveDraftsDir();
			return (
				await Array.fromAsync(
					new Bun.Glob(buildGlobPattern("draft")).scan({ cwd: archiveDraftsDir, followSymlinks: true }),
				)
			).sort();
		} catch {
			return [];
		}
	}

	/**
	 * Every draft ID in use: the stored ID of each draft that can be read and the ID each draft
	 * file claims through its name (across both active and archived drafts). A file that cannot be
	 * parsed still reserves the number in its name, and does not hide the stored IDs of the files
	 * that can be read.
	 */
	async listOccupiedDraftIds(): Promise<string[]> {
		const [drafts, archivedDrafts, filenames, archivedFilenames] = await Promise.all([
			this.listHealthyDrafts(),
			this.listArchivedDrafts(),
			this.listDraftFilenames(),
			this.listArchivedDraftFilenames(),
		]);
		const idsFromFileNames = [...filenames, ...archivedFilenames]
			.map(extractDraftIdFromFilename)
			.filter((id): id is string => id !== null);
		return [...drafts.map((draft) => draft.id), ...archivedDrafts.map((draft) => draft.id), ...idsFromFileNames];
	}

	async listDraftFilenames(unreadable?: string[]): Promise<string[]> {
		const draftsDir = await this.getDraftsDir();
		try {
			return (
				await Array.fromAsync(new Bun.Glob(buildGlobPattern("draft")).scan({ cwd: draftsDir, followSymlinks: true }))
			).sort();
		} catch (error) {
			// A fresh checkout can lack the empty drafts folder. Other scan failures still need review.
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") unreadable?.push(draftsDir);
			return [];
		}
	}

	/**
	 * Draft identity findings for doctor: duplicate numeric identities (filename-derived, so
	 * unparsable files count), drifted frontmatter-vs-filename records, and unreadable files.
	 */
	async diagnoseDraftIdentity(): Promise<DraftIdentityFindings> {
		const unreadableDirectories: string[] = [];
		const filenames = await this.listDraftFilenames(unreadableDirectories);
		const duplicates = findDuplicateDraftFilenameGroups(filenames).map((paths) => ({
			id: extractDraftIdFromFilename(paths[0] ?? "") ?? "",
			paths,
		}));
		const draftsDir = await this.getDraftsDir();
		const unreadable: string[] = [...unreadableDirectories];
		const drifted: Array<{ path: string; frontmatterId: string; filenameId: string }> = [];
		for (const filename of filenames) {
			let parsed: Task | null;
			try {
				parsed = normalizeTaskIdentity(parseTask(await Bun.file(join(draftsDir, filename)).text()));
			} catch {
				unreadable.push(filename);
				continue;
			}
			const declaredId = extractDraftIdFromFilename(filename);
			if (!declaredId || !draftIdsMatchLoosely(parsed.id, filename)) {
				drifted.push({ path: filename, frontmatterId: parsed.id, filenameId: declaredId ?? "(unreadable)" });
			}
		}
		return { duplicates, unreadable, drifted };
	}

	/** The filename for a new document or decision. A leading dot, as in ".NET guide", is left out,
	 * because it would hide the file from every list. */
	private newContentRecordName(title: string): string {
		return `${this.sanitizeFilename(title).replace(/^[.-]+/, "") || "untitled"}.md`;
	}

	/** A generated name has no identity role. Claim it with an exclusive write,
	 * even after checking for an available suffix under the allocation lock. */
	private async availableName(directory: string, preferred: string): Promise<string> {
		const name = requireRecordFilename(preferred, "Record");
		const stem = name.slice(0, -3);
		for (let number = 1; ; number++) {
			const candidate = number === 1 ? name : `${stem}-${number}${name.slice(-3)}`;
			try {
				await lstat(join(directory, candidate));
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT") return candidate;
				throw error;
			}
		}
	}

	/**
	 * Save a decision at its original path, including after a title edit.
	 *
	 * An archived decision is refused here as well as by core, which answers the user. This save
	 * writes in the decisions folder only, so it would leave the archived file where it is and write a
	 * second file for the same ID.
	 */
	async saveDecision(decision: Decision): Promise<{ filepath: string; movedFrom: string | undefined }> {
		if (decision.recordSource)
			throw new Error(`Decision ${decision.id} belongs to ${decision.recordSource.branch} and is read-only here.`);
		if (decision.archived) {
			throw new Error(`Cannot save decision ${decision.id}: it is archived, and archived decisions are read-only.`);
		}
		if (/[\\/]/.test(decision.id)) throw new Error("Decision ID must not contain a folder separator.");
		const decisionsDir = await this.getDecisionsDir();
		const loadedFromPath = decision.path ? this.contentRecordFilePath("decision", decision) : undefined;
		const filepath =
			loadedFromPath ??
			join(decisionsDir, await this.availableName(decisionsDir, this.newContentRecordName(decision.title)));
		// Keep a BOM and refuse invalid UTF-8 rather than silently replacing bytes during a save.
		const bytes = loadedFromPath ? await readFile(loadedFromPath) : undefined;
		const originalContent = bytes?.toString("utf8");
		if (bytes && !bytes.equals(Buffer.from(originalContent ?? "", "utf8"))) {
			throw new Error(`Cannot save ${decision.id}: its file is not valid UTF-8 text.`);
		}

		if (originalContent !== undefined && !decisionIdsEqual(parseDecision(originalContent).id, decision.id)) {
			throw new Error(`Cannot save ${decision.id}. The file at ${decision.path} has a different ID.`);
		}
		const content = serializeDecision(decision, originalContent);
		const movedFrom = await this.writeRecordFile(filepath, content, loadedFromPath);
		decision.revision = getRevision(content);

		return { filepath, movedFrom };
	}

	/**
	 * Loads a decision from the decisions folder by ID. The content store uses it to read back a
	 * decision that changed. It does not look at the archive: to resolve an ID a user gave, call
	 * `Core.getDecision`, which fails closed when an archived file claims the same ID.
	 */
	async loadDecision(decisionId: string): Promise<Decision | null> {
		return findDecisionById(await this.listDecisions(), decisionId, (candidate) =>
			this.contentRecordProjectPath("decision", candidate),
		);
	}

	// Document operations
	/**
	 * Saves a document under the docs folder. `movedFrom` is the previous path of its file when the
	 * save renamed or moved it.
	 *
	 * An archived document is refused here as well as by core, which answers the user. This save
	 * writes under the docs folder only, so it would leave the archived file where it is and write a
	 * second file for the same ID.
	 */
	async saveDocument(
		document: Document,
		subPath = "",
	): Promise<{ relativePath: string; movedFrom: string | undefined }> {
		if (document.recordSource)
			throw new Error(`Document ${document.id} belongs to ${document.recordSource.branch} and is read-only here.`);
		if (document.kind === "file") throw new Error("A Markdown file must be edited at its existing path.");
		if (document.archived) {
			throw new Error(`Cannot save document ${document.id}: it is archived, and archived documents are read-only.`);
		}
		const docsDir = await this.getDocsDir();
		if (/[\\/]/.test(document.id)) throw new Error("Document ID must not contain a folder separator.");
		document.id = normalizeDocumentId(document.id);
		const normalizedSubPath =
			subPath === getDocumentSubPathFromRelativePath(document.path) ? subPath : normalizeDocumentSubPath(subPath);
		const loadedFromPath = document.path ? this.contentRecordFilePath("document", document) : undefined;
		const directory = join(docsDir, normalizedSubPath);
		const filename = loadedFromPath
			? basename(loadedFromPath)
			: await this.availableName(directory, this.newContentRecordName(document.title));
		const relativePath = normalizedSubPath ? `${normalizedSubPath}/${filename}` : filename;
		const filepath = join(directory, filename);
		const originalContent = loadedFromPath ? await this.readDocumentSource(document) : undefined;
		if (
			originalContent !== undefined &&
			!documentIdsEqual(parseDocument(originalContent, document.path).id, document.id)
		) {
			throw new Error(`Cannot save ${document.id}. The file at ${document.path} has a different ID.`);
		}

		normalizeRecordTimestamps(document);
		const content = serializeDocument(document, originalContent);
		const movedFrom = await this.writeRecordFile(filepath, content, loadedFromPath);

		document.path = relativePath;
		document.revision = getRevision(content);
		return { relativePath, movedFrom };
	}

	async adoptDocumentFile(
		source: MarkdownDocumentFile,
		id: string,
		edits: { title?: string; labels?: string[] },
		expectedRevision?: string,
	): Promise<ManagedDocument> {
		const path = this.contentRecordFilePath("document", source);
		const before = await this.readDocumentSource(source);
		if (expectedRevision && getRevision(before) !== expectedRevision)
			throw new Error(`${source.path} changed after review.`);
		const after = addDocumentIdentity(before, id, edits);
		const result = parseDocument(after, source.path);
		if (result.kind === "file" || result.id !== id) throw new Error(`Cannot assign ${id} to ${source.path}.`);
		if ((await this.readDocumentSource(source)) !== before)
			throw new Error(`${source.path} changed during adoption. Review it and retry.`);
		await this.writeRecordFile(path, after, path);
		return result;
	}

	/** The folders of all tasks and drafts, including completed and archived work. */
	private async taskAndDraftFolders() {
		return [
			{ directory: this.tasksDir, draft: false },
			{ directory: this.completedTasksDir, draft: false },
			{ directory: this.archiveTasksDir, draft: false },
			{ directory: await this.getDraftsDir(), draft: true },
			{ directory: await this.getArchiveDraftsDir(), draft: true },
		];
	}

	/** Find every local task or draft that can survive a move, including completed and archived work.
	 * An unreadable directory cannot be assumed to have no links. */
	async taskFilesForRecordMove(options: { skipUnreadableDirectories?: boolean } = {}) {
		const prefix = (await this.loadConfig())?.prefixes?.task ?? "task";
		const files: { path: string; draft: boolean }[] = [];
		for (const { directory, draft } of await this.taskAndDraftFolders()) {
			const pattern = buildGlobPattern(draft ? "draft" : prefix.toLowerCase());
			try {
				for (const name of await listMatchingFiles(directory, pattern)) {
					files.push({ path: join(directory, name), draft });
				}
			} catch (error) {
				const code = (error as NodeJS.ErrnoException).code;
				if (code === "ENOENT") continue;
				if (options.skipUnreadableDirectories && (code === "EACCES" || code === "EPERM")) continue;
				throw error;
			}
		}
		return files;
	}

	private async finishRecordMove(
		links: RecordMoveLinks,
		from: string | undefined,
		bytes: Buffer | undefined,
		destination: { path: string; content: string; created: boolean },
	) {
		async function checkDestination() {
			if ((await readFile(destination.path, "utf8")) !== destination.content) {
				throw new IncompleteMoveError(
					`The destination changed during the move. Check both copies before retrying: ${destination.path}`,
				);
			}
		}

		try {
			await links.updateLinks(async () => {
				await checkDestination();
				if (!from || !bytes) return;
				if (!(await readFile(from)).equals(bytes)) throw new Error("The source changed during the move. Try again.");
				await unlink(from);
			});
		} catch (error) {
			if (destination.created && !(error instanceof IncompleteMoveError)) {
				await checkDestination();
				await unlink(destination.path);
			}
			throw error;
		}
	}

	/** Publish at the destination before consuming the exact source. The temporary receipt makes an interrupted move retryable across volumes. */
	async moveDecisionToWorkspace(
		record: Decision | null,
		destination: FileSystem,
		workspaceId: string,
		projectId: string,
		links: RecordMoveLinks,
		pending?: Decision,
	): Promise<Decision> {
		let target: string;
		let published: string;
		const from = record ? this.contentRecordFilePath("decision", record) : undefined;
		const bytes = from ? await readFile(from) : undefined;
		const sourceHash = bytes && createHash("sha256").update(bytes).digest("hex");
		if (pending) {
			if (sourceHash && pending.pendingPromotion?.sourceHash !== sourceHash)
				throw new Error(
					`The project decision changed after promotion began. Compare it with workspace ${workspaceId} before finishing the move.`,
				);
			target = destination.contentRecordFilePath("decision", pending);
			published = await readFile(target, "utf8");
		} else {
			if (!record || !bytes || !from) throw new Error("A new promotion needs a project decision.");
			const original = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
			const header = markdownHeader(original);
			if (!header) throw new Error(`Decision ${record.id} has no readable front matter.`);
			published =
				patchFrontmatter(header, {
					id: workspaceId,
					source_project: projectId,
					source_decision: record.id,
					source_question: links.sourceQuestion,
					promotion_pending: {
						sourceHash,
						sourceFile: basename(from),
						...(links.linkHashes && { linkHashes: links.linkHashes }),
					},
				}) + links.rewriteBody(original.slice(header.length));
			const name = await destination.availableName(destination.decisionsDir, basename(from));
			target = join(destination.decisionsDir, name);
			await destination.writeRecordFile(target, published, undefined);
		}
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: !pending });
		return { ...parseDecision(published), path: basename(target) };
	}

	/** The source removal (and its configured Git commit) have succeeded, so the destination can forget the receipt. */
	async finishDecisionPromotion(decision: Decision): Promise<Decision> {
		const target = this.contentRecordFilePath("decision", decision);
		const published = await readFile(target, "utf8");
		const header = markdownHeader(published);
		const final = patchFrontmatter(header, { promotion_pending: undefined }) + published.slice(header.length);
		await this.writeRecordFile(target, final, target);
		return { ...parseDecision(final), path: decision.path };
	}

	/** Move a workspace decision down into a mounted project's decisions store and remove the workspace copy atomically. */
	async moveDecisionFromWorkspace(
		record: Decision,
		destination: FileSystem,
		projectDecisionId: string,
		links: RecordMoveLinks,
	): Promise<Decision> {
		const from = this.contentRecordFilePath("decision", record);
		const bytes = await readFile(from);
		const original = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
		const header = markdownHeader(original);
		if (!header) throw new Error(`Decision ${record.id} has no readable front matter.`);
		const published =
			patchFrontmatter(header, {
				id: projectDecisionId,
				source_project: undefined,
				source_decision: undefined,
				promotion_pending: undefined,
				source_question: links.sourceQuestion,
			}) + links.rewriteBody(original.slice(header.length));
		const name = await destination.availableName(destination.decisionsDir, basename(from));
		const target = join(destination.decisionsDir, name);
		await destination.writeRecordFile(target, published, undefined);
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: true });
		return { ...parseDecision(published), path: basename(target) };
	}

	/** Publish a managed document at the workspace destination before consuming the project source. */
	async moveDocumentToWorkspace(
		record: ManagedDocument | null,
		destination: FileSystem,
		workspaceId: string,
		projectId: string,
		links: RecordMoveLinks,
		pending?: ManagedDocument,
	): Promise<ManagedDocument> {
		let target: string;
		let targetRelativePath: string;
		let published: string;
		const from = record ? this.contentRecordFilePath("document", record) : undefined;
		const bytes = from ? await readFile(from) : undefined;
		const sourceHash = bytes && createHash("sha256").update(bytes).digest("hex");
		if (pending) {
			if (sourceHash && pending.pendingPromotion?.sourceHash !== sourceHash) {
				throw new Error(
					`The project document changed after promotion began. Compare it with workspace ${workspaceId} before finishing the move.`,
				);
			}
			target = destination.contentRecordFilePath("document", pending);
			targetRelativePath = normalizeDocumentRelativePath(pending.path ?? basename(target));
			published = await readFile(target, "utf8");
		} else {
			if (!record || !bytes || !from) throw new Error("A new promotion needs a project document.");
			const original = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
			const header = markdownHeader(original);
			const sourceRelative = normalizeDocumentRelativePath(record.path ?? basename(from));
			const slashIndex = sourceRelative.lastIndexOf("/");
			const subPath = slashIndex > 0 ? sourceRelative.slice(0, slashIndex) : "";
			if (header) {
				const rawSuffix = original.slice(header.length);
				published =
					patchFrontmatter(header, {
						id: workspaceId,
						source_project: projectId,
						source_document: record.id,
						promotion_pending: {
							sourceHash,
							sourceFile: sourceRelative,
							...(links.linkHashes && { linkHashes: links.linkHashes }),
						},
					}) + links.rewriteBody(rawSuffix);
			} else {
				published = serializeDocument({
					...record,
					id: workspaceId,
					rawContent: links.rewriteBody(record.rawContent),
					sourceProject: projectId,
					sourceDocumentId: record.id,
					pendingPromotion: {
						sourceHash: sourceHash ?? "",
						sourceFile: sourceRelative,
						...(links.linkHashes && { linkHashes: links.linkHashes }),
					},
				});
			}
			const name = await destination.availableName(join(destination.docsDir, subPath), basename(from));
			targetRelativePath = subPath ? `${subPath}/${name}` : name;
			target = join(destination.docsDir, ...targetRelativePath.split("/"));
			await destination.writeRecordFile(target, published, undefined);
		}
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: !pending });
		const parsed = parseDocument(published, targetRelativePath);
		if (parsed.kind === "file") throw new Error(`Moved document ${workspaceId} lost its managed identity.`);
		return { ...parsed, path: targetRelativePath };
	}

	/** Clear promotion_pending once source removal (and any configured Git commit) has succeeded. */
	async finishDocumentPromotion(document: ManagedDocument): Promise<ManagedDocument> {
		const target = this.contentRecordFilePath("document", document);
		const published = await readFile(target, "utf8");
		const header = markdownHeader(published);
		const final = patchFrontmatter(header, { promotion_pending: undefined }) + published.slice(header.length);
		await this.writeRecordFile(target, final, target);
		const parsed = parseDocument(final, document.path);
		if (parsed.kind === "file") throw new Error(`Document ${document.id} lost its managed identity.`);
		return { ...parsed, path: document.path };
	}

	/** Move a workspace managed document down into a mounted project's docs store atomically. */
	async moveDocumentFromWorkspace(
		record: ManagedDocument,
		destination: FileSystem,
		projectDocId: string,
		links: RecordMoveLinks,
	): Promise<ManagedDocument> {
		const from = this.contentRecordFilePath("document", record);
		const bytes = await readFile(from);
		const original = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
		const header = markdownHeader(original);
		const sourceRelative = normalizeDocumentRelativePath(record.path ?? basename(from));
		const slashIndex = sourceRelative.lastIndexOf("/");
		const subPath = slashIndex > 0 ? sourceRelative.slice(0, slashIndex) : "";
		let published: string;
		if (header) {
			const rawSuffix = original.slice(header.length);
			published =
				patchFrontmatter(header, {
					id: projectDocId,
					source_project: undefined,
					source_document: undefined,
					promotion_pending: undefined,
				}) + links.rewriteBody(rawSuffix);
		} else {
			published = serializeDocument({
				...record,
				id: projectDocId,
				rawContent: links.rewriteBody(record.rawContent),
				sourceProject: undefined,
				sourceDocumentId: undefined,
				pendingPromotion: undefined,
			});
		}
		const name = await destination.availableName(join(destination.docsDir, subPath), basename(from));
		const targetRelativePath = subPath ? `${subPath}/${name}` : name;
		const target = join(destination.docsDir, ...targetRelativePath.split("/"));
		await destination.writeRecordFile(target, published, undefined);
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: true });
		const parsed = parseDocument(published, targetRelativePath);
		if (parsed.kind === "file") throw new Error(`Document ${projectDocId} lost its managed identity.`);
		return { ...parsed, path: targetRelativePath };
	}

	async readDocumentSource(document: Document): Promise<string> {
		const bytes = await readFile(this.contentRecordFilePath("document", document));
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
	}

	async setDocumentExcluded(document: Document, excluded: boolean): Promise<Document> {
		const path = this.contentRecordFilePath("document", document);
		const before = await this.readDocumentSource(document);
		const current = parseDocument(before, document.path);
		if (current.kind !== document.kind || current.id !== document.id)
			throw new Error("The document identity changed. Review it before editing.");
		if (Boolean(current.excludedFromBacklog) === excluded) return current;
		const after = setDocumentExclusion(before, excluded);
		const updated = parseDocument(after, document.path);
		if (Boolean(updated.excludedFromBacklog) !== excluded || (await this.readDocumentSource(document)) !== before)
			throw new Error("The document changed. Review it before editing.");
		await this.writeRecordFile(path, after, path);
		return updated;
	}

	async updateDocumentFile(
		document: MarkdownDocumentFile,
		changes: { title?: string; content?: string },
	): Promise<Document> {
		const original = await this.readDocumentSource(document);
		const current = parseDocument(original, document.path);
		if (current.kind !== "file") throw new Error("This file now belongs to a managed document.");
		const updated = updateMarkdownFile(original, current.title, changes);
		const filePath = this.contentRecordFilePath("document", document);
		if (updated !== original) await this.writeRecordFile(filePath, updated, filePath);
		return parseDocument(updated, document.path);
	}

	/**
	 * Lists the decisions in the decisions folder, skipping files that cannot be read or parsed and
	 * collecting their file names in `unreadable`. Archived decisions are not part of this list; see
	 * {@link listArchivedDecisions}.
	 */
	async listDecisions(unreadable?: string[]): Promise<Decision[]> {
		return await this.readDecisionsIn(this.decisionsDir, unreadable);
	}

	/** Lists the archived decisions, each marked `archived`. Their `path` is a file name in the archive. */
	async listArchivedDecisions(unreadable?: string[]): Promise<Decision[]> {
		const decisions = await this.readDecisionsIn(this.archiveDecisionsDir, unreadable);
		return decisions.map((decision) => ({ ...decision, archived: true }));
	}

	/**
	 * Reads the decision files directly inside `directory`. Decisions are stored flat, so no subfolder
	 * is read. The glob skips hidden files, the same rule as `isHiddenName`. `path` on each
	 * decision is its file name.
	 */
	private async readDecisionsIn(directory: string, unreadable?: string[]): Promise<Decision[]> {
		try {
			const decisionFiles = await listMatchingFiles(directory, "*.[mM][dD]");
			const decisions: Decision[] = [];
			for (const file of decisionFiles) {
				try {
					const content = await Bun.file(join(directory, file)).text();
					const decision = parseDecision(content);
					// Keep malformed decision records visible to doctor. An ordinary
					// note without decision metadata is not a decision.
					if (decisionIdKey(decision.id) || decision.title || /^decision-/i.test(file))
						decisions.push({ ...decision, path: file });
				} catch {
					// One malformed file must not hide every other decision from lookups.
					unreadable?.push(file);
				}
			}
			return sortByTaskId(decisions);
		} catch (error) {
			recordUnreadableDirectory(error, unreadable);
			return [];
		}
	}

	/**
	 * Lists the documents in the docs folder, skipping files that cannot be read or parsed and
	 * collecting their paths in `unreadable`. Archived documents are not part of this list; see
	 * {@link listArchivedDocuments}.
	 */
	async listDocuments(unreadable?: string[]): Promise<Document[]> {
		return (await this.readDocumentsUnder(this.docsDir, unreadable)).filter((doc) => !doc.excludedFromBacklog);
	}

	/**
	 * Lists the archived documents, each marked `archived`. `path` on a document and the paths
	 * collected in `unreadable` are relative to the archive folder for documents.
	 */
	async listArchivedDocuments(unreadable?: string[]): Promise<Document[]> {
		return (await this.readDocumentsUnder(this.archiveDocsDir, unreadable)).filter((doc) => !doc.excludedFromBacklog);
	}

	/** Include excluded files for identity checks and selecting versions across branches. */
	async listStoredDocuments(unreadable?: string[]): Promise<Document[]> {
		const [active, archived] = await Promise.all([
			this.readDocumentsUnder(this.docsDir, unreadable),
			this.readDocumentsUnder(this.archiveDocsDir, unreadable),
		]);
		return [...active, ...archived];
	}

	/** Every folder with tasks, drafts or documents, for `readStableDirectories`. */
	async taskAndDocumentFolders(): Promise<string[]> {
		const taskFolders = await this.taskAndDraftFolders();
		return [...taskFolders.map(({ directory }) => directory), ...(await this.documentFolders())];
	}

	/** Every folder with documents, for `readStableDirectories`. The subfolders are included, because a change in one of
	 * them does not change the folder above it. */
	async documentFolders(): Promise<string[]> {
		const active = await this.activeDocumentFolders();
		const archived = await this.findDocumentFiles(this.archiveDocsDir, this.docsDir);
		return [...active, ...archived.folders];
	}

	/** Real paths, including empty folders that can receive their first document while the store is open. */
	async activeDocumentFolders(): Promise<string[]> {
		return (await this.findDocumentFiles(this.docsDir, this.archiveDocsDir)).folders;
	}

	/**
	 * Reads the documents stored under one of the two document folders. `path` on each document is
	 * relative to `directory`. The archive contains only managed records.
	 */
	private async readDocumentsUnder(directory: string, unreadable?: string[]): Promise<Document[]> {
		const archived = directory === this.archiveDocsDir;
		const otherDocumentsDir = archived ? this.docsDir : this.archiveDocsDir;
		const docs: Document[] = [];
		const { files } = await this.findDocumentFiles(directory, otherDocumentsDir, unreadable);
		for (const relativePath of files) {
			try {
				const bytes = await readFile(join(directory, ...relativePath.split("/")));
				const content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
				const document = parseDocument(content, relativePath);
				if (archived && document.kind === "file") continue;
				docs.push(archived ? { ...document, archived: true } : document);
			} catch {
				// One malformed file must not hide every other document from lookups.
				unreadable?.push(relativePath);
			}
		}

		// Sort by title for UI/CLI listing; the path breaks title ties so paged CLI windows never overlap.
		return docs.sort((a, b) => a.title.localeCompare(b.title) || (a.path ?? "").localeCompare(b.path ?? ""));
	}

	/**
	 * Finds the Markdown files under one of the two document folders, as paths relative to
	 * `directory` with forward slashes. Hidden files and folders are skipped, see
	 * `isDocumentFileSelector`. A folder that cannot be read is collected in `unreadable`, as its
	 * relative path. `folders` are the absolute paths of the folders that were searched.
	 *
	 * The rule for folder links: a folder inside `directory` is read under its own path and never
	 * through a link, and a folder outside it is read once.
	 * - A link to a folder inside `directory` is not walked. This covers a shortcut such as
	 *   `shortcut -> a/b/c` and a link that points back at `directory` or at one of its subfolders.
	 *   The document keeps the path of the folder it is really in, which is the path its archive
	 *   destination and a task's `documentation` entry are built from.
	 * - A link to a folder outside `directory` is walked, because that is the only path to the files
	 *   in it. When several links lead to one such folder it is read once, under the shortest path.
	 *   The same set of folders already read ends a link to a folder above `directory`: the walk
	 *   comes back to `directory` itself and does not read it again.
	 * Two different files stay two files, also when both are links to the same target.
	 *
	 * A recursive glob with `followSymlinks` is not used for this, because it returns a file once for
	 * every path that leads to it. One folder link back into the docs folder then lists every
	 * document several times, each ID looks claimed by several files, and every lookup fails as
	 * ambiguous. (While this walk was written, such a glob was also seen to keep following a loop of
	 * two links until a test timed out, but only inside the full test suite. In a fresh process the
	 * same scan returns at once, so that is not the reason given here.)
	 *
	 * A file or folder inside `otherDocumentsDir` is left to the listing of that folder. A link that leads
	 * from one document folder into the other therefore changes nothing about which documents are
	 * archived. No file is dropped from both listings this way: when the two folders are one folder,
	 * or `directory` lies inside the other one, nothing is left out here.
	 */
	private async findDocumentFiles(
		directory: string,
		otherDocumentsDir: string,
		unreadable?: string[],
	): Promise<{ files: string[]; folders: string[] }> {
		const realDirectory = await realpath(directory).catch(() => null);
		const otherRealDirectory = await realpath(otherDocumentsDir).catch(() => null);
		const foreignDirectory =
			realDirectory && otherRealDirectory && !isWithinDirectory(otherRealDirectory, realDirectory)
				? otherRealDirectory
				: null;

		const files: string[] = [];
		const foldersRead = new Set<string>();
		// A queue, so folders are read level by level and the shortest path to a folder comes first.
		const foldersToRead = [""];
		for (let next = 0; next < foldersToRead.length; next += 1) {
			const relativeFolder = foldersToRead[next] ?? "";
			const folder = join(directory, ...relativeFolder.split("/"));
			let entries: Dirent[];
			try {
				const realFolder = await realpath(folder);
				if (foldersRead.has(realFolder)) continue;
				if (foreignDirectory && isWithinDirectory(foreignDirectory, realFolder)) continue;
				foldersRead.add(realFolder);
				entries = await listCompletely(() => readdir(folder, { withFileTypes: true }));
			} catch (error) {
				// A folder that cannot be read is reported and never taken for an empty one. A folder
				// that does not exist has nothing in it. The empty path stands for `directory` itself.
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") unreadable?.push(relativeFolder);
				continue;
			}
			// Sorted, so that of two equally short paths to one folder the same one is taken every time.
			for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
				if (isHiddenName(entry.name)) continue;
				const relativePath = relativeFolder ? `${relativeFolder}/${entry.name}` : entry.name;
				const path = join(folder, entry.name);
				const linkTarget = entry.isSymbolicLink() ? await realpath(path).catch(() => null) : null;
				if (linkTarget && foreignDirectory && isWithinDirectory(foreignDirectory, linkTarget)) continue;
				// A link counts as what it points to. A link whose target is missing is neither a file
				// nor a folder.
				const kind = entry.isSymbolicLink() ? await stat(path).catch(() => null) : entry;
				if (kind?.isFile()) {
					if (isDocumentFileSelector(entry.name)) files.push(relativePath);
				} else if (kind?.isDirectory()) {
					const leadsInside =
						entry.isSymbolicLink() && realDirectory !== null && isWithinDirectory(realDirectory, linkTarget ?? path);
					if (!leadsInside) foldersToRead.push(relativePath);
				}
			}
		}
		return { files, folders: [...foldersRead] };
	}

	/**
	 * Where the files of one content record kind are stored and how a file is read back. This is the
	 * one place that knows the folders of documents and decisions; a new kind is one more case here.
	 * - `folder` and `archiveFolder`: where the record is, depending on `archived`.
	 * - `relativePath`: the record's path under that folder. A document keeps its subfolders; a
	 *   decision is stored flat, so its path is one file name.
	 * - `storedId` and `idsEqual`: the ID a file of this kind claims, to check a file before removal.
	 */
	private contentRecordStorage(kind: ContentRecordKind) {
		switch (kind) {
			case "document":
				return {
					folder: this.docsDir,
					archiveFolder: this.archiveDocsDir,
					relativePath: (record: ContentRecord) => normalizeDocumentRelativePath(record.path ?? `${record.id}.md`),
					storedId: (content: string) => parseDocument(content).id,
					idsEqual: documentIdsEqual,
				};
			case "decision":
				return {
					folder: this.decisionsDir,
					archiveFolder: this.archiveDecisionsDir,
					relativePath: (decision: ContentRecord) =>
						requireRecordFilename(decision.path ?? `${decision.id}.md`, "Decision"),
					storedId: (content: string) => parseDecision(content).id,
					idsEqual: decisionIdsEqual,
				};
		}
	}

	/**
	 * The file of a listed document or decision: in the folder of its kind, or in the archive folder
	 * of its kind when it is archived. This is the one place that maps `archived` to a folder.
	 */
	contentRecordFilePath(kind: ContentRecordKind, record: ContentRecord): string {
		if (kind === "document" && "kind" in record && record.kind === "file") {
			if (!record.path || !isDocumentFileSelector(record.path)) throw new Error("Invalid document file path.");
			const target = resolve(this.docsDir, ...record.path.split("/"));
			if (!isWithin(this.docsDir, target)) throw new Error("Invalid document file path.");
			return target;
		}
		const storage = this.contentRecordStorage(kind);
		const folder = record.archived ? storage.archiveFolder : storage.folder;
		return join(folder, ...storage.relativePath(record).split("/"));
	}

	/**
	 * The file of a listed document or decision as a path from the project root with forward slashes,
	 * for example `backlog/docs/guides/doc-3 - API-Guidelines.md`. Messages name a record's file this
	 * way, and a task's `documentation` entry that names the file is written this way.
	 */
	contentRecordProjectPath(kind: ContentRecordKind, record: ContentRecord): string {
		return relative(this.projectRoot, this.contentRecordFilePath(kind, record)).split(sep).join("/");
	}

	/**
	 * Removes the file of an archived document or decision for `Core.deleteContentRecord`, and returns
	 * its path. A file that is a symbolic link is removed as a link; the file it points to stays.
	 *
	 * Nothing but that file can be removed through this. It refuses, and removes nothing, when the
	 * record is not archived and when the file at its path does not claim the record's ID, for
	 * example because another file took its place after the record was listed. A path that leaves the
	 * archive folder (`..`, an absolute path, or a decision path with a folder in it) is refused by
	 * `contentRecordFilePath` already.
	 */
	async removeArchivedContentRecordFile(kind: ContentRecordKind, record: ContentRecord): Promise<string> {
		const refuse = (reason: string) => new Error(`The file of ${kind} ${record.id} was not removed: ${reason}`);
		if (!record.archived) throw refuse(`the ${kind} is not archived.`);
		const storage = this.contentRecordStorage(kind);
		const filePath = this.contentRecordFilePath(kind, record);
		const projectPath = this.contentRecordProjectPath(kind, record);
		let storedId: string;
		try {
			storedId = storage.storedId(await Bun.file(filePath).text());
		} catch {
			throw refuse(`${projectPath} cannot be read as a ${kind}.`);
		}
		if (!storage.idsEqual(storedId, record.id)) {
			throw refuse(`${projectPath} is the file of ${storedId}.`);
		}
		await unlink(filePath);
		return filePath;
	}

	/**
	 * Loads a document from the docs folder by ID. The content store uses it to read back a document
	 * that was just saved. It does not look at the archive: to resolve an ID a user gave, call
	 * `Core.getDocument`, which fails closed when an archived file claims the same ID.
	 */
	async loadDocument(id: string): Promise<Document> {
		const document = findDocumentBySelector(await this.listDocuments(), id, (candidate) =>
			this.contentRecordProjectPath("document", candidate),
		);
		if (!document) {
			throw new Error(documentNotFoundMessage(id));
		}
		return document;
	}

	private buildMilestoneIdentifierKeys(identifier: string): Set<string> {
		const normalized = identifier.trim().toLowerCase();
		const keys = new Set<string>();
		if (!normalized) {
			return keys;
		}

		keys.add(normalized);

		if (/^\d+$/.test(normalized)) {
			const numeric = String(Number.parseInt(normalized, 10));
			keys.add(numeric);
			keys.add(`m-${numeric}`);
			return keys;
		}

		const milestoneIdMatch = normalized.match(/^m-(\d+)$/);
		if (milestoneIdMatch?.[1]) {
			const numeric = String(Number.parseInt(milestoneIdMatch[1], 10));
			keys.add(numeric);
			keys.add(`m-${numeric}`);
		}

		return keys;
	}

	private buildMilestoneFilename(id: string, title: string): string {
		const safeTitle = title
			.replace(/[<>:"/\\|?*]/g, "")
			.replace(/\s+/g, "-")
			.toLowerCase()
			.slice(0, 50);
		return requireRecordFilename(`${id} - ${safeTitle}.md`, "Milestone");
	}

	private serializeMilestoneContent(milestone: Omit<Milestone, "description">): string {
		const { id, title, creationKey, dueDate, projectMilestones = [], rawContent } = milestone;
		const keyLine = creationKey ? `creation_key: ${JSON.stringify(creationKey)}\n` : "";
		const links = projectMilestones.map((reference) => `  - ${reference}\n`).join("");
		return `---
id: ${id}
title: "${title.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"
${keyLine}${dueDate ? `due_date: "${dueDate}"\n` : ""}${links ? `project_milestones:\n${links}` : ""}---

${rawContent.trim()}
`;
	}

	private rewriteDefaultMilestoneDescription(rawContent: string, previousTitle: string, nextTitle: string): string {
		const defaultDescription = `Milestone: ${previousTitle}`;
		const descriptionSectionPattern = /(##\s+Description\s*(?:\r?\n)+)([\s\S]*?)(?=(?:\r?\n)##\s+|$)/i;

		return rawContent.replace(descriptionSectionPattern, (fullSection, heading: string, body: string) => {
			if (body.trim() !== defaultDescription) {
				return fullSection;
			}
			const trailingWhitespace = body.match(/\s*$/)?.[0] ?? "";
			return `${heading}Milestone: ${nextTitle}${trailingWhitespace}`;
		});
	}

	private async findMilestoneFile(
		identifier: string,
		scope: "active" | "archived" = "active",
	): Promise<{
		file: string;
		filepath: string;
		content: string;
		milestone: Milestone;
	} | null> {
		const normalizedInput = identifier.trim().toLowerCase();
		const candidateKeys = this.buildMilestoneIdentifierKeys(identifier);
		if (candidateKeys.size === 0) {
			return null;
		}
		const variantKeys = new Set<string>(candidateKeys);
		variantKeys.delete(normalizedInput);
		const canonicalInputId =
			/^\d+$/.test(normalizedInput) || /^m-\d+$/.test(normalizedInput)
				? `m-${String(Number.parseInt(normalizedInput.replace(/^m-/, ""), 10))}`
				: null;

		const milestonesDir = scope === "archived" ? await this.getArchiveMilestonesDir() : await this.getMilestonesDir();
		const milestoneFiles = await Array.fromAsync(
			new Bun.Glob("m-*.md").scan({ cwd: milestonesDir, followSymlinks: true }),
		);

		const rawExactIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const canonicalRawIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const exactAliasIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const exactTitleMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const variantIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const variantTitleMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];

		for (const file of milestoneFiles) {
			if (file.toLowerCase() === "readme.md") {
				continue;
			}
			const filepath = join(milestonesDir, file);
			const content = await Bun.file(filepath).text();
			let milestone: Milestone;
			try {
				milestone = parseMilestone(content);
			} catch {
				continue;
			}
			const idKey = milestone.id.trim().toLowerCase();
			const idKeys = this.buildMilestoneIdentifierKeys(milestone.id);
			const titleKey = milestone.title.trim().toLowerCase();

			if (idKey === normalizedInput) {
				rawExactIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (canonicalInputId && idKey === canonicalInputId) {
				canonicalRawIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (idKeys.has(normalizedInput)) {
				exactAliasIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (titleKey === normalizedInput) {
				exactTitleMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (Array.from(idKeys).some((key) => variantKeys.has(key))) {
				variantIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (variantKeys.has(titleKey)) {
				variantTitleMatches.push({ file, filepath, content, milestone });
			}
		}

		const preferIdMatches = /^\d+$/.test(normalizedInput) || /^m-\d+$/.test(normalizedInput);
		const exactTitleMatch = exactTitleMatches.length === 1 ? exactTitleMatches[0] : null;
		const variantTitleMatch = variantTitleMatches.length === 1 ? variantTitleMatches[0] : null;
		const exactAliasIdMatch = exactAliasIdMatches.length === 1 ? exactAliasIdMatches[0] : null;
		const variantIdMatch = variantIdMatches.length === 1 ? variantIdMatches[0] : null;
		if (preferIdMatches) {
			return (
				rawExactIdMatches[0] ??
				canonicalRawIdMatches[0] ??
				exactAliasIdMatch ??
				variantIdMatch ??
				exactTitleMatch ??
				variantTitleMatch ??
				null
			);
		}
		return (
			rawExactIdMatches[0] ?? exactTitleMatch ?? canonicalRawIdMatches[0] ?? variantIdMatch ?? variantTitleMatch ?? null
		);
	}

	// Milestone operations
	private async listMilestonesInDirectory(milestonesDir: string): Promise<Milestone[]> {
		const milestoneFiles = await Array.fromAsync(
			new Bun.Glob("m-*.md").scan({ cwd: milestonesDir, followSymlinks: true }),
		);
		const milestones: Milestone[] = [];
		for (const file of milestoneFiles) {
			if (file.toLowerCase() === "readme.md") continue;
			try {
				const content = await Bun.file(join(milestonesDir, file)).text();
				milestones.push(parseMilestone(content));
			} catch {
				// Match task loading: one malformed file must not hide every valid item.
			}
		}
		return milestones.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
	}

	async listMilestones(): Promise<Milestone[]> {
		try {
			return await this.listMilestonesInDirectory(await this.getMilestonesDir());
		} catch {
			return [];
		}
	}

	async listArchivedMilestones(): Promise<Milestone[]> {
		try {
			return await this.listMilestonesInDirectory(await this.getArchiveMilestonesDir());
		} catch {
			return [];
		}
	}

	async getMilestoneFilePath(identifier: string): Promise<string | null> {
		const match = await this.findMilestoneFile(identifier, "active");
		return match?.filepath ?? null;
	}

	async loadMilestone(id: string): Promise<Milestone | null> {
		try {
			const milestoneMatch = await this.findMilestoneFile(id, "active");
			return milestoneMatch?.milestone ?? null;
		} catch (_error) {
			return null;
		}
	}

	/** Writes the file of a new milestone. Use `Core.createMilestone`, which picks a free ID under the create lock. */
	async createMilestoneFile(
		id: string,
		title: string,
		description?: string,
		dueDate?: string,
		projectMilestones?: string[],
	): Promise<Milestone> {
		const content = this.serializeMilestoneContent({
			id,
			creationKey: randomUUID(),
			title,
			dueDate: normalizeDueDate(dueDate, "Due date"),
			projectMilestones,
			rawContent: `## Description

${description || `Milestone: ${title}`}`,
		});
		const milestonesDir = await this.getMilestonesDir();
		await mkdir(milestonesDir, { recursive: true });
		await Bun.write(join(milestonesDir, this.buildMilestoneFilename(id, title)), content);

		return parseMilestone(content);
	}

	async renameMilestone(
		identifier: string,
		title: string,
		dueDate?: string | null,
	): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
		previousTitle?: string;
		previousDueDate?: string;
	}> {
		const normalizedTitle = title.trim();
		if (!normalizedTitle) {
			return { success: false };
		}

		const normalizedDueDate = dueDate === null ? undefined : normalizeDueDate(dueDate, "Due date");
		let sourcePath: string | undefined;
		let targetPath: string | undefined;
		let movedFile = false;
		let originalContent: string | undefined;

		try {
			const milestoneMatch = await this.findMilestoneFile(identifier, "active");
			if (!milestoneMatch) {
				return { success: false };
			}

			const { milestone } = milestoneMatch;
			const milestonesDir = await this.getMilestonesDir();
			const targetFilename = this.buildMilestoneFilename(milestone.id, normalizedTitle);
			targetPath = join(milestonesDir, targetFilename);
			sourcePath = milestoneMatch.filepath;
			originalContent = milestoneMatch.content;
			const nextRawContent = this.rewriteDefaultMilestoneDescription(
				milestone.rawContent,
				milestone.title,
				normalizedTitle,
			);
			const updatedContent = this.serializeMilestoneContent({
				...milestone,
				title: normalizedTitle,
				dueDate: dueDate === undefined ? milestone.dueDate : normalizedDueDate,
				rawContent: nextRawContent,
			});

			if (sourcePath !== targetPath) {
				if (await Bun.file(targetPath).exists()) {
					return { success: false };
				}
				await rename(sourcePath, targetPath);
				movedFile = true;
			}
			await Bun.write(targetPath, updatedContent);

			return {
				success: true,
				sourcePath,
				targetPath,
				milestone: parseMilestone(updatedContent),
				previousTitle: milestone.title,
				previousDueDate: milestone.dueDate,
			};
		} catch {
			try {
				if (movedFile && sourcePath && targetPath && sourcePath !== targetPath) {
					await rename(targetPath, sourcePath);
					if (originalContent) {
						await Bun.write(sourcePath, originalContent);
					}
				} else if (originalContent) {
					const restorePath = sourcePath ?? targetPath;
					if (restorePath) {
						await Bun.write(restorePath, originalContent);
					}
				}
			} catch {
				// Ignore rollback failures and surface operation failure to caller.
			}
			return { success: false };
		}
	}

	/**
	 * Changes the project milestones an active milestone is linked to and returns the path of its file. The links are
	 * read under the lock, so two commands that link different projects at the same time both keep their link.
	 */
	async updateMilestoneLinks(id: string, change: (references: string[]) => string[]): Promise<string> {
		return await this.withCreateLock(async () => {
			const match = await this.findMilestoneFile(id, "active");
			if (!match) throw new Error(`Milestone not found: ${id}`);
			const { milestone, filepath } = match;
			const projectMilestones = change(milestone.projectMilestones ?? []);
			await Bun.write(filepath, this.serializeMilestoneContent({ ...milestone, projectMilestones }));
			return filepath;
		});
	}

	async loadArchivedMilestone(id: string): Promise<Milestone | null> {
		try {
			const milestoneMatch = await this.findMilestoneFile(id, "archived");
			return milestoneMatch?.milestone ?? null;
		} catch (_error) {
			return null;
		}
	}

	async archiveMilestone(identifier: string): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
	}> {
		const normalized = identifier.trim();
		if (!normalized) {
			return { success: false };
		}

		try {
			const milestoneMatch = await this.findMilestoneFile(normalized, "active");
			if (!milestoneMatch) {
				return { success: false };
			}

			const archiveDir = await this.getArchiveMilestonesDir();
			const targetPath = join(archiveDir, milestoneMatch.file);
			await this.ensureDirectoryExists(dirname(targetPath));
			await rename(milestoneMatch.filepath, targetPath);

			return {
				success: true,
				sourcePath: milestoneMatch.filepath,
				targetPath,
				milestone: milestoneMatch.milestone,
			};
		} catch (_error) {
			return { success: false };
		}
	}

	async restoreMilestone(identifier: string): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
		conflict?: Milestone;
		targetExists?: boolean;
	}> {
		const normalized = identifier.trim();
		if (!normalized) {
			return { success: false };
		}

		try {
			const milestoneMatch = await this.findMilestoneFile(normalized, "archived");
			if (!milestoneMatch) {
				return { success: false };
			}

			const activeMilestones = await this.listMilestones();
			const conflict = findMilestoneRestoreConflict(milestoneMatch.milestone, activeMilestones);
			if (conflict) {
				return {
					success: false,
					milestone: milestoneMatch.milestone,
					conflict,
				};
			}

			const milestonesDir = await this.getMilestonesDir();
			const targetPath = join(milestonesDir, milestoneMatch.file);
			if (await Bun.file(targetPath).exists()) {
				return {
					success: false,
					milestone: milestoneMatch.milestone,
					targetExists: true,
				};
			}

			await this.ensureDirectoryExists(dirname(targetPath));
			await rename(milestoneMatch.filepath, targetPath);

			return {
				success: true,
				sourcePath: milestoneMatch.filepath,
				targetPath,
				milestone: milestoneMatch.milestone,
			};
		} catch (_error) {
			return { success: false };
		}
	}

	/** The milestone the file at `filePath` holds, or null when the file is gone or no longer parses. */
	async readMilestoneFile(filePath: string): Promise<Milestone | null> {
		let content: string;
		try {
			content = await readFile(filePath, "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
		try {
			return parseMilestone(content);
		} catch {
			// The lookups skip a file that does not parse, so it names no milestone here either.
			return null;
		}
	}

	/** The archived milestone file an ID, numeric alias or title names, or null when none does. */
	async findArchivedMilestone(identifier: string): Promise<{ filePath: string; milestone: Milestone } | null> {
		try {
			const match = await this.findMilestoneFile(identifier, "archived");
			return match && { filePath: match.filepath, milestone: match.milestone };
		} catch (error) {
			// A project that never archived a milestone has no archive folder.
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
	}

	// Config operations
	/** Uncached reads see the file on disk and leave the config published by the running Core untouched. */
	async loadConfig({ useCache = true }: { useCache?: boolean } = {}): Promise<BacklogConfig | null> {
		// A workspace has a manifest, never a project config. Its records share the normal file operations.
		if (this.workspaceRecords) return this.workspaceRecords.config;
		if (useCache && this.cachedConfig !== null) {
			return this.cachedConfig;
		}

		const configPath = this.resolvedConfigPath;
		let content: string;
		try {
			// Check if file exists first to avoid hanging on Windows
			const file = Bun.file(configPath);
			if (!(await file.exists())) {
				return null;
			}
			content = await file.text();
		} catch (_error) {
			return null;
		}

		// A value Backlog cannot read is reported, not swallowed: callers must not silently
		// fall back to defaults while the config file says something else.
		const config = this.parseConfig(content);
		if (this.pinnedBacklogDirectory !== undefined && this.configSource === "root") {
			const resolution = resolveBacklogDirectoryFromRootConfig(this.projectRoot, config.backlogDirectory);
			this.assertBacklogDirectoryBinding(resolution.backlogPath ?? join(this.projectRoot, DEFAULT_DIRECTORIES.BACKLOG));
		}
		if (useCache) {
			this.cachedConfig = config;
			this.cachedConfigSnapshot = { path: configPath, content };
		}
		return config;
	}

	async saveConfig(config: BacklogConfig): Promise<void> {
		const normalizedConfig: BacklogConfig = {
			...config,
			...(this.configSource === "root" ? { backlogDirectory: this.resolvedBacklogDirName } : {}),
			definitionOfDone: this.normalizeDefinitionOfDone(config.definitionOfDone),
		};
		if (this.configSource === "folder") {
			delete normalizedConfig.backlogDirectory;
		}
		const configPath = this.resolvedConfigPath;
		if (normalizedConfig.browserHostname !== undefined) {
			normalizedConfig.browserHostname = normalizeBrowserHostname(normalizedConfig.browserHostname);
		}
		let original: string | undefined;
		try {
			original = await readFile(configPath, "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		}
		const content = serializeConfig(normalizedConfig, original, configPath);
		this.assertBacklogDirectoryBinding();
		await Bun.write(configPath, content);
		this.cachedConfig = normalizedConfig;
		this.cachedConfigSnapshot = { path: configPath, content };
	}

	// Utility methods
	sanitizeFilename(filename: string): string {
		// Remove path-unsafe characters, then strip noisy punctuation before normalizing whitespace
		const sanitized = filename
			.replace(/[<>:"/\\|?*]/g, "-")
			// biome-ignore lint/complexity/noUselessEscapeInRegex: we need explicit escapes inside the character class
			.replace(/['(),!@#$%^&+=\[\]{};]/g, "")
			.replace(/\s+/g, "-")
			.replace(/-+/g, "-")
			.replace(/^-|-$/g, "");
		// A punctuation-only title sanitizes to nothing; fall back so filenames keep the "<id> - <title>.md" shape
		return sanitized || "untitled";
	}

	private async ensureDirectoryExists(dirPath: string): Promise<void> {
		try {
			await mkdir(dirPath, { recursive: true });
		} catch (_error) {
			// Directory creation failed, ignore
		}
	}

	parseConfig(source: string, projectsFormat: "workspace" | "1.x" = "workspace"): BacklogConfig {
		const content = source.replace(/^\uFEFF/, "");
		const document = parseYamlDocument(content, { uniqueKeys: false });
		const [firstError] = document.errors;
		if (firstError) {
			const offendingKey = findOffendingYamlKey(document, firstError);
			if (offendingKey) {
				throw configSyntaxError(this.resolvedConfigPath, offendingKey, firstError);
			}
			throw configDocumentSyntaxError(this.resolvedConfigPath, firstError);
		}
		if (
			document.contents !== null &&
			!(isScalar(document.contents) && document.contents.value === null) &&
			!isMap(document.contents)
		) {
			throw configDocumentSyntaxError(this.resolvedConfigPath, "expected a YAML mapping of settings");
		}
		const parsedMap =
			(document.toJS({ mapAsMap: true }) as Map<unknown, unknown> | null) ?? new Map<unknown, unknown>();
		const config: Partial<BacklogConfig> = {};

		if (parsedMap.has("browser_hostname") && parsedMap.get("browser_hostname") !== null) {
			try {
				config.browserHostname = normalizeBrowserHostname(parsedMap.get("browser_hostname"));
			} catch (error) {
				throw configValueError(
					this.resolvedConfigPath,
					"browser_hostname",
					(error as Error).message,
					"Use a quoted hostname or IP address without a protocol, port, or path.",
				);
			}
		}

		const parseListValue = (key: ConfigListKey) => readConfigListValue(parsedMap, key, this.resolvedConfigPath);
		config.statuses = parseListValue("statuses");
		config.decisionStatuses = parseListValue("decision_statuses");
		config.labels = parseListValue("labels");
		config.types = parseListValue("types");
		config.priorities = parseListValue("priorities");
		// Preserve path separators so the upgrade can distinguish workspace mounts from 1.x categories.
		const projects = parseListValue("projects");
		config.projects = projectsFormat === "1.x" ? projects : this.normalizeWorkspaceProjectsConfig(projects);
		config.defaultAssignee = parseListValue("default_assignee");
		config.definitionOfDone = parseListValue("definition_of_done");

		const readString = (key: string): string | undefined => {
			if (!parsedMap.has(key)) return undefined;
			const value = parsedMap.get(key);
			if (value === null || value === undefined) return "";
			if (typeof value === "object") return undefined;
			return String(value);
		};
		const readNumber = (key: string): number | undefined => {
			const raw = readString(key);
			return raw !== undefined ? Number.parseInt(raw, 10) : undefined;
		};
		const readBoolean = (key: string): boolean | undefined => {
			if (!parsedMap.has(key)) return undefined;
			const value = parsedMap.get(key);
			if (typeof value === "boolean") return value;
			if (value === null || value === undefined) return false;
			return String(value).toLowerCase() === "true";
		};

		config.projectName = readString("project_name");
		config.defaultReporter = readString("default_reporter");
		config.defaultStatus = readString("default_status");
		config.dateFormat = readString("date_format");
		config.maxColumnWidth = readNumber("max_column_width");
		config.defaultEditor = readString("default_editor");
		config.autoOpenBrowser = readBoolean("auto_open_browser");
		config.hideEmptyColumns = readBoolean("hide_empty_columns");
		config.defaultPort = readNumber("default_port");
		config.remoteOperations = readBoolean("remote_operations");
		config.autoCommit = readBoolean("auto_commit");
		config.filesystemOnly = readBoolean("filesystem_only");
		config.zeroPaddedIds = readNumber("zero_padded_ids");
		config.bypassGitHooks = readBoolean("bypass_git_hooks");
		config.autoAssignDocumentIds = readBoolean("auto_assign_document_ids");
		config.checkActiveBranches = readBoolean("check_active_branches");
		config.activeBranchDays = readNumber("active_branch_days");
		config.onStatusChange = readString("onStatusChange");
		const taskPrefix = readString("task_prefix");
		if (taskPrefix !== undefined) {
			config.prefixes = { task: taskPrefix };
		}
		config.backlogDirectory = readString("backlog_directory");

		return {
			projectName: config.projectName || (config.projects?.length ? basename(this.projectRoot) : ""),
			dataVersion: readString("backlog_data_version"),
			defaultAssignee: config.defaultAssignee,
			defaultReporter: config.defaultReporter,
			statuses: config.statuses || [...DEFAULT_STATUSES],
			decisionStatuses: config.decisionStatuses,
			labels: config.labels || [],
			types: config.types,
			priorities: config.priorities,
			projects: config.projects,
			definitionOfDone: config.definitionOfDone,
			defaultStatus: config.defaultStatus,
			dateFormat: config.dateFormat || "yyyy-mm-dd",
			maxColumnWidth: config.maxColumnWidth,
			defaultEditor: config.defaultEditor,
			autoOpenBrowser: config.autoOpenBrowser,
			hideEmptyColumns: config.hideEmptyColumns,
			defaultPort: config.defaultPort,
			browserHostname: config.browserHostname,
			remoteOperations: config.remoteOperations,
			autoCommit: config.autoCommit,
			filesystemOnly: config.filesystemOnly,
			zeroPaddedIds: config.zeroPaddedIds,
			bypassGitHooks: config.bypassGitHooks,
			autoAssignDocumentIds: config.autoAssignDocumentIds,
			checkActiveBranches: config.checkActiveBranches,
			activeBranchDays: config.activeBranchDays,
			onStatusChange: config.onStatusChange,
			prefixes: config.prefixes,
			backlogDirectory: config.backlogDirectory,
		};
	}

	private normalizeWorkspaceProjectsConfig(entries: string[] | undefined): string[] | undefined {
		if (!entries) return undefined;
		const seen = new Set<string>();
		const normalized: string[] = [];
		for (const raw of entries) {
			const cleaned = raw.trim().replace(/\\/g, "/").replace(/\/+$/g, "");
			if (!cleaned || /^(?:[a-zA-Z]:)?\//.test(cleaned)) {
				throw configValueError(
					this.resolvedConfigPath,
					"projects",
					`invalid path "${raw}"`,
					"Use relative directory paths such as ./shop-fe or ../shared-auth.",
				);
			}
			if (cleaned === ".") {
				throw configValueError(
					this.resolvedConfigPath,
					"projects",
					'cannot mount "." (the workspace itself)',
					"List relative child or sibling directories instead.",
				);
			}
			const canonical = cleaned.replace(/^\.\//, "");
			if (seen.has(canonical)) {
				throw configValueError(
					this.resolvedConfigPath,
					"projects",
					`duplicate path "${raw}"`,
					"Keep each project path once.",
				);
			}
			seen.add(canonical);
			normalized.push(cleaned);
		}
		return normalized;
	}

	private normalizeDefinitionOfDone(definitionOfDone: unknown): string[] | undefined {
		if (!Array.isArray(definitionOfDone)) {
			return undefined;
		}

		return definitionOfDone
			.filter((item): item is string => typeof item === "string")
			.map((item) => item.trim())
			.filter((item) => item.length > 0);
	}
}
