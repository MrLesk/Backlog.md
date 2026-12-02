import {
	type ComponentProps,
	Fragment,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type Ref,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { Link } from "react-router-dom";
import type { SearchResult, SearchResultType } from "../../types";
import { documentSelector } from "../../utils/document-id";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { ApiClient } from "../lib/api";
import { APP_PAGES } from "../lib/app-pages";
import { projectPageBase } from "../lib/workspace";
import type { WorkspaceProjectView } from "../lib/workspace-overview";
import { parseSearchCommandQuery } from "../utils/search-command-query";
import { createRecordUrlPath, createUrlPath, documentUrlPath } from "../utils/urlHelpers";
import { DecisionStatusMark } from "./DecisionStatus";
import { DocumentMark } from "./DocumentationIndex";
import Modal from "./Modal";
import { ProjectMark } from "./ProjectMark";
import StatusMark from "./StatusMark";
import TaskLink from "./TaskLink";

/**
 * The search asks for its 15 best matches, and the dialog lists all of them. In a workspace each project's search asks
 * for its own 15.
 */
const RESULT_LIMIT = 15;

/** How long typing pauses before the search runs. */
const TYPING_PAUSE_MS = 200;

/**
 * The widest the ID column grows, in characters. Every ID gets the width of the longest one, so the titles line up, but
 * no wider than this, so one long document path does not push every title in. A longer ID is cut and shows whole on
 * hover.
 */
const ID_WIDTH_LIMIT = 12;

/** The order of the kind groups: tasks, then documents, then decisions. */
const RESULT_KIND_ORDER: SearchResultType[] = ["task", "document", "decision"];

/** The caption of each kind of result: the name of the page that lists that kind. */
const GROUP_CAPTIONS: Record<SearchResultType, string> = {
	task: APP_PAGES.tasks.label,
	document: APP_PAGES.documents.label,
	decision: APP_PAGES.decisions.label,
};

/**
 * The search a query asks for: its words and filters (search-command-query.ts), and at most RESULT_LIMIT results. A
 * task filter, such as status:Done, does not apply to documents and decisions, so it limits the results to tasks unless
 * the query names the kinds itself with type:.
 */
function searchRequestOf(text: string) {
	const parsed = parseSearchCommandQuery(text);
	const hasTaskFilter = Boolean(
		parsed.status || parsed.priority || parsed.assignee || parsed.labels?.length || parsed.modifiedFiles?.length,
	);
	const types: SearchResultType[] | undefined = parsed.types ?? (hasTaskFilter ? ["task"] : undefined);
	return { ...parsed, types, limit: RESULT_LIMIT };
}

/**
 * One project's answer in a workspace: its results with its statuses, for their marks, or why it was not searched.
 */
type ProjectAnswer = { projectId: string; results: SearchResult[]; statuses: string[] } | { projectId: string; error: string };

/** What a search answers: the one project's results, or in a workspace one answer for each project. */
type SearchAnswer = { results: SearchResult[] } | { projects: ProjectAnswer[] };

/** A search that finished: the text it searched for, and its answer, or "failed". */
interface FinishedSearch {
	text: string;
	answer: SearchAnswer | "failed";
}

/** The project a group of results belongs to in a workspace, by its key and the name the sidebar gives it. */
interface GroupOwner {
	id: string;
	name: string;
}

/** The results of one project: the one searched without a workspace, or one of the workspace's projects. */
interface ResultGroup {
	/** Named above the results in a workspace; none for the one project searched without a workspace. */
	owner?: GroupOwner;
	/** The statuses of the results' project in workflow order, for the status marks of its tasks. */
	statuses: string[];
	/**
	 * Set for the results of another project than the open one: they open as pages of that project, under `base`
	 * ("/projects/<key>"), which a plain link loads. Not set for the results of the open project, which open in this
	 * page's app, as all results do without a workspace.
	 */
	opensInAnotherPage?: { base: string };
	results: SearchResult[];
}

/** A project that was not searched, and why. */
interface NotSearched {
	owner: GroupOwner;
	reason: string;
}

/** The magnifier of search: on the sidebar's button that opens search, and in the search dialog's field. */
export function SearchIcon() {
	return (
		<svg
			className="size-3.5 shrink-0"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			aria-hidden="true"
		>
			<circle cx="7" cy="7" r="4.25" />
			<path d="m10.2 10.2 3.3 3.3" />
		</svg>
	);
}

interface SearchDialogProps {
	/** The search text. The sidebar keeps it while the dialog is closed, so search opens again on the last search. */
	query: string;
	onQueryChange: (query: string) => void;
	/**
	 * The project's statuses in workflow order, for the status marks of task results without a workspace. In a
	 * workspace each project's statuses are read with its search.
	 */
	statuses: string[];
	/** The Tasks page, list or board, that a link into another project opens, as the sidebar's project rows do. */
	tasksPath: string;
	onClose: () => void;
}

/**
 * Search, in a dialog over the page: the search field, a line that says how the search is going, and the results. The
 * field is a combobox and the results are its listbox, as in ChipInput: focus stays in the field, the arrow keys or the
 * pointer choose a result, and Enter opens it. Each result is a link, so a click opens it as a list row does, and Ctrl
 * or Cmd-click or a middle click opens it in a new tab.
 *
 * Without a workspace it searches the one project, and the results are grouped by kind. In a workspace it searches
 * every project at once, each with its own search: the other projects whose names match come first, then the results
 * grouped by project, the open project first, and last the projects that were not searched.
 */
export default function SearchDialog({ query, onQueryChange, statuses, tasksPath, onClose }: SearchDialogProps) {
	const { apiClient } = useBrowserAccess();
	const workspace = useWorkspace();
	const inWorkspace = workspace !== null;
	// The workspace's projects as a search starts. The list changes as each project's counts arrive, and that must not
	// start another search, so the search reads it here instead of depending on it.
	const workspaceProjects = useRef<WorkspaceProjectView[]>([]);
	workspaceProjects.current = workspace?.projects ?? [];
	// Each project's statuses, read once while the dialog is open, with the project's first search.
	const statusReads = useRef(new Map<string, Promise<string[]>>());
	const fieldRef = useRef<HTMLInputElement>(null);
	const chosenRef = useRef<HTMLAnchorElement>(null);
	const listboxId = useId();
	const text = query.trim();
	// The text the dialog opened with: the last search, which runs again at once.
	const openingText = useRef(text);
	// The text an Enter was pressed for while that text was still being searched.
	const enterPressedFor = useRef<string | null>(null);
	const [lastSearch, setLastSearch] = useState<FinishedSearch | null>(null);
	// The result the arrow keys or the pointer chose, for the text and the answer on screen then. Once either changes,
	// the first choice holds again.
	const [moved, setMoved] = useState<{ text: string; search: FinishedSearch | null; position: number } | null>(null);

	// The dialog opens on the last search with its text selected, so typing starts a new search.
	useEffect(() => {
		fieldRef.current?.select();
	}, []);

	// The search runs when typing pauses, and at once for the last search the dialog opens on. Newer text cancels it.
	useEffect(() => {
		if (!text) return;
		let cancelled = false;
		const pause = text === openingText.current ? 0 : TYPING_PAUSE_MS;
		const timer = setTimeout(async () => {
			const request = searchRequestOf(text);
			let answer: SearchAnswer | "failed";
			if (inWorkspace) {
				const statusesOf = (projectId: string) => {
					let read = statusReads.current.get(projectId);
					if (!read) {
						read = new ApiClient({ projectId }).fetchStatuses();
						statusReads.current.set(projectId, read);
					}
					return read;
				};
				answer = { projects: await searchProjects(workspaceProjects.current, request, statusesOf) };
			} else {
				try {
					answer = { results: await apiClient.search(request) };
				} catch (error) {
					console.error("Search failed:", error);
					answer = "failed";
				}
			}
			if (cancelled) return;
			setLastSearch({ text, answer });
		}, pause);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [apiClient, inWorkspace, text]);

	// An Enter pressed while the text was being searched opens that text's first choice once its answer lands, and
	// nothing when the search found nothing.
	useEffect(() => {
		if (!lastSearch || lastSearch.text !== enterPressedFor.current) return;
		enterPressedFor.current = null;
		chosenRef.current?.click();
	}, [lastSearch]);

	const searching = text !== "" && lastSearch?.text !== text;
	// The last answer stays listed while the next search runs, so the list does not flicker while the person types.
	const answer = text && lastSearch && lastSearch.answer !== "failed" ? lastSearch.answer : null;
	const { groups, notSearched } = answer ? groupsOf(answer, statuses, workspace) : { groups: [], notSearched: [] };
	// The projects match the text on screen at once, so a project is found without waiting for the search.
	const list = arrangeList(workspace ? projectsNamed(workspace.projects, text, workspace.selectedId) : [], groups);
	const failed = !searching && text !== "" && lastSearch !== null && searchFailed(lastSearch.answer);
	const message = searching
		? "Searching…"
		: failed
			? "Search failed"
			: text && list.size === 0
				? "No matching results"
				: "";
	const listed = list.size > 0;
	const chosenPosition =
		moved && moved.text === text && moved.search === lastSearch ? moved.position : firstChoicePosition(list);
	const choose = (position: number) => {
		if (position !== chosenPosition) setMoved({ text, search: lastSearch, position });
	};
	// A chosen project matches the text on screen, while the results on screen may be those of older text.
	const projectChosen = chosenPosition < list.projects.length;

	// The chosen result stays in view while the arrow keys move through a long list.
	useEffect(() => {
		chosenRef.current?.scrollIntoView?.({ block: "nearest" });
	}, [chosenPosition, lastSearch]);

	const handleFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing) return;
		if ((event.key === "ArrowDown" || event.key === "ArrowUp") && listed) {
			event.preventDefault();
			const step = event.key === "ArrowDown" ? 1 : -1;
			choose((chosenPosition + step + list.size) % list.size);
		} else if (event.key === "Enter" && searching && !projectChosen) {
			// The results on screen are those of older text, so the first choice of this text opens when its answer lands.
			event.preventDefault();
			enterPressedFor.current = text;
		} else if (event.key === "Enter" && listed) {
			event.preventDefault();
			// Enter opens the chosen result the way a click on its link does: by the same route, and after the question an
			// open task with unsaved edits asks before a link leaves it.
			chosenRef.current?.click();
		} else if (event.key === "Escape") {
			// Modal leaves Escape to a combobox whose list is open, where it usually closes only the list. Here the list is
			// the dialog's content, so Escape closes the dialog.
			event.preventDefault();
			event.stopPropagation();
			onClose();
		}
	};

	// A plain click opens a result in this tab, so the dialog closes. It closes inside the click, so focus is back on
	// what opened search before App mounts the task page, which gives focus back there when it closes. A click that
	// opens a new tab or window, with a modifier key or another button, leaves the dialog open.
	const closeWhenOpeningHere = (event: MouseEvent) => {
		if (event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) onClose();
	};

	return (
		<Modal isOpen onClose={onClose} title="Search" initialFocusRef={fieldRef} placement="top">
			<label className="flex h-8 shrink-0 items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-ink-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-strong">
				<SearchIcon />
				<input
					ref={fieldRef}
					type="search"
					role="combobox"
					aria-label="Search"
					placeholder="Search or jump to"
					aria-autocomplete="list"
					aria-expanded={listed}
					aria-controls={listed ? listboxId : undefined}
					aria-activedescendant={listed ? optionId(listboxId, chosenPosition) : undefined}
					value={query}
					onChange={(event) => {
						// An Enter waits only for the answer for the text it was pressed for.
						enterPressedFor.current = null;
						onQueryChange(event.target.value);
					}}
					onKeyDown={handleFieldKeyDown}
					className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
				/>
			</label>
			<p role="status" className={`min-h-5 shrink-0 px-2.5 pt-2 text-xs ${failed ? "text-blocked" : "text-ink-3"}`}>
				{message}
			</p>
			{(listed || notSearched.length > 0) && (
				// The results and the projects that were not searched take the height left in the dialog and scroll together,
				// so the field above stays in view and a long reason cannot squeeze the results out.
				<div className="min-h-0 overflow-y-auto overscroll-contain">
					{listed && (
						<SearchResultList
							list={list}
							tasksPath={tasksPath}
							listboxId={listboxId}
							chosenPosition={chosenPosition}
							chosenRef={chosenRef}
							onChoose={choose}
							onOpen={closeWhenOpeningHere}
						/>
					)}
					{notSearched.length > 0 && (
						<NotSearchedList entries={notSearched} captionId={`${listboxId}-not-searched`} />
					)}
				</div>
			)}
		</Modal>
	);
}

