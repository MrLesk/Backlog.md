import { TASK_VIEW_SORTS, type TaskViewSort, taskViewSort } from "../utils/task-sorting.ts";
import { openSingleSelectFilterPopup } from "./components/filter-popup.ts";
import { readPreference, savePreference } from "./preferences.ts";
import type { ScreenInterface } from "./tui.ts";

const labels: Record<TaskViewSort, string> = {
	default: "Default order",
	newest: "Newest first",
	"due-date": "Due date, earliest first",
};

// Workspace queries expect the sort field to be absent for their default project order.
function savedField(value: string | undefined): string | undefined {
	const order = taskViewSort(value);
	return order === "default" ? undefined : order;
}

/** An explicit task list --sort applies to this session. Only a choice in the picker changes the saved order. */
export function createTaskSort(
	root: string,
	view: "list" | "board" | "workspace-list" | "workspace-board",
	initial?: string,
) {
	const preference = `sort-${Bun.hash(root).toString(36)}-${view}`;
	let field = initial ?? savedField(readPreference(preference));

	return {
		get field() {
			return field;
		},
		get order() {
			return taskViewSort(field?.toLowerCase());
		},
		get shortcutLabel() {
			const order = this.order;
			return order === "default" ? "Sort by" : labels[order];
		},
		async choose(screen: ScreenInterface) {
			const chosen = await openSingleSelectFilterPopup({
				screen,
				title: "Sort by",
				selectedValue: field?.toLowerCase() ?? "default",
				choices: TASK_VIEW_SORTS.map((value) => ({ value, label: labels[value] })),
			});
			if (chosen === null) return false;
			field = savedField(chosen);
			savePreference(preference, chosen);
			return true;
		},
	};
}
