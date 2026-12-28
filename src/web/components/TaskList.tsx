import { useId, useState } from "react";
import type { Task, TaskRecordState } from "../../types";
import { sectionTasks, sortTasks, type TaskViewSort } from "../../utils/task-sorting.ts";
import { newestOpenQuestion } from "../../utils/task-questions.ts";
import { findTopLevelTasks } from "../../utils/task-subtasks.ts";
import { getTerminalStatus } from "../../utils/terminal-status.ts";
import { useI18n } from "../contexts/I18nContext";
import type { TranslationKey } from "../i18n";
import {
	readSubtaskLevel,
	type SubtaskLevels,
	subtaskPath,
	type TaskNesting,
	useSubtaskLevels,
} from "../lib/task-nesting.ts";
import { taskMotionKey } from "../lib/task-motion";
import AcceptanceCriteriaProgress from "./AcceptanceCriteriaProgress";
import CleanupButton from "./CleanupButton";
import OpenQuestionsMark from "./OpenQuestionsMark";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import { ParentTaskLink, SubtaskMarker, SubtaskRails } from "./SubtaskControls";
import TaskBranch from "./TaskBranch";
import TaskLastChange from "./TaskLastChange";
import TaskLink, { isTaskOpeningClick } from "./TaskLink";
import TaskTags from "./TaskTags";

interface TaskListProps {
	sort: TaskViewSort;
	/** The tasks to show, already narrowed by the filters of the page. */
	tasks: Task[];
	/** The tab of the page the tasks come from; it decides what an empty list says. */
	recordState: TaskRecordState;
	/** Which tasks are subtasks of which, among every task and among the tasks the filters keep. */
	nesting: TaskNesting;
	statuses: string[];
	priorities?: string[];
	/**
	 * Whether the group of the final status is open until the person opens or closes it. The page asks for it while
	 * the Status filter selects the final status; otherwise that group starts closed.
	 */
	finalGroupOpenByDefault: boolean;
	isLoading: boolean;
	dateFormat?: string;
	/**
	 * The Needs feedback view: each row also shows the newest open question of its task, the one the open task lists
	 * first, and how many more are open.
	 */
	showNewestOpenQuestion: boolean;
	/** Opens a task on a click elsewhere on its row; the row's title is a link that opens it by itself. */
	onOpenTask: (task: Task) => void;
	/** Opens the cleanup dialog; absent without write access. */
	onCleanup?: () => void;
}

/**
 * What an empty list says on each tab. Completed and Archived hold only tasks moved off the board, so an empty one
 * says what is missing there instead of calling the project empty. The Completed text names the cleanup that moves
 * finished tasks there through {cleanup}, filled in with the label of the cleanup button.
 */
const EMPTY_LIST_TEXT: Record<TaskRecordState, TranslationKey> = {
	active: "tasks.noTasksYet",
	completed: "tasks.noCompletedTasks",
	archived: "tasks.noArchivedTasks",
};

/**
 * The List layout of the Tasks page: one group per status and one row per task. Groups and their order come from
 * the shared task list functions, so the list matches `backlog task list --plain`: configured statuses in workflow
 * order, then any other status. Each group uses the chosen order (by default ordinal, priority, then ID).
 * A subtask with a parent in the same group stays under that parent. See findTopLevelTasks.
 */
