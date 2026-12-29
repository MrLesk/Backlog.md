import { rmdirSync } from "node:fs";
import { mkdir, rmdir, stat, utimes } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export const DEFAULT_FILE_LOCK_STALE_MS = 10_000;
const MIN_STALE_MS = 2_000;
const MIN_HEARTBEAT_MS = 1_000;
const MAX_HEARTBEAT_MS = 5_000;

export interface FileLockOptions {
	staleMs?: number;
	retries?: number;
	retryDelayMs?: number;
	maxRetryDelayMs?: number;
	randomizeRetry?: boolean;
	/** Verify this existing path before taking the lock so moved or deleted targets fail with ENOENT. */
	requireTarget?: string;
	onCompromised?: (error: Error) => void;
}

interface ActiveLock {
	lockPath: string;
	mtimeMs: number;
	lastUpdate: number;
	released: boolean;
	timer: ReturnType<typeof setTimeout> | null;
	compromisedError: Error | null;
	onCompromised?: (error: Error) => void;
}

const activeLocks = new Map<string, ActiveLock>();

function codedError(message: string, code: "ELOCKED" | "ECOMPROMISED", cause?: unknown): Error {
	const error = cause === undefined ? new Error(message) : new Error(message, { cause });
	return Object.assign(error, { code });
}

function clampStaleMs(staleMs = DEFAULT_FILE_LOCK_STALE_MS): number {
	return Math.max(staleMs, MIN_STALE_MS);
}

function releaseAllActiveLocksSync(): void {
	for (const entry of activeLocks.values()) {
		if (entry.timer) clearTimeout(entry.timer);
		entry.released = true;
		if (entry.compromisedError) continue;
		try {
			rmdirSync(entry.lockPath);
		} catch {
			// Best-effort cleanup on process exit.
		}
	}
	activeLocks.clear();
}

function trackLock(entry: ActiveLock): void {
	const wasEmpty = activeLocks.size === 0;
	activeLocks.set(entry.lockPath, entry);
	if (wasEmpty) process.on("exit", releaseAllActiveLocksSync);
}

function untrackLock(entry: ActiveLock): void {
	if (activeLocks.get(entry.lockPath) === entry) {
		activeLocks.delete(entry.lockPath);
	}
	if (activeLocks.size === 0) process.off("exit", releaseAllActiveLocksSync);
}

function markCompromised(entry: ActiveLock, error: Error): void {
	if (entry.released) return;
	entry.released = true;
	if (entry.timer) {
		clearTimeout(entry.timer);
		entry.timer = null;
	}
	entry.compromisedError = error;
	untrackLock(entry);
	entry.onCompromised?.(error);
}

function scheduleHeartbeat(entry: ActiveLock, staleMs: number): void {
	if (entry.released) return;
	const intervalMs = Math.max(Math.min(Math.floor(staleMs / 2), MAX_HEARTBEAT_MS), MIN_HEARTBEAT_MS);
	const timer = setTimeout(() => {
		entry.timer = null;
		void refreshHeartbeat(entry, staleMs);
	}, intervalMs);
	timer.unref();
	entry.timer = timer;
}

async function refreshHeartbeat(entry: ActiveLock, staleMs: number): Promise<void> {
	if (entry.released) return;
	try {
		const info = await stat(entry.lockPath);
		if (entry.released) return;
		if (info.mtimeMs !== entry.mtimeMs || entry.lastUpdate + staleMs < Date.now()) {
			markCompromised(entry, codedError(`Lock file was modified or expired: ${entry.lockPath}`, "ECOMPROMISED"));
			return;
		}
		const now = new Date();
		await utimes(entry.lockPath, now, now);
		const updated = await stat(entry.lockPath);
		if (entry.released) return;
		entry.mtimeMs = updated.mtimeMs;
		entry.lastUpdate = Date.now();
		scheduleHeartbeat(entry, staleMs);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT" || entry.lastUpdate + staleMs < Date.now()) {
			markCompromised(entry, codedError(`Lock file was lost: ${entry.lockPath}`, "ECOMPROMISED", error));
			return;
		}
		scheduleHeartbeat(entry, staleMs);
	}
}

