import { useCallback, useEffect, useRef, useState } from "react";
import type { Task } from "../../types";
import { sortTasks } from "../../utils/task-sorting.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { taskLinkLabel } from "../lib/task-links.ts";
import { NewButton, PageHeader } from "./PageHeader";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import TaskLastChange from "./TaskLastChange";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";
import { ROW_LAYOUTS, ROW_PADDING } from "./TaskList";
import { SECONDARY_BUTTON } from "./TaskPageLayout";
import TaskTags from "./TaskTags";

interface DraftsListProps {
	/** Opens the dialog that creates a draft. */
	onNewDraft: () => void;
	/** The configured statuses in workflow order. */
	statuses: string[];
	/** The configured priorities, highest first. */
	priorities?: string[];
	/** The configured projects. A draft's project is shown only while projects are configured. */
	projects?: string[];
	dateFormat?: string;
}

/**
 * The Drafts page: every draft as a row in the look of a Tasks list row, in the order `backlog draft list` prints them
 * (priority, then ID), each with Promote to task. Drafts are not part of the task data App holds, so the page reads
 * them itself, and reads them again on every drafts-updated event, which App sends after each refresh.
 */
export default function DraftsList({ onNewDraft, statuses, priorities, projects, dateFormat }: DraftsListProps) {
	const { apiClient } = useBrowserAccess();
	const openDraft = useOpenTask();
	// Null until the first read lands. A later read replaces the rows when it lands, so they stay on screen meanwhile.
	const [drafts, setDrafts] = useState<Task[] | null>(null);
	// A failed read replaces the rows with its message and Retry; a failed promotion keeps them and shows its message
	// above them.
	const [readError, setReadError] = useState<string | null>(null);
	const [promotionError, setPromotionError] = useState<string | null>(null);
	// Each read takes the next number, and only the newest read may change the page: an older read that lands late
	// would bring back a draft promoted since it started.
	const newestRead = useRef(0);
	// One promotion at a time: promotionInFlight turns away a second click before any render, and isPromoting dims
	// every Promote to task button meanwhile.
	const promotionInFlight = useRef(false);
	const [isPromoting, setIsPromoting] = useState(false);
	// Where keyboard focus can go when a promoted draft leaves the list.
	const newDraftButton = useRef<HTMLButtonElement>(null);
	const promoteButtons = useRef(new Map<string, HTMLButtonElement>());

	const loadDrafts = useCallback(async () => {
		const read = ++newestRead.current;
		try {
			const result = await apiClient.fetchDrafts();
			if (read !== newestRead.current) return;
			setDrafts(result);
			setReadError(null);
		} catch (error) {
			if (read !== newestRead.current) return;
			setReadError(error instanceof Error ? error.message : "Failed to load drafts");
		}
	}, [apiClient]);

	useEffect(() => {
		void loadDrafts();
		const reload = () => void loadDrafts();
		window.addEventListener("drafts-updated", reload);
		return () => window.removeEventListener("drafts-updated", reload);
	}, [loadDrafts]);

	const orderedDrafts = drafts === null ? [] : sortTasks(drafts, "priority", priorities);

	const promoteDraft = async (draft: Task) => {
		if (promotionInFlight.current) return;
		promotionInFlight.current = true;
		setIsPromoting(true);
		setPromotionError(null);
		// Once the draft has left the list, keyboard focus moves to the row after it, the row before it when it was the
		// last, or New draft when no draft is left, as the decision page moves focus when Accept and Reject go away.
		const index = orderedDrafts.findIndex((item) => item.id === draft.id);
		const neighbor = orderedDrafts[index + 1] ?? orderedDrafts[index - 1];
		try {
			await apiClient.promoteDraft(draft.id);
			// The draft is a task now, so the next read no longer lists it.
			await loadDrafts();
			(neighbor ? promoteButtons.current.get(neighbor.id) : newDraftButton.current)?.focus();
		} catch (error) {
			setPromotionError(error instanceof Error ? error.message : "Failed to promote draft");
		} finally {
			promotionInFlight.current = false;
			setIsPromoting(false);
		}
	};

	// Each row's Promote to task button hands itself over as it mounts, and null as it unmounts.
	const rememberPromoteButton = (id: string) => (button: HTMLButtonElement | null) => {
		if (button) promoteButtons.current.set(id, button);
		else promoteButtons.current.delete(id);
	};

	// IDs are drawn in the mono face, so a width in ch of the longest ID lines up the rows, as in TaskList.
	const idWidth = `${Math.max(0, ...orderedDrafts.map((draft) => draft.id.length))}ch`;

	return (
		<>
			<PageHeader title={APP_PAGES.drafts.label} count={drafts === null || readError ? undefined : drafts.length}>
				<div className="flex justify-end">
					<NewButton ref={newDraftButton} label="New draft" onClick={onNewDraft} />
				</div>
			</PageHeader>
			{readError ? (
				<div role="alert" className="panel-gutter py-10 text-center text-sm">
					<p className="text-blocked">{readError}</p>
					<button type="button" onClick={() => void loadDrafts()} className={`${SECONDARY_BUTTON} mt-3`}>
						Retry
					</button>
				</div>
			) : drafts === null ? (
				<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
					Loading drafts…
				</p>
			) : (
				<>
					{promotionError && (
						<p role="alert" className="border-b border-line-soft panel-gutter py-2.5 text-sm text-blocked">
							{promotionError}
						</p>
					)}
					{orderedDrafts.length === 0 ? (
						<p className="panel-gutter py-10 text-center text-sm text-ink-2">No drafts</p>
					) : (
						// As in TaskList: role="list" because Safari's VoiceOver drops the list semantics of a list without
						// bullets, and relative keeps the rows' screen-reader-only labels inside the list. Placed against the
						// page, they would stretch it and give the window a second scroll bar.
						<ul role="list" className="relative @container">
							{orderedDrafts.map((draft) => (
								<DraftRow
									key={draft.id}
									draft={draft}
									statuses={statuses}
									priorities={priorities}
									projects={projects}
									idWidth={idWidth}
									dateFormat={dateFormat}
									isPromoting={isPromoting}
									promoteButtonRef={rememberPromoteButton(draft.id)}
									onOpen={openDraft}
									onPromote={promoteDraft}
								/>
							))}
						</ul>
					)}
				</>
			)}
		</>
	);
}

