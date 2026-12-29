import { isAbsolute, join, relative } from "node:path";
import type { ConfigGetKey, ConfigReadValues } from "../core/config-schema.ts";
import type { ArchivedMilestoneRow, LinkedMilestoneRow, MilestoneRow } from "../core/milestone-progress.ts";
import type { RankedTaskGroup, StatisticsSection, StatisticsSnapshot } from "../core/statistics.ts";
import {
	getAcceptanceCriteriaProgressCounts,
	type SearchListItem,
	type TaskDetail,
	type TaskListItem,
} from "../core/task-detail.ts";
import type {
	ChecklistItemNumbers,
	Decision,
	DecisionDetail,
	DecisionSearchResult,
	Document,
	DocumentDetail,
	DocumentSearchResult,
	LinkedDecisionSummary,
	LinkedDocumentSummary,
	Task,
	TaskDecisionNotice,
	WorkflowHistoryEntry,
} from "../types/index.ts";
import type { DependencyGraph } from "../utils/dependency-graph.ts";
import { documentSelector } from "../utils/document-id.ts";
import type { ListPage } from "../utils/list-window.ts";
import type { TaskReadiness } from "../utils/readiness.ts";
import { openQuestionCount } from "../utils/task-questions.ts";
import { sortByTaskId } from "../utils/task-sorting.ts";

/**
 * The `schemaVersion` every `--json` output prints. Removing, renaming or retyping a documented field, or
 * changing what it means, needs a new version; CLI-INSTRUCTIONS.md lists what changed since version 1.
 */
export const JSON_SCHEMA_VERSION = 3;

