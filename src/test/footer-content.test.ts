import { expect, it } from "bun:test";
import { getHelpShortcuts } from "../ui/components/help-popup.ts";
import { getBoardFooterContent, getTaskListFooterContent } from "../ui/footer-content.ts";

it("advertises the task reference yank menu in the board and task list", () => {
	const options = { hasRepoSwitcher: false, hasSelection: true };
	expect(getBoardFooterContent({ ...options, hasStats: false })).toContain("[Y]{/}Yank menu");
	expect(getTaskListFooterContent(options)).toContain("[Y]{/}Yank menu");
	for (const context of ["board", "task-list"] as const) {
		expect(getHelpShortcuts(context).find((shortcut) => shortcut.key === "Y")?.desc).toBe(
			"Open task reference yank menu",
		);
	}
});
