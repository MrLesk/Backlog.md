import blessed, { visibleWidth } from "neo-neo-bblessed";
import type { Task } from "../types/index.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "../utils/utc-date-display.ts";
import { formatAcceptanceCriteriaProgress } from "./acceptance-criteria-progress.ts";
import { formatPriorityMarker } from "./priority-marker.ts";
import { formatColoredStatus, getStatusStyle, wrapStatusColor } from "./status-icon.ts";
import { formatTaskTypeBadge } from "./task-type.ts";

function widestSegment(tasks: Task[], segment: (task: Task) => string): number {
	return tasks.reduce((widest, task) => Math.max(widest, visibleWidth(segment(task))), 0);
}

/** A column no row fills is dropped entirely, separator included. */
function pad(segment: string, width: number): string {
	return width === 0 ? "" : `${segment}${" ".repeat(width - visibleWidth(segment) + 1)}`;
}

function taskContext(task: Task): string {
	const owner = task.assignee?.[0];
	const assignee = owner ? ` {cyan-fg}${owner.startsWith("@") ? owner : `@${owner}`}{/}` : "";
	const labels = task.labels?.length ? ` {yellow-fg}[${task.labels.join(", ")}]{/}` : "";
	const branch = task.branch ? ` {green-fg}(${task.branch}){/}` : "";
	return assignee + labels + branch;
}

type TaskRowOptions = {
	width: number;
	dateFormat?: string;
} & ({ view: "board" } | { view: "list"; statuses: string[]; priorities: string[] });

/** Keep IDs aligned and leave room for the start of the title before spending cells on metadata. */
export function createTaskRowFormatter(tasks: Task[], options: TaskRowOptions) {
	const progressWidth = widestSegment(tasks, formatAcceptanceCriteriaProgress);
	const fullStatus = (task: Task) =>
		options.view === "list" ? formatColoredStatus(task.status, isTerminalStatus(task.status, options.statuses)) : "";
	const statusWidth = options.view === "list" ? widestSegment(tasks, fullStatus) : 0;
	// The ID is followed by a space, priority marker or dash, and another space.
	const separatorWidth = 3;
	const titlePreview = 10;
	const progressCells = progressWidth ? progressWidth + 1 : 0;
	const idWidth = options.view === "list" ? widestSegment(tasks, (task) => task.id) : 0;
	const roomForStatus = options.width - progressCells - idWidth - separatorWidth - titlePreview;
	const compact = statusWidth + 1 > roomForStatus;

	function statusLabel(task: Task): string {
		if (options.view === "board") return "";
		if (!compact) return pad(fullStatus(task), statusWidth);
		const { icon, color } = getStatusStyle(task.status, isTerminalStatus(task.status, options.statuses));
		return `${wrapStatusColor(icon, color)} `;
	}

	return (task: Task, moving = false) => {
		const prefix = statusLabel(task) + pad(formatAcceptanceCriteriaProgress(task), progressWidth);
		const type = formatTaskTypeBadge(task.type);
		const due = task.dueDate
			? ` {gray-fg}(due ${formatUtcDateForDisplay(task.dueDate, { dateFormat: options.dateFormat })}){/}`
			: "";
		const metadata = (type ? ` ${type}` : "") + due;
		const marker = options.view === "list" ? formatPriorityMarker(task.priority, options.priorities) || "-" : "-";
		const id = `{bold}${task.id}{/bold}`;
		const available = options.width - visibleWidth(prefix + id) - separatorWidth - (moving ? 2 : 0);
		const titleWidth = blessed.unicode.stringDisplayWidth(task.title);
		const metadataWidth = visibleWidth(metadata);
		const showMetadata = metadataWidth + Math.min(titlePreview, titleWidth) <= available;
		const room = available - (showMetadata ? metadataWidth : 0);
		// Avoid word wrapping, which can hide the entire last word of a one-line row.
		const title =
			titleWidth > room
				? `${blessed.unicode.sliceByDisplayWidth(task.title, room - 1).text.trimEnd()}…`
				: task.title + taskContext(task);
		const content = `${id}${showMetadata ? metadata : ""} ${marker} ${title}`;

		// The prefix's color reset must stay outside the move and cross-branch styles.
		if (moving) return `${prefix}{magenta-fg}► ${content}{/}`;
		if (task.branch) return `${prefix}{gray-fg}${content}{/}`;
		return prefix + content;
	};
}
