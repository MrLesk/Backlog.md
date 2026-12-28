import { box, list } from "neo-neo-bblessed";
import { Core } from "../core/backlog.ts";
import type { SearchCommandOptions, TaskListOptions } from "../core/project-list-queries.ts";
import {
	collectSuperprojectSearchHits,
	collectSuperprojectTasks,
	formatScopeTag,
	type ScopedSearchHit,
	type ScopedTask,
	searchResultLabel,
} from "../core/superproject-queries.ts";
import { loadTaskDetail } from "../core/task-detail.ts";
import { watchTerminalWorkspace } from "../core/workspace-watch.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { formatDecisionPlainText } from "../formatters/decision-plain-text.ts";
import { formatTaskPlainText } from "../formatters/task-plain-text.ts";
import { backgroundRefresh } from "../git/refresh.ts";
import { documentBodyForDisplay } from "../markdown/document-title.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import type { SearchResultType } from "../types/index.ts";
import { relativeLineageLabel } from "../utils/subproject-tree.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import { bindClickableFooterBox } from "./components/action-bar.ts";
import {
	createScrollableViewport,
	type FilterPopupChoice,
	openSingleSelectFilterPopup,
} from "./components/filter-popup.ts";
import { openTextPromptPopup } from "./components/text-prompt-popup.ts";
import { parseFooterHitZones } from "./footer-content.ts";
import { getStatusIcon } from "./status-icon.ts";
import { runSuperprojectOverviewTui } from "./superproject-overview-tui.ts";
import { openSubprojectUnifiedSession } from "./superproject-session.ts";
import { openQuestionsMark } from "./task-row.ts";
import { createTaskSort } from "./task-sort.ts";
import { getTuiTheme, ROUNDED_BORDER } from "./theme.ts";
import {
	type BoxInterface,
	createScreen,
	formatTuiTitle,
	keepTuiInputAlive,
	type ListInterface,
	type ScreenInterface,
} from "./tui.ts";

async function buildSubtreeFilterChoices(superprojectRoot: string): Promise<FilterPopupChoice[]> {
	const entries = await readWorkspaceProjects(superprojectRoot);
	const byId = new Map(entries.map((entry) => [entry.id, entry]));
	const choices: FilterPopupChoice[] = [{ value: "", label: "All projects" }];
	for (const entry of entries) {
		if (entry.error) continue;
		const lineage = relativeLineageLabel(entry, undefined, byId);
		const tag = entry.isSuperproject ? " (domain)" : "";
		choices.push({ value: entry.id, label: `${lineage}${tag}` });
	}
	return choices;
}

async function formatScopedTaskPreview(entry: ScopedTask, workspaceRoot: string): Promise<string> {
	const header = `Project: ${entry.projectName} (${entry.treePath})\n${"-".repeat(52)}\n`;
	try {
		const detail = await loadTaskDetail(new Core(entry.root, { workspaceRoot }), entry.task);
		return header + formatTaskPlainText(detail);
	} catch {
		return `${header}${entry.task.id} [${entry.task.status}] - ${entry.task.title}\n\n${taskWithDetails(entry.task).description ?? ""}`;
	}
}

