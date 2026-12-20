import { taskAcceptanceCriteria } from "../markdown/task-body.ts";
import type { Task } from "../types/index.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { getAcceptanceCriteriaProgressCounts } from "./task-detail.ts";

type Checklist = Pick<Task, "acceptanceCriteriaItems" | "rowSummary" | "rawContent" | "bodyDeferred">;

/** Boards can ask before submitting a move using just the displayed progress counts. */
export function needsCompletionOverride(
	task: Checklist,
	targetStatus: string,
	statuses: readonly string[],
	previousStatus?: string,
): boolean {
	if (!isTerminalStatus(targetStatus, statuses) || isTerminalStatus(previousStatus, statuses)) return false;
	const progress = getAcceptanceCriteriaProgressCounts(task);
	return progress !== null && progress.checked < progress.total;
}

export class TaskCompletionConflict extends RecordRefusedError {
	readonly prompt: string;

	constructor(task: Checklist, status: string) {
		const open = taskAcceptanceCriteria(task)
			.filter((item) => !item.checked)
			.map((item) => item.index);
		const reason = `Unchecked acceptance criteria: ${open.join(", ")}.`;
		super(`${reason} Check them with --check-ac ${open.join(",")} or use --force to finish anyway.`);
		this.prompt = `${reason} Move to "${status}" anyway?`;
	}
}
