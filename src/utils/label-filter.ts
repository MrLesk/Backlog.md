import type { LabelMatchMode } from "../types/index.ts";

function normalizeLabel(label: string): string {
	return label.trim().toLowerCase();
}

function compareCodeUnits(left: string, right: string): number {
	if (left < right) return -1;
	if (left > right) return 1;
	return 0;
}

/**
 * Collect available labels from configuration and records, de-duplicated and sorted
 * alphabetically while preserving the first-seen casing so UI surfaces familiar labels.
 */
export function collectAvailableLabels(
	items: ReadonlyArray<{ readonly labels?: readonly string[] }>,
	configured: readonly string[] = [],
): string[] {
	const seen = new Set<string>();
	const ordered: string[] = [];

	const addLabel = (label: string | undefined) => {
		if (!label) return;
		const normalized = normalizeLabel(label);
		if (normalized.length === 0) return;
		if (seen.has(normalized)) return;
		seen.add(normalized);
		ordered.push(label);
	};

	for (const label of configured) {
		addLabel(label);
	}

	for (const item of items) {
		for (const label of item.labels || []) {
			addLabel(label);
		}
	}

	return ordered.sort((left, right) => {
		const leftKey = normalizeLabel(left).normalize("NFD");
		const rightKey = normalizeLabel(right).normalize("NFD");
		const result = compareCodeUnits(leftKey, rightKey);
		return result !== 0 ? result : compareCodeUnits(left, right);
	});
}

/**
 * Build a short, footer-friendly summary for the current label filter selection.
 * Examples:
 * - [] => "Labels: All"
 * - ["bug"] => "Labels: bug"
 * - ["bug", "ui"] => "Labels: bug, ui"
 * - ["bug", "ui", "infra"] => "Labels: bug, ui +1"
 */
export function formatLabelSummary(selected: string[]): string {
	if (!selected || selected.length === 0) {
		return "Labels: All";
	}
	if (selected.length === 1) {
		return `Labels: ${selected[0]}`;
	}
	if (selected.length === 2) {
		return `Labels: ${selected[0]}, ${selected[1]}`;
	}
	const remaining = selected.length - 2;
	return `Labels: ${selected[0]}, ${selected[1]} +${remaining}`;
}

export function labelsToLower(labels: string[]): string[] {
	return labels.map(normalizeLabel).filter((label) => label.length > 0);
}

export function areLabelSelectionsEqual(left: string[], right: string[]): boolean {
	const normalizedLeft = labelsToLower(left);
	const normalizedRight = labelsToLower(right);

	if (normalizedLeft.length !== normalizedRight.length) {
		return false;
	}

	const leftLabels = new Set(normalizedLeft);
	return normalizedRight.every((label) => leftLabels.has(label));
}

export function matchesLabelFilter(
	itemLabels: readonly string[] | undefined,
	filterLabels: readonly string[],
	mode: LabelMatchMode = "any",
): boolean {
	const required = labelsToLower([...filterLabels]);
	if (required.length === 0) return true;
	const present = new Set(labelsToLower([...(itemLabels ?? [])]));
	if (present.size === 0) return false;
	return mode === "all" ? required.every((label) => present.has(label)) : required.some((label) => present.has(label));
}
