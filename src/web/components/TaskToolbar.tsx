import { type Ref, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useI18n } from "../contexts/I18nContext";
import type { TranslationKey } from "../i18n";
import type { LaneMode } from "../lib/lanes.ts";
import { TASK_LAYOUT_PATHS, type TaskLayout } from "../lib/task-view.ts";
import { NewButton } from "./PageHeader";
import { Button, SegmentedNav } from "./ui";

interface TaskToolbarProps extends MilestoneLanesToggleProps {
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
	/** Absent without write access. */
	onNewTask?: () => void;
}

interface MilestoneLanesToggleProps {
	laneMode: LaneMode;
	onLaneModeChange: (mode: LaneMode) => void;
	/** Milestone lanes need at least one task with a milestone. */
	hasTasksWithMilestones: boolean;
}

const LAYOUT_LINKS: Array<{ layout: TaskLayout; labelKey: TranslationKey }> = [
	{ layout: "list", labelKey: "tasks.list" },
	{ layout: "board", labelKey: "tasks.board" },
	{ layout: "flow", labelKey: "tasks.flow" },
];

const LAYOUT_ICON_PATHS: Record<TaskLayout, string> = {
	flow: "M1.5 6h4v4h-4zM10.5 1.5h4v4h-4zM10.5 10.5h4v4h-4zM5.5 8H8V3.5h2.5M8 8v4.5h2.5",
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

export function ReadyFilter({ ready, onToggle }: { ready: boolean; onToggle: () => void }) {
	const { t } = useI18n();
	return (
		<Button
			variant="quiet"
			active={ready}
			aria-pressed={ready}
			title={t("tasks.readyTooltip")}
			leadingIcon={<ToolbarIcon path="m3.5 8.5 3 3 6-7" />}
			onClick={onToggle}
			className={ready ? "text-accent-text" : undefined}
		>
			{t("tasks.ready")}
		</Button>
	);
}

export function FilterButton({ ref, panelId, open, count, onToggle }: {
	ref?: Ref<HTMLButtonElement>;
	panelId: string;
	open: boolean;
	count: number;
	onToggle: () => void;
}) {
	const { t } = useI18n();
	return (
		<Button
			ref={ref}
			variant="quiet"
			active={open}
			aria-expanded={open}
			aria-controls={panelId}
			leadingIcon={<ToolbarIcon path="M2.5 3.5h11L9.5 8.4V12l-3 1.5V8.4z" />}
			onClick={onToggle}
		>
			{t("tasks.filter")}
			{count > 0 && (
				<span className="font-mono text-xs text-ink">
					{count}
					<span className="sr-only">{t("tasks.activeFiltersSr")}</span>
				</span>
			)}
		</Button>
	);
}

/** The switch between a board with and without milestone lanes. */
export function MilestoneLanesToggle({ laneMode, onLaneModeChange, hasTasksWithMilestones }: MilestoneLanesToggleProps) {
	const { t } = useI18n();
	// Lanes that are on can always be turned off, even after the last task with a milestone lost it.
	const canToggleLanes = hasTasksWithMilestones || laneMode === "milestone";
	return (
		<Button
			variant="quiet"
			active={laneMode === "milestone"}
			aria-pressed={laneMode === "milestone"}
			disabled={!canToggleLanes}
			title={canToggleLanes ? undefined : t("tasks.milestoneLanesDisabled")}
			leadingIcon={<ToolbarIcon path="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />}
			onClick={() => onLaneModeChange(laneMode === "milestone" ? "none" : "milestone")}
		>
			{t("tasks.milestoneLanes")}
		</Button>
	);
}

/**
 * The controls of the Tasks page in two groups. On the left, the layout switch, Ready outside Flow and the board's Milestone lanes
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
	const { t } = useI18n();
	const filterButtonRef = useRef<HTMLButtonElement>(null);

	return (
		<div className="flex flex-wrap items-center gap-2 @container">
			<div className="flex flex-wrap items-center gap-2">
				<SegmentedNav
					label={t("tasks.layout")}
					items={LAYOUT_LINKS.map((link) => ({
						key: link.layout,
						to: { pathname: TASK_LAYOUT_PATHS[link.layout], search: query },
						label: t(link.labelKey),
						icon: <TaskLayoutIcon layout={link.layout} />,
						current: link.layout === layout,
					}))}
				/>
				{layout !== "flow" && <ReadyFilter ready={ready} onToggle={onToggleReady} />}
				{layout === "board" && (
					<MilestoneLanesToggle
						laneMode={laneMode}
						onLaneModeChange={onLaneModeChange}
						hasTasksWithMilestones={hasTasksWithMilestones}
					/>
				)}
			</div>

			<div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 @[60rem]:w-auto">
				{isFiltered && (
					<Button
						variant="quiet"
						onClick={() => {
							onClearFilters();
							// The button goes away with the filters, so keyboard focus moves to Filter instead of being lost.
							filterButtonRef.current?.focus();
						}}
					>
						{t("tasks.clearFilters")}
					</Button>
				)}
				{/* Below md the search takes a row of its own under the buttons. */}
				<label className="order-last flex h-8 w-full items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-ink-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-strong md:order-none md:w-60">
					<ToolbarIcon path="M11.2 11.2 14 14M12.25 7a5.25 5.25 0 1 1-10.5 0 5.25 5.25 0 0 1 10.5 0z" />
					<input
						type="search"
						value={search}
						onChange={(event) => onSearchChange(event.target.value)}
						placeholder={t("tasks.searchTasks")}
						aria-label={t("tasks.searchTasks")}
						className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
					/>
				</label>
				<FilterButton ref={filterButtonRef} panelId={filterPanelId} open={isFilterPanelOpen}
					count={activeFilterCount} onToggle={onToggleFilterPanel} />
				{onNewTask && <NewButton label={t("tasks.newTask")} onClick={onNewTask} />}
			</div>
		</div>
	);
}
