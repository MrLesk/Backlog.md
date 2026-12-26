import type { Dirent } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import lockfile from "proper-lockfile";

/** One time limit for locks and reads. The lock of a file move was left behind when it has this age. Nobody waits longer
 * for any lock, and a read stops trying again. */
export const MOVE_LOCK_STALE_MS = 10_000;

/** Git normally holds its lock only for a moment. A commit can hold it until its editor is closed, and a killed Git leaves
 * it behind. A read does not wait longer than this in a checkout that is `onlyForReads`. */
const LONG_GIT_LOCK_MS = 2_000;

export function moveLockPath(backlogDir: string): string {
	return join(backlogDir, ".locks", "move");
}

export interface GitCheckout {
	/** The shared Git folder. All worktrees of a repository have the same one. */
	directory: string;
	prefix: string;
	/** Path of the HEAD file. */
	head: string;
	/** Path of the index file. Git locks it with a second file that has ".lock" added to this name. */
	index: string;
	/** Locks and edits do not use this checkout, only reads do. So a long Git lock in it must not stop a read. */
	onlyForReads?: true;
}

/**
 * The Git checkouts that have the record files, from `FileSystem.getRecordCheckouts`. Only their HEAD and index show when
 * Git replaces these files, for example in a pull. The list is empty when no Git repository has the files. "unknown" means
 * that Git can replace them, but a read cannot see it.
 */
export type RecordCheckouts = GitCheckout[] | "unknown";

async function fileVersion(path: string): Promise<string> {
	try {
		const { ino, mtimeNs, ctimeNs } = await stat(path, { bigint: true });
		return `${ino}:${mtimeNs}:${ctimeNs}`;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
		throw error;
	}
}

/** Git holds the index lock while it replaces the files in a checkout.
 * An unchanged HEAD alone cannot distinguish the middle of a switch. */
export async function checkoutVersion(checkout: GitCheckout | null): Promise<string | null> {
	if (!checkout) return "";
	const [head, busy] = await Promise.all([fileVersion(checkout.head), fileVersion(`${checkout.index}.lock`)]);
	return busy || !head ? null : head;
}

/** Git and file moves hold a lock while they work, and `read` returns null then. Asks again until they have finished,
 * for at most 10 seconds. */
async function whenUnlocked<T>(read: () => Promise<T | null>, timeoutMessage: string): Promise<T> {
	const deadline = Date.now() + MOVE_LOCK_STALE_MS;
	do {
		const value = await read();
		if (value !== null) return value;
		await Bun.sleep(10);
	} while (Date.now() < deadline);
	throw new Error(timeoutMessage);
}

/** An unrelated commit in this checkout can briefly hold the same index
 * lock. Wait for it before comparing the checkout used by an edit. */
export async function stableCheckoutVersion(checkout: GitCheckout | null): Promise<string> {
	return whenUnlocked(
		() => checkoutVersion(checkout),
		"Git is updating this checkout. Try again when it has finished.",
	);
}

async function hasLongGitLock({ index }: GitCheckout): Promise<boolean> {
	const lock = await stat(`${index}.lock`).catch(() => null);
	return lock !== null && Date.now() - lock.mtimeMs > LONG_GIT_LOCK_MS;
}

/**
 * Lists a folder in which other programs may save files. On some file systems, for example tmpfs on Linux, a listing can
 * leave out a file that a save replaces at this moment. So `list` runs twice, and a file in one of the listings is enough.
 */
export async function listCompletely<T extends string | Dirent>(list: () => Promise<T[]>): Promise<T[]> {
	const entries = new Map<string, T>();
	for (const entry of [...(await list()), ...(await list())]) {
		entries.set(typeof entry === "string" ? entry : entry.name, entry);
	}
	return [...entries.values()];
}

/** The names of all files in a folder that match a glob pattern. */
export function listMatchingFiles(folder: string, pattern: string): Promise<string[]> {
	return listCompletely(() => Array.fromAsync(new Bun.Glob(pattern).scan({ cwd: folder, followSymlinks: true })));
}

/** The files in a folder that can be records, without its subfolders. A folder that is missing or cannot be read has none. */
async function markdownFiles(folder: string): Promise<string[]> {
	const names = await listMatchingFiles(folder, "*.[mM][dD]").catch(() => []);
	return names.map((name) => join(folder, name));
}

interface DirectoryState {
	head: string;
	index: string;
	/** HEAD and the times of the folders. A save changes it too, because it replaces the file in its folder. */
	version: string;
}

