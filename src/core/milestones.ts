import { rename as moveFile } from "node:fs/promises";
import type { Milestone, MilestoneBucket, MilestoneSummary, Task } from "../types/index.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import { createStatusResolver, isTerminalStatus } from "../utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "../utils/utc-date-display.ts";
import type { Core } from "./backlog.ts";

const NO_MILESTONE_KEY = "__none";

/**
 * Normalize a milestone name/ID by trimming whitespace
 */
export function normalizeMilestoneName(name: string): string {
	return name.trim();
}

/**
 * Get a lowercase key for milestone comparison
 */
export function milestoneKey(name?: string | null): string {
	return normalizeMilestoneName(name ?? "").toLowerCase();
}

/**
 * Collect archived milestone keys, excluding archived titles that are reused by active milestones.
 */
export function collectArchivedMilestoneKeys(archivedMilestones: Milestone[], activeMilestones: Milestone[]): string[] {
	const keys = new Set<string>();
	const activeTitleKeys = new Set(activeMilestones.map((milestone) => milestoneKey(milestone.title)).filter(Boolean));

	for (const milestone of archivedMilestones) {
		const idKey = milestoneKey(milestone.id);
		if (idKey) {
			keys.add(idKey);
		}
		const titleKey = milestoneKey(milestone.title);
		if (titleKey && !activeTitleKeys.has(titleKey)) {
			keys.add(titleKey);
		}
	}

	return Array.from(keys);
}

/**
 * Validate a milestone name for creation
 */
export function validateMilestoneName(name: string, existingMilestones: string[]): string | null {
	const normalizedName = normalizeMilestoneName(name);
	if (!normalizedName) {
		return "Milestone name cannot be empty.";
	}

	const normalizedExisting = existingMilestones.map((milestone) => milestoneKey(milestone)).filter(Boolean);

	if (normalizedExisting.includes(milestoneKey(normalizedName))) {
		return "Milestone already exists.";
	}

	return null;
}

function buildMilestoneAliasMap(
	milestoneEntities: Milestone[],
	archivedMilestones: Milestone[] = [],
): Map<string, string> {
	const aliasMap = new Map<string, string>();
	const collectIdAliasKeys = (value: string): string[] => {
		const idKey = milestoneKey(value);
		if (!idKey) return [];
		const keys = new Set<string>([idKey]);
		if (/^\d+$/.test(value.trim())) {
			const numericAlias = String(Number.parseInt(value.trim(), 10));
			keys.add(numericAlias);
			keys.add(`m-${numericAlias}`);
			return Array.from(keys);
		}
		const idMatch = value.trim().match(/^m-(\d+)$/i);
		if (idMatch?.[1]) {
			const numericAlias = String(Number.parseInt(idMatch[1], 10));
			keys.add(`m-${numericAlias}`);
			keys.add(numericAlias);
		}
		return Array.from(keys);
	};
	const reservedIdKeys = new Set<string>();
	for (const milestone of [...milestoneEntities, ...archivedMilestones]) {
		for (const key of collectIdAliasKeys(milestone.id)) {
			reservedIdKeys.add(key);
		}
	}
	const setAlias = (aliasKey: string, normalizedId: string, allowOverwrite: boolean): void => {
		const existing = aliasMap.get(aliasKey);
		if (!existing) {
			aliasMap.set(aliasKey, normalizedId);
			return;
		}
		if (!allowOverwrite) {
			return;
		}
		const existingKey = existing.toLowerCase();
		const nextKey = normalizedId.toLowerCase();
		const preferredRawId = /^\d+$/.test(aliasKey) ? `m-${aliasKey}` : /^m-\d+$/.test(aliasKey) ? aliasKey : null;
		if (preferredRawId) {
			const existingIsPreferred = existingKey === preferredRawId;
			const nextIsPreferred = nextKey === preferredRawId;
			if (existingIsPreferred && !nextIsPreferred) {
				return;
			}
			if (nextIsPreferred && !existingIsPreferred) {
				aliasMap.set(aliasKey, normalizedId);
			}
			return;
		}
		aliasMap.set(aliasKey, normalizedId);
	};
	const addIdAliases = (normalizedId: string, options?: { allowOverwrite?: boolean }) => {
		const allowOverwrite = options?.allowOverwrite ?? true;
		const idKey = milestoneKey(normalizedId);
		if (idKey) {
			setAlias(idKey, normalizedId, allowOverwrite);
		}
		const idMatch = normalizedId.match(/^m-(\d+)$/i);
		if (!idMatch?.[1]) {
			return;
		}
		const numericAlias = String(Number.parseInt(idMatch[1], 10));
		const canonicalId = `m-${numericAlias}`;
		if (canonicalId) {
			setAlias(canonicalId, normalizedId, allowOverwrite);
		}
		if (numericAlias) {
			setAlias(numericAlias, normalizedId, allowOverwrite);
		}
	};
	const activeTitleCounts = new Map<string, number>();
	for (const milestone of milestoneEntities) {
		const titleKey = milestoneKey(milestone.title);
		if (!titleKey) continue;
		activeTitleCounts.set(titleKey, (activeTitleCounts.get(titleKey) ?? 0) + 1);
	}
	const activeTitleKeys = new Set(activeTitleCounts.keys());

	for (const milestone of milestoneEntities) {
		const normalizedId = normalizeMilestoneName(milestone.id);
		const normalizedTitle = normalizeMilestoneName(milestone.title);
		if (!normalizedId) continue;
		addIdAliases(normalizedId);
		const titleKey = milestoneKey(normalizedTitle);
		if (titleKey && !reservedIdKeys.has(titleKey) && activeTitleCounts.get(titleKey) === 1) {
			if (!aliasMap.has(titleKey)) {
				aliasMap.set(titleKey, normalizedId);
			}
		}
	}

	const archivedTitleCounts = new Map<string, number>();
	for (const milestone of archivedMilestones) {
		const titleKey = milestoneKey(milestone.title);
		if (!titleKey || activeTitleKeys.has(titleKey)) continue;
		archivedTitleCounts.set(titleKey, (archivedTitleCounts.get(titleKey) ?? 0) + 1);
	}

	for (const milestone of archivedMilestones) {
		const normalizedId = normalizeMilestoneName(milestone.id);
		const normalizedTitle = normalizeMilestoneName(milestone.title);
		if (!normalizedId) continue;
		addIdAliases(normalizedId, { allowOverwrite: false });
		const titleKey = milestoneKey(normalizedTitle);
		if (!titleKey || activeTitleKeys.has(titleKey) || reservedIdKeys.has(titleKey)) continue;
		if (archivedTitleCounts.get(titleKey) === 1) {
			if (!aliasMap.has(titleKey)) {
				aliasMap.set(titleKey, normalizedId);
			}
		}
	}

	return aliasMap;
}