export default function TaskList({
	tasks,
	sort,
	recordState,
	nesting,
	statuses,
	priorities,
	finalGroupOpenByDefault,
	isLoading,
	dateFormat,
	showNewestOpenQuestion,
	onOpenTask,
	onCleanup,
}: TaskListProps) {
	// Only the groups a person opened or closed are recorded; every other group follows its default.
	const [openByStatus, setOpenByStatus] = useState<Record<string, boolean>>({});
	const { t } = useI18n();
	const subtaskLevels = useSubtaskLevels();

	if (isLoading) {
		return (
			<div role="status" aria-label={t("tasks.loadingTasks")} className="space-y-3 panel-gutter py-6">
				{[0, 1, 2].map((row) => (
					<div key={row} className="h-4 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
				))}
			</div>
		);
	}

	// The page says when its filters match nothing, so an empty list here means the open tab has no tasks.
	const groups = sectionTasks(sortTasks(tasks, sort, priorities), sort, statuses).map((group) => ({
		...group,
		topLevelTasks: findTopLevelTasks(group.tasks, nesting.visible),
	}));
	if (groups.length === 0) {
		return (
			<p className="panel-gutter py-10 text-center text-sm text-ink-2">
				{t(EMPTY_LIST_TEXT[recordState], { cleanup: t("cleanup.buttonLabel") })}
			</p>
		);
	}

	const finalStatus = getTerminalStatus(statuses);
	// IDs are drawn in the mono face, so a width in ch of the longest ID lines up the top-level rows of the list.
	// Subtask rows put their ID in the flexible middle column instead.
	const idWidth = `${Math.max(...groups.flatMap((group) => group.topLevelTasks.map((task) => task.id.length)))}ch`;

	// relative keeps the rows' screen-reader-only labels inside the list. Without it they are placed against the
	// page and stretch it, which gives the window a second scroll bar.
	return (
		<div className="relative @container">
			{groups.map(({ status, tasks: groupTasks, topLevelTasks }, index) => {
				const name = status ?? "";
				const isFinal = name === finalStatus;
				const isOpen = openByStatus[name] ?? (!isFinal || finalGroupOpenByDefault);
				const listId = `task-group-${index}`;
				return (
					<div key={name} data-motion-group={name} className="border-t border-line-soft first:border-t-0">
						<div className="flex h-[34px] items-center gap-2 bg-surface-2 panel-gutter">
							<h3 className="flex min-w-0 flex-1 self-stretch">
								<button
									type="button"
									aria-expanded={isOpen}
									aria-controls={listId}
									onClick={() => setOpenByStatus((current) => ({ ...current, [name]: !isOpen }))}
									className="flex h-full w-full min-w-0 items-center gap-2 rounded-[6px] text-left text-sm font-semibold text-ink focus-ring"
								>
									<svg viewBox="0 0 16 16" className={`size-3.5 shrink-0 text-ink-3 transition-transform ${isOpen ? "" : "-rotate-90"}`} aria-hidden="true">
										<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
									</svg>
									<StatusMark status={name} statuses={statuses} decorative />
									<span className="truncate">{name}</span>
									{/* Every task of the status the filters keep, also the ones listed under a closed parent. */}
									<span className="font-mono text-[11.5px] font-medium text-ink-3">{groupTasks.length}</span>
								</button>
							</h3>
							{isFinal && onCleanup && <CleanupButton onClick={onCleanup} />}
						</div>
						{/* role="list" here and on the subtask levels: Safari's VoiceOver drops the list semantics of a list
						    without bullets, and the nesting levels tell a screen reader how deep a subtask sits. */}
						{isOpen && (
							<ul id={listId} role="list">
								{topLevelTasks.map((task) => (
									<TaskRow
										key={task.id}
										task={task}
										path={task.id}
										depth={0}
										nesting={nesting}
										levels={subtaskLevels}
										statuses={statuses}
										priorities={priorities}
										idWidth={idWidth}
										dateFormat={dateFormat}
										showNewestOpenQuestion={showNewestOpenQuestion}
										onOpenTask={onOpenTask}
									/>
								))}
							</ul>
						)}
					</div>
				);
			})}
		</div>
	);
}

interface TaskRowProps {
	task: Task;
	/** The path of the row's level; see SubtaskLevels. */
	path: string;
	/** 0 for a row at the top of its group, one more for each level below it: one rail each. */
	depth: number;
	nesting: TaskNesting;
	levels: SubtaskLevels;
	statuses: string[];
	priorities?: string[];
	idWidth: string;
	dateFormat?: string;
	showNewestOpenQuestion: boolean;
	onOpenTask: (task: Task) => void;
}

// A row's vertical padding, and the rails' negative margins that reach into it so the guide lines join from row to
// row: change the two together. The rows of the Drafts page use the same padding.
export const ROW_PADDING = "py-2.5 @5xl:py-2";
const RAILS_CELL = "-my-2.5 flex self-stretch @5xl:-my-2";

/**
 * The title link of a task row, here and on the Milestones page: it wraps in a list narrower than 64rem and is cut
 * with an ellipsis from 64rem. The 64rem is the width of the list, the nearest @container around the row.
 */
export const TASK_ROW_TITLE_LINK =
	"min-w-0 max-w-fit grow basis-40 rounded-[4px] text-left text-sm font-medium text-ink wrap-anywhere focus-ring lg:text-[0.8125rem]/5 @5xl:grow-0 @5xl:basis-auto @5xl:truncate";

