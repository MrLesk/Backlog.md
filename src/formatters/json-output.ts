import { isAbsolute, join, relative } from "node:path";
import type { SearchResultWithReadiness } from "../core/search-service.ts";
import type { TaskDetail, TaskListItem } from "../core/task-detail.ts";
import type { FolderMatches, WorkspaceSearch } from "../core/workspace-search.ts";
import type { Decision, Document, Task } from "../types/index.ts";
import type { DependencyGraph } from "../utils/dependency-graph.ts";
import { documentSelector } from "../utils/document-id.ts";
import type { ListPage } from "../utils/list-window.ts";
import type { TaskReadiness } from "../utils/readiness.ts";
import { needsFeedback } from "../utils/task-questions.ts";
import { sortByTaskId } from "../utils/task-sorting.ts";

/** The compact fields of a task-shaped list entry. Draft list entries use them as is; task entries add `isReady`. */
type CompactTaskJson = {
	id: string;
	title: string;
	status: string;
	/** True for a task in the archive, which is read-only; false for a task on the board. */
	archived: boolean;
	type: string | null;
	priority: string | null;
	project: string | null;
	assignees: string[];
	reporter: string | null;
	labels: string[];
	milestone: string | null;
	parentTaskId: string | null;
	acceptanceCriteriaCompleted: number;
	acceptanceCriteriaCount: number;
	dependencies: string[];
	references: string[];
	modifiedFiles: string[];
	ordinal: number | null;
	createdAt: string | null;
	updatedAt: string | null;
	dueDate: string | null;
};

type TaskSummaryJson = CompactTaskJson & {
	/**
	 * Derived from the whole visible corpus at read time, never stored: work can start now because
	 * the task is on the board in its initial status and every dependency resolved to a completed task.
	 */
	isReady: boolean;
	needsFeedback: boolean;
};

type ChecklistItemJson = {
	index: number;
	text: string;
	checked: boolean;
};

type TaskEntryJson = {
	body: string;
	createdAt: string | null;
	author: string | null;
};

/** The normalized dependency context: an explicit root, every reached node, and directed edges. */
type DependencyGraphJson = {
	root: string;
	nodes: DependencyGraph["nodes"];
	edges: DependencyGraph["edges"];
};

type TaskDetailsJson = TaskSummaryJson & {
	path: string | null;
	description: string | null;
	/**
	 * Derived from the whole visible corpus at read time. `dependencies` above it stays the task's
	 * own list of direct dependency IDs, unchanged.
	 */
	dependencyGraph: DependencyGraphJson;
	/** Why `isReady` above reads the way it does, from the same derivation. */
	readiness: TaskReadiness;
	documentation: string[];
	subtasks: Array<{ id: string; title: string }>;
	acceptanceCriteria: ChecklistItemJson[];
	definitionOfDone: ChecklistItemJson[];
	implementationPlan: string | null;
	implementationNotes: string | null;
	comments: Array<TaskEntryJson & { index: number }>;
	questions: Array<TaskEntryJson & { index: number; answer: TaskEntryJson | null; decisionId?: string }>;
	finalSummary: string | null;
};

type DocumentSummaryJson =
	| {
			kind: "file";
			id: null;
			selector: string;
			title: string;
			path: string | null;
	  }
	| {
			id: string;
			title: string;
			type: Document["type"];
			path: string | null;
			tags: string[];
			createdAt: string | null;
			updatedAt: string | null;
	  };

type DecisionSummaryJson = {
	sourceProject?: string;
	sourceDecisionId?: string;
	id: string;
	title: string;
	status: Decision["status"];
	date: string | null;
	supersededBy: string | null;
};

type SearchResultJson =
	| { type: "task"; data: TaskSummaryJson }
	| { type: "document"; data: DocumentSummaryJson }
	| { type: "decision"; data: DecisionSummaryJson };

function nullable(value: string | undefined): string | null {
	return value ?? null;
}

function nullableDescription(value: string | undefined): string | null {
	return value === undefined || value === "" ? null : value;
}

