import blessed, { box, list, markdownview } from "neo-neo-bblessed";
import type { TaskEditResult } from "../../core/backlog.ts";
import { TaskCompletionConflict } from "../../core/task-completion.ts";
import type { Task } from "../../types/index.ts";
import { copyToClipboard } from "../../utils/clipboard.ts";
import { formatVacatedIdCleanupMessage } from "../../utils/task-links.ts";
import { sortTasks } from "../../utils/task-sorting.ts";
import { ActionBar, createInlineActionStrip } from "../components/action-bar.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { openTaskComposer } from "../components/task-composer.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import { formatPriorityMarker } from "../priority-marker.ts";
import { formatDeletionNotice, formatEditTaskOutcomeNotice } from "../task-lifecycle.ts";
import { getTuiTheme, ROUNDED_BORDER, tuiFg } from "../theme.ts";
import { addScrollKeys, type BoxInterface, type ListInterface, type MarkdownViewInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

function draftMatchesQuery(draft: Task, needle: string): boolean {
	const haystack = [draft.id, draft.title, draft.description ?? "", ...(draft.labels ?? [])].join(" ");
	return haystack.toLowerCase().includes(needle);
}

function formatDraftMarkdown(draft: Task, archived: boolean): string {
	const lines: string[] = [`# ${draft.id} - ${draft.title}`, ""];
	const badges = [
		archived ? "**State:** Archived Draft" : "**State:** Active Draft",
		...(draft.priority ? [`**Priority:** ${draft.priority}`] : []),
		...(draft.labels?.length ? [`**Labels:** ${draft.labels.join(", ")}`] : []),
		`**Created:** ${draft.createdDate}`,
	];
	lines.push(badges.join(" · "), "");
	lines.push("## Description", draft.description?.trim() || "*No description provided.*", "");
	if (draft.acceptanceCriteriaItems?.length) {
		lines.push("## Acceptance Criteria");
		for (const item of draft.acceptanceCriteriaItems) {
			lines.push(`- [${item.checked ? "x" : " "}] ${item.text}`);
		}
		lines.push("");
	}
	return lines.join("\n");
}

export async function mountDraftsTab(
	ctx: ShellTabContext,
	options: { initialDraftId?: string } = {},
): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	let modalOpen = false;
	let showArchived = false;
	let searchQuery = "";
	let preferredId = options.initialDraftId;

	const leftPane = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: "44%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Drafts ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightPane = box({
		parent: ctx.viewport,
		top: 0,
		left: "44%",
		width: "56%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Draft Preview ",
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const filterStrip = createInlineActionStrip({
		parent: leftPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const draftList = list({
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

	const actionStrip = createInlineActionStrip({
		parent: rightPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const reader = markdownview({
		parent: rightPane,
		top: 1,
		left: 1,
		right: 1,
		bottom: 0,
		markdown: "",
		style: { bg: "default", fg: "default" },
	}) as MarkdownViewInterface;
	addScrollKeys(reader, ctx.screen);

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (h) => {
			leftPane.height = `100%-${h}`;
			rightPane.height = `100%-${h}`;
		},
	});
	actionBar.setContent(
		` ${tuiFg("[Tab]", theme.accentText)}Next Tab | ${tuiFg("[V]", theme.accentText)}Active/Arch | ${tuiFg("[/]", theme.accentText)}Search | ${tuiFg("[N]", theme.accentText)}New Draft | ${tuiFg("[P]", theme.accentText)}Promote | ${tuiFg("[E]", theme.accentText)}Edit | ${tuiFg("[A/R/X]", theme.accentText)}Lifecycle | ${tuiFg("[Y]", theme.accentText)}Yank | ${formatShellKeyHints(theme)}`,
	);

	let visibleDrafts: Task[] = [];
	let statuses: string[] = ["To Do", "In Progress", "Done"];
	let priorities: string[] | undefined;
	let types: string[] | undefined;

	const selectedDraft = (): Task | undefined => visibleDrafts[draftList.selected ?? 0];

	const syncPreview = () => {
		filterStrip.update([
			{
				id: "active",
				label: "Active",
				active: !showArchived,
				onPress: () => {
					showArchived = false;
					void reload();
				},
			},
			{
				id: "archived",
				label: "Archived",
				active: showArchived,
				onPress: () => {
					showArchived = true;
					void reload();
				},
			},
			{
				id: "search",
				shortcut: "/",
				label: searchQuery || "Search",
				tone: searchQuery ? "waiting" : "accent",
				onPress: () => void handleSearch(),
			},
		]);

		const current = selectedDraft();
		if (!current) {
			actionStrip.update([{ id: "new", shortcut: "N", label: "New Draft", onPress: () => void handleCreateDraft() }]);
			reader.setMarkdown(
				showArchived
					? "*No archived drafts found.*"
					: "*No active drafts. Press **[N]** or click **[N]New Draft** to capture an idea.*",
			);
			ctx.screen.render();
			return;
		}

		if (showArchived) {
			actionStrip.update([
				{ id: "restore", shortcut: "R", label: "Restore", tone: "success", onPress: () => void handleRestore() },
				{ id: "delete", shortcut: "X", label: "Delete", tone: "danger", onPress: () => void handleDelete() },
				{ id: "yank", shortcut: "Y", label: "Yank", onPress: () => void handleYank() },
			]);
		} else {
			actionStrip.update([
				{ id: "promote", shortcut: "P", label: "Promote to Task", active: true, onPress: () => void handlePromote() },
				{ id: "new", shortcut: "N", label: "New", onPress: () => void handleCreateDraft() },
				{ id: "edit", shortcut: "E", label: "Edit", onPress: () => void handleEdit() },
				{ id: "archive", shortcut: "A", label: "Archive", tone: "waiting", onPress: () => void handleArchive() },
				{ id: "yank", shortcut: "Y", label: "Yank", onPress: () => void handleYank() },
			]);
		}
		reader.setMarkdown(formatDraftMarkdown(current, showArchived));
		ctx.screen.render();
	};

	const reload = async () => {
		const [config, rawDrafts] = await Promise.all([
			ctx.core.filesystem.loadConfig(),
			showArchived ? ctx.core.filesystem.listArchivedDrafts() : ctx.core.filesystem.listDrafts(),
		]);
		statuses = config?.statuses ?? ["To Do", "In Progress", "Done"];
		priorities = config?.priorities;
		types = config?.types;

		const needle = searchQuery.trim().toLowerCase();
		const filtered = needle ? rawDrafts.filter((d) => draftMatchesQuery(d, needle)) : rawDrafts;
		visibleDrafts = sortTasks(filtered, "priority", priorities);

		leftPane.setLabel?.(` ${showArchived ? "Archived Drafts" : "Drafts"} (${visibleDrafts.length}) `);
		if (visibleDrafts.length === 0) {
			draftList.setItems([` ${tuiFg("No matching drafts.", theme.muted)}`]);
		} else {
			draftList.setItems(
				visibleDrafts.map((d) => {
					const marker = formatPriorityMarker(d.priority, priorities) || "-";
					const labels = d.labels?.length ? ` ${tuiFg(`[${d.labels.join(", ")}]`, theme.waiting)}` : "";
					return ` {bold}${d.id}{/bold} ${marker} ${d.title}${labels}`;
				}),
			);
			const idx = preferredId ? visibleDrafts.findIndex((d) => d.id.toLowerCase() === preferredId?.toLowerCase()) : 0;
			preferredId = undefined;
			draftList.select(Math.max(0, idx));
		}
		syncPreview();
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
			draftList.focus();
			ctx.screen.render();
		}
	};

	const handleSearch = () =>
		runModal(async () => {
			const next = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Filter Drafts",
				label: "Search by ID, title, label, or description (leave blank to clear):",
				initialValue: searchQuery,
				allowEmpty: true,
				confirmLabel: "Apply",
			});
			if (next === null) return;
			searchQuery = next;
			await reload();
		});

	const handleCreateDraft = () =>
		runModal(async () => {
			const created = await openTaskComposer({
				screen: ctx.screen,
				title: "Create Draft",
				statuses,
				initialStatus: "Draft",
				types,
				priorities,
				persist: async (input) => {
					const cfg = await ctx.core.filesystem.loadConfig();
					return (await ctx.core.createTaskFromInput({ ...input, status: "Draft" }, cfg?.autoCommit ?? false)).task;
				},
			});
			if (created) {
				showArchived = false;
				preferredId = created.id;
				ctx.onDataChanged?.();
				await reload();
				actionBar.showNotice(` ${tuiFg(`Created draft ${created.id}.`, theme.success)}`);
			}
		});

	const handlePromote = () =>
		runModal(async () => {
			const current = selectedDraft();
			if (!current || showArchived) return;
			let promoted: TaskEditResult | null;
			try {
				promoted = await ctx.core.promoteDraft(current.id);
			} catch (error) {
				if (!(error instanceof TaskCompletionConflict)) throw error;
				const confirmed = await openConfirmPopup({
					screen: ctx.screen,
					title: "Confirm completion",
					message: blessed.helpers.escape(error.prompt),
				});
				if (!confirmed) return;
				promoted = await ctx.core.promoteDraft(current.id, undefined, { force: true });
			}
			if (promoted) {
				ctx.onDataChanged?.();
				await reload();
				const summary = `Promoted ${current.id} to ${promoted.task.id}.`;
				const notice = formatVacatedIdCleanupMessage(current.id, promoted);
				actionBar.showNotice(` ${tuiFg(notice ? `${summary}\n${notice}` : summary, theme.success)}`);
			}
		});

	const handleEdit = () =>
		runModal(async () => {
			const current = selectedDraft();
			if (!current || showArchived) return;
			const res = await ctx.core.editTaskInTui(current.id, ctx.screen, current);
			await reload();
			actionBar.showNotice(formatEditTaskOutcomeNotice(current, res));
		});

	const handleArchive = () =>
		runModal(async () => {
			const current = selectedDraft();
			if (!current || showArchived) return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Archive Draft",
				message: `Archive draft "${current.id}"?`,
			});
			if (!ok) return;
			await ctx.core.archiveDraft(current.id);
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Archived ${current.id}.`, theme.success)}`);
		});

	const handleRestore = () =>
		runModal(async () => {
			const current = selectedDraft();
			if (!current || !showArchived) return;
			await ctx.core.restoreDraft(current.id);
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Restored ${current.id}.`, theme.success)}`);
		});

	const handleDelete = () =>
		runModal(async () => {
			const current = selectedDraft();
			if (!current || !showArchived) return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Delete Archived Draft",
				message: `Permanently delete "${current.id}"?`,
			});
			if (!ok) return;
			const deletion = await ctx.core.deleteDraft(current.id);
			ctx.onDataChanged?.();
			await reload();
			if (!deletion.success) {
				actionBar.showNotice(` ${tuiFg(`Draft ${current.id} not found.`, theme.danger)}`);
				return;
			}
			actionBar.showNotice(` ${tuiFg(formatDeletionNotice(deletion.id, deletion), theme.success)}`);
		});

	const handleYank = async () => {
		const current = selectedDraft();
		if (!current) return;
		const copied = await copyToClipboard(current.id, ctx.screen);
		actionBar.showNotice(
			copied
				? ` ${tuiFg(`Copied ${current.id} to clipboard`, theme.success)}`
				: ` ${tuiFg("Failed to copy to clipboard", theme.danger)}`,
		);
	};

	draftList.on("select item", syncPreview);
	draftList.key(["right", "l", "enter"], () => reader.focus());
	reader.key(["left", "h", "escape"], () => draftList.focus());

	keys.bind(["v", "V"], () => {
		if (modalOpen) return;
		showArchived = !showArchived;
		void reload();
	});
	keys.bind(["/"], () => void handleSearch());
	keys.bind(["n", "N"], () => void handleCreateDraft());
	keys.bind(["p", "P"], () => void handlePromote());
	keys.bind(["e", "E"], () => void handleEdit());
	keys.bind(["a", "A"], () => void handleArchive());
	keys.bind(["r", "R"], () => void handleRestore());
	keys.bind(["x", "X"], () => void handleDelete());
	keys.bind(["y", "Y"], () => void handleYank());

	await reload();
	draftList.focus();

	return {
		isModalActive: () => modalOpen,
		focus: () => draftList.focus(),
		onResize: () => actionBar.refresh(),
		destroy: () => {
			keys.unbindAll();
			actionBar.destroy();
			filterStrip.destroy();
			actionStrip.destroy();
			reader.destroy();
			draftList.destroy();
			leftPane.destroy();
			rightPane.destroy();
		},
	};
}
