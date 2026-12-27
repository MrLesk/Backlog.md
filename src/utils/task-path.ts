import { join } from "node:path";
import type { FileSystem } from "../file-system/operations.ts";
import type { Task } from "../types/index.ts";
import { AmbiguousIdError, RecordRefusedError } from "./entity-id.ts";
import { buildGlobPattern, escapeRegex, extractAnyPrefix, extractIdFromFilename } from "./prefix-config.ts";
import { canonicalTaskId, normalizeTaskId, taskIdsEqual } from "./task-id.ts";

export { canonicalTaskId, normalizeTaskId, taskIdsEqual } from "./task-id.ts";

const TASK_FILENAME_ID_PATTERN = /^([a-zA-Z]+)-([a-zA-Z0-9]+(?:[._-][a-zA-Z0-9]+)*) -/;

export function normalizeTaskIdentity(task: Task): Task {
	const normalizedId = normalizeTaskId(task.id);
	const normalizedParent = task.parentTaskId ? normalizeTaskId(task.parentTaskId) : undefined;

	if (normalizedId === task.id && normalizedParent === task.parentTaskId) {
		return task;
	}

	return {
		...task,
		id: normalizedId,
		parentTaskId: normalizedParent,
	};
}

export function taskNotFoundMessage(taskId: string): string {
	return `Task ${taskId} not found.`;
}

export const LOCAL_TASK_LOOKUP_HINT =
	"Run 'backlog task list' or 'backlog search <query>' to check task IDs and their branches.";

export class AmbiguousTaskIdError extends AmbiguousIdError {
	readonly taskId: string;

	constructor(taskId: string, candidates: string[]) {
		super("Task", canonicalTaskId(taskId), candidates, "Run 'backlog doctor' to preview a safe repair.");
		this.name = "AmbiguousTaskIdError";
		this.taskId = taskId;
	}
}

export function isAmbiguousTaskIdError(error: unknown): error is AmbiguousTaskIdError {
	return error instanceof AmbiguousTaskIdError;
}

/** A task file that the task lists leave out, because it cannot be opened or its header cannot be parsed. */
export interface UnreadableTaskFile {
	/** Relative to the project, with `/` on every system. */
	path: string;
	/** One line without a full stop, such as "bad indentation of a mapping entry (line 3)". */
	reason: string;
}

/** `doctorCommand` must run where the message is printed: a workspace root passes `backlog --project <project> doctor`. */
export function unreadableTaskFileMessage(
	{ path, reason }: UnreadableTaskFile,
	doctorCommand = "backlog doctor",
): string {
	return `Task file ${path} cannot be read: ${reason}. Run '${doctorCommand}' to see what to repair.`;
}

/** The answer to a command that names the ID of an unreadable task file. */
export class UnreadableTaskFileError extends RecordRefusedError {
	constructor(readonly file: UnreadableTaskFile) {
		super(unreadableTaskFileMessage(file));
		this.name = "UnreadableTaskFileError";
	}
}

/**
 * Extracts the task ID from a filename.
 *
 * @param filename - The filename to extract from (e.g., "task-123 - Some Title.md")
 * @returns The normalized task ID, or null if not found
 *
 * @example
 * extractTaskIdFromFilename("task-123 - Title.md") // => "task-123"
 * extractTaskIdFromFilename("JIRA-456 - Title.md") // => "JIRA-456"
 */
export function extractTaskIdFromFilename(filename: string): string | null {
	const match = filename.match(TASK_FILENAME_ID_PATTERN);
	const prefix = match?.[1];
	const body = match?.[2];
	if (!prefix || !body) return null;
	return normalizeTaskId(`${prefix}-${body}`, prefix);
}

/** The one file whose name has this task ID. The board, completed and archived tasks are searched together. */
export async function findTaskFile(
	taskId: string,
	filesystem: FileSystem,
): Promise<{ path: string; isActive: boolean } | null> {
	const archivedTaskDirs = await filesystem.getArchivedTaskDirs();
	const activeMatches = await findMatchingTaskPaths(filesystem.tasksDir, taskId);
	const archivedMatches = (
		await Promise.all(archivedTaskDirs.map((directory) => findMatchingTaskPaths(directory, taskId)))
	).flat();
	const allMatches = [...activeMatches, ...archivedMatches];
	if (allMatches.length > 1) {
		throw new AmbiguousTaskIdError(taskId, allMatches);
	}
	const [path] = allMatches;
	return path ? { path, isActive: activeMatches.length === 1 } : null;
}

