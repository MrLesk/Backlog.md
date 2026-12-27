import { relative, sep } from "node:path";
import { DEFAULT_DIRECTORIES } from "../constants/index.ts";
import type { GitBranchTip, GitOperations } from "../git/operations.ts";
import { GitRecordReader, type RecordFile, RecordLocations } from "../git/record-reader.ts";
import { parseTaskSummary } from "../markdown/parser.ts";
import type { BacklogConfig, SourceDependency, Task } from "../types/index.ts";
import { extractAnyPrefix } from "../utils/prefix-config.ts";
import { canonicalTaskId, extractTaskIdFromFilename, normalizeTaskIdentity, taskIdsEqual } from "../utils/task-path.ts";
import { taskHistory } from "./task-fields.ts";
import type { TaskDirectoryType, TaskIdentityRecord } from "./task-identity-index.ts";

export interface BranchTaskStateEntry extends Omit<TaskIdentityRecord, "workingCopy"> {
	/** The immutable blob was read but could not be parsed as a task. */
	unreadable?: boolean;
}

export interface BranchTaskLoadResult {
	entries: BranchTaskStateEntry[];
	/** False when at least one branch index or selected task payload could not be read. */
	complete: boolean;
}

function extractConfiguredTaskId(filePath: string, prefix: string): string | null {
	const filename = filePath.slice(filePath.lastIndexOf("/") + 1);
	const taskId = extractTaskIdFromFilename(filename);
	const taskPrefix = taskId ? extractAnyPrefix(taskId) : null;
	return taskPrefix?.toLowerCase() === prefix.toLowerCase() ? taskId : null;
}

const STATE_DIRECTORIES: Array<{ path: string; type: TaskDirectoryType }> = [
	{ path: "tasks", type: "task" },
	{ path: DEFAULT_DIRECTORIES.COMPLETED, type: "archived" },
	{ path: DEFAULT_DIRECTORIES.ARCHIVE_TASKS, type: "archived" },
];

function getTaskTypeFromPath(path: string, backlogDir: string): TaskDirectoryType | null {
	const normalized = path.startsWith(`${backlogDir}/`) ? path.slice(backlogDir.length + 1) : path;

	for (const { path: dir, type } of STATE_DIRECTORIES) {
		if (normalized.startsWith(`${dir}/`)) {
			return type;
		}
	}

	return null;
}

export function parseTaskFile(file: RecordFile, backlogDir: string, prefix: string): Task | undefined {
	const type = getTaskTypeFromPath(file.path, backlogDir);
	if (!file.content || !type || !extractConfiguredTaskId(file.path, prefix)) return;
	const task = parseTaskSummary(file.content);
	if (!task.id || !task.title) return;
	return { ...normalizeTaskIdentity(task), source: type === "archived" ? "archived" : "local-branch" };
}

/**
 * Get the appropriate loading message based on remote operations configuration
 */
export function getTaskLoadingMessage(config: BacklogConfig | null): string {
	return config?.remoteOperations === false
		? "Loading tasks from local branches..."
		: "Loading tasks from local and remote branches...";
}

export function taskFolders(backlogDir: string): string[] {
	return STATE_DIRECTORIES.map(({ path }) => `${backlogDir}/${path}`);
}

/**
 * Accepts the files on other branches that can be copies of one task.
 *
 * A file name is not enough to tell. A person can rename a file by hand, and then its name has another ID than the task
 * inside it. But a file of another task in this checkout belongs to that task on every branch, so it is never a copy.
 */
export function canBeCopyOf(taskId: string, tasksHere: Task[], projectRoot: string): (path: string) => boolean {
	const otherTasks = new Set<string>();
	for (const { id, filePath } of tasksHere) {
		if (filePath && !taskIdsEqual(id, taskId)) otherTasks.add(relative(projectRoot, filePath).split(sep).join("/"));
	}
	return (path) => !otherTasks.has(path);
}

/** Only branch deltas reach the identity index. Unchanged ancestors cannot restore a deleted task. */
export class BranchTaskLoader {
	private readonly records: GitRecordReader;
	private parsed = new Map<string, Task | null>();

	/** With `covers`, the loader reads just the files that it accepts. */
	constructor(git: GitOperations, covers?: (path: string) => boolean) {
		this.records = new GitRecordReader(git, covers);
	}

