import blessed, { textarea } from "neo-neo-bblessed";
import type { Core } from "../../core/backlog.ts";
import type { Task } from "../../types/index.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ScreenInterface, TextareaInterface } from "../tui.ts";
import { createPopupChrome, openSingleSelectFilterPopup } from "./filter-popup.ts";
import { openQuestionDecision } from "./question-decision.ts";

/** Ask for Markdown in the terminal. Enter starts a new line; Ctrl+S (or clicking Save) submits the text. */
function promptForText(screen: ScreenInterface, title: string, initial = ""): Promise<string | null> {
	return new Promise((resolve) => {
		const theme = getTuiTheme();
		let saved: string | null = null;
		let input: TextareaInterface | null = null;
		const saveAndClose = () => {
			const text = input?.getValue().trim() ?? "";
			if (text) {
				saved = text;
				input?.cancel();
			}
		};
		const { popup, close } = createPopupChrome({
			screen,
			title,
			helpText: ` ${tuiFg("[Ctrl+S]", theme.accentText)} Save | ${tuiFg("[Esc]", theme.accentText)} Cancel`,
			width: "78%",
			height: 10,
			onDismiss: () => input?.cancel(),
			onHelpClick: (relX) => {
				if (relX <= 16) saveAndClose();
				else input?.cancel();
			},
		});
		input = textarea({
			parent: popup,
			top: 0,
			left: 1,
			right: 1,
			bottom: 2,
			mouse: true,
			value: initial,
		}) as TextareaInterface;
		input.key(["C-s"], saveAndClose);
		input.readInput(() => {
			close();
			screen.render();
			resolve(saved);
		});
		screen.render();
	});
}

export async function editTaskQuestions(screen: ScreenInterface, core: Core, task: Task): Promise<Task | null> {
	const questions = task.questions ?? [];
	const choice = await openSingleSelectFilterPopup({
		screen,
		title: `${task.id} · Questions & answers`,
		selectedValue: "ask",
		choices: [
			{ value: "ask", label: "Ask a question" },
			...questions.map((question) => ({
				value: String(question.index),
				label: question.decisionId
					? `Open ${question.decisionId} · Q${question.index}`
					: `${question.answer ? "Promote answer to project decision" : "Answer"} Q${question.index} · ${blessed.helpers.escape(question.body.split("\n")[0] ?? "")}`,
			})),
		],
	});
	if (choice === null) return null;
	const question = questions.find((entry) => entry.index === Number(choice));
	if (question?.answer) {
		if (question.decisionId) return openQuestionDecision(screen, core, task, question);
		const title = await promptForText(screen, "Project decision title", (question.body.split("\n", 1)[0] ?? "").trim());
		if (title === null) return null;
		const decision = await promptForText(screen, "Create project decision", question.answer.body);
		return decision === null ? null : openQuestionDecision(screen, core, task, question, { title, decision });
	}

	const body = await promptForText(
		screen,
		choice === "ask" ? `Ask a question on ${task.id}` : `Answer ${task.id} Q${choice}`,
	);
	if (body === null) return null;
	const update = choice === "ask" ? { askQuestion: { body } } : { answerQuestion: { index: Number(choice), body } };
	return core.updateTaskFromInput(task.id, update, undefined, { includeCrossBranch: false });
}
