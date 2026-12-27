import { realpath } from "node:fs/promises";
import { mapWorkspaceProjects, resolveSubprojectTree, type WorkspaceProject } from "../file-system/workspace.ts";
import type {
	Decision,
	DecisionSearchResult,
	Document,
	DocumentSearchResult,
	SearchResult,
	SearchResultType,
	Task,
} from "../types/index.ts";
import { documentSelector } from "../utils/document-id.ts";
import { matchesLabelFilter } from "../utils/label-filter.ts";
import { getValidStatuses } from "../utils/status.ts";
import { collectDescendantIds } from "../utils/subproject-tree.ts";
import { UnreadableTaskFileError, unreadableTaskFileMessage } from "../utils/task-path.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import { Core, RecordRefusedError } from "./backlog.ts";
import {
	findParentTask,
	parentNotFoundMessage,
	parseSearchQuery,
	parseTaskListQuery,
	readDraftList,
	readTaskListItems,
	runSearchQuery,
	type SearchCommandOptions,
	type TaskListOptions,
	type TaskListQuery,
} from "./project-list-queries.ts";
import { loadSearchListItems, type SearchListItem, type TaskListItem } from "./task-detail.ts";
import { createWorkspaceMilestoneFilter, type WorkspaceMilestoneFilter } from "./workspace-milestone-filter.ts";

/**
 * One project a workspace read covers. `id` and `treePath` are the names its rows print, as WorkspaceRead
 * says, so they are keys only in the workspace that gave them; `root` is the project's folder, which is
 * how code reaches the project.
 */
export interface ReadableSubprojectScope {
	/** Key within the workspace being read, for opening its local terminal session. */
	localId: string;
	id: string;
	treePath: string;
	root: string;
	name?: string;
	isSuperproject?: boolean;
	hasOwnRecords?: boolean;
}

export interface ScopedTask {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	statuses: string[];
	dateFormat?: string;
	task: TaskListItem;
}

export interface ScopedSearchHit {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	docsDir: string;
	result: SearchListItem;
}

export interface ScopedDraft {
	subproject: string;
	treePath: string;
	projectName: string;
	draft: Task;
}

export interface ScopedDocument {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	docsDir: string;
	document: Document;
}

export interface ScopedDecision {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	decision: Decision;
}

export interface ScopedDocumentSearchHit {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	docsDir: string;
	result: DocumentSearchResult;
}

export interface ScopedDecisionSearchHit {
	subproject: string;
	treePath: string;
	projectName: string;
	root: string;
	result: DecisionSearchResult;
}

function matchesCaseInsensitiveList(value: string | undefined, candidates: string[]): boolean {
	if (!candidates.length) return true;
	const lower = (value ?? "").trim().toLowerCase();
	return candidates.some((item) => item.trim().toLowerCase() === lower);
}

