import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_INIT_CONFIG } from "../constants/index.ts";
import { FileSystem } from "../file-system/operations.ts";
import { readStableDirectories } from "../file-system/stable-read.ts";
import type { GitOperations } from "../git/operations.ts";
import {
	captureRecordTips,
	GitRecordReader,
	onlySavesBetween,
	type RecordCommit,
	type RecordFile,
	RecordLocations,
	WorktreeChangedError,
} from "../git/record-reader.ts";
import { parseDecision, parseDocument } from "../markdown/parser.ts";
import {
	type BacklogConfig,
	type Decision,
	type Document,
	EntityType,
	type RecordSource,
	type Task,
} from "../types/index.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { documentIdKey, isDocumentFileSelector } from "../utils/document-id.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { getRevision } from "../utils/revision.ts";
import { sortByTaskId } from "../utils/task-sorting.ts";
import { creationSecond, parseStoredUtcDate } from "../utils/utc-timestamp.ts";
import { normalizeLineEndings, recordHistory } from "./record-history.ts";
import { recordFolders } from "./record-ids.ts";
import { parseTaskFile, taskFolders } from "./task-loader.ts";

export interface Library {
	documents: Document[];
	decisions: Decision[];
}

export type LibraryScope = "all" | "document" | "decision";

export function libraryScope(documents: boolean, decisions: boolean): LibraryScope | "none" {
	if (documents) return decisions ? "all" : "document";
	return decisions ? "decision" : "none";
}

/** The result of one read of the requested library records. */
export interface LibraryRead extends Library {
	/** Whether nothing changed since the read started, not even by a save. Only for the requests that waited for this read,
	 * because they can share one answer. */
	isUpToDate(): Promise<boolean>;
}

export interface RelatedRecords extends Library {
	tasks: Task[];
	archivedTasks: Task[];
}

type RecordItem = Document | Decision;

function keyOf(record: RecordItem): string {
	if ("status" in record) return decisionIdKey(record.id) ?? `decision-path:${record.path}`;
	return documentIdKey(record.id) ?? `document-path:${record.path}`;
}

interface LibraryFolder {
	path: string;
	kind: EntityType.Document | EntityType.Decision;
	archived: boolean;
}

export function libraryFolders(root: string, scope: LibraryScope | "none" = "all"): LibraryFolder[] {
	const folders: LibraryFolder[] = [];
	for (const kind of [EntityType.Document, EntityType.Decision] as const) {
		if (scope !== "all" && scope !== kind) continue;
		const paths = recordFolders(kind, root);
		for (const [index, path] of paths.entries()) folders.push({ path, kind, archived: index === 1 });
	}
	return folders;
}

function parseFile(file: RecordFile, folders: LibraryFolder[]): RecordItem | undefined {
	if (file.content === undefined) return;
	const folder = folders.find(({ path }) => file.path.startsWith(`${path}/`));
	if (!folder) return;
	const path = file.path.slice(folder.path.length + 1);
	if (!isDocumentFileSelector(path)) return;
	const { archived } = folder;
	if (folder.kind === EntityType.Document) {
		const doc = parseDocument(file.content, path);
		if (archived && doc.kind === "file") return;
		return archived ? { ...doc, archived: true } : doc;
	}
	if (path.includes("/")) return;
	const decision = parseDecision(file.content);
	if (!decisionIdKey(decision.id)) return;
	return { ...decision, path, ...(archived && { archived: true }) };
}

async function localLibrary(fs: FileSystem, scope: LibraryScope): Promise<LibraryRead> {
	const folders = libraryFolders(fs.backlogDirName, scope).map(({ path }) => join(fs.rootDir, path));
	if (scope !== "decision") folders.push(...(await fs.documentFolders()));
	return readStableDirectories(
		fs.backlogDir,
		folders,
		async (directoriesUnchanged) => {
			const [documents, decisions, archivedDecisions] = await Promise.all([
				scope === "decision" ? [] : fs.listStoredDocuments(),
				scope === "document" ? [] : fs.listDecisions(),
				scope === "document" ? [] : fs.listArchivedDecisions(),
			]);
			return { documents, decisions: [...decisions, ...archivedDecisions], isUpToDate: directoriesUnchanged };
		},
		await fs.getRecordCheckouts(folders),
	);
}

