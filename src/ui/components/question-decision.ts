import { type ScreenInterface, scrollabletext } from "neo-neo-bblessed";
import type { Core } from "../../core/backlog.ts";
import { formatDecisionPlainText } from "../../formatters/decision-plain-text.ts";
import type { Decision, Task, TaskQuestion } from "../../types/index.ts";
import { formatSourceQuestion, sameSourceQuestion } from "../../utils/decision-source-question.ts";
import { addScrollKeys } from "../tui.ts";
import { createPopupChrome } from "./filter-popup.ts";

/** Enter follows the source question, then returns to the decision. Esc returns to the task. */
async function readQuestionDecision(screen: ScreenInterface, decision: Decision, task: Task, question: TaskQuestion) {
	const source = formatSourceQuestion({ taskId: task.id, index: question.index });
	const decisionText = formatDecisionPlainText(decision);
	const questionText = `${source}\n\n${question.body}\n\nAnswer\n\n${question.answer?.body ?? ""}`;
	await new Promise<void>((resolve) => {
		const { popup, close, reflow } = createPopupChrome({
			screen,
			title: decision.id,
			helpText: "",
			width: "85%",
			height: "80%",
		});
		const viewer = scrollabletext({
			parent: popup,
			top: 0,
			bottom: 1,
			left: 1,
			right: 1,
			content: decisionText,
			keys: true,
			vi: true,
			mouse: true,
			tags: false,
			wrap: true,
		});
		addScrollKeys(viewer, screen);
		let atSource = false;
		const present = () => {
			viewer.setContent(atSource ? questionText : decisionText);
			viewer.setScrollPerc?.(0);
			reflow("85%", "80%", ` [Enter] ${atSource ? decision.id : source} | [Esc] Back to task`);
			screen.render();
		};
		viewer.key(["enter"], () => {
			atSource = !atSource;
			present();
			return false;
		});
		viewer.key(["escape", "q"], () => {
			close();
			screen.render();
			resolve();
			return false;
		});
		viewer.focus();
		present();
	});
}

export async function openQuestionDecision(
	screen: ScreenInterface,
	core: Core,
	task: Task,
	question: TaskQuestion,
	edits?: { title: string; decision: string },
): Promise<Task | null> {
	const record = edits
		? await core.promoteTaskAnswer(task.id, question.index, edits)
		: question.decisionId
			? await core.getDecision(question.decisionId)
			: null;
	if (!record || !sameSourceQuestion(record.sourceQuestion, { taskId: task.id, index: question.index })) {
		throw new Error("The project decision for this answer is no longer available.");
	}
	await readQuestionDecision(screen, record, task, question);
	return edits ? core.getTask(task.id, { includeCrossBranch: false }) : null;
}
