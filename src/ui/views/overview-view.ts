import { box, list, markdownview, renderHorizontalSmoothBar, visibleWidth } from "neo-neo-bblessed";
import { computeProjectOverview, countWaiting, firstSummaryLine, type ProjectOverview } from "../../core/overview.ts";
import { readWorkspaceProjectData } from "../../core/workspace.ts";
import { watchTerminalWorkspace } from "../../core/workspace-watch.ts";
import { addConfiguredSubprojects, removeConfiguredSubproject } from "../../file-system/workspace.ts";
import { backgroundRefresh } from "../../git/refresh.ts";
import { taskWithDetails } from "../../markdown/task-body.ts";
import type { Task } from "../../types/index.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { getVersion } from "../../utils/version.ts";
import { ActionBar, createInlineActionStrip } from "../components/action-bar.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { buildOverviewWelcomeMarkdown } from "../components/splash-popup.ts";
import { openTaskComposer } from "../components/task-composer.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import { formatOverviewLabel, type OverviewLabel } from "../overview-row.ts";
import { getStatusIcon } from "../status-icon.ts";
import { loadWorkspaceOverviewViewModel } from "../superproject-overview-model.ts";
import { getTuiTheme, ROUNDED_BORDER, tuiFg } from "../theme.ts";
import { addScrollKeys, type BoxInterface, type ListInterface, type MarkdownViewInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

type SingleOverviewRow =
	| { kind: "heading"; label: string }
	| { kind: "question" | "decision" | "draft" | "task"; id: string; label: OverviewLabel; detail: () => string };

function overviewLabels(navList: ListInterface, rows: { label: OverviewLabel }[]) {
	// Both Overview lists keep their last column for the scrollbar. A style reset at the item's last column can wrap the
	// last word off the single-line item, so the label also leaves that column free.
	const width = Number(navList.width) - 2;
	return rows.map((row) => formatOverviewLabel(row.label, width));
}

function resizeOverviewRows(navList: ListInterface, rows: { label: OverviewLabel }[]) {
	// Replacing the list would reselect by rendered text, which can match more than one row.
	overviewLabels(navList, rows).forEach((label, index) => {
		navList.setItem?.(index, label);
	});
}

function buildTaskPreviewMarkdown(record: Task, extraHeader?: string): string {
	const task = taskWithDetails(record);
	const lines: string[] = [`# ${task.id} - ${task.title}`, ""];
	if (extraHeader) {
		lines.push(`> ${extraHeader}`, "");
	}
	const meta = [
		`**Status:** ${task.status}`,
		...(task.priority ? [`**Priority:** ${task.priority}`] : []),
		...(task.assignee?.length ? [`**Assignee:** ${task.assignee.join(", ")}`] : []),
		...(task.milestone ? [`**Milestone:** ${task.milestone}`] : []),
	];
	lines.push(meta.join(" · "), "");
	if (task.description?.trim()) {
		lines.push("## Description", task.description.trim(), "");
	}
	const summary = firstSummaryLine(task.finalSummary);
	if (summary) {
		lines.push("## Outcome", summary, "");
	}
	return lines.join("\n");
}

function buildSingleProjectRows(overview: ProjectOverview): SingleOverviewRow[] {
	const theme = getTuiTheme();
	const rows: SingleOverviewRow[] = [];
	const hasWaiting =
		overview.questionEntries.length > 0 || overview.proposed.length > 0 || (overview.drafts?.count ?? 0) > 0;

	if (hasWaiting) {
		rows.push({ kind: "heading", label: ` ${tuiFg("WAITING FOR YOU", theme.waiting, { bold: true })}` });
		for (const entry of overview.questionEntries) {
			const moreTag = entry.more > 0 ? `+${entry.more} more` : "";
			rows.push({
				kind: "question",
				id: entry.task.id,
				label: {
					prefix: `  ${tuiFg("?", theme.waiting, { bold: true })} {bold}${entry.task.id}{/bold} `,
					title: entry.question.body,
					note: moreTag,
					noteColor: "default",
				},
				detail: () =>
					buildTaskPreviewMarkdown(entry.task, `Open Question Q${entry.question.index}: ${entry.question.body}`),
			});
		}
		for (const dec of overview.proposed) {
			rows.push({
				kind: "decision",
				id: dec.id,
				label: {
					prefix: `  ${tuiFg("◐", theme.info)} {bold}${dec.id}{/bold} `,
					title: dec.title,
					note: "proposed decision",
					noteColor: theme.muted,
				},
				detail: () =>
					`# ${dec.id} - ${dec.title}\n\n**Status:** ${dec.status}\n\n## Context\n${dec.context || "No context"}\n\n## Decision\n${dec.decision || "Pending review"}`,
			});
		}
		for (const draft of (overview.drafts?.items ?? []).slice(0, 6)) {
			rows.push({
				kind: "draft",
				id: draft.id,
				label: {
					prefix: `  ${tuiFg("✎", theme.muted)} {bold}${draft.id}{/bold} `,
					title: draft.title,
					note: "draft",
					noteColor: theme.muted,
				},
				detail: () => buildTaskPreviewMarkdown(draft, "Draft awaiting triage or promotion"),
			});
		}
	}

	rows.push({ kind: "heading", label: ` ${tuiFg("IN PROGRESS", theme.accentText, { bold: true })}` });
	if (overview.inProgress.length === 0) {
		rows.push({ kind: "heading", label: `  ${tuiFg("No tasks currently in progress", theme.muted)}` });
	} else {
		for (const task of overview.inProgress) {
			const icon = getStatusIcon(task.status, false);
			rows.push({
				kind: "task",
				id: task.id,
				label: { prefix: `  ${tuiFg(icon, theme.accentText)} {bold}${task.id}{/bold} - `, title: task.title },
				detail: () => buildTaskPreviewMarkdown(task),
			});
		}
	}

	rows.push({ kind: "heading", label: ` ${tuiFg("UP NEXT (READY)", theme.success, { bold: true })}` });
	if (overview.upNext.length === 0) {
		rows.push({ kind: "heading", label: `  ${tuiFg("No ready tasks queued", theme.muted)}` });
	} else {
		for (const task of overview.upNext) {
			rows.push({
				kind: "task",
				id: task.id,
				label: { prefix: `  ${tuiFg("○", theme.success)} {bold}${task.id}{/bold} - `, title: task.title },
				detail: () => buildTaskPreviewMarkdown(task, "Ready to start"),
			});
		}
	}

	if ((overview.recentlyCompleted?.length ?? 0) > 0) {
		rows.push({ kind: "heading", label: ` ${tuiFg("RECENTLY COMPLETED", theme.muted, { bold: true })}` });
		for (const task of overview.recentlyCompleted ?? []) {
			rows.push({
				kind: "task",
				id: task.id,
				label: { prefix: `  ${tuiFg("✔", theme.success)} {bold}${task.id}{/bold} - `, title: task.title },
				detail: () => buildTaskPreviewMarkdown(task),
			});
		}
	}
	return rows;
}

export async function mountOverviewTab(ctx: ShellTabContext): Promise<MountedTabController> {
	if (ctx.workspaceRoot) {
		return mountWorkspaceAwareOverviewTab(ctx, ctx.workspaceRoot);
	}
	return mountSingleProjectOverviewTab(ctx);
}

async function mountWorkspaceAwareOverviewTab(
	ctx: ShellTabContext,
	workspaceRoot: string,
): Promise<MountedTabController> {
	let mode: "workspace" | "project" = "workspace";
	let inner: MountedTabController | null = null;
	const modeKeys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	let toggleStrip: ReturnType<typeof createInlineActionStrip> | null = null;
	let innerBox: BoxInterface | null = null;

	const clearInner = () => {
		inner?.destroy();
		inner = null;
		toggleStrip?.destroy();
		toggleStrip = null;
		innerBox?.destroy();
		innerBox = null;
	};

	const rebuildMode = async () => {
		clearInner();
		if (ctx.activeProjectId) {
			toggleStrip = createInlineActionStrip({
				parent: ctx.viewport,
				top: 0,
				left: 1,
				right: 1,
			});
			toggleStrip.update([
				{
					id: "ws",
					shortcut: "W",
					label: "Workspace",
					active: mode === "workspace",
					onPress: () => {
						if (mode !== "workspace") {
							mode = "workspace";
							void rebuildMode();
						}
					},
				},
				{
					id: "proj",
					label: `Project (${ctx.activeProjectId})`,
					active: mode === "project",
					onPress: () => {
						if (mode !== "project") {
							mode = "project";
							void rebuildMode();
						}
					},
				},
			]);
			innerBox = box({
				parent: ctx.viewport,
				top: 1,
				left: 0,
				width: "100%",
				height: "100%-1",
				style: { bg: "default" },
			}) as BoxInterface;
		} else {
			innerBox = box({
				parent: ctx.viewport,
				top: 0,
				left: 0,
				width: "100%",
				height: "100%",
				style: { bg: "default" },
			}) as BoxInterface;
		}

		const subCtx: ShellTabContext = { ...ctx, viewport: innerBox };
		const mounted =
			mode === "workspace" || !ctx.activeProjectId
				? await mountWorkspaceOverviewTab(subCtx, workspaceRoot)
				: await mountSingleProjectOverviewTab(subCtx);
		if (subCtx.viewport.detached) {
			mounted.destroy();
			return;
		}
		inner = mounted;
		ctx.screen.render();
	};

	if (ctx.activeProjectId) {
		modeKeys.bind(["w", "W"], () => {
			if (inner?.isModalActive()) return;
			mode = mode === "workspace" ? "project" : "workspace";
			void rebuildMode();
		});
	}

	await rebuildMode();

	return {
		isModalActive: () => Boolean(inner?.isModalActive()),
		focus: () => inner?.focus(),
		onResize: () => inner?.onResize?.(),
		destroy: () => {
			modeKeys.unbindAll();
			clearInner();
		},
	};
}

async function mountSingleProjectOverviewTab(ctx: ShellTabContext): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const version = await getVersion();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	let modalOpen = false;

	const summaryBox = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: "100%",
		height: 3,
		border: ROUNDED_BORDER,
		tags: true,
		wrap: false,
		label: ` Project Pulse · Backlog.md v${version} `,
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const leftPane = box({
		parent: ctx.viewport,
		top: 3,
		left: 0,
		width: "54%",
		height: "100%-4",
		border: ROUNDED_BORDER,
		label: " Attention & Active Work ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightPane = box({
		parent: ctx.viewport,
		top: 3,
		left: "54%",
		width: "46%",
		height: "100%-4",
		border: ROUNDED_BORDER,
		label: " Preview ",
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const navList = list({
		parent: leftPane,
		top: 0,
		left: 1,
		// The scrollbar takes the column that would otherwise pad the list from the right border.
		width: "100%-3",
		height: "100%-2",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		scrollbar: { ch: " ", inverse: true },
		style: { bg: "default", selected: { inverse: true, bold: true }, scrollbar: { bg: theme.borderMuted } },
	}) as ListInterface;

	const actionStrip = createInlineActionStrip({
		parent: rightPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const previewReader = markdownview({
		parent: rightPane,
		top: 1,
		left: 1,
		right: 1,
		bottom: 0,
		markdown: "",
		style: { bg: "default", fg: "default" },
	}) as MarkdownViewInterface;
	addScrollKeys(previewReader, ctx.screen);

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (h) => {
			leftPane.height = `100%-${3 + h}`;
			rightPane.height = `100%-${3 + h}`;
		},
	});
	actionBar.setContent(
		` ${tuiFg("[Tab]", theme.accentText)}Next Tab | ${tuiFg("[Enter/Click]", theme.accentText)}Open | ${tuiFg("[N]", theme.accentText)}New Task | ${tuiFg("[0]", theme.accentText)}Intro | ${tuiFg("[S]", theme.accentText)}Stats | ${formatShellKeyHints(theme)}`,
	);

	let rows: SingleOverviewRow[] = [];
	let pulse: { ratio: number; counts: string[] } | undefined;

	const renderPulse = () => {
		if (!pulse) return;
		const width = Number(summaryBox.width) - 2;
		const counts = pulse.counts.join("   ");
		const barWidth = Math.min(22, width - visibleWidth(counts) - 3);
		if (barWidth < 1) {
			summaryBox.setContent(pulse.counts.join(" "));
			return;
		}
		const bar = renderHorizontalSmoothBar(pulse.ratio, barWidth, {
			color: theme.success,
			trackColor: theme.borderMuted,
		});
		summaryBox.setContent(` ${bar} ${counts}`);
	};

	let statuses: string[] = ["To Do", "In Progress", "Done"];
	let types: string[] | undefined;
	let priorities: string[] | undefined;

	const activateRow = (index = navList.selected ?? 0) => {
		if (modalOpen || ctx.isOverlayOpen?.()) return;
		const row = rows[index];
		if (!row || row.kind === "heading") return;
		switch (row.kind) {
			case "question":
			case "task":
				ctx.navigate({ tab: "tasks", selectedTaskId: row.id });
				break;
			case "decision":
				ctx.navigate({ tab: "decisions", selectedDecisionId: row.id });
				break;
			case "draft":
				ctx.navigate({ tab: "drafts", selectedDraftId: row.id });
				break;
		}
	};

	const syncPreview = () => {
		const row = rows[navList.selected ?? 0];
		if (!row || row.kind === "heading") {
			previewReader.setMarkdown(buildOverviewWelcomeMarkdown({ version, isWorkspace: false }));
			actionStrip.update([
				{ id: "new", shortcut: "N", label: "New Task", active: true, onPress: () => void handleCreateTask() },
				...(ctx.onOpenSplash
					? [{ id: "intro", shortcut: "0", label: "Intro & Guides", onPress: () => ctx.onOpenSplash?.() }]
					: []),
				{ id: "kanban", shortcut: "2", label: "Open Kanban", onPress: () => ctx.navigate({ tab: "kanban" }) },
			]);
		} else {
			previewReader.setMarkdown(row.detail());
			actionStrip.update([
				{ id: "open", shortcut: "Enter", label: "Open", active: true, onPress: () => activateRow() },
				{ id: "new", shortcut: "N", label: "New Task", onPress: () => void handleCreateTask() },
				...(ctx.onOpenSplash
					? [{ id: "intro", shortcut: "0", label: "Intro & Guides", onPress: () => ctx.onOpenSplash?.() }]
					: []),
			]);
		}
		ctx.screen.render();
	};

	let generation = 0;
	const reload = async () => {
		const current = ++generation;
		const data = await readWorkspaceProjectData(ctx.core);
		// Switching tabs removes the widgets while the project read can still be in flight.
		if (navList.detached || current !== generation) return;
		statuses = data.config.statuses;
		types = data.config.types;
		priorities = data.config.priorities;
		const overview = computeProjectOverview(data, { upNextLimit: 8, recentlyCompletedLimit: 6 });

		const total = data.tasks.length;
		const done = data.tasks.filter((t) => isTerminalStatus(t.status, statuses)).length;
		const ratio = total > 0 ? done / total : 0;
		const waitingTotal = countWaiting(overview.questionEntries.length, overview.proposed.length, data.drafts.length);
		pulse = {
			ratio,
			counts: [
				`{bold}${Math.round(ratio * 100)}%{/bold} (${done}/${total} done)`,
				`${tuiFg("Active:", theme.accentText)} {bold}${overview.inProgress.length}{/bold}`,
				`${tuiFg("Up Next:", theme.success)} {bold}${overview.upNextTotal ?? 0}{/bold}`,
				`${tuiFg("Waiting:", theme.waiting)} {bold}${waitingTotal}{/bold}`,
				`${tuiFg("Drafts:", theme.muted)} {bold}${data.drafts.length}{/bold}`,
			],
		};
		renderPulse();

		const selected = rows[navList.selected ?? 0];
		rows = buildSingleProjectRows(overview);
		navList.setItems(overviewLabels(navList, rows));
		const firstSelectable = rows.findIndex((r) => r.kind !== "heading");
		const previous = selected
			? rows.findIndex((row) => {
					if (row.kind === "heading" || selected.kind === "heading") return row.label === selected.label;
					return row.kind === selected.kind && row.id === selected.id;
				})
			: -1;
		navList.select(previous < 0 ? Math.max(0, firstSelectable) : previous);
		syncPreview();
	};

	const handleCreateTask = async () => {
		if (modalOpen) return;
		modalOpen = true;
		try {
			const created = await openTaskComposer({
				screen: ctx.screen,
				statuses,
				types,
				priorities,
				persist: async (input) => {
					const cfg = await ctx.core.filesystem.loadConfig();
					return (await ctx.core.createTaskFromInput(input, cfg?.autoCommit ?? false)).task;
				},
			});
			if (created) {
				ctx.onDataChanged?.();
				await reload();
				actionBar.showNotice(` ${tuiFg(`Created ${created.id}.`, theme.success)}`);
			}
		} finally {
			modalOpen = false;
			navList.focus();
			ctx.screen.render();
		}
	};

	navList.on("select item", syncPreview);
	navList.key(["linefeed"], () => activateRow());
	navList.on("select", (_item: unknown, idx: unknown) => {
		if (typeof idx === "number") activateRow(idx);
	});

	keys.bind(["n", "N"], () => void handleCreateTask());
	keys.bind(["s", "S"], () => {
		if (!modalOpen) ctx.navigate({ tab: "statistics" });
	});

	const store = await ctx.core.openLiveSession();
	const unsubscribe = store.subscribe(
		(event) => {
			if (event.type === "documents") return;
			void reload().catch((error) => actionBar.showNotice(error instanceof Error ? error.message : String(error)));
		},
		{ emitCurrent: false },
	);
	await reload();
	if (!navList.detached) navList.focus();

	return {
		isModalActive: () => modalOpen,
		focus: () => navList.focus(),
		onResize: () => {
			renderPulse();
			resizeOverviewRows(navList, rows);
			actionBar.refresh();
		},
		destroy: () => {
			unsubscribe();
			keys.unbindAll();
			actionBar.destroy();
			actionStrip.destroy();
			previewReader.destroy();
			navList.destroy();
			leftPane.destroy();
			rightPane.destroy();
			summaryBox.destroy();
		},
	};
}

async function mountWorkspaceOverviewTab(ctx: ShellTabContext, workspaceRoot: string): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const version = await getVersion();
	const load = () =>
		backgroundRefresh.run(true, () => loadWorkspaceOverviewViewModel(workspaceRoot, ctx.activeProjectId));
	let viewModel = await load();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	let modalOpen = false;

	const leftBox = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: "54%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Waiting for You & Projects ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightBox = box({
		parent: ctx.viewport,
		top: 0,
		left: "54%",
		width: "46%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Details ",
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const navList = list({
		parent: leftBox,
		top: 0,
		left: 1,
		// The scrollbar takes the column that would otherwise pad the list from the right border.
		width: "100%-3",
		height: "100%-2",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		scrollbar: { ch: " ", inverse: true },
		style: { bg: "default", selected: { inverse: true, bold: true }, scrollbar: { bg: theme.borderMuted } },
	}) as ListInterface;

	const actionStrip = createInlineActionStrip({
		parent: rightBox,
		top: 0,
		left: 1,
		right: 1,
	});

	const detailView = box({
		parent: rightBox,
		top: 1,
		left: 1,
		right: 1,
		bottom: 0,
		tags: true,
		scrollable: true,
		alwaysScroll: true,
		keys: true,
		vi: true,
		mouse: true,
		style: { bg: "default", fg: "default" },
	}) as BoxInterface;

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (h) => {
			leftBox.height = `100%-${h}`;
			rightBox.height = `100%-${h}`;
		},
	});
	const backHint = ctx.parentWorkspaceRoot ? ` | ${tuiFg("[Bksp]", theme.accentText)}Parent` : "";
	actionBar.setContent(
		` ${tuiFg("[Tab]", theme.accentText)}Next Tab | ${tuiFg("[Enter/Click]", theme.accentText)}Open | ${tuiFg("[A]", theme.accentText)}Add | ${tuiFg("[X]", theme.accentText)}Remove | ${tuiFg("[0]", theme.accentText)}Intro | ${tuiFg("[S]", theme.accentText)}Stats${backHint} | ${formatShellKeyHints(theme)}`,
	);

	const formatWorkspaceWelcomeText = () =>
		[
			` ${tuiFg("◈", theme.accent, { bold: true })} {bold}Backlog.md{/bold} ${tuiFg(`v${version}`, theme.accentText)}`,
			"",
			` ${tuiFg("Workspace Quick Start:", theme.waiting, { bold: true })}`,
			`  • Press ${tuiFg("[A]", theme.accentText)} to add an initialized Backlog project to this workspace`,
			`  • Press ${tuiFg("[0]", theme.accentText)} or click ${tuiFg("[0]Intro & Guides", theme.accentText)} for full CLI and agent guides`,
			`  • Run ${tuiFg("backlog workspace list", theme.accentText)} or ${tuiFg("backlog browser", theme.accentText)} from your shell`,
		].join("\n");

	const promptAddProject = async () => {
		if (modalOpen) return;
		modalOpen = true;
		try {
			const rawPath = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Add Project to Workspace",
				label: "Relative path to an initialized Backlog project:",
				placeholder: "./services/api",
				confirmLabel: "Add",
			});
			if (!rawPath) return;
			await addConfiguredSubprojects(workspaceRoot, [rawPath]);
			viewModel = await loadWorkspaceOverviewViewModel(workspaceRoot, ctx.activeProjectId);
			renderRows();
			ctx.onDataChanged?.();
			actionBar.showNotice(` ${tuiFg(`Added ${rawPath}`, theme.success)}`);
		} catch (error) {
			actionBar.showNotice(` ${tuiFg(error instanceof Error ? error.message : String(error), theme.danger)}`);
		} finally {
			modalOpen = false;
			navList.focus();
			ctx.screen.render();
		}
	};

	const syncPreview = () => {
		const current = viewModel.rows[navList.selected ?? 0];
		const hasDetail = Boolean(current && "detail" in current);
		const text = current && "detail" in current ? current.detail() : formatWorkspaceWelcomeText();
		detailView.setContent(text);
		actionStrip.update([
			...(hasDetail
				? [{ id: "open", shortcut: "Enter", label: "Open", active: true, onPress: () => activateRow() }]
				: []),
			{ id: "add", shortcut: "A", label: "Add Project", active: !hasDetail, onPress: () => void promptAddProject() },
			...(ctx.onOpenSplash
				? [{ id: "intro", shortcut: "0", label: "Intro & Guides", onPress: () => ctx.onOpenSplash?.() }]
				: []),
		]);
		ctx.screen.render();
	};

	const renderWorkspaceTitle = () => {
		const count = viewModel.entries.length;
		const totals = `${count} ${count === 1 ? "project" : "projects"} · ${viewModel.totalOpen} open`;
		leftBox.setLabel?.(` ${totals} `);
	};

	const renderRows = (index = -1) => {
		renderWorkspaceTitle();
		navList.setItems(overviewLabels(navList, viewModel.rows));
		const first = viewModel.rows.findIndex((r) => r.kind !== "heading");
		navList.select(index < 0 ? Math.max(0, first) : index);
		syncPreview();
	};

	const activateRow = (index = navList.selected ?? 0) => {
		if (modalOpen || ctx.isOverlayOpen?.()) return;
		const current = viewModel.rows[index];
		if (!current) return;
		if (current.kind === "domain") {
			ctx.navigate({ tab: "workspace-domain", root: current.root });
		} else if (current.kind === "question") {
			ctx.navigate({
				tab: "workspace-project",
				projectId: current.projectId,
				targetTab: "tasks",
				selectedTask: current.task,
			});
		} else if (current.kind === "decision" || current.kind === "draft") {
			ctx.navigate({
				tab: "workspace-project",
				projectId: current.projectId,
				targetTab: current.kind === "draft" ? "drafts" : "decisions",
				recordId: current.recordId,
			});
		} else if (current.kind === "repo" && !viewModel.entries.find((e) => e.id === current.projectId)?.error) {
			ctx.navigate({
				tab: "workspace-project",
				projectId: current.projectId,
				targetTab: "kanban",
			});
		}
	};

	navList.on("select item", syncPreview);
	navList.key(["linefeed"], () => activateRow());
	navList.on("select", (_item: unknown, idx: unknown) => {
		if (typeof idx === "number") activateRow(idx);
	});

	if (ctx.parentWorkspaceRoot) {
		keys.bind(["backspace"], () => {
			if (!modalOpen) ctx.navigate({ tab: "workspace-parent" });
		});
	}

	keys.bind(["s", "S"], () => {
		if (!modalOpen) ctx.navigate({ tab: "statistics" });
	});

	keys.bind(["a", "A"], () => void promptAddProject());

	keys.bind(["x", "X", "delete"], async () => {
		if (modalOpen) return;
		const current = viewModel.rows[navList.selected ?? 0];
		if (!current || (current.kind !== "repo" && current.kind !== "domain")) return;
		if (!current.isDirectChild) {
			actionBar.showNotice(
				` ${tuiFg("Scope into the owning nested workspace first to remove this project.", theme.waiting)}`,
			);
			return;
		}
		modalOpen = true;
		try {
			const confirmed = await openConfirmPopup({
				screen: ctx.screen,
				title: "Remove Project",
				message: `Remove "${current.projectId}" from this workspace?\n(Project files stay untouched)`,
			});
			if (!confirmed) return;
			await removeConfiguredSubproject(workspaceRoot, current.projectId);
			viewModel = await loadWorkspaceOverviewViewModel(workspaceRoot, ctx.activeProjectId);
			renderRows();
			ctx.onDataChanged?.();
			actionBar.showNotice(` ${tuiFg(`Removed ${current.projectId}`, theme.success)}`);
		} catch (error) {
			actionBar.showNotice(` ${tuiFg(error instanceof Error ? error.message : String(error), theme.danger)}`);
		} finally {
			modalOpen = false;
			navList.focus();
			ctx.screen.render();
		}
	});

	const stopWatching = watchTerminalWorkspace(workspaceRoot, async () => {
		const next = await load();
		if (navList.detached) return;
		const selected = viewModel.rows[navList.selected ?? 0];
		viewModel = next;
		const index = selected
			? next.rows.findIndex((row) => {
					if (row.kind === "heading" || selected.kind === "heading") return row.label === selected.label;
					if (row.kind !== selected.kind || row.projectId !== selected.projectId) return false;
					if (row.kind === "question" && selected.kind === "question") return row.task.id === selected.task.id;
					if ("recordId" in row && "recordId" in selected) return row.recordId === selected.recordId;
					return true;
				})
			: -1;
		renderRows(index);
	});
	if (!navList.detached) {
		renderRows();
		navList.focus();
	}

	return {
		isModalActive: () => modalOpen,
		focus: () => navList.focus(),
		onResize: () => {
			renderWorkspaceTitle();
			resizeOverviewRows(navList, viewModel.rows);
			actionBar.refresh();
		},
		destroy: () => {
			stopWatching();
			keys.unbindAll();
			actionBar.destroy();
			actionStrip.destroy();
			detailView.destroy();
			navList.destroy();
			leftBox.destroy();
			rightBox.destroy();
		},
	};
}