/**
 * Searches every project of the workspace at once, each with its own search, the request its pages send, and waits for
 * all the answers. A project the browser could not open is not searched; the workspace's list says why. A project
 * whose search fails, or whose statuses cannot be read, comes back with the reason. Each search is one request: a
 * failed one is not repeated.
 */
async function searchProjects(
	projects: WorkspaceProjectView[],
	request: ReturnType<typeof searchRequestOf>,
	statusesOf: (projectId: string) => Promise<string[]>,
): Promise<ProjectAnswer[]> {
	return await Promise.all(
		projects.map(async (project): Promise<ProjectAnswer> => {
			if (project.error) return { projectId: project.id, error: project.error };
			try {
				const search = new ApiClient({ projectId: project.id, retries: 0 }).search(request);
				const [results, statuses] = await Promise.all([search, statusesOf(project.id)]);
				return { projectId: project.id, results, statuses };
			} catch (error) {
				return { projectId: project.id, error: error instanceof Error ? error.message : String(error) };
			}
		}),
	);
}

/**
 * Whether a search failed as a whole, as the status line says: the one project's search failed, or in a workspace
 * every project's did. Each project of a workspace is also named with its own reason.
 */
function searchFailed(answer: SearchAnswer | "failed"): boolean {
	if (answer === "failed") return true;
	return "projects" in answer && answer.projects.length > 0 && answer.projects.every((project) => "error" in project);
}