function libraryHistory(steps: RecordCommit[], folders: LibraryFolder[], locations: RecordLocations) {
	const parsed = new Map<string, Pick<Version, "record" | "fileRevision"> | undefined>();
	return recordHistory(
		steps,
		(file) => {
			if (file.content === undefined) return;
			const key = `${file.key}\0${file.path}`;
			if (!parsed.has(key)) {
				const record = parseFile(file, folders);
				if (record) locations.add(keyOf(record), file.path);
				parsed.set(key, record ? { record, fileRevision: getRevision(file.content) } : undefined);
			}
			return parsed.get(key);
		},
		(item) => keyOf(item.record),
		(item, parents: Version[], time, origin): Version => {
			const previous = parents[0];
			const inherited = parents.find((parent) => parent.fileRevision === item.fileRevision);
			return {
				...item,
				origin: origin ?? item.fileRevision,
				edited: inherited?.edited ?? editTime(item.record, time, previous),
			};
		},
	);
}

interface EditTime {
	time: number;
	/** When the commit or file with this text was written. A hand edit can leave the stored updated_date unchanged. */
	recorded: number;
	/** The version this edit replaced, when Git has it. */
	previous?: Version;
}

interface Version {
	record: RecordItem;
	edited: EditTime;
	fileRevision: string;
	origin: string;
}

/** Copies are one record when all were created in the same second. Two files in one checkout are separate claims. */
function linkCreatedInSameSecond(candidates: Version[]): Version[] {
	const checkouts = new Set(candidates.map(({ record }) => record.recordSource?.branch));
	const seconds = new Set(
		candidates.map(({ record }) => creationSecond("status" in record ? record.date : record.createdDate)),
	);
	if (checkouts.size < candidates.length || seconds.size > 1 || seconds.has(undefined)) return candidates;
	return candidates.map((item) => ({ ...item, origin: "created in the same second" }));
}

// An identical squash and an edit on the original branch can have the same Git timestamp.
// Even then the history of the edit tells us which text it replaced.
function wasReplaced(item: Version, versions: Version[]): boolean {
	return versions.some((other) => {
		if (
			other.origin !== item.origin ||
			other.fileRevision === item.fileRevision ||
			other.edited.time !== item.edited.time
		)
			return false;
		let current = other;
		while (current.edited.recorded === item.edited.recorded && current.edited.previous) {
			current = current.edited.previous;
			if (current.fileRevision === item.fileRevision) return true;
		}
		return false;
	});
}

function compareVersions(a: Version, b: Version, versions: Version[]): number {
	if (a.edited.time !== b.edited.time) return a.edited.time - b.edited.time;
	if (a.edited.recorded !== b.edited.recorded) return a.edited.recorded - b.edited.recorded;
	if (a.fileRevision === b.fileRevision) return 0;
	const aReplaced = wasReplaced(a, versions);
	const bReplaced = wasReplaced(b, versions);
	if (aReplaced !== bReplaced) return aReplaced ? -1 : 1;
	return a.fileRevision < b.fileRevision ? 1 : -1;
}

function selectVersions(candidates: Version[]): RecordItem[] {
	const local = candidates.filter((item) => !item.record.recordSource);
	if (local.length > 1) return local.map((item) => item.record);
	const versions = linkCreatedInSameSecond(candidates);
	const here = versions.find((item) => !item.record.recordSource);
	const byOrigin = new Map<string, Version>();
	for (const item of versions) {
		if (here && item.origin === here.origin && !!here.record.archived !== !!item.record.archived) continue;
		const best = byOrigin.get(item.origin);
		if (!best || compareVersions(item, best, versions) > 0) byOrigin.set(item.origin, item);
	}
	// Only the copy in this checkout can be edited here, so show it when the newest copy has the same text.
	// After a squash merge, for example, main has the same file with a later commit time.
	// Keep showing the newest copy while its time is in the future, because another computer's clock is ahead. An edit
	// is then refused with the name of that branch. It would get this computer's time, lose against the newest copy and
	// stay hidden. Tasks do not need this, because advanceFieldTime() dates their edits after the newest copy.
	const winner = here && byOrigin.get(here.origin);
	if (winner && winner.fileRevision === here.fileRevision && winner.edited.time <= Date.now()) {
		byOrigin.set(here.origin, here);
	}
	return [...byOrigin.values()].map((item) => item.record);
}

/** Documents and decisions are whole Markdown records. The path names a
 * pending file, and becomes location only as soon as the file has an ID. */
export class ContentReader {
	private readonly reader: GitRecordReader;
	private readonly sources = new WeakMap<RecordItem, string>();

	constructor(
		private readonly fs: FileSystem,
		private readonly git: GitOperations,
	) {
		this.reader = new GitRecordReader(git);
	}