function retryDelay(options: FileLockOptions): number {
	const minDelay = options.retryDelayMs ?? 10;
	const maxDelay = options.maxRetryDelayMs ?? minDelay;
	if (!options.randomizeRetry || maxDelay <= minDelay) return minDelay;
	return Math.floor(minDelay + Math.random() * (maxDelay - minDelay));
}

async function tryAcquireOnce(lockPath: string, staleMs: number): Promise<boolean> {
	let recoveredStale = false;
	let retriedMissing = false;
	while (true) {
		try {
			await mkdir(lockPath);
			return true;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		}
		let info: Awaited<ReturnType<typeof stat>>;
		try {
			info = await stat(lockPath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT" && !retriedMissing) {
				retriedMissing = true;
				continue;
			}
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
			throw error;
		}
		if (info.mtimeMs >= Date.now() - staleMs || recoveredStale) return false;
		recoveredStale = true;
		await rmdir(lockPath).catch((error) => {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		});
	}
}

/** Returns true when a lock directory exists and is newer than `staleMs`. */
export async function isFileLockHeld(lockPath: string, staleMs = DEFAULT_FILE_LOCK_STALE_MS): Promise<boolean> {
	const effectiveStaleMs = clampStaleMs(staleMs);
	try {
		return (await stat(lockPath)).mtimeMs >= Date.now() - effectiveStaleMs;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
		throw error;
	}
}

/** Acquire an exclusive directory lock without installing any global signal handlers. */
export async function acquireFileLock(lockPath: string, options: FileLockOptions = {}): Promise<() => Promise<void>> {
	const canonicalLockPath = resolve(lockPath);
	const staleMs = clampStaleMs(options.staleMs);
	const retries = Math.max(options.retries ?? 0, 0);

	if (options.requireTarget !== undefined) {
		await stat(options.requireTarget);
	}
	await mkdir(dirname(canonicalLockPath), { recursive: true });

	for (let attempt = 0; attempt <= retries; attempt++) {
		if (await tryAcquireOnce(canonicalLockPath, staleMs)) {
			let info: Awaited<ReturnType<typeof stat>>;
			try {
				info = await stat(canonicalLockPath);
			} catch (error) {
				await rmdir(canonicalLockPath).catch(() => {});
				throw error;
			}
			const entry: ActiveLock = {
				lockPath: canonicalLockPath,
				mtimeMs: info.mtimeMs,
				lastUpdate: Date.now(),
				released: false,
				timer: null,
				compromisedError: null,
				onCompromised: options.onCompromised,
			};
			trackLock(entry);
			scheduleHeartbeat(entry, staleMs);

			return async () => {
				if (entry.compromisedError) throw entry.compromisedError;
				if (entry.released) return;
				entry.released = true;
				if (entry.timer) {
					clearTimeout(entry.timer);
					entry.timer = null;
				}
				untrackLock(entry);
				await rmdir(entry.lockPath).catch((error) => {
					if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
				});
			};
		}
		if (attempt < retries) {
			await Bun.sleep(retryDelay(options));
		}
	}

	throw codedError(`Lock file is already held: ${canonicalLockPath}`, "ELOCKED");
}

export async function withFileLock<T>(lockPath: string, options: FileLockOptions, fn: () => Promise<T>): Promise<T> {
	const release = await acquireFileLock(lockPath, options);
	try {
		const result = await fn();
		await release();
		return result;
	} catch (error) {
		try {
			await release();
		} catch {
			// Preserve the original operation error if lock cleanup also fails.
		}
		throw error;
	}
}

export async function withOrderedLocks<T, K>(
	items: readonly K[],
	lockItem: (item: K, next: () => Promise<T>) => Promise<T>,
	fn: () => Promise<T>,
): Promise<T> {
	const acquire = (index: number): Promise<T> => {
		const item = items[index];
		if (item === undefined) return fn();
		return lockItem(item, () => acquire(index + 1));
	};
	return acquire(0);
}