/**
 * The groups of results an answer lists, in the list's order, and the projects that were not searched. Without a
 * workspace the answer holds the one project's results, which open in the app.
 */
function groupsOf(
	answer: SearchAnswer,
	statuses: string[],
	workspace: { projects: WorkspaceProjectView[]; selectedId?: string } | null,
): { groups: ResultGroup[]; notSearched: NotSearched[] } {
	if ("results" in answer) {
		return { groups: answer.results.length > 0 ? [{ statuses, results: answer.results }] : [], notSearched: [] };
	}
	return workspaceGroups(answer.projects, workspace?.projects ?? [], workspace?.selectedId);
}

/**
 * The groups of a workspace search in the list's order: the open project first, then the others in the order of the
 * workspace file. A project that found nothing has no group, and one that was not searched is named apart, with the
 * reason. Each project keeps the name the sidebar gives it.
 */
function workspaceGroups(
	answers: ProjectAnswer[],
	projects: WorkspaceProjectView[],
	openProjectId: string | undefined,
): { groups: ResultGroup[]; notSearched: NotSearched[] } {
	const ordered = [
		...answers.filter(({ projectId }) => projectId === openProjectId),
		...answers.filter(({ projectId }) => projectId !== openProjectId),
	];
	const groups: ResultGroup[] = [];
	const notSearched: NotSearched[] = [];
	for (const answer of ordered) {
		const name = projects.find(({ id }) => id === answer.projectId)?.name ?? answer.projectId;
		const owner = { id: answer.projectId, name };
		if ("error" in answer) {
			notSearched.push({ owner, reason: answer.error });
		} else if (answer.results.length > 0) {
			groups.push({
				owner,
				statuses: answer.statuses,
				// The open project's results open in this page; another project's are pages of that project.
				opensInAnotherPage: answer.projectId === openProjectId ? undefined : { base: projectPageBase(answer.projectId) },
				results: answer.results,
			});
		}
	}
	return { groups, notSearched };
}

