import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ScreenInterface } from "../tui.ts";
import { openTextPopup } from "./text-popup.ts";

export type HelpPopupContext = "board" | "workspace-board" | "workspace-milestones" | "task-list" | "shell";

type Shortcut = {
	key: string;
	desc: string;
};

const TASK_OUTLINE: Shortcut = { key: "O", desc: "Browse parent and subtasks in Tasks or Kanban" };
const TASK_SORT: Shortcut = { key: "Z", desc: "Sort Tasks or Kanban by creation date, due date or default order" };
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
	{ key: "U", desc: "Show only tasks waiting for you" },
	{ key: "←→", desc: "Navigate columns" },
	{ key: "↑↓", desc: "Navigate tasks" },
	{ key: "Enter", desc: "View task details" },
	TASK_SORT,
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
	{ key: "I", desc: "Filter by Milestone" },
	{ key: "U", desc: "Show only tasks waiting for you" },
	{ key: "←→", desc: "Navigate columns" },
	{ key: "↑↓", desc: "Navigate tasks" },
	{ key: "Enter", desc: "Open the task in its project to edit it" },
	TASK_SORT,
	MILESTONE_LANES,
	{ key: "Mouse", desc: "Click tabs, cards, filters, or footer actions" },
	{ key: "?", desc: "Show this help menu" },
	{ key: "q", desc: "Quit" },
];

const WORKSPACE_MILESTONES_SHORTCUTS: Shortcut[] = [
	{ key: "1-9", desc: "Jump directly to Top Tab 1..9" },
	{ key: "0", desc: "Toggle Backlog.md Splash & Guides" },
	{ key: "Tab", desc: "Next Top Tab (Shift+Tab for previous)" },
	{ key: "C-p", desc: "Open Command Palette" },
	{ key: "V", desc: "Show active, completed or archived milestones" },
	{ key: "↑↓", desc: "Navigate milestones or tasks" },
	{ key: "←→", desc: "Switch between milestones and tasks" },
	{ key: "Enter", desc: "Open the task in its project" },
	{ key: "N", desc: "Create a milestone of the workspace" },
	{ key: "E", desc: "Edit title, due date and linked projects" },
	{ key: "A", desc: "Archive milestone" },
	{ key: "X", desc: "Remove milestone, or delete when archived" },
	{ key: "R", desc: "Switch Project, or restore when archived" },
	{ key: "Mouse", desc: "Click tabs, rows, pills or footer actions" },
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
	{ key: "U", desc: "Show only tasks waiting for you" },
	{ key: "↑↓", desc: "Navigate tasks" },
	{ key: "←→", desc: "Switch between list and details" },
	{ key: "Enter", desc: "Focus task details" },
	TASK_SORT,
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
	TASK_SORT,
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

const SHORTCUTS: Record<HelpPopupContext, Shortcut[]> = {
	board: BOARD_SHORTCUTS,
	"workspace-board": WORKSPACE_BOARD_SHORTCUTS,
	"workspace-milestones": WORKSPACE_MILESTONES_SHORTCUTS,
	"task-list": TASK_LIST_SHORTCUTS,
	shell: SHELL_SHORTCUTS,
};

export async function openHelpPopup(screen: ScreenInterface, context: HelpPopupContext = "board"): Promise<void> {
	const theme = getTuiTheme();
	const lines = SHORTCUTS[context].map(({ key, desc }) => `${tuiFg(`[${key.padStart(7)}]`, theme.accentText)} ${desc}`);
	await openTextPopup({
		screen,
		title: "Keyboard Shortcuts",
		text: lines.join("\n"),
		closeLabel: "Close Help",
		closeKeys: ["?"],
	});
}
