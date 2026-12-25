import type { Core } from "../core/backlog.ts";
import { isReadOnlyTask, type Task } from "../types/index.ts";
import { formatVacatedIdCleanupMessage, type VacatedIdCleanupReport } from "../utils/task-links.ts";
import { taskNotFoundMessage } from "../utils/task-path.ts";

/** The archive confirmation every TUI view shows. Three short lines, to fit the confirm popup. */
export function formatArchiveConfirmation(taskId: string): string {
	return `Archive {bold}${taskId}{/bold}?\nMoves it off the board and keeps\nits ID, record, and links.`;
}

/**
 * The footer text after deleting a draft, document or decision: "Deleted decision-2." and, on the
 * next lines, the records that lost their link to it and those that keep one.
 */
export function formatDeletionNotice(id: string, report: VacatedIdCleanupReport): string {
	const cleanup = formatVacatedIdCleanupMessage(id, report);
	return cleanup ? `Deleted ${id}.\n${cleanup}` : `Deleted ${id}.`;
}

/** The footer line every TUI view shows when a key would change a read-only task. */
export function formatReadOnlyNotice(task: Task): string {
	return ` {red-fg}Task is read-only${task.branch ? ` in branch ${task.branch}` : ""}.{/}`;
}

export interface TuiArchiveResult {
	archived: boolean;
	reason?: "read_only" | "cancelled" | "failed";
	/** Why core refused or failed, when it said so. */
	error?: string;
}

/**
 * Run the archive key for one task. A read-only task is refused before `confirm` is called, so a
 * view asks its question only when core will accept the answer. The archive itself, including
 * whether it is committed, is core's.
 */
export async function archiveTaskFromTui(
	core: Core,
	task: Task,
	confirm: (popup: { title: string; message: string }) => Promise<boolean>,
): Promise<TuiArchiveResult> {
	if (isReadOnlyTask(task)) return { archived: false, reason: "read_only" };
	if (!(await confirm({ title: "Archive Task", message: formatArchiveConfirmation(task.id) }))) {
		return { archived: false, reason: "cancelled" };
	}
	try {
		const archived = await core.archiveTask(task.id);
		return archived ? { archived } : { archived, reason: "failed" };
	} catch (error) {
		return { archived: false, reason: "failed", error: error instanceof Error ? error.message : "Unknown error" };
	}
}

/** The footer line for the outcome of the archive key, or null when the user said no. */
export function formatArchiveNotice(task: Task, result: TuiArchiveResult): string | null {
	if (result.archived) return ` {green-fg}Archived ${task.id}{/}`;
	if (result.reason === "read_only") return formatReadOnlyNotice(task);
	if (result.reason === "cancelled") return null;
	// Core refused or failed after the view's snapshot went stale, so its own reason is shown.
	return result.error
		? ` {red-fg}Error archiving task: ${result.error}{/}`
		: ` {red-fg}${taskNotFoundMessage(task.id)}{/}`;
}

export interface TuiEditTaskResult {
	changed?: boolean;
	task?: Task;
	reason?: string;
	error?: string;
	recoveryPath?: string;
}

/** Shared footer notice for `core.editTaskInTui` outcomes across Board, Tasks, and Drafts views. */
export function formatEditTaskOutcomeNotice(fallbackTask: Task, result: TuiEditTaskResult): string {
	switch (result.reason) {
		case "read_only":
			return formatReadOnlyNotice(result.task ?? fallbackTask);
		case "unsaved": {
			// Reason first, so it is read before the long path. As a separate footer segment, the path
			// starts on its own line when the two do not fit on one (see formatFooterContent).
			const reasonSegment = ` {red-fg}${result.error}{/}`;
			if (!result.recoveryPath) return reasonSegment;
			return `${reasonSegment} | {red-fg}Edit kept in ${result.recoveryPath}{/}`;
		}
		case "editor_failed":
			return " {red-fg}Editor exited with an error; task was not modified.{/}";
		case "not_found":
			return ` {red-fg}Task ${fallbackTask.id} was not found on this branch.{/}`;
		case "identity_conflict":
			return " {red-fg}File identity is inconsistent; make the frontmatter id match the filename, then retry.{/}";
		case "unreadable":
			return " {red-fg}Could not read the saved file; fix its YAML/markdown syntax.{/}";
		case "ambiguous":
			return " {red-fg}Numeric draft id is shared by multiple files; rename or fix their ids, then retry.{/}";
		default: {
			const id = result.task?.id ?? fallbackTask.id;
			return result.changed
				? ` {green-fg}Task ${id} marked modified.{/}`
				: ` {gray-fg}No changes detected for ${id}.{/}`;
		}
	}
}
