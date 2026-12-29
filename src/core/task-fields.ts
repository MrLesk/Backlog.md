import type { RecordCommit, RecordFile } from "../git/record-reader.ts";
import { comparableTasks, taskWithDetails } from "../markdown/task-body.ts";
import { TASK_FIELDS, type Task, type TaskField, type TaskFieldTimes, type TaskUpdateInput } from "../types/index.ts";
import { RecordRefusedError } from "../utils/entity-id.ts";
import { getRevision } from "../utils/revision.ts";
import { canonicalTaskId, taskIdsEqual } from "../utils/task-id.ts";
import { parseStoredUtcDate } from "../utils/utc-timestamp.ts";
import { normalizeLineEndings, recordHistory } from "./record-history.ts";
import type { TaskIdentityRecord } from "./task-identity-index.ts";
import { mergeWorkflowHistories, recordWorkflowChanges } from "./workflow-history.ts";

export class TaskAssignmentConflict extends RecordRefusedError {
	constructor(
		readonly prompt: string,
		readonly revision: string,
	) {
		super(`${prompt} Repeat this command with --take-over ${revision} to confirm.`);
	}
}

/** Confirmation is tied to the observed holder and their last assignment change.
 * A second session using the same display name must confirm too. */
export function checkAssignment(project: string, visible: Task, input: TaskUpdateInput): void {
	if (input.assignee === undefined) {
		if (input.takeOver !== undefined) {
			throw new RecordRefusedError("--take-over requires --assignee or --clear-assignees.");
		}
		return;
	}
	if (!visible.assignee.length) {
		if (input.takeOver !== undefined)
			throw new RecordRefusedError(`${visible.id} is now unassigned. Review it and try again without --take-over.`);
		return;
	}
	const revision = getRevision(
		JSON.stringify([
			project,
			canonicalTaskId(visible.id),
			visible.createdDate,
			visible.assignee,
			visible.fieldUpdatedAt?.assignee,
		]),
	);
	if (input.takeOver === revision) return;
	const action = input.assignee.length
		? `Replace the assignment with ${input.assignee.join(", ")}?`
		: "Remove the assignment?";
	throw new TaskAssignmentConflict(`${visible.id} is assigned to ${visible.assignee.join(", ")}. ${action}`, revision);
}

function comparableContent(task: Task): string {
	return JSON.stringify(
		{
			id: task.id,
			title: task.title,
			reporter: task.reporter,
			createdDate: task.createdDate,
			dueDate: task.dueDate,
			milestone: task.milestone,
			dependencies: task.dependencies ?? [],
			references: task.references ?? [],
			documentation: task.documentation ?? [],
			decisions: task.decisions ?? [],
			modifiedFiles: task.modifiedFiles ?? [],
			rawContent: task.rawContent ?? "",
			description: task.description,
			implementationPlan: task.implementationPlan,
			implementationNotes: task.implementationNotes,
			comments: task.comments ?? [],
			questions: task.questions ?? [],
			finalSummary: task.finalSummary,
			acceptanceCriteriaItems: task.acceptanceCriteriaItems ?? [],
			definitionOfDoneItems: task.definitionOfDoneItems ?? [],
			parentTaskId: task.parentTaskId,
			subtasks: task.subtasks ?? [],
			priority: task.priority,
			type: task.type,
			onStatusChange: task.onStatusChange,
		},
		(_key, value) => (typeof value === "string" ? normalizeLineEndings(value) : value),
	);
}

/**
 * The revision of a task or draft as a person sees it. The text, status, assignee and labels can come from different
 * branches (see `resolveTaskFields`), so the hash of one file cannot say whether the shown task has changed.
 * Its board position is left out, because an edit of the text does not replace it. Its per-field change markers
 * (`fieldUpdatedAt`) are included so an intervening edit invalidates earlier revisions even when a later edit restores
 * the previous value. Genuine no-op edits keep those markers and therefore preserve the revision.
 *
 * An edit compares this value with the one that a read printed, so both must get the same value for an unchanged task.
 * That is why `id` and `subtasks` are left out too: an ID can be written in several ways (TASK-1 and task-01), and a
 * read fills `subtasks` from the other tasks.
 */
export function taskRevision(shown: Task): string {
	const text = comparableContent({ ...taskWithDetails(shown), id: "", subtasks: undefined });
	const times = TASK_FIELDS.map((field) => shown.fieldUpdatedAt?.[field] ?? "");
	return getRevision(JSON.stringify([text, shown.status, shown.assignee, shown.labels, times]));
}

