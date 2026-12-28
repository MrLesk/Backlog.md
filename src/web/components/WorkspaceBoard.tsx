import { type DragEvent, useMemo, useState } from "react";
import { needsCompletionOverride } from "../../core/task-completion";
import { groupAdjacentProjects, mergeWorkspaceBoardColumns, sortWorkspaceRows } from "../../core/workspace-board";
import { buildWorkspaceMilestoneLanes, groupByMilestoneLane, workspaceTaskKey } from "../../core/workspace-milestone-lanes";
import type { Task } from "../../types";
import type { TaskViewSort } from "../../utils/task-sorting";
import { createTaskHierarchy } from "../../utils/task-subtasks";
import { BrowserAccessProvider, useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { type ApiClient, ApiError } from "../lib/api";
import { DEFAULT_LANE_KEY, type LaneMode, sortTasksForStatus } from "../lib/lanes";
import { type SubtaskLevels, type TaskNesting, useSubtaskLevelsByProject } from "../lib/task-nesting";
import { useMilestoneLanes } from "../lib/use-milestone-lanes";
import type { WorkspaceMilestone } from "../lib/workspace-milestones";
import type { WorkspaceProjectView, WorkspaceTaskRow } from "../lib/workspace-overview";
import { BoardColumnFrame, BoardColumnGrid, EmptyColumnText } from "./BoardColumn";
import MilestoneLanes from "./MilestoneLanes";
import TaskCard from "./TaskCard";
import { useOpenTask } from "./TaskLink";

interface WorkspaceBoardProps {
	sort: TaskViewSort;
	/** The projects the project filter keeps, in workspace order. */
	projects: WorkspaceProjectView[];
	/** Every task of the page. The lanes and their progress come from all of them. */
	rows: WorkspaceTaskRow[];
	/** The tasks all filters keep, each with its project. */
	visibleRows: WorkspaceTaskRow[];
	/** Whether a filter other than the project filter hides tasks of a project; see TaskNesting. */
	isFiltered: boolean;
	/** The name of a project as the List shows it. */
	projectName: (project: WorkspaceProjectView) => string;
	laneMode: LaneMode;
	/** The milestones that have a lane. */
	milestones: WorkspaceMilestone[];
	/** Empty without filters. Each new query opens the lanes that have matches. */
	filterKey: string;
	/** The milestone filter is set. It opens the lane directly, even when the milestone is completed. */
	focusMilestone: boolean;
}

/** A project that has tasks, with what its cards need. */
interface BoardProject {
	id: string;
	name: string;
	statuses: string[];
	priorities?: string[];
	dateFormat: string;
	nesting: TaskNesting;
}

/**
 * The Board layout of All tasks: the tasks of several projects in shared status columns, optionally in milestone lanes.
 * A drop changes only the status of the card in its own project and lane.
 */
export default function WorkspaceBoard({
	sort,
	projects,
	rows,
	visibleRows,
	isFiltered,
	projectName,
	laneMode,
	milestones,
	filterKey,
	focusMilestone,
}: WorkspaceBoardProps) {
	const { t } = useI18n();
	const subtaskLevelsOf = useSubtaskLevelsByProject();

	const workspace = useWorkspace();
	const [dragged, setDragged] = useState<{ project: BoardProject; task: Task; lane: string; client: ApiClient } | null>(null);
	const [dragOverColumn, setDragOverColumn] = useState<number | null>(null);
	const [moveError, setMoveError] = useState<string | null>(null);

	const boardProjects = projects.flatMap((project): BoardProject[] => {
		const { overview, allTasks, priorities } = project;
		// A project without tasks, often the workspace root, must not add columns for statuses nobody uses. This looks at
		// all its tasks, not at the visible ones, so a search does not change the columns.
		if (!overview || !allTasks?.length) return [];
		const visibleTasks = visibleRows.filter((row) => row.project.id === project.id).map((row) => row.task);
		return [
			{
				id: project.id,
				name: projectName(project),
				statuses: overview.workflow,
				priorities,
				dateFormat: overview.dateFormat,
				nesting: { all: createTaskHierarchy(allTasks), visible: createTaskHierarchy(visibleTasks), isFiltered },
			},
		];
	});

	const columns = mergeWorkspaceBoardColumns(boardProjects.map((project) => project.statuses));
	const tasksInColumn = ({ statuses }: BoardProject, visibleTasks: Task[], column: number): Task[] => {
		const tasks = visibleTasks.filter((task) => columns.columnOf(task.status, statuses) === column);
		// The tasks of one project in one column all have the same status.
		return sort === "default" && tasks[0] ? sortTasksForStatus(tasks, tasks[0].status, statuses) : tasks;
	};

	const lanes = useMemo(
		() =>
			laneMode === "milestone"
				? buildWorkspaceMilestoneLanes(rows, milestones, ({ stage }) => stage === "completed")
				: [],
		[laneMode, rows, milestones],
	);
	/** The visible tasks of each lane by project. */
	const visibleTasksByLane = useMemo(() => {
		const rowsByLane =
			laneMode === "milestone" ? groupByMilestoneLane(visibleRows, milestones) : new Map([[DEFAULT_LANE_KEY, visibleRows]]);
		return new Map([...rowsByLane].map(([laneKey, laneRows]) => [laneKey, groupByProject(laneRows)]));
	}, [laneMode, visibleRows, milestones]);
	const shownLanes = useMilestoneLanes(lanes, visibleTasksByLane, filterKey, focusMilestone);

	const endDrag = () => {
		setDragged(null);
		setDragOverColumn(null);
	};

	const moveTask = async (targetStatus: string) => {
		if (!dragged) return;
		const { project, task, client } = dragged;
		const force = needsCompletionOverride(task, targetStatus, project.statuses, task.status);
		if (force && !window.confirm(t("taskDetails.confirmIncomplete"))) return;
		setMoveError(null);
		try {
			// All tasks only reads its projects, so a project has to be opened before it is changed.
			await client.openProject();
			const move = (confirmedHook?: string) =>
				client.updateTask(task.id, { status: targetStatus, ...(force && { force }), workspaceMove: { confirmedHook } });
			try {
				await move();
			} catch (error) {
				if (!(error instanceof ApiError)) throw error;
				const { data } = error;
				if (!data || typeof data !== "object" || !("code" in data) || data.code !== "STATUS_COMMAND") throw error;
				if (!("revision" in data) || typeof data.revision !== "string") throw error;
				if (!window.confirm(`${project.name} ${task.id}: ${error.message}`)) return;
				await move(data.revision);
			}
			workspace?.refreshAll();
		} catch (error) {
			setMoveError(`${project.name} ${task.id}: ${error instanceof Error ? error.message : t("board.failedToMove")}`);
		}
	};

	/** The drop handlers of a column for the dragged card, or none when the card cannot move there. */
	const dropEventsOf = (laneKey: string, column: number) => {
		if (!dragged || dragged.lane !== laneKey) return undefined;
		const { project, task } = dragged;
		const targetStatus = columns.statusIn(column, project.statuses);
		if (targetStatus === null || columns.columnOf(task.status, project.statuses) === column) return undefined;
		return {
			onDragOver: (event: DragEvent) => {
				event.preventDefault();
				setDragOverColumn(column);
			},
			onDragLeave: (event: DragEvent) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOverColumn(null);
			},
			onDrop: (event: DragEvent) => {
				event.preventDefault();
				endDrag();
				void moveTask(targetStatus);
			},
		};
	};

	const renderColumns = (laneKey: string, stackOnMobile = false) => (
		<BoardColumnGrid stackOnMobile={stackOnMobile}>
			{columns.titles.map((title, column) => {
				const cards = boardProjects.flatMap((project) => {
					const visibleTasks = visibleTasksByLane.get(laneKey)?.get(project.id) ?? [];
					return tasksInColumn(project, visibleTasks, column).map((task) => ({ project, task }));
				});
				const cardGroups = groupAdjacentProjects(sortWorkspaceRows(cards, sort));
				const count = cards.length;
				const headerOnlyOnMobile = stackOnMobile && count === 0;
				return (
					<BoardColumnFrame
						key={title}
						title={title}
						columnTitles={columns.titles}
						count={count}
						headerOnlyOnMobile={headerOnlyOnMobile}
						dropEvents={dropEventsOf(laneKey, column)}
						isDropTarget={dragged?.lane === laneKey && dragOverColumn === column}
						isDimmed={dragged !== null && (dragged.lane !== laneKey || columns.statusIn(column, dragged.project.statuses) === null)}
					>
						<div data-motion-list={laneMode === "none" || undefined} className={`space-y-2 ${headerOnlyOnMobile ? "max-sm:hidden" : ""}`}>
							{cardGroups.map(({ project, cards }) => (
								// Two projects can use the same task ID. The links of the cards take their project from this provider.
								<BrowserAccessProvider key={sort === "default" ? project.id : workspaceTaskKey(cards[0])} projectId={project.id}>
									<ProjectCards
										project={project}
										tasks={cards.map(({ task }) => task)}
										subtaskLevels={subtaskLevelsOf(project.id)}
										onDragStart={(task, client) => setDragged({ project, task, lane: laneKey, client })}
										onDragEnd={endDrag}
									/>
								</BrowserAccessProvider>
							))}
							{count === 0 && <EmptyColumnText>{t("board.emptyColumn")}</EmptyColumnText>}
						</div>
					</BoardColumnFrame>
				);
			})}
		</BoardColumnGrid>
	);

	return (
		<>
			{moveError && <div role="alert" className="mb-4 rounded-control bg-blocked-bg px-4 py-3 text-sm text-blocked">{moveError}</div>}
			{laneMode === "none" ? renderColumns(DEFAULT_LANE_KEY) : (
				<MilestoneLanes
					lanes={shownLanes}
					isFiltering={filterKey !== ""}
					projectOf={({ milestone }) => milestones.find(({ reference }) => reference === milestone?.id)?.project}
					renderColumns={(lane, stackOnMobile) => renderColumns(lane.key, stackOnMobile)}
				/>
			)}
		</>
	);
}

