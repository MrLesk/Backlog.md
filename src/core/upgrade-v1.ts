import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { BACKLOG_DATA_VERSION } from "../constants/index.ts";
import { patchConfigValues } from "../file-system/config-serialization.ts";
import { CheckoutChangedError, FileSystem } from "../file-system/operations.ts";
import { readStableDirectories } from "../file-system/stable-read.ts";
import { markdownHeader } from "../markdown/document-file.ts";
import { patchFrontmatter } from "../markdown/frontmatter.ts";
import { parseMarkdown } from "../markdown/parser.ts";
import { planUnmarkedTaskSectionMigration } from "../markdown/structured-sections.ts";
import type { BacklogConfig } from "../types/index.ts";
import { documentIdKey } from "../utils/document-id.ts";
import { canonicalTaskId, extractDraftIdFromFilename, extractTaskIdFromFilename } from "../utils/task-path.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { moveWithoutReplacing } from "./archived-task-move.ts";
import { normalizeValidatedDocumentLabels } from "./record-lifecycle.ts";

type UpgradeMode = "startup" | "init";

/** One round is enough when no file moves. Files that still move after ten rounds may never stop. */
const MAX_ROUNDS = 10;

/** What to change in one record. Plan no change when nothing is left to write, also for a task that waits for a repair:
 * the upgrade plans again until no change is left. */
interface RecordChange {
	kind: "task" | "draft" | "document";
	id: string;
	path: string;
	before: string;
	after: string;
	completedPath?: string;
}

function mergeLabels(labels: unknown, additions: string[]): string[] {
	const existing = normalizeValidatedDocumentLabels(labels, "Labels") ?? [];
	return normalizeValidatedDocumentLabels([...existing, ...additions], "Labels") ?? [];
}

/** A real directory or an explicit path is a mount. Only a category used by a 1.x task
 * identifies a list of bare names as the old project vocabulary, including unused names. */
function categorySettings(fs: FileSystem, config: BacklogConfig, used: Set<string>) {
	const projects = config.projects ?? [];
	const isCategory = (name: string) => used.has(name.toLowerCase());
	if (!projects.some(isCategory)) return;
	const mounts = projects.filter((name) => /[\\/]/.test(name) || existsSync(resolve(fs.rootDir, name)));
	const categories = projects.filter((name) => !mounts.includes(name) && (!mounts.length || isCategory(name)));
	if (!categories.length) return;
	const remaining = projects.filter((name) => !categories.includes(name));
	return {
		projects: remaining.length ? remaining : undefined,
		labels: mergeLabels(config.labels, categories),
	};
}

async function readRecord<T extends { path: string }>(file: T) {
	const { path } = file;
	try {
		const before = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(path));
		const header = markdownHeader(before);
		const { frontmatter } = parseMarkdown(header);
		return { ...file, before, header, frontmatter };
	} catch (error) {
		const message = `Cannot upgrade ${path}: ${error instanceof Error ? error.message : error}`;
		// Keep the error code. After ENOENT, `readStableDirectories` checks whether files moved and reads again.
		throw Object.assign(new Error(message, { cause: error }), { code: (error as NodeJS.ErrnoException).code });
	}
}

/** Reads 32 files at once. The shorter the read, the smaller the chance that another program changes files during it. */
async function readRecords<T extends { path: string }>(files: T[]) {
	const records = [];
	for (let start = 0; start < files.length; start += 32) {
		records.push(...(await Promise.all(files.slice(start, start + 32).map(readRecord<T>))));
	}
	return records;
}

/** Reads all tasks, drafts and documents. When another program, for example Git, moves files during the read, everything
 * is read again. `quiet` is true when no file changed at all. Only then it is certain that no record is missing. */
async function readProjectRecords(fs: FileSystem) {
	const folders = await fs.taskAndDocumentFolders();
	return readStableDirectories(
		fs.backlogDir,
		folders,
		async (directoriesUnchanged) => {
			const unreadable: string[] = [];
			const taskFiles = await fs.taskFilesForRecordMove();
			const documentFiles = (await fs.listStoredDocuments(unreadable))
				.filter((doc) => doc.kind !== "file" && !doc.excludedFromBacklog && documentIdKey(doc.id))
				.map((doc) => ({ id: doc.id, path: fs.contentRecordFilePath("document", doc) }));
			const tasks = await readRecords(taskFiles);
			const documents = await readRecords(documentFiles);
			return { tasks, documents, unreadable, quiet: await directoriesUnchanged() };
		},
		await fs.getRecordCheckouts(folders),
	);
}

