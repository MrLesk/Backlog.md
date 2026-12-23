import type { WorkspaceOverviewTask } from "../../core/workspace";
import { mergeWorkspaceBoardColumns } from "../../core/workspace-board";
import type { Task } from "../../types";
import { createTaskHierarchy } from "../../utils/task-subtasks";
import { BrowserAccessProvider } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { sortTasksForStatus } from "../lib/lanes";
import { type SubtaskLevels, type TaskNesting, useSubtaskLevelsByProject } from "../lib/task-nesting";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { BoardColumnFrame, BoardColumnGrid, EmptyColumnText } from "./BoardColumn";
import TaskCard from "./TaskCard";
import { useOpenTask } from "./TaskLink";

interface WorkspaceBoardProps {
	/** The projects the project filter keeps, in workspace order. */
	projects: WorkspaceProjectView[];
	/** The tasks all filters keep, each with its project. */
	visibleRows: ReadonlyArray<{ project: WorkspaceProjectView; task: WorkspaceOverviewTask }>;
	/** Whether the search, Ready or Waiting for you hides tasks of a project; see TaskNesting. */
	isFiltered: boolean;
	/** The name of a project as the List shows it. */
	projectName: (project: WorkspaceProjectView) => string;
}

/** A project that has tasks, with what its cards need. */
interface BoardProject {
	id: string;
	name: string;
	statuses: string[];
	priorities?: string[];
	dateFormat: string;
	nesting: TaskNesting;
	visibleTasks: Task[];
}

/**
 * The Board layout of All tasks: the tasks of several projects in shared status columns. It only shows tasks; Board is
 * the board of one project, where cards can be moved.
 */
export default function WorkspaceBoard({ projects, visibleRows, isFiltered, projectName }: WorkspaceBoardProps) {
	const { t } = useI18n();
	const subtaskLevelsOf = useSubtaskLevelsByProject();

	const boardProjects = projects.flatMap((project): BoardProject[] => {
		const { overview, allTasks, priorities } = project;
		// A project without tasks, often the workspace root, must not add columns for statuses nobody uses. This looks at
		// all its tasks, not at the visible ones, so the columns stay in place while a person types a search.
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
				visibleTasks,
			},
		];
	});

	const columns = mergeWorkspaceBoardColumns(boardProjects.map((project) => project.statuses));
	const tasksInColumn = ({ statuses, visibleTasks }: BoardProject, column: number): Task[] => {
		const tasks = visibleTasks.filter((task) => columns.columnOf(task.status, statuses) === column);
		// The tasks of one project in one column all have the same status.
		return tasks[0] ? sortTasksForStatus(tasks, tasks[0].status, statuses) : [];
	};

	return (
		<BoardColumnGrid>
			{columns.titles.map((title, column) => {
				const cardGroups = boardProjects
					.map((project) => ({ project, tasks: tasksInColumn(project, column) }))
					.filter(({ tasks }) => tasks.length > 0);
				const count = cardGroups.reduce((total, { tasks }) => total + tasks.length, 0);
				return (
					<BoardColumnFrame key={title} title={title} columnTitles={columns.titles} count={count}>
						<div className="space-y-2">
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
