import type { Milestone, MilestoneBucket, MilestoneSummary, Task } from "../types/index.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { createStatusResolver, isTerminalStatus } from "../utils/terminal-status.ts";

const NO_MILESTONE_KEY = "__none";

export type MilestoneRef = Pick<Milestone, "id" | "title">;

export interface MilestoneCapabilities {
	canEdit: boolean;
	canArchive: boolean;
	canRemove: boolean;
	canRestore: boolean;
	canDelete: boolean;
}

export function resolveMilestoneCapabilities(options: {
	archived: boolean;
	readOnly?: boolean;
}): MilestoneCapabilities {
	if (options.readOnly) {
		return {
			canEdit: false,
			canArchive: false,
			canRemove: false,
			canRestore: false,
			canDelete: false,
		};
	}

	if (options.archived) {
		return {
			canEdit: false,
			canArchive: false,
			canRemove: false,
			canRestore: true,
			canDelete: true,
		};
	}

	return {
		canEdit: true,
		canArchive: true,
		canRemove: true,
		canRestore: false,
		canDelete: false,
	};
}

/**
 * Normalize a milestone name or ID by trimming whitespace.
 */
export function normalizeMilestoneName(name: string): string {
	return name.trim();
}

/**
 * Lowercase comparison key for milestone IDs and titles.
 */
export function milestoneKey(name?: string | null): string {
	return normalizeMilestoneName(name ?? "").toLowerCase();
}

/** Identifies a milestone by its project folder and ID, wherever it is linked from. */
export function milestoneLinkKey(root: string, milestoneId: string): string {
	return `${root}::${milestoneKey(milestoneId)}`;
}

function looksLikeMilestoneIdAlias(value: string): boolean {
	return /^\d+$/.test(value) || /^m-\d+$/i.test(value);
}

export function canonicalMilestoneId(value: string): string | null {
	const normalized = normalizeMilestoneName(value);
	if (!normalized || !looksLikeMilestoneIdAlias(normalized)) {
		return null;
	}
	const numeric = String(Number.parseInt(normalized.replace(/^m-/i, ""), 10));
	return `m-${numeric}`;
}

export function collectMilestoneLookupKeys(name: string): string[] {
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
	for (const key of collectMilestoneLookupKeys(milestoneId)) {
		if (lookupKeys.has(key)) {
			return true;
		}
	}
	return false;
}

export function findMilestoneByIdAlias<T extends MilestoneRef>(name: string, milestones: T[]): T | undefined {
	const normalized = normalizeMilestoneName(name);
	const inputKey = milestoneKey(normalized);
	if (!inputKey) {
		return undefined;
	}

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

	const lookupKeys = new Set(collectMilestoneLookupKeys(normalized));
	return milestones.find((milestone) => milestoneIdMatchesLookupKeys(milestone.id, lookupKeys));
}

function findUniqueMilestoneTitleMatch<T extends MilestoneRef>(name: string, milestones: T[]): T | undefined {
	const inputKey = milestoneKey(name);
	if (!inputKey) {
		return undefined;
	}
	const titleMatches = milestones.filter((milestone) => milestoneKey(milestone.title) === inputKey);
	return titleMatches.length === 1 ? titleMatches[0] : undefined;
}

export function findMilestoneByAlias<T extends MilestoneRef>(name: string, milestones: T[]): T | undefined {
	const normalized = normalizeMilestoneName(name);
	if (!normalized) {
		return undefined;
	}
	const idMatch = findMilestoneByIdAlias(normalized, milestones);
	const uniqueTitleMatch = findUniqueMilestoneTitleMatch(normalized, milestones);
	if (looksLikeMilestoneIdAlias(normalized)) {
		return idMatch ?? uniqueTitleMatch;
	}
	return uniqueTitleMatch ?? idMatch;
}

export function resolveMilestoneStorageValue(name: string, milestones: MilestoneRef[]): string {
	const normalized = normalizeMilestoneName(name);
	if (!normalized) {
		return normalized;
	}
	return findMilestoneByAlias(normalized, milestones)?.id ?? normalized;
}

export function findActiveMilestoneByAlias<T extends MilestoneRef>(name: string, milestones: T[]): T | undefined {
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
	return findUniqueMilestoneTitleMatch(normalized, milestones);
}

/**
 * Resolve user or task milestone input (ID, numeric alias, or unique title) to the stored milestone ID.
 * Active milestones take precedence over archived milestones, and ambiguous active titles are left unresolved.
 * Input that names no milestone comes back as it is, so an old value in a task can still be shown and compared.
 * To create or edit a task or draft, use {@link requireMilestoneId}.
 */
