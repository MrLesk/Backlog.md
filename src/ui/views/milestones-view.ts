import { renderHorizontalSmoothBar } from "neo-neo-bblessed";
import {
	buildMilestoneBuckets,
	collectArchivedMilestoneKeys,
	listsNoMilestoneBucket,
	milestoneKey,
} from "../../core/milestones.ts";
import type { Milestone, MilestoneBucket, Task } from "../../types/index.ts";
import { NO_MILESTONE_FILTER_VALUE } from "../../utils/milestone-filter.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "../../utils/utc-date-display.ts";
import type { InlineActionPill } from "../components/action-bar.ts";
import { openSingleSelectFilterPopup } from "../components/filter-popup.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import { getStatusIcon } from "../status-icon.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ElementInterface } from "../tui.ts";
import { createMilestoneActions, type MilestoneToChange } from "./milestone-actions.ts";
import { createMilestonePanes, type MilestoneFilter, nextMilestoneFilter } from "./milestone-panes.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

type DisplayMilestoneEntry =
	{ kind: "bucket"; bucket: MilestoneBucket; entity?: Milestone } | { kind: "archived"; entity: Milestone };

export async function mountMilestonesTab(ctx: ShellTabContext): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	const panes = createMilestonePanes(ctx);
	const { milestoneList, detailActionStrip, detailSummaryBox, milestoneTaskList, actionBar } = panes;
	let filterMode: MilestoneFilter = "active";

	actionBar.setContent(
		` ${tuiFg("[Tab]", theme.accentText)}Next Tab | ${tuiFg("[V]", theme.accentText)}Active/Done/Arch | ${tuiFg("[←→]", theme.accentText)}Pane | ${tuiFg("[N]", theme.accentText)}New | ${tuiFg("[E]", theme.accentText)}Edit | ${tuiFg("[M]", theme.accentText)}Reassign Task | ${tuiFg("[K]", theme.accentText)}Board | ${tuiFg("[T]", theme.accentText)}Tasks | ${tuiFg("[A/R/X]", theme.accentText)}Lifecycle | ${formatShellKeyHints(theme)}`,
	);

	let entries: DisplayMilestoneEntry[] = [];
	let activeMilestones: Milestone[] = [];
	let statuses: string[] = ["To Do", "In Progress", "Done"];
	let currentBucketTasks: Task[] = [];

	const setFilterMode = (nextMode: MilestoneFilter) => {
		filterMode = nextMode;
		void reload();
	};

	const currentEntry = (): DisplayMilestoneEntry | undefined => entries[milestoneList.selected ?? 0];

	/** The selected milestone, unless it is archived or the row "No milestone". */
	const currentMilestone = (): MilestoneToChange | undefined => {
		const entry = currentEntry();
		if (entry?.kind !== "bucket" || entry.bucket.isNoMilestone) return undefined;
		const { bucket, entity } = entry;
		return { id: entity?.id ?? bucket.milestone ?? bucket.label, title: bucket.label, dueDate: entity?.dueDate };
	};

	const currentArchivedMilestone = (): MilestoneToChange | undefined => {
		const entry = currentEntry();
		return entry?.kind === "archived" ? entry.entity : undefined;
	};

	const syncDetail = () => {
		const entry = currentEntry();
		panes.showFilter(filterMode, setFilterMode);

		if (!entry) {
			currentBucketTasks = [];
			detailActionStrip.update([
				{ id: "new", shortcut: "N", label: "New Milestone", onPress: () => void actions.create() },
			]);
			detailSummaryBox.setContent(tuiFg("No milestones in this view.", theme.muted));
			milestoneTaskList.setItems([]);
			ctx.screen.render();
			return;
		}

		if (entry.kind === "archived") {
			currentBucketTasks = [];
			const due = entry.entity.dueDate ? ` · Due ${formatUtcDateForDisplay(entry.entity.dueDate)}` : "";
			detailActionStrip.update([
				{
					id: "restore",
					shortcut: "R",
					label: "Restore",
					tone: "success",
					onPress: () => void actions.restore(currentArchivedMilestone()),
				},
				{
					id: "delete",
					shortcut: "X",
					label: "Delete",
					tone: "danger",
					onPress: () => void actions.deleteArchived(currentArchivedMilestone()),
				},
			]);
			detailSummaryBox.setContent(
				`{bold}${entry.entity.id} - ${entry.entity.title}{/bold}${tuiFg(` (Archived${due})`, theme.muted)}\n` +
					`${entry.entity.description?.trim() || tuiFg("No description", theme.muted)}`,
			);
			milestoneTaskList.setItems([` ${tuiFg("Restore this milestone to manage tasks in it.", theme.muted)}`]);
			ctx.screen.render();
			return;
		}

		const { bucket, entity } = entry;
		currentBucketTasks = bucket.tasks;
		const bar = renderHorizontalSmoothBar(bucket.progress / 100, 18, {
			color: theme.success,
			trackColor: theme.borderMuted,
		});
		const due = entity?.dueDate ? ` · Due ${formatUtcDateForDisplay(entity.dueDate)}` : "";
		const filterTarget = bucket.isNoMilestone ? NO_MILESTONE_FILTER_VALUE : bucket.label;
		const pills: InlineActionPill[] = [
			{ id: "new", shortcut: "N", label: "New", onPress: () => void actions.create() },
			{
				id: "board",
				shortcut: "K",
				label: "Board",
				onPress: () => ctx.navigate({ tab: "kanban", milestoneFilter: filterTarget }),
			},
			{
				id: "tasks",
				shortcut: "T",
				label: "Tasks",
				onPress: () => ctx.navigate({ tab: "tasks", milestoneFilter: filterTarget }),
			},
		];
		if (!bucket.isNoMilestone) {
			pills.splice(1, 0, {
				id: "edit",
				shortcut: "E",
				label: "Edit",
				onPress: () => void actions.edit(currentMilestone()),
			});
			pills.push(
				{
					id: "archive",
					shortcut: "A",
					label: "Archive",
					tone: "waiting",
					onPress: () => void actions.archive(currentMilestone()),
				},
				{
					id: "remove",
					shortcut: "X",
					label: "Remove",
					tone: "danger",
					onPress: () => void actions.remove(currentMilestone()),
				},
			);
		}
		detailActionStrip.update(pills);

		const titlePrefix = entity ? `${entity.id} · ` : "";
		detailSummaryBox.setContent(
			`{bold}${titlePrefix}${bucket.label}{/bold}${tuiFg(due, theme.muted)}\n` +
				`${bar} {bold}${bucket.progress}%{/bold} (${bucket.doneCount}/${bucket.total} done)\n` +
				`${(entity?.description ?? "").split("\n")[0] || tuiFg("Select a task below to open or press [M] to reassign.", theme.muted)}`,
		);

		if (bucket.tasks.length === 0) {
			milestoneTaskList.setItems([` ${tuiFg("No tasks assigned to this milestone.", theme.muted)}`]);
		} else {
			milestoneTaskList.setItems(
				bucket.tasks.map((t) => {
					const icon = getStatusIcon(t.status, isTerminalStatus(t.status, statuses));
					return ` ${icon} {bold}${t.id}{/bold} - ${t.title} ${tuiFg(`[${t.status}]`, theme.muted)}`;
				}),
			);
			milestoneTaskList.items.forEach((item, index) => {
				(item as ElementInterface).on("click", () => {
					milestoneTaskList.select(index);
					openSelectedMilestoneTask(index);
				});
			});
			milestoneTaskList.select(0);
		}
		ctx.screen.render();
	};

	const reload = async () => {
		const [tasks, fileMilestones, archivedMilestones, config] = await Promise.all([
			ctx.core.queryTasks(),
			ctx.core.filesystem.listMilestones(),
			ctx.core.filesystem.listArchivedMilestones(),
			ctx.core.filesystem.loadConfig(),
		]);
		activeMilestones = fileMilestones;
		statuses = config?.statuses ?? ["To Do", "In Progress", "Done"];

		if (filterMode === "archived") {
			entries = archivedMilestones.map((entity) => ({ kind: "archived", entity }));
		} else {
			const archivedIds = collectArchivedMilestoneKeys(archivedMilestones, fileMilestones);
			const buckets = buildMilestoneBuckets(tasks, fileMilestones, statuses, {
				archivedMilestoneIds: archivedIds,
				archivedMilestones,
			});
			const byKey = new Map(fileMilestones.map((m) => [milestoneKey(m.id), m]));
			const byTitle = new Map(fileMilestones.map((m) => [milestoneKey(m.title), m]));
			const matching =
				filterMode === "completed"
					? buckets.filter((b) => !b.isNoMilestone && b.isCompleted)
					: buckets.filter((b) => (b.isNoMilestone ? listsNoMilestoneBucket(b) : !b.isCompleted));
			entries = matching.map((bucket) => ({
				kind: "bucket",
				bucket,
				entity: byKey.get(milestoneKey(bucket.milestone ?? "")) ?? byTitle.get(milestoneKey(bucket.label)),
			}));
		}

		panes.setMilestoneCount(entries.length);
		if (entries.length === 0) {
			milestoneList.setItems([` ${tuiFg(`No ${filterMode} milestones.`, theme.muted)}`]);
		} else {
			milestoneList.setItems(
				entries.map((entry) => {
					if (entry.kind === "archived") {
						return ` ${tuiFg("▣", theme.muted)} {bold}${entry.entity.id}{/bold} ${entry.entity.title}`;
					}
					const bar = renderHorizontalSmoothBar(entry.bucket.progress / 100, 6, {
						color: theme.accent,
						trackColor: theme.borderMuted,
					});
					const prefix = entry.entity ? `${tuiFg(entry.entity.id, theme.accentText)} ` : "";
					return ` ${bar} ${prefix}{bold}${entry.bucket.label}{/bold} ${tuiFg(`(${entry.bucket.doneCount}/${entry.bucket.total})`, theme.muted)}`;
				}),
			);
			milestoneList.select(0);
		}
		syncDetail();
	};

	const actions = createMilestoneActions({
		ctx,
		reload,
		showAnswer: (message) => actionBar.showNotice(` ${tuiFg(message, theme.success)}`),
		showError: (message) => actionBar.showNotice(` ${tuiFg(message, theme.danger)}`),
		focusTab: () => panes.setPaneFocus(panes.activePane()),
	});

	const handleReassignTask = () =>
		actions.run(async () => {
			const task = currentBucketTasks[milestoneTaskList.selected ?? 0];
			if (!task) return;
			const chosen = await openSingleSelectFilterPopup({
				screen: ctx.screen,
				title: `Assign Milestone for ${task.id}`,
				selectedValue: task.milestone ?? "",
				choices: [
					{ value: "", label: "No milestone" },
					...activeMilestones.map((m) => ({ value: m.id, label: `${m.id} · ${m.title}` })),
				],
			});
			if (chosen === null) return;
			await ctx.core.editTask(task.id, { milestone: chosen || null });
			return `Updated milestone for ${task.id}.`;
		});

	milestoneList.on("select item", syncDetail);

	const openSelectedMilestoneTask = (idx = milestoneTaskList.selected ?? 0) => {
		if (actions.isRunning() || ctx.isOverlayOpen?.()) return;
		const task = currentBucketTasks[idx];
		if (task) ctx.navigate({ tab: "tasks", selectedTaskId: task.id });
	};
	milestoneTaskList.key(["enter", "linefeed"], () => openSelectedMilestoneTask());
	milestoneTaskList.on("select", (_item: unknown, idx: unknown) => {
		if (typeof idx === "number") openSelectedMilestoneTask(idx);
	});
	milestoneList.key(["right", "l", "enter"], () => {
		if (currentBucketTasks.length > 0) panes.setPaneFocus("tasks");
	});

	keys.bind(["v", "V"], () => {
		if (!actions.isRunning()) setFilterMode(nextMilestoneFilter(filterMode));
	});
	keys.bind(["n", "N"], () => void actions.create());
	keys.bind(["e", "E"], () => void actions.edit(currentMilestone()));
	keys.bind(["a", "A"], () => void actions.archive(currentMilestone()));
	keys.bind(["r", "R"], () => void actions.restore(currentArchivedMilestone()));
	keys.bind(["x", "X"], () => {
		if (filterMode === "archived") void actions.deleteArchived(currentArchivedMilestone());
		else void actions.remove(currentMilestone());
	});
	keys.bind(["m", "M"], () => void handleReassignTask());
	keys.bind(["k", "K"], () => {
		const entry = currentEntry();
		if (!actions.isRunning() && entry?.kind === "bucket") {
			const filterTarget = entry.bucket.isNoMilestone ? NO_MILESTONE_FILTER_VALUE : entry.bucket.label;
			ctx.navigate({ tab: "kanban", milestoneFilter: filterTarget });
		}
	});
	keys.bind(["t", "T"], () => {
		const entry = currentEntry();
		if (!actions.isRunning() && entry?.kind === "bucket") {
			const filterTarget = entry.bucket.isNoMilestone ? NO_MILESTONE_FILTER_VALUE : entry.bucket.label;
			ctx.navigate({ tab: "tasks", milestoneFilter: filterTarget });
		}
	});

	await reload();
	panes.setPaneFocus("milestones");

	return {
		isModalActive: actions.isRunning,
		focus: () => panes.setPaneFocus(panes.activePane()),
		onResize: () => actionBar.refresh(),
		destroy: () => {
			keys.unbindAll();
			panes.destroy();
		},
	};
}