interface DraftRowProps {
	draft: Task;
	statuses: string[];
	priorities?: string[];
	projects?: string[];
	/** The width of the ID column, the same on every row. */
	idWidth: string;
	dateFormat?: string;
	/** True while a draft is being promoted: Promote to task is dimmed, and a click on it is ignored, not queued. */
	isPromoting: boolean;
	/** Receives the row's Promote to task button, so the page can move keyboard focus to it. */
	promoteButtonRef: (button: HTMLButtonElement | null) => void;
	/** Opens the draft on a click elsewhere on its row; the row's title is a link that opens it by itself. */
	onOpen: (draft: Task) => void;
	onPromote: (draft: Task) => void;
}

/**
 * One draft in the look of a top-level row of the Tasks list (TaskRow in TaskList), built from the same parts and the
 * same grid: priority, ID, status mark and title, then DraftRowDetails. A list of 64rem or more shows the row on one
 * line and cuts a long title; a narrower list wraps the title and puts the details on a second line, under the ID.
 */
function DraftRow({
	draft,
	statuses,
	priorities,
	projects,
	idWidth,
	dateFormat,
	isPromoting,
	promoteButtonRef,
	onOpen,
	onPromote,
}: DraftRowProps) {
	return (
		// The line above the first row is the page header's.
		<li className="border-t border-line-soft first:border-t-0">
			{/* As on a Tasks row, the title link is the keyboard path to the draft and the way to open it in a new tab; a
			    plain click anywhere else on the row is a shortcut for the mouse. */}
			<div
				onClick={(event) => {
					if (isTaskOpeningClick(event)) onOpen(draft);
				}}
				className={`grid cursor-pointer items-start gap-x-2.5 gap-y-1 panel-gutter transition-colors duration-200 hover:bg-hover ${ROW_PADDING} ${ROW_LAYOUTS.topLevel.grid}`}
			>
				{/* Every cell of the first line is one title line tall, the details too, so the cells line up with the first
				    line of a title that wraps. */}
				<span className="flex h-5 items-center">
					<PriorityBars priority={draft.priority} priorities={priorities} />
				</span>
				<span className="font-mono text-xs leading-5 font-medium text-ink-3" style={{ width: idWidth }}>
					{draft.id}
				</span>
				<span className="flex h-5 items-center">
					{/* Draft is not a workflow status, so this is the dashed ring that marks a draft, as on its own page. */}
					<StatusMark status={draft.status} statuses={statuses} />
				</span>
				<div className="flex min-w-0">
					<TaskLink
						task={draft}
						title={draft.title}
						aria-label={taskLinkLabel(draft)}
						className="min-w-0 max-w-fit rounded-[4px] text-left text-sm font-medium text-ink wrap-anywhere focus-ring lg:text-[0.8125rem]/5 @5xl:truncate"
					>
						{draft.title}
					</TaskLink>
				</div>
				<DraftRowDetails
					draft={draft}
					projects={projects}
					dateFormat={dateFormat}
					isPromoting={isPromoting}
					promoteButtonRef={promoteButtonRef}
					onPromote={onPromote}
				/>
			</div>
		</li>
	);
}