function cleanTextOption(raw: unknown): string {
	return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function parseListOption(raw: unknown): string[] {
	if (!raw) return [];
	const values = Array.isArray(raw) ? raw : [raw];
	return values
		.flatMap((entry) => String(entry).split(","))
		.map((item) => item.trim())
		.filter(Boolean);
}

/**
 * The tag a workspace list prints before a project's rows: the value `--project` takes to select that
 * project, which is `.` for the workspace root's own records.
 */
export function formatScopeTag(scope: { id: string; treePath?: string }): string {
	return `[${scope.treePath || scope.id}]`;
}

/** The `doctor` command for one project that works where a workspace command prints it. */
export function projectDoctorCommand(project: { treePath: string }): string {
	return `backlog --project ${project.treePath} doctor`;
}

/** A project's refusal as its workspace prints it: a suggested `doctor` command must run from the workspace. */
function refusalMessageInWorkspace(project: ReadableSubprojectScope, error: RecordRefusedError): string {
	return error instanceof UnreadableTaskFileError
		? unreadableTaskFileMessage(error.file, projectDoctorCommand(project))
		: error.message;
}

/**
 * The answer when an unqualified ID names records in several workspace projects, such as "Task 2".
 * `projects` are the keys `--project` takes.
 */
export function multipleProjectsMessage(record: string, projects: string[]): string {
	return `${record} exists in multiple projects (${projects.join(", ")}). Pass --project <project> to choose one.`;
}

/** The ID and title of a search result in the workspace terminal search. A document is named by the selector `doc view` takes. */
export function searchResultLabel(result: SearchResult): { id: string; title: string } {
	if (result.type === "document") return { id: documentSelector(result.document), title: result.document.title };
	const record = result.type === "task" ? result.task : result.decision;
	return { id: record.id, title: record.title };
}

/**
 * The workspace a workspace read covers, and where its rows take their project names from.
 * `root` is the workspace whose own records and mounted projects are read; without `namedFrom` its
 * own records are named `.` and each mounted project by its key and tree path in `root`.
 * `namedFrom` is the workspace the command ran in, when that is not `root`: `backlog --project
 * <parent>` reads the parent as a workspace, and its rows are named as the workspace where the command
 * ran names those projects, so every printed name works as a `--project` value there. The CLI builds
 * this with commandWorkspaceRead (src/commands/subproject-read.ts).
 */
export interface WorkspaceRead {
	root: string;
	namedFrom?: string;
}

type ProjectName = Pick<ReadableSubprojectScope, "id" | "treePath">;

/**
 * Names the project in a folder as the workspace at `namedFrom` names it, or by the name it is given
 * when that workspace does not mount the folder (its own root, or no `namedFrom`). Folders are
 * compared by their real path, so a project mounted through a symbolic link is still found.
 */
export async function projectNamer(namedFrom: string | undefined) {
	const names = new Map<string, ProjectName>();
	for (const entry of namedFrom ? await resolveSubprojectTree(namedFrom) : []) {
		names.set(await realFolder(entry.path), { id: entry.id, treePath: entry.treePath ?? entry.id });
	}
	return async (folder: string, ownName: ProjectName): Promise<ProjectName> =>
		names.get(await realFolder(folder)) ?? ownName;
}

async function realFolder(folder: string): Promise<string> {
	return await realpath(folder).catch(() => folder);
}

/** What a list does with a project that cannot be read: print a warning for it, or only leave it out. */
export type UnreadableProject = "warn" | "skip";

/**
 * The projects a workspace read covers: the workspace's own records first, then its mounted projects
 * in configuration order, each named as WorkspaceRead says. `subprojectFilter` is a project key or tree
 * path in `root`, or `.` for the workspace's own records; it narrows the read to that project and the
 * projects it mounts. A project that cannot be read is skipped with a warning, skipped silently, or
 * refused, as `unreadable` says.
 */
export async function loadReadableScopes(
	workspace: WorkspaceRead,
	{
		subprojectFilter,
		unreadable = "warn",
	}: { subprojectFilter?: string; unreadable?: UnreadableProject | "refuse" } = {},
): Promise<ReadableSubprojectScope[]> {
	const entries: WorkspaceProject[] = await resolveSubprojectTree(workspace.root);
	const nameOf = await projectNamer(workspace.namedFrom);
	let allowedIds: Set<string> | null = null;
	if (subprojectFilter && subprojectFilter !== ".") {
		const target = entries.find((item) => item.id === subprojectFilter || item.treePath === subprojectFilter);
		if (!target) {
			throw new Error(`Unknown project "${subprojectFilter}". Run backlog workspace list to see available projects.`);
		}
		allowedIds = collectDescendantIds(entries, target.id);
		allowedIds.add(target.id);
	}

	const scopes: ReadableSubprojectScope[] = [];
	if (!subprojectFilter || subprojectFilter === ".") {
		scopes.push({ localId: ".", ...(await nameOf(workspace.root, { id: ".", treePath: "." })), root: workspace.root });
	}
	if (subprojectFilter === ".") return scopes;

	for (const entry of entries) {
		if (allowedIds && !allowedIds.has(entry.id)) continue;
		const name = await nameOf(entry.path, { id: entry.id, treePath: entry.treePath ?? entry.id });
		if (entry.error) {
			const reason = `Cannot read project ${name.treePath}. ${entry.error}`;
			if (unreadable === "refuse")
				throw new RecordRefusedError(`${reason} Pass --project <project> to choose a readable project.`);
			if (unreadable === "warn") console.warn(reason);
			continue;
		}
		scopes.push({
			...name,
			localId: entry.id,
			root: entry.path,
			name: entry.name,
			isSuperproject: entry.isSuperproject,
			hasOwnRecords: entry.hasOwnRecords,
		});
	}
	return scopes;
}

function warnUnreadable(scope: ReadableSubprojectScope, error: unknown): void {
	console.warn(`Cannot read project ${scope.treePath}. ${error instanceof Error ? error.message : String(error)}`);
}

/** Overviews can show available projects with a warning. A single-record
 * lookup needs to establish uniqueness in every selected project. */
export async function collectRows<T, S extends ReadableSubprojectScope = ReadableSubprojectScope>(
	scopes: S[],
	read: (scope: S) => Promise<T[]>,
	unreadable: UnreadableProject = "warn",
): Promise<T[]> {
	return (
		await mapWorkspaceProjects(scopes, async (scope) => {
			try {
				return await read(scope);
			} catch (error) {
				if (unreadable === "warn") warnUnreadable(scope, error);
				return [];
			}
		})
	).flat();
}

/**
 * A Core for each readable project of a workspace, by folder. Pass it to several reads that need the same tasks, so that
 * each project is loaded once.
 */
export async function openWorkspaceProjects(
	workspaceRoot: string,
	unreadable: UnreadableProject,
): Promise<ReadonlyMap<string, Core>> {
	const scopes = await loadReadableScopes({ root: workspaceRoot }, { unreadable });
	return new Map(scopes.map(({ root }) => [root, new Core(root, { workspaceRoot })]));
}

/** A project whose command options passed its own checks, ready to be read. */
type PreparedProject<P> = ReadableSubprojectScope & { core: Core; prepared: P };

type ProjectRefusal = { scope: ReadableSubprojectScope; message: string };

/**
 * How a workspace reports refusals from its projects. A refusal every project gives alike is printed
 * as a project prints it. A refusal only some projects give names the first of them with its tag,
 * because the value is valid in the others.
 */
function workspaceRefusal(refusals: ProjectRefusal[], projectCount: number): RecordRefusedError {
	const [first, ...others] = refusals;
	if (!first) throw new Error("workspaceRefusal needs at least one refusal.");
	const sameEverywhere = refusals.length === projectCount && others.every((other) => other.message === first.message);
	return new RecordRefusedError(sameEverywhere ? first.message : `${formatScopeTag(first.scope)} ${first.message}`);
}

/**
 * Runs each project's own checks of the command options before anything is read, so a refusal is
 * reported on its own, as in a project. Projects the workspace cannot read are left out, as `unreadable` says.
 */
async function prepareEachProject<P>(
	superprojectRoot: string,
	scopes: ReadableSubprojectScope[],
	prepare: (core: Core) => Promise<P>,
	{
		unreadable = "warn",
		openProjects,
	}: { unreadable?: UnreadableProject; openProjects?: ReadonlyMap<string, Core> } = {},
): Promise<PreparedProject<P>[]> {
	const outcomes = await mapWorkspaceProjects(
		scopes,
		async (scope): Promise<PreparedProject<P> | ProjectRefusal | null> => {
			const core = openProjects?.get(scope.root) ?? new Core(scope.root, { workspaceRoot: superprojectRoot });
			try {
				return { ...scope, core, prepared: await prepare(core) };
			} catch (error) {
				if (error instanceof RecordRefusedError) return { scope, message: refusalMessageInWorkspace(scope, error) };
				if (unreadable === "warn") warnUnreadable(scope, error);
				return null;
			}
		},
	);
	const readable = outcomes.filter((outcome) => outcome !== null);
	const refusals = readable.filter((outcome): outcome is ProjectRefusal => "message" in outcome);
	if (refusals.length > 0) throw workspaceRefusal(refusals, readable.length);
	return readable.filter((outcome): outcome is PreparedProject<P> => "prepared" in outcome);
}

/**
 * The statuses that `--status` and `--exclude-status` can name at a workspace root: those of all projects, also when
 * the terminal view shows only some of them. Every project checks the two filters against this list, so a status is
 * refused only when no project has it. Undefined when neither filter is given, because then there is nothing to check.
 * A project that cannot be read is skipped without a warning, because the list or search itself prints that warning.
 */
async function readWorkspaceStatuses(
	workspace: WorkspaceRead,
	{ status, excludeStatus }: Pick<TaskListOptions, "status" | "excludeStatus">,
): Promise<string[] | undefined> {
	if (!status && !excludeStatus) return undefined;
	const scopes = await loadReadableScopes(workspace, { unreadable: "skip" });
	return collectRows(scopes, ({ root }) => getValidStatuses(new Core(root, { workspaceRoot: workspace.root })), "skip");
}

/**
 * The `-m` filter of `task list`. The milestone is looked up in the whole workspace, also when the terminal view shows
 * only some of its projects. The Core of a listed project keeps its tasks, so the list does not read them again.
 */
async function readMilestoneFilter(
	workspace: WorkspaceRead,
	milestone: string,
	projects: PreparedProject<{ query: TaskListQuery }>[],
): Promise<WorkspaceMilestoneFilter> {
	const state = projects[0]?.prepared.query.state;
	const scopes = await loadReadableScopes(workspace, { unreadable: "skip" });
	const readProject = async ({ root }: ReadableSubprojectScope) => {
		const listed = projects.find((project) => project.root === root);
		const core = listed?.core ?? new Core(root, { workspaceRoot: workspace.root });
		return [{ root, core, tasks: await core.queryTasks({ state, refreshCrossBranch: false }) }];
	};
	return createWorkspaceMilestoneFilter(milestone, await collectRows(scopes, readProject, "skip"));
}

/**
 * The tasks `task list` lists at a workspace root: each project runs its own query
 * (src/core/project-list-queries.ts) and the rows are merged in project order, then sorted and
 * limited across projects. Throws RecordRefusedError when the options are refused, as a project does.
 * A view that owns the whole terminal passes `unreadable: "skip"`, because a printed warning would be
 * written over it. `openProjects` holds projects that the caller has already opened (openWorkspaceProjects).
 */
export async function collectSuperprojectTasks(
	workspace: WorkspaceRead,
	options: TaskListOptions = {},
	{
		subprojectFilter,
		unreadable = "warn",
		openProjects,
	}: { subprojectFilter?: string; unreadable?: UnreadableProject; openProjects?: ReadonlyMap<string, Core> } = {},
): Promise<ScopedTask[]> {
	const scopes = await loadReadableScopes(workspace, { subprojectFilter, unreadable });
	const milestone = options.milestone?.trim();
	const workspaceStatuses = await readWorkspaceStatuses(workspace, options);
	const prepare = async (core: Core) => {
		// A project does not know the milestones of the others, so `readMilestoneFilter` filters by milestone below.
		const query = await parseTaskListQuery(core, { ...options, milestone: undefined }, workspaceStatuses);
		const parentTaskId = query.parent ? await findParentTask(core, query.parent) : undefined;
		return { query, parentTaskId };
	};
	const projects = await prepareEachProject(workspace.root, scopes, prepare, { unreadable, openProjects });
	const parent = projects[0]?.prepared.query.parent;
	// `--parent` names one task, so only the project that has it lists children. It is refused when no
	// project has it, and when several do, as `task view` refuses an ID several projects share. The
	// terminal view's project filter (`subprojectFilter`) only narrows rows the command already
	// accepted, so these checks run on the command's own read.
	if (parent && !subprojectFilter) {
		const withParent = projects.filter((project) => project.prepared.parentTaskId);
		if (withParent.length === 0) {
			// Each project names the parent under its own task prefix.
			const refusals = projects.map((project) => ({
				scope: project,
				message: parentNotFoundMessage(project.prepared.query.parent ?? parent),
			}));
			throw workspaceRefusal(refusals, projects.length);
		}
		if (withParent.length > 1) {
			throw new RecordRefusedError(
				multipleProjectsMessage(
					`Task ${parent.id}`,
					withParent.map((project) => project.id),
				),
			);
		}
	}
	const inMilestone = milestone ? await readMilestoneFilter(workspace, milestone, projects) : () => true;
	const readTasks = async (project: (typeof projects)[number]): Promise<ScopedTask[]> => {
		const { query, parentTaskId } = project.prepared;
		if (query.parent && !parentTaskId) return [];
		const config = await project.core.filesystem.loadConfig();
		const items = await readTaskListItems(project.core, query, parentTaskId);
		const tasks = items.filter((task) => inMilestone(project.root, task));
		return tasks.map((task) => ({
			subproject: project.id,
			treePath: project.treePath,
			projectName: project.name ?? config?.projectName ?? project.id,
			root: project.root,
			statuses: config?.statuses ?? [],
			dateFormat: config?.dateFormat,
			task,
		}));
	};
	const collected = await collectRows(projects, readTasks, unreadable);

	const rawSort = typeof options.sort === "string" ? options.sort.trim().toLowerCase() : "";
	let ordered = collected;
	if (rawSort) {
		const byCompositeKey = new Map(
			collected.map((entry, idx) => [`${idx}:${entry.subproject}:${entry.task.id}`, entry]),
		);
		const tagged = collected.map((entry, idx) => ({
			...entry.task,
			__scopeKey: `${idx}:${entry.subproject}:${entry.task.id}`,
		}));
		const sorted = sortTasks(tagged, rawSort);
		ordered = sorted
			.map((item) => byCompositeKey.get((item as { __scopeKey: string }).__scopeKey))
			.filter((entry): entry is ScopedTask => entry !== undefined);
	}

	// Every project parsed the same --limit.
	const limit = projects[0]?.prepared.query.limit;
	return limit !== undefined ? ordered.slice(0, limit) : ordered;
}

/**
 * The records `search` finds at a workspace root: each project checks the filters and searches on its
 * own (src/core/project-list-queries.ts), and the hits are merged best match first. `types` comes from
 * `parseSearchTypes`, which the command runs once. Throws RecordRefusedError when a filter is refused.
 */
export async function collectSuperprojectSearchHits(
	workspace: WorkspaceRead,
	query: string | undefined,
	options: SearchCommandOptions,
	types: SearchResultType[],
	subprojectFilter?: string,
): Promise<ScopedSearchHit[]> {
	const scopes = await loadReadableScopes(workspace, { subprojectFilter });
	const workspaceStatuses = await readWorkspaceStatuses(workspace, options);
	const projects = await prepareEachProject(workspace.root, scopes, (core) =>
		parseSearchQuery(core, options, types, workspaceStatuses),
	);
	const collected = await collectRows(projects, async (project) => {
		const config = await project.core.fs.loadConfig();
		const projectName = project.name ?? config?.projectName ?? project.id;
		// Only `search --json` prints readiness. The search has already read this project's tasks, archived
		// ones included, so plain rows and the terminal view share these rows without a further read.
		const results = await loadSearchListItems(
			project.core,
			await runSearchQuery(project.core, query, project.prepared),
		);
		return results.map((result) => ({
			subproject: project.id,
			treePath: project.treePath,
			projectName,
			root: project.root,
			docsDir: project.core.fs.docsDir,
			result,
		}));
	});
	const hits = collected.sort((a, b) => (a.result.score ?? 1) - (b.result.score ?? 1));

	// Every project parsed the same --limit.
	const limit = projects[0]?.prepared.limit;
	return limit !== undefined ? hits.slice(0, limit) : hits;
}

/** The drafts `draft list` lists at a workspace root: each project's drafts as the project lists them, in project order. */
export async function collectSuperprojectDrafts(
	workspace: WorkspaceRead,
	sortField: string,
	archived: boolean,
): Promise<ScopedDraft[]> {
	const scopes = await loadReadableScopes(workspace);
	return collectRows(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: workspace.root });
		const config = await core.filesystem.loadConfig();
		const drafts = await readDraftList(core, archived, sortField);
		return drafts.map((draft) => ({
			subproject: scope.id,
			treePath: scope.treePath,
			projectName: scope.name ?? config?.projectName ?? scope.id,
			draft,
		}));
	});
}