/** Fields shared by draft and task list entries. Only tasks carry readiness and feedback fields. */
type CompactTaskJson = {
	id: string;
	title: string;
	status: string;
	/** True for a task in the archive, which is read-only; false for a task on the board. */
	archived: boolean;
	type: string | null;
	priority: string | null;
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
	isBlocked: boolean;
	needsFeedback: boolean;
	openQuestionCount: number;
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

type ChecklistItemNumbersJson = { ac: number[]; dod: number[] };

type WorkflowHistoryEntryJson = {
	author: string | null;
	at: string;
	from: string | null;
	status: string | null;
	checked: ChecklistItemNumbersJson;
	unchecked: ChecklistItemNumbersJson;
};

/** The normalized dependency context: an explicit root, every reached node, and directed edges. */
type DependencyGraphJson = {
	root: string;
	nodes: DependencyGraph["nodes"];
	edges: DependencyGraph["edges"];
};

type TaskDetailsJson = TaskSummaryJson & {
	revision: string;
	path: string | null;
	description: string | null;
	/**
	 * Derived from the whole visible corpus at read time. `dependencies` above it stays the task's
	 * own list of direct dependency IDs, unchanged.
	 */
	dependencyGraph: DependencyGraphJson;
	/** Explains the top-level `isReady` and `isBlocked` values. */
	readiness: TaskReadiness;
	documentation: string[];
	decisions: string[];
	resolvedDocuments?: LinkedDocumentSummary[];
	resolvedDecisions: LinkedDecisionSummary[];
	decisionNotices: TaskDecisionNotice[];
	subtasks: Array<{ id: string; title: string }>;
	acceptanceCriteria: ChecklistItemJson[];
	definitionOfDone: ChecklistItemJson[];
	implementationPlan: string | null;
	implementationNotes: string | null;
	comments: Array<TaskEntryJson & { index: number }>;
	questions: Array<
		TaskEntryJson & {
			index: number;
			answers: Array<TaskEntryJson & { index: number }>;
			decisionId?: string;
			decisionAnswer?: number;
		}
	>;
	finalSummary: string | null;
	workflowHistory: WorkflowHistoryEntryJson[];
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
			sourceProject?: string;
			sourceDocumentId?: string;
			archived?: boolean;
			id: string;
			title: string;
			path: string | null;
			labels: string[];
			createdAt: string | null;
			updatedAt: string | null;
	  };

export type DecisionSummaryJson = {
	sourceProject?: string;
	sourceDecisionId?: string;
	archived?: boolean;
	id: string;
	title: string;
	status: Decision["status"];
	date: string | null;
	supersededBy: string | null;
};

type MilestoneMetadataJson = { id: string; title: string; dueDate: string | null };
/** A link that cannot be followed has only the ID and the reason. */
type LinkedMilestoneJson = WorkspaceProjectJson &
	((MilestoneSummaryJson & { archived: boolean }) | { id: string; error: string });
type MilestoneSummaryJson = MilestoneMetadataJson & {
	total: number;
	doneCount: number;
	progress: number;
	isCompleted: boolean;
	/** Only for a workspace milestone that is linked to milestones of projects. */
	linkedMilestones?: LinkedMilestoneJson[];
};

type SearchResultJson =
	| { type: "task"; data: TaskSummaryJson }
	| { type: "document"; data: DocumentSummaryJson }
	| { type: "decision"; data: DecisionSummaryJson };

type DocumentSearchResultJson = { score: number | null; document: DocumentSummaryJson };

type DecisionSearchResultJson = { score: number | null; decision: DecisionSummaryJson };

/** Names the workspace project an entry belongs to. Only lists printed across a workspace carry it. */
type WorkspaceProjectJson = { project: string; treePath: string; projectName: string };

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

export function toCompactTaskJson(task: Task): CompactTaskJson {
	const progress = getAcceptanceCriteriaProgressCounts(task);
	return {
		id: task.id,
		title: task.title,
		status: task.status,
		archived: task.source === "archived",
		type: nullable(task.type),
		priority: nullable(task.priority),
		assignees: task.assignee ?? [],
		reporter: nullable(task.reporter),
		labels: task.labels ?? [],
		milestone: nullable(task.milestone),
		parentTaskId: nullable(task.parentTaskId),
		acceptanceCriteriaCompleted: progress?.checked ?? 0,
		acceptanceCriteriaCount: progress?.total ?? 0,
		dependencies: task.dependencies ?? [],
		references: task.references ?? [],
		modifiedFiles: task.modifiedFiles ?? [],
		ordinal: task.ordinal ?? null,
		createdAt: normalizePublicDate(task.createdDate),
		updatedAt: normalizePublicDate(task.updatedDate),
		dueDate: normalizePublicDate(task.dueDate),
	};
}

export function toTaskSummaryJson(task: TaskListItem): TaskSummaryJson {
	const unanswered = openQuestionCount(task);
	return {
		...toCompactTaskJson(task),
		isReady: task.isReady,
		isBlocked: task.isBlocked,
		needsFeedback: unanswered > 0,
		openQuestionCount: unanswered,
	};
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

function toItemNumbersJson(numbers: ChecklistItemNumbers | undefined): ChecklistItemNumbersJson {
	return { ac: numbers?.ac ?? [], dod: numbers?.dod ?? [] };
}

function toWorkflowHistoryEntryJson(entry: WorkflowHistoryEntry): WorkflowHistoryEntryJson {
	return {
		at: entry.at,
		author: nullable(entry.author),
		from: nullable(entry.from),
		status: nullable(entry.status),
		checked: toItemNumbersJson(entry.checked),
		unchecked: toItemNumbersJson(entry.unchecked),
	};
}

function toTaskDetailsJson(task: TaskDetail, projectRoot: string): TaskDetailsJson {
	return {
		...toTaskSummaryJson({ ...task, isReady: task.readiness.isReady, isBlocked: task.readiness.isBlocked }),
		revision: task.revision,
		path: toProjectRelativePath(projectRoot, task.filePath),
		description: nullableDescription(task.description),
		dependencyGraph: toDependencyGraphJson(task.dependencyGraph),
		readiness: task.readiness,
		documentation: task.documentation ?? [],
		...(task.resolvedDocuments?.length && { resolvedDocuments: task.resolvedDocuments }),
		decisions: task.decisions ?? [],
		resolvedDecisions: task.resolvedDecisions ?? [],
		decisionNotices: task.decisionNotices ?? [],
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
			answers: question.answers.map((answer, i) => ({ index: i + 1, ...toTaskEntryJson(answer) })),
			...(task.questionDecisionLinks?.[question.index] && {
				decisionId: task.questionDecisionLinks[question.index],
				decisionAnswer: question.decisionAnswer,
			}),
		})),
		finalSummary: nullable(task.finalSummary),
		workflowHistory: (task.workflowHistory ?? []).map(toWorkflowHistoryEntryJson),
	};
}

