import Fuse from "fuse.js";
import { buildMilestoneAliasMap, canonicalizeMilestoneValue, milestoneKey } from "../core/milestone-lifecycle.ts";
import type { Milestone } from "../types/index.ts";

export const NO_MILESTONE_FILTER_VALUE = "\u0000no-milestone";
export const NO_MILESTONE_FILTER_LABEL = "No milestone";

interface MilestoneCandidate {
	value: string;
	compact: string;
}

export interface MilestoneFilterValueResolver {
	(milestoneValue: string): string;
	resolveExactTitle(milestoneValue: string): string | undefined;
	resolveId(milestoneValue: string): string | undefined;
}

export function createMilestoneFilterValueResolver(
	active: Milestone[],
	archived: Milestone[] = [],
): MilestoneFilterValueResolver {
	const aliases = buildMilestoneAliasMap(active, archived);
	const milestonesById = new Map<string, Milestone>();
	const titles = new Map<string, string>();
	for (const milestone of [...active, ...archived]) {
		const id = milestoneKey(milestone.id);
		const title = milestoneKey(milestone.title);
		if (!milestonesById.has(id)) milestonesById.set(id, milestone);
		if (!titles.has(title)) titles.set(title, milestone.title.trim());
	}

	const find = (value: string) => milestonesById.get(milestoneKey(canonicalizeMilestoneValue(value, aliases)));
	const resolveId = (value: string) => find(value)?.id;
	const resolveExactTitle = (value: string) => titles.get(milestoneKey(value));
	const label = (value: string) => find(value)?.title ?? resolveExactTitle(value) ?? value;
	return Object.assign(label, { resolveId, resolveExactTitle });
}

export function normalizeMilestoneFilterValue(value: string): string {
	const normalizedValue = value.trim().toLowerCase();
	if (!normalizedValue) return normalizedValue;
	const searchableValue = normalizedValue
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim()
		.replace(/\s+/g, " ");
	return searchableValue || normalizedValue;
}

function compactMilestoneFilterValue(value: string): string {
	return value.replace(/\s+/g, "");
}

/** Resolve the ID before comparing titles. A title can be reused after archiving a milestone. */
export function createMilestoneFilterMatcher(
	query: string,
	milestoneValues: string[],
	resolveValue: MilestoneFilterValueResolver,
): (milestoneValue: string) => boolean {
	const id = resolveValue.resolveId(query);
	if (id) return (value) => resolveValue.resolveId(value) === id;

	// A title shared by several files has no unique ID. Keep the exact search across those files.
	const title = resolveValue.resolveExactTitle(query);
	if (title) return (value) => milestoneKey(resolveValue(value)) === milestoneKey(title);

	const candidates = milestoneValues.map(resolveValue);
	const closest = resolveClosestMilestoneFilterValue(query, candidates);
	const match = candidates.find((candidate) => normalizeMilestoneFilterValue(candidate) === closest);
	const closestId = match && resolveValue.resolveId(match);
	if (closestId) return (value) => resolveValue.resolveId(value) === closestId;
	return (value) => normalizeMilestoneFilterValue(resolveValue(value)) === closest;
}

export function resolveClosestMilestoneFilterValue(query: string, milestoneValues: string[]): string {
	const normalizedQuery = normalizeMilestoneFilterValue(query);
	if (!normalizedQuery) {
		return normalizedQuery;
	}

	const normalizedCandidates = Array.from(
		new Set(milestoneValues.map((value) => normalizeMilestoneFilterValue(value)).filter(Boolean)),
	).sort((left, right) => left.localeCompare(right));

	if (normalizedCandidates.length === 0) {
		return normalizedQuery;
	}

	if (normalizedCandidates.includes(normalizedQuery)) {
		return normalizedQuery;
	}

	const candidates: MilestoneCandidate[] = normalizedCandidates.map((value) => ({
		value,
		compact: compactMilestoneFilterValue(value),
	}));

	const fuse = new Fuse(candidates, {
		includeScore: true,
		threshold: 0.45,
		ignoreLocation: true,
		minMatchCharLength: 2,
		keys: [
			{ name: "value", weight: 0.7 },
			{ name: "compact", weight: 0.3 },
		],
	});

	const compactQuery = compactMilestoneFilterValue(normalizedQuery);
	const best =
		fuse.search(normalizedQuery)[0]?.item.value ??
		(compactQuery ? fuse.search(compactQuery)[0]?.item.value : undefined);

	return best ?? normalizedQuery;
}
