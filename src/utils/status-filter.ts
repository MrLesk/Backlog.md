/**
 * The form in which this file compares status names. Letter case and spaces do not matter, so a person can type "todo"
 * for "To Do". The check of a typed name and the comparison with the tasks use the same form. Otherwise a name that the
 * settings accept would miss a task whose file writes it with other spaces.
 * Headings, columns and counts are stricter: for them "Todo" and "To Do" are two statuses, as in
 * `normalizeStatusForComparison` (terminal-status.ts).
 */
function normalizeStatusName(status: string): string {
	return status.toLowerCase().replace(/\s+/g, "");
}

/**
 * The names of a status filter, for `statusMatchesSet`. Blank names are dropped. An empty set means that there is no
 * filter, so callers skip the comparison then.
 */
export function normalizeStatusSet(values: string | string[] | undefined): Set<string> {
	const list = Array.isArray(values) ? values : values ? [values] : [];
	return new Set(list.map(normalizeStatusName).filter((value) => value.length > 0));
}

/** Whether a set from `normalizeStatusSet` contains the status of a task. */
export function statusMatchesSet(wanted: Set<string>, status: string | null | undefined): boolean {
	return wanted.has(normalizeStatusName(status ?? ""));
}

/** Resolve names entered in filters against the same allowed statuses on every surface. */
export function resolveConfiguredStatuses(
	inputs: readonly string[],
	allowedStatuses: readonly string[],
): { values: string[]; invalid: string[]; validStatuses: string[] } {
	const canonicalByName = new Map<string, string>();
	for (const status of allowedStatuses) {
		const key = normalizeStatusName(status);
		if (!canonicalByName.has(key)) canonicalByName.set(key, status);
	}

	const values = new Set<string>();
	const invalid: string[] = [];
	for (const input of inputs) {
		const raw = input.trim();
		if (!raw) continue;
		const canonical = canonicalByName.get(normalizeStatusName(raw));
		if (canonical) {
			values.add(canonical);
		} else {
			invalid.push(raw);
		}
	}

	return { values: [...values], invalid, validStatuses: [...canonicalByName.values()] };
}
