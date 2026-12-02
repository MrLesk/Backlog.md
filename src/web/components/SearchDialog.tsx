import {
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
import type { WorkspaceSearch } from "../../core/workspace-search";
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

/** What a search answers: the one project's results, or in a workspace every project's and the workspace's own. */
type SearchAnswer = { results: SearchResult[] } | { workspace: WorkspaceSearch };

/** A search that finished: the text it searched for, and its answer, or "failed". */
interface FinishedSearch {
	text: string;
	answer: SearchAnswer | "failed";
}

/** Whose results a group holds in a workspace: a project, with the name the sidebar gives it, or the workspace. */
type GroupOwner = { id: string; name: string } | "workspace";

/** The results of one Backlog folder: the one project's, or in a workspace a project's or the workspace's own. */
interface ResultGroup {
	/** Named above the results in a workspace; none for the one project searched without a workspace. */
	owner?: GroupOwner;
	/** The statuses of the results' project in workflow order, for the status marks of its tasks. */
	statuses: string[];
	/**
	 * The address the results' pages are under when a result opens as a page of its own: another project's, or the
	 * workspace's. None when the results open in this page's app, as the open project's do.
	 */
	pageBase?: string;
	results: SearchResult[];
}

/** A project, or the workspace's own records, that the search could not read, and why. */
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
 * searches every project and the workspace's own documents and decisions: the projects whose names match come first,
 * then the results grouped by project, the open project first, and last the projects the search could not read.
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
	const list = arrangeList(workspace ? projectsNamed(workspace.projects, text) : [], groups);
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

/**
 * The groups of a workspace search in the list's order: the open project first, then the order `backlog workspace
 * search` prints, which is the workspace's own records and then the projects in the order of the workspace file. One
 * that found nothing has no group, and one the search could not read is named apart, with the reason. Each project
 * keeps the name the sidebar gives it in `sidebarProjects`.
 */
function workspaceGroups(
	{ workspace, projects }: WorkspaceSearch,
	sidebarProjects: WorkspaceProjectView[],
	openProjectId: string | undefined,
): { groups: ResultGroup[]; notSearched: NotSearched[] } {
	const folders = [
		{ owner: "workspace" as GroupOwner, statuses: [] as string[], pageBase: "/workspace", search: workspace },
		...projects.map((project) => ({
			owner: { id: project.id, name: sidebarProjects.find(({ id }) => id === project.id)?.name ?? project.name },
			statuses: "error" in project ? [] : project.statuses,
			// The open project's results open in this page; another project's pages are pages of their own.
			pageBase: project.id === openProjectId ? undefined : projectPageBase(project.id),
			search: project,
		})),
	];
	const isOpenProject = ({ owner }: { owner: GroupOwner }) => owner !== "workspace" && owner.id === openProjectId;
	const ordered = [...folders.filter(isOpenProject), ...folders.filter((folder) => !isOpenProject(folder))];
	const groups: ResultGroup[] = [];
	const notSearched: NotSearched[] = [];
	for (const { search, ...group } of ordered) {
		if ("error" in search) notSearched.push({ owner: group.owner, reason: search.error });
		else if (search.results.length > 0) groups.push({ ...group, results: search.results });
	}
	return { groups, notSearched };
}

/**
 * The projects of the workspace whose names contain the text, as Find project matched them, in the sidebar's order. A
 * project the browser could not open is left out, as the sidebar does not link it either.
 */
function projectsNamed(projects: WorkspaceProjectView[], text: string): WorkspaceProjectView[] {
	const wanted = text.toLowerCase();
	if (!wanted) return [];
	return projects.filter((project) => !project.error && (project.name ?? project.id).toLowerCase().includes(wanted));
}

/**
 * The options of the list in the order it shows them, which the arrow keys follow: the projects whose names match, then
 * each group's results by kind, in the order `backlog search --plain` prints the kinds and in the search's order within
 * a kind. `position` is an option's place in that order, and `size` the number of options.
 */
function arrangeList(projects: WorkspaceProjectView[], groups: ResultGroup[]) {
	let position = 0;
	const projectOptions = projects.map((project) => ({ project, position: position++ }));
	const groupOptions = groups.map((group) => ({
		group,
		kinds: SEARCH_RESULT_TYPES.flatMap((type) => {
			const entries = group.results
				.filter((result) => result.type === type)
				.map((result) => ({ result, position: position++ }));
			return entries.length > 0 ? [{ type, entries }] : [];
		}),
	}));
	return { projects: projectOptions, groups: groupOptions, size: position };
}

type ArrangedList = ReturnType<typeof arrangeList>;

/**
 * The option chosen first: the first project whose name matches, so typing a project's name and Enter open it.
 * Otherwise the best match of the search. A group's first result is the best match of its project's search, and the
 * best of those has the lowest score, which the search of every project computes the same way. A text of filters alone
 * gives no scores, so then the first group's first result is the best match.
 */
function firstChoicePosition(list: ArrangedList): number {
	if (list.projects.length > 0) return 0;
	let best: { position: number; score: number } | undefined;
	for (const { group, kinds } of list.groups) {
		const bestOfGroup = kinds.flatMap(({ entries }) => entries).find(({ result }) => result === group.results[0]);
		const score = group.results[0]?.score ?? Number.POSITIVE_INFINITY;
		if (bestOfGroup && (!best || score < best.score)) best = { position: bestOfGroup.position, score };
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
 * The listbox of results. All it shows follows from `list`; the dialog says only which option is chosen. In a workspace
 * each group of kinds is named by its project and its kind, such as "Orchard Tasks", for screen readers.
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
	// IDs are drawn in mono, so a width in ch of the longest ID lines up every title, as in the Tasks list.
	const idWidth = `${Math.max(0, ...results.map((result) => recordIdOf(result).length))}ch`;
	const choice = (position: number): OptionChoice => ({
		id: optionId(listboxId, position),
		chosen: position === chosenPosition,
		chosenRef,
		onMouseMove: () => onChoose(position),
		onOpen,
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
							idWidth={idWidth}
							{...choice(position)}
						/>
					))}
				</div>
			)}
			{list.groups.map(({ group, kinds }, index) => {
				const headingId = `${listboxId}-group-${index}`;
				const owner = group.owner;
				return (
					<Fragment key={owner === undefined ? "results" : owner === "workspace" ? owner : `project-${owner.id}`}>
						{owner && <GroupHeading id={headingId} owner={owner} />}
						{kinds.map(({ type, entries }) => {
							const captionId = `${headingId}-${type}`;
							return (
								<div key={type} role="group" aria-labelledby={owner ? `${headingId} ${captionId}` : captionId}>
									<div role="presentation" id={captionId} className="section-caption px-2.5 pt-2 pb-1.5">
										{GROUP_CAPTIONS[type]}
									</div>
									{entries.map(({ result, position }) => (
										<ResultOption
											key={position}
											result={result}
											statuses={group.statuses}
											pageBase={group.pageBase}
											tasksPath={tasksPath}
											idWidth={idWidth}
											{...choice(position)}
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

/**
 * The name above a group's results in a workspace, as a page's header names what the page belongs to: a project's mark
 * and name, or Workspace without a mark, because a mark means a project. A line separates it from the group above.
 */
function GroupHeading({ id, owner }: { id: string; owner: GroupOwner }) {
	return (
		<div
			role="presentation"
			id={id}
			className="mt-2 flex min-w-0 items-center gap-1.5 border-t border-line-soft px-2.5 pt-3 text-[13px] font-medium text-ink-2 first:mt-0 first:border-t-0 first:pt-2"
		>
			{owner === "workspace" ? (
				"Workspace"
			) : (
				<>
					<ProjectMark id={owner.id} />
					<span className="truncate">{owner.name}</span>
				</>
			)}
		</div>
	);
}

/** How an option is chosen and opened, the same for a project and for a result. */
interface OptionChoice {
	id: string;
	chosen: boolean;
	chosenRef: Ref<HTMLAnchorElement>;
	onMouseMove: () => void;
	onOpen: (event: MouseEvent) => void;
}

/**
 * The attributes of an option's link: its role, its place out of the tab order and its look. The chosen option has the
 * hover background and a bar in the focus color at its start.
 */
function optionProps({ id, chosen, chosenRef, onMouseMove, onOpen }: OptionChoice) {
	return {
		id,
		role: "option",
		"aria-selected": chosen,
		ref: chosen ? chosenRef : undefined,
		// Out of the tab order: focus stays in the field, and the arrow keys or the pointer choose an option.
		tabIndex: -1,
		onMouseMove,
		onClick: onOpen,
		// A press leaves focus in the field, as on the suggestions of ChipInput.
		onMouseDown: (event: MouseEvent) => event.preventDefault(),
		className:
			"flex min-h-11 items-start gap-2.5 px-2.5 py-1.5 text-[13px] leading-5 text-ink aria-selected:bg-hover aria-selected:shadow-[inset_2px_0_0_var(--color-accent-strong)] lg:min-h-8",
	};
}

/**
 * What an option shows: a mark, an ID in mono and a title. The mark and the ID are one title line tall, so they stay
 * beside the first line of a title that wraps.
 */
function OptionContent({
	mark,
	recordId,
	idWidth,
	title,
}: {
	mark: ReactNode;
	recordId: string;
	idWidth: string;
	title: string;
}) {
	return (
		<>
			<span className="flex h-5 w-4 shrink-0 items-center justify-center">{mark}</span>
			<span
				className="max-w-[40%] shrink-0 truncate font-mono text-xs leading-5 text-ink-3"
				style={{ width: idWidth }}
				title={recordId || undefined}
			>
				{recordId}
			</span>
			<span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
		</>
	);
}

/**
 * A project whose name matches: a link to its Tasks page, as its row in the sidebar opens it, with its mark and name.
 * The ID stays empty, so the name lines up with the titles of the results.
 */
function ProjectOption({
	project,
	href,
	idWidth,
	...choice
}: OptionChoice & { project: WorkspaceProjectView; href: string; idWidth: string }) {
	return (
		<a href={href} {...optionProps(choice)}>
			<OptionContent
				mark={<ProjectMark id={project.id} />}
				recordId=""
				idWidth={idWidth}
				title={project.name ?? project.id}
			/>
		</a>
	);
}

interface ResultOptionProps extends OptionChoice {
	result: SearchResult;
	/** The statuses of the result's project, for the status mark of a task. */
	statuses: string[];
	/** Where the result's page is when it opens as a page of its own; none when it opens in this page's app. */
	pageBase?: string;
	tasksPath: string;
	/** The width of the ID, the same for every option, so the titles line up. */
	idWidth: string;
}

/**
 * One result, drawn as the mark of its kind, its ID and its title; the mark of a task or a decision is its status. A
 * result of the open project opens in the app: a task through TaskLink, as a list row opens it, a document or a
 * decision through a Link to its page. A result of another project, or of the workspace's own records, is a plain link
 * that loads its page, as the sidebar's rows for other projects and for the workspace's records do: those pages have a
 * router of their own.
 */
function ResultOption({ result, statuses, pageBase, tasksPath, idWidth, ...choice }: ResultOptionProps) {
	const props = optionProps(choice);
	const content = (
		<OptionContent
			mark={markOf(result, statuses)}
			recordId={recordIdOf(result)}
			idWidth={idWidth}
			title={titleOf(result)}
		/>
	);
	if (pageBase !== undefined) {
		return (
			<a href={pageBase + pagePathOf(result, tasksPath)} {...props}>
				{content}
			</a>
		);
	}
	if (result.type === "task") {
		return (
			<TaskLink task={result.task} {...props}>
				{content}
			</TaskLink>
		);
	}
	return (
		<Link to={pagePathOf(result, tasksPath)} {...props}>
			{content}
		</Link>
	);
}

/**
 * The projects, and the workspace's own records, that the search could not read, after the results and outside the
 * listbox: each with its name and, below it, the reason, so the results of the others stay listed above. A reason can
 * run over several lines, such as the warning that names duplicate task IDs and their files, so its line breaks and
 * indents stay as written.
 */
function NotSearchedList({ entries, captionId }: { entries: NotSearched[]; captionId: string }) {
	return (
		<section aria-labelledby={captionId} className="mt-2 border-t border-line-soft pt-2">
			<h3 id={captionId} className="section-caption px-2.5 pb-1.5">
				Not searched
			</h3>
			<ul>
				{entries.map(({ owner, reason }) => (
					<li
						key={owner === "workspace" ? owner : `project-${owner.id}`}
						className="flex items-start gap-2.5 px-2.5 py-1 text-[13px] leading-5"
					>
						<span className="flex h-5 w-4 shrink-0 items-center justify-center">
							{owner !== "workspace" && <ProjectMark id={owner.id} />}
						</span>
						<div className="min-w-0 flex-1">
							<p className="font-medium text-ink-2">{owner === "workspace" ? "Workspace" : owner.name}</p>
							<p className="whitespace-pre-wrap wrap-anywhere text-xs leading-5 text-ink-3">{reason}</p>
						</div>
					</li>
				))}
			</ul>
		</section>
	);
}
