import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rmdir, utimes } from "node:fs/promises";
import { join } from "node:path";
import {
	acquireFileLock,
	assertActiveLocksHeld,
	isFileLockHeld,
	withFileLock,
	withOrderedLocks,
} from "../utils/file-lock.ts";
import { createUniqueTestDir, safeCleanup } from "./test-utils.ts";

describe("file-lock", () => {
	let testDir: string;

	beforeEach(async () => {
		testDir = createUniqueTestDir("file-lock");
		await mkdir(testDir, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(testDir);
	});

	it("does not install signal listeners when importing stable-read, file-lock, or FileSystem", async () => {
		const script = `
const count = () => ["SIGTERM", "SIGINT", "SIGHUP"].map((name) => process.listenerCount(name));
const before = count();
await import("./src/file-system/stable-read.ts");
await import("./src/utils/file-lock.ts");
await import("./src/file-system/operations.ts");
console.log(JSON.stringify({ before, after: count() }));
`;
		const proc = Bun.spawn(["bun", "-e", script], { stdout: "pipe", stderr: "pipe" });
		const [exitCode, stdout, stderr] = await Promise.all([
			proc.exited,
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
		]);
		expect(exitCode, stderr).toBe(0);
		expect(JSON.parse(stdout)).toEqual({ before: [0, 0, 0], after: [0, 0, 0] });
	});

	it("tracks only a lazy exit listener while a lock is held and leaves signal counts at zero", async () => {
		const lockPath = join(testDir, "held.lock");
		const exitBefore = process.listenerCount("exit");
		const signalsBefore = [
			process.listenerCount("SIGTERM"),
			process.listenerCount("SIGINT"),
			process.listenerCount("SIGHUP"),
		];

		const release = await acquireFileLock(lockPath);
		expect(await isFileLockHeld(lockPath)).toBe(true);
		expect(process.listenerCount("exit")).toBe(exitBefore + 1);
		expect([
			process.listenerCount("SIGTERM"),
			process.listenerCount("SIGINT"),
			process.listenerCount("SIGHUP"),
		]).toEqual(signalsBefore);

		await release();
		expect(await isFileLockHeld(lockPath)).toBe(false);
		expect(process.listenerCount("exit")).toBe(exitBefore);
	});

	it("rejects contention with ELOCKED, retries until released, and recovers stale locks", async () => {
		const lockPath = join(testDir, "contended.lock");
		const release = await acquireFileLock(lockPath);

		await expect(acquireFileLock(lockPath, { retries: 0 })).rejects.toMatchObject({ code: "ELOCKED" });

		const releaseTimer = setTimeout(() => void release(), 40);
		try {
			const result = await withFileLock(lockPath, { retries: 20, retryDelayMs: 10 }, async () => "acquired");
			expect(result).toBe("acquired");
		} finally {
			clearTimeout(releaseTimer);
		}

		// Simulate a crashed holder whose lock directory is older than staleMs.
		await mkdir(lockPath);
		const staleTime = new Date(Date.now() - 5_000);
		await utimes(lockPath, staleTime, staleTime);
		expect(await isFileLockHeld(lockPath, 2_000)).toBe(false);

		const recovered = await acquireFileLock(lockPath, { staleMs: 2_000 });
		await recovered();
	});

	it("fails with ENOENT when requireTarget does not exist and reports ECOMPROMISED when removed externally", async () => {
		const missingTarget = join(testDir, "missing.md");
		await expect(acquireFileLock(join(testDir, "target.lock"), { requireTarget: missingTarget })).rejects.toMatchObject(
			{
				code: "ENOENT",
			},
		);

		const lockPath = join(testDir, "compromised.lock");
		let compromisedError: Error | undefined;
		const release = await acquireFileLock(lockPath, {
			staleMs: 2_000,
			onCompromised: (error) => {
				compromisedError = error;
			},
		});
		await rmdir(lockPath);
		await Bun.sleep(1_250);
		expect(compromisedError).toMatchObject({ code: "ECOMPROMISED" });
		await expect(release()).rejects.toMatchObject({ code: "ECOMPROMISED" });
	});

	it("acquires ordered locks in sequence and releases in reverse order on success and failure", async () => {
		const events: string[] = [];
		const lockItem = async (item: string, next: () => Promise<string>) => {
			events.push(`acquire:${item}`);
			try {
				return await next();
			} finally {
				events.push(`release:${item}`);
			}
		};

		const value = await withOrderedLocks(["a", "b", "c"], lockItem, async () => {
			events.push("body");
			return "ok";
		});
		expect(value).toBe("ok");
		expect(events).toEqual(["acquire:a", "acquire:b", "acquire:c", "body", "release:c", "release:b", "release:a"]);

		events.length = 0;
		await expect(
			withOrderedLocks(["x", "y"], lockItem, async () => {
				events.push("boom");
				throw new Error("boom");
			}),
		).rejects.toThrow("boom");
		expect(events).toEqual(["acquire:x", "acquire:y", "boom", "release:y", "release:x"]);
	});

	it("fails fast from withFileLock and throws from assertActiveLocksHeld when a lock is compromised", async () => {
		const outerLock = join(testDir, "outer.lock");
		const innerLock = join(testDir, "inner.lock");
		let finishPending: (() => void) | undefined;
		const pending = new Promise<void>((resolve) => {
			finishPending = resolve;
		});
		let guardedError: unknown;

		const run = withFileLock(outerLock, { staleMs: 2_000 }, async () => {
			assertActiveLocksHeld();
			await withFileLock(innerLock, { staleMs: 2_000 }, async () => {
				assertActiveLocksHeld();
			});
			await rmdir(outerLock);
			await pending;
			try {
				assertActiveLocksHeld();
			} catch (error) {
				guardedError = error;
				throw error;
			}
		});

		const started = Date.now();
		await expect(run).rejects.toMatchObject({ code: "ECOMPROMISED" });
		expect(Date.now() - started).toBeLessThan(3_000);

		finishPending?.();
		await Bun.sleep(20);
		expect(guardedError).toMatchObject({ code: "ECOMPROMISED" });
	});
});