function canonicalizeMilestoneValue(value: string | null | undefined, aliasMap: Map<string, string>): string {
	const normalized = normalizeMilestoneName(value ?? "");
	if (!normalized) return "";
	const normalizedKey = milestoneKey(normalized);
	const direct = aliasMap.get(normalizedKey);
	if (direct) {
		return direct;
	}
	const idMatch = normalized.match(/^m-(\d+)$/i);
	if (idMatch?.[1]) {
		const numericAlias = String(Number.parseInt(idMatch[1], 10));
		return aliasMap.get(`m-${numericAlias}`) ?? aliasMap.get(numericAlias) ?? normalized;
	}
	if (/^\d+$/.test(normalized)) {
		const numericAlias = String(Number.parseInt(normalized, 10));
		return aliasMap.get(`m-${numericAlias}`) ?? aliasMap.get(numericAlias) ?? normalized;
	}
	return normalized;
}

function canonicalizeTaskMilestones(
	tasks: Task[],
	milestoneEntities: Milestone[],
	archivedMilestones: Milestone[] = [],
): Task[] {
	const aliasMap = buildMilestoneAliasMap(milestoneEntities, archivedMilestones);
	return tasks.map((task) => {
		const canonicalMilestone = canonicalizeMilestoneValue(task.milestone, aliasMap);
		if (task.milestone === canonicalMilestone) {
			return task;
		}
		return {
			...task,
			milestone: canonicalMilestone || undefined,
		};
	});
}

/**
 * Collect all unique milestone IDs from tasks and milestone entities
 */
export function collectMilestoneIds(
	tasks: Task[],
	milestoneEntities: Milestone[],
	archivedMilestones: Milestone[] = [],
): string[] {
	const merged: string[] = [];
	const seen = new Set<string>();
	const aliasMap = buildMilestoneAliasMap(milestoneEntities, archivedMilestones);

	const addMilestone = (value: string) => {
		const normalized = normalizeMilestoneName(value);
		if (!normalized) return;
		const key = milestoneKey(normalized);
		if (seen.has(key)) return;
		seen.add(key);
		merged.push(normalized);
	};

	// Add milestone entities first (they have priority for ordering)
	for (const entity of milestoneEntities) {
		addMilestone(entity.id);
	}

	// Then add any milestones from tasks that aren't in entities
	for (const task of tasks) {
		addMilestone(canonicalizeMilestoneValue(task.milestone, aliasMap));
	}

	return merged;
}

/**
 * Get the display label for a milestone
 * Uses the milestone entity title if available, otherwise returns the ID
 */
export function getMilestoneLabel(milestoneId: string | undefined, milestoneEntities: Milestone[]): string {
	if (!milestoneId) {
		return "Tasks without milestone";
	}
	const entity = milestoneEntities.find((m) => milestoneKey(m.id) === milestoneKey(milestoneId));
	return entity?.title || milestoneId;
}

