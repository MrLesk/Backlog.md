import { type KeyboardEvent, type MouseEvent, type ReactNode, type Ref, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { SearchResult, SearchResultType } from "../../types";
import { documentSelector } from "../../utils/document-id";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { parseSearchCommandQuery } from "../utils/search-command-query";
import { createRecordUrlPath, documentUrlPath } from "../utils/urlHelpers";
import { DecisionStatusMark } from "./DecisionStatus";
import { DocumentMark } from "./DocumentationIndex";
import Modal from "./Modal";
import StatusMark from "./StatusMark";
import TaskLink from "./TaskLink";

/** The search asks for its 15 best matches, and the dialog lists all of them. */
const RESULT_LIMIT = 15;

/** How long typing pauses before the search runs. */
const TYPING_PAUSE_MS = 200;

/** The caption of each kind of result: the name of the page that lists that kind. */
/** The order of the kind groups: tasks, then documents, then decisions. */
const RESULT_KIND_ORDER: SearchResultType[] = ["task", "document", "decision"];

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
	/** The project's statuses in workflow order, for the status marks of task results. */
	statuses: string[];
	onClose: () => void;
}

/**
 * Search, in a dialog over the page: the search field, a line that says how the search is going, and the results grouped
 * by kind. The field is a combobox and the results are its listbox, as in ChipInput: focus stays in the field, the arrow
 * keys or the pointer choose a result, and Enter opens it. Each result is a link, so a click opens it as a list row does,
 * and Ctrl or Cmd-click or a middle click opens it in a new tab.
 */
export default function SearchDialog({ query, onQueryChange, statuses, onClose }: SearchDialogProps) {
	const { apiClient } = useBrowserAccess();
	const fieldRef = useRef<HTMLInputElement>(null);
	const chosenRef = useRef<HTMLAnchorElement>(null);
	const listboxId = useId();
	const text = query.trim();
	// The text the dialog opened with: the last search, which runs again at once.
	const openingText = useRef(text);
	// The text an Enter was pressed for while that text was still being searched.
	const enterPressedFor = useRef<string | null>(null);
	// The last search that finished: the text it searched for, and its results, or "failed".
	const [lastSearch, setLastSearch] = useState<{ text: string; results: SearchResult[] | "failed" } | null>(null);
	// The place in the list of the result that Enter opens.
	const [chosenPosition, setChosenPosition] = useState(0);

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
			let results: SearchResult[] | "failed";
			try {
				results = await apiClient.search(searchRequestOf(text));
			} catch (error) {
				console.error("Search failed:", error);
				results = "failed";
			}
			if (cancelled) return;
			setLastSearch({ text, results });
			// The best match is chosen, so Enter opens it.
			setChosenPosition(results === "failed" ? 0 : bestMatchPosition(results));
		}, pause);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [apiClient, text]);

	// An Enter pressed while the text was being searched opens that text's best match once its answer lands, and
	// nothing when the search found nothing.
	useEffect(() => {
		if (!lastSearch || lastSearch.text !== enterPressedFor.current) return;
		enterPressedFor.current = null;
		chosenRef.current?.click();
	}, [lastSearch]);

	const searching = text !== "" && lastSearch?.text !== text;
	// The last results stay listed while the next search runs, so the list does not flicker while the person types.
	const results = text && lastSearch && lastSearch.results !== "failed" ? lastSearch.results : [];
	const failed = !searching && text !== "" && lastSearch?.results === "failed";
	const message = searching
		? "Searching…"
		: failed
			? "Search failed"
			: text && results.length === 0
				? "No matching results"
				: "";
	const listed = results.length > 0;

	// The chosen result stays in view while the arrow keys move through a long list.
	useEffect(() => {
		chosenRef.current?.scrollIntoView?.({ block: "nearest" });
	}, [chosenPosition, lastSearch]);

	const handleFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing) return;
		if ((event.key === "ArrowDown" || event.key === "ArrowUp") && listed) {
			event.preventDefault();
			const step = event.key === "ArrowDown" ? 1 : -1;
			setChosenPosition((chosenPosition + step + results.length) % results.length);
		} else if (event.key === "Enter" && searching) {
			// The results on screen are those of older text, so the best match of this text opens when its answer lands.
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

	// A plain click opens a result here, in the app, so the dialog closes. It closes inside the click, so focus is back
	// on what opened search before App mounts the task page, which gives focus back there when it closes. A click that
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
			{listed && (
				<SearchResultList
					results={results}
					statuses={statuses}
					listboxId={listboxId}
					chosenPosition={chosenPosition}
					chosenRef={chosenRef}
					onChoose={setChosenPosition}
					onOpen={closeWhenOpeningHere}
				/>
			)}
		</Modal>
	);
}

/** The id of the result at `position` in the list, which aria-activedescendant names while that result is chosen. */
function optionId(listboxId: string, position: number): string {
	return `${listboxId}-${position}`;
}

/** The ID a result shows; a document's is the one the Docs list shows (./path for a Markdown file). */
function recordIdOf(result: SearchResult): string {
	if (result.type === "task") return result.task.id;
	if (result.type === "document") return documentSelector(result.document);
	return result.decision.id;
}

