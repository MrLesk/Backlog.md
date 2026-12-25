import { isAbsolute, relative } from "node:path";
import { DEFAULT_DIRECTORIES } from "../constants/index.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import type { RecordSource, Task } from "../types/index.ts";
import { canonicalTaskId, extractTaskIdFromFilename, taskIdsEqual } from "../utils/task-path.ts";
import { sortByTaskId } from "../utils/task-sorting.ts";
import { creationSecond, parseStoredUtcDate } from "../utils/utc-timestamp.ts";
import { resolveTaskFields, type TaskVersion } from "./task-fields.ts";

export type TaskDirectoryType = "task" | "draft" | "archived";

export interface TaskIdentityRecord {
	id: string;
	type: TaskDirectoryType;
	branch: string;
	path: string;
	lastModified: Date;
	task?: Task;
	workingCopy?: boolean;
	baseline?: Task;
	source?: RecordSource;
	committed?: TaskVersion;
	head?: TaskVersion;
}

interface TaskIdentityPathContext {
	repositoryRoot: string | null;
	projectRoot: string;
	backlogDirectory: string;
}

interface TaskIdentity {
	path: string;
	records: TaskIdentityRecord[];
}

interface TaskIdentityGroup {
	id: string;
	identities: Map<string, TaskIdentity>;
}

export type TaskIdentityResolution =
	{ status: "found"; task: Task } | { status: "ambiguous"; candidates: string[] } | { status: "not-found" };

/**
 * A mutation can also land on a task that exists only in the archive, which is read-only. That
 * outcome carries the ID alone, so no caller can take it for a task it may write.
 */
export type TaskMutationResolution = TaskIdentityResolution | { status: "archived"; taskId: string };