export function summarizeMilestoneTasks(tasks: Task[], statuses: string[]) {
	const statusCounts: Record<string, number> = Object.fromEntries(statuses.map((status) => [status, 0]));
	const resolveStatus = createStatusResolver(statuses);
	let doneCount = 0;
	for (const task of tasks) {
		const status = resolveStatus(task.status ?? "");
		statusCounts[status] = (statusCounts[status] ?? 0) + 1;
		if (isTerminalStatus(status, statuses)) doneCount++;
	}

	const total = tasks.length;
	return { statusCounts, total, doneCount, progress: total > 0 ? Math.round((doneCount / total) * 100) : 0 };
}

/**
 * Create a milestone bucket for a given milestone
 */
function createBucket(
	milestoneId: string | undefined,
	tasks: Task[],
	statuses: string[],
	milestoneEntities: Milestone[],
	isNoMilestone: boolean,
): MilestoneBucket {
	const bucketMilestoneKey = milestoneKey(milestoneId);
	const bucketTasks = tasks.filter((task) => {
		const taskMilestoneKey = milestoneKey(task.milestone);
		return bucketMilestoneKey ? taskMilestoneKey === bucketMilestoneKey : !taskMilestoneKey;
	});

	const summary = summarizeMilestoneTasks(bucketTasks, statuses);

	const key = bucketMilestoneKey ? bucketMilestoneKey : NO_MILESTONE_KEY;
	const label = getMilestoneLabel(milestoneId, milestoneEntities);

	return {
		key,
		label,
		milestone: milestoneId,
		isNoMilestone,
		isCompleted: summary.total > 0 && summary.doneCount === summary.total,
		tasks: bucketTasks,
		...summary,
	};
}

/**
 * Build milestone buckets from tasks and milestone entities
 */
export function buildMilestoneBuckets(
	tasks: Task[],
	milestoneEntities: Milestone[],
	statuses: string[],
	options?: { archivedMilestoneIds?: string[]; archivedMilestones?: Milestone[] },
): MilestoneBucket[] {
	const archivedKeys = new Set((options?.archivedMilestoneIds ?? []).map((id) => milestoneKey(id)));
	const canonicalTasks = canonicalizeTaskMilestones(tasks, milestoneEntities, options?.archivedMilestones ?? []);
	const normalizedTasks =
		archivedKeys.size > 0
			? canonicalTasks.map((task) => {
					const key = milestoneKey(task.milestone);
					if (!key || !archivedKeys.has(key)) {
						return task;
					}
					return { ...task, milestone: undefined };
				})
			: canonicalTasks;
	const filteredMilestones =
		archivedKeys.size > 0
			? milestoneEntities.filter((milestone) => !archivedKeys.has(milestoneKey(milestone.id)))
			: milestoneEntities;

	const allMilestoneIds = collectMilestoneIds(normalizedTasks, filteredMilestones);

	const buckets: MilestoneBucket[] = [
		createBucket(undefined, normalizedTasks, statuses, filteredMilestones, true),
		...allMilestoneIds.map((m) => createBucket(m, normalizedTasks, statuses, filteredMilestones, false)),
	];

	return buckets;
}

/**
 * Build a complete milestone summary
 */
export function buildMilestoneSummary(
	tasks: Task[],
	milestoneEntities: Milestone[],
	statuses: string[],
	options?: { archivedMilestoneIds?: string[]; archivedMilestones?: Milestone[] },
): MilestoneSummary {
	const archivedKeys = new Set((options?.archivedMilestoneIds ?? []).map((id) => milestoneKey(id)));
	const canonicalTasks = canonicalizeTaskMilestones(tasks, milestoneEntities, options?.archivedMilestones ?? []);
	const normalizedTasks =
		archivedKeys.size > 0
			? canonicalTasks.map((task) => {
					const key = milestoneKey(task.milestone);
					if (!key || !archivedKeys.has(key)) {
						return task;
					}
					return { ...task, milestone: undefined };
				})
			: canonicalTasks;
	const filteredMilestones =
		archivedKeys.size > 0
			? milestoneEntities.filter((milestone) => !archivedKeys.has(milestoneKey(milestone.id)))
			: milestoneEntities;
	const milestones = collectMilestoneIds(normalizedTasks, filteredMilestones, options?.archivedMilestones ?? []);
	const buckets = buildMilestoneBuckets(normalizedTasks, filteredMilestones, statuses, options);

	return {
		milestones,
		buckets,
	};
}

export type MilestoneErrorCode = "VALIDATION_ERROR" | "NOT_FOUND" | "INTERNAL_ERROR";

export class MilestoneOperationError extends Error {
	constructor(
		message: string,
		public readonly code: MilestoneErrorCode,
	) {
		super(message);
		this.name = "MilestoneOperationError";
	}
}

export type MilestoneAddArgs = {
	name: string;
	description?: string;
	dueDate?: string;
};

