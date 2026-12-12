import type { LinkedDecisionSummary, Task, TaskDecisionNotice } from "../types/index.ts";
import { buildDependencyGraph, type DependencyGraph } from "../utils/dependency-graph.ts";
import { createReadinessGraph, getTaskReadiness, type ReadinessGraph, type TaskReadiness } from "../utils/readiness.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import type { TaskDependencyRecord } from "../utils/task-record-index.ts";
import { isInitialStatus, isTerminalStatus } from "../utils/terminal-status.ts";
import type { Core } from "./backlog.ts";
import type { TaskCorpusSnapshot } from "./content-store.ts";
import { evaluateTaskGoverningDecisions } from "./record-links.ts";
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

/**
 * Load the corpus a read may see.
 *
 * Without cross-branch records this is the working copy including its archived tasks, which is what
 * every local task lookup already resolves against. With them, the working copy is still read as
 * written and the cross-branch store only contributes identities the working copy does not have:
 * the store resolves each identity to a single record, so merging the other way round would hide a
 * local ID that two files claim and quietly turn an ambiguous dependency into a resolved one.
 */
export async function loadTaskCorpus(
	core: Core,
	options: { includeCrossBranch: boolean } = { includeCrossBranch: false },
): Promise<TaskCorpus> {
	const [workingCopyTasks, archivedTasks, config] = await Promise.all([
		core.queryTasks({ includeCrossBranch: false }),
		core.filesystem.listArchivedTasks(),
		core.filesystem.loadConfig(),
	]);
	const statuses = config?.statuses;

	if (!options.includeCrossBranch) {
		return { tasks: workingCopyTasks, archivedTasks, statuses };
	}

	const storeTasks = await core.queryTasks({ includeCrossBranch: true });
	const { identityIndex } = (await core.getContentStore()).getTaskCorpusSnapshot();
	return taskCorpusFromSnapshot({
		tasks: storeTasks,
		activeTasks: workingCopyTasks,
		archivedTasks,
		config,
		identityIndex,
	});
}

/** Use the working copy first, then the other branches of this same project, as the task detail read does. */
export function taskCorpusFromSnapshot({
	tasks: storeTasks,
	activeTasks: workingCopyTasks,
	archivedTasks,
	config,
	identityIndex,
}: TaskCorpusSnapshot): TaskCorpus {
	const workingCopyIds = new Set(workingCopyTasks.map((task) => canonicalTaskId(task.id)));

	// The cross-branch store's task list excludes archived records, so an identity that only exists
	// as an archived record on some branch would otherwise read as missing here. Its identity index
	// still knows those records; add the ones the local archived corpus does not already cover.
	const localArchivedIds = new Set(archivedTasks.map((task) => canonicalTaskId(task.id)));
	const crossBranchArchived = (identityIndex?.getTasks(true) ?? []).filter(
		(task) => task.source === "archived" && !localArchivedIds.has(canonicalTaskId(task.id)),
	);

	return {
		tasks: [...workingCopyTasks, ...storeTasks.filter((task) => !workingCopyIds.has(canonicalTaskId(task.id)))],
		archivedTasks: [...archivedTasks, ...crossBranchArchived],
		statuses: config?.statuses,
		// Both merges above resolve an ID the working copy also holds to the local record, which is
		// the right answer for an identity only one file claims and a guess for one several do. The
		// index knows which is which, so the collisions travel with the corpus rather than being
		// re-derived from the records that survived the merge.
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
	dependencyGraph: DependencyGraph;
	readiness: TaskReadiness;
	capabilities: TaskCapabilities;
	questionDecisionLinks?: Record<number, string>;
	resolvedQuestions?: ResolvedTaskQuestion[];
	resolvedDecisions?: LinkedDecisionSummary[];
	decisionNotices?: TaskDecisionNotice[];
};

/**
 * Attach the derived relationships using a corpus the caller already holds.
 *
 * Readiness and the dependency graph are answered from the same corpus in the same call, so the
 * two can never describe different records of the same project.
 */
export function toTaskDetail(
	task: Task,
	corpus: TaskCorpus,
	options: { readOnly?: boolean; isDraft?: boolean } = {},
): TaskDetail {
	const capabilities = resolveTaskCapabilities(task, options);
	return {
		...task,
		dependencyGraph: buildDependencyGraph(task, corpus),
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
		(graph.isArchivedRecord(id) ? archived : blockers).push(id);
	}
	return {
		...task,
		isReady,
		isBlocked,
		flow: {
			started: !isInitialStatus(task.status, graph.statuses),
			ambiguous: graph.resolveDependency(task.id).state === "unresolved",
			blockers,
			missing: missingDependencies,
			archived,
		},
	};
}

/** Load the corpus and attach the derived relationships, for a surface that reads per detail view. */
export async function loadTaskDetail(
	core: Core,
	task: Task,
	options: { includeCrossBranch?: boolean; isDraft?: boolean } = {},
): Promise<TaskDetail> {
	const detail = toTaskDetail(
		task,
		await loadTaskCorpus(core, { includeCrossBranch: Boolean(options.includeCrossBranch) }),
		{
			isDraft: options.isDraft,
		},
	);
	const hasLinkedQuestions = task.questions?.some((q) => q.decisionId) ?? false;
	const hasGoverningDecisions = (task.decisions?.length ?? 0) > 0;
	if (!hasLinkedQuestions && !hasGoverningDecisions) return detail;

	const [active, archived] = await Promise.all([
		core.filesystem.listDecisions(),
		core.filesystem.listArchivedDecisions(),
	]);
	if (task.questions?.length) {
		const resolvedQuestions = resolveTaskQuestions(task, active, archived, detail.capabilities);
		detail.resolvedQuestions = resolvedQuestions;
		const links: Record<number, string> = {};
		for (const resolved of resolvedQuestions) {
			if (resolved.status === "promoted" && resolved.linkedDecision) {
				links[resolved.index] = resolved.linkedDecision.id;
			}
		}
		detail.questionDecisionLinks = links;
	}
	if (hasGoverningDecisions) {
		const evaluated = evaluateTaskGoverningDecisions(task, active, archived);
		detail.resolvedDecisions = evaluated.resolvedDecisions;
		if (evaluated.decisionNotices.length > 0) {
			detail.decisionNotices = evaluated.decisionNotices;
		}
	}
	return detail;
}

/**
 * Load the corpus and attach readiness to a list, for a surface that renders or filters it.
 *
 * Readiness needs the archived corpus to resolve a dependency that has left the board, which
 * a plain list read does not load. Call this only where the verdict is rendered or filtered on, so
 * output that never mentions readiness keeps reading exactly what it reads today.
 */
export async function loadTaskListItems(
	core: Core,
	tasks: readonly Task[],
	options: { includeCrossBranch: boolean } = { includeCrossBranch: false },
): Promise<TaskListItem[]> {
	return withReadiness(tasks, await loadTaskCorpus(core, options));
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
