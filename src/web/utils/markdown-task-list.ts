/** Minimal hast shape: only the fields this plugin reads or writes. */
type HtmlNode = {
	type: string;
	tagName?: string;
	properties?: Record<string, unknown>;
	position?: { start?: { offset?: number } };
	children?: HtmlNode[];
};

/** A list marker (`-`, `*`, `+`, `1.` or `1)`), its spacing, then the task-list box whose mark is captured. */
const TASK_LIST_ITEM_START = /^(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\]/;

function findCheckbox(node: HtmlNode): HtmlNode | undefined {
	for (const child of node.children ?? []) {
		if (child.tagName === "input" && child.properties?.type === "checkbox") return child;
		// A nested list item owns its own checkbox.
		if (child.tagName === "li") continue;
		const nested = findCheckbox(child);
		if (nested) return nested;
	}
	return undefined;
}

/**
 * Rehype plugin that gives each task-list checkbox a `data-source-offset` attribute: where its list item starts in
 * the Markdown source, so a click can change that item's `[ ]` or `[x]` with `toggleTaskListItem`.
 */
export function markTaskListSourceOffsets() {
	const visit = (node: HtmlNode) => {
		const offset = node.position?.start?.offset;
		if (node.tagName === "li" && offset !== undefined) {
			const checkbox = findCheckbox(node);
			if (checkbox?.properties) checkbox.properties.dataSourceOffset = offset;
		}
		for (const child of node.children ?? []) visit(child);
	};
	return visit;
}

/**
 * The source with the task-list item that starts at `offset` checked or unchecked, every other character unchanged.
 * Returns null when no task-list item starts there.
 */
export function toggleTaskListItem(source: string, offset: number, checked: boolean): string | null {
	const match = TASK_LIST_ITEM_START.exec(source.slice(offset));
	if (!match) return null;
	// The mark is the character before the closing bracket.
	const markIndex = offset + match[0].length - 2;
	return `${source.slice(0, markIndex)}${checked ? "x" : " "}${source.slice(markIndex + 1)}`;
}