export type MilestoneRenameArgs = {
	from: string;
	to: string;
	updateTasks?: boolean;
	dueDate?: string | null;
};

export type MilestoneRemoveArgs = {
	name: string;
	taskHandling?: "clear" | "keep" | "reassign";
	reassignTo?: string;
};

export type MilestoneArchiveArgs = {
	name: string;
};

function buildMilestoneLookupKeys(name: string): string[] {
	const normalized = normalizeMilestoneName(name);
	const baseKey = milestoneKey(normalized);
	if (!baseKey) {
		return [];
	}

	const keys: string[] = [baseKey];
	const addKey = (key: string) => {
		if (!keys.includes(key)) {
			keys.push(key);
		}
	};

	if (/^\d+$/.test(normalized)) {
		const numeric = String(Number.parseInt(normalized, 10));
		addKey(numeric);
		addKey(`m-${numeric}`);
		return keys;
	}

	const milestoneIdMatch = normalized.match(/^m-(\d+)$/i);
	if (milestoneIdMatch?.[1]) {
		const numeric = String(Number.parseInt(milestoneIdMatch[1], 10));
		addKey(`m-${numeric}`);
		addKey(numeric);
	}

	return keys;
}

function milestoneIdMatchesLookupKeys(milestoneId: string, lookupKeys: Set<string>): boolean {
	for (const key of buildMilestoneLookupKeys(milestoneId)) {
		if (lookupKeys.has(key)) {
			return true;
		}
	}
	return false;
}

function canonicalMilestoneId(value: string): string | null {
	const normalized = normalizeMilestoneName(value);
	if (!normalized) {
		return null;
	}
	if (/^\d+$/.test(normalized)) {
		const numeric = String(Number.parseInt(normalized, 10));
		return `m-${numeric}`;
	}
	const milestoneIdMatch = normalized.match(/^m-(\d+)$/i);
	if (milestoneIdMatch?.[1]) {
		const numeric = String(Number.parseInt(milestoneIdMatch[1], 10));
		return `m-${numeric}`;
	}
	return null;
}

function findMatchingMilestoneId(name: string, milestones: Milestone[]): Milestone | undefined {
	const normalized = normalizeMilestoneName(name);
	const inputKey = milestoneKey(normalized);
	const rawExactMatch = milestones.find((milestone) => milestoneKey(milestone.id) === inputKey);
	if (rawExactMatch) {
		return rawExactMatch;
	}
	const canonicalInputId = canonicalMilestoneId(normalized);
	if (canonicalInputId) {
		const canonicalRawMatch = milestones.find((milestone) => milestoneKey(milestone.id) === canonicalInputId);
		if (canonicalRawMatch) {
			return canonicalRawMatch;
		}
	}
	const lookupKeys = new Set(buildMilestoneLookupKeys(normalized));
	return milestones.find((milestone) => milestoneIdMatchesLookupKeys(milestone.id, lookupKeys));
}

function findMatchingMilestone(name: string, milestones: Milestone[]): Milestone | undefined {
	const normalized = normalizeMilestoneName(name);
	const lookupKeys = buildMilestoneLookupKeys(normalized);
	if (lookupKeys.length === 0) {
		return undefined;
	}
	const inputKey = lookupKeys[0];
	if (!inputKey) {
		return undefined;
	}
	const looksLikeMilestoneId = /^m-\d+$/i.test(normalized) || /^\d+$/.test(normalized);
	const idMatch = findMatchingMilestoneId(normalized, milestones);
	const titleMatches = milestones.filter((milestone) => milestoneKey(milestone.title) === inputKey);
	const uniqueTitleMatch = titleMatches.length === 1 ? titleMatches[0] : undefined;
	if (looksLikeMilestoneId) {
		return idMatch ?? uniqueTitleMatch;
	}
	return uniqueTitleMatch ?? idMatch;
}

export function resolveMilestoneStorageValue(name: string, milestones: Milestone[]): string {
	const normalized = normalizeMilestoneName(name);
	if (!normalized) {
		return normalized;
	}
	return findMatchingMilestone(normalized, milestones)?.id ?? normalized;
}

export function buildMilestoneMatchKeys(name: string, milestones: Milestone[]): Set<string> {
	const normalized = normalizeMilestoneName(name);
	const keys = new Set<string>();
	const lookupKeys = buildMilestoneLookupKeys(normalized);
	for (const key of lookupKeys) {
		keys.add(key);
	}
	const inputKey = lookupKeys[0] ?? "";

	if (!inputKey) {
		return keys;
	}

	const idMatch = findMatchingMilestoneId(normalized, milestones);
	if (idMatch) {
		return keys;
	}

	const titleMatches = milestones.filter((milestone) => milestoneKey(milestone.title) === inputKey);
	const titleMatch = titleMatches.length === 1 ? titleMatches[0] : undefined;
	if (titleMatch) {
		for (const key of buildMilestoneLookupKeys(titleMatch.id)) {
			keys.add(key);
		}
	}

	return keys;
}

