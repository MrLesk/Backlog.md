import { type KeyboardEventHandler, type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext.tsx";
import { useI18n } from "../contexts/I18nContext";
import { useOverviewTaskProject } from "../contexts/WorkspaceContext";
import { APP_PAGES, pageLabelOf } from "../lib/app-pages.ts";
import { buildPopPanelNavigation, readPanelNavigationState } from "../lib/record-panel.ts";
import { pageBeneath, type TaskPresentation, taskTextTarget } from "../lib/task-links.ts";
import ActionsMenu, { type MenuAction } from "./ActionsMenu";
import { getEditorToolbarLabels } from "./markdown-editor/labels.ts";
import { Breadcrumb } from "./PageHeader";
import { Button, ChevronRightIcon, CloseIcon, ExpandIcon, IconButton } from "./ui";

/** The file of the task its viewer shows: its path from the project root, the viewer, and the way back to the text. */
interface ViewedFile {
	path: string;
	viewer: ReactNode;
	onClose: () => void;
}

interface TaskPageLayoutProps {
	/** For a new task or draft, Cancel already closes the form. */
	isCreateMode?: boolean;
	presentation?: TaskPresentation;
	onTogglePresentation?: () => void;
	sourceTaskId?: string;
	mayLeave?: () => boolean;
	initialFocusRef?: RefObject<HTMLInputElement | null>;
	contentRef?: RefObject<HTMLDivElement | null>;
	taskId: string;
	/** What screen readers call the page: the ID and the title once the task is read. */
	label?: string;
	/** Closes the task: the close button, and Escape when nothing inside the page used it first. */
	onClose: () => void;
	/** Keep the task open while a write is in progress. */
	closeDisabled?: boolean;
	/** The main controls, such as Edit or Cancel and Save. */
	actions?: ReactNode;
	moreActions?: MenuAction[];
	/** Messages above the title, such as the read-only note. */
	notices?: ReactNode;
	/** The title, or the field that edits it. */
	heading?: ReactNode;
	/**
	 * The sections, in the reading column. Without them the task is still being read: the page draws only its head and
	 * is marked busy, and the notices, the heading and the side column wait for the sections.
	 */
	main?: ReactNode;
	properties?: ReactNode;
	files?: ReactNode;
	/** Runs before any control inside the page sees a key, for the keyboard shortcuts of the task. */
	onKeyDownCapture?: KeyboardEventHandler;
	/**
	 * The file open in the viewer, shown in place of the title and the sections; the notices stay above it. The task
	 * text stays mounted but hidden, so it comes back as it was: open subtask levels, drawn diagrams, a comment being
	 * written, and the scroll position. While a file is open the head shows only the breadcrumb, which names the file,
	 * and Close; Escape and the task ID in the breadcrumb return to the task text.
	 */
	file?: ViewedFile;
}

/** TaskDetails supplies the same form in either presentation. While the task loads, App shows only this header. */
export default function TaskPageLayout({
	isCreateMode = false,
	presentation = "page",
	onTogglePresentation,
	sourceTaskId,
	mayLeave,
	initialFocusRef,
	contentRef,
	taskId,
	label,
	onClose,
	closeDisabled = false,
	actions,
	moreActions = [],
	notices,
	heading,
	main,
	properties,
	files,
	onKeyDownCapture,
	file,
}: TaskPageLayoutProps) {
	const { t, locale } = useI18n();
	const addressBarLocation = useAddressBarLocation();
	const navigate = useNavigate();
	const isPanel = presentation === "panel";
	const inMap = isPanel && addressBarLocation.pathname.endsWith(APP_PAGES.architecture.path);
	const panelNav = readPanelNavigationState(addressBarLocation.state);
	const previousPanelId = isPanel ? panelNav.panelStack?.at(-1)?.id ?? sourceTaskId : undefined;
	const pageRef = useRef<HTMLElement>(null);
	const fallbackRef = useRef<HTMLDivElement>(null);
	const bodyRef = contentRef ?? fallbackRef;
	// In a short map dock only the actions stay pinned. Scroll the title with the task.
	const [shortDock, setShortDock] = useState(false);
	useLayoutEffect(() => {
		const panel = pageRef.current;
		if (!inMap || !panel) return;
		const observer = new ResizeObserver(() => setShortDock(panel.clientHeight < 360));
		observer.observe(panel);
		return () => observer.disconnect();
	}, [inMap]);
	const scrollTitle = inMap && shortDock;

	// Where the task text was scrolled to, kept while it is shown, so returning from a file goes back there.
	const taskTextScrollTopRef = useRef(0);
	// A wider page can be too short to scroll as far as the panel. Ignore that automatic
	// adjustment so collapsing restores the original position, unless the user scrolls.
	const clampedScroll = useRef<number | null>(null);
	useLayoutEffect(() => {
		const body = bodyRef.current;
		if (!body || file) return;
		body.scrollTop = taskTextScrollTopRef.current;
		clampedScroll.current = body.scrollTop < taskTextScrollTopRef.current ? body.scrollTop : null;
	}, [presentation]);

	// What had focus when the file opened: the file's link in a side panel, which gets focus back with the task text.
	const fileOpenerRef = useRef<HTMLElement | null>(null);
	const filePath = file?.path;

	// A task that opens, here or in place of another one, starts at its top (or saved panel stack scroll) with keyboard focus on the page.
	useEffect(() => {
		(initialFocusRef?.current ?? pageRef.current)?.focus({ preventScroll: true });
		const targetScroll = isPanel ? (panelNav.restorePanelScrollTop ?? 0) : 0;
		taskTextScrollTopRef.current = targetScroll;
		if (bodyRef.current) bodyRef.current.scrollTop = targetScroll;
	}, [taskId]);

	// The page's keys (E, Escape, Cmd/Ctrl+S) reach it only while focus is inside it. When a control of the page that had
	// focus is removed (Save and Cancel replace the fields and buttons, a menu or a list of suggestions closes), the
	// browser drops focus to the document body; whenever the page's content changes, that focus comes back to the page.
	// Focus the person moved out of the page, with a click on the sidebar's empty space say, stays where they put it.
	useEffect(() => {
		const page = pageRef.current;
		if (!page) return;
		let lastFocusedInPage: Element | null = null;
		const rememberFocus = (event: FocusEvent) => {
			lastFocusedInPage = event.target as Element;
		};
		const observer = new window.MutationObserver(() => {
			const focusDropped = !document.activeElement || document.activeElement === document.body;
			if (focusDropped && lastFocusedInPage && !lastFocusedInPage.isConnected) {
				lastFocusedInPage = null;
				page.focus({ preventScroll: true });
			}
		});
		page.addEventListener("focusin", rememberFocus);
		observer.observe(page, { childList: true, subtree: true });
		return () => {
			page.removeEventListener("focusin", rememberFocus);
			observer.disconnect();
		};
	}, []);

	// A file that opens, or replaces another one, is shown from its first line, and focus stays on the link that opened
	// it, so the next file is one key away. Returning to the task text restores its scroll position and puts focus back
	// on that link. Layout effects run before the focus rule above sees a focused control disappear with the viewer.
	useLayoutEffect(() => {
		const body = bodyRef.current;
		if (!body) return;
		if (filePath !== undefined) {
			const focused = document.activeElement as HTMLElement | null;
			if (focused?.matches("a[href]") && pageRef.current?.contains(focused)) fileOpenerRef.current = focused;
			body.scrollTop = 0;
			return;
		}
		body.scrollTop = taskTextScrollTopRef.current;
		if (fileOpenerRef.current?.isConnected) fileOpenerRef.current.focus({ preventScroll: true });
		fileOpenerRef.current = null;
	}, [filePath]);

	function goBack() {
		const previous = buildPopPanelNavigation(addressBarLocation);
		if (!previous) return onClose();
		if (mayLeave && !mayLeave()) return;
		navigate(previous.to, { state: previous.state, replace: true });
	}

	const breadcrumb = inMap && !file ? (
		<div className="map-task-label min-w-0 flex-[1_1_100px]">
			<Breadcrumb recordId={taskId} />
		</div>
	) : (
		<TaskBreadcrumb taskId={taskId} fileName={filePath === undefined ? undefined : fileNameOf(filePath)} />
	);
	const toggleButton = onTogglePresentation && (isPanel && !inMap ? (
		<Button variant="quiet" size="sm" disabled={closeDisabled} leadingIcon={<ExpandIcon />} onClick={onTogglePresentation}>
			<span className="max-sm:sr-only">{t("taskDetails.expand")}</span>
		</Button>
	) : (
		<IconButton variant={inMap ? "secondary" : "quiet"} label={t(isPanel ? "taskDetails.expand" : "taskDetails.collapse")} disabled={closeDisabled} onClick={onTogglePresentation}>
			{isPanel ? <ExpandIcon /> : (
				<svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
					<path d="M14 2 9.5 6.5m0-4v4h4M2 14l4.5-4.5m-4 0h4v4" />
				</svg>
			)}
		</IconButton>
	));
	const iconVariant = inMap ? "secondary" : "quiet";
	const trail = previousPanelId && !file ? (
		<>
			<Button variant="quiet" size="sm" disabled={closeDisabled} onClick={goBack}>
				<span aria-hidden="true">&larr;</span>
				<span>{getEditorToolbarLabels(locale).backTo(previousPanelId)}</span>
			</Button>
			<span className="font-mono text-xs text-ink-2">{taskId}</span>
		</>
	) : breadcrumb;
	const controls = isCreateMode ? (
		<>
			{toggleButton}
			{actions}
		</>
	) : (
		<>
			{!file && actions}
			{!file && moreActions.length > 0 && (
				<div className="relative">
					<ActionsMenu
						label={t("common.moreActions")}
						actions={moreActions}
						menuClassName="absolute right-0 top-full mt-1 w-48"
						size={inMap ? "md" : "sm"}
						variant={iconVariant}
						disabled={closeDisabled}
					/>
				</div>
			)}
			{toggleButton}
			<IconButton
				variant={iconVariant}
				label={t("taskDetails.closeTask")}
				disabled={closeDisabled}
				onClick={onClose}
			>
				<CloseIcon />
			</IconButton>
		</>
	);

	const header = (
		<header className={`shrink-0 border-b border-line-soft ${isPanel ? "px-4 sm:px-6" : "px-4 lg:px-5"}`}>
			<div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2">
				{trail}
				<div className="ml-auto flex shrink-0 items-center gap-1.5">{controls}</div>
			</div>
			{!scrollTitle && !file && heading && <div className="-mx-3 max-h-[25dvh] overflow-y-auto px-3 pt-3 pb-4">{heading}</div>}
		</header>
	);

	return (
		<>
			{isPanel && (
				<button
					type="button"
					tabIndex={-1}
					aria-hidden="true"
					disabled={closeDisabled}
					onMouseDown={(event) => event.preventDefault()}
					onClick={onClose}
					className="absolute inset-y-0 right-0 -left-[100vw]"
				/>
			)}
			<article
				ref={pageRef}
				data-map-task={inMap || undefined}
				tabIndex={-1}
				aria-label={label ?? taskId}
				aria-busy={main === undefined}
				onKeyDownCapture={onKeyDownCapture}
				onKeyDown={(event) => {
					// Escape closes the page only when no control inside it handled the key: a control that uses Escape, such as
					// an open menu or list of suggestions, calls preventDefault on it.
					if (event.key !== "Escape" || event.defaultPrevented || closeDisabled) return;
					event.preventDefault();
					event.stopPropagation();
					if (file) file.onClose();
					else onClose();
				}}
				className={`relative flex h-full min-w-0 flex-col bg-surface outline-none ${isPanel ? "w-full sm:rounded-tl-panel sm:border-l sm:border-line sm:shadow-xl" : ""}`}
			>
				{header}
				<div ref={bodyRef} data-panel-scroll-body="true" onScroll={() => {
					const body = bodyRef.current;
					if (!body || file || body.scrollTop === clampedScroll.current) return;
					clampedScroll.current = null;
					taskTextScrollTopRef.current = body.scrollTop;
				}} className={`min-h-0 flex-1 overflow-y-auto [overflow-anchor:none] pt-5 pb-10 ${isPanel ? "overscroll-contain px-4 sm:px-6" : "px-4 lg:px-5"}`}>
					{scrollTitle && !file && heading && <div className="map-task-heading pb-4 font-mono">{heading}</div>}
					{main !== undefined && (
						<div key={taskId} className={isPanel ? "ui-panel-swap flex flex-col gap-4" : "contents"}>
							{notices}
							<TaskColumns
								presentation={presentation}
								viewingFile={Boolean(file)}
								main={
									<>
										<div className={file ? "hidden" : "contents"}>
											{main}
										</div>
										{file?.viewer}
									</>
								}
								properties={properties}
								files={files}
							/>
						</div>
					)}
				</div>
			</article>
		</>
	);
}

/**
 * The project, the way back to the page beneath the task by its name, and the open task's ID. With a file open, the ID
 * links back to the task text and the file's name follows it.
 */
function TaskBreadcrumb({ taskId, fileName }: { taskId: string; fileName?: string }) {
	const { t } = useI18n();
	const addressBarLocation = useAddressBarLocation();
	const overviewProject = useOverviewTaskProject();
	const page = pageBeneath(addressBarLocation, overviewProject);
	return (
		<Breadcrumb
			// Over the Overview the page beneath is no page of the project, so the trail leads from the project to the task;
			// Close returns to the Overview.
			page={overviewProject ? undefined : { label: pageLabelOf(page.pathname, t) ?? t("common.back"), to: page }}
			recordId={taskId}
			file={fileName === undefined ? undefined : { name: fileName, backToRecord: taskTextTarget(addressBarLocation) }}
		/>
	);
}

/** Keep the same controls mounted when a panel expands. On the page the reading column spans the properties and
 * files beside it. In the panel the reading and tab order is properties, sections, then files. */
export function TaskColumns({
	main,
	properties,
	files,
	viewingFile = false,
	presentation = "page",
}: {
	main: ReactNode;
	properties: ReactNode;
	files: ReactNode;
	viewingFile?: boolean;
	presentation?: TaskPresentation;
}) {
	const { t } = useI18n();
	const isPanel = presentation === "panel";
	const reading = (
		<div key="reading" className={`flex min-w-0 flex-col gap-6 ${isPanel ? "" : "@2xl:col-start-1 @2xl:row-start-1 @2xl:row-span-3"}`}>
			{main}
		</div>
	);
	const propertyList = (
		<aside key="properties" aria-label={t("taskDetails.taskProperties")} className={isPanel ? "min-w-0" : "min-w-0 @2xl:col-start-2 @2xl:row-start-1"}>
			{properties}
		</aside>
	);
	return (
		<div className="@container">
			<div className={isPanel ? "flex flex-col gap-6" : "flex flex-col gap-6 @2xl:grid @2xl:grid-cols-[minmax(0,780px)_clamp(260px,26cqw,340px)] @2xl:grid-rows-[auto_auto_1fr] @2xl:items-start @2xl:gap-x-8 @2xl:gap-y-6"}>
				{viewingFile ? [reading, propertyList] : [propertyList, reading]}
				<div className={`flex min-w-0 flex-col gap-6 empty:hidden ${isPanel ? "" : "@2xl:col-start-2 @2xl:row-start-2"}`}>{files}</div>
			</div>
		</div>
	);
}

/** Task sections share a heading and spacing in both columns. */
export function TaskSection({ title, detail, hideTitle, collapsible, initiallyExpanded = false, children }: {
	title: ReactNode;
	hideTitle?: boolean;
	detail?: ReactNode;
	collapsible?: boolean;
	initiallyExpanded?: boolean;
	children: ReactNode;
}) {
	const headingId = useId();
	const [expanded, setExpanded] = useState(initiallyExpanded);
	if (collapsible) {
		return (
			<section aria-labelledby={headingId} className="min-w-0 border-t border-line-soft">
				<h3 id={headingId}>
					<button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
						className="flex w-full items-center gap-2 rounded-control py-2 text-left text-[13px] font-medium text-ink-2 hover:text-ink focus-ring">
						{title}
						{detail}
						<ChevronRightIcon className={`ml-auto size-3.5 shrink-0 text-ink-3 ${expanded ? "rotate-90" : ""}`} />
					</button>
				</h3>
				{expanded && <div className="pb-3">{children}</div>}
			</section>
		);
	}
	return (
		<section aria-labelledby={headingId} className="task-section flex min-w-0 flex-col gap-2">
			<div className={hideTitle ? "sr-only" : "flex min-h-5 items-center gap-2"}>
				<h3 id={headingId} className="section-caption">
					{title}
				</h3>
				{detail}
			</div>
			{children}
		</section>
	);
}

/** The last segment of a file's path, which the breadcrumb shows. */
function fileNameOf(path: string): string {
	return path.split("/").filter(Boolean).at(-1) ?? path;
}

export { DESTRUCTIVE_BUTTON, PRIMARY_BUTTON, QUIET_CONTROL, SECONDARY_BUTTON } from "./ui/controls";
