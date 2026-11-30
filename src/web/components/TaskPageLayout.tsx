import { type KeyboardEventHandler, type ReactNode, useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext.tsx";
import { pageLabelOf } from "../lib/app-pages.ts";
import { pageBeneath, type TaskPresentation } from "../lib/task-links.ts";

interface TaskPageLayoutProps {
	presentation?: TaskPresentation;
	onExpand?: () => void;
	taskId: string;
	/** What screen readers call the page: the ID and the title once the task is read. */
	label?: string;
	/** Closes the task: the close button, and Escape when nothing inside the page used it first. */
	onClose: () => void;
	/** While true, the page cannot be closed (a demotion is running). */
	closeDisabled?: boolean;
	/** The controls before the close button: Edit and More actions, or Cancel and Save. */
	actions?: ReactNode;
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
}

/** TaskDetails supplies the same form in either presentation. While the task loads, App shows only this header. */
export default function TaskPageLayout({
	presentation = "page",
	onExpand,
	taskId,
	label,
	onClose,
	closeDisabled = false,
	actions,
	notices,
	heading,
	main,
	properties,
	files,
	onKeyDownCapture,
}: TaskPageLayoutProps) {
	const isPanel = presentation === "panel";
	const pageRef = useRef<HTMLElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);

	// A task that opens, here or in place of another one, starts at its top with keyboard focus on the page. Focus goes
	// back to what opened the task when the page closes: TaskPageLayer in Layout.tsx does that.
	useEffect(() => {
		pageRef.current?.focus({ preventScroll: true });
		if (bodyRef.current) bodyRef.current.scrollTop = 0;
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
					className="absolute inset-0"
				/>
			)}
			<article
				ref={pageRef}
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
					onClose();
				}}
				className={`relative flex h-full flex-col bg-surface outline-none ${isPanel ? "ml-auto w-full sm:w-[clamp(32rem,56%,44rem)] sm:max-w-full sm:rounded-tl-panel sm:border-l sm:border-line sm:shadow-xl" : ""}`}
			>
				<header className={`shrink-0 border-b border-line-soft ${isPanel ? "px-4 sm:px-6" : "panel-gutter"}`}>
					<div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2">
						<TaskBreadcrumb taskId={taskId} />
						<div className="ml-auto flex shrink-0 items-center gap-1.5">
							{actions}
							{isPanel && onExpand && (
								<button
									type="button"
									onClick={onExpand}
									disabled={closeDisabled}
									className="inline-flex compact-control items-center gap-1 px-1.5 text-xs font-medium text-ink-2 hover:bg-hover focus-ring disabled:opacity-50"
								>
									<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
										<path d="M9 3h4v4M13 3 8.5 7.5M7 13H3V9m0 4 4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
									</svg>
									Expand
								</button>
							)}
							<button
								type="button"
								onClick={onClose}
								disabled={closeDisabled}
								aria-label="Close task"
								title="Close task"
								className="inline-flex size-6 items-center justify-center rounded-[6px] text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring disabled:opacity-50"
							>
								<svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
									<path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
								</svg>
							</button>
						</div>
					</div>
					{isPanel && heading && <div className="max-h-[25dvh] overflow-y-auto px-2 -mx-2 pb-4">{heading}</div>}
				</header>
				<div ref={bodyRef} className={`min-h-0 flex-1 overflow-y-auto pt-6 pb-10 ${isPanel ? "overscroll-contain px-4 sm:px-6" : "panel-gutter"}`}>
					{main !== undefined && (
						<>
							{isPanel && notices}
							<TaskColumns
								presentation={presentation}
								main={
									<>
										{!isPanel && notices}
										{!isPanel && heading}
										{main}
									</>
								}
								properties={properties}
								files={files}
							/>
						</>
					)}
				</div>
			</article>
		</>
	);
}

/** The way back to the page beneath the task, by its name, followed by the open task's ID. */
function TaskBreadcrumb({ taskId }: { taskId: string }) {
	const page = pageBeneath(useAddressBarLocation());

	return (
		<nav aria-label="Breadcrumb" className="min-w-0">
			<ol className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink-2">
				<li>
					<Link
						to={page}
						className="rounded-[4px] transition-colors duration-200 hover:text-ink focus-ring"
					>
						{pageLabelOf(page.pathname) ?? "Back"}
					</Link>
				</li>
				<li aria-hidden="true" className="flex text-ink-3">
					<svg viewBox="0 0 16 16" className="size-3.5">
						<path d="m6 4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
					</svg>
				</li>
				<li aria-current="page" className="min-w-0 font-mono text-xs font-medium text-ink wrap-anywhere">
					{taskId}
				</li>
			</ol>
		</nav>
	);
}

/** Keep the same controls mounted when a panel expands. On the page the reading column spans the properties and
 * files beside it. In the panel the reading and tab order is properties, sections, then files. */
export function TaskColumns({
	main,
	properties,
	files,
	presentation = "page",
}: {
	main: ReactNode;
	properties: ReactNode;
	files: ReactNode;
	presentation?: TaskPresentation;
}) {
	const isPanel = presentation === "panel";
	const reading = (
		<div key="reading" className={`flex min-w-0 flex-col gap-[22px] ${isPanel ? "" : "@xl:col-start-1 @xl:row-start-1 @xl:row-span-3"}`}>
			{main}
		</div>
	);
	const propertyList = (
		<aside key="properties" aria-label="Task properties" className={isPanel ? "min-w-0" : "min-w-0 @xl:col-start-2 @xl:row-start-1"}>
			{properties}
		</aside>
	);
	return (
		<div className="@container">
			<div className={isPanel ? "flex flex-col gap-6" : "flex flex-col gap-6 @xl:grid @xl:grid-cols-[minmax(0,780px)_clamp(260px,26cqw,340px)] @xl:grid-rows-[auto_auto_1fr] @xl:items-start @xl:gap-x-8 @xl:gap-y-3"}>
				{isPanel ? [propertyList, reading] : [reading, propertyList]}
				<div className={`flex min-w-0 flex-col gap-3 empty:hidden ${isPanel ? "" : "@xl:col-start-2 @xl:row-start-2"}`}>{files}</div>
			</div>
		</div>
	);
}

/** A section of the reading column: a caption, an optional detail beside it, and the content. */
export function TaskSection({ title, detail, children }: { title: string; detail?: ReactNode; children: ReactNode }) {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
			<div className="flex min-h-5 items-center gap-2">
				<h3 id={headingId} className="section-caption">
					{title}
				</h3>
				{detail}
			</div>
			{children}
		</section>
	);
}

/** A panel of the side column: Properties, or a list of files. */
export function TaskPanel({ title, count, plain = false, children }: { title: string; count?: number; plain?: boolean; children: ReactNode }) {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId} className={plain ? "min-w-0" : "flex min-w-0 flex-col gap-2.5 rounded-[10px] border border-line px-4 py-3.5"}>
			<h3 id={headingId} className={plain ? "sr-only" : "section-caption flex items-center gap-2"}>
				{title}
				{count !== undefined && count > 0 && <span className="tracking-normal">{count}</span>}
			</h3>
			{children}
		</section>
	);
}
