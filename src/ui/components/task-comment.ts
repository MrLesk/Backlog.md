import { box, textarea, textbox } from "neo-neo-bblessed";
import type { Core } from "../../core/backlog.ts";
import type { Task } from "../../types/index.ts";
import { commentInputError } from "../../utils/task-comment.ts";
import { getTuiTheme, ROUNDED_BORDER, tuiFg } from "../theme.ts";
import type { BoxInterface, ScreenInterface, TextboxInterface } from "../tui.ts";
import { bindComposerInput } from "./composer-input.ts";
import { confirmDiscard } from "./confirm-popup.ts";
import { createPopupChrome } from "./filter-popup.ts";

export function addTaskComment(screen: ScreenInterface, core: Core, task: Task): Promise<Task | null> {
	return new Promise((resolve) => {
		const theme = getTuiTheme();
		let busy = false;
		const { popup, close } = createPopupChrome({
			screen,
			title: `Add comment · ${task.id}`,
			helpText: ` ${tuiFg("[Ctrl+S]", theme.accentText)}Save | ${tuiFg("[Esc]", theme.accentText)}Cancel | ${tuiFg("[Tab]", theme.accentText)}Switch field`,
			width: "78%",
			height: 15,
			onDismiss: () => void cancel(),
			onHelpClick: (x) => {
				if (x <= 12) void save();
				else if (x >= 16 && x <= 26) void cancel();
				else if (x >= 30 && x <= 46) switchField();
			},
		});
		const field = { parent: popup, left: 1, right: 1, border: ROUNDED_BORDER, mouse: true, keys: true };
		const text = textarea({ ...field, top: 0, bottom: 6, label: " Comment ", scrollable: true }) as TextboxInterface;
		const author = textbox({
			...field,
			bottom: 3,
			height: 3,
			label: " Author (optional) ",
		}) as TextboxInterface;
		const error = box({
			parent: popup,
			left: 1,
			right: 1,
			bottom: 1,
			height: 2,
			style: { fg: theme.danger },
		}) as BoxInterface;
		let current = text;

		function focus(input: TextboxInterface) {
			current = input;
			input.focus();
			input.readInput();
			screen.render();
		}

		function switchField() {
			if (!busy) focus(current === text ? author : text);
		}

		function finish(result: Task | null) {
			current.cancel();
			close();
			screen.render();
			resolve(result);
		}

		async function cancel() {
			if (busy) return;
			if (text.getValue().trim() || author.getValue().trim()) {
				busy = true;
				current.cancel();
				const discard = await confirmDiscard({
					screen,
					title: `Comment · ${task.id}`,
					message: "Discard this unsaved comment?",
				});
				busy = false;
				if (!discard) return focus(current);
			}
			finish(null);
		}

		async function save() {
			if (busy) return;
			const comment = { body: text.getValue().trim(), author: author.getValue().trim() };
			const problem = commentInputError(comment);
			if (problem) {
				error.setContent(problem);
				screen.render();
				return;
			}
			// Ignore keys and clicks until the comment is saved. Some of them would open the external editor.
			screen.lockKeys = true;
			try {
				finish(await core.updateTaskFromInput(task.id, { appendComments: [comment] }));
			} catch (err) {
				error.setContent(err instanceof Error ? err.message : String(err));
				screen.render();
			} finally {
				screen.lockKeys = false;
			}
		}

		for (const input of [text, author]) {
			bindComposerInput(input, screen, () => error.setContent(""));
			input.key(["tab", "S-tab"], switchField);
			input.key(["C-s"], () => void save());
			input.key(["escape"], () => void cancel());
			input.on("click", () => {
				if (!busy) focus(input);
			});
		}
		author.key(["enter"], () => focus(text));
		focus(text);
	});
}