export function sameField(a: Task, b: Task, field: TaskField): boolean {
	if (field === "content") {
		const [left, right] = comparableTasks(a, b);
		return comparableContent(left) === comparableContent(right);
	}
	if (field === "status") return a.status === b.status;
	return JSON.stringify(a[field] ?? []) === JSON.stringify(b[field] ?? []);
}

function storedTime(task: Task, field: TaskField): number {
	return Date.parse(task.fieldUpdatedAt?.[field] ?? "") || 0;
}

function updateTime(task: Task): number {
	return parseStoredUtcDate(task.updatedDate)?.getTime() ?? 0;
}

/** A local value can already say To Do even when the displayed task is Done. */
export function changesVisibleField(task: Task, visible: Task, input: TaskUpdateInput): boolean {
	return (
		(input.status !== undefined && task.status !== visible.status) ||
		(input.assignee !== undefined && !sameField(task, visible, "assignee")) ||
		(input.labels !== undefined && !sameField(task, visible, "labels"))
	);
}

/** Advance just the field being written, even if a visible edit used a faster clock. */
export function advanceFieldTime(task: Task, field: TaskField, visible?: Task): void {
	const lastSeen = Math.max(storedTime(task, field), visible ? storedTime(visible, field) : 0);
	const stamp = new Date(Math.max(Date.now(), lastSeen + 1)).toISOString();
	task.fieldUpdatedAt = { ...task.fieldUpdatedAt, [field]: stamp };
}

/** A hand edit may have changed a field without advancing its timestamp.
 * Keep its file time before a later save changes the file time again. */
export function preserveManualChanges(local: Task, committed: Task): Task {
	if (!local.lastModified || local.fileRevision === committed.fileRevision || !taskIdsEqual(local.id, committed.id))
		return local;
	let times = local.fieldUpdatedAt;
	for (const field of TASK_FIELDS) {
		if (sameField(local, committed, field) || storedTime(local, field) > storedTime(committed, field)) continue;
		times = { ...times, [field]: local.lastModified.toISOString() };
	}
	return times === local.fieldUpdatedAt ? local : { ...local, fieldUpdatedAt: times };
}

/** Advance `field_updated_at` for fields that changed or were explicitly written. Returns whether any field advanced. */
export function stampFieldChanges(previous: Task | null, task: Task, visible?: Task, input?: TaskUpdateInput): boolean {
	if (!previous) return true;
	task.fieldUpdatedAt = previous.fieldUpdatedAt;
	let changed = false;
	for (const field of TASK_FIELDS) {
		const explicit = field !== "content" && input?.[field] !== undefined && visible && !sameField(task, visible, field);
		if (!explicit && !(field === "assignee" && input?.takeOver) && sameField(task, previous, field)) continue;
		advanceFieldTime(task, field, visible);
		changed = true;
	}
	return changed;
}

/** Stamps the fields a command changed and appends its workflow history entry; every save of an existing task goes through it. */
export function recordFieldChanges(
	previous: Task | null,
	task: Task,
	visible?: Task,
	input?: TaskUpdateInput,
): boolean {
	if (!previous) return true;
	recordWorkflowChanges(previous, task, visible, input);
	return stampFieldChanges(previous, task, visible, input);
}

type Candidate = TaskIdentityRecord & { task: Task };

interface FieldChange {
	time: number;
	/** When the commit or file with this value was written. A hand edit can leave the stored timestamp unchanged. */
	recorded: number;
	/** Git only stores seconds. Count edits to this field within the same tick along an ancestry path. */
	sequence: number;
	/** The version that changed this field, independent of later edits to other fields. */
	revision: string;
}

export interface TaskVersion {
	/** A common revision for related creations since the shared base. */
	introduced?: string;
	task: Task;
	fields: Record<TaskField, FieldChange>;
}

function compareChanges(a: FieldChange, b: FieldChange): number {
	if (a.time !== b.time) return a.time - b.time;
	if (a.recorded !== b.recorded) return a.recorded - b.recorded;
	if (a.sequence !== b.sequence) return a.sequence - b.sequence;
	return a.revision === b.revision ? 0 : a.revision < b.revision ? 1 : -1;
}

