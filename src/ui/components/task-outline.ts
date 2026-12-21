import blessed, { box, visibleWidth } from "neo-neo-bblessed";
import type { Task } from "../../types/index.ts";
import { summarizeSubtaskProgress, type TaskHierarchy } from "../../utils/task-subtasks.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { wrapTaggedLines } from "../footer-content.ts";
import { formatHeading } from "../heading.ts";
import { formatColoredStatus } from "../status-icon.ts";
import { getTuiTheme } from "../theme.ts";
import type { BoxInterface, ScreenInterface } from "../tui.ts";
import { createPopupChrome, createScrollableViewport } from "./filter-popup.ts";

export interface TaskOutline {
	hierarchy: TaskHierarchy;
	statuses: readonly string[];
}

export function hasRelations(task: Task, { hierarchy }: TaskOutline): boolean {
	return Boolean(hierarchy.parentOf(task) || hierarchy.subtasksOf(task).length);
}

function progress(task: Task, { hierarchy, statuses }: TaskOutline): string {
	const counts = summarizeSubtaskProgress(hierarchy.subtasksOf(task), statuses);
	return counts ? `  ${counts.completed}/${counts.total} done` : "";
}

function label(task: Task, outline: TaskOutline): string {
	const status = formatColoredStatus(task.status, isTerminalStatus(task.status, outline.statuses));
	return `${status} {bold}${task.id}{/bold} - ${blessed.helpers.escape(task.title)}`;
}

export function relationPreview(task: Task, outline: TaskOutline): string[] {
	const parent = outline.hierarchy.parentOf(task);
	const children = outline.hierarchy.subtasksOf(task);
	const lines: string[] = [];
	const hint = "  {cyan-fg}[O]Outline{/}";
	if (parent) lines.push(formatHeading("Parent", 2) + (children.length ? "" : hint), label(parent, outline));
	if (children.length) {
		lines.push(formatHeading("Subtasks", 2) + progress(task, outline) + hint);
		for (const child of children.slice(0, 3)) lines.push(label(child, outline) + progress(child, outline));
		if (children.length > 3) lines.push(`+ ${children.length - 3} more`);
	}
	return lines;
}

// Keep the original selection and filters intact while inspecting related tasks, including hidden ones.
export async function openTaskOutline(
	screen: ScreenInterface,
	task: Task,
	outline: TaskOutline,
	openDetail: (related: Task) => Promise<void>,
	pane?: BoxInterface,
): Promise<void> {
	const parent = outline.hierarchy.parentOf(task);
	const children = outline.hierarchy.subtasksOf(task);
	if (!parent && !children.length) return;
	const choices = parent ? [parent, ...children] : children;
	let selected = parent && children.length ? 1 : 0;
	const dismissed = Promise.withResolvers<void>();
	const title = `Outline · ${task.id}`;
	const helpText = "[↑↓]Select  [Enter]Open  [Esc]Back";
	const theme = getTuiTheme();
	const popup = pane
		? null
		: createPopupChrome({
				screen,
				title,
				helpText,
				width: "90%",
				height: "75%",
				onDismiss: dismissed.resolve,
			});
	const frame =
		popup?.popup ??
		box({
			parent: pane,
			top: 0,
			left: 0,
			right: 0,
			bottom: 0,
			style: { bg: "default" },
		});
	if (pane) {
		box({
			parent: frame,
			top: 0,
			left: 1,
			right: 1,
			height: 1,
			content: title,
			style: { fg: theme.accentText, bold: true },
		});
	}
	const view = createScrollableViewport({
		parent: frame,
		top: pane ? 1 : 0,
		left: 1,
		right: 1,
		bottom: pane ? 0 : 1,
		tags: true,
		wrap: false,
	});

	const draw = () => {
		if (pane) frame.setFront?.();
		const lines: string[] = [];
		let start = 0;
		let end = 0;
		const addRow = (item: Task, branch: string, active: boolean) => {
			if (active) start = lines.length;
			const text = label(item, outline) + progress(item, outline);
			const prefix = (active ? "› " : "  ") + branch;
			const width = Math.max(1, Number(view.width) - visibleWidth(prefix));
			const indent = " ".repeat(visibleWidth(prefix));
			const wrapped = wrapTaggedLines(text, width);
			for (const [index, part] of wrapped.entries()) {
				const line = (index === 0 ? prefix : indent) + part;
				lines.push(active ? `{inverse}${line}{/inverse}` : line);
			}
			if (active) end = lines.length;
		};
		if (parent) addRow(parent, "", choices[selected] === parent);
		addRow(task, parent ? "└─ " : "", false);
		for (const [i, child] of children.entries()) {
			const branch = (parent ? "   " : "") + (i === children.length - 1 ? "└─ " : "├─ ");
			addRow(child, branch, choices[selected] === child);
		}
		view.setContent(lines.join("\n"));
		const height = Number(view.height);
		view.childBase = Math.max(0, Math.min(start, Math.max(view.childBase, end - height), lines.length - height));
		screen.render();
	};

	const move = (offset: number) => {
		selected = Math.max(0, Math.min(choices.length - 1, selected + offset));
		draw();
	};

	view.key(["up", "k"], () => move(-1));
	view.key(["down", "j"], () => move(1));
	view.key(["home"], () => move(-choices.length));
	view.key(["end"], () => move(choices.length));
	view.key(["escape", "q"], () => dismissed.resolve());
	view.key(["enter", "linefeed"], async () => {
		const related = choices[selected];
		if (!related) return;
		await openDetail(related);
		view.focus();
		draw();
	});

	screen.on("resize", draw);
	view.focus();
	draw();

	await dismissed.promise;
	screen.removeListener?.("resize", draw);
	if (popup) popup.close();
	else frame.destroy();
	screen.render();
}
