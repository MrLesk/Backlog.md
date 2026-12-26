import { scrollabletext } from "neo-neo-bblessed";
import type { Core } from "../../core/backlog.ts";
import { formatDecisionPlainText } from "../../formatters/decision-plain-text.ts";
import type { Decision, Task, TaskQuestion } from "../../types/index.ts";
import { formatSourceQuestion, sameSourceQuestion } from "../../utils/decision-source-question.ts";
import { addScrollKeys, type ScreenInterface, type ScrollableTextInterface } from "../tui.ts";
import { createPopupChrome } from "./filter-popup.ts";

/** Enter (or clicking the toggle hint) follows the source question, then returns to the decision. Esc returns to the task. */
async function readQuestionDecision(screen: ScreenInterface, decision: Decision, task: Task, question: TaskQuestion) {
	const source = formatSourceQuestion({ taskId: task.id, index: question.index });
	const decisionText = formatDecisionPlainText(decision);
	const answers = question.answers.map((answer, i) => `A${i + 1}\n\n${answer.body}`);
	const questionText = [source, question.body, ...answers].join("\n\n");
	await new Promise<void>((resolve) => {
		let settled = false;
		let atSource = false;
		let toggleView: () => void = () => {};
		let finish: () => void = () => {};
		const { popup, close, reflow } = createPopupChrome({
			screen,
			title: decision.id,
			helpText: "",
			width: "85%",
			height: "80%",
			onDismiss: () => finish(),
			onHelpClick: (relX) => {
				const toggleEnd = 1 + 7 + (atSource ? decision.id : source).length + 1;
				if (relX <= toggleEnd) toggleView();
				else finish();
			},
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
		}) as ScrollableTextInterface;
		addScrollKeys(viewer, screen);
		finish = () => {
			if (settled) return;
			settled = true;
			close();
			screen.render();
			resolve();
		};
		const present = () => {
			viewer.setContent(atSource ? questionText : decisionText);
			viewer.setScrollPerc?.(0);
			reflow("85%", "80%", ` [Enter]${atSource ? decision.id : source} | [Esc]Back to task`);
			screen.render();
		};
		toggleView = () => {
			atSource = !atSource;
			present();
		};
		viewer.key(["enter"], () => {
			toggleView();
			return false;
		});
		viewer.key(["escape", "q"], () => {
			finish();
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
	edits?: { title: string; decision: string; answer: number },
): Promise<Task | null> {
	const record = edits
		? await core.promoteTaskAnswer(task.id, question.index, edits)
		: question.decisionId
			? await core.getAnswerDecision(question.decisionId)
			: null;
	if (!record || !sameSourceQuestion(record.sourceQuestion, { taskId: task.id, index: question.index })) {
		throw new Error("The project decision for this answer is no longer available.");
	}
	await readQuestionDecision(screen, record, task, question);
	return edits ? core.getTask(task.id) : null;
}