type ProjectRecords = Awaited<ReturnType<typeof readProjectRecords>>;
type TaskRecord = ProjectRecords["tasks"][number];

/** The upgrade locks a record by its ID, so it cannot change a record without one. */
function requireId({ path, frontmatter }: Pick<TaskRecord, "path" | "frontmatter">): string {
	const id = String(frontmatter.id ?? "");
	if (!id) throw new Error(`Cannot upgrade a record without an ID: ${path}`);
	return id;
}

/** Plans which finished tasks move from `archive/tasks`, where version 1.x left them, to `completed`.
 * A task stays when its ID is not clear: another file has the same ID, inside or in its filename, or its own filename has
 * another ID. It also stays when its filename is already taken in `completed`. A person must repair these tasks first.
 * Only the move waits: `planTasks` still converts the 1.x fields of a task that stays. */
function planCompletedMoves(fs: FileSystem, config: BacklogConfig, records: TaskRecord[]) {
	const tasks = records.filter(({ draft }) => !draft);
	const finished = tasks.filter(
		({ path, frontmatter }) =>
			dirname(path) === fs.archiveTasksDir && isTerminalStatus(String(frontmatter.status), config.statuses),
	);
	const storedId = ({ frontmatter }: TaskRecord) => canonicalTaskId(String(frontmatter.id ?? ""));
	// A filename without a title part, such as `task-2.md`, is not read as an ID. The ID inside the file counts instead.
	const filenameId = (task: TaskRecord) =>
		canonicalTaskId(extractTaskIdFromFilename(basename(task.path)) ?? storedId(task));
	const tasksByStoredId = Map.groupBy(tasks, storedId);
	const tasksByFilenameId = Map.groupBy(tasks, filenameId);

	const completedPaths = new Map<string, string>();
	const duplicateIds = new Set<string>();
	const filenameConflicts: string[] = [];
	for (const task of finished) {
		const id = canonicalTaskId(requireId(task));
		const sameStoredId = tasksByStoredId.get(id) ?? [];
		if (sameStoredId.length > 1) {
			duplicateIds.add(id);
			continue;
		}

		const completedPath = join(fs.completedTasksDir, basename(task.path));
		const files = new Set([task, ...(tasksByFilenameId.get(id) ?? [])].map(({ path }) => path));
		// When another program moved the task itself, the archived file is gone by now. That is no conflict.
		if (existsSync(completedPath) && existsSync(task.path)) files.add(completedPath);
		if (files.size > 1 || filenameId(task) !== id) filenameConflicts.push(`${id} (${[...files].join(", ")})`);
		else completedPaths.set(task.path, completedPath);
	}
	return { completedPaths, duplicateIds: [...duplicateIds], filenameConflicts };
}

function planTasks(fs: FileSystem, config: BacklogConfig, records: TaskRecord[], completedPaths: Map<string, string>) {
	const changes: RecordChange[] = [];
	const categories = new Set<string>();
	for (const { path, draft, before, header, frontmatter } of records) {
		const project = typeof frontmatter.project === "string" ? frontmatter.project.trim() : "";
		const completedPath = completedPaths.get(path);
		if (!project && !completedPath) continue;
		const id = requireId({ path, frontmatter });

		let after = before;
		if (project) {
			categories.add(project.toLowerCase());
			const labels = mergeLabels(frontmatter.labels, [project]);
			after =
				patchFrontmatter(header, { project: undefined, labels }, { keepEntryPositions: true }) +
				before.slice(header.length);
		}
		changes.push({ kind: draft ? "draft" : "task", id, path, before, after, completedPath });
	}
	return { changes, settings: categorySettings(fs, config, categories) };
}

function planDocuments(records: ProjectRecords["documents"]) {
	const changes: RecordChange[] = [];
	for (const { id, path, before, header, frontmatter } of records) {
		if (!Array.isArray(frontmatter.tags)) continue;
		const labels = mergeLabels(frontmatter.labels, frontmatter.tags.map(String));
		const after =
			patchFrontmatter(header, { tags: undefined, labels }, { keepEntryPositions: true }) + before.slice(header.length);
		changes.push({ kind: "document", id, path, before, after });
	}
	return changes;
}

