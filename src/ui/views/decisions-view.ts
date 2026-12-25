import blessed, { box, list, markdownview } from "neo-neo-bblessed";
import { buildDecisionLineage, resolveDecisionCapabilities } from "../../core/record-lifecycle.ts";
import { getAdditionalDecisionMarkdown } from "../../markdown/structured-sections.ts";
import type { Decision } from "../../types/index.ts";
import { copyToClipboard } from "../../utils/clipboard.ts";
import { decisionNotFoundMessage } from "../../utils/decision-id.ts";
import { getDecisionStatusValues } from "../../utils/decision-status.ts";
import { formatUtcDateForDisplay } from "../../utils/utc-date-display.ts";
import { ActionBar, createInlineActionStrip, type InlineActionPill } from "../components/action-bar.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { openSingleSelectFilterPopup } from "../components/filter-popup.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import { formatDeletionNotice } from "../task-lifecycle.ts";
import { type BacklogTuiTheme, getTuiTheme, ROUNDED_BORDER, tuiFg } from "../theme.ts";
import { addScrollKeys, type BoxInterface, type ListInterface, type MarkdownViewInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

function decisionMatchesSearch(decision: Decision, needle: string): boolean {
	const haystack = [
		decision.id,
		decision.title,
		decision.status,
		decision.context,
		decision.decision,
		decision.consequences,
		decision.alternatives ?? "",
		decision.rawContent ?? "",
	].join(" ");
	return haystack.toLowerCase().includes(needle);
}

function formatDecisionStatusBadge(decision: Decision, theme: BacklogTuiTheme): string {
	const lower = decision.status.trim().toLowerCase();
	const label = blessed.helpers.escape(decision.status);
	if (lower === "superseded" || decision.supersededBy) {
		return tuiFg(`↷ ${label}`, theme.muted);
	}
	if (lower === "accepted") {
		return tuiFg(`● ${label}`, theme.success);
	}
	if (lower === "rejected") {
		return tuiFg(`✕ ${label}`, theme.danger);
	}
	return tuiFg(`◐ ${label}`, theme.waiting);
}

function appendSection(lines: string[], heading: string, body?: string): void {
	const trimmed = body?.trim();
	if (!trimmed) return;
	lines.push(`## ${heading}`, "", trimmed, "");
}

function formatDecisionMarkdown(decision: Decision, allDecisions: readonly Decision[], dateFormat?: string): string {
	const lineage = buildDecisionLineage(decision, allDecisions);
	const meta = [
		`**${decision.id}**`,
		`Status: **${decision.status}**`,
		`Date: ${formatUtcDateForDisplay(decision.date, { dateFormat })}`,
	];
	if (decision.sourceQuestion) {
		meta.push(`Source Question: ${decision.sourceQuestion.taskId} #${decision.sourceQuestion.index}`);
	}
	if (lineage.supersedes.length > 0) {
		meta.push(`Supersedes: ${lineage.supersedes.map((item) => item.id).join(", ")}`);
	}
	if (lineage.supersededBy) {
		meta.push(`Superseded By: ${lineage.supersededBy.id}`);
	}
	if (decision.archived) {
		meta.push("State: Archived");
	}

	const sections: string[] = [];
	appendSection(sections, "Context", decision.context);
	appendSection(sections, "Decision", decision.decision);
	appendSection(sections, "Consequences", decision.consequences);
	appendSection(sections, "Alternatives", decision.alternatives);

	sections.push(getAdditionalDecisionMarkdown(decision.rawContent));
	const body = sections.join("\n").trim() || "*No decision details recorded yet.*";

	return `# ${decision.title}\n\n${meta.join(" · ")}\n\n---\n\n${body}`;
}

export async function mountDecisionsTab(
	ctx: ShellTabContext,
	options: { initialDecisionId?: string } = {},
): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	let modalOpen = false;
	let showArchived = false;
	let statusFilter = "";
	let searchQuery = "";
	let preferredId = options.initialDecisionId;

	const leftPane = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: "40%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Decisions ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightPane = box({
		parent: ctx.viewport,
		top: 0,
		left: "40%",
		width: "60%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Decision Record ",
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const filterStrip = createInlineActionStrip({
		parent: leftPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const decisionList = list({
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
		scrollbar: { ch: " ", inverse: true },
		style: { bg: "default", fg: "default", scrollbar: { bg: theme.borderMuted } },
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
	const footerParts = [
		`${tuiFg("[Tab]", theme.accentText)}Next Tab`,
		`${tuiFg("[V]", theme.accentText)}Active/Arch`,
		`${tuiFg("[S]", theme.accentText)}Status`,
		`${tuiFg("[/]", theme.accentText)}Search`,
		`${tuiFg("[N]", theme.accentText)}New`,
		`${tuiFg("[E]", theme.accentText)}Edit`,
		`${tuiFg("[C/D]", theme.accentText)}Accept/Reject`,
		`${tuiFg("[A/R/X]", theme.accentText)}Lifecycle`,
		`${tuiFg("[Y]", theme.accentText)}Yank`,
		formatShellKeyHints(theme),
	];
	actionBar.setContent(` ${footerParts.join(" | ")}`);

	let allDecisions: Decision[] = [];
	let visibleDecisions: Decision[] = [];
	let configuredStatuses: string[] = ["proposed", "accepted", "rejected", "superseded"];
	let dateFormat: string | undefined;

	const currentDecision = (): Decision | undefined => visibleDecisions[decisionList.selected ?? 0];

	const syncReader = () => {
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
				id: "status",
				shortcut: "S",
				label: statusFilter || "Status",
				tone: statusFilter ? "waiting" : "accent",
				onPress: () => void handleStatusFilter(),
			},
			{
				id: "search",
				shortcut: "/",
				label: searchQuery || "Search",
				tone: searchQuery ? "waiting" : "accent",
				onPress: () => void handleSearch(),
			},
		]);

		const selected = currentDecision();
		if (!selected) {
			actionStrip.update([{ id: "new", shortcut: "N", label: "New Decision", onPress: () => void handleCreate() }]);
			reader.setMarkdown(
				"*No decisions match the current filter. Press **[N]** or click **[N]New Decision** to create one.*",
			);
			ctx.screen.render();
			return;
		}

		const caps = resolveDecisionCapabilities(selected, configuredStatuses);
		const pills: InlineActionPill[] = [{ id: "new", shortcut: "N", label: "New", onPress: () => void handleCreate() }];
		if (caps.canEdit) {
			pills.push({ id: "edit", shortcut: "E", label: "Edit", active: true, onPress: () => void handleEdit() });
		}
		if (caps.canAccept) {
			pills.push({ id: "accept", shortcut: "C", label: "Accept", tone: "success", onPress: () => void handleAccept() });
		}
		if (caps.canReject) {
			pills.push({ id: "reject", shortcut: "D", label: "Reject", tone: "danger", onPress: () => void handleReject() });
		}
		if (caps.canArchive) {
			pills.push({
				id: "archive",
				shortcut: "A",
				label: "Archive",
				tone: "waiting",
				onPress: () => void handleArchive(),
			});
		}
		if (caps.canRestore) {
			pills.push({
				id: "restore",
				shortcut: "R",
				label: "Restore",
				tone: "success",
				onPress: () => void handleRestore(),
			});
		}
		if (caps.canDelete) {
			pills.push({ id: "delete", shortcut: "X", label: "Delete", tone: "danger", onPress: () => void handleDelete() });
		}
		pills.push({ id: "yank", shortcut: "Y", label: "Yank", onPress: () => void handleYank() });
		actionStrip.update(pills);

		reader.setMarkdown(formatDecisionMarkdown(selected, allDecisions, dateFormat));
		reader.setScrollPerc?.(0);
		ctx.screen.render();
	};

	let generation = 0;
	const reload = async () => {
		const version = ++generation;
		const [activeList, archivedList, config] = await Promise.all([
			ctx.core.listDecisions(),
			ctx.core.listArchivedDecisions(),
			ctx.core.filesystem.loadConfig(),
		]);
		if (version !== generation) return;
		allDecisions = [...activeList, ...archivedList];
		configuredStatuses = getDecisionStatusValues(config ?? undefined);
		dateFormat = config?.dateFormat;

		const source = showArchived ? archivedList : activeList;
		const needle = searchQuery.trim().toLowerCase();
		const statusLower = statusFilter.trim().toLowerCase();
		visibleDecisions = source.filter((item) => {
			if (statusLower && item.status.trim().toLowerCase() !== statusLower) return false;
			if (needle && !decisionMatchesSearch(item, needle)) return false;
			return true;
		});

		leftPane.setLabel?.(` ${showArchived ? "Archived Decisions" : "Decisions"} (${visibleDecisions.length}) `);
		if (visibleDecisions.length === 0) {
			decisionList.setItems([` ${tuiFg("No matching decisions.", theme.muted)}`]);
		} else {
			decisionList.setItems(
				visibleDecisions.map((item) => {
					const id = blessed.helpers.escape(item.id);
					const title = blessed.helpers.escape(item.title);
					const badge = formatDecisionStatusBadge(item, theme);
					return ` ${tuiFg(id, theme.accentText)} · ${badge} · {bold}${title}{/bold}`;
				}),
			);
			const idx = preferredId
				? visibleDecisions.findIndex((item) => item.id.toLowerCase() === preferredId?.toLowerCase())
				: 0;
			preferredId = undefined;
			decisionList.select(Math.max(0, idx));
		}
		syncReader();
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
			decisionList.focus();
			ctx.screen.render();
		}
	};

	const handleStatusFilter = () =>
		runModal(async () => {
			const choices = [
				{ label: "All Statuses", value: "" },
				...configuredStatuses.map((s) => ({ label: s, value: s })),
			];
			const chosen = await openSingleSelectFilterPopup({
				screen: ctx.screen,
				title: "Filter Decisions by Status",
				choices,
				selectedValue: statusFilter,
			});
			if (chosen === null) return;
			statusFilter = chosen;
			await reload();
		});

	const handleSearch = () =>
		runModal(async () => {
			const next = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Search Decisions",
				label: "Filter by ID, title, status, or ADR text (blank to clear):",
				initialValue: searchQuery,
				allowEmpty: true,
				confirmLabel: "Apply",
			});
			if (next === null) return;
			searchQuery = next;
			await reload();
		});

	const handleCreate = () =>
		runModal(async () => {
			const title = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Create Decision",
				label: "Decision title:",
				placeholder: "Use rounded borders in TUI",
				confirmLabel: "Create",
			});
			if (!title) return;
			const created = await ctx.core.createDecisionFromInput({ title });
			showArchived = false;
			preferredId = created.id;
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Created ${created.id}. Press [E] to edit in your editor.`, theme.success)}`);
		});

	const handleEdit = () =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected || selected.recordSource || selected.archived) return;
			const filePath = ctx.core.filesystem.contentRecordFilePath("decision", selected);
			const ok = await ctx.core.openEditor(filePath, ctx.screen);
			preferredId = selected.id;
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(
				ok
					? ` ${tuiFg(`Saved ${selected.id}.`, theme.success)}`
					: ` ${tuiFg("Editor exited with an error.", theme.danger)}`,
			);
		});

	const handleAccept = () =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected || selected.recordSource || selected.archived) return;
			const caps = resolveDecisionCapabilities(selected, configuredStatuses);
			if (!caps.canAccept) return;
			const updated = await ctx.core.acceptDecision(selected.id);
			preferredId = updated.id;
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Accepted ${updated.id}.`, theme.success)}`);
		});

	const handleReject = () =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected || selected.recordSource || selected.archived) return;
			const caps = resolveDecisionCapabilities(selected, configuredStatuses);
			if (!caps.canReject) return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Reject Decision",
				message: `Mark "${selected.id} - ${selected.title}" as ${caps.rejectedStatus ?? "rejected"}?`,
			});
			if (!ok) return;
			const updated = await ctx.core.rejectDecision(selected.id);
			preferredId = updated.id;
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Rejected ${updated.id}.`, theme.waiting)}`);
		});

	const handleArchive = () =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected || selected.recordSource || selected.archived) return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Archive Decision",
				message: `Archive "${selected.id} - ${selected.title}"?`,
			});
			if (!ok) return;
			await ctx.core.archiveContentRecord("decision", selected.id);
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Archived ${selected.id}.`, theme.success)}`);
		});

	const handleRestore = () =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected?.archived || selected.recordSource) return;
			await ctx.core.restoreContentRecord("decision", selected.id);
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Restored ${selected.id}.`, theme.success)}`);
		});

	const handleDelete = () =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected?.archived || selected.recordSource) return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Delete Archived Decision",
				message: `Permanently delete "${selected.id}"?`,
			});
			if (!ok) return;
			const deletion = await ctx.core.deleteContentRecord("decision", selected.id);
			ctx.onDataChanged?.();
			await reload();
			if (!deletion) {
				actionBar.showNotice(` ${tuiFg(decisionNotFoundMessage(selected.id), theme.danger)}`);
				return;
			}
			actionBar.showNotice(` ${tuiFg(formatDeletionNotice(deletion.id, deletion), theme.success)}`);
		});

	const handleYank = async () => {
		const selected = currentDecision();
		if (!selected) return;
		const copied = await copyToClipboard(selected.id, ctx.screen);
		actionBar.showNotice(
			copied
				? ` ${tuiFg(`Copied ${selected.id} to clipboard`, theme.success)}`
				: ` ${tuiFg("Failed to copy to clipboard", theme.danger)}`,
		);
	};

	decisionList.on("select item", syncReader);
	decisionList.key(["right", "l", "enter"], () => reader.focus());
	reader.key(["left", "h", "escape"], () => decisionList.focus());

	keys.bind(["v", "V"], () => {
		if (modalOpen) return;
		showArchived = !showArchived;
		void reload();
	});
	keys.bind(["s", "S"], () => void handleStatusFilter());
	keys.bind(["/"], () => void handleSearch());
	keys.bind(["n", "N"], () => void handleCreate());
	keys.bind(["e", "E"], () => void handleEdit());
	keys.bind(["c", "C"], () => void handleAccept());
	keys.bind(["d", "D"], () => void handleReject());
	keys.bind(["a", "A"], () => void handleArchive());
	keys.bind(["r", "R"], () => void handleRestore());
	keys.bind(["x", "X"], () => void handleDelete());
	keys.bind(["y", "Y"], () => void handleYank());

	const store = await ctx.core.getContentStore();
	const unsubscribe = store.subscribe(
		(event) => {
			if (event.type === "documents") return;
			preferredId ??= currentDecision()?.id;
			void reload().catch((error) => actionBar.showNotice(error instanceof Error ? error.message : String(error)));
		},
		{ emitCurrent: false },
	);
	await reload();
	decisionList.focus();

	return {
		isModalActive: () => modalOpen,
		focus: () => decisionList.focus(),
		onResize: () => actionBar.refresh(),
		destroy: () => {
			unsubscribe();
			generation++;
			keys.unbindAll();
			actionBar.destroy();
			filterStrip.destroy();
			actionStrip.destroy();
			reader.destroy();
			decisionList.destroy();
			leftPane.destroy();
			rightPane.destroy();
		},
	};
}