/**
 * The projects of the workspace, other than the open one, whose names contain the text, ignoring case, in the sidebar's
 * order. A project the browser could not open is left out, as the sidebar does not link it either.
 */
function projectsNamed(projects: WorkspaceProjectView[], text: string, openProjectId?: string): WorkspaceProjectView[] {
	const wanted = text.toLowerCase();
	if (!wanted) return [];
	return projects.filter(
		(project) =>
			project.id !== openProjectId && !project.error && (project.name ?? project.id).toLowerCase().includes(wanted),
	);
}

/**
 * The options of the list in the order it shows them, which the arrow keys follow: the projects whose names match, then
 * each group's results by kind, tasks first, then documents and decisions, in the search's order within a kind.
 * `position` is an option's place in that order, and `size` the number of options. Each group also names its best
 * match, the first result of its search, by its position and its score.
 */
function arrangeList(projects: WorkspaceProjectView[], groups: ResultGroup[]) {
	let position = 0;
	const projectOptions = projects.map((project) => ({ project, position: position++ }));
	const groupOptions = groups.map((group) => {
		const bestMatch = group.results[0];
		let bestPosition = position;
		const kinds = RESULT_KIND_ORDER.flatMap((type) => {
			// The best match is the first result of its kind.
			if (type === bestMatch?.type) bestPosition = position;
			const entries = group.results
				.filter((result) => result.type === type)
				.map((result) => ({ result, position: position++ }));
			return entries.length > 0 ? [{ type, entries }] : [];
		});
		return { group, kinds, best: { position: bestPosition, score: bestMatch?.score ?? Number.POSITIVE_INFINITY } };
	});
	return { projects: projectOptions, groups: groupOptions, size: position };
}