function groupByProject(rows: WorkspaceTaskRow[]): Map<string, Task[]> {
	const tasksByProject = new Map<string, Task[]>();
	for (const { project, task } of rows) {
		const tasks = tasksByProject.get(project.id);
		if (tasks) tasks.push(task);
		else tasksByProject.set(project.id, [task]);
	}
	return tasksByProject;
}

/** The cards of one project in one column. A component of its own, so useOpenTask reads the provider around it. */
function ProjectCards({
	project,
	tasks,
	subtaskLevels,
	onDragStart,
	onDragEnd,
}: {
	project: BoardProject;
	tasks: Task[];
	subtaskLevels: SubtaskLevels;
	onDragStart: (task: Task, client: ApiClient) => void;
	onDragEnd: () => void;
}) {
	const { apiClient, canWrite } = useBrowserAccess();
	const openTask = useOpenTask();
	return tasks.map((task) => (
		<TaskCard
			key={task.id}
			task={task}
			project={project}
			onOpenTask={openTask}
			onDragStart={canWrite ? () => onDragStart(task, apiClient) : undefined}
			onDragEnd={onDragEnd}
			nesting={project.nesting}
			statuses={project.statuses}
			subtaskLevels={subtaskLevels}
			priorities={project.priorities}
			dateFormat={project.dateFormat}
		/>
	));
}