export type ResolvedSuperprojectTask =
	| { kind: "not-found" }
	| {
			kind: "found";
			scope: ReadableSubprojectScope;
			core: Core;
			task: Task;
			localTasks: Task[];
	  }
	| { kind: "ambiguous"; subprojects: string[] };

/** An explicit parent selector addresses its own record first, as an edit does. Unqualified reads require a unique match. */
async function resolveWorkspaceRecord<T extends { scope: ReadableSubprojectScope }>(
	workspace: WorkspaceRead,
	read: (scope: ReadableSubprojectScope, core: Core) => Promise<T | null>,
): Promise<({ kind: "found" } & T) | { kind: "not-found" } | { kind: "ambiguous"; subprojects: string[] }> {
	// The names in links come from the workspace where the command ran, like the names of the projects.
	const workspaceRoot = workspace.namedFrom ?? workspace.root;
	const lookup = (scope: ReadableSubprojectScope) => read(scope, new Core(scope.root, { workspaceRoot }));
	const scopes = await loadReadableScopes(workspace, { unreadable: "refuse" });
	if (workspace.namedFrom && workspace.namedFrom !== workspace.root) {
		const selected = scopes.shift();
		if (selected) {
			const own = await lookup(selected);
			if (own) return { kind: "found", ...own };
		}
	}
	const rows = await mapWorkspaceProjects(scopes, lookup);
	const matches = rows.filter((row) => row !== null);
	if (matches.length > 1) return { kind: "ambiguous", subprojects: matches.map(({ scope }) => scope.id) };
	const single = matches[0];
	return single ? { kind: "found", ...single } : { kind: "not-found" };
}

