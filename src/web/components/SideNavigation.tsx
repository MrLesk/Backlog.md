import { useWorkspace } from '../contexts/WorkspaceContext';
import WorkspaceNavigation from './WorkspaceNavigation';
import { useState, useEffect, useCallback, memo, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import { Tooltip } from 'react-tooltip';
import { type Decision, type Document } from '../../types';
import { useBrowserAccess } from '../contexts/BrowserAccessContext';
import { useI18n } from '../contexts/I18nContext';
import ErrorBoundary from './ErrorBoundary';
import BrandMark from './BrandMark';
import { MilestoneIcon } from './ui/icons';
import SearchDialog, { SearchIcon } from './SearchDialog';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeToggle from './ThemeToggle';
import { Button, ChevronLeftIcon, ChevronRightIcon, CloseIcon, IconButton, SearchGlyphIcon } from './ui';
import { getWebVersion } from '../utils/version';
import { APP_PAGES } from '../lib/app-pages';
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS, taskLayoutOfPath } from '../lib/task-view';
import { rememberedTaskFilters } from '../lib/view-preferences';

const NavigationCount = ({
	count,
	isLoading,
	error,
	label,
}: {
	count: number;
	isLoading: boolean;
	error?: Error | null;
	label: string;
}) => {
	const { t } = useI18n();
	if (isLoading) {
		return (
			<span
				className="inline-block h-3 w-5 animate-pulse rounded bg-line align-middle"
				aria-label={t('nav.loadingCount', { label })}
			/>
		);
	}
	return error ? <span aria-label={t('nav.countUnavailable', { label })}>—</span> : <span className="font-mono">{count}</span>;
};

// Icon components for better semantics and performance
const Icons = {
	Overview: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 16 16">
			<rect x="2" y="2" width="4.5" height="4.5" rx="1" strokeWidth={1.4} />
			<rect x="9" y="2" width="4.5" height="4.5" rx="1" strokeWidth={1.4} />
			<rect x="2" y="9" width="4.5" height="4.5" rx="1" strokeWidth={1.4} />
			<rect x="9" y="9" width="4.5" height="4.5" rx="1" strokeWidth={1.4} />
		</svg>
	),
	Tasks: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
		</svg>
	),
	Draft: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
		</svg>
	),
	DocumentPage: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
		</svg>
	),
	DocumentSettings: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
		</svg>
	),
	Decision: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
		</svg>
	),
	Statistics: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
		</svg>
	),
	Milestone: MilestoneIcon,
	Architecture: () => (
		<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 16 16">
			<rect x="2" y="2" width="4.5" height="3.5" rx="0.8" strokeWidth={1.5} />
			<rect x="9.5" y="2" width="4.5" height="3.5" rx="0.8" strokeWidth={1.5} />
			<rect x="5.75" y="10.5" width="4.5" height="3.5" rx="0.8" strokeWidth={1.5} />
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4.25 5.5V8h7.5V5.5M8 8v2.5" />
		</svg>
	),
};

// The look of a sidebar row: its shape, its keyboard focus ring and whether it is the current page, which
// is the only row in medium weight. Page links and Settings all use it, so a
// row cannot miss the focus ring; call sites add only their layout.
const navItemClass = (isActive: boolean) =>
	`rounded-control transition-colors duration-200 focus-ring ${
		isActive ? 'bg-surface font-medium text-ink ring-1 ring-line' : 'text-ink-2 hover:bg-hover hover:text-ink'
	}`;

interface SideNavigationProps {
	taskCount?: number;
	waitingCount?: number;
	milestoneCount?: number;
	hasArchitecture?: boolean;
	docs?: Document[];
	decisions?: Decision[];
	/** The project's statuses in workflow order, for the status marks of task results in search without a workspace. */
	statuses?: string[];
	isLoading?: boolean;
	error?: Error | null;
	onRetry?: () => void;
	onCloseDrawer?: () => void;
}

