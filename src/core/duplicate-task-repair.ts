import { link, lstat, mkdtemp, rename, rmdir, unlink } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { DEFAULT_DIRECTORIES } from "../constants/index.ts";
import type { WorkingCopyTaskLists } from "../file-system/operations.ts";
import { type ContentRecordKind, EntityType, type Task } from "../types/index.ts";
import { decisionIdKey } from "../utils/decision-id.ts";
import { documentIdKey } from "../utils/document-id.ts";
import { type DuplicateGroup, detectDuplicateTaskIds } from "../utils/duplicate-detection.ts";
import { escapeRegex, generateNextId, generateNextSubtaskId, idForFilename } from "../utils/prefix-config.ts";
import { canonicalTaskId, isNumericTaskId, taskIdsEqual } from "../utils/task-id.ts";
import type { Core } from "./backlog.ts";
import type { TaskCorpusSnapshot } from "./content-store.ts";

export type DuplicateTaskLocation = "active" | "archived";

export interface DuplicateRepairChange {
	kind?: "task" | ContentRecordKind;
	sourcePath: string;
	targetPath: string;
	oldId: string;
	newId: string;
	title: string;
	location: DuplicateTaskLocation;
	sourceHash: string;
}

export interface DuplicateReferenceReview {
	path: string;
	line: number;
	text: string;
	ids: string[];
}

export interface CrossBranchDuplicateLocation {
	branch: string;
	path: string;
	state: "active" | "archived";
}

export interface CrossBranchDuplicateFinding {
	id: string;
	locations: CrossBranchDuplicateLocation[];
}

export interface DuplicateRepairPlan {
	groups: DuplicateGroup[];
	contentGroups?: ContentDuplicateGroup[];
	crossBranchFindings: CrossBranchDuplicateFinding[];
	changes: DuplicateRepairChange[];
	references: DuplicateReferenceReview[];
	referenceScanComplete: boolean;
	blockedReasons: string[];
	repairable: boolean;
	fingerprint: string;
}

export interface DuplicateRepairResult {
	repairedFiles: number;
	changes: DuplicateRepairChange[];
	references: DuplicateReferenceReview[];
	remainingGroups: DuplicateGroup[];
	remainingContentGroups?: ContentDuplicateGroup[];
}

export interface ContentDuplicateRecordItem {
	id: string;
	title: string;
	projectPath: string;
	archived: boolean;
}

export interface ContentDuplicateGroup {
	kind: ContentRecordKind;
	id: string;
	keeperPath: string;
	records: ContentDuplicateRecordItem[];
}

export interface ContentDuplicateRepairChange extends DuplicateRepairChange {
	kind: ContentRecordKind;
}

export interface ContentDuplicateRepairPlan {
	groups: ContentDuplicateGroup[];
	changes: ContentDuplicateRepairChange[];
	references: DuplicateReferenceReview[];
	referenceScanComplete: boolean;
	blockedReasons: string[];
	repairable: boolean;
	fingerprint: string;
}

export interface ContentDuplicateRepairResult {
	repairedFiles: number;
	changes: ContentDuplicateRepairChange[];
	references: DuplicateReferenceReview[];
	remainingGroups: ContentDuplicateGroup[];
}

function normalizeRelativePath(rootDir: string, path: string): string {
	return relative(rootDir, path).split(sep).join("/");
}

function sha256(value: string | Uint8Array): string {
	return new Bun.CryptoHasher("sha256").update(value).digest("hex");
}

interface FileOwnershipIdentity {
	device: bigint;
	inode: bigint;
	contentHash: string;
}

async function readFileOwnershipIdentity(path: string): Promise<FileOwnershipIdentity> {
	const [stats, content] = await Promise.all([lstat(path, { bigint: true }), Bun.file(path).arrayBuffer()]);
	return {
		device: stats.dev,
		inode: stats.ino,
		contentHash: sha256(new Uint8Array(content)),
	};
}

function isSameOwnedFile(left: FileOwnershipIdentity, right: FileOwnershipIdentity): boolean {
	return left.device === right.device && left.inode === right.inode && left.contentHash === right.contentHash;
}

function withLocation(task: Task, location: DuplicateTaskLocation, rootDir: string): Task {
	return {
		...task,
		filePath: task.filePath ? normalizeRelativePath(rootDir, task.filePath) : undefined,
		source: location === "archived" ? "archived" : "local",
	};
}

export async function findLocalDuplicateTaskIds(core: Core, lists?: WorkingCopyTaskLists): Promise<DuplicateGroup[]> {
	const [activeTasks, archivedTasks] = lists
		? [lists.activeTasks, lists.archivedTasks]
		: await Promise.all([core.filesystem.listTasks(), core.filesystem.listArchivedTasks()]);
	return detectDuplicateTaskIds([
		...activeTasks.map((task) => withLocation(task, "active", core.filesystem.rootDir)),
		...archivedTasks.map((task) => withLocation(task, "archived", core.filesystem.rootDir)),
	]);
}

export async function findCrossBranchDuplicateTaskIds(
	core: Core,
	snapshot?: TaskCorpusSnapshot,
): Promise<CrossBranchDuplicateFinding[]> {
	const corpus = snapshot ?? (await core.getContentStore()).getTaskCorpusSnapshot();
	if (!corpus.identityIndex || corpus.config?.checkActiveBranches === false) return [];
	const findings: CrossBranchDuplicateFinding[] = [];
	const currentBranch = (await core.gitOps.getCurrentBranch()) || "current";
	for (const [id, records] of corpus.identityIndex.getConflictingRecords()) {
		if (records.every((record) => record.workingCopy)) continue;
		const locations = records.map((record) => ({
			branch: record.workingCopy ? currentBranch : record.branch,
			path: record.workingCopy ? normalizeRelativePath(core.filesystem.rootDir, record.path) : record.path,
			state: record.type === "archived" ? ("archived" as const) : ("active" as const),
		}));
		locations.sort((left, right) => `${left.branch}:${left.path}`.localeCompare(`${right.branch}:${right.path}`));
		findings.push({ id, locations });
	}
	return findings.sort((left, right) => left.id.localeCompare(right.id, undefined, { numeric: true }));
}