export function resolveMilestoneId(
	value: string | null | undefined,
	activeMilestones: MilestoneRef[],
	archivedMilestones: MilestoneRef[] = [],
): string {
	const normalized = normalizeMilestoneName(value ?? "");
	if (!normalized) {
		return "";
	}

	const inputKey = milestoneKey(normalized);
	const activeTitleMatches = activeMilestones.filter((item) => milestoneKey(item.title) === inputKey);
	const hasAmbiguousActiveTitle = activeTitleMatches.length > 1;

	if (looksLikeMilestoneIdAlias(normalized)) {
		const activeIdMatch = findMilestoneByIdAlias(normalized, activeMilestones);
		if (activeIdMatch) return activeIdMatch.id;

		const archivedIdMatch = findMilestoneByIdAlias(normalized, archivedMilestones);
		if (archivedIdMatch) return archivedIdMatch.id;

		if (activeTitleMatches.length === 1) return activeTitleMatches[0]?.id ?? normalized;
		if (hasAmbiguousActiveTitle) return normalized;

		return findUniqueMilestoneTitleMatch(normalized, archivedMilestones)?.id ?? normalized;
	}

	const activeMatch =
		(activeTitleMatches.length === 1 ? activeTitleMatches[0] : undefined) ??
		findMilestoneByIdAlias(normalized, activeMilestones);
	if (activeMatch) {
		return activeMatch.id;
	}
	if (hasAmbiguousActiveTitle) {
		return normalized;
	}

	const archivedMatch =
		findUniqueMilestoneTitleMatch(normalized, archivedMilestones) ??
		findMilestoneByIdAlias(normalized, archivedMilestones);
	return archivedMatch?.id ?? normalized;
}

/** Refuses a value that names no milestone of the project. */
export class UnknownMilestoneError extends RecordRefusedError {}

/**
 * The milestone ID to save when a task or draft is created or edited. It follows the lookup of
 * {@link resolveMilestoneId}, but refuses input that does not name exactly one existing milestone.
 */
export function requireMilestoneId(
	value: string,
	activeMilestones: MilestoneRef[],
	archivedMilestones: MilestoneRef[],
): string {
	const id = resolveMilestoneId(value, activeMilestones, archivedMilestones);
	const key = milestoneKey(id);
	const [owner, ...others] = [...activeMilestones, ...archivedMilestones].filter(
		(milestone) => milestoneKey(milestone.id) === key,
	);
	if (others.length) {
		throw new RecordRefusedError(`Several milestone files claim ${id}. Resolve the duplicate ID before assigning it.`);
	}
	if (owner) return owner.id;

	const name = normalizeMilestoneName(value);
	const hasTitle = (milestone: MilestoneRef) => milestoneKey(milestone.title) === milestoneKey(name);
	const activeMatches = activeMilestones.filter(hasTitle);
	const matches = activeMatches.length > 0 ? activeMatches : archivedMilestones.filter(hasTitle);
	if (matches.length > 0) {
		const ids = matches.map((milestone) => milestone.id).join(", ");
		throw new RecordRefusedError(
			`Several milestones have the title "${name}": ${ids}. Use the ID of the one you mean.`,
		);
	}
	throw new UnknownMilestoneError(
		`Milestone "${name}" was not found in this project. Run 'backlog milestone list' to see the existing milestones, or 'backlog milestone add "<title>"' to create one.`,
	);
}

/**
 * How a task or draft loses the archived milestone `deleted`, whose file is being deleted: the record
 * without its milestone, or null when it keeps it. `activeMilestones` and `archivedMilestones` are
 * every milestone file as it is now, the deleted file included.
 *
 * A record loses its milestone only when its stored value names the deleted milestone now and names
 * no milestone once the deleted file is gone. Both are resolved with {@link resolveMilestoneId}, as
 * task views resolve them. So an ID, a numeric alias or a unique title of the deleted milestone is
 * removed. A value that another file still answers to is kept: a title that an active milestone of the
 * same name takes, or, when a second file holds the same ID after a merge, that ID and that file's
 * title.
 */
