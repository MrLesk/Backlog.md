import { countWaiting } from "../../core/overview.ts";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import SideNavigation from './SideNavigation';
import { BranchIndexingIndicator } from './BranchIndexingIndicator';
import { DuplicateIdWarning } from './DuplicateIdWarning';
import type { DuplicateRepairPlan } from '../../core/duplicate-task-repair';
import { type Task, type Document, type Decision } from '../../types';
import type { TaskPresentation } from '../lib/task-links';
import { readActivePanelRecord } from '../lib/record-panel';
import { useAddressBarLocation } from '../contexts/AddressBarLocationContext';
import BrowserFrame from './BrowserFrame';
import RecordInspectPanel from './RecordInspectPanel';
import { useLatestDefined, usePresence } from './ui';
import { useWorkspace } from "../contexts/WorkspaceContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { needsFeedback } from '../../utils/task-questions';

interface LayoutProps {
	pagePath: string;
	tasks: Task[];
	milestoneCount: number;
	docs: Document[];
	decisions: Decision[];
	/** The project's statuses in workflow order. */
	statuses: string[];
	isLoading: boolean;
	loadingMessage?: string | null;
	error?: Error | null;
	onRefreshData: () => Promise<void>;
	duplicateRepairPlan?: DuplicateRepairPlan | null;
	hasArchitecture?: boolean;
	/** The open task's page, shown over the page beneath it while a task is open. */
	taskPage?: ReactNode;
	taskPresentation?: TaskPresentation;
}

/**
 * The layer that holds the task page over the current page. It returns keyboard focus to whatever opened the task,
 * a row, a card or a link, when the task closes. Focus while the task is open is TaskPageLayout's.
 */
export function TaskPageLayer({
	open = true,
	presentation,
	inert = false,
	children,
}: {
	open?: boolean;
	presentation: TaskPresentation;
	inert?: boolean;
	children: ReactNode;
}) {
	const returnFocusRef = useRef<{ opener: HTMLElement | null; page: HTMLElement | null } | null>(null);
	const wasOpenRef = useRef(false);

	// Capture the control that opened the task before the underlying page becomes inert.
	if (open && !wasOpenRef.current && typeof document !== 'undefined') {
		const opener = document.activeElement as HTMLElement | null;
		returnFocusRef.current = { opener, page: opener?.closest<HTMLElement>('main') ?? null };
	}
	wasOpenRef.current = open;

	useEffect(() => {
		if (open) return;
		const saved = returnFocusRef.current;
		if (!saved) return;
		returnFocusRef.current = null;
		if (saved.opener?.isConnected) saved.opener.focus();
		// Answering the last open question removes the opener from Needs feedback.
		else if (saved.page?.isConnected) saved.page.focus({ preventScroll: true });
	}, [open]);

	useEffect(
		() => () => {
			const saved = returnFocusRef.current;
			if (!saved) return;
			returnFocusRef.current = null;
			if (saved.opener?.isConnected) saved.opener.focus();
			else if (saved.page?.isConnected) saved.page.focus({ preventScroll: true });
		},
		[],
	);

	const shownChildren = useLatestDefined(open ? children : null);
	const shownPresentation = useLatestDefined(open ? presentation : null) ?? presentation;
	const isPanel = shownPresentation === 'panel';
	const { isPresent, state, ref } = usePresence<HTMLDivElement>(open, 250);

	if (!isPresent || !shownChildren) return null;

	return (
		<div
			data-task-layer={shownPresentation}
			data-state={state}
			inert={inert || state === 'closed' || undefined}
			className={`absolute inset-0 z-20 isolate overflow-hidden ${
				isPanel ? 'ui-backdrop bg-black/[0.04] dark:bg-black/35' : 'ui-view-enter bg-surface'
			}`}
		>
			<div
				ref={ref}
				data-state={state}
				className={
					isPanel
						? 'ui-sheet-right ml-auto flex h-full w-full flex-col sm:w-[clamp(32rem,56%,44rem)] sm:max-w-full'
						: 'flex h-full w-full flex-col'
				}
			>
				{shownChildren}
			</div>
		</div>
	);
}

export default function Layout({
	pagePath,
	tasks,
	milestoneCount,
	docs,
	decisions,
	statuses,
	isLoading,
	loadingMessage,
	error,
	onRefreshData,
	duplicateRepairPlan = null,
	hasArchitecture = false,
	taskPage,
	taskPresentation = 'page',
}: LayoutProps) {
	const pageScroll = useRef<HTMLDivElement>(null);
	const addressBarLocation = useAddressBarLocation();
	const panel = readActivePanelRecord(addressBarLocation);
	const hasOverlayPanel = panel?.kind === "doc" || panel?.kind === "decision";
	// While a task is open, pagePath is that of the page beneath it, so opening and closing a task keep the reading
	// position of that page.
	useLayoutEffect(() => {
		if (pageScroll.current) pageScroll.current.scrollTop = 0;
	}, [pagePath]);

	const workspace = useWorkspace();
	const { apiClient, canWrite } = useBrowserAccess();
	const [standaloneDrafts, setStandaloneDrafts] = useState(0);
	const inWorkspace = workspace !== null;
	useEffect(() => {
		if (inWorkspace || !canWrite) return;
		let request = 0;
		const refresh = () => {
			const current = ++request;
			void apiClient.fetchProjectCounts(true).then(counts => {
				if (current === request) setStandaloneDrafts(counts.draftCount ?? 0);
			}).catch(error => console.error("Could not read the draft count", error));
		};
		refresh();
		window.addEventListener("drafts-updated", refresh);
		return () => {
			request++;
			window.removeEventListener("drafts-updated", refresh);
		};
	}, [apiClient, canWrite, inWorkspace]);
	const draftCount = workspace
		? workspace.projects.find(project => project.id === workspace.selectedId)?.draftCount ?? 0
		: standaloneDrafts;
	const waitingTasks = tasks.filter(
		(task) => !task.branch && task.source !== "archived" && needsFeedback(task),
	).length;
	const waitingDecisions = decisions.filter(
		(decision) => !decision.archived && decision.status.trim().toLowerCase() === "proposed",
	).length;

	return (
		<BrowserFrame navigation={drawer => <SideNavigation
			taskCount={tasks.length}
			waitingCount={countWaiting(waitingTasks, waitingDecisions, draftCount)}
			milestoneCount={milestoneCount}
			hasArchitecture={hasArchitecture}
			docs={docs}
			decisions={decisions}
			statuses={statuses}
			isLoading={isLoading}
			error={error}
			onRetry={onRefreshData}
			{...drawer}
		/>}>
				<DuplicateIdWarning plan={duplicateRepairPlan} tasks={tasks} onRepaired={onRefreshData} />
				<main tabIndex={-1} className="relative flex min-h-0 min-w-0 flex-1 flex-col focus-ring">
					<div ref={pageScroll} inert={Boolean(taskPage || hasOverlayPanel)} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
						<div key={pagePath} className="ui-view-enter min-h-full md:h-full">
							<Outlet context={{ tasks, docs, decisions, isLoading, error, onRefreshData }} />
						</div>
					</div>
					<TaskPageLayer open={Boolean(taskPage)} presentation={taskPresentation} inert={hasOverlayPanel}>
						{taskPage}
					</TaskPageLayer>
					<RecordInspectPanel docs={docs} decisions={decisions} />
					<BranchIndexingIndicator message={loadingMessage} />
				</main>
		</BrowserFrame>
	);
}