function normalizePublicDate(value: string | undefined): string | null {
	if (!value) return null;
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

	const minutePrecision = value.match(/^(\d{4}-\d{2}-\d{2})(?:T|[ \t]+)(\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?[ \t]*Z?$/i);
	if (minutePrecision) {
		const [, date, time, seconds = "00"] = minutePrecision;
		return `${date}T${time}:${seconds}Z`;
	}

	const parsed = new Date(value);
	return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function toCompactTaskJson(task: Task): CompactTaskJson {
	const acceptanceCriteria = task.acceptanceCriteriaItems ?? [];
	return {
		id: task.id,
		title: task.title,
		status: task.status,
		archived: task.source === "archived",
		type: nullable(task.type),
		priority: nullable(task.priority),
		project: nullable(task.project),
		assignees: task.assignee ?? [],
		reporter: nullable(task.reporter),
		labels: task.labels ?? [],
		milestone: nullable(task.milestone),
		parentTaskId: nullable(task.parentTaskId),
		acceptanceCriteriaCompleted: acceptanceCriteria.filter((criterion) => criterion.checked).length,
		acceptanceCriteriaCount: acceptanceCriteria.length,
		dependencies: task.dependencies ?? [],
		references: task.references ?? [],
		modifiedFiles: task.modifiedFiles ?? [],
		ordinal: task.ordinal ?? null,
		createdAt: normalizePublicDate(task.createdDate),
		updatedAt: normalizePublicDate(task.updatedDate),
		dueDate: normalizePublicDate(task.dueDate),
	};
}

function toTaskSummaryJson(task: TaskListItem): TaskSummaryJson {
	return { ...toCompactTaskJson(task), isReady: task.isReady, needsFeedback: needsFeedback(task) };
}

function toProjectRelativePath(projectRoot: string, filePath: string | undefined): string | null {
	if (!filePath) return null;
	const projectRelative = isAbsolute(filePath) ? relative(projectRoot, filePath) : filePath;
	return projectRelative.replaceAll("\\", "/");
}

function toChecklistJson(items: Task["acceptanceCriteriaItems"]): ChecklistItemJson[] {
	return (items ?? [])
		.slice()
		.sort((a, b) => a.index - b.index)
		.map(({ index, text, checked }) => ({ index, text, checked }));
}

function toDependencyGraphJson(graph: DependencyGraph): DependencyGraphJson {
	return { root: graph.rootId, nodes: graph.nodes, edges: graph.edges };
}

function toTaskEntryJson(entry: { body: string; createdDate: string; author?: string }): TaskEntryJson {
	return { body: entry.body, createdAt: normalizePublicDate(entry.createdDate), author: nullable(entry.author) };
}

function toTaskDetailsJson(task: TaskDetail, projectRoot: string): TaskDetailsJson {
	return {
		...toTaskSummaryJson({ ...task, isReady: task.readiness.isReady }),
		path: toProjectRelativePath(projectRoot, task.filePath),
		description: nullableDescription(task.description),
		dependencyGraph: toDependencyGraphJson(task.dependencyGraph),
		readiness: task.readiness,
		documentation: task.documentation ?? [],
		subtasks: sortByTaskId(task.subtaskSummaries ?? []),
		acceptanceCriteria: toChecklistJson(task.acceptanceCriteriaItems),
		definitionOfDone: toChecklistJson(task.definitionOfDoneItems),
		implementationPlan: nullable(task.implementationPlan),
		implementationNotes: nullable(task.implementationNotes),
		comments: (task.comments ?? [])
			.slice()
			.sort((a, b) => a.index - b.index)
			.map((comment) => ({ index: comment.index, ...toTaskEntryJson(comment) })),
		questions: (task.questions ?? []).map((question) => ({
			index: question.index,
			...toTaskEntryJson(question),
			answer: question.answer ? toTaskEntryJson(question.answer) : null,
			...(task.questionDecisionLinks?.[question.index] && { decisionId: task.questionDecisionLinks[question.index] }),
		})),
		finalSummary: nullable(task.finalSummary),
	};
}

function toDocumentSummaryJson(document: Document, projectRoot: string, docsDir: string): DocumentSummaryJson {
	const path = document.path ? toProjectRelativePath(projectRoot, join(docsDir, document.path)) : null;
	if (document.kind === "file")
		return { kind: "file", id: null, selector: documentSelector(document), title: document.title, path };
	return {
		id: document.id,
		title: document.title,
		type: document.type,
		path,
		tags: document.tags ?? [],
		createdAt: normalizePublicDate(document.createdDate),
		updatedAt: normalizePublicDate(document.updatedDate),
	};
}

function toDecisionSummaryJson(decision: Decision): DecisionSummaryJson {
	return {
		id: decision.id,
		title: decision.title,
		status: decision.status,
		date: normalizePublicDate(decision.date),
		supersededBy: nullable(decision.supersededBy),
		...(decision.sourceProject && { sourceProject: decision.sourceProject }),
		...(decision.sourceDecisionId && { sourceDecisionId: decision.sourceDecisionId }),
	};
}

/** A list cut by `--skip` or `--max-count` reports how many items matched and where the next window starts. */
function cutListJson(page: ListPage<unknown> | undefined): { total?: number; nextSkip?: number | null } {
	return page?.cut ? { total: page.total, nextSkip: page.nextSkip } : {};
}

export function taskListJson(tasks: TaskListItem[], page?: ListPage<unknown>) {
	return { schemaVersion: 1, kind: "task-list" as const, tasks: tasks.map(toTaskSummaryJson), ...cutListJson(page) };
}

export function draftListJson(drafts: Task[], page?: ListPage<unknown>) {
	return {
		schemaVersion: 1,
		kind: "draft-list" as const,
		drafts: drafts.map(toCompactTaskJson),
		...cutListJson(page),
	};
}

export function taskViewJson(task: TaskDetail, projectRoot: string) {
	return {
		schemaVersion: 1,
		kind: "task-view" as const,
		task: toTaskDetailsJson(task, projectRoot),
	};
}

export function decisionViewJson(decision: Decision) {
	return {
		schemaVersion: 1,
		kind: "decision-view" as const,
		decision: {
			...toDecisionSummaryJson(decision),
			...(decision.sourceQuestion && { sourceQuestion: decision.sourceQuestion }),
			updatedAt: normalizePublicDate(decision.updatedDate),
			archived: Boolean(decision.archived),
			content: decision.rawContent,
		},
	};
}

export function decisionListJson(decisions: Decision[], page?: ListPage<unknown>) {
	return {
		schemaVersion: 1,
		kind: "decision-list" as const,
		decisions: decisions.map(toDecisionSummaryJson),
		...cutListJson(page),
	};
}

function toSearchResultJson(result: SearchResultWithReadiness, projectRoot: string, docsDir: string): SearchResultJson {
	if (result.type === "task") return { type: "task", data: toTaskSummaryJson(result.task) };
	if (result.type === "document") {
		return { type: "document", data: toDocumentSummaryJson(result.document, projectRoot, docsDir) };
	}
	return { type: "decision", data: toDecisionSummaryJson(result.decision) };
}

/** The search envelope for results the CLI already narrowed to printable ones, without tasks from other branches. */
export function searchJson(
	results: SearchResultWithReadiness[],
	projectRoot: string,
	docsDir: string,
	page?: ListPage<unknown>,
) {
	return {
		schemaVersion: 1,
		kind: "search" as const,
		results: results.map((result) => toSearchResultJson(result, projectRoot, docsDir)),
		...cutListJson(page),
	};
}

/**
 * The workspace search grouped like its text output: the workspace's own records, then each project
 * named as `workspace list --json` names it. Each result has the form `backlog search --json` gives it.
 */
export function workspaceSearchJson({ workspace, projects }: WorkspaceSearch) {
	const resultsJson = (folder: FolderMatches & { path: string }) =>
		folder.results.map((result) => toSearchResultJson(result, folder.path, folder.docsDir));
	return {
		schemaVersion: 1,
		kind: "workspace-search" as const,
		workspace:
			"error" in workspace
				? { path: workspace.path, error: workspace.error }
				: { path: workspace.path, results: resultsJson(workspace) },
		projects: projects.map((project) =>
			"error" in project
				? { id: project.id, name: project.name, path: project.path, error: project.error }
				: { id: project.id, name: project.name, path: project.path, results: resultsJson(project) },
		),
	};
}

export function formatJson(value: unknown): string {
	return `${JSON.stringify(value, null, 2)}\n`;
}

export function printJson(value: unknown): void {
	process.stdout.write(formatJson(value));
}
