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
import type { WorkspaceProjectSearch, WorkspaceSearch } from "../../core/workspace-search";
import { SEARCH_RESULT_TYPES, type SearchResult, type SearchResultType } from "../../types";
import { documentSelector } from "../../utils/document-id";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { fetchWorkspaceSearch } from "../lib/api";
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
 * The search asks for its 15 best matches, and the dialog lists all of them. In a workspace that is 15 for each project
 * and 15 for the workspace's own records, as `backlog workspace search --limit 15` lists them.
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

/** The caption of each kind of result: the name of the page that lists that kind. */
const GROUP_CAPTIONS: Record<SearchResultType, string> = {
	task: APP_PAGES.tasks.label,
	document: APP_PAGES.documents.label,
	decision: APP_PAGES.decisions.label,
};

/**
 * Why the results of a project the browser does not serve are not listed: the workspace file gained it after the
 * browser started, so its pages would not open.
 */
const RESTART_TO_OPEN = "Restart backlog browser to open this project.";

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

/** What a search answers: the one project's results, or in a workspace every project's and the workspace's own. */
type SearchAnswer = { results: SearchResult[] } | { workspace: WorkspaceSearch };

/** A search that finished: the text it searched for, and its answer, or "failed". */
interface FinishedSearch {
	text: string;
	answer: SearchAnswer | "failed";
}

/**
 * Whose results a group holds in a workspace, named as a page's header names its owner: a project, by its key and the
 * name the sidebar gives it, or the workspace itself, which has no key and no mark.
 */
interface GroupOwner {
	/** The project's key in the workspace file, which picks the color of its mark. */
	id?: string;
	name: string;
}

const WORKSPACE_OWNER: GroupOwner = { name: "Workspace" };

/** The results of one Backlog folder: the one project's, or in a workspace a project's or the workspace's own. */
interface ResultGroup {
	/** Named above the results in a workspace; none for the one project searched without a workspace. */
	owner?: GroupOwner;
	/** The statuses of the results' project in workflow order, for the status marks of its tasks. */
	statuses: string[];
	/**
	 * Set when the results belong to another project or to the workspace itself: they open as pages of their own, which
	 * a plain link loads, under `base` ("/projects/<key>" or "/workspace"). Not set for the results of the open project,
	 * which open in this page's app, as all results do without a workspace.
	 */
	opensInAnotherPage?: { base: string };
	results: SearchResult[];
}

/** A project, or the workspace's own records, whose results the dialog does not list, and why. */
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
	 * workspace each project's statuses come with the search.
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
 * Without a workspace it searches the one project, and the results are grouped by kind. In a workspace one request
 * searches every project and the workspace's own documents and decisions: the other projects whose names match come
 * first, then the results grouped by project, the open project first, and last the projects the search could not read.
 */