export function deletedMilestoneRemover(
	deleted: MilestoneRef,
	activeMilestones: MilestoneRef[],
	archivedMilestones: MilestoneRef[],
): (record: Task) => Task | null {
	// Resolving reads only IDs and titles, so leaving out one archived file with the deleted
	// milestone's ID and title leaves the same milestones as leaving out the deleted file itself.
	const deletedIndex = archivedMilestones.findIndex(
		(milestone) => milestoneKey(milestone.id) === milestoneKey(deleted.id) && milestone.title === deleted.title,
	);
	const remainingArchived = archivedMilestones.filter((_, index) => index !== deletedIndex);
	const remainingIds = new Set(
		[...activeMilestones, ...remainingArchived].map((milestone) => milestoneKey(milestone.id)),
	);
	return (record) => {
		if (!record.milestone) return null;
		const namedNow = resolveMilestoneId(record.milestone, activeMilestones, archivedMilestones);
		if (milestoneKey(namedNow) !== milestoneKey(deleted.id)) return null;
		const namedOnceDeleted = resolveMilestoneId(record.milestone, activeMilestones, remainingArchived);
		return remainingIds.has(milestoneKey(namedOnceDeleted)) ? null : { ...record, milestone: undefined };
	};
}

/**
 * Resolve a stored milestone ID, alias, or title to its human-readable milestone title.
 */
export function resolveMilestoneLabel(
	value: string | null | undefined,
	activeMilestones: MilestoneRef[],
	archivedMilestones: MilestoneRef[] = [],
): string {
	const normalized = normalizeMilestoneName(value ?? "");
	if (!normalized) {
		return "";
	}

	const activeIdMatch = findMilestoneByIdAlias(normalized, activeMilestones);
	if (activeIdMatch) return activeIdMatch.title;

	const archivedIdMatch = findMilestoneByIdAlias(normalized, archivedMilestones);
	if (archivedIdMatch) return archivedIdMatch.title;

	const allMilestones = [...activeMilestones, ...archivedMilestones];
	return findUniqueMilestoneTitleMatch(normalized, allMilestones)?.title ?? normalized;
}

export function buildMilestoneMatchKeys(name: string, milestones: MilestoneRef[]): Set<string> {
	const normalized = normalizeMilestoneName(name);
	const keys = new Set<string>(collectMilestoneLookupKeys(normalized));
	if (keys.size === 0) {
		return keys;
	}

	if (findMilestoneByIdAlias(normalized, milestones)) {
		return keys;
	}

	const titleMatch = findUniqueMilestoneTitleMatch(normalized, milestones);
	if (titleMatch) {
		for (const key of collectMilestoneLookupKeys(titleMatch.id)) {
			keys.add(key);
		}
	}

	return keys;
}

