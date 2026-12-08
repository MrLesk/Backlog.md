import { DEFAULT_STATUSES } from "../constants/index.ts";
import type { BacklogConfig, SearchFilters, SearchPriorityFilter, SearchResultType } from "../types/index.ts";
import { formatValidPriorityValues, resolvePriorityValue } from "../utils/priority-config.ts";
import { resolveConfiguredStatuses } from "../utils/status-filter.ts";

const ALLOWED_SEARCH_RESULT_TYPES: readonly SearchResultType[] = ["task", "document", "decision"];

export interface RawSearchRequestInput {
	query?: string;
	limitRaw?: string | number | null;
	typesRaw?: string[];
	status?: string | string[];
	excludeStatus?: string | string[];
	priority?: string | string[];
	assignee?: string | string[];
	labels?: string | string[];
	modifiedFiles?: string | string[];
	includeReadiness?: boolean;
}

export interface NormalizedSearchRequest {
	query?: string;
	limit?: number;
	types?: SearchResultType[];
	filters: SearchFilters;
	includeReadiness?: boolean;
}

function toValueList(values?: string | string[]): string[] {
	if (values === undefined) return [];
	return Array.isArray(values) ? values : [values];
}

function toTrimmedValues(values?: string | string[]): string[] {
	return toValueList(values)
		.map((value) => value.trim())
		.filter((value) => value.length > 0);
}

function collapseSingleOrArray<T>(items: T[]): T | T[] | undefined {
	if (items.length === 0) return undefined;
	return items.length === 1 ? items[0] : items;
}

export function configuredWorkflowStatuses(config?: BacklogConfig | null): string[] {
	return config?.statuses && config.statuses.length > 0 ? config.statuses : [...DEFAULT_STATUSES];
}

export function normalizeSearchFilters(
	input: Omit<RawSearchRequestInput, "query" | "limitRaw" | "typesRaw" | "includeReadiness">,
	config?: BacklogConfig | null,
): { ok: true; filters: SearchFilters } | { ok: false; error: string } {
	const filters: SearchFilters = {};

	const statuses = toValueList(input.status).filter((value) => value.length > 0);
	const collapsedStatuses = collapseSingleOrArray(statuses);
	if (collapsedStatuses !== undefined) {
		filters.status = collapsedStatuses;
	}

	const excludedRaw = toTrimmedValues(input.excludeStatus).flatMap((entry) =>
		entry
			.split(",")
			.map((part) => part.trim())
			.filter((part) => part.length > 0),
	);
	if (excludedRaw.length > 0) {
		const { values, invalid, validStatuses } = resolveConfiguredStatuses(
			excludedRaw,
			configuredWorkflowStatuses(config),
		);
		if (invalid.length > 0) {
			return {
				ok: false,
				error: `Invalid excludeStatus filter: ${invalid.join(", ")}. Valid statuses are: ${validStatuses.join(", ")}`,
			};
		}
		const collapsedExcluded = collapseSingleOrArray(values);
		if (collapsedExcluded !== undefined) {
			filters.excludeStatus = collapsedExcluded;
		}
	}

	const priorityInputs = toValueList(input.priority).filter((value) => value.length > 0);
	if (priorityInputs.length > 0) {
		const resolved: SearchPriorityFilter[] = [];
		for (const rawPriority of priorityInputs) {
			const normalized = resolvePriorityValue(rawPriority, config);
			if (!normalized) {
				return {
					ok: false,
					error: `Unsupported priority '${rawPriority}'. Use ${formatValidPriorityValues(config)}.`,
				};
			}
			resolved.push(normalized);
		}
		const collapsedPriority = collapseSingleOrArray(resolved);
		if (collapsedPriority !== undefined) {
			filters.priority = collapsedPriority;
		}
	}

	const assignees = collapseSingleOrArray(toTrimmedValues(input.assignee));
	if (assignees !== undefined) filters.assignee = assignees;

	const labels = collapseSingleOrArray(toTrimmedValues(input.labels));
	if (labels !== undefined) filters.labels = labels;

	const modifiedFiles = collapseSingleOrArray(toTrimmedValues(input.modifiedFiles));
	if (modifiedFiles !== undefined) filters.modifiedFiles = modifiedFiles;

	return { ok: true, filters };
}

export function normalizeSearchRequest(
	input: RawSearchRequestInput,
	config?: BacklogConfig | null,
): { ok: true; request: NormalizedSearchRequest } | { ok: false; error: string } {
	let limit: number | undefined;
	if (input.limitRaw !== undefined && input.limitRaw !== null && input.limitRaw !== "") {
		const parsed = typeof input.limitRaw === "number" ? input.limitRaw : Number.parseInt(String(input.limitRaw), 10);
		if (!Number.isInteger(parsed) || Number.isNaN(parsed) || parsed <= 0) {
			return { ok: false, error: "limit must be a positive integer" };
		}
		limit = parsed;
	}

	let types: SearchResultType[] | undefined;
	if (input.typesRaw && input.typesRaw.length > 0) {
		const normalizedTypes = input.typesRaw
			.map((value) => value.trim().toLowerCase())
			.filter((value): value is SearchResultType => ALLOWED_SEARCH_RESULT_TYPES.includes(value as SearchResultType));
		if (normalizedTypes.length === 0) {
			return { ok: false, error: "type must be task, document, or decision" };
		}
		types = normalizedTypes;
	}

	const normalizedFilters = normalizeSearchFilters(input, config);
	if (!normalizedFilters.ok) {
		return normalizedFilters;
	}

	return {
		ok: true,
		request: {
			query: input.query,
			limit,
			types,
			filters: normalizedFilters.filters,
			includeReadiness: input.includeReadiness,
		},
	};
}