type ArrangedList = ReturnType<typeof arrangeList>;

/**
 * The option chosen first: the first project whose name matches, so typing a project's name and Enter open it.
 * Otherwise the search's best match: the best of the groups' best matches has the lowest score, which the search of
 * every project computes the same way. A text of filters alone gives no scores, so then the first group's counts.
 */
function firstChoicePosition(list: ArrangedList): number {
	if (list.projects.length > 0) return 0;
	let best: { position: number; score: number } | undefined;
	for (const group of list.groups) {
		if (!best || group.best.score < best.score) best = group.best;
	}
	return best?.position ?? 0;
}

/** The id of the option at `position` in the list, which aria-activedescendant names while that option is chosen. */
function optionId(listboxId: string, position: number): string {
	return `${listboxId}-${position}`;
}

/** The ID a result shows; a document's is the one the Docs list shows (./path for a Markdown file). */
function recordIdOf(result: SearchResult): string {
	if (result.type === "task") return result.task.id;
	if (result.type === "document") return documentSelector(result.document);
	return result.decision.id;
}

function titleOf(result: SearchResult): string {
	if (result.type === "task") return result.task.title;
	if (result.type === "document") return result.document.title;
	return result.decision.title;
}

/** The mark of a result: a task's status against its project's statuses, a document's page, a decision's status. */
function markOf(result: SearchResult, statuses: string[]): ReactNode {
	if (result.type === "task") return <StatusMark status={result.task.status} statuses={statuses} />;
	if (result.type === "document") return <DocumentMark />;
	return <DecisionStatusMark status={result.decision.status} />;
}

/** A result's page among its project's pages: a task's on the Tasks layout `tasksPath`. */
function pagePathOf(result: SearchResult, tasksPath: string): string {
	if (result.type === "task") return createUrlPath(tasksPath, result.task.id, result.task.title);
	if (result.type === "document") return documentUrlPath(result.document);
	return createRecordUrlPath("/decisions", result.decision);
}

/** The attributes of an option's link, which SearchResultList builds once for each place in the list. */
type OptionLinkProps = Omit<ComponentProps<"a">, "href">;

/** The look of an option. The chosen one has the hover background and a bar in the focus color at its start. */
const OPTION_CLASS =
	"flex min-h-11 items-start gap-2.5 px-2.5 py-1.5 text-[13px] leading-5 text-ink aria-selected:bg-hover aria-selected:shadow-[inset_2px_0_0_var(--color-accent-strong)] lg:min-h-8";

interface SearchResultListProps {
	list: ArrangedList;
	tasksPath: string;
	listboxId: string;
	chosenPosition: number;
	chosenRef: Ref<HTMLAnchorElement>;
	/** Chooses the option at a place in the list, as the pointer moves over it. */
	onChoose: (position: number) => void;
	onOpen: (event: MouseEvent) => void;
}

/**
 * The listbox of results. All it shows follows from `list`; the dialog says only which option is chosen. Without a
 * workspace each kind has a caption. In a workspace a heading names each project and the marks tell the kinds apart,
 * so the kinds have no caption; each group of a kind keeps a name for screen readers, such as "Orchard Tasks".
 */