	async sourceText(document: Document): Promise<string> {
		if (!document.recordSource) return this.fs.readDocumentSource(document);
		const text = this.sources.get(document);
		if (text === undefined) throw new RecordRefusedError("This document changed. Open the document again.");
		return text;
	}

	async read(
		config: BacklogConfig | null,
		{ requireComplete = false, scope = "all" }: { requireComplete?: boolean; scope?: LibraryScope } = {},
	): Promise<LibraryRead> {
		const fs = this.fs;
		if (config?.filesystemOnly || config?.checkActiveBranches === false) return localLibrary(fs, scope);
		this.git.setConfig(config);
		const folders = libraryFolders(fs.backlogDirName, scope);
		const paths = folders.map(({ path }) => path);
		const days = config?.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays;
		const includeRemote = config?.remoteOperations !== false;
		const capture = () => captureRecordTips(this.git, fs, days, paths, includeRemote);
		let tips = await capture();
		for (let attempt = 0; attempt < 3; attempt++) {
			const local = await localLibrary(fs, scope);
			// Every request that shares this read started before the read ended, so one check after it is enough for all.
			let check: Promise<boolean> | undefined;
			const isUpToDate = () => {
				check ??= (async () =>
					(await local.isUpToDate()) && JSON.stringify(tips) === JSON.stringify(await capture()))();
				return check;
			};
			if (!tips.some((tip) => !tip.current)) return { ...local, isUpToDate };
			const records = await this.reader.read(tips, paths).catch((error) => {
				if (error instanceof WorktreeChangedError) return null;
				throw error;
			});
			if (!records) {
				tips = await capture();
				continue;
			}
			if (requireComplete && !records.complete)
				throw new RecordRefusedError("Cannot verify this record while Git objects are missing from a branch.");
			const { head, deltas, steps } = records;
			const locations = new RecordLocations();
			const history = libraryHistory(steps, folders, locations);
			const groups = new Map<string, Version[]>();
			const disk = new Map<string, RecordItem[]>();
			const pathOf = (record: RecordItem) =>
				fs.contentRecordProjectPath("status" in record ? "decision" : "document", record);
			for (const record of [...local.documents, ...local.decisions]) {
				const id = keyOf(record);
				locations.add(id, pathOf(record));
				const entries = disk.get(id) ?? [];
				entries.push(record);
				disk.set(id, entries);
			}
			await this.reader.includeInherited(deltas, locations, (file) => {
				const item = parseFile(file, folders);
				return item && keyOf(item);
			});
			const adopted = new Set<string>();
			for (const { tip, before, files } of deltas) {
				const previous = new Map<string, RecordItem>();
				for (const file of before.values()) {
					const item = parseFile(file, folders);
					if (item) previous.set(keyOf(item), item);
				}
				const claimed = new Set<string>();
				for (const file of files.values()) {
					if (file.content === undefined) continue;
					const item = parseFile(file, folders);
					if (!item) continue;
					const id = keyOf(item);
					const base = previous.get(id);
					const pending = `document-path:${item.path}`;
					const wasPending = !("status" in item) && !!item.id && previous.has(pending);
					if (wasPending) adopted.add(pending);
					// A changed copy cannot reinstate a deleted file here.
					if (base && !disk.has(id)) continue;
					const fileRevision = getRevision(file.content);
					const record = {
						...item,
						recordSource: {
							branch: tip.name,
							path: file.path,
							commit: tip.commit,
							worktree: tip.worktree,
							fileRevision,
						},
					};
					this.sources.set(record, file.content);
					const versions = groups.get(id) ?? [];
					const initial = history(tip.commit, id);
					const modified = file.mtime ?? tip.timestamp ?? 0;
					const edited =
						initial?.fileRevision === fileRevision ? initial.edited : editTime(item, modified, initial, base);

					// Copies of one record have a shared origin. A second claim in
					// the same checkout stays separate so lookup reports ambiguity.
					let origin = initial?.origin ?? fileRevision;
					if (base) origin = "shared";
					else if (wasPending) origin = pending;
					if (claimed.has(id)) origin = `${tip.name}:${file.path}`;
					versions.push({ record, edited, origin, fileRevision });
					groups.set(id, versions);
					claimed.add(id);
				}
			}
			const output: LibraryRead = { documents: [], decisions: [], isUpToDate };
			const add = (item: RecordItem) => ("status" in item ? output.decisions.push(item) : output.documents.push(item));
			const conflicts = [...disk].filter(([id]) => groups.has(id)).flatMap(([, items]) => items);
			const committed =
				head && conflicts.length
					? await this.git.readBlobs(conflicts.map((record) => `${head}:./${pathOf(record)}`))
					: new Map<string, string>();
			for (const [id, records] of disk) {
				const versions = groups.get(id);
				if (!versions) {
					if (!adopted.has(id)) for (const record of records) add(record);
					continue;
				}
				for (const record of records) {
					const path = pathOf(record);
					const file = join(fs.rootDir, path);
					const raw = await readFile(file, "utf8");
					const stored = committed.get(`${head}:./${path}`);
					const initial = history(head, id);
					const fallback = !initial && stored ? parseFile({ path, key: "", content: stored }, folders) : undefined;
					const unchanged = stored !== undefined && normalizeLineEndings(stored) === normalizeLineEndings(raw);
					// Git can write other line endings to disk than it stores. Compare an unchanged file by its stored text.
					const fileRevision = getRevision(unchanged ? stored : raw);
					const edited = unchanged
						? (initial?.edited ?? { time: 0, recorded: 0 })
						: editTime(record, (await stat(file)).mtimeMs, initial, fallback);
					// Before adoption the original tracked path was the document's
					// only identity. Distinct paths can claim the same number offline.
					const matching = versions.find(
						(version) =>
							version.record.path === record.path &&
							(version.fileRevision === fileRevision || version.origin === `document-path:${record.path}`),
					);
					let origin = initial?.origin ?? fileRevision;
					if (versions.some((version) => version.origin === "shared")) origin = "shared";
					if (matching) origin = matching.origin;
					versions.unshift({ record, fileRevision, edited, origin });
				}
			}
			for (const group of groups.values()) for (const item of selectVersions(group)) add(item);
			const verified = await capture();
			// An edit sets `requireComplete`. It decides from this read what it may write, so it also starts again after a
			// save in another worktree.
			const isValid = requireComplete
				? JSON.stringify(tips) === JSON.stringify(verified)
				: onlySavesBetween(tips, verified);
			if (isValid) {
				output.documents.sort((a, b) => a.title.localeCompare(b.title) || (a.path ?? "").localeCompare(b.path ?? ""));
				output.decisions = sortByTaskId(output.decisions);
				return output;
			}
			tips = verified;
		}
		throw new Error("The project changed repeatedly while reading documents and decisions. Try again.");
	}