export function toDocumentSummaryJson(document: Document, projectRoot: string, docsDir: string): DocumentSummaryJson {
	const path = document.path ? toProjectRelativePath(projectRoot, join(docsDir, document.path)) : null;
	if (document.kind === "file")
		return { kind: "file", id: null, selector: documentSelector(document), title: document.title, path };
	return {
		id: document.id,
		title: document.title,
		path,
		labels: document.labels ?? [],
		createdAt: normalizePublicDate(document.createdDate),
		updatedAt: normalizePublicDate(document.updatedDate),
		...(document.archived && { archived: true }),
		...(document.sourceProject && { sourceProject: document.sourceProject }),
		...(document.sourceDocumentId && { sourceDocumentId: document.sourceDocumentId }),
	};
}

export function toDecisionSummaryJson(decision: Decision): DecisionSummaryJson {
	return {
		id: decision.id,
		title: decision.title,
		status: decision.status,
		date: normalizePublicDate(decision.date),
		supersededBy: nullable(decision.supersededBy),
		...(decision.archived && { archived: true }),
		...(decision.sourceProject && { sourceProject: decision.sourceProject }),
		...(decision.sourceDecisionId && { sourceDecisionId: decision.sourceDecisionId }),
	};
}

export function toDocumentSearchResultJson(
	result: DocumentSearchResult,
	projectRoot: string,
	docsDir: string,
): DocumentSearchResultJson {
	return { score: result.score, document: toDocumentSummaryJson(result.document, projectRoot, docsDir) };
}

export function toDecisionSearchResultJson(result: DecisionSearchResult): DecisionSearchResultJson {
	return { score: result.score, decision: toDecisionSummaryJson(result.decision) };
}

export function toSearchResultJson(result: SearchListItem, projectRoot: string, docsDir: string): SearchResultJson {
	if (result.type === "task") return { type: "task", data: toTaskSummaryJson(result.task) };
	if (result.type === "document") {
		return { type: "document", data: toDocumentSummaryJson(result.document, projectRoot, docsDir) };
	}
	return { type: "decision", data: toDecisionSummaryJson(result.decision) };
}

function toLinkedMilestoneJson(link: LinkedMilestoneRow): LinkedMilestoneJson {
	if ("error" in link) return toWorkspaceEntryJson(link, { id: link.id, error: link.error });
	return toWorkspaceEntryJson(link, { ...toMilestoneSummaryJson(link), archived: link.archived });
}

/** A milestone in `milestone list --archived`. */
export function toMilestoneMetadataJson({ id, title, dueDate }: ArchivedMilestoneRow): MilestoneMetadataJson {
	return { id, title, dueDate: dueDate ?? null };
}

export function toMilestoneSummaryJson(milestone: MilestoneRow): MilestoneSummaryJson {
	const { total, doneCount, progress, isCompleted, linkedMilestones } = milestone;
	const summary = { ...toMilestoneMetadataJson(milestone), total, doneCount, progress, isCompleted };
	if (linkedMilestones.length === 0) return summary;
	return { ...summary, linkedMilestones: linkedMilestones.map(toLinkedMilestoneJson) };
}

/** A project's list entry with its workspace project in front, for a list printed across a workspace. */
export function toWorkspaceEntryJson<ProjectEntry extends object>(
	scope: { subproject: string; treePath: string; projectName: string },
	entry: ProjectEntry,
): WorkspaceProjectJson & ProjectEntry {
	return { project: scope.subproject, treePath: scope.treePath, projectName: scope.projectName, ...entry };
}

export function configValueJson(key: ConfigGetKey, value: ConfigReadValues[ConfigGetKey]) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "config-value" as const, key, value };
}

