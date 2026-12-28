/**
 * The cards of the Kanban of a workspace: the tasks of all its projects in shared status columns, and how a card is
 * written. Without milestone lanes, workspace-board-columns.ts draws them, and with lanes components/board-lanes.ts does.
 */

import type { ScopedTask } from "../../core/superproject-queries.ts";
import { groupAdjacentProjects, mergeWorkspaceBoardColumns, sortWorkspaceRows } from "../../core/workspace-board.ts";
import { workspaceTaskKey } from "../../core/workspace-milestone-lanes.ts";
import type { Task } from "../../types/index.ts";
import { createTaskSearchIndex, type TaskSearchIndex } from "../../utils/task-search.ts";
import type { TaskViewSort } from "../../utils/task-sorting.ts";
import { createTaskHierarchy, type TaskHierarchy } from "../../utils/task-subtasks.ts";
import { orderColumnTasks } from "../components/board-column.ts";
import type { CardGroup } from "../components/lane-rows.ts";
import { createTaskRowFormatter } from "../task-row.ts";

/** Below this width most titles are cut. When not all columns fit, the board shows as many as do. */
export const MIN_COLUMN_WIDTH = 24;

/** The columns are narrow, so the title of a task gets two lines. */
export const CARD_HEIGHT = 2;

/** A project that has tasks. Its statuses and task IDs only have a meaning inside this project. */
export interface BoardProject {
	/** The key that opens the project from the workspace. */
	id: string;
	/** Identifies the project in the workspace. */
	treePath: string;
	name: string;
	statuses: string[];
	dateFormat?: string;
	tasks: Task[];
	hierarchy: TaskHierarchy;
	searchIndex: TaskSearchIndex;
}

/** A task on the board. */
export interface Card {
	project: BoardProject;
	task: Task;
}

/** Identifies a card on the whole board. */
export const cardId = (card: Card): string => workspaceTaskKey(card);

/** What one column shows. */
export interface CardColumn {
	title: string;
	completed: boolean;
	/** From top to bottom. Each change of project starts a new heading. */
	cards: Card[];
}

export function toBoardProjects(rows: ScopedTask[]): BoardProject[] {
	const projects: BoardProject[] = [];
	for (const [treePath, projectRows] of Map.groupBy(rows, (row) => row.treePath)) {
		const [first] = projectRows;
		if (!first) continue;
		const tasks = projectRows.map((row) => row.task);
		projects.push({
			id: first.subproject,
			treePath,
			name: first.projectName,
			statuses: first.statuses,
			dateFormat: first.dateFormat,
			tasks,
			hierarchy: createTaskHierarchy(tasks),
			searchIndex: createTaskSearchIndex(tasks),
		});
	}
	return projects;
}

/** The columns come from all projects that have tasks, so a search or filter never changes them. */
export function buildColumns(projects: BoardProject[], cards: Card[], sort: TaskViewSort): CardColumn[] {
	const { titles, columnOf } = mergeWorkspaceBoardColumns(projects.map((project) => project.statuses));
	const cardsOfProject = Map.groupBy(cards, (card) => card.project);
	return titles.map((title, column) => {
		const completed = column === titles.length - 1;
		const columnCards = projects.flatMap((project): Card[] => {
			const tasks = (cardsOfProject.get(project) ?? []).map((card) => card.task);
			const columnTasks = tasks.filter((task) => columnOf(task.status, project.statuses) === column);
			const ordered = sort === "default" ? orderColumnTasks(columnTasks, completed) : columnTasks;
			return ordered.map((task) => ({ project, task }));
		});
		return { title, completed, cards: sortWorkspaceRows(columnCards, sort) };
	});
}

/** Show a heading each time the next card belongs to a different project. */
export function projectHeadingGroups(cards: Card[]): (CardGroup<Card> & { projectName: string })[] {
	return groupAdjacentProjects(cards).map(({ project, cards }) => ({ projectName: project.name, cards }));
}

/** `cards` are all cards of a column. The task IDs of one project line up in it. */
export function createCardFormatter(cards: Card[], width: number): (card: Card) => string {
	const formatters = new Map(
		[...Map.groupBy(cards, (card) => card.project)].map(([project, projectCards]) => {
			const tasks = projectCards.map((card) => card.task);
			const { hierarchy, statuses, dateFormat } = project;
			const options = { view: "board", width, cardHeight: CARD_HEIGHT, hierarchy, statuses, dateFormat } as const;
			return [project, createTaskRowFormatter(tasks, options)];
		}),
	);
	return ({ project, task }) => formatters.get(project)?.(task) ?? "";
}
