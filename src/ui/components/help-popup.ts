import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ScreenInterface } from "../tui.ts";
import { createPopupChrome, createScrollableViewport } from "./filter-popup.ts";

export type HelpPopupContext = "board" | "workspace-board" | "task-list" | "shell";

type Shortcut = {
	key: string;
	desc: string;
};

const TASK_OUTLINE: Shortcut = { key: "O", desc: "Browse parent and subtasks in Tasks or Kanban" };
const TASK_FLOW: Shortcut = { key: "V", desc: "Open Flow in Tasks or Kanban" };
const MILESTONE_LANES: Shortcut = { key: "G", desc: "Turn milestone lanes on or off in Kanban" };
const TASK_ARCHITECTURE: Shortcut = { key: "Ctrl+G", desc: "Read linked architecture in task details" };
const TASK_YANK_MENU: Shortcut = { key: "Shift+Y", desc: "Copy a task's path or link in Tasks or Kanban" };

const BOARD_SHORTCUTS: Shortcut[] = [
	{ key: "1-9", desc: "Jump directly to Top Tab 1..9" },
	{ key: "0", desc: "Toggle Backlog.md Splash & Guides" },
	{ key: "Tab", desc: "Next Top Tab (Shift+Tab for previous)" },
	{ key: "C-p", desc: "Open Command Palette" },
	{ key: "N", desc: "Create a task" },
	{ key: "/", desc: "Search tasks" },
	{ key: "T", desc: "Filter by Type" },
	{ key: "P", desc: "Filter by Priority" },
	{ key: "I", desc: "Filter by Milestone" },
	{ key: "F", desc: "Filter by Labels" },
	{ key: "U", desc: "Filter by Needs feedback" },
	{ key: "←→", desc: "Navigate columns" },
	{ key: "↑↓", desc: "Navigate tasks" },
	{ key: "Enter", desc: "View task details" },
	TASK_FLOW,
	TASK_OUTLINE,
	TASK_ARCHITECTURE,
	{ key: "E", desc: "Edit task" },
	{ key: "M", desc: "Move tasks (Shift+M selects more in move mode)" },
	{ key: "A", desc: "Archive task" },
	{ key: "Y", desc: "Yank (Copy) task ID" },
	TASK_YANK_MENU,
	MILESTONE_LANES,
	{ key: "H", desc: "Hide/show empty columns" },
	{ key: "Mouse", desc: "Click tabs, cards, filters, or footer actions" },
	{ key: "?", desc: "Show this help menu" },
	{ key: "q/Esc", desc: "Quit / Close" },
];

const WORKSPACE_BOARD_SHORTCUTS: Shortcut[] = [
	{ key: "1-9", desc: "Jump directly to Top Tab 1..9" },
	{ key: "0", desc: "Toggle Backlog.md Splash & Guides" },
	{ key: "Tab", desc: "Next Top Tab (Shift+Tab for previous)" },
	{ key: "C-p", desc: "Open Command Palette" },
	{ key: "R", desc: "Switch Project" },
	{ key: "/", desc: "Search tasks" },
	{ key: "U", desc: "Filter by Needs feedback" },
	{ key: "←→", desc: "Navigate columns" },
	{ key: "↑↓", desc: "Navigate tasks" },
	{ key: "Enter", desc: "Open the task in its project to edit it" },
	{ key: "Mouse", desc: "Click tabs, cards, or footer actions" },
	{ key: "?", desc: "Show this help menu" },
	{ key: "q", desc: "Quit" },
];

const TASK_LIST_SHORTCUTS: Shortcut[] = [
	{ key: "1-9", desc: "Jump directly to Top Tab 1..9" },
	{ key: "0", desc: "Toggle Backlog.md Splash & Guides" },
	{ key: "Tab", desc: "Next Top Tab (Shift+Tab for previous)" },
	{ key: "C-p", desc: "Open Command Palette" },
	{ key: "/", desc: "Search tasks" },
	{ key: "S", desc: "Filter by Status" },
	{ key: "T", desc: "Filter by Type" },
	{ key: "P", desc: "Filter by Priority" },
	{ key: "I", desc: "Filter by Milestone" },
	{ key: "L", desc: "Filter by Labels" },
	{ key: "U", desc: "Toggle Needs feedback" },
	{ key: "↑↓", desc: "Navigate tasks" },
	{ key: "←→", desc: "Switch between list and details" },
	{ key: "Enter", desc: "Focus task details" },
	TASK_FLOW,
	TASK_OUTLINE,
	TASK_ARCHITECTURE,
	{ key: "W", desc: "Ask or answer a task question" },
	{ key: "C", desc: "Add a comment to the selected task" },
	{ key: "E", desc: "Edit task" },
	{ key: "A", desc: "Archive task" },
	{ key: "Y", desc: "Yank (Copy) task ID" },
	TASK_YANK_MENU,
	{ key: "Mouse", desc: "Click tabs, rows, action pills, or footer actions" },
	{ key: "?", desc: "Show this help menu" },
	{ key: "q/Esc", desc: "Quit / Close" },
];