function getTaskLocation(task: Task): DuplicateTaskLocation {
	return task.source === "archived" ? "archived" : "active";
}

function matchesConfiguredPadding(taskId: string, zeroPaddedIds?: number): boolean {
	const body = taskId.replace(/^[A-Za-z]+-/, "");
	const segments = body.split(".");
	if (!segments.every((segment) => /^\d+$/.test(segment))) return false;
	if (zeroPaddedIds && zeroPaddedIds > 0) {
		return segments.every((segment, index) => segment.length === (index === 0 ? zeroPaddedIds : 2));
	}
	return segments.every((segment) => (segment.replace(/^0+/, "") || "0") === segment);
}

/**
 * How strongly a record holds a contested ID; the lowest keeps it and the others are renumbered.
 *
 * A task on the board comes first. Among archived records, one stored outside the archive folder
 * comes next: those folders always reserved their IDs, while a record already in the archive
 * folder can date from when archiving released the ID, which is how the collision arose.
 */
function idPriority(task: Task, archiveDirectory: string): number {
	if (getTaskLocation(task) === "active") return 0;
	return dirname(task.filePath ?? "")
		.split(sep)
		.join("/") === archiveDirectory
		? 2
		: 1;
}

function sortGroupTasks(tasks: Task[], archiveDirectory: string, zeroPaddedIds?: number): Task[] {
	return [...tasks].sort((left, right) => {
		const priorityOrder = idPriority(left, archiveDirectory) - idPriority(right, archiveDirectory);
		if (priorityOrder !== 0) return priorityOrder;
		const leftMatchesPadding = matchesConfiguredPadding(left.id, zeroPaddedIds);
		const rightMatchesPadding = matchesConfiguredPadding(right.id, zeroPaddedIds);
		if (leftMatchesPadding !== rightMatchesPadding) return leftMatchesPadding ? -1 : 1;
		return (left.filePath ?? left.title).localeCompare(right.filePath ?? right.title);
	});
}

function validateGroupParent(group: DuplicateGroup): { parentId?: string; blockedReasons: string[] } {
	const parentSeparator = group.id.lastIndexOf(".");
	if (parentSeparator < 0) return { blockedReasons: [] };

	const expectedParentId = group.id.slice(0, parentSeparator);
	const blockedReasons: string[] = [];
	let parentId: string | undefined;
	for (const task of group.tasks) {
		const taskPath = task.filePath ?? task.title;
		if (!task.parentTaskId) {
			blockedReasons.push(`${taskPath}: subtask ${task.id} has no parent_task_id; automatic repair is blocked.`);
			continue;
		}
		if (canonicalTaskId(task.parentTaskId) !== expectedParentId) {
			blockedReasons.push(
				`${taskPath}: subtask ${task.id} has parent_task_id ${task.parentTaskId}, expected ${expectedParentId}; automatic repair is blocked.`,
			);
			continue;
		}
		parentId ??= task.parentTaskId;
	}
	return { parentId, blockedReasons };
}

async function allocateRepairId(
	_core: Core,
	parentId: string | undefined,
	existingIds: string[],
	plannedIds: string[],
	taskPrefix: string,
	zeroPaddedIds?: number,
): Promise<string> {
	const occupiedIds = [...existingIds, ...plannedIds];
	let nextId: string;
	if (parentId) {
		// Take the parent ID from the parent's own file, as task creation does: the new ID copies its zero padding.
		const storedParentId = existingIds.find((id) => taskIdsEqual(parentId, id)) ?? parentId;
		nextId = generateNextSubtaskId(occupiedIds, storedParentId, taskPrefix, zeroPaddedIds);
	} else {
		nextId = generateNextId(occupiedIds, taskPrefix, zeroPaddedIds);
	}
	if (occupiedIds.some((occupiedId) => canonicalTaskId(occupiedId) === canonicalTaskId(nextId))) {
		throw new Error(`Could not allocate an unused repair ID after ${nextId}.`);
	}
	return nextId;
}

function buildTargetPath(sourcePath: string, oldId: string, newId: string): string | null {
	const filename = basename(sourcePath);
	const separatorIndex = filename.indexOf(" - ");
	if (separatorIndex < 0 || canonicalTaskId(filename.slice(0, separatorIndex)) !== canonicalTaskId(oldId)) return null;
	return join(dirname(sourcePath), `${idForFilename(newId)}${filename.slice(separatorIndex)}`)
		.split(sep)
		.join("/");
}

function absoluteProjectPath(rootDir: string, projectPath: string): string {
	const absolute = resolve(rootDir, projectPath);
	const rootPrefix = `${resolve(rootDir)}${sep}`;
	if (absolute !== resolve(rootDir) && !absolute.startsWith(rootPrefix)) {
		throw new Error(`Repair path escapes the project root: ${projectPath}`);
	}
	return absolute;
}

