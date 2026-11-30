import { ARCHIVED_DOCUMENT_NOTICE } from "../../core/backlog.ts";
import type { Document } from "../../types/index.ts";
import { documentSelector } from "../../utils/document-id.ts";
import { formatUtcDateForDisplay } from "../../utils/utc-date-display.ts";
import type { CallToolResult } from "../types.ts";

function formatTags(tags?: string[]): string {
	if (!tags || tags.length === 0) {
		return "Tags: (none)";
	}
	return `Tags: ${tags.join(", ")}`;
}

export function formatFileSummary(file: Extract<Document, { kind: "file" }>): string {
	return `  ${documentSelector(file)} - ${file.title} (path: ${file.path})`;
}

function documentHeader(document: Document): string[] {
	if (document.kind === "file")
		return [document.title, `Path: ${document.path}`, `Selector: ${documentSelector(document)}`];

	const lines = [
		...(document.archived ? [ARCHIVED_DOCUMENT_NOTICE, ""] : []),
		`Document ${document.id} - ${document.title}`,
		`Type: ${document.type}`,
		`Path: ${document.path ?? "(unknown)"}`,
		`Created: ${formatUtcDateForDisplay(document.createdDate, { appendUtcLabel: true })}`,
	];
	if (document.updatedDate)
		lines.push(`Updated: ${formatUtcDateForDisplay(document.updatedDate, { appendUtcLabel: true })}`);
	lines.push(formatTags(document.tags));
	return lines;
}

export async function formatDocumentCallResult(
	document: Document,
	options: { includeContent?: boolean; summaryLines?: string[] } = {},
): Promise<CallToolResult> {
	const summary = options.summaryLines?.filter((line) => line.trim().length > 0).join("\n");
	const lines = documentHeader(document);
	if (options.includeContent !== false) {
		lines.push("", document.rawContent.trim() ? document.rawContent : "(empty document)");
	}
	const documentText = lines.join("\n");
	const text = summary ? `${summary}\n\n${documentText}` : documentText;

	return {
		content: [
			{
				type: "text",
				text,
			},
		],
	};
}
