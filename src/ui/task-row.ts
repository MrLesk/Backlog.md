import blessed, { visibleWidth } from "neo-neo-bblessed";
import type { Task } from "../types/index.ts";
import { openQuestionCount } from "../utils/task-questions.ts";
import { summarizeSubtaskProgress, type TaskHierarchy } from "../utils/task-subtasks.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "../utils/utc-date-display.ts";
import { formatAcceptanceCriteriaProgress } from "./acceptance-criteria-progress.ts";
import { formatPriorityMarker } from "./priority-marker.ts";
import { formatColoredStatus, getStatusStyle, wrapStatusColor } from "./status-icon.ts";
import { formatTaskTypeBadge } from "./task-type.ts";
import { getTuiTheme, tuiFg } from "./theme.ts";

/** Shows braces in a title or name as text and not as a blessed tag. */
const escapeTags = blessed.helpers.escape;

function widestSegment(tasks: Task[], segment: (task: Task) => string): number {
	return tasks.reduce((widest, task) => Math.max(widest, visibleWidth(segment(task))), 0);
}

/** A column no row fills is dropped entirely, separator included. */
function pad(segment: string, width: number): string {
	return width === 0 ? "" : `${segment}${" ".repeat(width - visibleWidth(segment) + 1)}`;
}

function taskContext(task: Task): string {
	const owner = task.assignee?.[0];
	const assignee = owner ? ` {cyan-fg}${escapeTags(owner.startsWith("@") ? owner : `@${owner}`)}{/}` : "";
	const labels = task.labels?.length ? ` {yellow-fg}[${escapeTags(task.labels.join(", "))}]{/}` : "";
	const branch = task.branch ? ` {green-fg}(${escapeTags(task.branch)}){/}` : "";
	return assignee + labels + branch;
}

/** `?2 ` before the title of a task with two open questions, which waits for a person. Nothing without open questions. */
export function openQuestionsMark(task: Task): string {
	const count = openQuestionCount(task);
	return count === 0 ? "" : `${tuiFg(`?${count}`, getTuiTheme().waiting, { bold: true })} `;
}

type TaskRowOptions = {
	width: number;
	hierarchy: TaskHierarchy;
	statuses: readonly string[];
	dateFormat?: string;
} & ({ view: "board"; cardHeight: number } | { view: "list"; priorities: string[] });

export function clipTitle(title: string, width: number): string {
	if (width <= 0) return "";
	if (blessed.unicode.stringDisplayWidth(title) <= width) return title;
	return `${blessed.unicode.sliceByDisplayWidth(title, width - 1).text.trimEnd()}…`;
}

/** The name of a project above its tasks, with a line up to `width`. */
export function formatProjectHeading(name: string, width: number): string {
	const theme = getTuiTheme();
	const title = clipTitle(name, width);
	const line = "─".repeat(Math.max(0, width - blessed.unicode.stringDisplayWidth(title) - 1));
	return `${tuiFg(escapeTags(title), theme.accentText, { bold: true })} ${tuiFg(line, theme.borderMuted)}`;
}

function titleWithContext(task: Task, title: string, room: number): string {
	const context = taskContext(task);
	const hasRoom = blessed.unicode.stringDisplayWidth(title) + visibleWidth(context) <= room;
	if (hasRoom) return escapeTags(title) + context;
	return escapeTags(clipTitle(title, room));
}

function twoLineCard(
	task: Task,
	width: number,
	idWidth: number,
	moving: boolean,
	counts: string,
	metadata: string,
): string {
	const marker = moving ? "► " : "";
	const left = Math.max(idWidth, visibleWidth(counts), marker.length + task.id.length);
	const room = width - left - 1;
	const beforeTitle = (task.parentTaskId ? "↳ " : "") + openQuestionsMark(task);

	const firstLineRoom = Math.max(0, room - visibleWidth(beforeTitle));
	const first = blessed.unicode.sliceByDisplayWidth(task.title, firstLineRoom).text;
	const split = first.length < task.title.length && task.title[first.length] !== " " ? first.lastIndexOf(" ") : -1;
	const head = split > 0 ? first.slice(0, split) : first;
	const tail = task.title.slice(head.length).trimStart();

	const id = `${marker}{bold}${task.id}{/bold}`;
	const extra = visibleWidth(metadata) + blessed.unicode.stringDisplayWidth(tail) <= room ? metadata : "";
	const second = titleWithContext(task, tail, room - visibleWidth(extra)) + extra;
	return `${pad(id, left)}${beforeTitle}${escapeTags(head.trimEnd())}\n${pad(counts, left)}${second}`;
}

