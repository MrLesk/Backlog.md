/* Checklist alignment utilities for consistent checkbox display */

export interface ChecklistItem {
	text: string;
	checked: boolean;
}

/**
 * Format a checklist item with aligned checkbox display
 */
export function formatChecklistItem(
	item: ChecklistItem,
	options: {
		padding?: string;
		checkedSymbol?: string;
		uncheckedSymbol?: string;
	} = {},
): string {
	const { padding = " ", checkedSymbol = "[x]", uncheckedSymbol = "[ ]" } = options;

	const checkbox = item.checked ? checkedSymbol : uncheckedSymbol;
	return `${padding}${checkbox} ${item.text}`;
}
