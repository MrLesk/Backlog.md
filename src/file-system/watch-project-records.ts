import { type Stats, unwatchFile, watch, watchFile } from "node:fs";
import { join } from "node:path";
import { DEFAULT_DIRECTORIES } from "../constants/index.ts";
import { watchConfigFile } from "../utils/config-watcher.ts";
import type { FileSystem } from "./operations.ts";

const recordDirectories = new Set<string>([
	DEFAULT_DIRECTORIES.TASKS,
	DEFAULT_DIRECTORIES.DRAFTS,
	DEFAULT_DIRECTORIES.DOCS,
	DEFAULT_DIRECTORIES.DECISIONS,
	DEFAULT_DIRECTORIES.MILESTONES,
]);

/** Watch only existing data directories. A root-level config can name a Backlog folder that has never been created. */
function watchRecords(
	root: string,
	directories: ReadonlySet<string>,
	changed: () => void,
	onError: (error: Error) => void,
): () => void {
	let bindings = new AbortController();

	function bind() {
		bindings.abort();
		bindings = new AbortController();
		const { signal } = bindings;
		function watchExisting(path: string, recursive: boolean, callback: (event: string, name: string | null) => void) {
			try {
				watch(path, { recursive, persistent: false, signal }, (event, name) => {
					if (!signal.aborted) callback(event, name);
				}).on("error", (error) => {
					if (!signal.aborted) onError(error);
				});
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			}
		}
		watchExisting(root, false, (event, name) => {
			if (name && !directories.has(name)) return;
			changed();
			if (event === "rename") rebind();
		});
		for (const dir of directories) watchExisting(join(root, dir), dir === DEFAULT_DIRECTORIES.DOCS, changed);
	}

	function rebind() {
		try {
			bind();
		} catch (error) {
			onError(error as Error);
		}
	}

	// Observe just this path while it is absent, and reattach if the directory is replaced.
	function rootChanged(current: Stats, previous: Stats) {
		if (bindings.signal.aborted) return;
		if (
			current.isDirectory() === previous.isDirectory() &&
			current.dev === previous.dev &&
			current.ino === previous.ino
		)
			return;
		changed();
		rebind();
	}

	try {
		bind();
		watchFile(root, { persistent: false, interval: 500 }, rootChanged);
	} catch (error) {
		bindings.abort();
		throw error;
	}
	return () => {
		bindings.abort();
		unwatchFile(root, rootChanged);
	};
}

/** Notify readers when project records or their configuration change without initializing storage, search or indexes. */
export function watchProjectRecords(
	filesystem: FileSystem,
	onChange: (change: "records" | "config") => void,
	onError: (error: Error) => void,
): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const changed = () => {
		clearTimeout(timer);
		timer = setTimeout(() => onChange("records"), 75);
	};
	let root = filesystem.backlogDir;
	let stopRecords: () => void;
	const config = watchConfigFile(filesystem, {
		onConfigChanged() {
			if (root !== filesystem.backlogDir) {
				stopRecords();
				root = filesystem.backlogDir;
				try {
					stopRecords = watchRecords(root, recordDirectories, changed, onError);
				} catch (error) {
					onError(error as Error);
					return;
				}
			}
			onChange("config");
		},
	});
	try {
		stopRecords = watchRecords(root, recordDirectories, changed, onError);
	} catch (error) {
		config.stop();
		throw error;
	}
	return () => {
		config.stop();
		stopRecords();
		clearTimeout(timer);
	};
}

/** Workspace records may live outside a Git project and the configured storage may not exist yet. */
export function watchWorkspaceRecordFiles(
	filesystem: FileSystem,
	manifest: string,
	changed: () => void,
	rebind: () => void,
): () => void {
	const stop = watchRecords(
		filesystem.backlogDir,
		new Set([DEFAULT_DIRECTORIES.DOCS, DEFAULT_DIRECTORIES.DECISIONS]),
		changed,
		rebind,
	);
	watchFile(manifest, { persistent: false, interval: 500 }, rebind);
	return () => {
		stop();
		unwatchFile(manifest, rebind);
	};
}
