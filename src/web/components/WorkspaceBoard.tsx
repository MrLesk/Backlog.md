import { useMemo } from "react";
import { mergeWorkspaceBoardColumns } from "../../core/workspace-board";
import { buildWorkspaceMilestoneLanes, groupByMilestoneLane } from "../../core/workspace-milestone-lanes";
import type { Task } from "../../types";
import { createTaskHierarchy } from "../../utils/task-subtasks";
import { BrowserAccessProvider } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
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
 * It only shows tasks; Board is the board of one project, where cards can be moved.
 */
export default function WorkspaceBoard({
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
		return tasks[0] ? sortTasksForStatus(tasks, tasks[0].status, statuses) : [];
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

	const renderColumns = (laneKey: string, stackOnMobile = false) => (
		<BoardColumnGrid stackOnMobile={stackOnMobile}>
			{columns.titles.map((title, column) => {
				const cardGroups = boardProjects
					.map((project) => {
						const visibleTasks = visibleTasksByLane.get(laneKey)?.get(project.id) ?? [];
						return { project, tasks: tasksInColumn(project, visibleTasks, column) };
					})
					.filter(({ tasks }) => tasks.length > 0);
				const count = cardGroups.reduce((total, { tasks }) => total + tasks.length, 0);
				const headerOnlyOnMobile = stackOnMobile && count === 0;
				return (
					<BoardColumnFrame
						key={title}
						title={title}
						columnTitles={columns.titles}
						count={count}
						headerOnlyOnMobile={headerOnlyOnMobile}
					>
						<div className={`space-y-2 ${headerOnlyOnMobile ? "max-sm:hidden" : ""}`}>
							{cardGroups.map(({ project, tasks }) => (
								// Two projects can use the same task ID. The links of the cards take their project from this provider.
								<BrowserAccessProvider key={project.id} projectId={project.id}>
									<ProjectCards project={project} tasks={tasks} subtaskLevels={subtaskLevelsOf(project.id)} />
								</BrowserAccessProvider>
							))}
							{count === 0 && <EmptyColumnText>{t("board.emptyColumn")}</EmptyColumnText>}
						</div>
					</BoardColumnFrame>
				);
			})}
		</BoardColumnGrid>
	);

	if (laneMode === "none") return renderColumns(DEFAULT_LANE_KEY);
	return (
		<MilestoneLanes
			lanes={shownLanes}
			isFiltering={filterKey !== ""}
			projectOf={({ milestone }) => milestones.find(({ reference }) => reference === milestone?.id)?.project}
			renderColumns={(lane, stackOnMobile) => renderColumns(lane.key, stackOnMobile)}
		/>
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
}: {
	project: BoardProject;
	tasks: Task[];
	subtaskLevels: SubtaskLevels;
}) {
	const openTask = useOpenTask();
	return tasks.map((task) => (
		<TaskCard
			key={task.id}
			task={task}
			project={project}
			onOpenTask={openTask}
			nesting={project.nesting}
			statuses={project.statuses}
			subtaskLevels={subtaskLevels}
			priorities={project.priorities}
			dateFormat={project.dateFormat}
		/>
	));
}