/**
 * The results by kind, in the order `backlog search --plain` prints the kinds, and in the search's order within a kind.
 * `position` is a result's place in the list: the order the arrow keys follow.
 */
function groupByKind(results: SearchResult[]) {
	let position = 0;
	return RESULT_KIND_ORDER.flatMap((type) => {
		const entries = results
			.filter((result) => result.type === type)
			.map((result) => ({ result, position: position++ }));
		return entries.length > 0 ? [{ type, entries }] : [];
	});
}

/** Where the search's best match, its first result, is in the list, which groups the results by kind. */
function bestMatchPosition(results: SearchResult[]): number {
	const listed = groupByKind(results).flatMap(({ entries }) => entries);
	return listed.find(({ result }) => result === results[0])?.position ?? 0;
}

interface SearchResultListProps {
	results: SearchResult[];
	statuses: string[];
	listboxId: string;
	chosenPosition: number;
	chosenRef: Ref<HTMLAnchorElement>;
	/** Chooses the result at a place in the list, as the pointer moves over it. */
	onChoose: (position: number) => void;
	onOpen: (event: MouseEvent) => void;
}

/**
 * The listbox of results. All it shows follows from `results`; the dialog says only which result is chosen. It takes
 * the height left in the dialog and scrolls on its own, so the field above it stays in view.
 */
function SearchResultList({
	results,
	statuses,
	listboxId,
	chosenPosition,
	chosenRef,
	onChoose,
	onOpen,
}: SearchResultListProps) {
	// IDs are drawn in mono, so a width in ch of the longest ID lines up every title, as in the Tasks list.
	const idWidth = `${Math.max(...results.map((result) => recordIdOf(result).length))}ch`;
	return (
		<div
			id={listboxId}
			role="listbox"
			aria-label="Search results"
			className="min-h-0 overflow-y-auto overscroll-contain"
		>
			{groupByKind(results).map(({ type, entries }) => {
				const captionId = `${listboxId}-${type}`;
				return (
					<div key={type} role="group" aria-labelledby={captionId}>
						<div role="presentation" id={captionId} className="section-caption px-2.5 pt-2 pb-1.5">
							{GROUP_CAPTIONS[type]}
						</div>
						{entries.map(({ result, position }) => (
							<ResultOption
								key={position}
								result={result}
								statuses={statuses}
								id={optionId(listboxId, position)}
								chosen={position === chosenPosition}
								chosenRef={chosenRef}
								idWidth={idWidth}
								onMouseMove={() => onChoose(position)}
								onOpen={onOpen}
							/>
						))}
					</div>
				);
			})}
		</div>
	);
}

interface ResultOptionProps {
	result: SearchResult;
	statuses: string[];
	id: string;
	chosen: boolean;
	chosenRef: Ref<HTMLAnchorElement>;
	/** The width of the ID, the same for every result, so the titles line up. */
	idWidth: string;
	onMouseMove: () => void;
	onOpen: (event: MouseEvent) => void;
}

/**
 * One result: its link, a TaskLink for a task and a Link to its page for a document or a decision, drawn as the mark of
 * its kind, its ID and its title. The mark of a task or a decision is its status. The chosen result has the hover
 * background and a bar in the focus color at its start.
 */
function ResultOption({ result, statuses, id, chosen, chosenRef, idWidth, onMouseMove, onOpen }: ResultOptionProps) {
	const recordId = recordIdOf(result);
	const optionProps = {
		id,
		role: "option",
		"aria-selected": chosen,
		ref: chosen ? chosenRef : undefined,
		// Out of the tab order: focus stays in the field, and the arrow keys or the pointer choose a result.
		tabIndex: -1,
		onMouseMove,
		onClick: onOpen,
		// A press leaves focus in the field, as on the suggestions of ChipInput.
		onMouseDown: (event: MouseEvent) => event.preventDefault(),
		className:
			"flex min-h-11 items-start gap-2.5 px-2.5 py-1.5 text-[13px] leading-5 text-ink aria-selected:bg-hover aria-selected:shadow-[inset_2px_0_0_var(--color-accent-strong)] lg:min-h-8",
	};
	const content = (mark: ReactNode, title: string) => (
		<>
			{/* The mark and the ID are one title line tall, so they stay beside the first line of a title that wraps. */}
			<span className="flex h-5 w-4 shrink-0 items-center justify-center">{mark}</span>
			<span
				className="max-w-[40%] shrink-0 truncate font-mono text-xs leading-5 text-ink-3"
				style={{ width: idWidth }}
				title={recordId}
			>
				{recordId}
			</span>
			<span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
		</>
	);
	if (result.type === "task") {
		return (
			<TaskLink task={result.task} {...optionProps}>
				{content(<StatusMark status={result.task.status} statuses={statuses} />, result.task.title)}
			</TaskLink>
		);
	}
	if (result.type === "document") {
		return (
			<Link to={documentUrlPath(result.document)} {...optionProps}>
				{content(<DocumentMark />, result.document.title)}
			</Link>
		);
	}
	return (
		<Link to={createRecordUrlPath("/decisions", result.decision)} {...optionProps}>
			{content(<DecisionStatusMark status={result.decision.status} />, result.decision.title)}
		</Link>
	);
}
