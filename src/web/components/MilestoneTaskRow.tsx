import { type DragEvent, type ReactNode, useState } from "react";
import { isReadOnlyTask, type Task } from "../../types";
import { taskLinkLabel } from "../lib/task-links.ts";
import OpenQuestionsMark from "./OpenQuestionsMark";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import TaskBranch from "./TaskBranch";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";

/** What the Milestones page does when a row starts and stops being dragged to another milestone. */
export interface MilestoneTaskDrag {
	start: (task: Task) => void;
	end: () => void;
}

interface MilestoneTaskRowProps {
	task: Task;
	/** The configured statuses in workflow order, for the status mark. */
	statuses: string[];
	/** The configured priorities, highest first, for the priority bars. */
	priorities?: string[];
	/** The width of the ID column: the longest ID on the page in ch, so the titles of every group line up. */
	idWidth: string;
	/** Present where the page can move tasks: the rows then have a grip column, and a row drags unless its task cannot change. */
	drag?: MilestoneTaskDrag;
}

// The cells of a Tasks list row (priority, ID, status, title), after a grip column on a page that can move tasks.
// MilestoneRowNote uses the same columns, so its text starts where the titles start.
const COLUMNS = "grid-cols-[14px_auto_14px_minmax(0,1fr)]";
const COLUMNS_WITH_GRIP = "grid-cols-[14px_14px_auto_14px_minmax(0,1fr)]";

const DragHandle = () => (
	<svg className="size-3.5 cursor-grab text-ink-3 active:cursor-grabbing" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<circle cx="9" cy="6" r="1.5" />
		<circle cx="15" cy="6" r="1.5" />
		<circle cx="9" cy="12" r="1.5" />
		<circle cx="15" cy="12" r="1.5" />
		<circle cx="9" cy="18" r="1.5" />
		<circle cx="15" cy="18" r="1.5" />
	</svg>
);

/**
 * One task of a group on the Milestones page, drawn as a row of the Tasks list. A list of 64rem or more shows the row on
 * one line and cuts a long title with an ellipsis; a narrower list wraps the title.
 */
export default function MilestoneTaskRow({ task, statuses, priorities, idWidth, drag }: MilestoneTaskRowProps) {
	const openTask = useOpenTask();
	const [isDragging, setIsDragging] = useState(false);
	// A task from another branch, or an archived one, cannot change here, so its row has no grip and does not drag, as
	// the Board card of a task from another branch does not. The branch shows after the title, as on that card.
	const canDrag = drag !== undefined && !isReadOnlyTask(task);

	const startDrag = (event: DragEvent) => {
		// Firefox starts a drag only once it carries data.
		event.dataTransfer.setData("text/plain", task.id);
		event.dataTransfer.effectAllowed = "move";
		setIsDragging(true);
		drag?.start(task);
	};
	const endDrag = () => {
		setIsDragging(false);
		drag?.end();
	};

	// The title with the open-questions mark after it, and the branch of a task from another branch.
	const titleCell = (
		<div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1 @5xl:flex-nowrap @5xl:items-center">
			{/* draggable={false}: a link drags its address by itself; the row is what drags the task. */}
			<TaskLink
				task={task}
				draggable={false}
				title={task.title}
				aria-label={taskLinkLabel(task)}
				className="min-w-0 max-w-fit grow basis-40 rounded-[4px] text-left text-sm font-medium text-ink wrap-anywhere focus-ring lg:text-[0.8125rem]/5 @5xl:grow-0 @5xl:basis-auto @5xl:truncate"
			>
				{task.title}
			</TaskLink>
			{/* As tall as the title's first line; hidden while the task has no open question. */}
			<span className="flex h-5 shrink-0 items-center empty:hidden">
				<OpenQuestionsMark task={task} />
			</span>
			{task.branch && (
				<span className="flex h-5 min-w-0 items-center">
					<TaskBranch branch={task.branch} />
				</span>
			)}
		</div>
	);

	return (
		<li>
			{/* The title link is the keyboard and screen reader path to the task, and the way to open it in a new tab; a plain
			    click anywhere else on the row is a shortcut for the mouse, as on a Tasks list row. Where the task can move,
			    the whole row drags it, as a Board card does. */}
			<div
				draggable={canDrag}
				onDragStart={canDrag ? startDrag : undefined}
				onDragEnd={canDrag ? endDrag : undefined}
				onClick={(event) => {
					if (isTaskOpeningClick(event)) openTask(task);
				}}
				className={`grid cursor-pointer items-start gap-x-2.5 border-t border-line-soft panel-gutter py-2.5 transition-colors duration-200 hover:bg-hover @5xl:items-center @5xl:py-2 ${drag ? COLUMNS_WITH_GRIP : COLUMNS} ${isDragging ? "opacity-50" : ""}`}
			>
				{/* The marks and the ID are one title line tall, so they stay beside the first line of a title that wraps. */}
				{drag && <span className="flex h-5 items-center">{canDrag && <DragHandle />}</span>}
				<span className="flex h-5 items-center">
					<PriorityBars priority={task.priority} priorities={priorities} />
				</span>
				<span className="font-mono text-xs leading-5 font-medium text-ink-3" style={{ width: idWidth }}>
					{task.id}
				</span>
				<span className="flex h-5 items-center">
					<StatusMark status={task.status} statuses={statuses} />
				</span>
				{titleCell}
			</div>
		</li>
	);
}

interface MilestoneRowNoteProps {
	idWidth: string;
	/** Whether the rows above have a grip column. */
	hasGripColumn: boolean;
	children: ReactNode;
}

/** A line under the rows of a group, such as "No tasks" or "Show all 14 tasks", starting where the titles start. */
export function MilestoneRowNote({ idWidth, hasGripColumn, children }: MilestoneRowNoteProps) {
	return (
		<li
			className={`grid items-center gap-x-2.5 border-t border-line-soft panel-gutter py-2 text-xs leading-5 text-ink-3 ${hasGripColumn ? COLUMNS_WITH_GRIP : COLUMNS}`}
		>
			{hasGripColumn && <span />}
			<span />
			<span style={{ width: idWidth }} />
			<span />
			<div className="min-w-0">{children}</div>
		</li>
	);
}
