import { box, list, renderHorizontalSmoothBar } from "neo-neo-bblessed";
import {
	buildMilestoneBuckets,
	collectArchivedMilestoneKeys,
	listsNoMilestoneBucket,
	MilestoneHandlers,
	milestoneKey,
} from "../../core/milestones.ts";
import type { Milestone, MilestoneBucket, Task } from "../../types/index.ts";
import { NO_MILESTONE_FILTER_VALUE } from "../../utils/milestone-filter.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "../../utils/utc-date-display.ts";
import { ActionBar, createInlineActionStrip, type InlineActionPill } from "../components/action-bar.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { openSingleSelectFilterPopup } from "../components/filter-popup.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import { getStatusIcon } from "../status-icon.ts";
import { getTuiTheme, ROUNDED_BORDER, tuiFg } from "../theme.ts";
import type { BoxInterface, ElementInterface, ListInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

type MilestoneViewFilter = "active" | "completed" | "archived";

type DisplayMilestoneEntry =
	| { kind: "bucket"; bucket: MilestoneBucket; entity?: Milestone }
	| { kind: "archived"; entity: Milestone };

export async function mountMilestonesTab(ctx: ShellTabContext): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	const handlers = new MilestoneHandlers(ctx.core);
	let modalOpen = false;
	let filterMode: MilestoneViewFilter = "active";
	let activePane: "milestones" | "tasks" = "milestones";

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
		height: 4,
		tags: true,
		style: { bg: "default", fg: "default" },
	}) as BoxInterface;

	const milestoneTaskList = list({
		parent: rightPane,
		top: 5,
		left: 1,
		width: "100%-4",
		height: "100%-7",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		style: { bg: "default", selected: { inverse: true, bold: true } },
	}) as ListInterface;

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (h) => {
			leftPane.height = `100%-${h}`;
			rightPane.height = `100%-${h}`;
		},
	});
	actionBar.setContent(
		` ${tuiFg("[Tab]", theme.accentText)}Next Tab | ${tuiFg("[V]", theme.accentText)}Active/Done/Arch | ${tuiFg("[←→]", theme.accentText)}Pane | ${tuiFg("[N]", theme.accentText)}New | ${tuiFg("[E]", theme.accentText)}Edit | ${tuiFg("[M]", theme.accentText)}Reassign Task | ${tuiFg("[K]", theme.accentText)}Board | ${tuiFg("[T]", theme.accentText)}Tasks | ${tuiFg("[A/R/X]", theme.accentText)}Lifecycle | ${formatShellKeyHints(theme)}`,
	);

	let entries: DisplayMilestoneEntry[] = [];
	let activeMilestones: Milestone[] = [];
	let statuses: string[] = ["To Do", "In Progress", "Done"];
	let currentBucketTasks: Task[] = [];

	const setPaneFocus = (pane: "milestones" | "tasks") => {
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

	const setFilterMode = (nextMode: MilestoneViewFilter) => {
		filterMode = nextMode;
		void reload();
	};

	const currentEntry = (): DisplayMilestoneEntry | undefined => entries[milestoneList.selected ?? 0];

	const syncDetail = () => {
		const entry = currentEntry();
		filterStrip.update([
			{ id: "active", label: "Active", active: filterMode === "active", onPress: () => setFilterMode("active") },
			{
				id: "completed",
				label: "Completed",
				active: filterMode === "completed",
				onPress: () => setFilterMode("completed"),
			},
			{
				id: "archived",
				label: "Archived",
				active: filterMode === "archived",
				onPress: () => setFilterMode("archived"),
			},
		]);

		if (!entry) {
			currentBucketTasks = [];
			detailActionStrip.update([
				{ id: "new", shortcut: "N", label: "New Milestone", onPress: () => void handleCreate() },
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
				{ id: "restore", shortcut: "R", label: "Restore", tone: "success", onPress: () => void handleRestore() },
				{ id: "delete", shortcut: "X", label: "Delete", tone: "danger", onPress: () => void handleDeleteArchived() },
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
			{ id: "new", shortcut: "N", label: "New", onPress: () => void handleCreate() },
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
			pills.splice(1, 0, { id: "edit", shortcut: "E", label: "Edit", onPress: () => void handleEdit() });
			pills.push(
				{ id: "archive", shortcut: "A", label: "Archive", tone: "waiting", onPress: () => void handleArchive() },
				{ id: "remove", shortcut: "X", label: "Remove", tone: "danger", onPress: () => void handleRemove() },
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

		leftPane.setLabel?.(` Milestones (${entries.length}) `);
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

	const runModal = async (fn: () => Promise<void>) => {
		if (modalOpen) return;
		modalOpen = true;
		try {
			await fn();
		} catch (error) {
			actionBar.showNotice(` ${tuiFg(error instanceof Error ? error.message : String(error), theme.danger)}`);
		} finally {
			modalOpen = false;
			setPaneFocus(activePane);
		}
	};

	const handleCreate = () =>
		runModal(async () => {
			const name = await openTextPromptPopup({
				screen: ctx.screen,
				title: "New Milestone",
				label: "Milestone title:",
				placeholder: "Release 2.1",
				confirmLabel: "Next",
			});
			if (!name) return;
			const dueDate = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Milestone Due Date (Optional)",
				label: "Due date (YYYY-MM-DD, or leave blank):",
				allowEmpty: true,
				confirmLabel: "Create",
			});
			if (dueDate === null) return;
			const res = await handlers.addMilestone({ name, ...(dueDate ? { dueDate } : {}) });
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(res.message, theme.success)}`);
		});

	const handleEdit = () =>
		runModal(async () => {
			const entry = currentEntry();
			if (entry?.kind !== "bucket" || entry.bucket.isNoMilestone) return;
			const sourceName = entry.entity?.id ?? entry.bucket.milestone ?? entry.bucket.label;
			const nextTitle = await openTextPromptPopup({
				screen: ctx.screen,
				title: `Edit Milestone (${entry.bucket.label})`,
				label: "Milestone title:",
				initialValue: entry.bucket.label,
			});
			if (!nextTitle) return;
			const nextDue = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Edit Due Date",
				label: "Due date (YYYY-MM-DD, or clear to remove):",
				initialValue: entry.entity?.dueDate ?? "",
				allowEmpty: true,
			});
			if (nextDue === null) return;
			const res = await handlers.renameMilestone({
				from: sourceName,
				to: nextTitle,
				dueDate: nextDue ? nextDue : null,
				updateTasks: true,
			});
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(res.message, theme.success)}`);
		});

	const handleArchive = () =>
		runModal(async () => {
			const entry = currentEntry();
			if (entry?.kind !== "bucket" || entry.bucket.isNoMilestone) return;
			const target = entry.entity?.id ?? entry.bucket.milestone ?? entry.bucket.label;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Archive Milestone",
				message: `Archive "${entry.bucket.label}"?`,
			});
			if (!ok) return;
			const res = await handlers.archiveMilestone({ name: target });
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(res.message, theme.success)}`);
		});

	const handleRestore = () =>
		runModal(async () => {
			const entry = currentEntry();
			if (entry?.kind !== "archived") return;
			const res = await handlers.restoreMilestone({ name: entry.entity.id });
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(res.message, theme.success)}`);
		});

	const handleDeleteArchived = () =>
		runModal(async () => {
			const entry = currentEntry();
			if (entry?.kind !== "archived") return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Delete Archived Milestone",
				message: `Permanently delete "${entry.entity.title}"?`,
			});
			if (!ok) return;
			const res = await handlers.deleteMilestone({ name: entry.entity.id });
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(res.message, theme.success)}`);
		});

	const handleRemove = () =>
		runModal(async () => {
			const entry = currentEntry();
			if (entry?.kind !== "bucket" || entry.bucket.isNoMilestone) return;
			const target = entry.entity?.id ?? entry.bucket.milestone ?? entry.bucket.label;
			const mode = await openSingleSelectFilterPopup({
				screen: ctx.screen,
				title: `Remove "${entry.bucket.label}"`,
				selectedValue: "clear",
				choices: [
					{ value: "clear", label: "Clear milestone from assigned tasks" },
					{ value: "keep", label: "Keep raw milestone value on tasks" },
				],
			});
			if (!mode) return;
			const res = await handlers.removeMilestone({
				name: target,
				taskHandling: mode === "keep" ? "keep" : "clear",
			});
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(res.message, theme.success)}`);
		});

	const handleReassignTask = () =>
		runModal(async () => {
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
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Updated milestone for ${task.id}.`, theme.success)}`);
		});

	milestoneList.on("select item", syncDetail);
	milestoneList.on("focus", () => {
		activePane = "milestones";
	});
	milestoneTaskList.on("focus", () => {
		activePane = "tasks";
	});

	const openSelectedMilestoneTask = (idx = milestoneTaskList.selected ?? 0) => {
		if (modalOpen || ctx.isOverlayOpen?.()) return;
		const task = currentBucketTasks[idx];
		if (task) ctx.navigate({ tab: "tasks", selectedTaskId: task.id });
	};
	milestoneTaskList.key(["enter", "linefeed"], () => openSelectedMilestoneTask());
	milestoneTaskList.on("select", (_item: unknown, idx: unknown) => {
		if (typeof idx === "number") openSelectedMilestoneTask(idx);
	});
	milestoneList.key(["right", "l", "enter"], () => {
		if (currentBucketTasks.length > 0) setPaneFocus("tasks");
	});
	milestoneTaskList.key(["left", "h"], () => setPaneFocus("milestones"));

	keys.bind(["v", "V"], () => {
		if (modalOpen) return;
		const order: MilestoneViewFilter[] = ["active", "completed", "archived"];
		const next = order[(order.indexOf(filterMode) + 1) % order.length] ?? "active";
		setFilterMode(next);
	});
	keys.bind(["n", "N"], () => void handleCreate());
	keys.bind(["e", "E"], () => void handleEdit());
	keys.bind(["a", "A"], () => void handleArchive());
	keys.bind(["r", "R"], () => void handleRestore());
	keys.bind(["x", "X"], () => {
		if (filterMode === "archived") void handleDeleteArchived();
		else void handleRemove();
	});
	keys.bind(["m", "M"], () => void handleReassignTask());
	keys.bind(["k", "K"], () => {
		const entry = currentEntry();
		if (!modalOpen && entry?.kind === "bucket") {
			const filterTarget = entry.bucket.isNoMilestone ? NO_MILESTONE_FILTER_VALUE : entry.bucket.label;
			ctx.navigate({ tab: "kanban", milestoneFilter: filterTarget });
		}
	});
	keys.bind(["t", "T"], () => {
		const entry = currentEntry();
		if (!modalOpen && entry?.kind === "bucket") {
			const filterTarget = entry.bucket.isNoMilestone ? NO_MILESTONE_FILTER_VALUE : entry.bucket.label;
			ctx.navigate({ tab: "tasks", milestoneFilter: filterTarget });
		}
	});

	await reload();
	setPaneFocus("milestones");

	return {
		isModalActive: () => modalOpen,
		focus: () => setPaneFocus(activePane),
		onResize: () => actionBar.refresh(),
		destroy: () => {
			keys.unbindAll();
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
