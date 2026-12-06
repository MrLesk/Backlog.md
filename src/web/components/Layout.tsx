import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import SideNavigation from './SideNavigation';
import Navigation from './Navigation';
import { DuplicateIdWarning } from './DuplicateIdWarning';
import type { DuplicateRepairPlan } from '../../core/duplicate-task-repair';
import { type Task, type Document, type Decision } from '../../types';
import type { TaskPresentation } from '../lib/task-links';
import BrowserFrame from './BrowserFrame';

interface LayoutProps {
	projectName: string;
	pagePath: string;
	tasks: Task[];
	milestoneCount: number;
	docs: Document[];
	decisions: Decision[];
	isLoading: boolean;
	loadingMessage?: string | null;
	error?: Error | null;
	onRefreshData: () => Promise<void>;
	duplicateRepairPlan?: DuplicateRepairPlan | null;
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
	const [opener] = useState(() => document.activeElement as HTMLElement | null);
	useEffect(
		() => () => {
			if (opener?.isConnected) opener.focus();
		},
		[opener],
	);
	return <div className={`absolute inset-0 isolate ${presentation === 'panel' ? 'bg-black/25' : 'bg-surface'}`}>{children}</div>;
}

export default function Layout({
	projectName,
	pagePath,
	tasks,
	milestoneCount,
	docs,
	decisions,
	isLoading,
	loadingMessage,
	error,
	onRefreshData,
	duplicateRepairPlan = null,
	taskPage,
	taskPresentation = 'page',
}: LayoutProps) {
	const pageScroll = useRef<HTMLDivElement>(null);
	// While a task is open, pagePath is that of the page beneath it, so opening and closing a task keep the reading
	// position of that page.
	useLayoutEffect(() => {
		if (pageScroll.current) pageScroll.current.scrollTop = 0;
	}, [pagePath]);

	return (
		<BrowserFrame navigation={drawer => <SideNavigation
			taskCount={tasks.length}
			milestoneCount={milestoneCount}
			docs={docs}
			decisions={decisions}
			isLoading={isLoading}
			error={error}
			onRetry={onRefreshData}
			{...drawer}
		/>} header={openMenu => <Navigation projectName={projectName} loadingMessage={loadingMessage} onOpenMenu={openMenu} />}>
				<DuplicateIdWarning plan={duplicateRepairPlan} onRepaired={onRefreshData} />
				<main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
					<div ref={pageScroll} inert={Boolean(taskPage)} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
						<Outlet context={{ tasks, docs, decisions, isLoading, error, onRefreshData }} />
					</div>
					{taskPage && <TaskPageLayer presentation={taskPresentation}>{taskPage}</TaskPageLayer>}
				</main>
		</BrowserFrame>
	);
}