export function buildMilestoneRecordMatchKeys(milestone: MilestoneRef): Set<string> {
	const keys = buildMilestoneMatchKeys(milestone.id, [milestone]);
	const titleKey = milestoneKey(milestone.title);
	if (titleKey) {
		keys.add(titleKey);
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

export function findMilestoneAliasConflict<T extends MilestoneRef>(
	name: string,
	milestones: T[],
	excludeMilestoneId?: string,
): T | undefined {
	const excludedKey = excludeMilestoneId ? milestoneKey(excludeMilestoneId) : "";
	const requestedKeys = buildMilestoneMatchKeys(name, milestones);
	return milestones.find((milestone) => {
		if (excludedKey && milestoneKey(milestone.id) === excludedKey) {
			return false;
		}
		return keySetsIntersect(requestedKeys, buildMilestoneRecordMatchKeys(milestone));
	});
}

export function findMilestoneRestoreConflict<T extends MilestoneRef>(
	archivedMilestone: MilestoneRef,
	activeMilestones: T[],
): T | undefined {
	const archivedKeys = buildMilestoneRecordMatchKeys(archivedMilestone);
	return activeMilestones.find((active) => keySetsIntersect(archivedKeys, buildMilestoneRecordMatchKeys(active)));
}

export function buildTaskMatchKeysForMilestone(
	name: string,
	milestone?: MilestoneRef,
	includeTitleMatch = true,
): Set<string> {
	if (!milestone) {
		return buildMilestoneMatchKeys(name, []);
	}
	const baseValue = includeTitleMatch ? name : milestone.id;
	const keys = buildMilestoneMatchKeys(baseValue, [milestone]);
	for (const key of buildMilestoneMatchKeys(milestone.id, [milestone])) {
		keys.add(key);
	}
	const titleKey = milestoneKey(milestone.title);
	if (!titleKey) {
		return keys;
	}
	if (includeTitleMatch) {
		keys.add(titleKey);
	} else {
		keys.delete(titleKey);
	}
	return keys;
}

export function hasMilestoneTitleAliasCollision(sourceMilestone: MilestoneRef, candidates: MilestoneRef[]): boolean {
	const sourceIdKey = milestoneKey(sourceMilestone.id);
	const sourceTitleKey = milestoneKey(sourceMilestone.title);
	if (!sourceTitleKey) {
		return false;
	}
	return candidates.some(
		(candidate) =>
			milestoneKey(candidate.id) !== sourceIdKey && buildMilestoneRecordMatchKeys(candidate).has(sourceTitleKey),
	);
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
 * Validate a milestone name for creation against a flat list of milestone names.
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

function setAliasEntry(
	aliasMap: Map<string, string>,
	aliasKey: string,
	normalizedId: string,
	allowOverwrite: boolean,
): void {
	const existing = aliasMap.get(aliasKey);
	if (!existing) {
		aliasMap.set(aliasKey, normalizedId);
		return;
	}
	if (!allowOverwrite) {
		return;
	}
	const preferredRawId = /^\d+$/.test(aliasKey) ? `m-${aliasKey}` : /^m-\d+$/.test(aliasKey) ? aliasKey : null;
	if (!preferredRawId) {
		aliasMap.set(aliasKey, normalizedId);
		return;
	}
	const existingIsPreferred = existing.toLowerCase() === preferredRawId;
	const nextIsPreferred = normalizedId.toLowerCase() === preferredRawId;
	if (nextIsPreferred && !existingIsPreferred) {
		aliasMap.set(aliasKey, normalizedId);
	}
}

function registerMilestoneIdAliases(
	aliasMap: Map<string, string>,
	normalizedId: string,
	allowOverwrite: boolean,
): void {
	const idKey = milestoneKey(normalizedId);
	if (idKey) {
		setAliasEntry(aliasMap, idKey, normalizedId, allowOverwrite);
	}
	const idMatch = normalizedId.match(/^m-(\d+)$/i);
	if (!idMatch?.[1]) {
		return;
	}
	const numericAlias = String(Number.parseInt(idMatch[1], 10));
	setAliasEntry(aliasMap, `m-${numericAlias}`, normalizedId, allowOverwrite);
	setAliasEntry(aliasMap, numericAlias, normalizedId, allowOverwrite);
}

function countMilestoneTitles(milestones: Milestone[], excludedKeys?: Set<string>): Map<string, number> {
	const counts = new Map<string, number>();
	for (const milestone of milestones) {
		const titleKey = milestoneKey(milestone.title);
		if (!titleKey || excludedKeys?.has(titleKey)) continue;
		counts.set(titleKey, (counts.get(titleKey) ?? 0) + 1);
	}
	return counts;
}

/** Maps every way to write a milestone (its ID, "3" or "m-03" for "m-3", and its title if that is unique) to its ID. */
export function buildMilestoneAliasMap(
	milestoneEntities: Milestone[],
	archivedMilestones: Milestone[] = [],
): Map<string, string> {
	const aliasMap = new Map<string, string>();
	const reservedIdKeys = new Set<string>();
	for (const milestone of [...milestoneEntities, ...archivedMilestones]) {
		for (const key of collectMilestoneLookupKeys(milestone.id)) {
			reservedIdKeys.add(key);
		}
	}

	const activeTitleCounts = countMilestoneTitles(milestoneEntities);
	const activeTitleKeys = new Set(activeTitleCounts.keys());

	for (const milestone of milestoneEntities) {
		const normalizedId = normalizeMilestoneName(milestone.id);
		if (!normalizedId) continue;
		registerMilestoneIdAliases(aliasMap, normalizedId, true);
		const titleKey = milestoneKey(milestone.title);
		if (titleKey && !reservedIdKeys.has(titleKey) && activeTitleCounts.get(titleKey) === 1 && !aliasMap.has(titleKey)) {
			aliasMap.set(titleKey, normalizedId);
		}
	}

	const archivedTitleCounts = countMilestoneTitles(archivedMilestones, activeTitleKeys);
	for (const milestone of archivedMilestones) {
		const normalizedId = normalizeMilestoneName(milestone.id);
		if (!normalizedId) continue;
		registerMilestoneIdAliases(aliasMap, normalizedId, false);
		const titleKey = milestoneKey(milestone.title);
		const canBindArchivedTitle =
			Boolean(titleKey) &&
			!activeTitleKeys.has(titleKey) &&
			!reservedIdKeys.has(titleKey) &&
			archivedTitleCounts.get(titleKey) === 1 &&
			!aliasMap.has(titleKey);
		if (canBindArchivedTitle) {
			aliasMap.set(titleKey, normalizedId);
		}
	}

	return aliasMap;
}

/** The ID of the milestone that a task names, or the value itself when no milestone matches it. */
export function canonicalizeMilestoneValue(value: string | null | undefined, aliasMap: Map<string, string>): string {
	const normalized = normalizeMilestoneName(value ?? "");
	if (!normalized) return "";
	const direct = aliasMap.get(milestoneKey(normalized));
	if (direct) {
		return direct;
	}
	const canonicalId = canonicalMilestoneId(normalized);
	if (canonicalId) {
		const numericAlias = canonicalId.slice(2);
		return aliasMap.get(canonicalId) ?? aliasMap.get(numericAlias) ?? normalized;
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
 * Collect all unique milestone IDs from milestone entities and tasks.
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

	for (const entity of milestoneEntities) {
		addMilestone(entity.id);
	}
	for (const task of tasks) {
		addMilestone(canonicalizeMilestoneValue(task.milestone, aliasMap));
	}

	return merged;
}

/**
 * Get the display label for a milestone bucket.
 */
export function getMilestoneLabel(milestoneId: string | undefined, milestoneEntities: Milestone[]): string {
	if (!milestoneId) {
		return "Tasks without milestone";
	}
	const entity = milestoneEntities.find((m) => milestoneKey(m.id) === milestoneKey(milestoneId));
	return entity?.title || milestoneId;
}

/** The percentage of tasks done, rounded. Without tasks it is 0. */
export function milestoneProgress(doneCount: number, total: number): number {
	return total > 0 ? Math.round((doneCount / total) * 100) : 0;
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
	return { statusCounts, total, doneCount, progress: milestoneProgress(doneCount, total) };
}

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

function filterArchivedFromMilestoneScope(
	tasks: Task[],
	milestoneEntities: Milestone[],
	options?: { archivedMilestoneIds?: string[]; archivedMilestones?: Milestone[] },
): { normalizedTasks: Task[]; filteredMilestones: Milestone[] } {
	const archivedKeys = new Set((options?.archivedMilestoneIds ?? []).map((id) => milestoneKey(id)));
	const canonicalTasks = canonicalizeTaskMilestones(tasks, milestoneEntities, options?.archivedMilestones ?? []);
	if (archivedKeys.size === 0) {
		return { normalizedTasks: canonicalTasks, filteredMilestones: milestoneEntities };
	}

	const normalizedTasks = canonicalTasks.map((task) => {
		const key = milestoneKey(task.milestone);
		if (!key || !archivedKeys.has(key)) {
			return task;
		}
		return { ...task, milestone: undefined };
	});
	const filteredMilestones = milestoneEntities.filter((milestone) => !archivedKeys.has(milestoneKey(milestone.id)));
	return { normalizedTasks, filteredMilestones };
}

/**
 * Build milestone buckets from tasks and milestone entities.
 */
export function buildMilestoneBuckets(
	tasks: Task[],
	milestoneEntities: Milestone[],
	statuses: string[],
	options?: { archivedMilestoneIds?: string[]; archivedMilestones?: Milestone[] },
): MilestoneBucket[] {
	const { normalizedTasks, filteredMilestones } = filterArchivedFromMilestoneScope(tasks, milestoneEntities, options);
	const allMilestoneIds = collectMilestoneIds(normalizedTasks, filteredMilestones);

	return [
		createBucket(undefined, normalizedTasks, statuses, filteredMilestones, true),
		...allMilestoneIds.map((m) => createBucket(m, normalizedTasks, statuses, filteredMilestones, false)),
	];
}

/** The group for tasks without a milestone is listed only while it holds at least one task, finished tasks included. */
export function listsNoMilestoneBucket(bucket: MilestoneBucket | undefined): boolean {
	return (bucket?.total ?? 0) > 0;
}

/**
 * Build a complete milestone summary.
 */
export function buildMilestoneSummary(
	tasks: Task[],
	milestoneEntities: Milestone[],
	statuses: string[],
	options?: { archivedMilestoneIds?: string[]; archivedMilestones?: Milestone[] },
): MilestoneSummary {
	const { normalizedTasks, filteredMilestones } = filterArchivedFromMilestoneScope(tasks, milestoneEntities, options);
	const milestones = collectMilestoneIds(normalizedTasks, filteredMilestones, options?.archivedMilestones ?? []);
	const buckets = buildMilestoneBuckets(normalizedTasks, filteredMilestones, statuses, options);

	return {
		milestones,
		buckets,
	};
}
