import { realpath } from "node:fs/promises";
import { basename, join, posix, relative } from "node:path";
import { DEFAULT_DIRECTORIES } from "../constants/index.ts";
import { FileSystem } from "../file-system/operations.ts";
import type { GitBranchTip, GitOperations } from "../git/operations.ts";
import {
	changedWorktreeFiles,
	GitRecordReader,
	type RecordFile,
	WorktreeUnreadableError,
} from "../git/record-reader.ts";
import { parseMarkdown } from "../markdown/parser.ts";
import { type BacklogConfig, EntityType } from "../types/index.ts";
import { isHiddenName } from "../utils/document-id.ts";
import { buildGlobPattern, extractIdFromFilename } from "../utils/prefix-config.ts";
import { taskFolders } from "./task-loader.ts";

export function recordFolders(type: EntityType, directory: string): string[] {
	if (type === EntityType.Task) return taskFolders(directory);
	const folders =
		type === EntityType.Document
			? [DEFAULT_DIRECTORIES.DOCS, DEFAULT_DIRECTORIES.ARCHIVE_DOCS]
			: [DEFAULT_DIRECTORIES.DECISIONS, DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS];
	return folders.map((folder) => `${directory}/${folder}`);
}

type BoardOrder = Map<string, number | undefined>;

/**
 * Another worktree can be half added or half removed by a Git command running at the same time, so a failed Git read
 * there names that worktree. A Git read of this checkout (no `otherWorktree`) keeps its own error.
 */
function throwGitReadFailure(otherWorktree: string | undefined, error: unknown): never {
	throw otherWorktree ? new WorktreeUnreadableError(otherWorktree, error) : error;
}

/**
 * The IDs in one checkout's files. Task lists are read through Git. Documents and decisions are plain files, and a
 * broken one keeps its own error, which names the file.
 */
async function currentIds(
	fs: FileSystem,
	type: EntityType,
	prefix: string,
	board?: BoardOrder,
	otherWorktree?: string,
): Promise<string[]> {
	if (type === EntityType.Task) {
		const { activeTasks, archivedTasks } = await fs
			.readWorkingCopyTaskLists()
			.catch((error) => throwGitReadFailure(otherWorktree, error));
		if (board) for (const task of activeTasks) board.set(task.filePath ?? task.id, task.ordinal);
		const ids = [...activeTasks, ...archivedTasks].map((task) => task.id);
		// A damaged file still reserves the task number in its filename.
		const glob = new Bun.Glob(buildGlobPattern(prefix.toLowerCase()));
		for (const cwd of [fs.tasksDir, fs.completedTasksDir, fs.archiveTasksDir]) {
			try {
				for await (const path of glob.scan({ cwd, followSymlinks: true })) {
					const id = extractIdFromFilename(path, prefix);
					if (id) ids.push(id);
				}
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			}
		}
		return ids;
	}
	const unreadable: string[] = [];
	const records =
		type === EntityType.Document
			? await fs.listStoredDocuments(unreadable)
			: (await Promise.all([fs.listDecisions(unreadable), fs.listArchivedDecisions(unreadable)])).flat();
	if (unreadable.length)
		throw new Error(`Cannot allocate an ID. Check unreadable records in ${fs.backlogDir}: ${unreadable.join(", ")}`);
	return records.map((record) => record.id).filter(Boolean);
}

/** Whether a file is hidden, or is in a hidden folder, inside one of the record `folders`. */
function isHiddenFile(path: string, folders: string[]): boolean {
	const folder = folders.find((candidate) => path.startsWith(`${candidate}/`));
	if (!folder) return false;
	const pathInFolder = path.slice(folder.length + 1);
	return pathInFolder.split("/").some((name) => isHiddenName(name));
}

/** Every given file holds its ID, also a hidden one that no list shows, so an existing link to that
 * ID never opens a new record. For documents and decisions the given files are committed ones: a
 * hidden file that was never committed holds no ID. Only active files in the selected checkout set
 * the position of a new task on that checkout's board. */
