import { useCallback, useEffect, useRef, useState } from "react";
import type { Task } from "../../types";
import { sortTasks } from "../../utils/task-sorting.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { taskLinkLabel } from "../lib/task-links.ts";
import { PageHeader } from "./PageHeader";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "./TaskLink";
import { NEW_BUTTON, NewButtonIcon, SECONDARY_BUTTON } from "./TaskPageLayout";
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
	const [error, setError] = useState<string | null>(null);
	// One promotion at a time: promotionInFlight turns away a second click before any render, and isPromoting dims
	// every Promote to task button meanwhile.
	const promotionInFlight = useRef(false);
	const [isPromoting, setIsPromoting] = useState(false);

	const loadDrafts = useCallback(async () => {
		try {
			setDrafts(await apiClient.fetchDrafts());
			setError(null);
		} catch (loadError) {
			setError(loadError instanceof Error ? loadError.message : "Failed to load drafts");
		}
	}, [apiClient]);

	useEffect(() => {
		void loadDrafts();
		const reload = () => void loadDrafts();
		window.addEventListener("drafts-updated", reload);
		return () => window.removeEventListener("drafts-updated", reload);
	}, [loadDrafts]);

	const promoteDraft = async (draft: Task) => {
		if (promotionInFlight.current) return;
		promotionInFlight.current = true;
		setIsPromoting(true);
		try {
			await apiClient.promoteDraft(draft.id);
			// The draft is a task now, so the next read no longer lists it.
			await loadDrafts();
		} catch (promoteError) {
			setError(promoteError instanceof Error ? promoteError.message : "Failed to promote draft");
		} finally {
			promotionInFlight.current = false;
			setIsPromoting(false);
		}
	};

	// IDs are drawn in the mono face, so a width in ch of the longest ID lines up the rows, as in TaskList.
	const idWidth = `${Math.max(0, ...(drafts ?? []).map((draft) => draft.id.length))}ch`;

	return (
		<>
			<PageHeader title={APP_PAGES.drafts.label} count={drafts === null || error ? undefined : drafts.length}>
				<div className="flex justify-end">
					<button type="button" onClick={onNewDraft} className={NEW_BUTTON}>
						<NewButtonIcon />
						New draft
					</button>
				</div>
			</PageHeader>
			{error ? (
				<div role="alert" className="panel-gutter py-10 text-center text-sm">
					<p className="text-blocked">{error}</p>
					<button type="button" onClick={() => void loadDrafts()} className={`${SECONDARY_BUTTON} mt-3`}>
						Retry
					</button>
				</div>
			) : drafts === null ? (
				<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
					Loading drafts…
				</p>
			) : drafts.length === 0 ? (
				<p className="panel-gutter py-10 text-center text-sm text-ink-2">No drafts</p>
			) : (
				// As in TaskList: role="list" because Safari's VoiceOver drops the list semantics of a list without bullets,
				// and relative keeps the rows' screen-reader-only labels inside the list. Placed against the page, they
				// would stretch it and give the window a second scroll bar.
				<ul role="list" className="relative @container">
					{sortTasks(drafts, "priority", priorities).map((draft) => (
						<DraftRow
							key={draft.id}
							draft={draft}
							statuses={statuses}
							priorities={priorities}
							projects={projects}
							idWidth={idWidth}
							dateFormat={dateFormat}
							isPromoting={isPromoting}
							onOpen={openDraft}
							onPromote={promoteDraft}
						/>
					))}
				</ul>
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
	/** True while any draft is being promoted: Promote to task waits until it ends. */
	isPromoting: boolean;
	/** Opens the draft on a click elsewhere on its row; the row's title is a link that opens it by itself. */
	onOpen: (draft: Task) => void;
	onPromote: (draft: Task) => void;
}

/**
 * One draft in the look of a top-level row of the Tasks list (TaskRow in TaskList), built from the same parts:
 * priority, ID, status mark and title, then DraftRowDetails. A list of 64rem or more shows the row on one line and
 * cuts a long title; a narrower list wraps the title and puts the details on a second line, under the ID.
 */
function DraftRow({
	draft,
	statuses,
	priorities,
	projects,
	idWidth,
	dateFormat,
	isPromoting,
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
				className="grid cursor-pointer grid-cols-[14px_auto_14px_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1 panel-gutter py-2.5 transition-colors duration-200 hover:bg-hover @5xl:grid-cols-[14px_auto_14px_minmax(0,1fr)_auto] @5xl:items-center @5xl:py-2"
			>
				{/* The marks and the ID are one title line tall, so they stay beside the first line of a title that wraps. */}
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
					onPromote={onPromote}
				/>
			</div>
		</li>
	);
}

/**
 * The details of a draft row, at its right or on its second line in a narrow list, as TaskRowDetails draws a task's:
 * tags, the first assignee, the compact date, then Promote to task.
 */
function DraftRowDetails({
	draft,
	projects,
	dateFormat,
	isPromoting,
	onPromote,
}: Pick<DraftRowProps, "draft" | "projects" | "dateFormat" | "isPromoting" | "onPromote">) {
	const [firstAssignee, ...otherAssignees] = draft.assignee;
	return (
		<div className="col-start-2 col-end-[-1] flex flex-wrap items-center gap-x-3 gap-y-1 @5xl:col-start-auto @5xl:col-end-auto @5xl:flex-nowrap @5xl:justify-end">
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
				<span className="sr-only">Updated </span>
				<StoredDate value={draft.updatedDate || draft.createdDate} dateFormat={dateFormat} compact />
			</span>
			{/* aria-disabled, not disabled: the pressed button keeps keyboard focus while the promotion runs. */}
			<button
				type="button"
				aria-disabled={isPromoting || undefined}
				onClick={(event) => {
					// The click is the button's alone: on the row it would also open the draft.
					event.stopPropagation();
					onPromote(draft);
				}}
				className={`${SECONDARY_BUTTON} ml-auto shrink-0 whitespace-nowrap`}
			>
				Promote to task
			</button>
		</div>
	);
}
