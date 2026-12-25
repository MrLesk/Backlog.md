import blessed from "neo-neo-bblessed";
import { TaskCompletionConflict } from "../../core/task-completion.ts";
import type { ScreenInterface } from "../tui.ts";
import { openConfirmPopup } from "./confirm-popup.ts";

/**
 * Saves a task. When its open items refuse the final status, asks and saves again with force.
 * Resolves undefined when the person declines, with nothing saved.
 */
export async function saveWithCompletionPrompt<T>(
	screen: ScreenInterface,
	save: (force: boolean) => Promise<T>,
): Promise<T | undefined> {
	try {
		return await save(false);
	} catch (error) {
		if (!(error instanceof TaskCompletionConflict)) throw error;
		const confirmed = await openConfirmPopup({
			screen,
			title: "Confirm completion",
			message: blessed.helpers.escape(error.prompt),
		});
		return confirmed ? save(true) : undefined;
	}
}
