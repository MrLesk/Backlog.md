import { SEARCH_RESULT_TYPES, type SearchResultType } from "../types/index.ts";

/** The values of the parameters `names`, each split at commas, trimmed, and without empty ones. */
export function collectDelimitedSearchParams(url: URL, names: string[]): string[] {
	const values = names.flatMap((name) => url.searchParams.getAll(name));
	return values
		.flatMap((value) => value.split(","))
		.map((value) => value.trim())
		.filter((value) => value.length > 0);
}

/**
 * A search request as the browser's two search routes read it: one project's search (`/api/search`) and the
 * workspace's (`/api/workspace/search`). The project route checks the filter values against its configuration; the
 * workspace route applies them as given in every project.
 */
export interface SearchRequest {
	query?: string;
	types?: SearchResultType[];
	limit?: number;
	status: string[];
	excludeStatus: string[];
	priority: string[];
	project: string[];
	assignee: string[];
	labels: string[];
	modifiedFiles: string[];
}

/** Reads a search request, or says why it is refused: a limit that is not a positive integer, or no known type. */
export function readSearchRequest(url: URL): SearchRequest | { error: string } {
	const params = url.searchParams;
	const limitParam = params.get("limit");
	const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
	if (limit !== undefined && (Number.isNaN(limit) || limit <= 0)) {
		return { error: "limit must be a positive integer" };
	}
	const typeParams = [...params.getAll("type"), ...params.getAll("types")].map((value) => value.toLowerCase());
	const types = typeParams.filter((value): value is SearchResultType =>
		SEARCH_RESULT_TYPES.includes(value as SearchResultType),
	);
	if (typeParams.length > 0 && types.length === 0) return { error: "type must be task, document, or decision" };
	return {
		query: params.get("query") ?? undefined,
		types: typeParams.length > 0 ? types : undefined,
		limit,
		status: params.getAll("status"),
		excludeStatus: collectDelimitedSearchParams(url, [
			"excludeStatus",
			"exclude-status",
			"excludeStatuses",
			"exclude-statuses",
		]),
		priority: params.getAll("priority"),
		project: params.getAll("project"),
		assignee: listValues(params, "assignee", "assignees"),
		labels: listValues(params, "label", "labels"),
		modifiedFiles: listValues(params, "modifiedFile", "modifiedFiles"),
	};
}

/**
 * The values of a repeated parameter and of its plural form, which also takes a list separated by commas: trimmed, and
 * without empty ones.
 */
function listValues(params: URLSearchParams, name: string, plural: string): string[] {
	const values = [...params.getAll(name), ...params.getAll(plural)];
	const list = params.get(plural);
	if (list) values.push(...list.split(","));
	return values.map((value) => value.trim()).filter((value) => value.length > 0);
}