/**
 * The two row grids. A row at the top of its group has priority, ID, status, title and details. A subtask row has
 * priority, one rail per level, then status, ID and title together, and details: the rails take width from the title
 * only, so the details stay in their columns at every depth. Below 64rem the details move to a second line, under
 * the column where the title starts. The rows of the Drafts page use the top-level grid.
 */
export const ROW_LAYOUTS = {
	topLevel: {
		grid: "grid-cols-[14px_auto_14px_minmax(0,1fr)] @5xl:grid-cols-[14px_auto_14px_minmax(0,1fr)_auto]",
		details: "col-start-2 col-end-[-1] @5xl:col-start-auto @5xl:col-end-auto",
	},
	subtask: {
		grid: "grid-cols-[14px_auto_minmax(0,1fr)] @5xl:grid-cols-[14px_auto_minmax(0,1fr)_auto]",
		details: "col-start-3 col-end-[-1] @5xl:col-start-auto @5xl:col-end-auto",
	},
};

/**
 * One task and, while its marker is open, its subtasks that the filters keep, one level deeper. A list of 64rem or
 * more shows the cells of a row on its first line and cuts a long title with an ellipsis; a narrower list puts the
 * details on a second line and wraps the title. In the Needs feedback view the question line follows the title.
 */
function TaskRow(props: TaskRowProps) {
	const {
		task,
		path,
		depth,
		nesting,
		levels,
		statuses,
		priorities,
		idWidth,
		dateFormat,
		showNewestOpenQuestion,
		onOpenTask,
	} = props;
	const subtasksId = useId();
	const { progress, isOpen } = readSubtaskLevel(task, path, nesting, levels, statuses);
	const isTopLevel = depth === 0;
	const layout = isTopLevel ? ROW_LAYOUTS.topLevel : ROW_LAYOUTS.subtask;
	const { t } = useI18n();
	const visibleSubtasks = nesting.visible.subtasksOf(task);
	const openLabel = task.title ? t("common.openItem", { id: task.id, title: task.title }) : t("common.openId", { id: task.id });

	// The title with the open-questions mark and the subtask marker after it, and in the Needs feedback view the
	// question line under it. A subtask at the top of its group is listed apart from its parent, so its title starts
	// with a link to the parent. Below 64rem the title moves under that link when less than 10rem is left.
	const titleCell = (
		<div className="min-w-0">
			<div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1 @5xl:flex-nowrap">
				{isTopLevel && task.parentTaskId && (
					// As tall as the title's first line, so the shorter link lines up with it.
					<span className="flex h-5 shrink-0 items-center">
						<ParentTaskLink task={task} parent={nesting.all.parentOf(task)} />
					</span>
				)}
				<TaskLink task={task} title={task.title} aria-label={openLabel} className={TASK_ROW_TITLE_LINK}>
					{task.title}
				</TaskLink>
				<OpenQuestionsMark task={task} />
				{progress && (
					<SubtaskMarker
						progress={progress}
						isOpen={isOpen}
						onToggle={() => levels.setOpen(path, !isOpen)}
						controls={subtasksId}
					/>
				)}
			</div>
			{showNewestOpenQuestion && <NewestOpenQuestion task={task} />}
		</div>
	);

	return (
		// A subtask below its parent does not move when its status changes, so only the top level can travel.
		<li data-motion-task={isTopLevel ? taskMotionKey(task.id) : undefined}>
			{/* The title link is the keyboard and screen reader path to the task, and the way to open it in a new tab; a
			    plain click anywhere else on the row is a shortcut for the mouse. The click is on the row, not the li, so a
			    click on a subtask row below cannot reach it. */}
			<div
				onClick={(event) => {
					if (isTaskOpeningClick(event)) onOpenTask(task);
				}}
				className={`grid cursor-pointer items-start gap-x-2.5 gap-y-1 border-t border-line-soft panel-gutter transition-colors duration-200 hover:bg-hover ${ROW_PADDING} ${layout.grid}`}
			>
				{/* Every cell of the first line is one title line tall, the details too (TaskRowDetails), so the cells line
				    up with the first line of a title that wraps or that has the question line under it. */}
				<span className="flex h-5 items-center">
					<PriorityBars priority={task.priority} priorities={priorities} />
				</span>
				{isTopLevel ? (
					<>
						<span className="font-mono text-xs leading-5 font-medium text-ink-3" style={{ width: idWidth }}>
							{task.id}
						</span>
						<span className="flex h-5 items-center">
							<StatusMark status={task.status} statuses={statuses} />
						</span>
						{titleCell}
					</>
				) : (
					<>
						{/* Below 64rem the rails run beside the details line as well. */}
						<span className={`row-span-2 @5xl:row-span-1 ${RAILS_CELL}`}>
							<SubtaskRails count={depth} />
						</span>
						{/* Below 64rem the title moves under the status and ID when they leave it less than 12rem. */}
						<div className="flex min-w-0 flex-wrap items-start gap-x-2.5 gap-y-1 @5xl:flex-nowrap">
							<span className="flex h-5 items-center">
								<StatusMark status={task.status} statuses={statuses} />
							</span>
							<span className="font-mono text-xs leading-5 font-medium whitespace-nowrap text-ink-3">{task.id}</span>
							<div className="min-w-0 grow basis-48 @5xl:basis-auto">{titleCell}</div>
						</div>
					</>
				)}
				<TaskRowDetails task={task} dateFormat={dateFormat} placement={layout.details} />
			</div>
			{isOpen &&
				(visibleSubtasks.length > 0 ? (
					<ul id={subtasksId} role="list">
						{visibleSubtasks.map((subtask) => (
							<TaskRow key={subtask.id} {...props} task={subtask} path={subtaskPath(path, subtask)} depth={depth + 1} />
						))}
					</ul>
				) : (
					// Drawn where the first subtask row would start, one level deeper.
					<div
						id={subtasksId}
						className={`grid items-center gap-x-2.5 border-t border-line-soft panel-gutter ${ROW_PADDING} ${ROW_LAYOUTS.subtask.grid}`}
					>
						<span />
						<span className={RAILS_CELL}>
							<SubtaskRails count={depth + 1} />
						</span>
						<p className="text-xs leading-5 text-ink-3">{t("tasks.noMatchingSubtasks")}</p>
					</div>
				))}
		</li>
	);
}