function createWorkspaceSplitChrome(
	screen: ScreenInterface,
	headerLabel: string,
	leftLabel: string,
	rightLabel: string,
	footerContent: string,
) {
	const theme = getTuiTheme();
	const headerBox = box({
		parent: screen,
		top: 0,
		left: 0,
		width: "100%",
		height: 3,
		border: ROUNDED_BORDER,
		label: headerLabel,
		tags: true,
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;
	const leftPane = box({
		parent: screen,
		top: 3,
		left: 0,
		width: "50%",
		height: "100%-5",
		border: ROUNDED_BORDER,
		label: leftLabel,
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;
	const rightPane = createScrollableViewport({
		parent: screen,
		top: 3,
		left: "50%",
		width: "50%",
		height: "100%-5",
		border: ROUNDED_BORDER,
		label: rightLabel,
		tags: true,
		keys: true,
		vi: true,
		mouse: true,
		style: { bg: "default", border: { fg: theme.borderMuted } },
	});
	const footerBox = box({
		parent: screen,
		bottom: 0,
		left: 0,
		width: "100%",
		height: 2,
		tags: true,
		mouse: true,
		style: { bg: "default" },
		content: footerContent,
	}) as BoxInterface;
	const zones = parseFooterHitZones(footerContent);
	bindClickableFooterBox(footerBox, screen, () => zones);

	const listWidget = list({
		parent: leftPane,
		top: 0,
		left: 0,
		width: "100%-2",
		height: "100%-2",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		style: { bg: "default", selected: { inverse: true, bold: true } },
	}) as ListInterface;
	return { headerBox, leftPane, rightPane, listWidget };
}

export async function runSuperprojectTasksTui(
	superprojectRoot: string,
	initialOptions: TaskListOptions = {},
): Promise<void> {
	const rootConfig = await new Core(superprojectRoot).filesystem.loadConfig({ useCache: false });
	const rootTitle = rootConfig?.projectName || "Workspace";
	let filterChoices = await buildSubtreeFilterChoices(superprojectRoot);
	// The view shows superprojectRoot as its own workspace: its project filter and the session it opens
	// use the keys superprojectRoot gives its projects, so its rows are named from it too.
	const workspace = { root: superprojectRoot };

	let subprojectFilter = "";
	let searchText = typeof initialOptions.search === "string" ? initialOptions.search : "";
	let onlyReady = Boolean(initialOptions.ready);
	let onlyWaiting = Boolean(initialOptions.needsFeedback);
	const listSort = createTaskSort(superprojectRoot, "workspace-list", initialOptions.sort);

	const loadRows = () =>
		collectSuperprojectTasks(
			workspace,
			{
				...initialOptions,
				sort: listSort.field,
				search: searchText || undefined,
				ready: onlyReady || undefined,
				needsFeedback: onlyWaiting || undefined,
			},
			{ subprojectFilter: subprojectFilter || undefined },
		);

	let rows = await backgroundRefresh.run(true, loadRows);

	type NextRoute = { type: "quit" } | { type: "overview" } | { type: "open"; entry: ScopedTask };

	const nextRoute = await new Promise<NextRoute>((resolve) => {
		const screen = createScreen({ title: formatTuiTitle("All Tasks", rootTitle) });
		const {
			headerBox,
			leftPane,
			rightPane,
			listWidget: taskList,
		} = createWorkspaceSplitChrome(
			screen,
			` ${rootTitle} · All Tasks `,
			` Tasks (${rows.length}) `,
			" Details ",
			" {cyan-fg}[↑↓/jk]{/}Nav | {cyan-fg}[Enter]{/}Open in Project | {cyan-fg}[/]{/}Search | {cyan-fg}[Z]{/}Sort by | {cyan-fg}[R]{/}Project | {cyan-fg}[Y]{/}Ready | {cyan-fg}[U]{/}Waiting for you | {cyan-fg}[O]{/}Projects Home | {cyan-fg}[q]{/}Quit",
		);

		const renderHeader = () => {
			const subLabel = filterChoices.find((item) => item.value === subprojectFilter)?.label ?? "All projects";
			const readyBadge = onlyReady ? "{green-fg}Ready: ON{/green-fg}" : "Ready: All";
			const waitBadge = onlyWaiting ? "{yellow-fg}Waiting: ON{/yellow-fg}" : "Waiting: All";
			headerBox.setContent(
				` Search: ${searchText || "{gray-fg}(press /){/gray-fg}"}   |   Project: {bold}${subLabel}{/bold}   |   ${readyBadge}   |   ${waitBadge}`,
			);
			const order = listSort.order === "default" ? "" : ` · ${listSort.shortcutLabel}`;
			leftPane.setLabel?.(` Tasks (${rows.length})${order} `);
		};

		const renderListItems = () => {
			const formatted = rows.map((entry) => {
				const icon = getStatusIcon(entry.task.status, isTerminalStatus(entry.task.status, entry.statuses));
				const tag = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
				return ` ${icon} {bold}${entry.task.id}{/bold} ${openQuestionsMark(entry.task)}${entry.task.title} {gray-fg}${tag}{/gray-fg}`;
			});
			taskList.setItems(
				formatted.length > 0 ? formatted : [" {gray-fg}No matching tasks across workspace projects{/gray-fg}"],
			);
			taskList.select(0);
		};

		let previewToken = 0;
		const syncDetail = () => {
			const token = ++previewToken;
			const current = rows[taskList.selected ?? 0];
			if (!current) {
				rightPane.setContent("{gray-fg}No matching task selected.{/gray-fg}");
				screen.render();
				return;
			}
			void formatScopedTaskPreview(current, superprojectRoot).then((text) => {
				if (token !== previewToken) return;
				rightPane.setContent(text);
				screen.render();
			});
		};

		let generation = 0;
		const reloadAll = async (keepSelection = false) => {
			const version = ++generation;
			const next = await backgroundRefresh.run(true, loadRows);
			if (settled || generation !== version) return;
			const current = rows[taskList.selected ?? 0];
			rows = next;
			renderHeader();
			renderListItems();
			if (keepSelection && current)
				taskList.select(
					Math.max(
						0,
						rows.findIndex((row) => row.root === current.root && row.task.id === current.task.id),
					),
				);
			syncDetail();
			if (!modalOpen) taskList.focus();
			screen.render();
		};

		renderHeader();
		renderListItems();
		taskList.on("select item", syncDetail);
		syncDetail();
		taskList.focus();

		let settled = false;
		const stopWatching = watchTerminalWorkspace(superprojectRoot, async () => {
			filterChoices = await buildSubtreeFilterChoices(superprojectRoot);
			if (!filterChoices.some((item) => item.value === subprojectFilter)) subprojectFilter = "";
			await reloadAll(true);
		});
		const finish = (route: NextRoute) => {
			if (settled) return;
			settled = true;
			stopWatching();
			previewToken++;
			screen.destroy();
			resolve(route);
		};

		let modalOpen = false;
		screen.key(["q", "escape", "C-c"], () => {
			if (!modalOpen) finish({ type: "quit" });
		});
		screen.key(["o", "O"], () => {
			if (!modalOpen) finish({ type: "overview" });
		});
		screen.key(["z", "Z", "S-z"], async () => {
			if (modalOpen) return;
			modalOpen = true;
			const changed = await listSort.choose(screen);
			modalOpen = false;
			if (changed) await reloadAll(true);
			else taskList.focus();
		});
		screen.key(["y", "Y"], () => {
			if (modalOpen) return;
			onlyReady = !onlyReady;
			void reloadAll();
		});
		screen.key(["u", "U"], () => {
			if (modalOpen) return;
			onlyWaiting = !onlyWaiting;
			void reloadAll();
		});
		screen.key(["r", "R"], async () => {
			if (modalOpen) return;
			modalOpen = true;
			const chosen = await openSingleSelectFilterPopup({
				screen,
				title: "Filter by Project",
				choices: filterChoices,
				selectedValue: subprojectFilter,
			});
			modalOpen = false;
			if (chosen !== null) {
				subprojectFilter = chosen;
				await reloadAll();
			} else {
				taskList.focus();
				screen.render();
			}
		});
		screen.key(["/"], async () => {
			if (modalOpen) return;
			modalOpen = true;
			const next = await openTextPromptPopup({
				screen,
				title: "Search Workspace Tasks",
				label: "Filter across all mounted projects (blank to clear):",
				initialValue: searchText,
				allowEmpty: true,
				confirmLabel: "Search",
			});
			modalOpen = false;
			if (next !== null) {
				searchText = next;
				await reloadAll();
			} else {
				taskList.focus();
				screen.render();
			}
		});
		const openSelectedTask = (index?: number) => {
			if (modalOpen) return;
			const current = rows[index ?? taskList.selected ?? 0];
			if (current) finish({ type: "open", entry: current });
		};
		taskList.key(["enter", "linefeed"], () => openSelectedTask());
		taskList.on("select", (...args: unknown[]) => {
			const idx = typeof args[1] === "number" ? args[1] : undefined;
			openSelectedTask(idx);
		});
	});

	if (nextRoute.type === "quit") return;
	const releaseTuiInput = keepTuiInputAlive();
	try {
		if (nextRoute.type === "overview") {
			await runSuperprojectOverviewTui(superprojectRoot);
			return;
		}
		if (nextRoute.type === "open") {
			await openSubprojectUnifiedSession(
				superprojectRoot,
				nextRoute.entry.subproject,
				"task-detail",
				nextRoute.entry.task,
			);
		}
	} finally {
		releaseTuiInput();
	}
}

async function formatSearchHitPreview(hit: ScopedSearchHit, workspaceRoot: string): Promise<string> {
	const core = new Core(hit.root, { workspaceRoot });
	const { type } = hit.result;
	const { id, title } = searchResultLabel(hit.result);
	const header = `Project: ${hit.projectName} (${hit.subproject}) · ${type.toUpperCase()}\n${"-".repeat(52)}\n`;
	try {
		if (type === "task") {
			const tasks = await core.queryTasks();
			const task = await core.getTaskWithSubtasks(id, tasks, { refreshCrossBranch: false });
			if (task) return header + formatTaskPlainText(await loadTaskDetail(core, task));
		} else if (type === "document") {
			const doc = await core.getDocument(id);
			if (doc) return `${header}${doc.title}\n\n${documentBodyForDisplay(doc)}`;
		} else if (type === "decision") {
			const dec = await core.getDecisionForView(id);
			if (dec) return header + formatDecisionPlainText(dec);
		}
	} catch {
		// Fall through to compact summary.
	}
	return `${header}${id} - ${title}`;
}

/** Whether two rows show the same record, so a refreshed list can keep the selection. */
function isSameSearchHit(a: ScopedSearchHit, b: ScopedSearchHit): boolean {
	return (
		a.root === b.root &&
		a.result.type === b.result.type &&
		searchResultLabel(a.result).id === searchResultLabel(b.result).id
	);
}

export async function runSuperprojectSearchTui(
	superprojectRoot: string,
	initialQuery: string | undefined,
	options: SearchCommandOptions,
	types: SearchResultType[],
): Promise<void> {
	const rootConfig = await new Core(superprojectRoot).filesystem.loadConfig({ useCache: false });
	const rootTitle = rootConfig?.projectName || "Workspace";
	let queryText = (initialQuery ?? "").trim();
	// The view shows superprojectRoot as its own workspace and opens tasks by the keys it gives its
	// projects, so its rows are named from it.
	const workspace = { root: superprojectRoot };
	let hits = await backgroundRefresh.run(true, () =>
		collectSuperprojectSearchHits(workspace, queryText, options, types),
	);

	type SearchRoute = { type: "quit" } | { type: "overview" } | { type: "open-task"; hit: ScopedSearchHit };

	const route = await new Promise<SearchRoute>((resolve) => {
		const screen = createScreen({ title: formatTuiTitle("Search", rootTitle) });
		const {
			headerBox,
			leftPane,
			rightPane,
			listWidget: hitList,
		} = createWorkspaceSplitChrome(
			screen,
			` ${rootTitle} · Workspace Search `,
			` Results (${hits.length}) `,
			" Preview ",
			" {cyan-fg}[↑↓/jk]{/}Nav | {cyan-fg}[Enter]{/}Open Task | {cyan-fg}[/]{/}Edit Query | {cyan-fg}[O]{/}Projects Home | {cyan-fg}[q]{/}Quit",
		);

		const renderAll = () => {
			headerBox.setContent(` Query: ${queryText || "{gray-fg}(all records; press / to search){/gray-fg}"}`);
			leftPane.setLabel?.(` Results (${hits.length}) `);
			const items = hits.map((hit) => {
				const tag = formatScopeTag({ id: hit.subproject, treePath: hit.treePath });
				const { id, title } = searchResultLabel(hit.result);
				return ` {cyan-fg}(${hit.result.type}){/cyan-fg} {bold}${id}{/bold} ${title} {gray-fg}${tag}{/gray-fg}`;
			});
			hitList.setItems(
				items.length > 0 ? items : [" {gray-fg}No matching results across workspace projects{/gray-fg}"],
			);
			hitList.select(0);
		};

		let previewToken = 0;
		const syncPreview = () => {
			const token = ++previewToken;
			const current = hits[hitList.selected ?? 0];
			if (!current) {
				rightPane.setContent("{gray-fg}No matching result selected.{/gray-fg}");
				screen.render();
				return;
			}
			void formatSearchHitPreview(current, superprojectRoot).then((text) => {
				if (token !== previewToken) return;
				rightPane.setContent(text);
				screen.render();
			});
		};

		renderAll();
		hitList.on("select item", syncPreview);
		syncPreview();
		hitList.focus();

		let settled = false;
		const stopWatching = watchTerminalWorkspace(superprojectRoot, async () => {
			const text = queryText;
			const next = await collectSuperprojectSearchHits(workspace, text, options, types);
			if (settled || text !== queryText) return;
			const selected = hits[hitList.selected ?? 0];
			hits = next;
			renderAll();
			if (selected)
				hitList.select(
					Math.max(
						0,
						hits.findIndex((hit) => isSameSearchHit(hit, selected)),
					),
				);
			syncPreview();
		});
		const finish = (next: SearchRoute) => {
			if (settled) return;
			settled = true;
			stopWatching();
			previewToken++;
			screen.destroy();
			resolve(next);
		};

		let editing = false;
		screen.key(["q", "escape", "C-c"], () => {
			if (!editing) finish({ type: "quit" });
		});
		screen.key(["o", "O"], () => {
			if (!editing) finish({ type: "overview" });
		});
		screen.key(["/"], async () => {
			if (editing) return;
			editing = true;
			const next = await openTextPromptPopup({
				screen,
				title: "Workspace Search",
				label: "Search tasks, docs, and decisions across projects:",
				initialValue: queryText,
				allowEmpty: true,
				confirmLabel: "Search",
			});
			editing = false;
			if (next !== null) {
				queryText = next;
				hits = await collectSuperprojectSearchHits(workspace, queryText, options, types);
				renderAll();
				syncPreview();
			}
			hitList.focus();
			screen.render();
		});
		const openSelectedHit = (index?: number) => {
			if (editing) return;
			const current = hits[index ?? hitList.selected ?? 0];
			if (current?.result.type === "task") finish({ type: "open-task", hit: current });
		};
		hitList.key(["enter", "linefeed"], () => openSelectedHit());
		hitList.on("select", (...args: unknown[]) => {
			const idx = typeof args[1] === "number" ? args[1] : undefined;
			openSelectedHit(idx);
		});
	});

	if (route.type === "quit") return;
	const releaseTuiInput = keepTuiInputAlive();
	try {
		if (route.type === "overview") {
			await runSuperprojectOverviewTui(superprojectRoot);
			return;
		}
		if (route.type === "open-task") {
			const core = new Core(route.hit.root);
			const tasks = await core.queryTasks();
			const task = await core.getTaskWithSubtasks(searchResultLabel(route.hit.result).id, tasks, {
				refreshCrossBranch: false,
			});
			await openSubprojectUnifiedSession(superprojectRoot, route.hit.subproject, "task-detail", task ?? undefined);
		}
	} finally {
		releaseTuiInput();
	}
}
