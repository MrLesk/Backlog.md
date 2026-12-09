import { box } from "neo-neo-bblessed";
import { getTuiTheme, tuiFg, tuiPill } from "../theme.ts";
import type { BoxInterface, ScreenInterface } from "../tui.ts";
import { createPopupChrome } from "./filter-popup.ts";

export async function openConfirmPopup(options: {
	screen: ScreenInterface;
	title: string;
	message: string;
	confirmLabel?: string;
	cancelLabel?: string;
}): Promise<boolean> {
	return new Promise<boolean>((resolve) => {
		const theme = getTuiTheme();
		let settled = false;
		let finish: (value: boolean) => void = () => {};
		const { popup, close } = createPopupChrome({
			screen: options.screen,
			title: options.title,
			helpText: ` ${tuiFg("[Enter/y]", theme.accentText)} Yes | ${tuiFg("[Esc/n]", theme.accentText)} No`,
			width: 44,
			height: 10,
			onDismiss: () => finish(false),
		});

		const content = box({
			parent: popup,
			top: 1,
			left: 1,
			right: 1,
			height: 3,
			align: "center",
			content: options.message,
			tags: true,
		}) as BoxInterface;

		const yesBtn = box({
			parent: popup,
			bottom: 2,
			left: "center",
			width: 19,
			height: 1,
			align: "center",
			tags: true,
			mouse: true,
			content: `${tuiPill(` ${options.confirmLabel ?? "Yes"} `, true, theme)}   ${tuiFg(`[ ${options.cancelLabel ?? "No"} ]`, theme.muted)}`,
		}) as BoxInterface;

		finish = (value: boolean) => {
			if (settled) return;
			settled = true;
			yesBtn.destroy();
			content.destroy();
			close();
			options.screen.render();
			resolve(value);
		};

		yesBtn.on("click", (mouse) => {
			const relX = mouse.x - (yesBtn.lpos?.xi ?? yesBtn.aleft ?? 0);
			finish(relX < 9);
		});

		popup.key(["escape", "n", "N"], () => {
			finish(false);
			return false;
		});

		popup.key(["enter", "y", "Y"], () => {
			finish(true);
			return false;
		});

		setImmediate(() => {
			popup.focus();
			options.screen.render();
		});
	});
}