function SearchResultList({
	list,
	tasksPath,
	listboxId,
	chosenPosition,
	chosenRef,
	onChoose,
	onOpen,
}: SearchResultListProps) {
	const results = list.groups.flatMap(({ group }) => group.results);
	const idWidth = `${Math.min(ID_WIDTH_LIMIT, Math.max(0, ...results.map((result) => recordIdOf(result).length)))}ch`;
	const linkPropsAt = (position: number): OptionLinkProps => ({
		id: optionId(listboxId, position),
		role: "option",
		"aria-selected": position === chosenPosition,
		ref: position === chosenPosition ? chosenRef : undefined,
		// Out of the tab order: focus stays in the field, and the arrow keys or the pointer choose an option.
		tabIndex: -1,
		onMouseMove: () => onChoose(position),
		onClick: onOpen,
		// A press leaves focus in the field, as on the suggestions of ChipInput.
		onMouseDown: (event) => event.preventDefault(),
		className: OPTION_CLASS,
	});
	const projectsCaptionId = `${listboxId}-projects`;
	return (
		<div id={listboxId} role="listbox" aria-label="Search results">
			{list.projects.length > 0 && (
				<div role="group" aria-labelledby={projectsCaptionId}>
					<div role="presentation" id={projectsCaptionId} className="section-caption px-2.5 pt-2 pb-1.5">
						Projects
					</div>
					{list.projects.map(({ project, position }) => (
						<ProjectOption
							key={project.id}
							project={project}
							href={projectPageBase(project.id) + tasksPath}
							linkProps={linkPropsAt(position)}
						/>
					))}
				</div>
			)}
			{list.groups.map(({ group, kinds }) => {
				const { owner } = group;
				return (
					<Fragment key={owner?.id ?? "results"}>
						{owner && <GroupHeading owner={owner} />}
						{kinds.map(({ type, entries }) => {
							const captionId = `${listboxId}-${type}`;
							const groupName = owner
								? { "aria-label": `${owner.name} ${GROUP_CAPTIONS[type]}` }
								: { "aria-labelledby": captionId };
							return (
								<div key={type} role="group" {...groupName}>
									{!owner && (
										<div role="presentation" id={captionId} className="section-caption px-2.5 pt-2 pb-1.5">
											{GROUP_CAPTIONS[type]}
										</div>
									)}
									{entries.map(({ result, position }) => (
										<ResultOption
											key={position}
											result={result}
											statuses={group.statuses}
											opensInAnotherPage={group.opensInAnotherPage}
											tasksPath={tasksPath}
											idWidth={idWidth}
											linkProps={linkPropsAt(position)}
										/>
									))}
								</div>
							);
						})}
					</Fragment>
				);
			})}
		</div>
	);
}

/** The 16 px slot at the start of a row, one title line tall, where its mark sits. */
function MarkSlot({ children }: { children: ReactNode }) {
	return <span className="flex h-5 w-4 shrink-0 items-center justify-center">{children}</span>;
}

/**
 * The name above a project's results in a workspace, as a page's header names its project: the project's mark and
 * name. The name lines up with the rows below it, and a line separates the project from the one above.
 */
function GroupHeading({ owner }: { owner: GroupOwner }) {
	return (
		<div
			role="presentation"
			className="mt-2 flex min-w-0 items-start gap-2.5 border-t border-line-soft px-2.5 pt-3 pb-1 text-[13px] leading-5 font-medium text-ink first:mt-0 first:border-t-0 first:pt-2"
		>
			<MarkSlot>
				<ProjectMark id={owner.id} />
			</MarkSlot>
			<span className="min-w-0 truncate">{owner.name}</span>
		</div>
	);
}

/** A project whose name matches: a link to its Tasks page, as its row in the sidebar opens it, with its mark and name. */
function ProjectOption({
	project,
	href,
	linkProps,
}: {
	project: WorkspaceProjectView;
	href: string;
	linkProps: OptionLinkProps;
}) {
	return (
		<a href={href} {...linkProps}>
			<MarkSlot>
				<ProjectMark id={project.id} />
			</MarkSlot>
			<span className="min-w-0 flex-1 truncate">{project.name ?? project.id}</span>
		</a>
	);
}

