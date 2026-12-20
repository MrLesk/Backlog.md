import type { Task } from "../types/index.ts";
import {
	AcceptanceCriteriaManager,
	CommentsManager,
	DefinitionOfDoneManager,
	getStructuredSections,
} from "./structured-sections.ts";

/** A displayed row needs checklist progress even when its other sections are still deferred. */
export function taskAcceptanceCriteria(task: Pick<Task, "bodyDeferred" | "rawContent" | "acceptanceCriteriaItems">) {
	if (task.bodyDeferred && task.rawContent) return AcceptanceCriteriaManager.parseAllCriteria(task.rawContent);
	return task.acceptanceCriteriaItems ?? [];
}

/** Expand the selected revision without reading the file again or overwriting a caller's edits. */
export function taskWithDetails(task: Task): Task {
	if (!task.bodyDeferred) return task;
	const { bodyDeferred: _, ...summary } = task;
	const body = task.rawContent ?? "";
	const sections = body ? getStructuredSections(body) : {};
	return {
		...summary,
		description: sections.description ?? "",
		implementationPlan: sections.implementationPlan,
		implementationNotes: sections.implementationNotes,
		finalSummary: sections.finalSummary,
		acceptanceCriteriaItems: taskAcceptanceCriteria(task),
		comments: body ? CommentsManager.parseAllComments(body) : [],
		definitionOfDoneItems: body ? DefinitionOfDoneManager.parseAllCriteria(body) : [],
	};
}

/** Two summaries already carry the Markdown. A full record may also have unsaved section edits. */
export function comparableTasks(a: Task, b: Task): [Task, Task] {
	return a.bodyDeferred && b.bodyDeferred ? [a, b] : [taskWithDetails(a), taskWithDetails(b)];
}