export function configListJson(config: ConfigReadValues) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "config-list" as const, config };
}

/*
 * List and search envelopes, one per command. A command prints the same envelope in a project and
 * across a workspace; only its entries differ. Each signature names the entry a project prints. A
 * command run across a workspace passes that same entry with `project`, `treePath` and
 * `projectName` in front, built by `toWorkspaceEntryJson`. The compiler does not check this rule;
 * src/test/workspace-list.test.ts does. `page` is the window the entries were taken from.
 */

/** A list cut by `--skip` or `--max-count` reports how many items matched and where the next window starts. */
function cutListJson(page: ListPage<unknown>): { total?: number; nextSkip?: number | null } {
	return page.cut ? { total: page.total, nextSkip: page.nextSkip } : {};
}

export function taskListJson(tasks: TaskSummaryJson[], page: ListPage<unknown>) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "task-list" as const, tasks, ...cutListJson(page) };
}

export function draftListJson(drafts: CompactTaskJson[], page: ListPage<unknown>) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "draft-list" as const, drafts, ...cutListJson(page) };
}

export function milestoneListJson(
	milestones: MilestoneSummaryJson[] | MilestoneMetadataJson[],
	page: ListPage<unknown>,
) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "milestone-list" as const, milestones, ...cutListJson(page) };
}

export function searchJson(results: SearchResultJson[], page: ListPage<unknown>) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "search" as const, results, ...cutListJson(page) };
}

export function documentListJson(documents: DocumentSummaryJson[], page: ListPage<unknown>) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "document-list" as const, documents, ...cutListJson(page) };
}

export function documentSearchJson(results: DocumentSearchResultJson[], page: ListPage<unknown>) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "document-search" as const, results, ...cutListJson(page) };
}

export function decisionListJson(decisions: DecisionSummaryJson[], page: ListPage<unknown>) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "decision-list" as const, decisions, ...cutListJson(page) };
}

export function decisionSearchJson(results: DecisionSearchResultJson[], page: ListPage<unknown>) {
	return { schemaVersion: JSON_SCHEMA_VERSION, kind: "decision-search" as const, results, ...cutListJson(page) };
}

export function taskViewJson(task: TaskDetail, projectRoot: string) {
	return {
		schemaVersion: JSON_SCHEMA_VERSION,
		kind: "task-view" as const,
		task: toTaskDetailsJson(task, projectRoot),
	};
}

export function decisionViewJson(input: Decision | DecisionDetail) {
	const isDetail = "capabilities" in input && "decision" in input;
	const decision = isDetail ? input.decision : input;
	const detailFields = isDetail
		? {
				capabilities: input.capabilities,
				lineage: input.lineage,
				referencedBy: input.referencedBy,
			}
		: {};
	return {
		schemaVersion: JSON_SCHEMA_VERSION,
		kind: "decision-view" as const,
		decision: {
			...toDecisionSummaryJson(decision),
			revision: decision.revision,
			...(decision.sourceQuestion && { sourceQuestion: decision.sourceQuestion }),
			updatedAt: normalizePublicDate(decision.updatedDate),
			archived: Boolean(decision.archived),
			content: decision.rawContent,
			...detailFields,
		},
	};
}

export function documentViewJson(detail: DocumentDetail, projectRoot: string, docsDir: string) {
	return {
		schemaVersion: JSON_SCHEMA_VERSION,
		kind: "document-view" as const,
		document: {
			...toDocumentSummaryJson(detail.document, projectRoot, docsDir),
			revision: detail.document.revision,
			archived: Boolean(detail.document.archived),
			content: detail.document.rawContent,
			capabilities: detail.capabilities,
			referencedBy: detail.referencedBy,
		},
	};
}

export interface StatisticsJsonOptions {
	sections?: readonly StatisticsSection[] | null;
	maxCount?: number;
	skip?: number;
}

function sliceStatisticsArray<T>(items: readonly T[], skip: number, maxCount?: number): T[] {
	const end = maxCount === undefined ? items.length : Math.min(items.length, skip + maxCount);
	return items.slice(skip, end);
}

