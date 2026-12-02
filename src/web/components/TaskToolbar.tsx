import { useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import type { LaneMode } from "../lib/lanes.ts";
import { TASK_LAYOUT_PATHS, type TaskLayout } from "../lib/task-view.ts";

interface TaskToolbarProps {
	layout: TaskLayout;
	ready: boolean;
	onToggleReady: () => void;
	search: string;
	onSearchChange: (search: string) => void;
	/** How many filters of the Filter panel are set. */
	activeFilterCount: number;
	filterPanelId: string;
	isFilterPanelOpen: boolean;
	onToggleFilterPanel: () => void;
	/** True while the search or a filter narrows the tasks; Clear filters shows only then. */
	isFiltered: boolean;
	onClearFilters: () => void;
	laneMode: LaneMode;
	onLaneModeChange: (mode: LaneMode) => void;
	/** Milestone lanes need at least one task with a milestone. */
	hasTasksWithMilestones: boolean;
	/** Absent without write access. */
	onNewTask?: () => void;
}

const QUIET_BUTTON_CLASS =
	"inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control px-2.5 text-sm font-medium text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent";

const LAYOUT_LINKS: Array<{ layout: TaskLayout; label: string }> = [
	{ layout: "list", label: "List" },
	{ layout: "board", label: "Board" },
];

const LAYOUT_ICON_PATHS: Record<TaskLayout, string> = {
	list: "M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01",
	board: "M2.5 3.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1zM9.5 3.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1z",
};

function ToolbarIcon({ path }: { path: string }) {
	return (
		<svg viewBox="0 0 16 16" className="size-3.5 shrink-0" aria-hidden="true">
			<path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

/** The icon of a layout of the Tasks page: on the layout switch, and on links that open a layout, such as a milestone's. */
export function TaskLayoutIcon({ layout }: { layout: TaskLayout }) {
	return <ToolbarIcon path={LAYOUT_ICON_PATHS[layout]} />;
}

/**
 * The controls of the Tasks page in two groups. On the left, the layout switch, Ready and the board's Milestone lanes
 * toggle; on the right, Clear filters, the search, Filter and New task. The right group keeps to the right edge and
 * Clear filters is its first control, so nothing right of the search appears or disappears. In a toolbar narrower
 * than 60rem, where both groups with every control do not fit on one row, the right group always takes a row of
 * its own, so changing the layout or typing the first letter never moves the search either. It holds no state;
 * TasksPage owns the URL the controls change.
 */
export default function TaskToolbar({
	layout,
	ready,
	onToggleReady,
	search,
	onSearchChange,
	activeFilterCount,
	filterPanelId,
	isFilterPanelOpen,
	onToggleFilterPanel,
	isFiltered,
	onClearFilters,
	laneMode,
	onLaneModeChange,
	hasTasksWithMilestones,
	onNewTask,
}: TaskToolbarProps) {
	// The switch keeps the query string, so the filters and the search stay applied in the other layout.
	const { search: query } = useLocation();
	const filterButtonRef = useRef<HTMLButtonElement>(null);

	// Lanes that are on can always be turned off, even after the last task with a milestone lost it.
	const canToggleLanes = hasTasksWithMilestones || laneMode === "milestone";

	return (
		<div className="flex flex-wrap items-center gap-2 @container">
			<div className="flex flex-wrap items-center gap-2">
				<nav aria-label="Layout" className="inline-flex gap-0.5 rounded-[9px] bg-surface-2 p-0.5">
					{LAYOUT_LINKS.map((link) => {
						const isCurrent = link.layout === layout;
						return (
							<Link
								key={link.layout}
								to={{ pathname: TASK_LAYOUT_PATHS[link.layout], search: query }}
								aria-current={isCurrent ? "page" : undefined}
								className={`flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-sm font-medium transition-colors duration-200 focus-ring ${
									isCurrent ? "bg-surface text-ink ring-1 ring-line" : "text-ink-2 hover:text-ink"
								}`}
							>
								<TaskLayoutIcon layout={link.layout} />
								{link.label}
							</Link>
						);
					})}
				</nav>
				<button
					type="button"
					aria-pressed={ready}
					title="Show unstarted tasks whose dependencies are complete"
					onClick={onToggleReady}
					className={`${QUIET_BUTTON_CLASS} aria-pressed:bg-surface-2 aria-pressed:text-accent-text aria-pressed:ring-1 aria-pressed:ring-line`}
				>
					<ToolbarIcon path="m3.5 8.5 3 3 6-7" />
					Ready
				</button>
				{layout === "board" && (
					<button
						type="button"
						aria-pressed={laneMode === "milestone"}
						disabled={!canToggleLanes}
						title={canToggleLanes ? undefined : "No tasks have milestones. Assign milestones to tasks first."}
						onClick={() => onLaneModeChange(laneMode === "milestone" ? "none" : "milestone")}
						className={`${QUIET_BUTTON_CLASS} ${laneMode === "milestone" ? "bg-surface-2 text-ink" : ""}`}
					>
						<ToolbarIcon path="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
						Milestone lanes
					</button>
				)}
			</div>

			<div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 @[60rem]:w-auto">
				{isFiltered && (
					<button
						type="button"
						onClick={() => {
							onClearFilters();
							// The button goes away with the filters, so keyboard focus moves to Filter instead of being lost.
							filterButtonRef.current?.focus();
						}}
						className={QUIET_BUTTON_CLASS}
					>
						Clear filters
					</button>
				)}
				{/* Below md the search takes a row of its own under the buttons. */}
				<label className="order-last flex h-8 w-full items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-ink-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-strong md:order-none md:w-60">
					<ToolbarIcon path="M11.2 11.2 14 14M12.25 7a5.25 5.25 0 1 1-10.5 0 5.25 5.25 0 0 1 10.5 0z" />
					<input
						type="search"
						value={search}
						onChange={(event) => onSearchChange(event.target.value)}
						placeholder="Search tasks"
						aria-label="Search tasks"
						className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
					/>
				</label>
				<button
					ref={filterButtonRef}
					type="button"
					aria-expanded={isFilterPanelOpen}
					aria-controls={filterPanelId}
					onClick={onToggleFilterPanel}
					className={`${QUIET_BUTTON_CLASS} ${isFilterPanelOpen ? "bg-surface-2 text-ink" : ""}`}
				>
					<ToolbarIcon path="M2.5 3.5h11L9.5 8.4V12l-3 1.5V8.4z" />
					Filter
					{activeFilterCount > 0 && (
						<span className="font-mono text-xs text-ink">
							{activeFilterCount}
							<span className="sr-only"> active</span>
						</span>
					)}
				</button>
				{onNewTask && (
					<button
						type="button"
						onClick={onNewTask}
						className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control bg-ink px-3 text-sm font-medium text-on-ink transition-opacity duration-200 hover:opacity-90 focus-ring"
					>
						<ToolbarIcon path="M8 3.5v9M3.5 8h9" />
						New task
					</button>
				)}
			</div>
		</div>
	);
}
