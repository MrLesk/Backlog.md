import Fuse, { type FuseResult, type FuseResultMatch } from "fuse.js";
import {
	type Decision,
	type DecisionSearchResult,
	type Document,
	type DocumentSearchResult,
	SEARCH_RESULT_TYPES,
	type SearchMatch,
	type SearchOptions,
	type SearchResult,
	type SearchResultType,
	type Task,
	type TaskSearchResult,
} from "../types/index.ts";
import { documentKey } from "../utils/document-id.ts";
import { createReadinessGraph } from "../utils/readiness.ts";
import {
	buildTaskSearchFields,
	createTaskFilterMatcher,
	TASK_SEARCH_FUSE_OPTIONS,
	type TaskSearchFields,
} from "../utils/task-search.ts";
import type { Core } from "./backlog.ts";
import type { ContentStore, ContentStoreEvent } from "./content-store.ts";
import { loadTaskListItems, type TaskListItem, taskCorpusFromSnapshot, toTaskListItem } from "./task-detail.ts";

/**
 * A search result whose task record already carries readiness, as list output prints it.
 *
 * The verdict travels on the record inside each result rather than being looked up by ID: two files
 * can claim one ID with different dependencies, and each claimant has to keep its own answer.
 */
export type SearchResultWithReadiness =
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
 * there is nothing for a verdict to describe. Callers pass local results only.
 */
export async function loadSearchResultsWithReadiness(
	core: Core,
	results: SearchResult[],
): Promise<SearchResultWithReadiness[]> {
	const searchedTasks = results.flatMap((result) => (result.type === "task" ? [result.task] : []));
	const projectedTaskRows = (searchedTasks.length > 0 ? await loadTaskListItems(core, searchedTasks) : [])[
		Symbol.iterator
	]();
	const projectedResults: SearchResultWithReadiness[] = [];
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
 * Documents and decisions are indexed with the same Fuse keys as tasks, so they expose the task
 * search fields with empty values for the task-only ones.
 */
const EMPTY_TASK_SEARCH_FIELDS: Omit<TaskSearchFields, "title" | "bodyText" | "id"> = {
	idVariants: [],
	dependencyIds: [],
	modifiedFiles: [],
};

interface BaseSearchEntity extends TaskSearchFields {
	readonly type: SearchResultType;
}

interface TaskSearchEntity extends BaseSearchEntity {
	readonly type: "task";
	readonly task: Task;
}

interface DocumentSearchEntity extends BaseSearchEntity {
	readonly type: "document";
	readonly document: Document;
}

interface DecisionSearchEntity extends BaseSearchEntity {
	readonly type: "decision";
	readonly decision: Decision;
}

type SearchEntity = TaskSearchEntity | DocumentSearchEntity | DecisionSearchEntity;

interface SearchContent {
	tasks: readonly Task[];
	documents: readonly Document[];
	decisions: readonly Decision[];
}

type SearchHit = Pick<FuseResult<SearchEntity>, "item" | "score" | "matches">;

export class SearchIndex {
	private readonly entities: SearchEntity[];
	private readonly fuse: Fuse<SearchEntity>;

	constructor({ tasks, documents, decisions }: SearchContent) {
		this.entities = [
			...tasks.map(
				(task): TaskSearchEntity => ({
					...buildTaskSearchFields(task),
					type: "task",
					task,
				}),
			),
			...documents.map(
				(document): DocumentSearchEntity => ({
					...EMPTY_TASK_SEARCH_FIELDS,
					id: documentKey(document),
					type: "document",
					title: document.title,
					bodyText: document.rawContent ?? "",
					document,
				}),
			),
			...decisions.map(
				(decision): DecisionSearchEntity => ({
					...EMPTY_TASK_SEARCH_FIELDS,
					id: decision.id,
					type: "decision",
					title: decision.title,
					bodyText: decision.rawContent ?? "",
					decision,
				}),
			),
		];

		// Use the shared task-search weights and return match ranges for the browser.
		this.fuse = new Fuse(this.entities, { ...TASK_SEARCH_FUSE_OPTIONS, includeMatches: true });
	}

	search({ query = "", limit, types, filters }: SearchOptions = {}): SearchResult[] {
		const allowedTypes = new Set<SearchResultType>(types && types.length > 0 ? types : SEARCH_RESULT_TYPES);
		const matchesTaskFilters = createTaskFilterMatcher(filters ?? {});
		const results: SearchResult[] = [];

		for (const hit of this.getHits(query.trim())) {
			const entity = hit.item;
			if (!allowedTypes.has(entity.type)) continue;
			if (entity.type === "task" && !matchesTaskFilters(entity.task)) continue;

			results.push(this.mapEntityToResult(entity, hit));
			if (limit && results.length >= limit) break;
		}

		return results;
	}

	private *getHits(query: string): Iterable<SearchHit> {
		if (query) {
			yield* this.fuse.search(query);
			return;
		}
		for (const item of this.entities) {
			yield { item };
		}
	}

	private mapEntityToResult(entity: SearchEntity, result: SearchHit): SearchResult {
		const score = result.score ?? null;
		const matches = this.mapMatches(result.matches);

		if (entity.type === "task") {
			return {
				type: "task",
				score,
				task: entity.task,
				matches,
			};
		}

		if (entity.type === "document") {
			return {
				type: "document",
				score,
				document: entity.document,
				matches,
			};
		}

		return {
			type: "decision",
			score,
			decision: entity.decision,
			matches,
		};
	}

	private mapMatches(matches?: readonly FuseResultMatch[]): SearchMatch[] | undefined {
		if (!matches || matches.length === 0) {
			return undefined;
		}

		return matches.map((match) => ({
			key: match.key,
			indices: match.indices.map(([start, end]) => [start, end] as [number, number]),
			value: match.value,
		}));
	}
}

export class SearchService {
	private index: SearchIndex | null = null;
	private initializing: Promise<void> | null = null;
	private unsubscribe?: () => void;
	private version = 0;

	constructor(private readonly store: ContentStore) {}

	async ensureInitialized(): Promise<void> {
		if (this.index) return;

		this.initializing ??= this.initialize().finally(() => {
			this.initializing = null;
		});
		await this.initializing;
	}

	dispose(): void {
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		this.index = null;
		this.initializing = null;
	}

	search(options: SearchOptions & { includeReadiness?: boolean } = {}): SearchResult[] {
		if (!this.index) {
			throw new Error("SearchService not initialized. Call ensureInitialized() first.");
		}
		const results = this.index.search(options);
		if (!options.includeReadiness) return results;

		// The Tasks page needs the verdict for each row. Its search and the dependency graph read
		// the same store snapshot, including archived dependencies and ambiguous IDs.
		const graph = createReadinessGraph(taskCorpusFromSnapshot(this.store.getTaskCorpusSnapshot()));
		return results.map((result) =>
			result.type === "task" ? { ...result, task: toTaskListItem(result.task, graph) } : result,
		);
	}

	private async initialize(): Promise<void> {
		const snapshot = await this.store.ensureInitialized();
		this.unsubscribe ??= this.store.subscribe((event) => this.handleStoreEvent(event));
		this.index ??= new SearchIndex(snapshot);
	}

	private handleStoreEvent({ snapshot, version }: ContentStoreEvent): void {
		if (version <= this.version) return;
		this.version = version;
		this.index = new SearchIndex(snapshot);
	}
}
