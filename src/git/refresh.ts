import { AsyncLocalStorage } from "node:async_hooks";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import lockfile from "proper-lockfile";

export const REMOTE_INTERVAL_MS = 60_000;

// Command watches share ordinary read paths, but publish the last fetched data immediately.
export const backgroundRefresh = new AsyncLocalStorage<boolean>();

interface Refresh {
	started: number;
	finished: number;
	success: number;
}

/** Shared only by checkouts with the same Git object store. Removing this
 * file just makes the next read fetch earlier. It never contains task data. */
export async function refreshOrigin(commonDir: string, force: boolean, fetch: () => Promise<void>): Promise<void> {
	const requested = Date.now();
	const directory = join(commonDir, "backlog.md");
	const path = join(directory, "origin.json");
	const previous = async (): Promise<Refresh | undefined> => {
		try {
			const { started, finished, success } = JSON.parse(await readFile(path, "utf8"));
			if ([started, finished, success].every(Number.isFinite) && finished <= Date.now())
				return { started, finished, success };
		} catch {
			/* Missing or incomplete cache. */
		}
	};
	const recent = (entry?: Refresh) => {
		if (!entry || Date.now() - entry.finished >= REMOTE_INTERVAL_MS) return false;
		// Back off on failure without telling a second command its refs are fresh.
		if (entry.success !== entry.finished) throw new Error("The last origin refresh failed.");
		return true;
	};
	if (!force && recent(await previous())) return;
	await mkdir(directory, { recursive: true });
	let release: () => Promise<void>;
	try {
		release = await lockfile.lock(path, {
			realpath: false,
			stale: 15_000,
			retries: force ? { retries: 110, factor: 1, minTimeout: 100, maxTimeout: 100 } : 0,
		});
	} catch (error) {
		if (!force && (error as NodeJS.ErrnoException).code === "ELOCKED") return;
		throw error;
	}
	try {
		const last = await previous();
		if (force ? last && last.started >= requested && last.finished === last.success : recent(last)) return;
		const started = Date.now();
		let success = false;
		try {
			await fetch();
			success = true;
		} finally {
			const finished = Date.now();
			const update = { started, finished, success: success ? finished : (last?.success ?? 0) };
			await writeFile(`${path}.tmp`, JSON.stringify(update));
			await rename(`${path}.tmp`, path);
		}
	} finally {
		await release();
	}
}
