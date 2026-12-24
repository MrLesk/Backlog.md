/**
 * The two panes of a Milestones tab: the milestones on the left, and the selected one with its tasks on the right. The
 * tab of a project (milestones-view.ts) and the tab of a workspace (workspace-milestones-view.ts) fill them.
 */

import { box, list } from "neo-neo-bblessed";
import { ActionBar, createInlineActionStrip, type InlineActionStrip } from "../components/action-bar.ts";
import { getTuiTheme, ROUNDED_BORDER } from "../theme.ts";
import type { BoxInterface, ListInterface } from "../tui.ts";
import type { ShellTabContext } from "./view-types.ts";

/** Which milestones the left pane lists. */
export type MilestoneFilter = "active" | "completed" | "archived";

const FILTERS: { id: MilestoneFilter; label: string }[] = [
	{ id: "active", label: "Active" },
	{ id: "completed", label: "Completed" },
	{ id: "archived", label: "Archived" },
];

/** The filter that the key V goes on to. */
export function nextMilestoneFilter(current: MilestoneFilter): MilestoneFilter {
	const index = FILTERS.findIndex(({ id }) => id === current);
	return FILTERS[(index + 1) % FILTERS.length]?.id ?? "active";
}

type MilestonePane = "milestones" | "tasks";

const DEFAULT_SUMMARY_HEIGHT = 4;

export interface MilestonePanes {
	readonly milestoneList: ListInterface;
	/** The actions for the selected milestone. */
	readonly detailActionStrip: InlineActionStrip;
	/** The text about the selected milestone, above its tasks. */
	readonly detailSummaryBox: BoxInterface;
	readonly milestoneTaskList: ListInterface;
	readonly actionBar: ActionBar;
	/** The pane that has the keys. */
	activePane(): MilestonePane;
	setPaneFocus(pane: MilestonePane): void;
	/** Gives the text about the selected milestone another height. The tasks begin right below it. */
	setSummaryHeight(rows: number): void;
	/** Shows how many milestones the left pane lists. */
	setMilestoneCount(count: number): void;
	/** Marks the current filter above the milestones. */
	showFilter(current: MilestoneFilter, onSelect: (filter: MilestoneFilter) => void): void;
	destroy(): void;
}

export function createMilestonePanes(ctx: ShellTabContext): MilestonePanes {
	const theme = getTuiTheme();
	let activePane: MilestonePane = "milestones";

	const leftPane = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: "48%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Milestones ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightPane = box({
		parent: ctx.viewport,
		top: 0,
		left: "48%",
		width: "52%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Milestone Details & Tasks ",
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const filterStrip = createInlineActionStrip({
		parent: leftPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const milestoneList = list({
		parent: leftPane,
		top: 1,
		left: 1,
		width: "100%-4",
		height: "100%-3",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		style: { bg: "default", selected: { inverse: true, bold: true } },
	}) as ListInterface;

	const detailActionStrip = createInlineActionStrip({
		parent: rightPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const detailSummaryBox = box({
		parent: rightPane,
		top: 1,
		left: 1,
		right: 1,
		tags: true,
		style: { bg: "default", fg: "default" },
	}) as BoxInterface;

	const milestoneTaskList = list({
		parent: rightPane,
		left: 1,
		width: "100%-4",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		style: { bg: "default", selected: { inverse: true, bold: true } },
	}) as ListInterface;

	const setSummaryHeight = (rows: number) => {
		const rowsAbove = 1 + rows; // The strip has one row.
		detailSummaryBox.height = rows;
		milestoneTaskList.top = rowsAbove;
		milestoneTaskList.height = `100%-${rowsAbove + 2}`; // The border has two rows.
	};
	setSummaryHeight(DEFAULT_SUMMARY_HEIGHT);

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (height) => {
			leftPane.height = `100%-${height}`;
			rightPane.height = `100%-${height}`;
		},
	});

	const setPaneFocus = (pane: MilestonePane) => {
		if (ctx.isOverlayOpen?.()) return;
		activePane = pane;
		const lStyle = leftPane.style as { border?: { fg?: string } };
		const rStyle = rightPane.style as { border?: { fg?: string } };
		if (lStyle.border) lStyle.border.fg = pane === "milestones" ? theme.borderFocus : theme.borderMuted;
		if (rStyle.border) rStyle.border.fg = pane === "tasks" ? theme.borderFocus : theme.borderMuted;
		if (pane === "milestones") milestoneList.focus();
		else milestoneTaskList.focus();
		ctx.screen.render();
	};

	milestoneList.on("focus", () => {
		activePane = "milestones";
	});
	milestoneTaskList.on("focus", () => {
		activePane = "tasks";
	});
	milestoneTaskList.key(["left", "h"], () => setPaneFocus("milestones"));

	return {
		milestoneList,
		detailActionStrip,
		detailSummaryBox,
		milestoneTaskList,
		actionBar,
		activePane: () => activePane,
		setPaneFocus,
		setSummaryHeight,
		setMilestoneCount: (count) => leftPane.setLabel?.(` Milestones (${count}) `),
		showFilter: (current, onSelect) =>
			filterStrip.update(
				FILTERS.map(({ id, label }) => ({ id, label, active: id === current, onPress: () => onSelect(id) })),
			),
		destroy: () => {
			actionBar.destroy();
			filterStrip.destroy();
			detailActionStrip.destroy();
			detailSummaryBox.destroy();
			milestoneTaskList.destroy();
			milestoneList.destroy();
			leftPane.destroy();
			rightPane.destroy();
		},
	};
}
