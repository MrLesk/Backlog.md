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
export function TaskPageLayer({ presentation, children }: { presentation: TaskPresentation; children: ReactNode }) {
	// Read while the layer first renders, before the page beneath becomes inert and loses its focus.
	const [returnFocus] = useState(() => {
		const opener = document.activeElement as HTMLElement | null;
		return { opener, page: opener?.closest<HTMLElement>("main") };
	});
	useEffect(
		() => () => {
			if (returnFocus.opener?.isConnected) returnFocus.opener.focus();
			// Answering the last open question removes the opener from Needs feedback.
			else if (returnFocus.page?.isConnected) returnFocus.page.focus({ preventScroll: true });
		},
		[returnFocus],
	);
	return (
		<div
			data-task-layer={presentation}
			className={`absolute inset-0 z-20 isolate ${presentation === 'panel' ? 'bg-black/[0.04] dark:bg-black/35' : 'bg-surface'}`}
		>
			{children}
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

	const waitingTasks = tasks.filter(
		(task) => !task.branch && task.source !== "archived" && needsFeedback(task),
	).length;
	const waitingDecisions = decisions.filter(
		(decision) => !decision.archived && decision.status.trim().toLowerCase() === "proposed",
	).length;

	return (
		<BrowserFrame navigation={drawer => <SideNavigation
			taskCount={tasks.length}
			waitingCount={waitingTasks + waitingDecisions}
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
				<DuplicateIdWarning plan={duplicateRepairPlan} onRepaired={onRefreshData} />
				<main tabIndex={-1} className="relative flex min-h-0 min-w-0 flex-1 flex-col focus-ring">
					<div ref={pageScroll} inert={Boolean(taskPage || hasOverlayPanel)} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
						<Outlet context={{ tasks, docs, decisions, isLoading, error, onRefreshData }} />
					</div>
					{taskPage && (
						<div inert={hasOverlayPanel} className="contents">
							<TaskPageLayer presentation={taskPresentation}>{taskPage}</TaskPageLayer>
						</div>
					)}
					<RecordInspectPanel docs={docs} decisions={decisions} />
					<BranchIndexingIndicator message={loadingMessage} />
				</main>
		</BrowserFrame>
	);
}