export async function resolveSuperprojectTaskForView(
	workspace: WorkspaceRead,
	taskId: string,
): Promise<ResolvedSuperprojectTask> {
	return resolveWorkspaceRecord(workspace, async (scope, core) => {
		const localTasks = await core.queryTasks();
		try {
			const task = await core.getTaskWithSubtasks(taskId, localTasks, { refreshCrossBranch: false });
			return task ? { scope, core, task, localTasks } : null;
		} catch (error) {
			if (!(error instanceof UnreadableTaskFileError)) throw error;
			throw new RecordRefusedError(`${formatScopeTag(scope)} ${refusalMessageInWorkspace(scope, error)}`);
		}
	});
}

function documentMatchesFilter(doc: Document, labels: string[], needle: string): boolean {
	if (labels.length && !matchesLabelFilter(doc.labels, labels, "all")) return false;
	if (!needle) return true;
	const parts = [documentSelector(doc), doc.title, ...(doc.labels ?? []), doc.rawContent ?? ""];
	return parts.some((part) => part.toLowerCase().includes(needle));
}

function decisionMatchesFilter(decision: Decision, statuses: string[], needle: string): boolean {
	if (statuses.length && !matchesCaseInsensitiveList(decision.status, statuses)) return false;
	if (!needle) return true;
	const parts = [
		decision.id,
		decision.title,
		decision.status,
		decision.context,
		decision.decision,
		decision.consequences,
		decision.alternatives ?? "",
		decision.rawContent,
	];
	return parts.some((part) => part.toLowerCase().includes(needle));
}