/** Attribute each value to the parent which supplied it, or to this edit. */
function version(
	task: Task,
	parents: TaskVersion[],
	at: number,
	revision = task.fileRevision ?? "",
	recorded = at,
): TaskVersion {
	const fields = {} as TaskVersion["fields"];
	for (const field of TASK_FIELDS) {
		const stamp = storedTime(task, field);
		let inherited: FieldChange | undefined;
		for (const parent of parents) {
			if (storedTime(parent.task, field) !== stamp || !sameField(task, parent.task, field)) continue;
			const change = parent.fields[field];
			if (!inherited || compareChanges(change, inherited) > 0) inherited = change;
		}
		if (inherited) {
			fields[field] = inherited;
			continue;
		}
		// A Git revert can bring back the old value and its old timestamp together.
		const explicit = stamp && parents.every((parent) => stamp > storedTime(parent.task, field));
		const time = explicit ? stamp : at;
		let sequence = 0;
		for (const parent of parents) {
			const prior = parent.fields[field];
			if (time && prior.time === time) sequence = Math.max(sequence, prior.sequence + 1);
		}
		fields[field] = { time, recorded, sequence, revision };
	}
	return { task, fields };
}

export function taskHistory(steps: RecordCommit[], parse: (file: RecordFile) => Task | undefined) {
	return recordHistory(
		steps,
		parse,
		(task) => canonicalTaskId(task.id),
		(task, parents: TaskVersion[], time, origin) => {
			const result = version(task, parents, time);
			if (time) result.introduced = parents.length ? parents[0]?.introduced : origin;
			return result;
		},
	);
}

function evidence(record: Candidate, committed: TaskVersion | undefined, baseline: Task | undefined): TaskVersion {
	const { task } = record;
	if (committed && task.fileRevision === committed.task.fileRevision) return committed;
	const parent = committed ?? (baseline ? version(baseline, [], 0) : undefined);
	const written = record.lastModified.getTime() || 0;
	const fallback =
		!parent && record.workingCopy && task.updatedDate ? parseStoredUtcDate(task.updatedDate)?.getTime() : undefined;
	return version(task, parent ? [parent] : [], fallback ?? written, task.fileRevision ?? record.branch, written);
}

/** Resolve independently edited fields without ever making the combined row a mutation target. */
export function resolveTaskFields(records: TaskIdentityRecord[]): Task | undefined {
	const candidates = records.filter((row): row is Candidate => row.task !== undefined);
	if (candidates.length <= 1) {
		const only = candidates[0];
		return only?.source ? { ...only.task, checkoutDependency: null } : only?.task;
	}
	const local = candidates.find((row) => row.workingCopy);
	const common = candidates.find((row) => row.baseline)?.baseline;
	const head = candidates.find((row) => row.head)?.head;
	const versions = candidates.map((row) => {
		const version = row.workingCopy ? evidence(row, head, common) : evidence(row, row.committed, row.baseline);
		return { row, version };
	});
	const times: TaskFieldTimes = {};
	const sources: Task["fieldSources"] = {};
	const winners = new Map<TaskField, Candidate>();
	let latest = 0;
	for (const field of TASK_FIELDS) {
		let winner: Candidate | undefined;
		let best: FieldChange | undefined;
		for (const { row, version } of versions) {
			const change = version.fields[field];
			if (best && compareChanges(change, best) <= 0) continue;
			winner = row;
			best = change;
		}
		if (!winner || !best) continue;
		// Only the copy in this checkout can be edited here, so show it when the newest copy has the same value.
		// After a squash merge, for example, main has the same file with a later commit time.
		if (local && sameField(local.task, winner.task, field)) winner = local;
		winners.set(field, winner);
		if (winner.source) sources[field] = winner.source;
		if (best.time > 0) {
			// Keep the newest time even when the older copy here is shown. advanceFieldTime() dates the next edit after it.
			times[field] = new Date(best.time).toISOString();
			latest = Math.max(latest, best.time);
		}
	}
	const content = winners.get("content")?.task;
	if (!content) return;
	// Show the newest update time of the copies in use. When main finishes a task after a squash merge, for example,
	// the text can still come from here, but the new status and its time come from main.
	let lastUpdated = content;
	for (const { task: copy } of winners.values()) {
		if (updateTime(copy) > updateTime(lastUpdated)) lastUpdated = copy;
	}
	const task: Task = {
		...content,
		updatedDate: lastUpdated.updatedDate,
		status: winners.get("status")?.task.status ?? content.status,
		assignee: [...(winners.get("assignee")?.task.assignee ?? content.assignee)],
		labels: [...(winners.get("labels")?.task.labels ?? content.labels)],
		fieldUpdatedAt: times,
		fieldSources: sources,
		workflowHistory: mergeWorkflowHistories(candidates.map((row) => row.task.workflowHistory)),
	};
	if (local) {
		task.ordinal = local.task.ordinal;
		if (sources.content || sources.status) {
			const { id, title, status, dependencies } = local.task;
			task.checkoutDependency = { id, title, status, dependencies };
		}
	} else {
		task.checkoutDependency = null;
	}
	if (latest) task.lastModified = new Date(latest);
	return task;
}
