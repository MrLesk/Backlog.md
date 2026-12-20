import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { BACKLOG_DATA_VERSION } from "../constants/index.ts";
import { patchConfigValues } from "../file-system/config-serialization.ts";
import { FileSystem } from "../file-system/operations.ts";
import { markdownHeader } from "../markdown/document-file.ts";
import { patchFrontmatter } from "../markdown/frontmatter.ts";
import { parseMarkdown } from "../markdown/parser.ts";
import type { BacklogConfig } from "../types/index.ts";
import { documentIdKey } from "../utils/document-id.ts";
import { canonicalTaskId, extractDraftIdFromFilename, extractTaskIdFromFilename } from "../utils/task-path.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { moveWithoutReplacing } from "./archived-task-move.ts";
import { normalizeValidatedDocumentLabels } from "./record-lifecycle.ts";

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

async function readRecord(path: string) {
	try {
		const before = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(path));
		const header = markdownHeader(before);
		const { frontmatter } = parseMarkdown(header);
		return { before, header, frontmatter };
	} catch (error) {
		throw new Error(`Cannot upgrade ${path}: ${error instanceof Error ? error.message : error}`, { cause: error });
	}
}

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
		if (existsSync(completedPath)) paths.add(completedPath);
		if (paths.size > 1) {
			throw new Error(
				`Cannot move ${id} to completed. Resolve the conflicting records first: ${[...paths].join(", ")}. Run 'backlog --project . doctor' in this project to review them.`,
			);
		}
	}
}

async function planTasks(fs: FileSystem, config: BacklogConfig) {
	const changes: RecordChange[] = [];
	const categories = new Set<string>();
	const claims = new Map<string, Set<string>>();
	for (const { path, draft } of await fs.taskFilesForRecordMove()) {
		const { before, header, frontmatter } = await readRecord(path);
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

async function planDocuments(fs: FileSystem) {
	const changes: RecordChange[] = [];
	const unreadable: string[] = [];
	const documents = await fs.listStoredDocuments(unreadable);
	for (const doc of documents) {
		if (doc.kind === "file" || doc.excludedFromBacklog || !documentIdKey(doc.id)) continue;
		const path = fs.contentRecordFilePath("document", doc);
		const { before, header, frontmatter } = await readRecord(path);
		if (!Array.isArray(frontmatter.tags)) continue;
		const labels = mergeLabels(frontmatter.labels, frontmatter.tags.map(String));
		const after =
			patchFrontmatter(header, { tags: undefined, labels }, { keepEntryPositions: true }) + before.slice(header.length);
		changes.push({ kind: "document", id: doc.id, path, before, after });
	}
	return { changes, unreadable };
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

async function planV1Upgrade(fs: FileSystem, config: BacklogConfig) {
	if (isV1UpgradeComplete(config)) return { changes: [], settings: undefined, pending: undefined };
	const [tasks, docs] = await Promise.all([planTasks(fs, config), planDocuments(fs)]);
	const pending = docs.unreadable.length
		? `Cannot finish the 2.0 upgrade. Run 'backlog doctor' to check unreadable documents: ${docs.unreadable.join(", ") || fs.docsDir}.`
		: undefined;
	return { changes: [...tasks.changes, ...docs.changes], settings: tasks.settings, pending };
}

/** Run before choosing project or workspace behavior. Record completion last so a failed run can resume. */
export async function upgradeV1Project(root: string, mode: "startup" | "init" = "startup") {
	const fs = new FileSystem(root);
	const { configPath, backlogPath } = fs.resolveBacklogDirectoryInfo();
	if (!configPath || !backlogPath || !existsSync(backlogPath)) return;
	const initial = fs.parseConfig(await readFile(configPath, "utf8"), "1.x");
	if (isProjectDataCurrent(initial)) return;

	return fs.withCreateLock(async () => {
		// Another command may have completed the upgrade while this one waited.
		const source = await readFile(configPath, "utf8");
		const config = fs.parseConfig(source, "1.x");
		if (isProjectDataCurrent(config)) return;
		const { changes, settings, pending } = await planV1Upgrade(fs, config);
		if (pending && mode === "init") throw new Error(pending);
		if ((await readFile(configPath, "utf8")) !== source) {
			throw new Error(`${configPath} changed during upgrade. Run the command again.`);
		}
		// The task project fields are evidence for the config change. Keep them until it succeeds.
		let current = source;
		if (settings) {
			current = patchConfigValues(source, configPath, settings);
			await fs.writeRecordIfUnchanged(configPath, source, current, "projects");
		}
		for (const change of changes) await applyChange(fs, change);

		// Leave incomplete upgrades eligible for retry. Init records the version when it saves the config.
		if (!pending && mode === "startup") {
			const completed = patchConfigValues(current, configPath, { backlog_data_version: BACKLOG_DATA_VERSION });
			await fs.writeRecordIfUnchanged(configPath, current, completed, "backlog_data_version");
			current = completed;
		}
		return { records: changes.length, changedConfig: current !== source, pending };
	});
}