export async function collectSuperprojectDocuments(
	workspace: WorkspaceRead,
	options: { archived?: boolean; labels?: unknown; search?: unknown } = {},
	subprojectFilter?: string,
): Promise<ScopedDocument[]> {
	const scopes = await loadReadableScopes(workspace, { subprojectFilter });
	const labels = parseListOption(options.labels);
	const needle = cleanTextOption(options.search);
	return collectRows<ScopedDocument>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: workspace.root });
		const config = await core.filesystem.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const docs = options.archived ? await core.listArchivedDocuments() : await core.listDocuments();
		const docsDir = options.archived ? core.fs.archiveDocsDir : core.fs.docsDir;
		return docs
			.filter((doc) => documentMatchesFilter(doc, labels, needle))
			.map((document) => ({
				subproject: scope.id,
				treePath: scope.treePath,
				projectName,
				root: scope.root,
				docsDir,
				document,
			}));
	});
}

export async function collectSuperprojectDecisions(
	workspace: WorkspaceRead,
	options: { archived?: boolean; status?: unknown; search?: unknown } = {},
	subprojectFilter?: string,
): Promise<ScopedDecision[]> {
	const scopes = await loadReadableScopes(workspace, { subprojectFilter });
	const statuses = parseListOption(options.status);
	const needle = cleanTextOption(options.search);
	return collectRows<ScopedDecision>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: workspace.root });
		const config = await core.fs.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const decisions = options.archived ? await core.listArchivedDecisions() : await core.listDecisions();
		return decisions
			.filter((decision) => decisionMatchesFilter(decision, statuses, needle))
			.map((decision) => ({
				subproject: scope.id,
				treePath: scope.treePath,
				projectName,
				root: scope.root,
				decision,
			}));
	});
}