const SideNavigation = memo(function SideNavigation({ 
	taskCount = 0,
	waitingCount = 0,
	milestoneCount,
	docs = [],
	decisions = [],
	statuses = [],
	isLoading = false,
	error,
	onRetry,
	onCloseDrawer,
}: SideNavigationProps) {
	const workspace = useWorkspace();
	const inWorkspace = workspace !== null;
	const selectedProject = workspace?.projects.find(project => project.id === workspace.selectedId);
	const { canWrite, sections, canSearch } = useBrowserAccess();
	const { t } = useI18n();
	const [desktopCollapsed, setDesktopCollapsed] = useState(() => {
		const saved = localStorage.getItem('sideNavCollapsed');
		return saved ? JSON.parse(saved) : false;
	});
	const isCollapsed = !onCloseDrawer && desktopCollapsed;
	// The search dialog and its text, kept while the dialog is closed so search opens again on the last search.
	const [searchOpen, setSearchOpen] = useState(false);
	const [searchQuery, setSearchQuery] = useState('');
	const [version, setVersion] = useState<string>('');
	const location = useLocation();

	useEffect(() => {
		localStorage.setItem('sideNavCollapsed', JSON.stringify(desktopCollapsed));
	}, [desktopCollapsed]);

	// Fetch version on mount
	useEffect(() => {
		getWebVersion().then(setVersion).catch(() => setVersion(''));
	}, []);

	// Search opens in a dialog over the page. From the navigation drawer it closes the drawer first: the drawer is a modal
	// dialog and would cover it.
	const openSearch = useCallback(() => {
		onCloseDrawer?.();
		setSearchOpen(true);
	}, [onCloseDrawer]);

	// Ctrl or Cmd+K opens search, in a project and in the workspace view.
	useEffect(() => {
		if (!canSearch) return;
		const handleKeyDown = (e: KeyboardEvent) => {
			if (!((e.metaKey || e.ctrlKey) && e.key === 'k')) return;
			e.preventDefault();
			openSearch();
		};

		const handleMapShortcut = (event: MessageEvent) => {
			if (event.origin !== window.location.origin || event.data?.gromaOpenSearch !== true) return;
			const map = document.querySelector<HTMLIFrameElement>('iframe[data-groma-map]');
			if (event.source && event.source === map?.contentWindow) openSearch();
		};
		document.addEventListener('keydown', handleKeyDown);
		window.addEventListener('message', handleMapShortcut);
		return () => {
			document.removeEventListener('keydown', handleKeyDown);
			window.removeEventListener('message', handleMapShortcut);
		};
	}, [canSearch, openSearch]);

	const toggleCollapse = useCallback(() => setDesktopCollapsed(!isCollapsed), [isCollapsed]);

	// The Tasks entry follows the layout on screen, or the layout last used in this browser.
	const tasksPath = TASK_LAYOUT_PATHS[taskLayoutOfPath(location.pathname) ?? readRememberedTaskLayout()];
	const countBadge = (value: number | undefined, label: string) =>
		value !== undefined || isLoading || error
			? <NavigationCount count={value ?? 0} isLoading={isLoading} error={error} label={label} />
			: null;
	const overviewCount =
		!isLoading && !error && waitingCount > 0 ? (
			<span className="font-mono font-medium text-you">{waitingCount}</span>
		) : null;
	const milestoneLink = {
		path: APP_PAGES.milestones.path, label: t(APP_PAGES.milestones.labelKey), Icon: Icons.Milestone, visible: sections.milestones,
		count: inWorkspace ? countBadge(milestoneCount, t('nav.nounMilestone')) : null,
	};
	const draftLink = {
		path: APP_PAGES.drafts.path, label: t(APP_PAGES.drafts.labelKey), Icon: Icons.Draft, visible: canWrite,
		count: inWorkspace ? countBadge(selectedProject?.draftCount, t('nav.nounDraft')) : null,
	};
	const showArchitecture = canWrite;
	const pageLinks: Array<{ path: string; label: string; Icon: ComponentType; visible: boolean; end?: boolean; count?: ReactNode }> = [
		{ path: APP_PAGES.overview.path, label: t(APP_PAGES.overview.labelKey), Icon: Icons.Overview, visible: canWrite && sections.tasks, end: true, count: overviewCount },
		{ path: tasksPath, label: t(APP_PAGES.tasks.labelKey), Icon: Icons.Tasks, visible: sections.tasks, count: countBadge(taskCount, t('nav.nounTask')) },
		...(isCollapsed && !inWorkspace ? [draftLink, milestoneLink] : [milestoneLink, draftLink]),
		{ path: APP_PAGES.documents.path, label: t(APP_PAGES.documents.labelKey), Icon: Icons.DocumentPage, visible: sections.docs, count: countBadge(docs.length, t('nav.nounDocument')) },
		{ path: APP_PAGES.decisions.path, label: t(APP_PAGES.decisions.labelKey), Icon: Icons.Decision, visible: sections.decisions, count: countBadge(decisions.length, t('nav.nounDecision')) },
		{ path: APP_PAGES.architecture.path, label: t(APP_PAGES.architecture.labelKey), Icon: Icons.Architecture, visible: showArchitecture },
		{ path: APP_PAGES.statistics.path, label: t(APP_PAGES.statistics.labelKey), Icon: Icons.Statistics, visible: sections.tasks },
		{ path: APP_PAGES.settings.path, label: t(APP_PAGES.settings.labelKey), Icon: Icons.DocumentSettings, visible: inWorkspace },
	].filter(({ visible }) => visible);

	const expandedRowSize = inWorkspace ? 'px-2 lg:h-7' : 'px-3 py-2 lg:h-[30px] lg:px-2 lg:py-0';
	const rowSize = isCollapsed ? 'justify-center min-h-12' : `min-h-11 lg:min-h-0 ${expandedRowSize}`;
	const pageItems = pageLinks.map(({ path, label, Icon, end, count }) => (
		<li key={path}>
			<NavLink
				to={path === tasksPath ? path + rememberedTaskFilters() : path}
				end={end}
				aria-label={isCollapsed ? label : undefined}
				data-tooltip-id={isCollapsed ? 'sidebar-tooltip' : undefined}
				data-tooltip-content={isCollapsed ? label : undefined}
				className={({ isActive }) => `flex items-center ${rowSize} ${navItemClass(isActive)}`}
			>
				<Icon />
				{!isCollapsed && (
					<>
						<span className="ml-3 truncate whitespace-nowrap text-sm lg:ml-[9px] lg:text-[13px]">{label}</span>
						{count && <span className="ml-auto shrink-0 text-xs text-ink-3">{count}</span>}
					</>
				)}
			</NavLink>
		</li>
	));

	const desktopSidebarSize = isCollapsed ? 'w-16 shrink-0' : 'w-56 shrink-0';
	const sidebarSize = onCloseDrawer
		? 'h-full w-full'
		: `min-h-full overflow-x-hidden transition-[width] duration-200 ease-[var(--ease-out-expo)] motion-reduce:transition-none ${desktopSidebarSize}`;

	return (
		<ErrorBoundary>
			<div className={`flex flex-col ${sidebarSize}`}>
			{/* Brand row: the logo links to Overview (/), beside the control that collapses the sidebar or closes the drawer. */}
			{isCollapsed ? (
				<div className="flex shrink-0 flex-col items-center gap-1 px-2 pt-2 pb-1">
					<BrandMark href="/" iconOnly label={t('nav.overview')} tooltipId="sidebar-tooltip" />
					<IconButton label={t('nav.expandSidebar')} onClick={toggleCollapse}>
						<ChevronRightIcon />
					</IconButton>
				</div>
			) : (
				<div className="flex h-12 shrink-0 items-center gap-2 pl-4 pr-2">
					<BrandMark href="/" label={t('nav.overview')} onClick={onCloseDrawer} />
					{onCloseDrawer ? (
						<IconButton label={t('nav.closeMenu')} touchTarget onClick={onCloseDrawer}>
							<CloseIcon />
						</IconButton>
					) : (
						<IconButton label={t('nav.collapseSidebar')} onClick={toggleCollapse}>
							<ChevronLeftIcon />
						</IconButton>
					)}
				</div>
			)}

			{/* Search: a button drawn as a field, which opens the search dialog, in a project and in the workspace view. The
			    collapsed sidebar shows only the icon. */}
			{canSearch && (isCollapsed ? (
				<div className="flex shrink-0 justify-center px-2 pb-2">
					<IconButton
						label={t('nav.searchShortcut')}
						title={t('nav.searchShortcut')}
						onClick={openSearch}
						aria-haspopup="dialog"
					>
						<SearchGlyphIcon className="size-4 shrink-0" />
					</IconButton>
				</div>
			) : (
				<div className="shrink-0 px-4 pb-3 lg:pl-1.5 lg:pr-0.5">
					<button
						type="button"
						onClick={openSearch}
						aria-haspopup="dialog"
						className="flex h-8 w-full items-center gap-2 rounded-control border border-line bg-surface pl-2.5 pr-2 text-left text-[13px] text-ink-3 transition-colors duration-200 hover:border-ink-3 focus-ring"
					>
						<SearchIcon />
						<span className="min-w-0 flex-1 truncate">{t('nav.searchOrJump')}</span>
						{/* The drawer is for narrow screens, mostly touch screens, so there the button leaves out the shortcut. */}
						{!onCloseDrawer && (
							<kbd className="rounded-[4px] border border-line px-1 py-[3px] font-mono text-[11px] leading-none font-medium text-ink-3">
								⌘K
							</kbd>
						)}
					</button>
				</div>
			))}

			{workspace ? <WorkspaceNavigation collapsed={isCollapsed}>
				{pageItems}
			</WorkspaceNavigation> : <nav className="flex-1 overflow-y-auto">
				{/* Error State */}
				{error && isCollapsed && onRetry && (
					<div className="px-2 py-3" role="alert">
						<button
							type="button"
							onClick={onRetry}
							className="flex w-full items-center justify-center rounded-control bg-blocked-bg p-3 font-bold text-blocked hover:bg-hover focus-ring"
							aria-label={t('nav.failedToLoadRetry')}
							title={t('nav.failedToLoadRetry')}
						>
							<span aria-hidden="true">!</span>
							<span className="sr-only">{t('common.retry')}</span>
						</button>
					</div>
				)}
				{error && !isCollapsed && (
					<div className="px-4 py-4">
						<div className="text-center p-4 bg-blocked-bg border border-blocked rounded-control">
							<p className="text-sm text-blocked mb-2">{t('nav.failedToLoad')}</p>
							{onRetry && (
								<Button variant="primary" size="sm" onClick={onRetry}>
									{t('common.retry')}
								</Button>
							)}
						</div>
					</div>
				)}
				
				<ul className={isCollapsed ? 'px-2 py-2 space-y-2' : 'space-y-1 px-4 lg:space-y-px lg:pl-1.5 lg:pr-0.5'}>
					{pageItems}
				</ul>

			</nav>}

			{/* The foot, in the project and the workspace view: Settings without a workspace file (in a workspace each project
			    lists its own Settings), then the theme switch and the version. */}
			<div className={`shrink-0 border-t border-line py-2 ${isCollapsed ? 'mx-2' : 'mx-4 lg:ml-1.5 lg:mr-0.5'}`}>
				{!workspace && (!isCollapsed ? (
					<NavLink
						to={APP_PAGES.settings.path}
						className={({ isActive }) =>
							`flex min-h-11 items-center px-3 py-2 lg:h-[30px] lg:min-h-0 lg:px-2 lg:py-0 ${navItemClass(isActive)}`
						}
					>
						<Icons.DocumentSettings />
						<span className="ml-3 text-sm lg:ml-[9px] lg:text-[13px]">{t(APP_PAGES.settings.labelKey)}</span>
					</NavLink>
				) : (
					<NavLink
						to={APP_PAGES.settings.path}
						data-tooltip-id="sidebar-tooltip"
						aria-label={t(APP_PAGES.settings.labelKey)}
						data-tooltip-content={t(APP_PAGES.settings.labelKey)}
						className={({ isActive }) =>
							`flex items-center justify-center p-3 ${navItemClass(isActive)}`
						}
					>
						<div className="w-6 h-6 flex items-center justify-center">
							<Icons.DocumentSettings />
						</div>
					</NavLink>
				))}
				<div className={isCollapsed ? 'flex flex-col items-center gap-0.5' : 'flex items-center justify-between'}>
					<div className={isCollapsed ? 'flex flex-col items-center gap-0.5' : 'flex items-center gap-0.5'}>
						<ThemeToggle />
						<LanguageSwitcher variant="sidebar" collapsed={isCollapsed} />
					</div>
					{version && (
						<span className={`font-mono text-ink-3 ${isCollapsed ? 'text-[10px] wrap-anywhere text-center' : 'pr-1 text-xs'}`}>
							v{version}
						</span>
					)}
				</div>
			</div>
			{/* The labels of the collapsed sidebar; z-20 keeps them above the content panel. */}
			<Tooltip id="sidebar-tooltip" place="right" className="z-20" />
			{/* The dialog goes into the body: on a narrow screen the sidebar sits inside the drawer's dialog element, which
			    hides everything in it once it closes. */}
			{canSearch &&
				typeof document !== 'undefined' &&
				createPortal(
					<SearchDialog
						isOpen={searchOpen}
						query={searchQuery}
						onQueryChange={setSearchQuery}
						statuses={statuses}
						tasksPath={tasksPath}
						onClose={() => setSearchOpen(false)}
					/>,
					document.body,
				)}
			</div>
		</ErrorBoundary>
	);
});

export default SideNavigation;
