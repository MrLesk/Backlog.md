import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { BACKLOG_DATA_VERSION } from "../constants/index.ts";
import { patchConfigValues } from "../file-system/config-serialization.ts";
import { CheckoutChangedError, FileSystem } from "../file-system/operations.ts";
import { readStableDirectories } from "../file-system/stable-read.ts";
import { markdownHeader } from "../markdown/document-file.ts";
import { patchFrontmatter } from "../markdown/frontmatter.ts";
import { parseMarkdown } from "../markdown/parser.ts";
import type { BacklogConfig } from "../types/index.ts";
import { documentIdKey } from "../utils/document-id.ts";
import { canonicalTaskId, extractDraftIdFromFilename, extractTaskIdFromFilename } from "../utils/task-path.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { moveWithoutReplacing } from "./archived-task-move.ts";
import { normalizeValidatedDocumentLabels } from "./record-lifecycle.ts";

type UpgradeMode = "startup" | "init";

/** One round is enough when no file moves. Files that still move after ten rounds may never stop. */
const MAX_ROUNDS = 10;

/** What to change in one record. Plan no change for a record that is already upgraded: the upgrade plans again until no
 * change is left. */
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

/** Reads 32 files at once. `readStableDirectories` starts again when a folder changes and gives up after
 * 10 seconds, so a slow read can fail in a busy project. */
async function readRecords<T extends { path: string }>(files: T[]) {
	const records = [];
	for (let start = 0; start < files.length; start += 32) {
		records.push(...(await Promise.all(files.slice(start, start + 32).map(readRecord<T>))));
	}
	return records;
}

/** Reads all tasks, drafts and documents. When another program, for example Git, moves files during the read,
 * everything is read again. The upgrade runs only once: a record that it misses would keep its 1.x fields forever. */
async function readProjectRecords(fs: FileSystem) {
	return readStableDirectories(
		fs.backlogDir,
		await fs.taskAndDocumentFolders(),
		async () => {
			const unreadable: string[] = [];
			const taskFiles = await fs.taskFilesForRecordMove();
			const documentFiles = (await fs.listStoredDocuments(unreadable))
				.filter((doc) => doc.kind !== "file" && !doc.excludedFromBacklog && documentIdKey(doc.id))
				.map((doc) => ({ id: doc.id, path: fs.contentRecordFilePath("document", doc) }));
			return { tasks: await readRecords(taskFiles), documents: await readRecords(documentFiles), unreadable };
		},
		await fs.getGitCheckout(),
	);
}

type ProjectRecords = Awaited<ReturnType<typeof readProjectRecords>>;

/** Either the file name or the stored ID can occupy the destination ID. Count a file only once. */
function recordClaims(claims: Map<string, Set<string>>, id: string, path: string) {
	for (const claimed of [id, extractTaskIdFromFilename(basename(path))]) {
		if (!claimed) continue;
		const key = canonicalTaskId(claimed);
		const paths = claims.get(key) ?? new Set<string>();
		paths.add(path);
		claims.set(key, paths);
	}
}

function checkCompletedTargets(changes: RecordChange[], claims: Map<string, Set<string>>) {
	for (const { id, path, completedPath } of changes) {
		if (!completedPath) continue;
		const fileId = extractTaskIdFromFilename(basename(path));
		if (fileId && canonicalTaskId(fileId) !== canonicalTaskId(id)) {
			throw new Error(
				`Cannot move ${path}. The filename claims ${fileId} but the record contains ${id}. Resolve the ID mismatch first.`,
			);
		}
		const paths = claims.get(canonicalTaskId(id)) ?? new Set<string>();
		// When another program moved the task itself, the archived file is gone by now. That is no conflict.
		if (existsSync(completedPath) && existsSync(path)) paths.add(completedPath);
		if (paths.size > 1) {
			throw new Error(
				`Cannot move ${id} to completed. Resolve the conflicting records first: ${[...paths].join(", ")}. Run 'backlog --project . doctor' in this project to review them.`,
			);
		}
	}
}

