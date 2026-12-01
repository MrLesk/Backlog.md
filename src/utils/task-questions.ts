import type { Task, TaskQuestion } from "../types/index.ts";

/**
 * The questions of a task that wait for an answer, in the order the task lists them: newest first. Questions are
 * numbered as they are asked, so the highest number is the newest. A view that names one open question, such as the
 * Needs feedback line or the Overview, names the first, so it is the question the open task shows first.
 */
export function unansweredQuestions(task: Pick<Task, "questions">): TaskQuestion[] {
	return (task.questions ?? []).filter((question) => !question.answer).sort((a, b) => b.index - a.index);
}

/** A task needs feedback until its last open question receives an answer. */
export function needsFeedback(task: Pick<Task, "questions">): boolean {
	return unansweredQuestions(task).length > 0;
}
