import Fuse, { type FuseResult, type FuseResultMatch } from "fuse.js";
import type {
	Decision,
	Document,
	SearchMatch,
	SearchOptions,
	SearchResult,
	SearchResultType,
	Task,
} from "../types/index.ts";
import { documentKey } from "../utils/document-id.ts";
import { matchesLabelFilter } from "../utils/label-filter.ts";
import { createReadinessGraph } from "../utils/readiness.ts";
import {
	buildTaskSearchFields,
	createTaskFilterMatcher,
	TASK_SEARCH_FUSE_OPTIONS,
	type TaskSearchFields,
} from "../utils/task-search.ts";
import type { ContentStore, ContentStoreEvent, TaskCorpusSnapshot } from "./content-store.ts";
import { taskCorpusFromSnapshot, toTaskListItem } from "./task-detail.ts";

/**
 * Documents and decisions are indexed with the same Fuse keys as tasks, so they expose the task
 * search fields with empty values for the task-only ones.
 */
const EMPTY_TASK_SEARCH_FIELDS: Omit<TaskSearchFields, "title" | "bodyText" | "id"> = {
	idVariants: [],
	dependencyIds: [],
	modifiedFiles: [],
};

/** A record with its type. search() returns these fields and adds the score and the matches. */
type SearchEntity =
	| { readonly type: "task"; readonly task: Task }
	| { readonly type: "document"; readonly document: Document }
	| { readonly type: "decision"; readonly decision: Decision };

interface SearchContent {
	tasks: readonly Task[];
	documents: readonly Document[];
	decisions: readonly Decision[];
}

type SearchHit = Pick<FuseResult<{ entity: SearchEntity }>, "item" | "score" | "matches">;

/** Build the fields a text query is compared with. This reads the whole body of the record. */
function buildSearchFields(entity: SearchEntity): TaskSearchFields {
	if (entity.type === "task") return buildTaskSearchFields(entity.task);

	if (entity.type === "document") {
		const { document } = entity;
		return {
			...EMPTY_TASK_SEARCH_FIELDS,
			id: documentKey(document),
			title: document.title,
			bodyText: [document.rawContent ?? "", ...(document.labels ?? [])].filter(Boolean).join("\n\n"),
		};
	}

	const { decision } = entity;
	return {
		...EMPTY_TASK_SEARCH_FIELDS,
		id: decision.id,
		title: decision.title,
		bodyText: decision.rawContent ?? "",
	};
}

/**
 * Searches tasks, documents and decisions by text, type and filters. Core.searchRecords creates an
 * index for every page load and refresh of the browser, and these requests have no search text.
 * So the constructor only keeps the records, and the first text query reads their bodies.
 */
export class SearchIndex {
	private readonly entities: SearchEntity[];
	private fuse?: Fuse<TaskSearchFields & { entity: SearchEntity }>;

	constructor({ tasks, documents, decisions }: SearchContent) {
		this.entities = [
			...tasks.map((task): SearchEntity => ({ type: "task", task })),
			...documents.map((document): SearchEntity => ({ type: "document", document })),
			...decisions.map((decision): SearchEntity => ({ type: "decision", decision })),
		];
	}

	search({ query = "", limit, types, filters }: SearchOptions = {}): SearchResult[] {
		const allowedTypes = new Set<SearchResultType>(
			types && types.length > 0 ? types : ["task", "document", "decision"],
		);
		const matchesTaskFilters = createTaskFilterMatcher(filters ?? {});
		const filterLabels = Array.isArray(filters?.labels)
			? filters.labels
			: typeof filters?.labels === "string"
				? [filters.labels]
				: [];
		const results: SearchResult[] = [];

		for (const hit of this.getHits(query.trim())) {
			const { entity } = hit.item;
			if (!allowedTypes.has(entity.type)) continue;
			if (entity.type === "task" && !matchesTaskFilters(entity.task)) continue;
			if (
				entity.type === "document" &&
				filterLabels.length > 0 &&
				!matchesLabelFilter(entity.document.labels, filterLabels, filters?.labelMatch ?? "any")
			) {
				continue;
			}

			results.push({ ...entity, score: hit.score ?? null, matches: this.mapMatches(hit.matches) });
			if (limit && results.length >= limit) break;
		}

		return results;
	}

	private *getHits(query: string): Iterable<SearchHit> {
		if (query) {
			// Use the shared task-search weights and return match ranges for the browser.
			this.fuse ??= new Fuse(
				this.entities.map((entity) => ({ ...buildSearchFields(entity), entity })),
				{ ...TASK_SEARCH_FUSE_OPTIONS, includeMatches: true },
			);
			yield* this.fuse.search(query);
			return;
		}
		for (const entity of this.entities) {
			yield { item: { entity } };
		}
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

export function withSearchReadiness(results: SearchResult[], snapshot: TaskCorpusSnapshot): SearchResult[] {
	const graph = createReadinessGraph(taskCorpusFromSnapshot(snapshot));
	return results.map((result) =>
		result.type === "task" ? { ...result, task: toTaskListItem(result.task, graph) } : result,
	);
}

export class SearchService {
	private index?: SearchIndex;
	private content?: SearchContent;
	private initializing: Promise<void> | null = null;
	private unsubscribe?: () => void;
	private version = 0;

	constructor(private readonly store: ContentStore) {}

	async ensureInitialized(): Promise<void> {
		if (this.content) return;

		this.initializing ??= this.initialize().finally(() => {
			this.initializing = null;
		});
		await this.initializing;
	}

	dispose(): void {
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		this.index = undefined;
		this.content = undefined;
		this.initializing = null;
	}

	search(options: SearchOptions & { includeReadiness?: boolean } = {}): SearchResult[] {
		if (!this.content) {
			throw new Error("SearchService not initialized. Call ensureInitialized() first.");
		}
		this.index ??= new SearchIndex(this.content);
		const results = this.index.search(options);
		if (!options.includeReadiness) return results;

		// The Tasks page needs the verdict for each row. Its search and the dependency graph read
		// the same store snapshot, including archived dependencies and ambiguous IDs.
		return withSearchReadiness(results, this.store.getTaskCorpusSnapshot());
	}

	private async initialize(): Promise<void> {
		const snapshot = await this.store.ensureInitialized();
		this.unsubscribe ??= this.store.subscribe((event) => this.handleStoreEvent(event));
		this.content ??= snapshot;
	}

	private handleStoreEvent({ snapshot, version }: ContentStoreEvent): void {
		if (version <= this.version) return;
		this.version = version;
		this.content = snapshot;
		this.index = undefined;
	}
}
