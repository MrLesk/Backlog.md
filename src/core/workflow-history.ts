import type {
	AcceptanceCriterion,
	ChecklistItemNumbers,
	Task,
	TaskUpdateInput,
	WorkflowHistoryEntry,
} from "../types/index.ts";
import { formatUtcTimestamp } from "../utils/utc-timestamp.ts";

/*
 * Workflow history: one entry per Backlog command that put a task on the board or changed its status
 * or checkboxes. Every interface saves tasks through core, and core calls these functions, so each
 * recording rule lives here and nowhere else.
 */

/**
 * The status a command changes from: the displayed status when the command sets one, otherwise the
 * file's. `saveLockedTask` also passes it to the status change callback, so changing it changes that too.
 */
export function statusBefore(previous: Task, visible?: Task, input?: TaskUpdateInput): string {
	return (input?.status !== undefined ? visible?.status : undefined) ?? previous.status ?? "";
}

/** A created task or a promoted draft starts on the board. There is no status before it. */
export function recordEnteredBoard(task: Task, author?: string): void {
	const entry: WorkflowHistoryEntry = { at: formatUtcTimestamp(), status: task.status };
	if (author) entry.author = author;
	task.workflowHistory = [...(task.workflowHistory ?? []), entry];
}

/**
 * Keep the history of the file being saved, plus an entry when the command changed the status or
 * ticked or cleared checkboxes. `previous` is that file before the command; `visible` and `input`
 * are the displayed task and the requested edit, when the command has them.
 */
export function recordWorkflowChanges(previous: Task, task: Task, visible?: Task, input?: TaskUpdateInput): void {
	appendChange(previous, task, statusBefore(previous, visible, input), task.status, input?.author);
}

/**
 * Demotion takes a task off the board even when the draft keeps its status for a later promotion.
 * The entry starts from the status the person saw.
 */
export function recordMovedToDrafts(previous: Task, draft: Task, visible: Task, author?: string): void {
	appendChange(previous, draft, visible.status, "Draft", author);
}

/** Show the entries of every displayed copy of a task once, oldest first. */
export function mergeWorkflowHistories(
	histories: (WorkflowHistoryEntry[] | undefined)[],
): WorkflowHistoryEntry[] | undefined {
	const unique = new Map<string, WorkflowHistoryEntry>();
	for (const entry of histories.flatMap((history) => history ?? [])) {
		// The parser builds every entry with the same key order, so equal entries give equal JSON.
		// Identical entries collapse to one: the same change repeated within one second shows once
		// here, while each file keeps all of its entries.
		unique.set(JSON.stringify(entry), entry);
	}
	const merged = [...unique.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
	return merged.length ? merged : undefined;
}

function appendChange(previous: Task, task: Task, from: string, status: string, author?: string): void {
	const ac = checklistFlips(previous.acceptanceCriteriaItems, task.acceptanceCriteriaItems);
	const dod = checklistFlips(previous.definitionOfDoneItems, task.definitionOfDoneItems);

	// Entries never carry undefined values: the YAML writer would not round-trip them.
	const entry: WorkflowHistoryEntry = { at: formatUtcTimestamp() };
	if (author) entry.author = author;
	if (from !== status) {
		entry.from = from;
		entry.status = status;
	}
	const checked = itemNumbers(ac.checked, dod.checked);
	if (checked) entry.checked = checked;
	const unchecked = itemNumbers(ac.unchecked, dod.unchecked);
	if (unchecked) entry.unchecked = unchecked;

	// The list always continues from the file before the command, whatever `task` carries, so entries
	// typed or deleted by hand in the terminal editor are discarded. Assign it even when nothing is recorded.
	const recorded = entry.status !== undefined || checked || unchecked;
	task.workflowHistory = recorded ? [...(previous.workflowHistory ?? []), entry] : previous.workflowHistory;
}

/**
 * An item counts as ticked or cleared only when its text is unchanged; added, removed or reworded
 * items are not recorded. Items are matched by text and reported by their number in the saved list.
 */
function checklistFlips(
	before: AcceptanceCriterion[] | undefined,
	after: AcceptanceCriterion[] | undefined,
): { checked: number[]; unchecked: number[] } {
	// Items with the same text pair up in list order.
	const earlier = new Map<string, AcceptanceCriterion[]>();
	for (const item of before ?? []) earlier.set(item.text, [...(earlier.get(item.text) ?? []), item]);

	const flips = { checked: [] as number[], unchecked: [] as number[] };
	// The saved list is numbered 1, 2, 3... in index order.
	const saved = [...(after ?? [])].sort((a, b) => a.index - b.index);
	saved.forEach((item, position) => {
		const match = earlier.get(item.text)?.shift();
		if (!match || match.checked === item.checked) return;
		(item.checked ? flips.checked : flips.unchecked).push(position + 1);
	});
	return flips;
}

function itemNumbers(ac: number[], dod: number[]): ChecklistItemNumbers | undefined {
	if (!ac.length && !dod.length) return undefined;
	const numbers: ChecklistItemNumbers = {};
	if (ac.length) numbers.ac = ac;
	if (dod.length) numbers.dod = dod;
	return numbers;
}
