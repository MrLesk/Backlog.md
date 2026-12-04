import type { ScreenInterface } from "neo-neo-bblessed";
import blessed, { textarea } from "neo-neo-bblessed";
import type { Core } from "../../core/backlog.ts";
import type { Task } from "../../types/index.ts";
import { createPopupChrome, openSingleSelectFilterPopup } from "./filter-popup.ts";

/** Ask for Markdown in the terminal. Enter starts a new line; Ctrl+S submits the text. */
export function promptForText(screen: ScreenInterface, title: string, initial = ""): Promise<string | null> {
	return new Promise((resolve) => {
		const { popup, close } = createPopupChrome({
			screen,
			title,
			helpText: " {cyan-fg}[Ctrl+S]{/} Save | {cyan-fg}[Esc]{/} Cancel",
			width: "78%",
			height: 10,
		});
		const input = textarea({
			parent: popup,
			top: 0,
			left: 1,
			right: 1,
			bottom: 2,
			mouse: true,
			value: initial,
		});
		let saved: string | null = null;
		input.key(["C-s"], () => {
			const text = input.getValue().trim();
			if (text) {
				saved = text;
				input.cancel();
			}
		});
		input.readInput(() => {
			close();
			screen.render();
			resolve(saved);
		});
		screen.render();
	});
}

export async function editTaskQuestions(screen: ScreenInterface, core: Core, task: Task): Promise<Task | null> {
	const openQuestions = (task.questions ?? []).filter((question) => !question.answer);
	const choice = await openSingleSelectFilterPopup({
		screen,
		title: `${task.id} · Questions & answers`,
		selectedValue: "ask",
		choices: [
			{ value: "ask", label: "Ask a question" },
			...openQuestions.map((question) => ({
				value: String(question.index),
				label: `Answer Q${question.index} · ${blessed.helpers.escape(question.body.split("\n")[0] ?? "")}`,
			})),
		],
	});
	if (choice === null) return null;
	const body = await promptForText(
		screen,
		choice === "ask" ? `Ask a question on ${task.id}` : `Answer ${task.id} Q${choice}`,
	);
	if (body === null) return null;
	const update = choice === "ask" ? { askQuestion: { body } } : { answerQuestion: { index: Number(choice), body } };
	return core.updateTaskFromInput(task.id, update, undefined, { includeCrossBranch: false });
}