/** Resolve an active task only. Archived matches count toward ambiguity, never toward the result. */
export async function getTaskPath(taskId: string, filesystem: FileSystem): Promise<string | null> {
	const file = await findTaskFile(taskId, filesystem);
	return file?.isActive ? file.path : null;
}

async function findMatchingTaskPaths(directory: string, taskId: string): Promise<string[]> {
	const detectedPrefix = extractAnyPrefix(taskId);
	try {
		const files = await Array.fromAsync(
			new Bun.Glob(detectedPrefix ? buildGlobPattern(detectedPrefix) : "*.md").scan({
				cwd: directory,
				followSymlinks: true,
			}),
		);
		return files
			.filter((file) => {
				const fileTaskId = extractTaskIdFromFilename(file);
				if (!fileTaskId) return false;
				const filePrefix = extractAnyPrefix(fileTaskId);
				if (detectedPrefix && filePrefix?.toLowerCase() !== detectedPrefix.toLowerCase()) return false;
				return taskIdsEqual(taskId, fileTaskId);
			})
			.map((file) => join(directory, file))
			.sort((left, right) => left.localeCompare(right));
	} catch {
		return [];
	}
}
/** Default prefix for drafts */
const DEFAULT_DRAFT_PREFIX = "draft";

/**
 * Checks if an input ID matches a filename loosely for drafts.
 * Loose means case-insensitive with leading zeros ignored, the same rule
 * used to collect filename-derived draft identity candidates.
 */
export function draftIdsMatchLoosely(inputId: string, filename: string): boolean {
	const candidate = extractDraftIdFromFilename(filename);
	if (!candidate) return false;
	return draftIdsEqual(inputId, candidate);
}

/**
 * Extracts the draft ID from a filename.
 */
export function extractDraftIdFromFilename(filename: string): string | null {
	return extractIdFromFilename(filename, DEFAULT_DRAFT_PREFIX);
}

/**
 * The one canonicalization authority for draft identity keys: lowercases the prefix and strips
 * leading zeros within every numeric segment, including dotted subtask segments. "draft-1",
 * "DRAFT-01", and "draft-1" collapse together; "draft-1.1" and "draft-1.01" collapse together.
 * Every consumer that groups, matches, or compares draft identities must go through this.
 */
export function draftIdentityKey(id: string): string {
	const trimmed = id.trim().toLowerCase();
	const match = trimmed.match(new RegExp(`^(?:${escapeRegex(DEFAULT_DRAFT_PREFIX)}-)?(\\d+(?:\\.\\d+)*)$`));
	if (!match?.[1]) return trimmed;
	const body = match[1]
		.split(".")
		.map((segment) => segment.replace(/^0+(?=\d)/, "") || "0")
		.join(".");
	return `${DEFAULT_DRAFT_PREFIX}-${body}`;
}

/**
 * Groups draft filenames by their canonical numeric identity (see {@link draftIdentityKey}) and
 * returns every group that claims more than one file (e.g. "draft-1 - A.md" alongside
 * "draft-01 - B.md", or "draft-1.1 - A.md" alongside "draft-1.01 - B.md"). Such sets must never
 * be offered as separate selectable choices.
 */
export function findDuplicateDraftFilenameGroups(filenames: readonly string[]): string[][] {
	const groups = new Map<string, string[]>();
	for (const filename of filenames) {
		const declared = extractDraftIdFromFilename(filename);
		if (!declared) continue;
		const key = draftIdentityKey(declared);
		const group = groups.get(key) ?? [];
		group.push(filename);
		groups.set(key, group);
	}
	return [...groups.values()].filter((group) => group.length > 1).map((group) => group.sort());
}

/**
 * Compares two draft IDs for equality through {@link draftIdentityKey}.
 */
function draftIdsEqual(left: string, right: string): boolean {
	return draftIdentityKey(left) === draftIdentityKey(right);
}
