import { SEARCH_RESULT_TYPES, type SearchResultType } from "../types/index.ts";

/**
 * Reads the repeated `--type` values of a search command, ignoring case. A value that is not a result
 * type is reported and left out, and the search goes on with the others.
 */
export function parseSearchTypeOption(values: string[]): SearchResultType[] {
	return values
		.map((value) => value.toLowerCase())
		.filter((value): value is SearchResultType => {
			if (SEARCH_RESULT_TYPES.includes(value as SearchResultType)) return true;
			console.warn(`Ignoring unsupported type '${value}'. Supported: ${SEARCH_RESULT_TYPES.join(", ")}`);
			return false;
		});
}
