import type { Task, TaskQuestion } from "../types/index.ts";

/**
 * The questions of a task that wait for an answer, newest first: the order in which the open task lists them. The
 * Markdown file keeps every question oldest first. Questions are numbered as they are asked, so the highest number
 * is the newest.
 */
export function unansweredQuestions(task: Pick<Task, "questions">): TaskQuestion[] {
	return (task.questions ?? []).filter((question) => !question.answers.length).sort((a, b) => b.index - a.index);
}

/**
 * The one open question a view names for a task, such as the Needs feedback line or the Overview: the newest, which
 * the open task lists first, and how many more are open. Nothing once every question has its answer.
 */
export function newestOpenQuestion(
	task: Pick<Task, "questions" | "rowSummary">,
): NonNullable<Task["rowSummary"]>["openQuestion"] {
	if (task.rowSummary) return task.rowSummary.openQuestion;
	const [question, ...older] = unansweredQuestions(task);
	return question && { question, more: older.length };
}

/** A task needs feedback until its last open question receives an answer. */
export function needsFeedback(task: Pick<Task, "questions" | "rowSummary">): boolean {
	return Boolean(newestOpenQuestion(task));
}

export function openQuestionCount(task: Pick<Task, "questions" | "rowSummary">): number {
	const open = newestOpenQuestion(task);
	return open ? open.more + 1 : 0;
}