async function applyChange(fs: FileSystem, change: RecordChange) {
	const { id, kind, path, before, after, completedPath } = change;
	const apply = async () => {
		const record = `${{ task: "Task", draft: "Draft", document: "Document" }[kind]} ${id}`;
		if (before !== after) await fs.writeRecordIfUnchanged(path, before, after, record);
		if (completedPath) {
			await mkdir(dirname(completedPath), { recursive: true });
			await fs.withRecordMove(async () => {
				if ((await readFile(path, "utf8")) !== after) throw new Error(`${path} changed during upgrade. Try again.`);
				await moveWithoutReplacing(path, completedPath);
			});
		}
	};
	if (kind === "document") return fs.withContentRecordLock(kind, id, apply);
	if (kind === "draft") {
		const canonicalId = extractDraftIdFromFilename(basename(path));
		if (!canonicalId) throw new Error(`Cannot identify draft at ${path}`);
		return fs.withDraftLock({ filePath: path, canonicalId }, apply);
	}
	return fs.withTaskLock({ id, filePath: path }, apply);
}

/** Writes the planned changes and returns how many records it upgraded. It skips a record that another program moved
 * or changed after the read. The next round reads this record again, at its new place. */
async function writeChanges(fs: FileSystem, changes: RecordChange[]) {
	let upgraded = 0;
	for (const change of changes) {
		try {
			await applyChange(fs, change);
			upgraded += 1;
		} catch (error) {
			// Git switched the branch. The rest of the plan belongs to the old one.
			if (error instanceof CheckoutChangedError) break;
			// If the record is still there as it was read, the error has another reason and must stop the upgrade.
			// Otherwise the next round plans this record again. An error that remains stops the upgrade then.
			if ((await readFile(change.path, "utf8").catch(() => null)) === change.before) throw error;
		}
	}
	return upgraded;
}

function dataVersionAtLeast(version: string | undefined, minimum: string): boolean {
	if (!version) return false;
	// 2.0.1 used the number 2 to record that the 1.x conversion was complete.
	const stored = version === "2" ? "v2.0.0" : version;
	return /^v?\d+\.\d+\.\d+$/.test(stored) && Bun.semver.order(stored, minimum) >= 0;
}

export function isV1UpgradeComplete(config: BacklogConfig | null): boolean {
	return dataVersionAtLeast(config?.dataVersion, "v2.0.0");
}

export function isMarkerUpgradeComplete(config: BacklogConfig | null): boolean {
	return dataVersionAtLeast(config?.dataVersion, "v2.2.0");
}

export function isProjectDataCurrent(config: BacklogConfig | null | undefined): boolean {
	return dataVersionAtLeast(config?.dataVersion, BACKLOG_DATA_VERSION);
}

function mergeMarkerMigrations(fs: FileSystem, records: TaskRecord[], changes: RecordChange[]): string[] {
	const changesByPath = new Map(changes.map((change) => [change.path, change]));
	const blockedFiles: string[] = [];
	for (const record of records) {
		const body = record.before.slice(record.header.length);
		const markerPlan = planUnmarkedTaskSectionMigration(body);
		if (markerPlan.blockedCount > 0) {
			blockedFiles.push(relative(fs.rootDir, record.path).split(sep).join("/"));
		}
		if (markerPlan.rewrittenBody === undefined) continue;
		const existing = changesByPath.get(record.path);
		if (existing) {
			const headerAfter = markdownHeader(existing.after);
			existing.after = headerAfter + markerPlan.rewrittenBody;
			continue;
		}
		const id = requireId(record);
		const change: RecordChange = {
			kind: record.draft ? "draft" : "task",
			id,
			path: record.path,
			before: record.before,
			after: record.header + markerPlan.rewrittenBody,
		};
		changes.push(change);
		changesByPath.set(record.path, change);
	}
	return blockedFiles;
}

/** Reads all records and plans what to change in them and in the config. `pending` says what a person must repair
 * before the upgrade can finish. `quiet` is false when files changed during the read, so a record can be missing. */
