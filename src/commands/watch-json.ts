import { type FSWatcher, readdirSync, statSync, watch } from "node:fs";
import { join } from "node:path";
import type { Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { Core } from "../core/backlog.ts";
import { mapWorkspaceProjects } from "../file-system/workspace.ts";
import { BranchWatch } from "../git/branch-watch.ts";
import { backgroundRefresh } from "../git/refresh.ts";

// The process that started this one: the parent, and also the launcher's parent when the npm launcher is the parent.
// Captured when the CLI loads, before parsing and project lookup, so a starter that exits during setup still counts.
const parent = process.ppid;
const [launcher, launcherParent] = (process.env.BACKLOG_LAUNCHER ?? "").split(":").map(Number);
const starters = launcher === parent ? [parent, launcherParent] : [parent];

/** POSIX reparents orphans; Windows does not, so the PIDs are probed as well. */
function starterExited(): boolean {
	return process.ppid !== parent || !starters.every(isRunning);
}

/** Only a process that no longer exists counts as ended; unknown PIDs and other errors never end the watch. */
function isRunning(pid: number | undefined): boolean {
	if (!pid || pid < 1) return true;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code !== "ESRCH";
	}
}

/**
 * Sizes and change times of what the read loads: the given files, and the entries of the given
 * directories one level deep, following symlinks like the loaders. This stat pass is far cheaper
 * than a full read and repairs missed notifications. The ctime also moves when a copy keeps the mtime.
 */
export function filesSignature(inputs: string[]): string {
	const describe = (path: string, name: string) => {
		try {
			const stats = statSync(path);
			return `${name}\0${stats.size}\0${stats.mtimeMs}\0${stats.ctimeMs}`;
		} catch {
			// Missing, dangling or looping entries count by name only.
			return name;
		}
	};
	return inputs
		.flatMap((input) => {
			try {
				return [
					input,
					...readdirSync(input)
						.sort()
						.map((name) => describe(join(input, name), name)),
				];
			} catch {
				// A file, or a directory that does not exist yet.
				return [describe(input, input)];
			}
		})
		.join("\n");
}

interface WatchInputs {
	directories: string[];
	inputs: string[];
	fingerprint?: string;
}

export async function watchTaskLists(
	roots: () => Promise<string[]>,
	read: () => Promise<string | undefined>,
): Promise<void> {
	const projects = new Map<string, { core: Core; observer: BranchWatch }>();
	try {
		await backgroundRefresh.run(true, () =>
			watchJson(async () => {
				const paths = new Set(await roots());
				for (const [path, project] of projects)
					if (!paths.has(path)) {
						project.observer.close();
						projects.delete(path);
					}
				return mapWorkspaceProjects([...paths], async (root) => {
					const project = projects.get(root) ?? { core: new Core(root), observer: new BranchWatch() };
					projects.set(root, project);
					project.core.fs.invalidateConfigCache();
					return project.core.getTaskWatchInputs(project.observer);
				});
			}, read),
		);
	} finally {
		for (const project of projects.values()) project.observer.close();
	}
}

/** Stream the canonical read's bytes. Re-discover projects and branches on each
 * poll. Notifications wake the loop early, and never queue additional reads. */
export async function watchJson(
	discover: () => Promise<WatchInputs[]>,
	read: () => Promise<string | undefined>,
	output: Writable = process.stdout,
): Promise<void> {
	const controller = new AbortController();
	const { signal } = controller;
	const watchers = new Map<string, FSWatcher>();
	let seen: string | undefined;
	let failure: Error | undefined;
	let pending = true;
	let wake: (() => void) | undefined;
	let previous: string | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;

	const refresh = () => {
		pending = true;
		wake?.();
	};
	const stop = () => {
		if (signal.aborted) return;
		controller.abort();
		if (output.writableLength && !output.destroyed) output.destroy();
		wake?.();
	};
	const fail = (error: Error) => {
		failure = error;
		stop();
	};
	const onOutputError = (error: NodeJS.ErrnoException) => {
		if (error.code === "EPIPE") stop();
		else fail(error);
	};
	const onInterrupt = () => {
		process.exitCode = 130;
		stop();
	};
	const onTerminate = () => {
		process.exitCode = 143;
		stop();
	};

	// Await each write, including slow pipes. There is only one write and one pending refresh,
	// never a queue of snapshots. Aborting also releases a write blocked on an unread pipe.
	const write = (value: string) =>
		new Promise<void>((resolve, reject) => {
			const onAbort = () => resolve();
			signal.addEventListener("abort", onAbort, { once: true });
			output.write(value, (error) => {
				signal.removeEventListener("abort", onAbort);
				if (error) {
					onOutputError(error);
					if (failure) reject(failure);
					else resolve();
				} else resolve();
			});
		});

	process.on("SIGINT", onInterrupt);
	process.on("SIGTERM", onTerminate);
	output.on("error", onOutputError);
	output.on("close", stop);
	try {
		// Check the starter even when a write blocks on an unread pipe.
		timer = setInterval(() => {
			if (starterExited()) onTerminate();
			else wake?.();
		}, 1000);
		while (!signal.aborted) {
			if (!pending) {
				await new Promise<void>((resolve) => {
					wake = resolve;
				});
				wake = undefined;
				if (signal.aborted) break;
				if (pending) await delay(50, undefined, { signal });
			}
			const notified = pending;
			pending = false;
			const sources = await discover();
			if (signal.aborted) break;
			// Bind before reading. A new task during a slow initial scan schedules another pass.
			const directories = new Set(sources.flatMap((source) => source.directories));
			for (const [directory, watcher] of watchers) {
				if (!directories.has(directory)) {
					watcher.close();
					watchers.delete(directory);
				}
			}
			for (const directory of directories) {
				if (watchers.has(directory)) continue;
				try {
					const watcher = watch(directory, refresh);
					watcher.on("error", fail);
					watchers.set(directory, watcher);
				} catch (error) {
					// A project need not have tasks, archives or milestones yet.
					if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
				}
			}
			const signature = JSON.stringify(sources.map(({ inputs, fingerprint }) => [filesSignature(inputs), fingerprint]));
			if (!notified && seen === signature) continue;
			seen = signature;
			const value = await read();
			// The CLI already explained validation failures on stderr. Never emit an empty
			// replacement when no successful JSON response was produced.
			if (value === undefined || signal.aborted) break;
			if (value !== previous) {
				await write(value);
				previous = value;
			}
			if (pending) await delay(50, undefined, { signal });
		}
	} catch (error) {
		if (!signal.aborted) throw error;
	} finally {
		if (timer) clearInterval(timer);
		for (const watcher of watchers.values()) watcher.close();
		process.off("SIGINT", onInterrupt);
		process.off("SIGTERM", onTerminate);
		output.off("close", stop);
		// Destroyed streams can emit their final error before close. Keep the handler
		// until then, including when cancellation interrupted a blocked write.
		if (output.destroyed && !output.closed) {
			output.once("close", () => output.off("error", onOutputError));
		} else {
			output.off("error", onOutputError);
		}
	}
	if (failure) throw failure;
}