function keySetsIntersect(left: Set<string>, right: Set<string>): boolean {
	for (const key of left) {
		if (right.has(key)) {
			return true;
		}
	}
	return false;
}

function formatTaskIdList(taskIds: string[], limit = 20): string {
	if (taskIds.length === 0) return "";
	const shown = taskIds.slice(0, limit);
	const suffix = taskIds.length > limit ? ` (and ${taskIds.length - limit} more)` : "";
	return `${shown.join(", ")}${suffix}`;
}

function findActiveMilestoneByAlias(name: string, milestones: Milestone[]): Milestone | undefined {
	const normalized = normalizeMilestoneName(name);
	const key = milestoneKey(normalized);
	if (!key) {
		return undefined;
	}
	const resolvedId = resolveMilestoneStorageValue(normalized, milestones);
	const resolvedKey = milestoneKey(resolvedId);
	const idMatch = milestones.find((milestone) => milestoneKey(milestone.id) === resolvedKey);
	if (idMatch) {
		return idMatch;
	}
	const titleMatches = milestones.filter((milestone) => milestoneKey(milestone.title) === key);
	return titleMatches.length === 1 ? titleMatches[0] : undefined;
}

function buildTaskMatchKeysForMilestone(name: string, milestone?: Milestone, includeTitleMatch = true): Set<string> {
	if (!milestone) {
		return buildMilestoneMatchKeys(name, []);
	}
	const baseValue = includeTitleMatch ? name : milestone.id;
	const keys = buildMilestoneMatchKeys(baseValue, [milestone]);
	for (const key of buildMilestoneMatchKeys(milestone.id, [milestone])) {
		keys.add(key);
	}
	const titleKey = milestoneKey(milestone.title);
	if (titleKey) {
		if (includeTitleMatch) {
			keys.add(titleKey);
		} else {
			keys.delete(titleKey);
		}
	}
	return keys;
}

function buildMilestoneRecordMatchKeys(milestone: Milestone): Set<string> {
	const keys = buildMilestoneMatchKeys(milestone.id, [milestone]);
	const titleKey = milestoneKey(milestone.title);
	if (titleKey) {
		keys.add(titleKey);
	}
	return keys;
}

function hasMilestoneTitleAliasCollision(sourceMilestone: Milestone, candidates: Milestone[]): boolean {
	const sourceMilestoneIdKey = milestoneKey(sourceMilestone.id);
	const sourceTitleKey = milestoneKey(sourceMilestone.title);
	if (!sourceTitleKey) {
		return false;
	}
	return candidates.some((candidate) => {
		if (milestoneKey(candidate.id) === sourceMilestoneIdKey) {
			return false;
		}
		return buildMilestoneRecordMatchKeys(candidate).has(sourceTitleKey);
	});
}

export class MilestoneHandlers {
	constructor(private readonly core: Core) {}

	private async listLocalTasks(): Promise<Task[]> {
		return await this.core.filesystem.listTasks();
	}

	private async rollbackTaskMilestones(previousMilestones: Map<string, string | undefined>): Promise<string[]> {
		const failedTaskIds: string[] = [];
		for (const [taskId, milestone] of previousMilestones.entries()) {
			try {
				await this.core.editTask(taskId, { milestone: milestone ?? null }, false);
			} catch {
				failedTaskIds.push(taskId);
			}
		}
		return failedTaskIds.sort((a, b) => a.localeCompare(b));
	}

	private async commitMilestoneMutation(
		commitMessage: string,
		options: {
			sourcePath?: string;
			targetPath?: string;
			taskFilePaths?: Iterable<string>;
		},
	): Promise<void> {
		const shouldAutoCommit = await this.core.shouldAutoCommit();
		if (!shouldAutoCommit) {
			return;
		}

		let repoRoot: string | null = null;
		const commitPaths: string[] = [];
		if (options.sourcePath && options.targetPath) {
			repoRoot = await this.core.git.stageFileMove(options.sourcePath, options.targetPath);
			commitPaths.push(options.sourcePath, options.targetPath);
		}
		for (const filePath of options.taskFilePaths ?? []) {
			await this.core.git.addFile(filePath);
			commitPaths.push(filePath);
		}
		try {
			await this.core.git.commitFiles(commitMessage, commitPaths, repoRoot);
		} catch (error) {
			await this.core.git.resetPaths(commitPaths, repoRoot);
			throw error;
		}
	}

	private async listFileMilestones(): Promise<Milestone[]> {
		return await this.core.filesystem.listMilestones();
	}

	private async listArchivedMilestones(): Promise<Milestone[]> {
		return await this.core.filesystem.listArchivedMilestones();
	}