function reserveFiles(
	ids: Set<string>,
	files: RecordFile[],
	type: EntityType,
	prefix: string,
	folders: string[],
	board?: { folder: string; positions: BoardOrder },
) {
	const parsed = new Map<string, number | undefined>();
	for (const file of files) {
		const filenameId = type === EntityType.Task && extractIdFromFilename(basename(file.path), prefix);
		if (filenameId) ids.add(filenameId);
		if (!parsed.has(file.key)) {
			if (file.content === undefined)
				throw new Error(`Cannot allocate an ID. The Git object for ${file.path} on another branch is missing.`);
			try {
				const { frontmatter } = parseMarkdown(file.content);
				if (frontmatter.id) ids.add(String(frontmatter.id));
				const ordinal = Number(frontmatter.ordinal);
				parsed.set(file.key, Number.isFinite(ordinal) ? ordinal : undefined);
			} catch (error) {
				if (!filenameId && !isHiddenFile(file.path, folders))
					throw new Error(`Cannot check the ID in ${file.path}.`, { cause: error });
			}
		}
		if (board && filenameId && posix.dirname(file.path) === board.folder)
			board.positions.set(file.path, parsed.get(file.key));
	}
}

interface Reservations {
	ids: string[];
	positions: BoardOrder;
}

/** Cache the immutable part before locking. Recheck refs, worktree membership
 * and live files under the allocation lock before picking the number. */
export class RecordIds {
	private cache?: Reservations & { key: string; hasLinks: boolean };

	constructor(
		private readonly fs: FileSystem,
		private readonly git: GitOperations,
	) {}

	private async committed(tips: GitBranchTip[], type: EntityType, prefix: string, folders: string[]) {
		const key = JSON.stringify([type, folders, prefix, tips.map((tip) => tip.commit)]);
		if (this.cache?.key !== key) {
			const reader = new GitRecordReader(this.git);
			const { base, others, hasLinks } = await reader.occupiedFiles(tips, folders);
			const ids = new Set<string>();
			const positions: BoardOrder = new Map();
			reserveFiles(ids, base, type, prefix, folders, { folder: `${this.fs.backlogDirName}/tasks`, positions });
			reserveFiles(ids, others, type, prefix, folders);
			this.cache = { key, ids: [...ids], positions, hasLinks };
		}
		return this.cache;
	}

	async collect(type: EntityType, config: BacklogConfig | null, prepareOnly = false): Promise<Reservations> {
		const positions: BoardOrder = new Map();
		if (type === EntityType.Draft) return { ids: await this.fs.listOccupiedDraftIds(), positions };
		const prefix = config?.prefixes?.task ?? "task";
		const directory = this.fs.backlogDirName;
		this.git.setConfig(config);
		if (!config || config.filesystemOnly || !(await this.git.isRepository())) {
			return { ids: prepareOnly ? [] : await currentIds(this.fs, type, prefix, positions), positions };
		}

		const [root, worktrees, tips] = await Promise.all([
			this.git.getRepositoryRoot(),
			this.git.listWorktrees(),
			config.checkActiveBranches === false ? [] : this.git.listRecentBranchTips(0),
		]);
		if (!root) throw new Error("Cannot locate the repository for ID allocation.");
		const project = relative(root, await realpath(this.fs.rootDir));
		const checkouts = new Map([[root, ""]]);
		for (const checkout of worktrees) checkouts.set(checkout.path, checkout.commit);

		// Choose the local commit as the base tree for board order. A deleted
		// file still reserves its number until the deletion is committed.
		const head = checkouts.get(root);
		const ordered = tips.toSorted((a, b) => Number(b.commit === head) - Number(a.commit === head));
		const retained = new Set(ordered.map((tip) => tip.commit));
		const folders = recordFolders(type, directory);
		const stored = retained.size ? await this.committed(ordered, type, prefix, folders) : undefined;
		if (prepareOnly) return { ids: [], positions };
		const ids = new Set(stored?.ids);
		for (const [path, commit] of checkouts) {
			const local = path === root;
			const fs = local ? this.fs : new FileSystem(join(path, project), { directory, config });
			const otherWorktree = local ? undefined : path;
			// Task folders are flat. The document loader also follows linked
			// directories, whose contents a Git path comparison cannot see.
			const changes =
				type === EntityType.Task && stored && !stored.hasLinks && retained.has(commit)
					? await changedWorktreeFiles(this.git, fs, commit, folders).catch((error) =>
							throwGitReadFailure(otherWorktree, error),
						)
					: undefined;
			if (!stored || !changes) {
				const checkoutIds = await currentIds(fs, type, prefix, local ? positions : undefined, otherWorktree);
				for (const id of checkoutIds) ids.add(id);
				continue;
			}
			if (local) {
				for (const [file, ordinal] of stored.positions) positions.set(file, ordinal);
				for (const file of changes.removed) positions.delete(file);
			}
			const board = local ? { folder: `${directory}/tasks`, positions } : undefined;
			reserveFiles(ids, changes.files, type, prefix, folders, board);
		}
		return { ids: [...ids], positions };
	}
}
