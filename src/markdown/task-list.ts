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

/** GFM task-list box at the start of a list item's first paragraph, requiring trailing whitespace and content. */
const TASK_BOX_START = /^\[([ xX])\][ \t\r\n]+(?=\S)/;

export function isTaskMarkdownCheckboxField(value: unknown): value is TaskMarkdownCheckboxField {
	return typeof value === "string" && (TASK_MARKDOWN_FIELDS as readonly string[]).includes(value);
}

/** Return GFM task-list checkboxes in document order, skipping code blocks and prose comments. */
export function findMarkdownCheckboxes(source: string): MarkdownCheckboxItem[] {
	const { text, mapOffset } = stripProseCommentsWithMap(source);
	const tree = fromMarkdown(text, { extensions: [literalHtml] });
	const items: MarkdownCheckboxItem[] = [];

	function visit(node: {
		type: string;
		position?: { start?: { offset?: number }; end?: { offset?: number } };
		children?: unknown[];
	}) {
		if (node.type === "code" || node.type === "inlineCode") return;
		if (node.type === "listItem") {
			const firstChild = node.children?.[0] as
				| { type?: string; position?: { start?: { offset?: number }; end?: { offset?: number } } }
				| undefined;
			const startOffset = firstChild?.position?.start?.offset;
			const endOffset = firstChild?.position?.end?.offset;
			if (firstChild?.type === "paragraph" && startOffset !== undefined && endOffset !== undefined) {
				const match = TASK_BOX_START.exec(text.slice(startOffset, endOffset));
				if (match) {
					items.push({
						index: items.length,
						checked: match[1] !== " ",
						markOffset: mapOffset(startOffset + 1),
					});
				}
			}
		}
		for (const child of node.children ?? []) {
			visit(
				child as {
					type: string;
					position?: { start?: { offset?: number }; end?: { offset?: number } };
					children?: unknown[];
				},
			);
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