/**
 * The question line of a row in the Needs feedback view: the newest open question, the one the open task lists first,
 * cut on one line, then how many more are open, which stays in view.
 */
function NewestOpenQuestion({ task }: { task: Task }) {
	const { t } = useI18n();
	const open = newestOpenQuestion(task);
	if (!open) return null;
	const { question, more } = open;
	return (
		<p title={question.body} className="mt-1 flex min-w-0 gap-1.5 text-xs leading-4 text-ink-2">
			<span className="truncate">
				<span className="font-mono">Q{question.index}</span> {question.body}
			</span>
			{more > 0 && (
				<>
					{/* The gap spaces the two parts on screen; the space keeps them apart in the text a screen reader reads. */}
					{" "}
					<span className="shrink-0 text-ink-3">{t("overview.andMore", { count: more })}</span>
				</>
			)}
		</p>
	);
}

/**
 * The details at the right of a row, or on its second line in a narrow list: `placement` puts them in the grid. At the
 * right they are at least one title line tall, like the other cells of the first line, and centered on it.
 */
function TaskRowDetails({
	task,
	dateFormat,
	placement,
}: Pick<TaskRowProps, "task" | "dateFormat"> & { placement: string }) {
	const { t } = useI18n();
	const [firstAssignee, ...otherAssignees] = task.assignee;
	return (
		<div className={`flex flex-wrap items-center gap-x-3 gap-y-1 @5xl:min-h-5 @5xl:flex-nowrap @5xl:justify-end ${placement}`}>
			<div className="flex min-w-0 flex-wrap items-center gap-1.5 @5xl:flex-nowrap @5xl:justify-end">
				{task.branch && <TaskBranch branch={task.branch} />}
				{task.dueDate && (
					<span className="whitespace-nowrap text-xs text-ink-2">
						{t("common.due")} <StoredDate value={task.dueDate} dateFormat={dateFormat} />
					</span>
				)}
				<TaskTags task={task} />
			</div>
			<span className="flex items-center empty:hidden @5xl:w-16 @5xl:empty:block">
				<AcceptanceCriteriaProgress task={task} density="list" />
			</span>
			<span
				className="min-w-0 truncate font-mono text-xs text-ink-2 empty:hidden @5xl:w-[6.5rem] @5xl:empty:block"
				title={task.assignee.join(", ")}
			>
				{firstAssignee}
				{otherAssignees.length > 0 && <span className="text-ink-3"> +{otherAssignees.length}</span>}
			</span>
			<span className="whitespace-nowrap text-xs text-ink-3 @5xl:w-20 @5xl:text-right">
				<TaskLastChange task={task} dateFormat={dateFormat} />
			</span>
		</div>
	);
}