	async addMilestone(args: MilestoneAddArgs): Promise<string> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}
		let dueDate: string | undefined;
		try {
			dueDate = normalizeDueDate(args.dueDate, "Due date");
		} catch (error) {
			throw new MilestoneOperationError(error instanceof Error ? error.message : String(error), "VALIDATION_ERROR");
		}

		const existing = await this.listFileMilestones();
		const requestedKeys = buildMilestoneMatchKeys(name, existing);
		const duplicate = existing.find((milestone) => {
			const milestoneKeys = buildMilestoneRecordMatchKeys(milestone);
			return keySetsIntersect(requestedKeys, milestoneKeys);
		});
		if (duplicate) {
			throw new MilestoneOperationError(
				`Milestone alias conflict: "${name}" matches existing milestone "${duplicate.title}" (${duplicate.id}).`,
				"VALIDATION_ERROR",
			);
		}

		await this.core.ensureConfigLoaded();

		const milestone = await this.core.filesystem.createMilestone(name, args.description, dueDate);
		const milestonePath = await this.core.filesystem.getMilestoneFilePath(milestone.id);
		await this.commitMilestoneMutation(`backlog: Add milestone ${milestone.id}`, {
			taskFilePaths: milestonePath ? [milestonePath] : [],
		});

		return `Created milestone "${milestone.title}" (${milestone.id}).${milestone.dueDate ? `\nDue: ${formatUtcDateForDisplay(milestone.dueDate)}` : ""}`;
	}

	async renameMilestone(args: MilestoneRenameArgs): Promise<string> {
		const fromName = normalizeMilestoneName(args.from);
		const toName = normalizeMilestoneName(args.to);
		if (!fromName || !toName) {
			throw new MilestoneOperationError("Both 'from' and 'to' milestone names are required.", "VALIDATION_ERROR");
		}

		const fileMilestones = await this.listFileMilestones();
		const archivedMilestones = await this.listArchivedMilestones();
		const sourceMilestone = findActiveMilestoneByAlias(fromName, fileMilestones);
		if (!sourceMilestone) {
			throw new MilestoneOperationError(`Milestone not found: "${fromName}"`, "NOT_FOUND");
		}
		let requestedDueDate: string | undefined;
		try {
			requestedDueDate =
				args.dueDate === undefined
					? sourceMilestone.dueDate
					: args.dueDate === null
						? undefined
						: normalizeDueDate(args.dueDate, "Due date");
		} catch (error) {
			throw new MilestoneOperationError(error instanceof Error ? error.message : String(error), "VALIDATION_ERROR");
		}
		const titleChanged = toName !== sourceMilestone.title.trim();
		const dueDateChanged = requestedDueDate !== sourceMilestone.dueDate;
		if (!titleChanged && !dueDateChanged) {
			return `Milestone "${sourceMilestone.title}" (${sourceMilestone.id}) is already named "${sourceMilestone.title}". No changes made.`;
		}
		const hasTitleCollision = hasMilestoneTitleAliasCollision(sourceMilestone, [
			...fileMilestones,
			...archivedMilestones,
		]);

		const targetKeys = buildMilestoneMatchKeys(toName, fileMilestones);
		const aliasConflict = fileMilestones.find(
			(milestone) =>
				milestoneKey(milestone.id) !== milestoneKey(sourceMilestone.id) &&
				keySetsIntersect(targetKeys, buildMilestoneRecordMatchKeys(milestone)),
		);
		if (aliasConflict) {
			throw new MilestoneOperationError(
				`Milestone alias conflict: "${toName}" matches existing milestone "${aliasConflict.title}" (${aliasConflict.id}).`,
				"VALIDATION_ERROR",
			);
		}

		const targetMilestone = sourceMilestone.id;
		const shouldUpdateTasks = titleChanged && (args.updateTasks ?? true);
		const tasks = shouldUpdateTasks ? await this.listLocalTasks() : [];
		const matchKeys = shouldUpdateTasks
			? buildTaskMatchKeysForMilestone(fromName, sourceMilestone, !hasTitleCollision)
			: new Set<string>();
		const matches = shouldUpdateTasks ? tasks.filter((task) => matchKeys.has(milestoneKey(task.milestone ?? ""))) : [];
		let updatedTaskIds: string[] = [];
		const updatedTaskFilePaths = new Set<string>();

		const renameResult = await this.core.renameMilestone(sourceMilestone.id, toName, false, args.dueDate);
		if (!renameResult.success || !renameResult.milestone) {
			throw new MilestoneOperationError(`Failed to rename milestone "${sourceMilestone.title}".`, "INTERNAL_ERROR");
		}

		const renamedMilestone = renameResult.milestone;
		const previousMilestones = new Map<string, string | undefined>();
		if (shouldUpdateTasks) {
			try {
				for (const task of matches) {
					previousMilestones.set(task.id, task.milestone);
					const updatedTask = await this.core.editTask(task.id, { milestone: targetMilestone }, false);
					const taskFilePath = updatedTask.filePath ?? task.filePath;
					if (taskFilePath) {
						updatedTaskFilePaths.add(taskFilePath);
					}
					updatedTaskIds.push(task.id);
				}
				updatedTaskIds = updatedTaskIds.sort((a, b) => a.localeCompare(b));
			} catch {
				const rollbackTaskFailures = await this.rollbackTaskMilestones(previousMilestones);
				const rollbackRenameResult = await this.core.renameMilestone(
					sourceMilestone.id,
					sourceMilestone.title,
					false,
					sourceMilestone.dueDate ?? null,
				);
				const rollbackDetails: string[] = [];
				if (!rollbackRenameResult.success) {
					rollbackDetails.push("failed to rollback milestone file rename");
				}
				if (rollbackTaskFailures.length > 0) {
					rollbackDetails.push(`failed to rollback task milestones for: ${rollbackTaskFailures.join(", ")}`);
				}
				const detailSuffix = rollbackDetails.length > 0 ? ` (${rollbackDetails.join("; ")})` : "";
				throw new MilestoneOperationError(
					`Failed to update task milestones after renaming "${sourceMilestone.title}"${detailSuffix}.`,
					"INTERNAL_ERROR",
				);
			}
		}
		try {
			const commitAction = titleChanged ? "Rename" : "Update";
			await this.commitMilestoneMutation(`backlog: ${commitAction} milestone ${sourceMilestone.id}`, {
				sourcePath: renameResult.sourcePath,
				targetPath: renameResult.targetPath,
				taskFilePaths: updatedTaskFilePaths,
			});
		} catch {
			const rollbackTaskFailures = await this.rollbackTaskMilestones(previousMilestones);
			const rollbackRenameResult = await this.core.renameMilestone(
				sourceMilestone.id,
				sourceMilestone.title,
				false,
				sourceMilestone.dueDate ?? null,
			);
			const rollbackDetails: string[] = [];
			if (!rollbackRenameResult.success) {
				rollbackDetails.push("failed to rollback milestone file rename");
			}
			if (rollbackTaskFailures.length > 0) {
				rollbackDetails.push(`failed to rollback task milestones for: ${rollbackTaskFailures.join(", ")}`);
			}
			const detailSuffix = rollbackDetails.length > 0 ? ` (${rollbackDetails.join("; ")})` : "";
			throw new MilestoneOperationError(
				`Failed while finalizing milestone rename "${sourceMilestone.title}"${detailSuffix}.`,
				"INTERNAL_ERROR",
			);
		}

		const summaryLines: string[] = [];
		if (titleChanged) {
			summaryLines.push(
				`Renamed milestone "${sourceMilestone.title}" (${sourceMilestone.id}) → "${renamedMilestone.title}" (${renamedMilestone.id}).`,
			);
		}
		if (dueDateChanged) {
			summaryLines.push(
				renamedMilestone.dueDate
					? `Due: ${formatUtcDateForDisplay(renamedMilestone.dueDate)}`
					: "Cleared milestone due date.",
			);
		}
		if (shouldUpdateTasks) {
			summaryLines.push(
				`Updated ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		} else if (titleChanged) {
			summaryLines.push("Skipped updating tasks (updateTasks=false).");
		}
		if (renameResult.sourcePath && renameResult.targetPath && renameResult.sourcePath !== renameResult.targetPath) {
			summaryLines.push(`Renamed milestone file: ${renameResult.sourcePath} -> ${renameResult.targetPath}`);
		}

		return summaryLines.join("\n");
	}

	async removeMilestone(args: MilestoneRemoveArgs): Promise<string> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const fileMilestones = await this.listFileMilestones();
		const archivedMilestones = await this.listArchivedMilestones();
		const sourceMilestone = findActiveMilestoneByAlias(name, fileMilestones);
		if (!sourceMilestone) {
			throw new MilestoneOperationError(`Milestone not found: "${name}"`, "NOT_FOUND");
		}
		const hasTitleCollision = hasMilestoneTitleAliasCollision(sourceMilestone, [
			...fileMilestones,
			...archivedMilestones,
		]);
		const removeKeys = buildTaskMatchKeysForMilestone(name, sourceMilestone, !hasTitleCollision);
		const taskHandling = args.taskHandling ?? "clear";
		const reassignTo = normalizeMilestoneName(args.reassignTo ?? "");
		const targetMilestone =
			taskHandling === "reassign" ? findActiveMilestoneByAlias(reassignTo, fileMilestones) : undefined;
		const reassignedMilestone = targetMilestone?.id ?? "";

		if (taskHandling === "reassign") {
			if (!reassignTo) {
				throw new MilestoneOperationError("reassignTo is required when taskHandling is reassign.", "VALIDATION_ERROR");
			}
			if (!targetMilestone) {
				throw new MilestoneOperationError(`Target milestone not found: "${reassignTo}"`, "VALIDATION_ERROR");
			}
			if (milestoneKey(targetMilestone.id) === milestoneKey(sourceMilestone.id)) {
				throw new MilestoneOperationError(
					"reassignTo must be different from the removed milestone.",
					"VALIDATION_ERROR",
				);
			}
		}

		const tasks = taskHandling !== "keep" ? await this.listLocalTasks() : [];
		const matches =
			taskHandling !== "keep" ? tasks.filter((task) => removeKeys.has(milestoneKey(task.milestone ?? ""))) : [];
		const previousMilestones = new Map<string, string | undefined>();
		let updatedTaskIds: string[] = [];
		const updatedTaskFilePaths = new Set<string>();
		if (taskHandling !== "keep") {
			try {
				for (const task of matches) {
					previousMilestones.set(task.id, task.milestone);
					const updatedTask = await this.core.editTask(
						task.id,
						{ milestone: taskHandling === "reassign" ? reassignedMilestone : null },
						false,
					);
					const taskFilePath = updatedTask.filePath ?? task.filePath;
					if (taskFilePath) {
						updatedTaskFilePaths.add(taskFilePath);
					}
					updatedTaskIds.push(task.id);
				}
				updatedTaskIds = updatedTaskIds.sort((a, b) => a.localeCompare(b));
			} catch {
				const rollbackFailures = await this.rollbackTaskMilestones(previousMilestones);
				const detailSuffix =
					rollbackFailures.length > 0 ? ` (failed rollback for: ${rollbackFailures.join(", ")})` : "";
				throw new MilestoneOperationError(
					`Failed while updating tasks for milestone removal "${sourceMilestone.title}"${detailSuffix}.`,
					"INTERNAL_ERROR",
				);
			}
		}

		const archiveResult = await this.core.archiveMilestone(sourceMilestone.id, false);
		if (!archiveResult.success) {
			let detailSuffix = "";
			if (taskHandling !== "keep") {
				const rollbackFailures = await this.rollbackTaskMilestones(previousMilestones);
				if (rollbackFailures.length > 0) {
					detailSuffix = ` (failed rollback for: ${rollbackFailures.join(", ")})`;
				}
			}
			throw new MilestoneOperationError(
				`Failed to archive milestone "${sourceMilestone.title}" before removal.${detailSuffix}`,
				"INTERNAL_ERROR",
			);
		}
		try {
			await this.commitMilestoneMutation(`backlog: Remove milestone ${sourceMilestone.id}`, {
				sourcePath: archiveResult.sourcePath,
				targetPath: archiveResult.targetPath,
				taskFilePaths: updatedTaskFilePaths,
			});
		} catch {
			const rollbackDetails: string[] = [];
			if (archiveResult.sourcePath && archiveResult.targetPath) {
				try {
					await moveFile(archiveResult.targetPath, archiveResult.sourcePath);
				} catch {
					rollbackDetails.push("failed to rollback milestone archive");
				}
			}
			if (taskHandling !== "keep") {
				const rollbackFailures = await this.rollbackTaskMilestones(previousMilestones);
				if (rollbackFailures.length > 0) {
					rollbackDetails.push(`failed rollback for: ${rollbackFailures.join(", ")}`);
				}
			}
			const detailSuffix = rollbackDetails.length > 0 ? ` (${rollbackDetails.join("; ")})` : "";
			throw new MilestoneOperationError(
				`Failed while finalizing milestone removal "${sourceMilestone.title}"${detailSuffix}.`,
				"INTERNAL_ERROR",
			);
		}

		const summaryLines: string[] = [`Removed milestone "${sourceMilestone.title}" (${sourceMilestone.id}).`];
		if (taskHandling === "keep") {
			summaryLines.push("Kept task milestone values unchanged (taskHandling=keep).");
		} else if (taskHandling === "reassign") {
			const targetSummary = `"${targetMilestone?.title}" (${reassignedMilestone})`;
			summaryLines.push(
				`Reassigned ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"} to ${targetSummary}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		} else {
			summaryLines.push(
				`Cleared milestone for ${updatedTaskIds.length} local task${updatedTaskIds.length === 1 ? "" : "s"}: ${formatTaskIdList(updatedTaskIds)}`,
			);
		}
		return summaryLines.join("\n");
	}

	async archiveMilestone(args: MilestoneArchiveArgs): Promise<string> {
		const name = normalizeMilestoneName(args.name);
		if (!name) {
			throw new MilestoneOperationError("Milestone name cannot be empty.", "VALIDATION_ERROR");
		}

		const result = await this.core.archiveMilestone(name);
		if (!result.success) {
			throw new MilestoneOperationError(`Milestone not found: "${name}"`, "NOT_FOUND");
		}

		const label = result.milestone?.title ?? name;
		const id = result.milestone?.id;

		return `Archived milestone "${label}"${id ? ` (${id})` : ""}.`;
	}
}
