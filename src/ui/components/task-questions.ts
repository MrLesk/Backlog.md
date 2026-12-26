import blessed, { scrollabletext, textarea } from "neo-neo-bblessed";
import type { Core } from "../../core/backlog.ts";
import type { Task } from "../../types/index.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ScreenInterface, TextareaInterface } from "../tui.ts";
import { confirmDiscard } from "./confirm-popup.ts";
import { createPopupChrome, openSingleSelectFilterPopup } from "./filter-popup.ts";
import { openQuestionDecision } from "./question-decision.ts";

/** Ask for Markdown in the terminal. Enter starts a new line; Ctrl+S (or clicking Save) submits the text. */
function promptForText(
	screen: ScreenInterface,
	title: string,
	{ initial = "", question }: { initial?: string; question?: string } = {},
): Promise<string | null> {
	return new Promise((resolve) => {
		const theme = getTuiTheme();
		let busy = false;
		const questionRows = 4;
		const inputTop = question ? questionRows + 1 : 0;
		const height = 10 + inputTop;
		const helpText = ` ${tuiFg("[Ctrl+S]", theme.accentText)}Save | ${tuiFg("[Esc]", theme.accentText)}Cancel`;
		const { popup, close, reflow } = createPopupChrome({
			screen,
			title,
			helpText,
			width: "78%",
			height,
			onDismiss: () => void cancel(),
			onHelpClick: (relX) => {
				if (relX <= 14) save();
				else if (relX <= 27) void cancel();
			},
		});
		const input = textarea({
			parent: popup,
			top: inputTop,
			left: 1,
			right: 1,
			bottom: 2,
			mouse: true,
			value: initial,
		}) as TextareaInterface;
		if (question) {
			const context = scrollabletext({
				parent: popup,
				top: 0,
				left: 1,
				right: 1,
				height: questionRows,
				content: question,
				wrap: true,
				mouse: true,
				tags: false,
				style: { fg: theme.ink },
			});
			if (context.getScrollHeight() > questionRows) {
				reflow("78%", height, `${helpText} | ${tuiFg("[PgUp/Dn]", theme.accentText)}Question`);
			}
			const scrollQuestion = (rows: number) => {
				context.scroll(rows);
				screen.render();
				return false;
			};
			input.key(["pageup"], () => scrollQuestion(-questionRows));
			input.key(["pagedown"], () => scrollQuestion(questionRows));
		}

		function readText() {
			input.focus();
			input.readInput();
			screen.render();
		}

		function finish(result: string | null) {
			input.cancel();
			close();
			screen.render();
			resolve(result);
		}

		function save() {
			const text = input.getValue().trim();
			if (!busy && text) finish(text);
		}

		async function cancel() {
			if (busy) return;
			const text = input.getValue().trim();
			// Empty text, or the text the prompt opened with (the promote prompts open prefilled), loses nothing.
			if (text && text !== initial.trim()) {
				busy = true;
				input.cancel();
				// A fixed short title: the narrow question popup would cut a prompt title that carries a task ID.
				const discard = await confirmDiscard({
					screen,
					title: "Unsaved text",
					message: "Discard this unsaved text?",
				});
				busy = false;
				if (!discard) return readText();
			}
			finish(null);
		}

		input.key(["C-s"], save);
		input.key(["escape"], () => void cancel());
		readText();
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
				label: `Answer Q${question.index} · ${blessed.helpers.escape(question.body.split("\n")[0] ?? "")}`,
			})),
			...questions.flatMap((question) =>
				question.answers.flatMap((answer, i) => {
					const number = i + 1;
					if (question.decisionAnswer && question.decisionAnswer !== number) return [];
					const action = question.decisionId ? `Open ${question.decisionId}` : "Promote to project decision";
					return [
						{
							value: `${question.index}:${number}`,
							label: `${action} · Q${question.index} A${number} · ${blessed.helpers.escape(answer.body.split("\n")[0] ?? "")}`,
						},
					];
				}),
			),
		],
	});
	if (choice === null) return null;
	const [index, selected] = choice.split(":");
	const question = questions.find((entry) => entry.index === Number(index));
	if (question && selected) {
		if (question.decisionId) return openQuestionDecision(screen, core, task, question);
		const answer = Number(selected);
		const title = await promptForText(screen, "Project decision title", {
			initial: (question.body.split("\n", 1)[0] ?? "").trim(),
		});
		if (title === null) return null;
		const decision = await promptForText(screen, "Create project decision", {
			initial: question.answers[answer - 1]?.body,
		});
		return decision === null ? null : openQuestionDecision(screen, core, task, question, { title, decision, answer });
	}

	const body = question
		? await promptForText(screen, `Answer ${task.id} Q${question.index}`, { question: question.body })
		: await promptForText(screen, `Ask a question on ${task.id}`);
	if (body === null) return null;
	const update = question ? { answerQuestion: { index: question.index, body } } : { askQuestion: { body } };
	return core.updateTaskFromInput(task.id, update);
}