/**
 * The details of a draft row, at its right or on its second line in a narrow list, as TaskRowDetails draws a task's:
 * tags, the first assignee and the last change, then Promote to task.
 */
function DraftRowDetails({
	draft,
	projects,
	dateFormat,
	isPromoting,
	promoteButtonRef,
	onPromote,
}: Pick<DraftRowProps, "draft" | "projects" | "dateFormat" | "isPromoting" | "promoteButtonRef" | "onPromote">) {
	const [firstAssignee, ...otherAssignees] = draft.assignee;
	return (
		<div
			className={`flex flex-wrap items-center gap-x-3 gap-y-1 @5xl:min-h-5 @5xl:flex-nowrap @5xl:justify-end ${ROW_LAYOUTS.topLevel.details}`}
		>
			{/* Hidden while empty, so a draft without tags starts its details under the ID, as the others do. */}
			<div className="flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden @5xl:flex-nowrap @5xl:justify-end">
				<TaskTags task={draft} projects={projects} />
			</div>
			<span
				className="min-w-0 truncate font-mono text-xs text-ink-2 empty:hidden @5xl:w-[6.5rem] @5xl:empty:block"
				title={draft.assignee.join(", ")}
			>
				{firstAssignee}
				{otherAssignees.length > 0 && <span className="text-ink-3"> +{otherAssignees.length}</span>}
			</span>
			<span className="whitespace-nowrap text-xs text-ink-3 @5xl:w-20 @5xl:text-right">
				<TaskLastChange task={draft} dateFormat={dateFormat} />
			</span>
			{/* Quiet, so it does not outweigh the title: no frame, and a hover fill that stands out from the row's. One title
			    line tall, so the row keeps the height of a Tasks row. aria-disabled, not disabled: the pressed button keeps
			    keyboard focus while the promotion runs. Screen readers hear the draft's ID after the label. */}
			<button
				ref={promoteButtonRef}
				type="button"
				aria-disabled={isPromoting || undefined}
				onClick={(event) => {
					// The click is the button's alone: on the row it would also open the draft.
					event.stopPropagation();
					onPromote(draft);
				}}
				className="ml-auto inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-[6px] px-1.5 text-xs font-medium text-ink-2 transition-colors duration-200 hover:bg-line hover:text-ink focus-ring aria-disabled:opacity-50"
			>
				Promote to task
				<span className="sr-only"> {draft.id}</span>
			</button>
		</div>
	);
}