export default function SearchDialog({ query, onQueryChange, statuses, tasksPath, onClose }: SearchDialogProps) {
	const { apiClient } = useBrowserAccess();
	const workspace = useWorkspace();
	const inWorkspace = workspace !== null;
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
			let answer: SearchAnswer | "failed";
			try {
				const request = searchRequestOf(text);
				answer = inWorkspace
					? { workspace: await fetchWorkspaceSearch(request) }
					: { results: await apiClient.search(request) };
			} catch (error) {
				console.error("Search failed:", error);
				answer = "failed";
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
	const failed = !searching && text !== "" && lastSearch?.answer === "failed";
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
				// The results and what could not be searched take the height left in the dialog and scroll together, so the
				// field above stays in view and a long reason cannot squeeze the results out.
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
 * The groups of results an answer lists, in the list's order, and what the search could not read. Without a workspace
 * the answer holds the one project's results, which open in the app.
 */
function groupsOf(
	answer: SearchAnswer,
	statuses: string[],
	workspace: { projects: WorkspaceProjectView[]; selectedId?: string } | null,
): { groups: ResultGroup[]; notSearched: NotSearched[] } {
	if ("results" in answer) {
		return { groups: answer.results.length > 0 ? [{ statuses, results: answer.results }] : [], notSearched: [] };
	}
	return workspaceGroups(answer.workspace, workspace?.projects ?? [], workspace?.selectedId);
}

/** A Backlog folder of a workspace search with what its group needs: its results, or why it has none to list. */
type Folder = Omit<ResultGroup, "results"> & {
	owner: GroupOwner;
	search: { results: SearchResult[] } | { error: string };
};

/**
 * The groups of a workspace search in the list's order: the open project first, then the order `backlog workspace
 * search` prints, which is the workspace's own records and then the projects in the order of the workspace file. One
 * that found nothing has no group, and one the dialog cannot list is named apart, with the reason.
 */
function workspaceGroups(
	search: WorkspaceSearch,
	browserProjects: WorkspaceProjectView[],
	openProjectId: string | undefined,
): { groups: ResultGroup[]; notSearched: NotSearched[] } {
	const folders: Folder[] = [
		{ owner: WORKSPACE_OWNER, statuses: [], opensInAnotherPage: { base: "/workspace" }, search: search.workspace },
		...search.projects.map((project) => projectFolder(project, browserProjects, openProjectId)),
	];
	const isOpenProject = ({ owner }: Folder) => owner.id !== undefined && owner.id === openProjectId;
	const ordered = [...folders.filter(isOpenProject), ...folders.filter((folder) => !isOpenProject(folder))];
	const groups: ResultGroup[] = [];
	const notSearched: NotSearched[] = [];
	for (const { search: folderSearch, ...group } of ordered) {
		if ("error" in folderSearch) notSearched.push({ owner: group.owner, reason: folderSearch.error });
		else if (folderSearch.results.length > 0) groups.push({ ...group, results: folderSearch.results });
	}
	return { groups, notSearched };
}

/**
 * A project of a workspace search as the dialog lists it, under the name the browser's list of projects gives it. The
 * open project's results open in this page, another project's as pages of their own. A project missing from that list
 * came into the workspace file after the browser started, so the browser does not serve its pages, and its results are
 * not listed.
 */
function projectFolder(
	project: WorkspaceProjectSearch,
	browserProjects: WorkspaceProjectView[],
	openProjectId: string | undefined,
): Folder {
	const listed = browserProjects.find(({ id }) => id === project.id);
	return {
		owner: { id: project.id, name: listed?.name ?? project.name },
		statuses: "error" in project ? [] : project.statuses,
		opensInAnotherPage: project.id === openProjectId ? undefined : { base: projectPageBase(project.id) },
		search: listed ? project : { error: RESTART_TO_OPEN },
	};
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
 * each group's results by kind, in the order `backlog search --plain` prints the kinds and in the search's order within
 * a kind. `position` is an option's place in that order, and `size` the number of options. Each group also names its
 * best match, the first result of its search, by its position and its score.
 */
function arrangeList(projects: WorkspaceProjectView[], groups: ResultGroup[]) {
	let position = 0;
	const projectOptions = projects.map((project) => ({ project, position: position++ }));
	const groupOptions = groups.map((group) => {
		const bestMatch = group.results[0];
		let bestPosition = position;
		const kinds = SEARCH_RESULT_TYPES.flatMap((type) => {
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

/** A result's page among its project's pages or the workspace's: a task's on the Tasks layout `tasksPath`. */
function pagePathOf(result: SearchResult, tasksPath: string): string {
	if (result.type === "task") return createUrlPath(tasksPath, result.task.id, result.task.title);
	if (result.type === "document") return documentUrlPath(result.document);
	return createRecordUrlPath("/decisions", result.decision);
}

/** A key for a group or an entry of an owner, unique in the dialog. */
function ownerKey(owner: GroupOwner): string {
	return owner.id === undefined ? "workspace" : `project-${owner.id}`;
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
					<Fragment key={owner ? ownerKey(owner) : "results"}>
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

/** The 16 px slot at the start of a row, one title line tall: a mark, or nothing where the row has none. */
function MarkSlot({ children }: { children?: ReactNode }) {
	return <span className="flex h-5 w-4 shrink-0 items-center justify-center">{children}</span>;
}

/**
 * The name above a group's results in a workspace, as a page's header names its owner: a project's mark and name, or
 * Workspace with its mark slot empty, because a mark means a project. The name lines up with the rows below it, and a
 * line separates the group from the one above.
 */
function GroupHeading({ owner }: { owner: GroupOwner }) {
	return (
		<div
			role="presentation"
			className="mt-2 flex min-w-0 items-start gap-2.5 border-t border-line-soft px-2.5 pt-3 pb-1 text-[13px] leading-5 font-medium text-ink first:mt-0 first:border-t-0 first:pt-2"
		>
			<MarkSlot>{owner.id !== undefined && <ProjectMark id={owner.id} />}</MarkSlot>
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
	/** Set when the result opens as a page of its own, under `base`; see ResultGroup. */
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
 * Link to its page. A result of another project, or of the workspace's own records, is a plain link that loads its
 * page, as the sidebar's rows for other projects and for the workspace's records do: those pages have a router of
 * their own.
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
 * The projects, and the workspace's own records, whose results the dialog does not list, after the results and outside
 * the listbox, so the results of the others stay listed above.
 */
function NotSearchedList({ entries, captionId }: { entries: NotSearched[]; captionId: string }) {
	return (
		<section aria-labelledby={captionId} className="mt-2 border-t border-line-soft pt-2">
			<h3 id={captionId} className="section-caption px-2.5 pb-1.5">
				Not searched
			</h3>
			<ul>
				{entries.map((entry) => (
					<NotSearchedEntry key={ownerKey(entry.owner)} {...entry} />
				))}
			</ul>
		</section>
	);
}

/**
 * One project, or the workspace's records, that is not searched: its name and the first line of the reason, cut on one
 * line. The whole reason, which can run over several lines, such as the warning that lists duplicate task IDs and their
 * files, opens below it with its line breaks and indents, as a status group of the Tasks list opens: a button with the
 * same chevron. Here the chevron sits at the end, so the mark and the name line up with the results above.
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
				<MarkSlot>{owner.id !== undefined && <ProjectMark id={owner.id} />}</MarkSlot>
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
			<p id={reasonId} hidden={!open} className="whitespace-pre-wrap wrap-anywhere pr-2.5 pb-1 pl-9 text-xs leading-5 text-ink-3">
				{reason}
			</p>
		</li>
	);
}
