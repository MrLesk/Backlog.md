import { taskAcceptanceCriteria, taskWithDetails } from "../markdown/task-body.ts";
import type {
	Decision,
	DecisionSearchResult,
	DocumentSearchResult,
	LinkedDecisionSummary,
	LinkedDocumentSummary,
	SearchResult,
	Task,
	TaskDecisionNotice,
	TaskSearchResult,
} from "../types/index.ts";
import { questionOwner } from "../utils/decision-source-question.ts";
import { buildDependencyGraph, type DependencyGraph } from "../utils/dependency-graph.ts";
import { isDraftId } from "../utils/prefix-config.ts";
import { createReadinessGraph, getTaskReadiness, type ReadinessGraph, type TaskReadiness } from "../utils/readiness.ts";
import { projectReference, splitProjectReference } from "../utils/record-reference.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import type { TaskDependencyRecord } from "../utils/task-record-index.ts";
import { isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import type { Core } from "./backlog.ts";
import type { Library } from "./content-reader.ts";
import type { TaskCorpusSnapshot } from "./content-store.ts";
import { type MilestoneRef, resolveMilestoneId } from "./milestone-lifecycle.ts";
import { evaluateTaskGoverningDecisions, resolveTaskDocuments } from "./record-links.ts";
import { taskRevision } from "./task-fields.ts";
import {
	type ResolvedTaskQuestion,
	resolveTaskCapabilities,
	resolveTaskQuestions,
	type TaskCapabilities,
} from "./task-lifecycle.ts";

/**
 * The records a read is allowed to resolve relationships against, loaded once and shared by every
 * question asked about them. Readiness and the dependency graph both take this, so they can never
 * end up looking at different corpora.
 */
export interface TaskCorpus {
	tasks: Task[];
	archivedTasks: TaskDependencyRecord[];
	statuses: readonly string[] | undefined;
	/**
	 * Identities the store knows more than one file claims. Reads fail closed on these whatever the
	 * merge below kept, so a collision is never answered with whichever record happened to survive.
	 */
	ambiguousIds?: ReadonlySet<string>;
}

/** Keep the same generation when a caller has already selected a row. */
export async function loadTaskCorpus(
	core: Core,
	options: { includeCrossBranch?: boolean; refreshCrossBranch?: boolean } = {},
): Promise<TaskCorpus> {
	return taskCorpusFromSnapshot(await core.readTaskSnapshot(options));
}

export function taskCorpusFromSnapshot({
	tasks,
	archivedTasks,
	config,
	identityIndex,
}: TaskCorpusSnapshot): TaskCorpus {
	return {
		tasks,
		archivedTasks: identityIndex?.getTasks(true).filter((task) => task.source === "archived") ?? archivedTasks,
		statuses: config?.statuses,
		ambiguousIds: identityIndex?.getContestedIds(),
	};
}

/** Only open tasks carry Flow data. Resolve edges before filtering, while the archive and collisions are known. */
export type TaskListItem = Task & {
	isReady: boolean;
	isBlocked: boolean;
	flow?: {
		started: boolean;
		ambiguous: boolean;
		blockers: string[];
		missing: string[];
		archived: string[];
	};
};

/**
 * A task as a detail read returns it: the stored record plus the relationships derived from the
 * corpus around it. The derived fields exist only in the read; they are never written back to the
 * Markdown record, and edit confirmations and other non-detail output return plain `Task`s so they
 * cannot pick them up by accident.
 *
 * Surfaces receive this already built and only render it. A function that returns a `TaskDetail`
 * cannot forget to populate the fields, which is why they are required here rather than optional
 * on `Task`.
 */
export type TaskDetail = Task & {
	/**
	 * The revision of the task as it is shown, see `taskRevision`. A person or an agent that read this version passes it
	 * to an edit. The edit is refused when the shown task has another revision by then.
	 */
	revision: string;
	dependencyGraph: DependencyGraph;
	readiness: TaskReadiness;
	capabilities: TaskCapabilities;
	questionDecisionLinks?: Record<number, string>;
	resolvedQuestions?: ResolvedTaskQuestion[];
	resolvedDocuments?: LinkedDocumentSummary[];
	resolvedDecisions?: LinkedDecisionSummary[];
	decisionNotices?: TaskDecisionNotice[];
	/** The milestone file that `milestone` names, active or archived. Absent when no milestone file matches. */
	resolvedMilestone?: MilestoneRef;
};

/**
 * Attach the derived relationships using a corpus the caller already holds. The result has no `revision`:
 * `loadTaskDetail` adds it for readers that can send it back with an edit.
 *
 * Readiness and the dependency graph are answered from the same corpus in the same call, so the
 * two can never describe different records of the same project.
 */
export function toTaskDetail(
	task: Task,
	corpus: TaskCorpus,
	options: {
		readOnly?: boolean;
		isDraft?: boolean;
		milestones?: MilestoneRef[];
		archivedMilestones?: MilestoneRef[];
	} = {},
): Omit<TaskDetail, "revision"> {
	const capabilities = resolveTaskCapabilities(task, options);
	const milestone =
		task.milestone && resolveTaskMilestone(task.milestone, options.milestones ?? [], options.archivedMilestones ?? []);
	return {
		...(milestone && { resolvedMilestone: milestone }),
		...taskWithDetails(task),
		dependencyGraph: buildDependencyGraph(task, { ...corpus, checkoutOnly: !task.fieldSources?.content }),
		readiness: getTaskReadiness(task, createReadinessGraph(corpus)),
		capabilities,
		...(task.questions?.length ? { resolvedQuestions: resolveTaskQuestions(task, [], [], capabilities) } : {}),
	};
}

/**
 * Attach readiness to a whole list in one pass over the corpus.
 *
 * The index is built once and every task answers from it, so a list interface never resolves
 * dependencies per row. The corpus is the whole project, never the list: `--status` and
 * `--assignee` narrow what is displayed, and readiness must still see the dependencies they hid.
 */
export function withReadiness(tasks: readonly Task[], corpus: TaskCorpus): TaskListItem[] {
	const graph = createReadinessGraph(corpus);
	return tasks.map((task) => toTaskListItem(task, graph));
}

export function toTaskListItem(task: Task, graph: ReadinessGraph): TaskListItem {
	const { isReady, isBlocked, blockingDependencies, missingDependencies } = getTaskReadiness(task, graph);
	if (isTerminalStatus(task.status, graph.statuses) || graph.isArchivedRecord(task.id))
		return { ...task, isReady, isBlocked };

	const blockers: string[] = [];
	const archived: string[] = [];
	for (const id of new Set(blockingDependencies)) {
		(graph.isArchivedRecord(id, task) ? archived : blockers).push(id);
	}
	return {
		...task,
		isReady,
		isBlocked,
		flow: {
			started: !isInitialStatus(task.status, graph.statuses),
			ambiguous: graph.isAmbiguous(task.id),
			blockers,
			missing: missingDependencies,
			archived,
		},
	};
}

/** Local IDs can repeat in every checkout. Only read an outside project if the task names it explicitly. */
async function linkedProjects(core: Core, task: Task): Promise<Library> {
	const documentProjects = new Set((task.documentation ?? []).map((ref) => splitProjectReference(ref).project));
	const decisionReferences = [
		...(task.decisions ?? []),
		...(task.questions ?? []).map((question) => question.decisionId ?? ""),
	];
	const decisionProjects = new Set(decisionReferences.map((ref) => splitProjectReference(ref).project));
	const projects = new Set([...documentProjects, ...decisionProjects].filter((project) => project !== undefined));
	const records: Library = { documents: [], decisions: [] };
	if (!projects.size || task.fieldSources?.content) return records;
	const scope = await core.recordWorkspace();
	if (!scope) return records;
	for (const project of projects) {
		const owner = scope.byLinkName(project)?.open();
		if (!owner) continue;
		const [docs, active, archived] = await Promise.all([
			documentProjects.has(project) ? owner.fs.listStoredDocuments() : [],
			decisionProjects.has(project) ? owner.fs.listDecisions() : [],
			decisionProjects.has(project) ? owner.fs.listArchivedDecisions() : [],
		]);
		for (const doc of docs) {
			if (doc.kind !== "file" && !doc.excludedFromBacklog)
				records.documents.push({ ...doc, id: projectReference(project, doc.id) });
		}
		for (const decision of [...active, ...archived]) {
			records.decisions.push({
				...decision,
				id: projectReference(project, decision.id),
				supersededBy: decision.supersededBy && projectReference(project, decision.supersededBy),
				sourceQuestion:
					scope.byLinkName(questionOwner(decision)) === scope.current ? decision.sourceQuestion : undefined,
			});
		}
	}
	return records;
}

/**
 * The milestone file a task's stored milestone value names. The value is normally the ID, but older
 * files may hold a title, so it is matched with the same rule that turns `-m` input into the stored ID.
 * Undefined when no active or archived milestone file matches.
 */
function resolveTaskMilestone(
	milestone: string,
	active: MilestoneRef[],
	archived: MilestoneRef[],
): MilestoneRef | undefined {
	const id = resolveMilestoneId(milestone, active, archived);
	const record = [...active, ...archived].find((candidate) => candidate.id === id);
	return record && { id: record.id, title: record.title };
}

/** Local drafts can block a task. They are absent from board rows, and their saved
 * status can be the status they will resume on promotion, even Done. */
async function includeDraftDependencies(core: Core, task: Task, corpus: TaskCorpus): Promise<TaskCorpus> {
	const ids = new Set(task.dependencies.filter(isDraftId).map((id) => canonicalTaskId(id)));
	if (!ids.size) return corpus;
	const tasks = [...corpus.tasks];
	const ambiguousIds = new Set(corpus.ambiguousIds);
	for (const id of ids) {
		const draft = await core.readDraftDependency(id);
		if (draft === "ambiguous") ambiguousIds.add(id);
		else if (draft) tasks.push(draft);
	}
	return { ...corpus, tasks, ambiguousIds };
}

/** Load the corpus and attach the derived relationships, for a surface that reads per detail view. */
export async function loadTaskDetail(
	core: Core,
	task: Task,
	options: { includeCrossBranch?: boolean; isDraft?: boolean } = {},
): Promise<TaskDetail> {
	const source = task.fieldSources?.content;
	const hasDocuments = Boolean(task.documentation?.length);
	const hasDecisions = Boolean(task.decisions?.length || task.questions?.some((q) => q.decisionId));
	const related = source
		? await core.readRelatedRecords(source, { documents: hasDocuments, decisions: hasDecisions })
		: undefined;
	const corpus = related
		? { tasks: related.tasks, archivedTasks: related.archivedTasks, statuses: (await core.fs.loadConfig())?.statuses }
		: await loadTaskCorpus(core, { includeCrossBranch: options.includeCrossBranch, refreshCrossBranch: false });
	const [milestones, archivedMilestones] = task.milestone
		? await Promise.all([core.fs.listMilestones(), core.fs.listArchivedMilestones()])
		: [[], []];
	const dependencies = source ? corpus : await includeDraftDependencies(core, task, corpus);
	const detail: TaskDetail = {
		...toTaskDetail(task, dependencies, { isDraft: options.isDraft, milestones, archivedMilestones }),
		revision: taskRevision(task),
	};
	const linked = await linkedProjects(core, task);
	if (hasDocuments) {
		const documents = related?.documents ?? [
			...(await core.fs.listDocuments()),
			...(await core.fs.listArchivedDocuments()),
		];
		detail.resolvedDocuments = resolveTaskDocuments(core, task, [...documents, ...linked.documents]);
	}
	if (!hasDecisions) return detail;

	const [active, archived] = related
		? [related.decisions.filter((item) => !item.archived), related.decisions.filter((item) => item.archived)]
		: await Promise.all([core.filesystem.listDecisions(), core.filesystem.listArchivedDecisions()]);
	for (const decision of linked.decisions) (decision.archived ? archived : active).push(decision);
	return { ...detail, ...resolveTaskDecisionLinks(task, detail.capabilities, active, archived) };
}

type TaskDecisionLinks = Pick<
	TaskDetail,
	"questionDecisionLinks" | "resolvedQuestions" | "resolvedDecisions" | "decisionNotices"
>;

export function resolveTaskDecisionLinks(
	task: Task,
	capabilities: TaskCapabilities,
	active: Decision[],
	archived: Decision[],
): TaskDecisionLinks {
	const links: TaskDecisionLinks = {};
	if (task.questions?.length) {
		const resolvedQuestions = resolveTaskQuestions(task, active, archived, capabilities);
		links.resolvedQuestions = resolvedQuestions;
		const byQuestion: Record<number, string> = {};
		for (const resolved of resolvedQuestions) {
			if (resolved.status === "promoted" && resolved.linkedDecision) {
				byQuestion[resolved.index] = resolved.linkedDecision.id;
			}
		}
		links.questionDecisionLinks = byQuestion;
	}
	if (task.decisions?.length) {
		const evaluated = evaluateTaskGoverningDecisions(task, active, archived);
		links.resolvedDecisions = evaluated.resolvedDecisions;
		if (evaluated.decisionNotices.length > 0) {
			links.decisionNotices = evaluated.decisionNotices;
		}
	}
	return links;
}

/**
 * Load the corpus and attach readiness to a list, for a surface that renders or filters it.
 *
 * Readiness needs the archived corpus to resolve a dependency that has left the board, which
 * a plain list read does not load. Call this only where the verdict is rendered or filtered on, or
 * after a read that already loaded that corpus, such as a search, so output that never mentions
 * readiness keeps reading exactly what it reads today.
 */
export async function loadTaskListItems(
	core: Core,
	tasks: readonly Task[],
	options: { includeCrossBranch?: boolean } = {},
): Promise<TaskListItem[]> {
	return withReadiness(tasks, await loadTaskCorpus(core, { ...options, refreshCrossBranch: false }));
}

/**
 * A search result whose task carries its readiness verdict, as `search --json` needs it.
 *
 * The verdict travels on the record inside each result rather than being looked up by ID: two files
 * can claim one ID with different dependencies, and each claimant has to keep its own answer.
 */
export type SearchListItem =
	| DocumentSearchResult
	| DecisionSearchResult
	| (Omit<TaskSearchResult, "task"> & {
			task: TaskListItem;
	  });

/**
 * Gives task results the same readiness verdict `task list --json` publishes, derived in one pass
 * over the corpus for the results being printed. The projected rows are consumed in result order
 * rather than looked up by ID, so two files claiming one ID keep the verdict derived for their own
 * record instead of inheriting the other claimant's. Results that hold no task read no corpus:
 * there is nothing for a verdict to describe.
 */
export async function loadSearchListItems(core: Core, results: readonly SearchResult[]): Promise<SearchListItem[]> {
	const searchedTasks = results.flatMap((result) => (result.type === "task" ? [result.task] : []));
	const projectedTaskRows = (searchedTasks.length > 0 ? await loadTaskListItems(core, searchedTasks) : [])[
		Symbol.iterator
	]();
	const projectedResults: SearchListItem[] = [];
	for (const result of results) {
		if (result.type !== "task") {
			projectedResults.push(result);
			continue;
		}
		const projected = projectedTaskRows.next();
		// One row per task result, in order, so this never runs out.
		if (projected.done) break;
		projectedResults.push({ ...result, task: projected.value });
	}
	return projectedResults;
}

/**
 * The dependency graph of whatever a renderer was handed. A plain `Task` simply has none, which is
 * what keeps edit confirmations and other non-detail output the size they already are.
 */
export function taskDependencyGraph(task: Task | TaskDetail | null | undefined): DependencyGraph | undefined {
	return (task as Partial<TaskDetail> | null | undefined)?.dependencyGraph;
}

/** The readiness of whatever a renderer was handed, on the same terms as the dependency graph. */
export function taskReadiness(task: Task | TaskDetail | null | undefined): TaskReadiness | undefined {
	return (task as Partial<TaskDetail> | null | undefined)?.readiness;
}

/**
 * All list surfaces use the same progress counts. Tasks without criteria have no progress indicator.
 */
export function getAcceptanceCriteriaProgressCounts(
	task: Pick<Task, "acceptanceCriteriaItems" | "rowSummary" | "rawContent" | "bodyDeferred">,
): { checked: number; total: number } | null {
	if (task.rowSummary) return task.rowSummary.acceptance;
	const criteria = taskAcceptanceCriteria(task);
	if (criteria.length === 0) return null;

	return {
		checked: criteria.reduce((total, criterion) => total + Number(criterion.checked), 0),
		total: criteria.length,
	};
}