const SHELL_SHORTCUTS: Shortcut[] = [
	{ key: "1-9", desc: "Jump directly to Top Tab 1..9" },
	{ key: "0", desc: "Toggle Backlog.md Splash & Guides" },
	{ key: "Tab", desc: "Next Top Tab (Overview..Settings)" },
	{ key: "S-Tab", desc: "Previous Top Tab" },
	{ key: "C-p", desc: "Open Command Palette" },
	{ key: "/", desc: "Search or filter current tab" },
	{ key: "↑↓/jk", desc: "Navigate rows or scroll details" },
	{ key: "Enter", desc: "Open, toggle, or edit selected item" },
	TASK_FLOW,
	TASK_OUTLINE,
	TASK_ARCHITECTURE,
	{ key: "N", desc: "Create record on active tab" },
	{ key: "E", desc: "Edit selected record" },
	{ key: "Y", desc: "Yank selected record ID" },
	TASK_YANK_MENU,
	MILESTONE_LANES,
	{ key: "Mouse", desc: "Click any tab, row, pill, or footer action" },
	{ key: "?", desc: "Show this help menu" },
	{ key: "q/Esc", desc: "Quit / Close" },
];

export function getHelpShortcuts(context: HelpPopupContext = "board"): Shortcut[] {
	if (context === "workspace-board") return WORKSPACE_BOARD_SHORTCUTS;
	if (context === "task-list") return TASK_LIST_SHORTCUTS;
	if (context === "shell") return SHELL_SHORTCUTS;
	return BOARD_SHORTCUTS;
}

const HELP_POPUP_CHROME_ROWS = 4;
const HELP_POPUP_WIDTH = 62;

function getHelpText(scrolls: boolean): string {
	const theme = getTuiTheme();
	return scrolls
		? ` ${tuiFg("[↑↓/Wheel]", theme.accentText)}Scroll | ${tuiFg("[Esc/q]", theme.accentText)}Close Help`
		: ` ${tuiFg("[Esc/q]", theme.accentText)}Close Help`;
}

function getHelpPopupHeight(shortcutCount: number, screenHeight: number): number {
	const boundedScreenHeight = Math.max(1, screenHeight);
	const preferredHeight = Math.max(5, Math.min(shortcutCount + HELP_POPUP_CHROME_ROWS, boundedScreenHeight - 2));
	return Math.min(boundedScreenHeight, preferredHeight);
}

export async function openHelpPopup(screen: ScreenInterface, context: HelpPopupContext = "board"): Promise<void> {
	return new Promise<void>((resolve) => {
		const theme = getTuiTheme();
		let settled = false;
		let finish: () => void = () => {};
		const shortcuts = getHelpShortcuts(context);
		let popupHeight = getHelpPopupHeight(shortcuts.length, screen.height);
		const { popup, close, reflow } = createPopupChrome({
			screen,
			title: "Keyboard Shortcuts",
			helpText: getHelpText(false),
			width: HELP_POPUP_WIDTH,
			height: popupHeight,
			onDismiss: () => finish(),
		});

		const content = shortcuts.map((s) => `${tuiFg(`[${s.key.padStart(7)}]`, theme.accentText)} ${s.desc}`).join("\n");

		const contentBox = createScrollableViewport({
			parent: popup,
			top: 1,
			left: 2,
			right: 2,
			bottom: 1,
			content,
			tags: true,
			mouse: true,
		});
		const getMaxScrollOffset = () => {
			const visibleRows =
				typeof contentBox.height === "number" ? contentBox.height : popupHeight - HELP_POPUP_CHROME_ROWS;
			return Math.max(0, contentBox.getScrollHeight() - Math.max(1, visibleRows));
		};
		const applyLayout = () => {
			popupHeight = getHelpPopupHeight(shortcuts.length, screen.height);
			reflow(HELP_POPUP_WIDTH, popupHeight);
			screen.render();
			const maxOffset = getMaxScrollOffset();
			contentBox.childBase = Math.min(maxOffset, Math.max(0, contentBox.childBase));
			reflow(HELP_POPUP_WIDTH, popupHeight, getHelpText(maxOffset > 0));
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

		popup.key(["escape", "q", "Q", "?"], () => {
			finish();
			return false;
		});

		const scrollBy = (delta: number) => {
			const maxOffset = getMaxScrollOffset();
			contentBox.childBase = Math.min(maxOffset, Math.max(0, contentBox.childBase + delta));
			screen.render();
			return false;
		};
		popup.key(["up", "k"], () => scrollBy(-1));
		popup.key(["down", "j"], () => scrollBy(1));
		contentBox.on("wheelup", () => scrollBy(-2));
		contentBox.on("wheeldown", () => scrollBy(2));
		screen.on("resize", onResize);

		setImmediate(() => {
			if (settled) return;
			popup.focus();
			applyLayout();
		});
	});
}