	async related(source?: RecordSource, scope: LibraryScope | "none" = "all"): Promise<RelatedRecords> {
		const config = await this.fs.loadConfig();
		const root = this.fs.backlogDirName;
		if (!source || source.worktree) {
			if (source?.worktree && !config) throw new Error("Cannot resolve records without a project configuration.");
			const fs = source?.worktree && config ? new FileSystem(source.worktree, { directory: root, config }) : this.fs;
			const [library, { activeTasks, archivedTasks }] = await Promise.all([
				scope === "none" ? { documents: [], decisions: [] } : localLibrary(fs, scope),
				fs.readWorkingCopyTaskLists(),
			]);
			if (
				source?.fileRevision &&
				source.fileRevision !== getRevision(await readFile(join(fs.rootDir, source.path), "utf8"))
			) {
				throw new RecordRefusedError("The linked checkout changed. Reload this record to see its current links.");
			}
			return { ...library, tasks: activeTasks, archivedTasks };
		}
		if (!source.commit) throw new Error("Missing Git revision for a linked record.");
		const library: RelatedRecords = { documents: [], decisions: [], tasks: [], archivedTasks: [] };
		const folders = libraryFolders(root, scope);
		const paths = [...folders.map(({ path }) => path), ...taskFolders(root)];
		const files = await new GitRecordReader(this.git).atCommit(source.commit, paths);
		for (const file of files) {
			const item = parseFile(file, folders);
			if (item) {
				if ("status" in item) library.decisions.push(item);
				else library.documents.push(item);
				continue;
			}
			const task = parseTaskFile(file, root, config?.prefixes?.task ?? "task");
			if (task) (task.source === "archived" ? library.archivedTasks : library.tasks).push(task);
		}
		return library;
	}
}

function editTime(item: RecordItem, recorded: number, previous?: Version, fallback?: RecordItem): EditTime {
	const base = previous?.record ?? fallback;
	const updated = item.updatedDate && parseStoredUtcDate(item.updatedDate)?.getTime();
	const priorTime = base?.updatedDate && parseStoredUtcDate(base.updatedDate)?.getTime();
	return { time: updated && updated > (priorTime || 0) ? updated : recorded, recorded, previous };
}