/** Keep IDs aligned and leave room for the start of the title before spending cells on metadata. */
export function createTaskRowFormatter(tasks: Task[], options: TaskRowOptions) {
	const progressWidth = options.view === "list" ? widestSegment(tasks, formatAcceptanceCriteriaProgress) : 0;
	const fullStatus = (task: Task) =>
		options.view === "list" ? formatColoredStatus(task.status, isTerminalStatus(task.status, options.statuses)) : "";
	const statusWidth = options.view === "list" ? widestSegment(tasks, fullStatus) : 0;
	// The ID is followed by a space, priority marker or dash, and another space.
	const separatorWidth = 3;
	const titlePreview = 10;
	const progressCells = progressWidth ? progressWidth + 1 : 0;
	const idWidth = widestSegment(tasks, (task) => task.id);
	const roomForStatus = options.width - progressCells - idWidth - separatorWidth - titlePreview;
	const compact = statusWidth + 1 > roomForStatus;

	function statusLabel(task: Task): string {
		if (options.view === "board") return "";
		if (!compact) return pad(fullStatus(task), statusWidth);
		const { icon, color } = getStatusStyle(task.status, isTerminalStatus(task.status, options.statuses));
		return `${wrapStatusColor(icon, color)} `;
	}

	return (task: Task, moving = false) => {
		const children = options.hierarchy.subtasksOf(task);
		const summary = summarizeSubtaskProgress(children, options.statuses);
		const progress = summary ? `{cyan-fg}↳{/cyan-fg}${summary.completed}/${summary.total}` : "";
		const criteria = formatAcceptanceCriteriaProgress(task);
		const type = formatTaskTypeBadge(task.type);
		const due = task.dueDate
			? ` {gray-fg}(due ${formatUtcDateForDisplay(task.dueDate, { dateFormat: options.dateFormat })}){/}`
			: "";
		const metadata = (type ? ` ${type}` : "") + due;
		const boardCounts = [progress, criteria].filter(Boolean).join(" ");
		if (options.view === "board" && options.cardHeight === 2) {
			// A deep ID can use extra space on its own card without squeezing the entire column.
			const alignedWidth = Math.min(idWidth, options.width - titlePreview - 1);
			const card = twoLineCard(task, options.width, alignedWidth, moving, boardCounts, metadata);
			if (moving) return `{magenta-fg}${card}{/}`;
			return task.branch ? `{gray-fg}${card}{/}` : card;
		}

		const child = options.view === "list" && task.parentTaskId ? "{cyan-fg}↳{/cyan-fg} " : "";
		const prefix = statusLabel(task) + pad(criteria, progressWidth) + child;
		const suffix = options.view === "board" ? boardCounts : progress;
		const boardMarker = task.parentTaskId ? "↳" : "-";
		const marker =
			options.view === "list" ? formatPriorityMarker(task.priority, options.priorities) || "-" : boardMarker;
		const id = `{bold}${task.id}{/bold}`;
		const mark = openQuestionsMark(task);
		const available =
			options.width -
			visibleWidth(prefix + id + mark) -
			separatorWidth -
			(moving ? 2 : 0) -
			(suffix ? visibleWidth(suffix) + 1 : 0);
		const titleWidth = blessed.unicode.stringDisplayWidth(task.title);
		const metadataWidth = visibleWidth(metadata);
		const showMetadata = metadataWidth + Math.min(titlePreview, titleWidth) <= available;
		const room = available - (showMetadata ? metadataWidth : 0);
		// Avoid word wrapping, which can hide the entire last word of a one-line row.
		const title = titleWithContext(task, task.title, room);
		const label = `${id}${showMetadata ? metadata : ""} ${marker} ${mark}${title}`;
		const content = suffix ? label + " ".repeat(Math.max(1, room - visibleWidth(title) + 1)) + suffix : label;

		// The prefix's color reset must stay outside the move and cross-branch styles.
		if (moving) return `${prefix}{magenta-fg}► ${content}{/}`;
		if (task.branch) return `${prefix}{gray-fg}${content}{/}`;
		return prefix + content;
	};
}