function replaceFrontmatterRecordId(
	content: string,
	expectedId: string,
	newId: string,
	canonicalize: (id: string) => string,
	recordLabel: string,
): string {
	const delimiters = Array.from(content.matchAll(/^---(?:\r?\n|$)/gm));
	const opening = delimiters[0];
	const closing = delimiters[1];
	if (opening?.index !== 0) {
		throw new Error(`${recordLabel} file has no YAML frontmatter.`);
	}
	if (!closing || closing.index === undefined) {
		throw new Error(`${recordLabel} file has unterminated YAML frontmatter.`);
	}
	const frontmatterStart = opening[0].length;
	const frontmatter = content.slice(frontmatterStart, closing.index);
	const idLines = Array.from(frontmatter.matchAll(/^id\s*:[^\r\n]*/gm));
	if (idLines.length !== 1) {
		throw new Error(`${recordLabel} frontmatter must contain exactly one top-level id field; found ${idLines.length}.`);
	}
	const idLine = idLines[0];
	if (!idLine || idLine.index === undefined) {
		throw new Error(`${recordLabel} frontmatter id field could not be located safely.`);
	}
	const line = idLine[0];
	const match = line.match(/^(id\s*:\s*)([^#]*?)(\s+#.*)?$/);
	if (!match) throw new Error(`${recordLabel} frontmatter id field could not be updated safely.`);
	const rawValue = (match[2] ?? "").trim();
	const idStart = frontmatterStart + idLine.index;
	if (/^[>|][+-]?$/.test(rawValue)) {
		const continuation = content.slice(idStart + line.length, closing.index).match(/^((?:\r?\n[ \t]+[^\r\n]*)+)/)?.[1];
		const indentation = continuation?.match(/^\r?\n([ \t]+)/)?.[1];
		if (!continuation || !indentation) {
			throw new Error(`${recordLabel} frontmatter block id field has no value.`);
		}
		const currentValue = continuation
			.split(/\r?\n/)
			.map((part) => part.trim())
			.join("");
		if (canonicalize(currentValue) !== canonicalize(expectedId)) {
			throw new Error(`${recordLabel} frontmatter id ${currentValue || "(empty)"} does not match ${expectedId}.`);
		}
		const newline = continuation.startsWith("\r\n") ? "\r\n" : "\n";
		const replacement = `${line}${newline}${indentation}${newId}`;
		return `${content.slice(0, idStart)}${replacement}${content.slice(idStart + line.length + continuation.length)}`;
	}
	const quote =
		rawValue.length >= 2 && rawValue[0] === rawValue.at(-1) && /['"]/.test(rawValue[0] ?? "") ? rawValue[0] : "";
	const currentValue = quote ? rawValue.slice(1, -1) : rawValue;
	if (canonicalize(currentValue) !== canonicalize(expectedId)) {
		throw new Error(`${recordLabel} frontmatter id ${currentValue || "(empty)"} does not match ${expectedId}.`);
	}
	const replacement = `${match[1]}${quote}${newId}${quote}${match[3] ?? ""}`;
	return `${content.slice(0, idStart)}${replacement}${content.slice(idStart + line.length)}`;
}

function replaceFrontmatterTaskId(content: string, expectedId: string, newId: string): string {
	return replaceFrontmatterRecordId(content, expectedId, newId, canonicalTaskId, "Task");
}

interface DuplicateReferenceScanResult {
	references: DuplicateReferenceReview[];
	failures: string[];
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function findReferenceReviews(core: Core, groupIds: string[]): Promise<DuplicateReferenceScanResult> {
	if (groupIds.length === 0) return { references: [], failures: [] };
	const canonicalIds = new Set(groupIds.map((id) => canonicalTaskId(id)));
	const legacyPatterns = groupIds
		.filter((id) => !isNumericTaskId(id))
		.map((id) => new RegExp(`(?<![A-Za-z0-9._-])${escapeRegex(id)}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`, "gi"));
	let files: string[];
	try {
		files = await Array.fromAsync(
			new Bun.Glob("**/*.md").scan({ cwd: core.filesystem.backlogDir, followSymlinks: true }),
		);
	} catch (error) {
		return {
			references: [],
			failures: [`Reference scan failed under ${core.filesystem.backlogDirName}: ${errorMessage(error)}`],
		};
	}

	const reviews: DuplicateReferenceReview[] = [];
	const failures: string[] = [];
	const numericTokenPattern = /\b[A-Za-z]+-\d+(?:\.\d+)*\b/g;
	for (const file of files.sort((left, right) => left.localeCompare(right))) {
		const projectPath = normalizeRelativePath(core.filesystem.rootDir, join(core.filesystem.backlogDir, file));
		let content: string;
		try {
			content = await Bun.file(join(core.filesystem.backlogDir, file)).text();
		} catch (error) {
			failures.push(`Reference scan could not read ${projectPath}: ${errorMessage(error)}`);
			continue;
		}
		const lines = content.split(/\r?\n/);
		let inFrontmatter = lines[0] === "---";
		for (let index = 0; index < lines.length; index += 1) {
			const line = lines[index] ?? "";
			if (index > 0 && inFrontmatter && line === "---") {
				inFrontmatter = false;
				continue;
			}
			if (inFrontmatter && /^id\s*:/.test(line)) continue;
			const candidates = Array.from(line.matchAll(numericTokenPattern), (match) => match[0]);
			for (const pattern of legacyPatterns) {
				candidates.push(...Array.from(line.matchAll(pattern), (match) => match[0]));
			}
			const ids = candidates.filter((id) => canonicalIds.has(canonicalTaskId(id)));
			const uniqueIds = [...new Set(ids.map((id) => canonicalTaskId(id)))];
			if (uniqueIds.length === 0) continue;
			reviews.push({
				path: projectPath,
				line: index + 1,
				text: line.trim().slice(0, 240),
				ids: uniqueIds,
			});
		}
	}
	return { references: reviews, failures };
}

export async function previewDuplicateTaskIdRepair(
	core: Core,
	options: { includeBranches?: boolean } = {},
	snapshot?: TaskCorpusSnapshot,
): Promise<DuplicateRepairPlan> {
	const groups = await findLocalDuplicateTaskIds(core, snapshot);
	const crossBranchFindings = options.includeBranches ? await findCrossBranchDuplicateTaskIds(core, snapshot) : [];
	const blockedReasons: string[] = [];
	const changes: DuplicateRepairChange[] = [];
	const [activeTasks, archivedTasks, config] = await Promise.all([
		snapshot ? Promise.resolve(snapshot.activeTasks) : core.filesystem.listTasks(),
		snapshot ? Promise.resolve(snapshot.archivedTasks) : core.filesystem.listArchivedTasks(),
		core.filesystem.loadConfig(),
	]);
	if (groups.length > 0) {
		// A duplicate gets the next free ID, but the ID of an unreadable file is unknown and could be that one.
		const unreadable = await core.filesystem.findUnreadableTaskFiles({ activeTasks, archivedTasks });
		blockedReasons.push(...unreadable.map(({ path }) => `Unreadable task file ${path} blocks safe repair.`));
	}
	const existingIds = [...activeTasks, ...archivedTasks].map((task) => task.id);
	const plannedIds: string[] = [];
	const archiveDirectory = normalizeRelativePath(core.filesystem.rootDir, core.filesystem.archiveTasksDir);

	for (const group of groups) {
		const tasks = sortGroupTasks(group.tasks, archiveDirectory, config?.zeroPaddedIds);
		const parentValidation = validateGroupParent(group);
		if (parentValidation.blockedReasons.length > 0) {
			blockedReasons.push(...parentValidation.blockedReasons);
			continue;
		}
		for (const task of tasks.slice(1)) {
			if (!task.filePath) {
				blockedReasons.push(`${group.id}: ${task.title} has no local file path.`);
				continue;
			}
			const nextId = await allocateRepairId(
				core,
				parentValidation.parentId,
				existingIds,
				plannedIds,
				config?.prefixes?.task ?? "task",
				config?.zeroPaddedIds,
			);
			const targetPath = buildTargetPath(task.filePath, task.id, nextId);
			if (!targetPath) {
				blockedReasons.push(`${task.filePath}: filename and frontmatter ID do not identify the same task.`);
				continue;
			}
			const sourcePath = absoluteProjectPath(core.filesystem.rootDir, task.filePath);
			const targetAbsolutePath = absoluteProjectPath(core.filesystem.rootDir, targetPath);
			const content = await Bun.file(sourcePath)
				.text()
				.catch(() => "");
			if (!content) {
				blockedReasons.push(`${task.filePath}: task file could not be read.`);
				continue;
			}
			try {
				replaceFrontmatterTaskId(content, task.id, nextId);
			} catch (error) {
				blockedReasons.push(`${task.filePath}: ${error instanceof Error ? error.message : String(error)}`);
				continue;
			}
			if (await Bun.file(targetAbsolutePath).exists()) {
				blockedReasons.push(`${targetPath}: target file already exists.`);
				continue;
			}
			changes.push({
				sourcePath: task.filePath,
				targetPath,
				oldId: task.id,
				newId: nextId,
				title: task.title,
				location: getTaskLocation(task),
				sourceHash: sha256(content),
			});
			plannedIds.push(nextId);
		}
	}

	const duplicateFileCount = groups.reduce((total, group) => total + group.tasks.length - 1, 0);
	if (changes.length !== duplicateFileCount) {
		blockedReasons.push(
			`Expected ${duplicateFileCount} duplicate ${duplicateFileCount === 1 ? "file" : "files"} to be repairable, but prepared ${changes.length}.`,
		);
	}
	const targetPaths = changes.map((change) => change.targetPath);
	if (new Set(targetPaths).size !== targetPaths.length) {
		blockedReasons.push("Repair would create duplicate target paths.");
	}

	const referenceScan = await findReferenceReviews(
		core,
		groups.map((group) => group.id),
	);
	blockedReasons.push(...referenceScan.failures);
	const uniqueBlockedReasons = [...new Set(blockedReasons)];
	const fingerprint = sha256(
		JSON.stringify({
			groups: groups.map((group) => ({ id: group.id, paths: group.tasks.map((task) => task.filePath) })),
			changes,
			referenceScan,
		}),
	);
	return {
		groups,
		crossBranchFindings,
		changes,
		references: referenceScan.references,
		referenceScanComplete: referenceScan.failures.length === 0,
		blockedReasons: uniqueBlockedReasons,
		repairable: groups.length > 0 && uniqueBlockedReasons.length === 0,
		fingerprint,
	};
}

async function removeIfPresent(path: string): Promise<void> {
	try {
		await unlink(path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException | undefined)?.code !== "ENOENT") throw error;
	}
}

/** @internal Installs a file under a new name without replacing an existing destination. */
export async function installFileNoReplace(sourcePath: string, targetPath: string): Promise<void> {
	// A hard link atomically claims the destination name and fails with EEXIST if an external
	// writer won. Repair stages its files in the target's directory, so its links stay on one
	// filesystem.
	await link(sourcePath, targetPath);
}

interface InstalledRepairFile {
	targetPath: string;
	identity: FileOwnershipIdentity;
}

async function rollbackInstalledFile(rootDir: string, installed: InstalledRepairFile): Promise<string | null> {
	const targetProjectPath = normalizeRelativePath(rootDir, installed.targetPath);
	let recoveryDirectory: string;
	try {
		recoveryDirectory = await mkdtemp(join(dirname(installed.targetPath), ".backlog-doctor-rollback-"));
	} catch (error) {
		return `Could not prepare recovery storage for ${targetProjectPath}: ${errorMessage(error)}. The target was left in place.`;
	}
	const recoveryPath = join(recoveryDirectory, basename(installed.targetPath));
	const recoveryProjectPath = normalizeRelativePath(rootDir, recoveryPath);
	try {
		await rename(installed.targetPath, recoveryPath);
	} catch (error) {
		await rmdir(recoveryDirectory).catch(() => {});
		if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return null;
		return `Could not secure ${targetProjectPath} for ownership-safe rollback: ${errorMessage(error)}. The target was left in place.`;
	}

	let recoveredIdentity: FileOwnershipIdentity;
	try {
		recoveredIdentity = await readFileOwnershipIdentity(recoveryPath);
	} catch (error) {
		return `Could not verify ${targetProjectPath} during rollback: ${errorMessage(error)}. Preserved its content at ${recoveryProjectPath}.`;
	}

	if (isSameOwnedFile(installed.identity, recoveredIdentity)) {
		try {
			await unlink(recoveryPath);
		} catch (error) {
			return `Could not remove the transaction-owned target ${targetProjectPath}: ${errorMessage(error)}. Preserved it at ${recoveryProjectPath}.`;
		}
		try {
			await rmdir(recoveryDirectory);
			return null;
		} catch (error) {
			return `Removed the transaction-owned target ${targetProjectPath}, but could not remove empty recovery directory ${normalizeRelativePath(rootDir, recoveryDirectory)}: ${errorMessage(error)}.`;
		}
	}

	try {
		await installFileNoReplace(recoveryPath, installed.targetPath);
	} catch (error) {
		if ((error as NodeJS.ErrnoException | undefined)?.code === "EEXIST") {
			return `Target ${targetProjectPath} changed during repair, and another file now occupies that path. Preserved the concurrent content at ${recoveryProjectPath}.`;
		}
		return `Target ${targetProjectPath} changed during repair. Could not restore it without replacement: ${errorMessage(error)}. Preserved the concurrent content at ${recoveryProjectPath}.`;
	}

	try {
		await unlink(recoveryPath);
	} catch (error) {
		return `Target ${targetProjectPath} changed during repair. Preserved the concurrent content at its original path and retained recovery copy ${recoveryProjectPath}: ${errorMessage(error)}.`;
	}
	try {
		await rmdir(recoveryDirectory);
		return `Target ${targetProjectPath} changed during repair. Preserved the concurrent content at its original path.`;
	} catch (error) {
		return `Target ${targetProjectPath} changed during repair. Preserved the concurrent content at its original path, but could not remove empty recovery directory ${normalizeRelativePath(rootDir, recoveryDirectory)}: ${errorMessage(error)}.`;
	}
}

async function restoreBackupNoReplace(
	rootDir: string,
	backup: { sourcePath: string; backupPath: string },
): Promise<string | null> {
	const sourceProjectPath = normalizeRelativePath(rootDir, backup.sourcePath);
	const backupProjectPath = normalizeRelativePath(rootDir, backup.backupPath);
	try {
		await installFileNoReplace(backup.backupPath, backup.sourcePath);
	} catch (error) {
		if ((error as NodeJS.ErrnoException | undefined)?.code === "EEXIST") {
			return `Source ${sourceProjectPath} was recreated during repair. Preserved the concurrent source and original backup at ${backupProjectPath}; reconcile them manually.`;
		}
		return `Could not restore ${sourceProjectPath} without replacement: ${errorMessage(error)}. Preserved the original backup at ${backupProjectPath}.`;
	}

	try {
		await unlink(backup.backupPath);
		return null;
	} catch (error) {
		return `Restored ${sourceProjectPath}, but could not remove recovery backup ${backupProjectPath}: ${errorMessage(error)}.`;
	}
}

interface PreparedRepairItem {
	sourcePath: string;
	targetPath: string;
	content: string;
	stagedPath: string;
	backupPath: string;
}

async function runStagedRepairTransaction(
	rootDir: string,
	prepared: PreparedRepairItem[],
	verifyAfterInstall: () => Promise<void>,
	installFileOption?: (stagedPath: string, targetPath: string, index: number) => Promise<void>,
): Promise<void> {
	const staged: string[] = [];
	const stagedIdentities = new Map<string, FileOwnershipIdentity>();
	const backups: Array<{ sourcePath: string; backupPath: string }> = [];
	const installed: InstalledRepairFile[] = [];
	const installFile =
		installFileOption ??
		(async (stagedPath: string, targetPath: string) => {
			await installFileNoReplace(stagedPath, targetPath);
		});
	try {
		for (const item of prepared) {
			await Bun.write(item.stagedPath, item.content);
			staged.push(item.stagedPath);
			stagedIdentities.set(item.stagedPath, await readFileOwnershipIdentity(item.stagedPath));
		}
		for (const item of prepared) {
			await rename(item.sourcePath, item.backupPath);
			backups.push({ sourcePath: item.sourcePath, backupPath: item.backupPath });
		}
		for (const [index, item] of prepared.entries()) {
			try {
				await installFile(item.stagedPath, item.targetPath, index);
			} catch (error) {
				if ((error as NodeJS.ErrnoException | undefined)?.code === "EEXIST") {
					throw new Error(`${item.targetPath} now exists; no files were changed.`);
				}
				throw error;
			}
			const identity = stagedIdentities.get(item.stagedPath);
			if (!identity) throw new Error(`Could not verify staged repair file ${item.stagedPath}.`);
			installed.push({ targetPath: item.targetPath, identity });
			await unlink(item.stagedPath);
		}

		await verifyAfterInstall();

		for (const item of backups) await removeIfPresent(item.backupPath).catch(() => {});
	} catch (error) {
		const rollbackIssues: string[] = [];
		for (const item of installed.reverse()) {
			const issue = await rollbackInstalledFile(rootDir, item).catch(
				(rollbackError) =>
					`Could not roll back ${normalizeRelativePath(rootDir, item.targetPath)}: ${errorMessage(rollbackError)}.`,
			);
			if (issue) rollbackIssues.push(issue);
		}
		for (const item of backups.reverse()) {
			const issue = await restoreBackupNoReplace(rootDir, item).catch(
				(rollbackError) =>
					`Could not restore ${normalizeRelativePath(rootDir, item.sourcePath)}: ${errorMessage(rollbackError)}. Preserved backup ${normalizeRelativePath(rootDir, item.backupPath)}.`,
			);
			if (issue) rollbackIssues.push(issue);
		}
		for (const path of staged) await removeIfPresent(path).catch(() => {});
		if (rollbackIssues.length > 0) {
			throw new Error(
				`Repair failed: ${errorMessage(error)}\nRollback preserved concurrent changes instead of overwriting them:\n${rollbackIssues.map((issue) => `- ${issue}`).join("\n")}`,
				{ cause: error },
			);
		}
		throw error;
	}
}

export async function applyDuplicateTaskIdRepair(
	core: Core,
	expectedFingerprint: string,
	options: {
		installFile?: (stagedPath: string, targetPath: string, index: number) => Promise<void>;
	} = {},
): Promise<DuplicateRepairResult> {
	return await core.withCreateLock(async () => {
		const plan = await previewDuplicateTaskIdRepair(core);
		if (plan.fingerprint !== expectedFingerprint) {
			throw new Error("Duplicate task files changed after the preview. Run 'backlog doctor' again before repairing.");
		}
		if (!plan.repairable) {
			throw new Error(plan.blockedReasons.join("\n") || "No duplicate task IDs are available to repair.");
		}

		const transactionId = `${process.pid}-${Date.now()}`;
		const prepared = await Promise.all(
			plan.changes.map(async (change, index) => {
				const sourcePath = absoluteProjectPath(core.filesystem.rootDir, change.sourcePath);
				const targetPath = absoluteProjectPath(core.filesystem.rootDir, change.targetPath);
				const content = await Bun.file(sourcePath).text();
				if (sha256(content) !== change.sourceHash) {
					throw new Error(`${change.sourcePath} changed after the preview.`);
				}
				if (await Bun.file(targetPath).exists()) {
					throw new Error(`${change.targetPath} now exists; no files were changed.`);
				}
				return {
					sourcePath,
					targetPath,
					content: replaceFrontmatterTaskId(content, change.oldId, change.newId),
					// A valid task filename can already use the filesystem's full filename limit.
					stagedPath: join(dirname(targetPath), `.backlog-doctor-${transactionId}-${index}.tmp`),
					backupPath: join(dirname(sourcePath), `.backlog-doctor-${transactionId}-${index}.bak`),
				};
			}),
		);

		let remainingGroups: DuplicateGroup[] = [];
		await runStagedRepairTransaction(
			core.filesystem.rootDir,
			prepared,
			async () => {
				remainingGroups = await findLocalDuplicateTaskIds(core);
				if (remainingGroups.length > 0) {
					throw new Error("Repair verification still found duplicate task IDs.");
				}
			},
			options.installFile,
		);
		return {
			repairedFiles: plan.changes.length,
			changes: plan.changes,
			references: plan.references,
			remainingGroups,
		};
	});
}

function canonicalContentId(kind: ContentRecordKind, id: string): string {
	const key = kind === "document" ? documentIdKey(id) : decisionIdKey(id);
	return key ?? id.trim().toLowerCase();
}

function contentFilenameMatchesId(kind: ContentRecordKind, projectPath: string, id: string): boolean {
	const filename = basename(projectPath);
	const sepIndex = filename.indexOf(" - ");
	if (sepIndex < 0) return false;
	return canonicalContentId(kind, filename.slice(0, sepIndex)) === canonicalContentId(kind, id);
}

function sortContentGroupRecords(
	kind: ContentRecordKind,
	records: ContentDuplicateRecordItem[],
	zeroPaddedIds?: number,
): ContentDuplicateRecordItem[] {
	return [...records].sort((left, right) => {
		if (left.archived !== right.archived) return left.archived ? 1 : -1;
		const leftPadding = matchesConfiguredPadding(left.id, zeroPaddedIds);
		const rightPadding = matchesConfiguredPadding(right.id, zeroPaddedIds);
		if (leftPadding !== rightPadding) return leftPadding ? -1 : 1;
		const leftNamed = contentFilenameMatchesId(kind, left.projectPath, left.id);
		const rightNamed = contentFilenameMatchesId(kind, right.projectPath, right.id);
		if (leftNamed !== rightNamed) return leftNamed ? -1 : 1;
		return left.projectPath.localeCompare(right.projectPath);
	});
}

function buildContentTargetPath(
	core: Core,
	kind: ContentRecordKind,
	item: ContentDuplicateRecordItem,
	newId: string,
): string | null {
	const filename = basename(item.projectPath);
	const sepIndex = filename.indexOf(" - ");
	const normalizedNewId = idForFilename(newId);
	if (sepIndex > 0 && canonicalContentId(kind, filename.slice(0, sepIndex)) === canonicalContentId(kind, item.id)) {
		return join(dirname(item.projectPath), `${normalizedNewId}${filename.slice(sepIndex)}`)
			.split(sep)
			.join("/");
	}
	const fallbackTitle = item.title.trim() || basename(filename, ".md");
	const sanitized = core.filesystem.sanitizeFilename(fallbackTitle);
	if (!sanitized) return null;
	return join(dirname(item.projectPath), `${normalizedNewId} - ${sanitized}.md`).split(sep).join("/");
}

export async function findLocalDuplicateContentIds(
	core: Core,
	zeroPaddedIds?: number,
): Promise<{ groups: ContentDuplicateGroup[]; blockedUnreadable: string[] }> {
	const unreadableDocs: string[] = [];
	const unreadableArchivedDocs: string[] = [];
	const unreadableDecisions: string[] = [];
	const unreadableArchivedDecisions: string[] = [];
	const [docs, archivedDocs, decisions, archivedDecisions] = await Promise.all([
		core.filesystem.listDocuments(unreadableDocs),
		core.filesystem.listArchivedDocuments(unreadableArchivedDocs),
		core.filesystem.listDecisions(unreadableDecisions),
		core.filesystem.listArchivedDecisions(unreadableArchivedDecisions),
	]);
	const backlogDir = core.filesystem.backlogDirName;
	const locate = (dir: string, path: string) => (path ? `${backlogDir}/${dir}/${path}` : `${backlogDir}/${dir}`);

	const docItems: ContentDuplicateRecordItem[] = [
		...docs
			.filter((doc) => doc.kind !== "file" && Boolean(documentIdKey(doc.id)))
			.map((doc) => ({
				id: doc.id,
				title: doc.title,
				projectPath: locate(DEFAULT_DIRECTORIES.DOCS, doc.path ?? ""),
				archived: false,
			})),
		...archivedDocs
			.filter((doc) => Boolean(documentIdKey(doc.id)))
			.map((doc) => ({
				id: doc.id,
				title: doc.title,
				projectPath: locate(DEFAULT_DIRECTORIES.ARCHIVE_DOCS, doc.path ?? ""),
				archived: true,
			})),
	];

	const decisionItems: ContentDuplicateRecordItem[] = [
		...decisions
			.filter((dec) => Boolean(decisionIdKey(dec.id)))
			.map((dec) => ({
				id: dec.id,
				title: dec.title,
				projectPath: locate(DEFAULT_DIRECTORIES.DECISIONS, dec.path ?? ""),
				archived: false,
			})),
		...archivedDecisions
			.filter((dec) => Boolean(decisionIdKey(dec.id)))
			.map((dec) => ({
				id: dec.id,
				title: dec.title,
				projectPath: locate(DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS, dec.path ?? ""),
				archived: true,
			})),
	];

	const collectGroups = (kind: ContentRecordKind, items: ContentDuplicateRecordItem[]): ContentDuplicateGroup[] => {
		const byKey = new Map<string, ContentDuplicateRecordItem[]>();
		for (const item of items) {
			const key = canonicalContentId(kind, item.id);
			const bucket = byKey.get(key) ?? [];
			bucket.push(item);
			byKey.set(key, bucket);
		}
		const groups: ContentDuplicateGroup[] = [];
		for (const [id, records] of byKey) {
			if (records.length < 2) continue;
			const ordered = sortContentGroupRecords(kind, records, zeroPaddedIds);
			const keeper = ordered[0];
			if (!keeper) continue;
			groups.push({ kind, id, keeperPath: keeper.projectPath, records: ordered });
		}
		return groups.sort((left, right) => left.id.localeCompare(right.id, undefined, { numeric: true }));
	};

	const docGroups = collectGroups("document", docItems);
	const decisionGroups = collectGroups("decision", decisionItems);
	const blockedUnreadable: string[] = [];
	if (docGroups.length > 0) {
		for (const path of unreadableDocs) {
			blockedUnreadable.push(`Unreadable document file ${locate(DEFAULT_DIRECTORIES.DOCS, path)} blocks safe repair.`);
		}
		for (const path of unreadableArchivedDocs) {
			blockedUnreadable.push(
				`Unreadable archived document file ${locate(DEFAULT_DIRECTORIES.ARCHIVE_DOCS, path)} blocks safe repair.`,
			);
		}
	}
	if (decisionGroups.length > 0) {
		for (const path of unreadableDecisions) {
			blockedUnreadable.push(
				`Unreadable decision file ${locate(DEFAULT_DIRECTORIES.DECISIONS, path)} blocks safe repair.`,
			);
		}
		for (const path of unreadableArchivedDecisions) {
			blockedUnreadable.push(
				`Unreadable archived decision file ${locate(DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS, path)} blocks safe repair.`,
			);
		}
	}

	return { groups: [...docGroups, ...decisionGroups], blockedUnreadable };
}

export async function previewDuplicateContentIdRepair(core: Core): Promise<ContentDuplicateRepairPlan> {
	const config = await core.filesystem.loadConfig();
	const { groups, blockedUnreadable } = await findLocalDuplicateContentIds(core, config?.zeroPaddedIds);
	const blockedReasons: string[] = [...blockedUnreadable];
	const changes: ContentDuplicateRepairChange[] = [];

	const hasDocGroups = groups.some((group) => group.kind === "document");
	const hasDecisionGroups = groups.some((group) => group.kind === "decision");
	const [existingDocIds, existingDecisionIds] = await Promise.all([
		hasDocGroups ? core.getOccupiedIds(EntityType.Document) : Promise.resolve([]),
		hasDecisionGroups ? core.getOccupiedIds(EntityType.Decision) : Promise.resolve([]),
	]);
	const plannedByKind: Record<ContentRecordKind, string[]> = { document: [], decision: [] };
	const existingByKind: Record<ContentRecordKind, string[]> = {
		document: existingDocIds,
		decision: existingDecisionIds,
	};

	for (const group of groups) {
		const prefix = group.kind === "document" ? "doc" : "decision";
		const label = group.kind === "document" ? "Document" : "Decision";
		const canonicalize = (value: string) => canonicalContentId(group.kind, value);
		for (const item of group.records.slice(1)) {
			const occupied = [...existingByKind[group.kind], ...plannedByKind[group.kind]];
			const nextId = generateNextId(occupied, prefix, config?.zeroPaddedIds).toLowerCase();
			const targetPath = buildContentTargetPath(core, group.kind, item, nextId);
			if (!targetPath) {
				blockedReasons.push(`${item.projectPath}: could not construct a valid ${group.kind} filename.`);
				continue;
			}
			const sourcePath = absoluteProjectPath(core.filesystem.rootDir, item.projectPath);
			const targetAbsolutePath = absoluteProjectPath(core.filesystem.rootDir, targetPath);
			const content = await Bun.file(sourcePath)
				.text()
				.catch(() => "");
			if (!content) {
				blockedReasons.push(`${item.projectPath}: ${group.kind} file could not be read.`);
				continue;
			}
			try {
				replaceFrontmatterRecordId(content, item.id, nextId, canonicalize, label);
			} catch (error) {
				blockedReasons.push(`${item.projectPath}: ${errorMessage(error)}`);
				continue;
			}
			if (await Bun.file(targetAbsolutePath).exists()) {
				blockedReasons.push(`${targetPath}: target file already exists.`);
				continue;
			}
			changes.push({
				kind: group.kind,
				sourcePath: item.projectPath,
				targetPath,
				oldId: item.id,
				newId: nextId,
				title: item.title,
				location: item.archived ? "archived" : "active",
				sourceHash: sha256(content),
			});
			plannedByKind[group.kind].push(nextId);
		}
	}

	const duplicateFileCount = groups.reduce((total, group) => total + group.records.length - 1, 0);
	if (changes.length !== duplicateFileCount) {
		blockedReasons.push(
			`Expected ${duplicateFileCount} duplicate ${duplicateFileCount === 1 ? "file" : "files"} to be repairable, but prepared ${changes.length}.`,
		);
	}
	const targetPaths = changes.map((change) => change.targetPath);
	if (new Set(targetPaths).size !== targetPaths.length) {
		blockedReasons.push("Repair would create duplicate target paths.");
	}

	const referenceScan = await findReferenceReviews(
		core,
		groups.map((group) => group.id),
	);
	blockedReasons.push(...referenceScan.failures);
	const uniqueBlockedReasons = [...new Set(blockedReasons)];
	const fingerprint = sha256(
		JSON.stringify({
			groups: groups.map((group) => ({
				kind: group.kind,
				id: group.id,
				paths: group.records.map((item) => item.projectPath),
			})),
			changes,
			referenceScan,
		}),
	);

	return {
		groups,
		changes,
		references: referenceScan.references,
		referenceScanComplete: referenceScan.failures.length === 0,
		blockedReasons: uniqueBlockedReasons,
		repairable: groups.length > 0 && uniqueBlockedReasons.length === 0,
		fingerprint,
	};
}

export async function applyDuplicateContentIdRepair(
	core: Core,
	expectedFingerprint: string,
	options: {
		installFile?: (stagedPath: string, targetPath: string, index: number) => Promise<void>;
	} = {},
): Promise<ContentDuplicateRepairResult> {
	return await core.withCreateLock(async () => {
		const plan = await previewDuplicateContentIdRepair(core);
		if (plan.fingerprint !== expectedFingerprint) {
			throw new Error(
				"Duplicate document or decision files changed after the preview. Run 'backlog doctor' again before repairing.",
			);
		}
		if (!plan.repairable) {
			throw new Error(
				plan.blockedReasons.join("\n") || "No duplicate document or decision IDs are available to repair.",
			);
		}

		const transactionId = `${process.pid}-${Date.now()}-content`;
		const prepared = await Promise.all(
			plan.changes.map(async (change, index) => {
				const sourcePath = absoluteProjectPath(core.filesystem.rootDir, change.sourcePath);
				const targetPath = absoluteProjectPath(core.filesystem.rootDir, change.targetPath);
				const content = await Bun.file(sourcePath).text();
				if (sha256(content) !== change.sourceHash) {
					throw new Error(`${change.sourcePath} changed after the preview.`);
				}
				if (await Bun.file(targetPath).exists()) {
					throw new Error(`${change.targetPath} now exists; no files were changed.`);
				}
				const label = change.kind === "document" ? "Document" : "Decision";
				return {
					sourcePath,
					targetPath,
					content: replaceFrontmatterRecordId(
						content,
						change.oldId,
						change.newId,
						(value) => canonicalContentId(change.kind, value),
						label,
					),
					stagedPath: join(dirname(targetPath), `.backlog-doctor-${transactionId}-${index}.tmp`),
					backupPath: join(dirname(sourcePath), `.backlog-doctor-${transactionId}-${index}.bak`),
				};
			}),
		);

		let remainingGroups: ContentDuplicateGroup[] = [];
		await runStagedRepairTransaction(
			core.filesystem.rootDir,
			prepared,
			async () => {
				const config = await core.filesystem.loadConfig();
				remainingGroups = (await findLocalDuplicateContentIds(core, config?.zeroPaddedIds)).groups;
				if (remainingGroups.length > 0) {
					throw new Error("Repair verification still found duplicate document or decision IDs.");
				}
			},
			options.installFile,
		);
		return {
			repairedFiles: plan.changes.length,
			changes: plan.changes,
			references: plan.references,
			remainingGroups,
		};
	});
}

function mergeDuplicateReferences(
	left: DuplicateReferenceReview[],
	right: DuplicateReferenceReview[],
): DuplicateReferenceReview[] {
	const byLine = new Map<string, DuplicateReferenceReview>();
	for (const reference of [...left, ...right]) {
		const key = `${reference.path}:${reference.line}`;
		const existing = byLine.get(key);
		if (!existing) {
			byLine.set(key, { ...reference, ids: [...reference.ids] });
			continue;
		}
		for (const id of reference.ids) {
			if (!existing.ids.includes(id)) {
				existing.ids.push(id);
			}
		}
	}
	return [...byLine.values()];
}

export function combineDuplicateRepairPlans(
	taskPlan: DuplicateRepairPlan,
	contentPlan: ContentDuplicateRepairPlan,
): DuplicateRepairPlan {
	if (contentPlan.groups.length === 0) {
		return {
			...taskPlan,
			contentGroups: [],
		};
	}

	const taskBlocked = taskPlan.groups.length > 0 ? taskPlan.blockedReasons : [];
	const blockedReasons = [...new Set([...taskBlocked, ...contentPlan.blockedReasons])];
	const totalGroups = taskPlan.groups.length + contentPlan.groups.length;
	const referenceScanComplete =
		(taskPlan.groups.length === 0 || taskPlan.referenceScanComplete) && contentPlan.referenceScanComplete;

	return {
		groups: taskPlan.groups,
		contentGroups: contentPlan.groups,
		crossBranchFindings: taskPlan.crossBranchFindings,
		changes: [...taskPlan.changes, ...contentPlan.changes],
		references: mergeDuplicateReferences(taskPlan.references, contentPlan.references),
		referenceScanComplete,
		blockedReasons,
		repairable: totalGroups > 0 && blockedReasons.length === 0,
		fingerprint: `${taskPlan.fingerprint}:${contentPlan.fingerprint}`,
	};
}
