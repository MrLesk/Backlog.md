import type { Task } from "../types/index.ts";

/** A task needs feedback until its last open question receives an answer. */
export function needsFeedback(task: Pick<Task, "questions">): boolean {
	return task.questions?.some((question) => !question.answer) ?? false;
}