function toPosixPath(path: string): string {
	return path.replaceAll("\\", "/").replace(/^\.\//, "");
}

function joinPosix(...parts: string[]): string {
	return parts
		.map((part) => toPosixPath(part).replace(/^\/+|\/+$/g, ""))
		.filter(Boolean)
		.join("/");
}

/** Compare filenames across branches without treating ID padding or an archive move as a new task. */
export function normalizeTaskIdentityPath(path: string, backlogDirectory: string, taskId: string): string {
	const filename = taskFilename(path);
	const separator = filename.indexOf(" - ");
	let normalizedPath = path;
	if (separator >= 0 && filenameHasId(path, taskId)) {
		const directory = path.slice(0, path.length - filename.length);
		normalizedPath = `${directory}${canonicalTaskId(taskId).toLowerCase()}${filename.slice(separator)}`;
	}
	for (const offBoardDir of [DEFAULT_DIRECTORIES.ARCHIVE_TASKS, DEFAULT_DIRECTORIES.COMPLETED]) {
		const prefix = `${backlogDirectory}/${offBoardDir}/`;
		if (normalizedPath.startsWith(prefix)) {
			return `${backlogDirectory}/tasks/${normalizedPath.slice(prefix.length)}`;
		}
	}
	return normalizedPath;
}

function normalizeRecordPath(record: TaskIdentityRecord, context: TaskIdentityPathContext): string {
	const repositoryRoot = context.repositoryRoot ?? context.projectRoot;
	const projectPrefix = context.repositoryRoot
		? toPosixPath(relative(context.repositoryRoot, context.projectRoot))
		: "";
	let path = record.path;

	if (isAbsolute(path)) {
		const worktreePrefix = "worktree:";
		const sourceRoot = record.branch.startsWith(worktreePrefix)
			? record.branch.slice(worktreePrefix.length)
			: repositoryRoot;
		path = relative(sourceRoot, path);
	}

	path = toPosixPath(path);
	const repositoryBacklogDirectory = joinPosix(projectPrefix, context.backlogDirectory);
	const projectBacklogDirectory = toPosixPath(context.backlogDirectory);
	if (
		projectPrefix &&
		(path === projectBacklogDirectory || path.startsWith(`${projectBacklogDirectory}/`)) &&
		!(path === repositoryBacklogDirectory || path.startsWith(`${repositoryBacklogDirectory}/`))
	) {
		path = joinPosix(projectPrefix, path);
	}

	return normalizeTaskIdentityPath(path, repositoryBacklogDirectory, record.id);
}

function recordKey(record: TaskIdentityRecord): string {
	return `${record.branch}\0${toPosixPath(record.path)}\0${record.id}\0${record.task?.title ?? ""}`;
}

function stateRank(type: TaskDirectoryType): number {
	switch (type) {
		case "task":
			return 2;
		case "archived":
			return 1;
		case "draft":
			return 0;
	}
}

function selectLifecycleRecord(records: TaskIdentityRecord[]): TaskIdentityRecord | undefined {
	if (records.length === 1) return records[0];
	const workingTasks = records.filter((record) => record.workingCopy && record.type === "task");
	if (workingTasks.length > 0) {
		return [...workingTasks].sort((left, right) => recordKey(left).localeCompare(recordKey(right)))[0];
	}
	const workingArchived = records.filter((record) => record.workingCopy && record.type === "archived");
	if (workingArchived.length > 0) {
		return [...workingArchived].sort((left, right) => recordKey(left).localeCompare(recordKey(right)))[0];
	}

	return [...records].sort((left, right) => {
		const timeDifference = right.lastModified.getTime() - left.lastModified.getTime();
		if (timeDifference !== 0) return timeDifference;
		const rankDifference = stateRank(right.type) - stateRank(left.type);
		if (rankDifference !== 0) return rankDifference;
		return recordKey(left).localeCompare(recordKey(right));
	})[0];
}

/** Records that hold their task ID: tasks on the board and archived tasks. A draft holds none. */
function liveRecords(identity: TaskIdentity): TaskIdentityRecord[] {
	return identity.records.filter((record) => record.type === "task" || record.type === "archived");
}

function taskFilename(path: string): string {
	return toPosixPath(path).split("/").at(-1) ?? path;
}

function filenameHasId(path: string, taskId: string): boolean {
	const filenameId = extractTaskIdFromFilename(taskFilename(path));
	return filenameId !== null && taskIdsEqual(filenameId, taskId);
}

function filenameTitle(path: string): string {
	const filename = taskFilename(path);
	const separator = filename.indexOf(" - ");
	return separator === -1 ? filename : filename.slice(separator + 3);
}

function taskCreationSecond(record: TaskIdentityRecord): number | undefined {
	if (!record.task || !taskIdsEqual(record.task.id, record.id) || !filenameHasId(record.path, record.id))
		return undefined;
	return creationSecond(record.task.createdDate);
}

function duplicatePathsInOneBranch(records: TaskIdentityRecord[]): Set<string> {
	if (records.length < 2) return new Set();
	const pathsByBranch = new Map<string, Set<string>>();
	for (const record of records) {
		const branch = record.workingCopy ? "working-copy" : `branch:${record.branch}`;
		const paths = pathsByBranch.get(branch) ?? new Set<string>();
		paths.add(toPosixPath(record.path));
		pathsByBranch.set(branch, paths);
	}
	return new Set([...pathsByBranch.values()].filter((paths) => paths.size > 1).flatMap((paths) => [...paths]));
}

/** A creation time links copies with different filenames. Other records keep their path identity. */
function mergeRenamedIdentities(group: TaskIdentityGroup): void {
	if (group.identities.size < 2) return;
	const paths = [...group.identities.values()];
	if (new Set(paths.map((identity) => filenameTitle(identity.path))).size < 2) return;
	const bySecond = new Map<number, { paths: Set<string>; records: TaskIdentityRecord[] }>();
	for (const identity of paths) {
		for (const record of liveRecords(identity)) {
			const second = taskCreationSecond(record);
			if (second === undefined) continue;
			const copies = bySecond.get(second) ?? { paths: new Set<string>(), records: [] };
			copies.paths.add(identity.path);
			copies.records.push(record);
			bySecond.set(second, copies);
		}
	}
	const matched = new Set<TaskIdentityRecord>();
	for (const [second, copies] of bySecond) {
		if (copies.paths.size < 2 || new Set([...copies.paths].map(filenameTitle)).size < 2) continue;
		if (duplicatePathsInOneBranch(copies.records).size > 0) continue;
		const [path] = [...copies.paths].sort();
		if (!path) continue;
		group.identities.set(`created\0${second}`, { path, records: copies.records });
		for (const record of copies.records) matched.add(record);
	}
	if (matched.size === 0) return;
	for (const identity of paths) {
		identity.records = identity.records.filter((record) => !matched.has(record));
		if (identity.records.length === 0) group.identities.delete(identity.path);
	}
}

function createdInSameSecond(records: TaskIdentityRecord[]): boolean {
	const seconds = new Set(records.map(taskCreationSecond));
	return seconds.size === 1 && !seconds.has(undefined);
}

/** Independent additions can use the same ID and path. Copies are one task when all were created in the same second,
 * even if a squash merge or an amended commit also edited the file. Otherwise link them only if they share a revision. */
function separateIndependentAdditions(group: TaskIdentityGroup): void {
	for (const [path, identity] of group.identities) {
		const records = liveRecords(identity);
		if (records.length < 2 || !records.some((row) => row.source && !row.baseline)) continue;
		if (createdInSameSecond(records)) continue;
		const local = records.find((row) => row.workingCopy);
		const headOrigin = records.find((row) => row.head?.introduced)?.head?.introduced;
		// A legacy local archive may predate any tracked copy. Without proof of
		// two creations it still owns the lifecycle for this normalized path.
		if (
			local?.type === "archived" &&
			!headOrigin &&
			records.every((row) => taskCreationSecond(row) === taskCreationSecond(local))
		)
			continue;
		const localOrigin = headOrigin ?? local?.task?.revision;
		const origins = new Map<string, TaskIdentityRecord[]>();
		for (const record of records) {
			const sameAsLocal = local && record.task?.revision === local.task?.revision;
			const origin =
				record.workingCopy || record.baseline || sameAsLocal
					? localOrigin
					: (record.committed?.introduced ?? record.task?.revision);
			const key = origin ?? "unresolved";
			const copies = origins.get(key) ?? [];
			copies.push(record);
			origins.set(key, copies);
		}
		if (origins.size < 2) continue;
		group.identities.delete(path);
		for (const [origin, records] of origins)
			group.identities.set(`${path}\0${origin}`, { path: identity.path, records });
	}
}

export class TaskIdentityIndex {
	private readonly groups = new Map<string, TaskIdentityGroup>();
	private readonly records: TaskIdentityRecord[];

	constructor(
		records: TaskIdentityRecord[],
		private readonly context: TaskIdentityPathContext,
	) {
		this.records = records.slice();
		for (const [id, claims] of Map.groupBy(records, (record) => canonicalTaskId(record.id))) {
			// A checkout deletion takes precedence over an inherited copy.
			const onDisk = claims.some((record) => record.workingCopy);
			const group: TaskIdentityGroup = { id, identities: new Map() };
			for (const record of claims) {
				if (record.baseline && !onDisk) continue;
				// Only competing claims need path comparison across checkouts and archive folders.
				const path = claims.length === 1 ? record.path : normalizeRecordPath(record, context);
				const identity = group.identities.get(path) ?? { path, records: [] };
				identity.records.push(record);
				group.identities.set(path, identity);
			}
			if (!group.identities.size) continue;
			if (claims.length > 1) {
				mergeRenamedIdentities(group);
				separateIndependentAdditions(group);
			}
			this.groups.set(id, group);
		}
	}

	withWorkingCopyCorpus(activeTasks: Task[], archivedTasks: Task[]): TaskIdentityIndex {
		const records = this.records.filter((record) => !record.workingCopy);
		for (const task of activeTasks) {
			records.push({
				id: task.id,
				type: "task",
				branch: "local",
				path: task.filePath ?? task.id,
				lastModified:
					task.lastModified ??
					(task.updatedDate ? (parseStoredUtcDate(task.updatedDate) ?? new Date(Number.NaN)) : new Date(0)),
				task: { ...task, source: "local" },
				workingCopy: true,
			});
		}
		for (const task of archivedTasks) {
			records.push({
				id: task.id,
				type: "archived",
				branch: "local",
				path: task.filePath ?? task.id,
				lastModified:
					task.lastModified ??
					(task.updatedDate ? (parseStoredUtcDate(task.updatedDate) ?? new Date(Number.NaN)) : new Date(0)),
				task: { ...task, source: "archived" },
				workingCopy: true,
			});
		}
		return new TaskIdentityIndex(records, this.context);
	}

	withRecord(record: TaskIdentityRecord): TaskIdentityIndex {
		return new TaskIdentityIndex([...this.records, record], this.context);
	}

	private getGroups(taskId: string): TaskIdentityGroup[] {
		if (/^[a-z]+-/i.test(taskId)) {
			const match = this.groups.get(canonicalTaskId(taskId));
			return match ? [match] : [];
		}
		return [...this.groups.values()].filter((group) => taskIdsEqual(group.id, taskId));
	}

	private candidatesAcrossGroups(groups: TaskIdentityGroup[]): string[] {
		const candidates = new Set<string>();
		for (const group of groups) {
			for (const identity of group.identities.values()) {
				for (const record of liveRecords(identity)) candidates.add(record.path);
			}
		}
		return [...candidates].sort((left, right) => left.localeCompare(right));
	}

	private ambiguousCandidates(group: TaskIdentityGroup): string[] {
		const liveIdentities = [...group.identities.values()].filter((identity) => liveRecords(identity).length > 0);
		const candidates = new Set<string>();
		if (liveIdentities.length > 1) {
			for (const identity of liveIdentities) {
				for (const record of liveRecords(identity))
					candidates.add(record.source ? `${record.branch}:${record.path}` : record.path);
			}
		}
		for (const identity of liveIdentities) {
			for (const path of duplicatePathsInOneBranch(liveRecords(identity))) candidates.add(path);
		}
		return [...candidates].sort((left, right) => left.localeCompare(right));
	}

	getTasks(includeArchived = false): Task[] {
		// Task ids are hierarchical numbers, so the shared comparator decides their order here.
		// Comparing them as strings puts task-1.10 before task-1.2 for every consumer that
		// renders this corpus without re-sorting it, which is what the board's task list does.
		const groups = sortByTaskId([...this.groups.values()]);
		return this.tasksForGroups(groups, includeArchived);
	}

	private tasksForGroups(groups: TaskIdentityGroup[], includeArchived: boolean): Task[] {
		const tasks: Task[] = [];
		for (const group of groups) {
			const identities = [...group.identities.values()].sort((left, right) => left.path.localeCompare(right.path));
			for (const identity of identities) {
				const lifecycle = selectLifecycleRecord(identity.records);
				if (!lifecycle || (lifecycle.type !== "task" && lifecycle.type !== "archived")) continue;
				if (lifecycle.type === "archived" && !includeArchived) continue;
				const selected = resolveTaskFields(identity.records.filter((record) => record.type === lifecycle.type));
				if (!selected) continue;
				tasks.push(lifecycle.type === "archived" ? { ...selected, source: "archived" } : selected);
			}
		}
		return tasks;
	}

	/** The target was verified under its write lock. Replace only its local
	 * version, keeping the other sources captured for this edit. */
	afterSave(task: Task): Task {
		const group = this.groups.get(canonicalTaskId(task.id));
		if (!group) return task;
		for (const identity of group.identities.values()) {
			const local = identity.records.find((row) => row.workingCopy && row.type === "task");
			if (!local) continue;
			const sources = identity.records.filter((row) => !row.workingCopy && row.type === "task");
			if (!sources.length) return task;
			const saved = { ...local, task, lastModified: task.lastModified ?? local.lastModified };
			return taskWithDetails(resolveTaskFields([...sources, saved]) ?? task);
		}
		return task;
	}

	resolveForRead(taskId: string): TaskIdentityResolution {
		const result = this.resolveSummary(taskId);
		return result.status === "found" ? { status: "found", task: taskWithDetails(result.task) } : result;
	}

	/** Resolve identity and branch fields without interpreting the Markdown sections. */
	resolveSummary(taskId: string): TaskIdentityResolution {
		const groups = this.getGroups(taskId);
		if (groups.length === 0) return { status: "not-found" };
		if (groups.length > 1) return { status: "ambiguous", candidates: this.candidatesAcrossGroups(groups) };
		const group = groups[0] as TaskIdentityGroup;
		const candidates = this.ambiguousCandidates(group);
		if (candidates.length > 0) return { status: "ambiguous", candidates };
		const tasks = this.tasksForGroups(groups, true).filter((task) => taskIdsEqual(task.id, taskId));
		return tasks[0] ? { status: "found", task: tasks[0] } : { status: "not-found" };
	}

	/**
	 * Resolve the working-copy task a mutation targets. Only a task on the board can be changed; an
	 * ID whose only working-copy record is archived resolves as `archived` so callers can say so.
	 */
	resolveForMutation(taskId: string): TaskMutationResolution {
		const groups = this.getGroups(taskId);
		if (groups.length === 0) return { status: "not-found" };
		if (groups.length > 1) return { status: "ambiguous", candidates: this.candidatesAcrossGroups(groups) };
		const group = groups[0] as TaskIdentityGroup;
		const candidates = this.ambiguousCandidates(group);
		if (candidates.length > 0) return { status: "ambiguous", candidates };
		const workingRecords = [...group.identities.values()]
			.flatMap((identity) => identity.records)
			.filter((record) => record.workingCopy && record.task)
			.sort((left, right) => recordKey(left).localeCompare(recordKey(right)));
		const active = workingRecords.find((record) => record.type === "task")?.task;
		if (active) return { status: "found", task: { ...taskWithDetails(active), source: "local" } };
		const archived = workingRecords.find((record) => record.type === "archived")?.task;
		return archived ? { status: "archived", taskId: archived.id } : { status: "not-found" };
	}

	getFingerprint(): string {
		const entries: string[] = [];
		for (const group of this.groups.values()) {
			for (const [identityKey, identity] of group.identities) {
				for (const record of identity.records) {
					const path = normalizeRecordPath(record, this.context);
					entries.push(
						[
							record.branch,
							path,
							group.identities.size === 1 && identity.records.length === 1 ? path : identityKey,
							record.id,
							record.type,
							record.workingCopy ? "1" : "0",
						].join("\0"),
					);
				}
			}
		}
		return entries.sort((left, right) => left.localeCompare(right)).join("\n");
	}

	/**
	 * The canonical IDs more than one live identity claims, the same collision `resolveForRead`
	 * reports. A corpus built from selected records cannot re-derive this: selection keeps one record
	 * per identity and skips identities whose newest record is archived or failed to parse, so a
	 * claimant can be missing from the corpus while still contesting the ID here.
	 */
	getContestedIds(): Set<string> {
		return new Set(this.getConflictingRecords().keys());
	}

	/** Doctor shows each branch and path that claims a conflicting ID. */
	getConflictingRecords(): Map<string, TaskIdentityRecord[]> {
		const contested = new Map<string, TaskIdentityRecord[]>();
		for (const group of this.groups.values()) {
			if (this.ambiguousCandidates(group).length > 0) {
				contested.set(group.id, [...group.identities.values()].flatMap(liveRecords));
			}
		}
		return contested;
	}

	getOccupiedIds(): string[] {
		const ids = new Set<string>();
		for (const group of this.groups.values()) {
			for (const identity of group.identities.values()) {
				for (const record of liveRecords(identity)) ids.add(record.id);
			}
		}
		return [...ids];
	}
}
