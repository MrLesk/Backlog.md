import { type Document, SEARCH_RESULT_TYPES, type SearchResult, type SearchResultType } from "../types/index.ts";
import { documentSelector } from "../utils/document-id.ts";

const SEARCH_RESULT_HEADINGS: Record<SearchResultType, string> = {
	task: "Tasks:",
	document: "Documents:",
	decision: "Decisions:",
};

export function formatScore(score: number | null): string {
	if (score === null || score === undefined) {
		return "";
	}
	// Invert score so higher is better (Fuse.js uses 0=perfect match, 1=no match)
	const invertedScore = 1 - score;
	return ` [score ${invertedScore.toFixed(3)}]`;
}

export function documentListRow(document: Document): string {
	return `${documentSelector(document)} - ${document.title}`;
}

function formatSearchResultRow(result: SearchResult): string {
	const scoreText = formatScore(result.score);
	if (result.type === "task") {
		const { task } = result;
		const statusText = task.status ? ` (${task.status})` : "";
		const priorityText = task.priority ? ` [${task.priority.toUpperCase()}]` : "";
		return `  ${task.id} - ${task.title}${statusText}${priorityText}${scoreText}`;
	}
	if (result.type === "document") return `  ${documentListRow(result.document)}${scoreText}`;
	return `  ${result.decision.id} - ${result.decision.title}${scoreText}`;
}

/** The `backlog search --plain` text for results given in plain printed order: one heading per result type. */
export function formatSearchPlainText(results: SearchResult[]): string {
	const sections = SEARCH_RESULT_TYPES.flatMap((type) => {
		const group = results.filter((result) => result.type === type);
		return group.length > 0 ? [[SEARCH_RESULT_HEADINGS[type], ...group.map(formatSearchResultRow)].join("\n")] : [];
	});
	return sections.length > 0 ? sections.join("\n\n") : "No results found.";
}