export async function collectSuperprojectDocumentSearch(
	workspace: WorkspaceRead,
	query: string,
	options: { limit?: number } = {},
	subprojectFilter?: string,
): Promise<ScopedDocumentSearchHit[]> {
	const scopes = await loadReadableScopes(workspace, { subprojectFilter });
	const collected = await collectRows<ScopedDocumentSearchHit>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: workspace.root });
		const config = await core.filesystem.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const hits = await core.searchRecords({ query, types: ["document"] });
		return hits
			.filter((hit): hit is DocumentSearchResult => hit.type === "document")
			.map((result) => ({
				subproject: scope.id,
				treePath: scope.treePath,
				projectName,
				root: scope.root,
				docsDir: core.fs.docsDir,
				result,
			}));
	});

	collected.sort((a, b) => (a.result.score ?? 1) - (b.result.score ?? 1));
	return options.limit ? collected.slice(0, options.limit) : collected;
}

export async function collectSuperprojectDecisionSearch(
	workspace: WorkspaceRead,
	query: string,
	options: { limit?: number; status?: unknown } = {},
	subprojectFilter?: string,
): Promise<ScopedDecisionSearchHit[]> {
	const scopes = await loadReadableScopes(workspace, { subprojectFilter });
	const statuses = parseListOption(options.status);
	const collected = await collectRows<ScopedDecisionSearchHit>(scopes, async (scope) => {
		const core = new Core(scope.root, { workspaceRoot: workspace.root });
		const config = await core.filesystem.loadConfig();
		const projectName = scope.name ?? config?.projectName ?? scope.id;
		const hits = await core.searchRecords({ query, types: ["decision"] });
		return hits
			.filter(
				(hit): hit is DecisionSearchResult =>
					hit.type === "decision" && matchesCaseInsensitiveList(hit.decision.status, statuses),
			)
			.map((result) => ({ subproject: scope.id, treePath: scope.treePath, projectName, root: scope.root, result }));
	});

	collected.sort((a, b) => (a.result.score ?? 1) - (b.result.score ?? 1));
	return options.limit ? collected.slice(0, options.limit) : collected;
}

