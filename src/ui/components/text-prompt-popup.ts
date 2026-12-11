import { box, textinput } from "neo-neo-bblessed";
import { getTuiTheme, ROUNDED_BORDER, tuiFg, tuiPill } from "../theme.ts";
import type { BoxInterface, ScreenInterface, TextInputInterface } from "../tui.ts";
import { createPopupChrome } from "./filter-popup.ts";

export interface TextPromptPopupOptions {
	screen: ScreenInterface;
	title: string;
	label: string;
	initialValue?: string;
	placeholder?: string;
	allowEmpty?: boolean;
	confirmLabel?: string;
	validate?: (value: string) => string | undefined;
}

/**
 * Single-line grapheme-safe TextInput modal with cursor navigation, Bracketed Paste,
 * translucent backdrop dismiss, and clickable Save/Cancel buttons.
 */
export async function openTextPromptPopup(options: TextPromptPopupOptions): Promise<string | null> {
	return new Promise<string | null>((resolve) => {
		const theme = getTuiTheme();
		let settled = false;
		let finish: (result: string | null) => void = () => {};
		let submitCurrent: () => void = () => {};

		const confirmWord = options.confirmLabel ?? "Save";
		const cancelHelpCol = 1 + 7 + confirmWord.length + 2;
		const { popup, close } = createPopupChrome({
			screen: options.screen,
			title: options.title,
			helpText: ` ${tuiFg("[Enter]", theme.accentText)}${confirmWord} | ${tuiFg("[Esc]", theme.accentText)}Cancel`,
			width: 64,
			height: 11,
			onDismiss: () => finish(null),
			onHelpClick: (relX) => {
				if (relX < cancelHelpCol) submitCurrent();
				else finish(null);
			},
		});

		box({
			parent: popup,
			top: 1,
			left: 2,
			right: 2,
			height: 1,
			tags: true,
			content: options.label,
		});

		const input = textinput({
			parent: popup,
			top: 2,
			left: 2,
			right: 2,
			height: 3,
			border: ROUNDED_BORDER,
			value: options.initialValue ?? "",
			placeholder: options.placeholder ?? "",
			style: {
				bg: "default",
				fg: "default",
				border: { fg: theme.borderFocus },
			},
		}) as TextInputInterface;

		const errorBox = box({
			parent: popup,
			top: 5,
			left: 2,
			right: 2,
			height: 1,
			tags: true,
			content: "",
		}) as BoxInterface;

		const confirmPillText = ` [Enter]${confirmWord} `;
		const buttonsBox = box({
			parent: popup,
			bottom: 1,
			left: 2,
			width: confirmPillText.length + 2 + 11,
			height: 1,
			tags: true,
			mouse: true,
			autoFocus: false,
			content: `${tuiPill(confirmPillText, true, theme)}  ${tuiFg("[Esc]", theme.accentText)}${tuiFg("Cancel", theme.muted)}`,
		}) as BoxInterface;

		finish = (result: string | null) => {
			if (settled) return;
			settled = true;
			buttonsBox.destroy();
			errorBox.destroy();
			input.destroy();
			close();
			options.screen.render();
			resolve(result);
		};

		submitCurrent = () => {
			const trimmed = input.getValue().trim();
			if (!options.allowEmpty && !trimmed) {
				errorBox.setContent(tuiFg("A value is required.", theme.danger));
				options.screen.render();
				return;
			}
			const validationError = options.validate?.(trimmed);
			if (validationError) {
				errorBox.setContent(tuiFg(validationError, theme.danger));
				options.screen.render();
				return;
			}
			finish(trimmed);
		};

		buttonsBox.on("click", (mouse) => {
			const relX = mouse.x - (buttonsBox.lpos?.xi ?? buttonsBox.aleft ?? 0);
			if (relX < confirmPillText.length + 1) submitCurrent();
			else finish(null);
		});

		input.on("submit", () => submitCurrent());
		input.on("cancel", () => finish(null));
		input.on("change", () => {
			if (errorBox.content) {
				errorBox.setContent("");
				options.screen.render();
			}
		});
		popup.key(["escape"], () => {
			finish(null);
			return false;
		});

		setImmediate(() => {
			input.focus();
			options.screen.render();
		});
	});
}
