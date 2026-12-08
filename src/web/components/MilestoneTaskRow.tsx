import { type DragEvent, type ReactNode, useState } from "react";
import { isReadOnlyTask, type Task } from "../../types";
import { useI18n } from "../contexts/I18nContext";
import { taskLinkLabel } from "../lib/task-links.ts";
import OpenQuestionsMark from "./OpenQuestionsMark";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import TaskBranch from "./TaskBranch";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";
import { TASK_ROW_TITLE_LINK } from "./TaskList";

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
	/** Present where the page can move tasks: the row then drags, unless its task cannot change here. */
	drag?: MilestoneTaskDrag;
}

// The cells of a Tasks list row: priority, ID, status and title. MilestoneRowNote uses the same columns, so its text
// starts where the titles start.
const COLUMNS = "grid-cols-[14px_auto_14px_minmax(0,1fr)]";

/**
 * One task of a group on the Milestones page, drawn as a row of the Tasks list. A list of 64rem or more shows the row on
 * one line and cuts a long title with an ellipsis; a narrower list wraps the title.
 */
export default function MilestoneTaskRow({ task, statuses, priorities, idWidth, drag }: MilestoneTaskRowProps) {
	const { t } = useI18n();
	const openTask = useOpenTask();
	const [isDragging, setIsDragging] = useState(false);
	// A task from another branch, or an archived one, cannot change here, so its row does not drag, as the Board card of
	// a task from another branch does not. The branch shows after the title, as on that card.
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
		<div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1 @5xl:flex-nowrap">
			{/* draggable={false}: a link drags its address by itself; the row is what drags the task. */}
			<TaskLink
				task={task}
				draggable={false}
				title={task.title}
				aria-label={taskLinkLabel(task, t)}
				className={TASK_ROW_TITLE_LINK}
			>
				{task.title}
			</TaskLink>
			<OpenQuestionsMark task={task} />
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
			    the whole row drags it, as a Board card does, and shows the grab cursor. */}
			<div
				draggable={canDrag}
				onDragStart={canDrag ? startDrag : undefined}
				onDragEnd={canDrag ? endDrag : undefined}
				onClick={(event) => {
					if (isTaskOpeningClick(event)) openTask(task);
				}}
				className={`grid items-start gap-x-2.5 border-t border-line-soft panel-gutter py-2.5 transition-colors duration-200 hover:bg-hover @5xl:py-2 ${COLUMNS} ${canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${isDragging ? "opacity-50" : ""}`}
			>
				{/* The marks and the ID are one title line tall, so they stay beside the first line of a title that wraps. */}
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

/** A line under the rows of a group, such as "No tasks" or "Show all 14 tasks", starting where the titles start. */
export function MilestoneRowNote({ idWidth, children }: { idWidth: string; children: ReactNode }) {
	return (
		<li className={`grid items-center gap-x-2.5 border-t border-line-soft panel-gutter py-2 text-xs leading-5 text-ink-3 ${COLUMNS}`}>
			<span />
			{/* In the IDs' mono face, so the width in ch is the width of the IDs above. */}
			<span className="font-mono" style={{ width: idWidth }} />
			<span />
			<div className="min-w-0">{children}</div>
		</li>
	);
}