interface ResultOptionProps {
	result: SearchResult;
	/** The statuses of the result's project, for the status mark of a task. */
	statuses: string[];
	/** Set when the result opens as a page of another project, under `base`; see ResultGroup. */
	opensInAnotherPage?: { base: string };
	tasksPath: string;
	/** The width of the ID, the same for every result, so the titles line up. */
	idWidth: string;
	linkProps: OptionLinkProps;
}

/**
 * One result, drawn as the mark of its kind, its ID and its title; the mark of a task or a decision is its status. The
 * mark and the ID are one title line tall, so they stay beside the first line of a title that wraps. A result of the
 * open project opens in the app: a task through TaskLink, as a list row opens it, a document or a decision through a
 * Link to its page. A result of another project is a plain link that loads its page, as the sidebar's rows for other
 * projects do: that project's pages have a router of their own.
 */
function ResultOption({ result, statuses, opensInAnotherPage, tasksPath, idWidth, linkProps }: ResultOptionProps) {
	const recordId = recordIdOf(result);
	const content = (
		<>
			<MarkSlot>{markOf(result, statuses)}</MarkSlot>
			<span
				className="shrink-0 truncate font-mono text-xs leading-5 text-ink-3"
				style={{ width: idWidth }}
				title={recordId}
			>
				{recordId}
			</span>
			<span className="min-w-0 flex-1 wrap-anywhere">{titleOf(result)}</span>
		</>
	);
	if (opensInAnotherPage) {
		return (
			<a href={opensInAnotherPage.base + pagePathOf(result, tasksPath)} {...linkProps}>
				{content}
			</a>
		);
	}
	if (result.type === "task") {
		return (
			<TaskLink task={result.task} {...linkProps}>
				{content}
			</TaskLink>
		);
	}
	return (
		<Link to={pagePathOf(result, tasksPath)} {...linkProps}>
			{content}
		</Link>
	);
}

/**
 * The projects that were not searched, after the results and outside the listbox, so the results of the others stay
 * listed above.
 */
function NotSearchedList({ entries, captionId }: { entries: NotSearched[]; captionId: string }) {
	return (
		<section aria-labelledby={captionId} className="mt-2 border-t border-line-soft pt-2">
			<h3 id={captionId} className="section-caption px-2.5 pb-1.5">
				Not searched
			</h3>
			<ul>
				{entries.map((entry) => (
					<NotSearchedEntry key={entry.owner.id} {...entry} />
				))}
			</ul>
		</section>
	);
}

/**
 * One project that was not searched: its name and the first line of the reason, cut on one line. The whole reason,
 * which can be long or run over several lines, opens below it with its line breaks and indents, as a status group of
 * the Tasks list opens: a button with the same chevron. Here the chevron sits at the end, so the mark and the name line
 * up with the results above.
 */
function NotSearchedEntry({ owner, reason }: NotSearched) {
	const [open, setOpen] = useState(false);
	const reasonId = useId();
	return (
		<li>
			<button
				type="button"
				aria-expanded={open}
				aria-controls={reasonId}
				onClick={() => setOpen(!open)}
				className="flex w-full min-w-0 items-start gap-2.5 rounded-control px-2.5 py-1 text-left text-[13px] leading-5 hover:bg-hover focus-ring"
			>
				<MarkSlot>
					<ProjectMark id={owner.id} />
				</MarkSlot>
				<span className="min-w-0 truncate font-medium text-ink-2">{owner.name}</span>
				<span className="min-w-0 flex-1 truncate text-xs text-ink-3">{open ? "" : reason.split("\n")[0]}</span>
				<svg
					viewBox="0 0 16 16"
					className={`mt-[3px] size-3.5 shrink-0 text-ink-3 transition-transform ${open ? "" : "-rotate-90"}`}
					aria-hidden="true"
				>
					<path
						d="m4 6 4 4 4-4"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</svg>
			</button>
			<p
				id={reasonId}
				hidden={!open}
				className="whitespace-pre-wrap wrap-anywhere pr-2.5 pb-1 pl-9 text-xs leading-5 text-ink-3"
			>
				{reason}
			</p>
		</li>
	);
}