function planTasks(fs: FileSystem, config: BacklogConfig, records: ProjectRecords["tasks"]) {
	const changes: RecordChange[] = [];
	const categories = new Set<string>();
	const claims = new Map<string, Set<string>>();
	for (const { path, draft, before, header, frontmatter } of records) {
		const id = String(frontmatter.id ?? "");
		if (!draft) recordClaims(claims, id, path);
		const project = typeof frontmatter.project === "string" ? frontmatter.project.trim() : "";
		const completed =
			!draft && dirname(path) === fs.archiveTasksDir && isTerminalStatus(String(frontmatter.status), config.statuses);
		if (!project && !completed) continue;
		if (!id) throw new Error(`Cannot upgrade a record without an ID: ${path}`);

		let after = before;
		if (project) {
			categories.add(project.toLowerCase());
			const labels = mergeLabels(frontmatter.labels, [project]);
			after =
				patchFrontmatter(header, { project: undefined, labels }, { keepEntryPositions: true }) +
				before.slice(header.length);
		}
		changes.push({
			kind: draft ? "draft" : "task",
			id,
			path,
			before,
			after,
			completedPath: completed ? join(fs.completedTasksDir, basename(path)) : undefined,
		});
	}
	checkCompletedTargets(changes, claims);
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
		if (before !== after) await fs.writeRecordIfUnchanged(path, before, after, id);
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

export function isProjectDataCurrent(config: BacklogConfig | null | undefined): boolean {
	return dataVersionAtLeast(config?.dataVersion, BACKLOG_DATA_VERSION);
}

/** Reads all records and plans what to change in them and in the config. */
async function planV1Upgrade(fs: FileSystem, configPath: string, configText: string, mode: UpgradeMode) {
	const config = fs.parseConfig(configText, "1.x");
	if (isV1UpgradeComplete(config)) return { changes: [], settings: undefined, pending: undefined };
	const { tasks, documents, unreadable } = await readProjectRecords(fs);
	// Plan after the read. During the read, a task that moves from `archive/tasks` to `completed` looks like a conflict.
	const { changes, settings } = planTasks(fs, config, tasks);
	changes.push(...planDocuments(documents));
	const pending = unreadable.length
		? `Cannot finish the 2.0 upgrade. Run 'backlog doctor' to check unreadable documents: ${unreadable.join(", ") || fs.docsDir}.`
		: undefined;
	// Init saves the config as upgraded, so it cannot leave a document for the next command.
	if (pending && mode === "init") throw new Error(pending);
	if ((await readFile(configPath, "utf8")) !== configText) {
		throw new Error(`${configPath} changed during upgrade. Run the command again.`);
	}
	return { changes, settings, pending };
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
		let plan = await planV1Upgrade(fs, configPath, configText, mode);
		// Another program can move a record while this one writes. Read and plan again until nothing is left to change.
		for (let round = 1; plan.changes.length; round++) {
			if (round > MAX_ROUNDS) {
				throw new Error(
					"Record files kept changing during the upgrade. Try again when Git and file moves have finished.",
				);
			}
			// The task project fields are evidence for the config change. Keep them until it succeeds.
			if (plan.settings) {
				const converted = patchConfigValues(configText, configPath, plan.settings);
				await fs.writeRecordIfUnchanged(configPath, configText, converted, "projects");
				configText = converted;
			}
			records += await writeChanges(fs, plan.changes);
			plan = await planV1Upgrade(fs, configPath, configText, mode);
		}

		// Leave incomplete upgrades eligible for retry. Init records the version when it saves the config.
		if (!plan.pending && mode === "startup") {
			const completed = patchConfigValues(configText, configPath, { backlog_data_version: BACKLOG_DATA_VERSION });
			await fs.writeRecordIfUnchanged(configPath, configText, completed, "backlog_data_version");
			configText = completed;
		}
		return { records, changedConfig: configText !== source, pending: plan.pending };
	});
}