export type ResolvedSuperprojectDocument =
	| { kind: "not-found" }
	| {
			kind: "found";
			scope: ReadableSubprojectScope;
			projectName: string;
			core: Core;
			document: Document;
	  }
	| { kind: "ambiguous"; subprojects: string[] };

export async function resolveSuperprojectDocumentForView(
	workspace: WorkspaceRead,
	docSelector: string,
): Promise<ResolvedSuperprojectDocument> {
	return resolveWorkspaceRecord(workspace, async (scope, core) => {
		const document = await core.getDocument(docSelector);
		if (!document) return null;
		const config = await core.fs.loadConfig();
		return { scope, projectName: scope.name ?? config?.projectName ?? scope.id, core, document };
	});
}

export type ResolvedSuperprojectDecision =
	| { kind: "not-found" }
	| {
			kind: "found";
			scope: ReadableSubprojectScope;
			projectName: string;
			core: Core;
			decision: Decision;
	  }
	| { kind: "ambiguous"; subprojects: string[] };

export async function resolveSuperprojectDecisionForView(
	workspace: WorkspaceRead,
	decisionId: string,
): Promise<ResolvedSuperprojectDecision> {
	return resolveWorkspaceRecord(workspace, async (scope, core) => {
		const decision = await core.getDecisionForView(decisionId);
		if (!decision) return null;
		const config = await core.fs.loadConfig();
		return { scope, projectName: scope.name ?? config?.projectName ?? scope.id, core, decision };
	});
}