function sliceRankedGroup<T>(group: RankedTaskGroup<T>, skip: number, maxCount?: number): RankedTaskGroup<T> {
	return {
		total: group.total,
		items: sliceStatisticsArray(group.items, skip, maxCount),
	};
}

export function statisticsJson(snapshot: StatisticsSnapshot, options?: StatisticsJsonOptions) {
	const skip = options?.skip ?? 0;
	const maxCount = options?.maxCount;
	const hasSlice = skip > 0 || maxCount !== undefined;
	const selectedSections = options?.sections && options.sections.length > 0 ? new Set(options.sections) : null;
	const includeSection = (section: StatisticsSection): boolean =>
		selectedSections === null || selectedSections.has(section);

	const waiting = hasSlice
		? {
				...snapshot.waiting,
				questions: sliceStatisticsArray(snapshot.waiting.questions, skip, maxCount),
				decisions: sliceStatisticsArray(snapshot.waiting.decisions, skip, maxCount),
				drafts: sliceStatisticsArray(snapshot.waiting.drafts, skip, maxCount),
			}
		: snapshot.waiting;

	const bottlenecks = hasSlice
		? {
				...snapshot.bottlenecks,
				unblockers: sliceRankedGroup(snapshot.bottlenecks.unblockers, skip, maxCount),
				blockedTasks: sliceRankedGroup(snapshot.bottlenecks.blockedTasks, skip, maxCount),
				stalledWipTasks: sliceRankedGroup(snapshot.bottlenecks.stalledWipTasks, skip, maxCount),
				staleBacklogTasks: sliceRankedGroup(snapshot.bottlenecks.staleBacklogTasks, skip, maxCount),
				overdueTasks: sliceRankedGroup(snapshot.bottlenecks.overdueTasks, skip, maxCount),
				dueSoonTasks: sliceRankedGroup(snapshot.bottlenecks.dueSoonTasks, skip, maxCount),
			}
		: snapshot.bottlenecks;

	const rigor = hasSlice
		? {
				...snapshot.rigor,
				unplannedInProgressTasks: sliceRankedGroup(snapshot.rigor.unplannedInProgressTasks, skip, maxCount),
				readyToCloseParents: sliceStatisticsArray(snapshot.rigor.readyToCloseParents, skip, maxCount),
				collisionPairs: sliceStatisticsArray(snapshot.rigor.collisionPairs, skip, maxCount),
				predictedCollisions: sliceStatisticsArray(snapshot.rigor.predictedCollisions, skip, maxCount),
				activeCollisions: sliceStatisticsArray(snapshot.rigor.activeCollisions, skip, maxCount),
				codeHotspots: sliceStatisticsArray(snapshot.rigor.codeHotspots, skip, maxCount),
			}
		: snapshot.rigor;

	const portfolio = snapshot.portfolio
		? hasSlice
			? {
					...snapshot.portfolio,
					// openTasksByProject stays whole: its entries must keep adding up to the open count of the summary.
					nodes: sliceStatisticsArray(snapshot.portfolio.nodes, skip, maxCount),
				}
			: snapshot.portfolio
		: undefined;

	return {
		schemaVersion: JSON_SCHEMA_VERSION,
		kind: "statistics" as const,
		scope: snapshot.scope,
		...(includeSection("summary") ? { summary: snapshot.summary } : {}),
		...(includeSection("actions") ? { waiting } : {}),
		...(includeSection("flow") ? { trends: snapshot.trends, timings: snapshot.timings } : {}),
		...(includeSection("actions") ? { bottlenecks } : {}),
		...(includeSection("flow") ? { distributions: snapshot.distributions, delivery: snapshot.delivery } : {}),
		...(includeSection("actions") || includeSection("flow") ? { rigor } : {}),
		...(includeSection("summary") ? { records: snapshot.records } : {}),
		...(includeSection("portfolio") && portfolio ? { portfolio } : {}),
	};
}

export function formatJson(value: unknown): string {
	return `${JSON.stringify(value, null, 2)}\n`;
}

export function printJson(value: unknown): void {
	process.stdout.write(formatJson(value));
}
