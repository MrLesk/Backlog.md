/** Validate before trimming so leading and trailing line breaks are rejected too. */
export function normalizeChecklistText(text: string, type: "Acceptance criteria" | "Definition of Done items"): string {
	if (/[\r\n]/.test(text)) {
		throw new Error(`${type} must be a single line. Add separate entries for separate items.`);
	}
	return text.trim();
}

export function normalizeAcceptanceCriterionText(text: string): string {
	return normalizeChecklistText(text, "Acceptance criteria");
}