	clear(): void {
		this.records.clear();
		this.parsed.clear();
	}

	private parse(file: RecordFile): Task | undefined {
		if (!file.content) return;
		if (!this.parsed.has(file.key)) {
			try {
				const task = parseTaskSummary(file.content);
				this.parsed.set(file.key, task.id && task.title ? normalizeTaskIdentity(task) : null);
			} catch {
				this.parsed.set(file.key, null);
			}
		}
		return this.parsed.get(file.key) ?? undefined;
	}

	async load(
		tips: readonly GitBranchTip[],
		userConfig: BacklogConfig | null,
		backlogDir: string = DEFAULT_DIRECTORIES.BACKLOG,
		onProgress?: (message: string) => void,
	): Promise<BranchTaskLoadResult> {
		const prefix = userConfig?.prefixes?.task ?? "task";
		const entries: BranchTaskStateEntry[] = [];

		const keep = new Set<string>();
		const { deltas, steps, head, headPaths, complete } = await this.records.read(tips, taskFolders(backlogDir));
		const locations = new RecordLocations();
		for (const path of headPaths) {
			const id = extractConfiguredTaskId(path, prefix);
			if (id) locations.add(canonicalTaskId(id), path);
		}
		const read = (file: RecordFile) => {
			keep.add(file.key);
			return this.parse(file);
		};
		const history = taskHistory(steps, (file) => {
			const task = read(file);
			if (task) locations.add(canonicalTaskId(task.id), file.path);
			return task;
		});
		const inherited = await this.records.includeInherited(
			deltas,
			locations,
			(file) => {
				const id = read(file)?.id;
				return id ? canonicalTaskId(id) : undefined;
			},
			(file) => read(file)?.dependencies?.map((id) => canonicalTaskId(id)) ?? [],
		);
		if (deltas.length) onProgress?.(`Reading changes from ${deltas.length} branches...`);
		for (const delta of deltas) {
			const { tip, before, files } = delta;
			const dependencies = new Map<string, SourceDependency | null>();
			for (const file of [...files.values(), ...(inherited.get(delta) ?? [])]) {
				const dependency = read(file);
				const type = getTaskTypeFromPath(file.path, backlogDir);
				if (!dependency || !type) continue;
				const { id, status } = dependency;
				const key = canonicalTaskId(id);
				dependencies.set(key, dependencies.has(key) ? null : { id, status, archived: type === "archived" });
			}
			const remote = tip.ref?.startsWith("refs/remotes/");
			const branch = remote ? tip.name.replace(/^origin\//, "") : tip.name;
			const baselines = new Map<string, Task>();
			for (const file of before.values()) {
				const previous = read(file);
				if (previous) baselines.set(canonicalTaskId(previous.id), previous);
			}
			for (const file of files.values()) {
				const { path } = file;
				const id = extractConfiguredTaskId(path, prefix);
				const type = getTaskTypeFromPath(path, backlogDir);
				if (!id || !type) continue;
				if (file.content === undefined && !file.key.includes(":")) continue;
				const parsed = read(file);
				const key = canonicalTaskId(parsed?.id ?? id);
				const baseline = baselines.get(key);

				const lastModified = new Date(file.mtime ?? tip.timestamp ?? 0);
				const source = {
					path,
					branch: tip.name,
					commit: tip.commit,
					worktree: tip.worktree,
					fileRevision: parsed?.fileRevision,
				};
				const task: Task | undefined = parsed && {
					...parsed,
					branch,
					lastModified,
					source: remote ? "remote" : "local-branch",
					fieldSources: { content: source },
					sourceDependencies: parsed.dependencies?.length
						? Object.fromEntries(
								parsed.dependencies.map((id) => {
									const key = canonicalTaskId(id);
									return [key, dependencies.get(key) ?? null];
								}),
							)
						: undefined,
				};
				entries.push({
					id: parsed?.id ?? id,
					type,
					path,
					branch: tip.name,
					lastModified,
					baseline,
					source,
					task,
					committed: history(tip.commit, key),
					head: history(head, key),
					unreadable: !task,
				});
			}
		}
		for (const key of this.parsed.keys()) if (!keep.has(key)) this.parsed.delete(key);
		return { entries, complete };
	}
}
