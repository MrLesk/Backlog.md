import { stat } from "node:fs/promises";
import { join } from "node:path";
import lockfile from "proper-lockfile";

export const MOVE_LOCK_STALE_MS = 10_000;

export function moveLockPath(backlogDir: string): string {
	return join(backlogDir, ".locks", "move");
}

export interface GitCheckout {
	directory: string;
	prefix: string;
	head: string;
	indexLock: string;
}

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
	const [head, busy] = await Promise.all([fileVersion(checkout.head), fileVersion(checkout.indexLock)]);
	return busy || !head ? null : head;
}

/** An unrelated commit in this checkout can briefly hold the same index
 * lock. Wait for it before comparing the checkout used by an edit. */
export async function stableCheckoutVersion(checkout: GitCheckout | null): Promise<string> {
	const deadline = Date.now() + MOVE_LOCK_STALE_MS;
	do {
		const head = await checkoutVersion(checkout);
		if (head !== null) return head;
		await Bun.sleep(10);
	} while (Date.now() < deadline);
	throw new Error("Git is updating this checkout. Try again when it has finished.");
}

async function directoryVersion(
	lock: string,
	directories: string[],
	checkout: GitCheckout | null,
): Promise<string | null> {
	const [versions, head, moving] = await Promise.all([
		Promise.all(directories.map(fileVersion)),
		checkoutVersion(checkout),
		lockfile.check(lock, { lockfilePath: lock, realpath: false, stale: MOVE_LOCK_STALE_MS }),
	]);
	if (moving || head === null) return null;
	return [head, ...versions].join("/");
}

/** A rename can temporarily expose both names or neither. Validate the same
 * directories on either side of the read in every checkout, including siblings. */
export async function readStableDirectories<T>(
	backlogDir: string,
	directories: string[],
	read: (directoriesUnchanged: () => Promise<boolean>) => Promise<T>,
	checkout: GitCheckout | null,
): Promise<T> {
	const lock = moveLockPath(backlogDir);
	const deadline = Date.now() + MOVE_LOCK_STALE_MS;
	do {
		const before = await directoryVersion(lock, directories, checkout);
		if (before !== null) {
			const directoriesUnchanged = async () => before === (await directoryVersion(lock, directories, checkout));
			try {
				const result = await read(directoriesUnchanged);
				if (await directoriesUnchanged()) return result;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT" || (await directoriesUnchanged())) throw error;
			}
		}
		await Bun.sleep(10);
	} while (Date.now() < deadline);
	throw new Error("Record files kept changing during the read. Try again when Git and file moves have finished.");
}