async function planV1Upgrade(fs: FileSystem, configPath: string, configText: string, mode: UpgradeMode) {
	const config = fs.parseConfig(configText, "1.x");
	const v1Done = isV1UpgradeComplete(config);
	const markerDone = isMarkerUpgradeComplete(config);
	if (v1Done && markerDone) {
		return { changes: [], settings: undefined, pending: undefined, unmarkedNoticeFiles: [] as string[], quiet: true };
	}

	const { tasks, documents, unreadable, quiet } = await readProjectRecords(fs);
	const changes: RecordChange[] = [];
	let settings: ReturnType<typeof categorySettings>;
	const repairs: string[] = [];

	if (!v1Done) {
		// Plan after the read. During the read, a task that moves from `archive/tasks` to `completed` looks like a conflict.
		const { completedPaths, duplicateIds, filenameConflicts } = planCompletedMoves(fs, config, tasks);
		const planned = planTasks(fs, config, tasks, completedPaths);
		changes.push(...planned.changes, ...planDocuments(documents));
		settings = planned.settings;

		// Without `--project .`, doctor asks for a project while the config lists old categories or workspace projects.
		const doctor = "Run 'backlog --project . doctor' there to check";
		if (unreadable.length) repairs.push(`${doctor} unreadable documents: ${unreadable.join(", ") || fs.docsDir}.`);
		if (duplicateIds.length) repairs.push(`${doctor} duplicate task IDs: ${duplicateIds.join(", ")}.`);
		if (filenameConflicts.length) {
			// `doctor` does not find these conflicts, so the warning names the files.
			repairs.push(`Check these tasks with conflicting filenames or IDs: ${filenameConflicts.join(", ")}.`);
		}
	}

	const unmarkedNoticeFiles = markerDone ? [] : mergeMarkerMigrations(fs, tasks, changes);
	const pending = repairs.length ? `Cannot finish the 2.0 upgrade in ${fs.rootDir}. ${repairs.join(" ")}` : undefined;
	// Init saves the config as upgraded, so it cannot leave a repair for the next command.
	if (pending && mode === "init") throw new Error(pending);
	if ((await readFile(configPath, "utf8")) !== configText) {
		throw new Error(`${configPath} changed during upgrade. Run the command again.`);
	}
	return { changes, settings, pending, unmarkedNoticeFiles, quiet };
}

/** Run before choosing project or workspace behavior. Record completion last so a failed run can resume. */
export async function upgradeV1Project(root: string, mode: UpgradeMode = "startup") {
	const fs = new FileSystem(root);
	const { configPath, backlogPath } = fs.resolveBacklogDirectoryInfo();
	if (!configPath || !backlogPath || !existsSync(backlogPath)) return;
	const initial = fs.parseConfig(await readFile(configPath, "utf8"), "1.x");
	if (isProjectDataCurrent(initial)) return;

	return fs.withCreateLock(async () => {
		// Another command may have completed the upgrade while this one waited.
		const source = await readFile(configPath, "utf8");
		if (isProjectDataCurrent(fs.parseConfig(source, "1.x"))) return;

		let configText = source;
		let records = 0;
		const unmarkedNoticeFiles = new Set<string>();
		let plan = await planV1Upgrade(fs, configPath, configText, mode);
		for (const file of plan.unmarkedNoticeFiles) unmarkedNoticeFiles.add(file);
		// Another program can move a record while this one writes. Read and plan again until nothing is left to change.
		// Init always records the completion, so its last read must be quiet too.
		for (let round = 1; plan.changes.length || (mode === "init" && !plan.quiet); round++) {
			if (round > MAX_ROUNDS) {
				throw new Error(
					"Record files kept changing during the upgrade. Try again when Git and file moves have finished.",
				);
			}
			// The task project fields are evidence for the config change. Keep them until it succeeds.
			if (plan.settings) {
				const converted = patchConfigValues(configText, configPath, plan.settings);
				await fs.writeRecordIfUnchanged(configPath, configText, converted, "The project configuration");
				configText = converted;
			}
			records += await writeChanges(fs, plan.changes);
			plan = await planV1Upgrade(fs, configPath, configText, mode);
			for (const file of plan.unmarkedNoticeFiles) unmarkedNoticeFiles.add(file);
		}

		// Leave incomplete upgrades eligible for retry. Init records the version when it saves the config.
		// A missed record would keep its 1.x fields forever, so only a quiet read counts. In a busy project the next command
		// tries again.
		if (!plan.pending && plan.quiet && mode === "startup") {
			const completed = patchConfigValues(configText, configPath, { backlog_data_version: BACKLOG_DATA_VERSION });
			await fs.writeRecordIfUnchanged(configPath, configText, completed, "The project configuration");
			configText = completed;
		}
		const unmarkedNotice =
			unmarkedNoticeFiles.size > 0
				? `Left ${unmarkedNoticeFiles.size} ${unmarkedNoticeFiles.size === 1 ? "file" : "files"} with ambiguous unmarked sections untouched in ${fs.rootDir}. Run 'backlog doctor' to inspect them.`
				: undefined;
		return { records, changedConfig: configText !== source, pending: plan.pending, unmarkedNotice };
	});
}
