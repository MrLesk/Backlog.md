import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ScreenInterface } from "../tui.ts";
import { createPopupChrome, createScrollableViewport } from "./filter-popup.ts";

const POPUP_WIDTH = 62;
/** Everything around the text: borders, the row above it and the help row. */
const ROWS_AROUND_TEXT = 4;

interface TextPopupOptions {
	screen: ScreenInterface;
	title: string;
	/** Tagged text. Long lines are wrapped, and text that is higher than the screen scrolls. */
	text: string;
	closeLabel: string;
	/** Keys that close the popup, next to Esc and Q. */
	closeKeys: string[];
}

/** Shows text until the person closes it. */
export async function openTextPopup({ screen, title, text, closeLabel, closeKeys }: TextPopupOptions): Promise<void> {
	return new Promise<void>((resolve) => {
		let settled = false;
		let finish: () => void = () => {};
		const helpText = (scrolls: boolean) => {
			const theme = getTuiTheme();
			const scrollHint = scrolls ? `${tuiFg("[↑↓/Wheel]", theme.accentText)}Scroll | ` : "";
			return ` ${scrollHint}${tuiFg("[Esc/q]", theme.accentText)}${closeLabel}`;
		};
		const { popup, close, reflow } = createPopupChrome({
			screen,
			title,
			helpText: helpText(false),
			width: POPUP_WIDTH,
			height: ROWS_AROUND_TEXT + 1,
			onDismiss: () => finish(),
		});
		const textBox = createScrollableViewport({
			parent: popup,
			top: 1,
			left: 2,
			right: 2,
			bottom: 1,
			content: text,
			tags: true,
			mouse: true,
		});

		const popupHeight = () => {
			const wanted = textBox.getScreenLines().length + ROWS_AROUND_TEXT;
			return Math.max(ROWS_AROUND_TEXT + 1, Math.min(wanted, screen.height - 2));
		};
		const maxScrollOffset = () => Math.max(0, textBox.getScrollHeight() - Math.max(1, Number(textBox.height)));
		const applyLayout = () => {
			reflow(POPUP_WIDTH, popupHeight());
			screen.render();
			const maxOffset = maxScrollOffset();
			textBox.childBase = Math.min(maxOffset, Math.max(0, textBox.childBase));
			reflow(POPUP_WIDTH, popupHeight(), helpText(maxOffset > 0));
			screen.render();
		};
		const onResize = () => {
			if (!settled) applyLayout();
		};

		finish = () => {
			if (settled) return;
			settled = true;
			screen.removeListener?.("resize", onResize);
			close();
			screen.render();
			resolve();
		};

		popup.key(["escape", "q", "Q", ...closeKeys], () => {
			finish();
			return false;
		});

		const scrollBy = (delta: number) => {
			textBox.childBase = Math.min(maxScrollOffset(), Math.max(0, textBox.childBase + delta));
			screen.render();
			return false;
		};
		popup.key(["up", "k"], () => scrollBy(-1));
		popup.key(["down", "j"], () => scrollBy(1));
		textBox.on("wheelup", () => scrollBy(-2));
		textBox.on("wheeldown", () => scrollBy(2));
		screen.on("resize", onResize);

		setImmediate(() => {
			if (settled) return;
			popup.focus();
			applyLayout();
		});
	});
}
