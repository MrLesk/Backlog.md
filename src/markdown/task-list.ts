import { fromMarkdown } from "mdast-util-from-markdown";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { literalHtml, stripProseCommentsWithMap } from "./prose-comments.ts";

export const TASK_MARKDOWN_FIELDS = [
	"description",
	"implementationPlan",
	"implementationNotes",
	"finalSummary",
] as const;

export type TaskMarkdownCheckboxField = (typeof TASK_MARKDOWN_FIELDS)[number];

export interface MarkdownCheckboxItem {
	index: number;
	checked: boolean;
	markOffset: number;
}

/** A list marker (`-`, `*`, `+`, `1.` or `1)`), spacing, and GFM task-list box with the mark captured. */
const TASK_LIST_ITEM_START = /^(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\](?=[ \t\r\n]|$)/;

export function isTaskMarkdownCheckboxField(value: unknown): value is TaskMarkdownCheckboxField {
	return typeof value === "string" && (TASK_MARKDOWN_FIELDS as readonly string[]).includes(value);
}

/** Return GFM task-list checkboxes in document order, skipping code blocks and prose comments. */
export function findMarkdownCheckboxes(source: string): MarkdownCheckboxItem[] {
	const { text, mapOffset } = stripProseCommentsWithMap(source);
	const tree = fromMarkdown(text, { extensions: [literalHtml] });
	const items: MarkdownCheckboxItem[] = [];

	function visit(node: { type: string; position?: { start?: { offset?: number } }; children?: unknown[] }) {
		if (node.type === "code" || node.type === "inlineCode") return;
		if (node.type === "listItem") {
			const offset = node.position?.start?.offset;
			const firstChild = node.children?.[0] as { type?: string } | undefined;
			if (offset !== undefined && firstChild?.type === "paragraph") {
				const match = TASK_LIST_ITEM_START.exec(text.slice(offset));
				if (match) {
					const visibleMarkOffset = offset + match[0].length - 2;
					items.push({
						index: items.length,
						checked: match[1] !== " ",
						markOffset: mapOffset(visibleMarkOffset),
					});
				}
			}
		}
		for (const child of node.children ?? []) {
			visit(child as { type: string; position?: { start?: { offset?: number } }; children?: unknown[] });
		}
	}

	visit(tree as { type: string; position?: { start?: { offset?: number } }; children?: unknown[] });
	return items;
}

/**
 * Toggle the checkbox at sequential `index` while leaving every other byte in `source` unchanged.
 * Throws `RecordRefusedError` if `index` is invalid or out of range.
 */
export function toggleMarkdownCheckbox(
	source: string,
	index: number,
	checked: boolean,
): { changed: boolean; source: string } {
	if (!Number.isInteger(index) || index < 0) {
		throw new RecordRefusedError("Checkbox index must be a non-negative integer.");
	}
	const item = findMarkdownCheckboxes(source)[index];
	if (!item) {
		throw new RecordRefusedError(`Checkbox #${index + 1} was not found in the current Markdown.`);
	}
	const currentMark = source[item.markOffset];
	if (currentMark !== " " && currentMark !== "x" && currentMark !== "X") {
		throw new RecordRefusedError(`Checkbox #${index + 1} could not be mapped to the Markdown source.`);
	}
	if (item.checked === checked) {
		return { changed: false, source };
	}
	const nextMark = checked ? "x" : " ";
	return {
		changed: true,
		source: `${source.slice(0, item.markOffset)}${nextMark}${source.slice(item.markOffset + 1)}`,
	};
}
