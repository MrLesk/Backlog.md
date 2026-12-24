import { taskAcceptanceCriteria, taskDefinitionOfDone } from "../markdown/task-body.ts";
import type { Task } from "../types/index.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";

type TaskChecklists = Pick<
	Task,
	"acceptanceCriteriaItems" | "definitionOfDoneItems" | "rowSummary" | "rawContent" | "bodyDeferred"
>;

/** The checklists that still have unchecked items, with the positions of those items. */
function openChecklists(task: TaskChecklists) {
	const required = [
		{ name: "acceptance criteria", flag: "--check-ac", items: taskAcceptanceCriteria(task) },
		{ name: "Definition of Done items", flag: "--check-dod", items: taskDefinitionOfDone(task) },
	];
	return required
		.map(({ name, flag, items }) => ({
			name,
			flag,
			open: items.filter((item) => !item.checked).map((item) => item.index),
		}))
		.filter(({ open }) => open.length > 0);
}

/** A browser row has no checklists. It carries the answer the server computed here. */
export function hasUncheckedItems(task: TaskChecklists): boolean {
	return task.rowSummary ? task.rowSummary.hasUncheckedItems : openChecklists(task).length > 0;
}

/** Boards can ask before submitting a move using just the displayed task. */
export function needsCompletionOverride(
	task: TaskChecklists,
	targetStatus: string,
	statuses: readonly string[],
	previousStatus?: string,
): boolean {
	if (!isTerminalStatus(targetStatus, statuses) || isTerminalStatus(previousStatus, statuses)) return false;
	return hasUncheckedItems(task);
}

export class TaskCompletionConflict extends RecordRefusedError {
	/** Names the open items only. The message adds the options of `task edit`, the prompt adds a question. */
	readonly reason: string;
	readonly prompt: string;

	constructor(task: TaskChecklists, status: string) {
		const lists = openChecklists(task);
		const reason = lists.map(({ name, open }) => `Unchecked ${name}: ${open.join(", ")}.`).join(" ");
		const flags = lists.map(({ flag, open }) => `${flag} ${open.join(",")}`).join(" ");
		super(`${reason} Check them with ${flags} or use --force to finish anyway.`);
		this.reason = reason;
		this.prompt = `${reason} Move to "${status}" anyway?`;
	}
}