/** Null while Git or a file move is at work. The locks are checked first, so the state that is read after them shows
 * every change that has finished. */
async function directoryState(
	backlogDir: string,
	directories: string[],
	checkouts: GitCheckout[],
): Promise<DirectoryState | null> {
	const lock = moveLockPath(backlogDir);
	const [heads, moving] = await Promise.all([
		Promise.all(checkouts.map(checkoutVersion)),
		lockfile.check(lock, { lockfilePath: lock, realpath: false, stale: MOVE_LOCK_STALE_MS }),
	]);
	if (moving || heads.includes(null)) return null;
	const [indexes, versions] = await Promise.all([
		Promise.all(checkouts.map(({ index }) => fileVersion(index))),
		Promise.all(directories.map(fileVersion)),
	]);
	return { head: heads.join("/"), index: indexes.join("/"), version: [...heads, ...versions].join("/") };
}

/**
 * Reads record files while other programs may change them.
 *
 * A save during the read does no harm when it replaces the file at once, as in Backlog: the file keeps its name, and the
 * result has the old or the new text. A new record can be in the result or not. The read starts again when a file was
 * moved or removed, because the result could have that record twice or not at all, and when Git replaced files, because
 * the result could be half old and half new.
 *
 * Three rare results are wrong until the next read: a record that is created and then moved during one read can be there
 * twice, a record is missing when another program removes its file for a moment to write it again, and the result can be
 * half old and half new when Git replaces files in two attempts.
 *
 * Only the folders in `directories` are watched. The caller must name each subfolder with records too.
 *
 * `recordCheckouts` must be the checkouts that have the files in `directories`. No other checkout shows when Git replaces
 * them. When they are "unknown", every change of the folders starts the read again, also a save. They become "unknown"
 * during the read when Git holds a long lock in a checkout that is `onlyForReads`.
 *
 * `read` must list folders with `listMatchingFiles` or `listCompletely`, so that a save cannot hide its record. It gets a
 * function that says whether nothing changed since the start, not even by a save. Edits, the 1.x upgrade and requests that
 * share a read need this stricter answer.
 */
export async function readStableDirectories<T>(
	backlogDir: string,
	directories: string[],
	read: (directoriesUnchanged: () => Promise<boolean>) => Promise<T>,
	recordCheckouts: RecordCheckouts,
): Promise<T> {
	let checkouts = recordCheckouts;
	const currentState = async () => {
		const onlyForReads = checkouts === "unknown" ? [] : checkouts.filter((checkout) => checkout.onlyForReads);
		if ((await Promise.all(onlyForReads.map(hasLongGitLock))).includes(true)) checkouts = "unknown";
		return directoryState(backlogDir, directories, checkouts === "unknown" ? [] : checkouts);
	};
	const currentFiles = async () => new Set((await Promise.all(directories.map(markdownFiles))).flat());
	const timeoutMessage = "Record files kept changing during the read. Try again when Git and file moves have finished.";
	const deadline = Date.now() + MOVE_LOCK_STALE_MS;
	let indexChanged = false;
	// In a large project the first read alone can take longer than the time limit. It always gets a second attempt.
	for (let attempt = 1; attempt <= 2 || Date.now() < deadline; attempt++) {
		const before = await whenUnlocked(currentState, timeoutMessage);
		const filesBefore = await currentFiles();
		const directoriesUnchanged = async () => before.version === (await currentState())?.version;
		try {
			const result = await read(directoriesUnchanged);
			const after = await whenUnlocked(currentState, timeoutMessage);
			if (before.version === after.version) return result;
			const onlySavedOrCreated = before.head === after.head && filesBefore.isSubsetOf(await currentFiles());
			// Git writes its index when it replaces files, for example in a pull. The result can then be half old and half
			// new. `git add` and `git commit` write the index too, so it starts the read again only once. Otherwise a
			// program that keeps committing would block every read.
			const indexAccepted = before.index === after.index || indexChanged;
			if (checkouts !== "unknown" && onlySavedOrCreated && indexAccepted) return result;
			indexChanged ||= before.index !== after.index;
		} catch (error) {
			// A file that moved during the read is missing at its old place. Without a change it is really missing.
			if ((error as NodeJS.ErrnoException).code !== "ENOENT" || (await directoriesUnchanged())) throw error;
		}
		await Bun.sleep(10);
	}
	throw new Error(timeoutMessage);
}
