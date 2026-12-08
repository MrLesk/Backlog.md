import { box, list, type ScreenInterface, textbox } from "neo-neo-bblessed";
import { Core } from "../core/backlog.ts";
import {
	collectSuperprojectSearchHits,
	collectSuperprojectTasks,
	formatScopeTag,
	type ScopedSearchHit,
	type ScopedTask,
	type SuperprojectFilterOptions,
} from "../core/superproject-queries.ts";
import { loadTaskDetail } from "../core/task-detail.ts";
import { readWorkspaceProjects } from "../file-system/workspace.ts";
import { formatDecisionPlainText } from "../formatters/decision-plain-text.ts";
import { formatTaskPlainText } from "../formatters/task-plain-text.ts";
import { relativeLineageLabel } from "../utils/subproject-tree.ts";
import { isTerminalStatus } from "../utils/terminal-status.ts";
import {
	createScrollableViewport,
	type FilterPopupChoice,
	openSingleSelectFilterPopup,
} from "./components/filter-popup.ts";
import { getStatusIcon } from "./status-icon.ts";
import { runSuperprojectOverviewTui } from "./superproject-overview-tui.ts";
import { openSubprojectUnifiedSession } from "./superproject-session.ts";
import { createScreen, formatTuiTitle, keepTuiInputAlive } from "./tui.ts";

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

async function formatScopedTaskPreview(entry: ScopedTask): Promise<string> {
	const header = `Project: ${entry.projectName} (${entry.treePath})\n${"-".repeat(52)}\n`;
	try {
		const detail = await loadTaskDetail(new Core(entry.root), entry.task);
		return header + formatTaskPlainText(detail);
	} catch {
		return `${header}${entry.task.id} [${entry.task.status}] - ${entry.task.title}\n\n${entry.task.description ?? ""}`;
	}
}

function createWorkspaceSplitChrome(
	screen: ScreenInterface,
	headerLabel: string,
	leftLabel: string,
	rightLabel: string,
	footerContent: string,
) {
	const headerBox = box({
		parent: screen,
		top: 0,
		left: 0,
		width: "100%",
		height: 3,
		border: { type: "line" },
		label: headerLabel,
		tags: true,
		style: { border: { fg: "cyan" } },
	});
	const leftPane = box({
		parent: screen,
		top: 3,
		left: 0,
		width: "50%",
		height: "100%-5",
		border: { type: "line" },
		label: leftLabel,
		style: { border: { fg: "cyan" } },
	});
	const rightPane = createScrollableViewport({
		parent: screen,
		top: 3,
		left: "50%",
		width: "50%",
		height: "100%-5",
		border: { type: "line" },
		label: rightLabel,
		tags: true,
		keys: true,
		vi: true,
		mouse: true,
		style: { border: { fg: "gray" } },
	});
	box({
		parent: screen,
		bottom: 0,
		left: 0,
		width: "100%",
		height: 2,
		tags: true,
		content: footerContent,
	});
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
		style: { selected: { inverse: true, bold: true } },
	});
	return { headerBox, leftPane, rightPane, listWidget };
}

export async function runSuperprojectTasksTui(
	superprojectRoot: string,
	initialOptions: SuperprojectFilterOptions = {},
): Promise<void> {
	const rootConfig = await new Core(superprojectRoot).filesystem.loadConfig({ useCache: false });
	const rootTitle = rootConfig?.projectName || "Workspace";
	const filterChoices = await buildSubtreeFilterChoices(superprojectRoot);

	let subprojectFilter = "";
	let searchText = typeof initialOptions.search === "string" ? initialOptions.search : "";
	let onlyReady = Boolean(initialOptions.ready);
	let onlyWaiting = Boolean(initialOptions.needsFeedback);

	const loadRows = () =>
		collectSuperprojectTasks(
			superprojectRoot,
			{
				...initialOptions,
				search: searchText || undefined,
				ready: onlyReady || undefined,
				needsFeedback: onlyWaiting || undefined,
			},
			subprojectFilter || undefined,
		);

	let rows = await loadRows();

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
			" {cyan-fg}[↑↓/jk]{/} Nav | {cyan-fg}[Enter]{/} Open in Project | {cyan-fg}[/]{/} Search | {cyan-fg}[R]{/} Project | {cyan-fg}[Y]{/} Ready | {cyan-fg}[U]{/} Needs feedback | {cyan-fg}[O]{/} Projects Home | {cyan-fg}[q]{/} Quit",
		);

		const renderHeader = () => {
			const subLabel = filterChoices.find((item) => item.value === subprojectFilter)?.label ?? "All projects";
			const readyBadge = onlyReady ? "{green-fg}[Ready: ON]{/green-fg}" : "Ready: All";
			const waitBadge = onlyWaiting ? "{yellow-fg}[Waiting: ON]{/yellow-fg}" : "Waiting: All";
			headerBox.setContent(
				` Search: ${searchText || "{gray-fg}(press /){/gray-fg}"}   |   Project: {bold}${subLabel}{/bold}   |   ${readyBadge}   |   ${waitBadge}`,
			);
			leftPane.setLabel?.(` Tasks (${rows.length}) `);
		};

		const renderListItems = () => {
			const formatted = rows.map((entry) => {
				const icon = getStatusIcon(entry.task.status, isTerminalStatus(entry.task.status, entry.statuses));
				const tag = formatScopeTag({ id: entry.subproject, treePath: entry.treePath });
				return ` ${icon} {bold}${entry.task.id}{/bold} ${entry.task.title} {gray-fg}${tag}{/gray-fg}`;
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
			void formatScopedTaskPreview(current).then((text) => {
				if (token !== previewToken) return;
				rightPane.setContent(text);
				screen.render();
			});
		};

		const reloadAll = async () => {
			rows = await loadRows();
			renderHeader();
			renderListItems();
			syncDetail();
			taskList.focus();
			screen.render();
		};

		renderHeader();
		renderListItems();
		taskList.on("select item", syncDetail);
		syncDetail();
		taskList.focus();

		let settled = false;
		const finish = (route: NextRoute) => {
			if (settled) return;
			settled = true;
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
		screen.key(["/"], () => {
			if (modalOpen) return;
			modalOpen = true;
			const inputBox = textbox({
				parent: headerBox,
				top: 0,
				left: 9,
				width: "40%",
				height: 1,
				inputOnFocus: true,
				style: { fg: "white", bg: "blue" },
			});
			inputBox.setValue(searchText);
			inputBox.focus();
			screen.render();
			inputBox.on("submit", (val: unknown) => {
				searchText = String(val ?? "").trim();
				inputBox.destroy();
				modalOpen = false;
				void reloadAll();
			});
			inputBox.on("cancel", () => {
				inputBox.destroy();
				modalOpen = false;
				taskList.focus();
				screen.render();
			});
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

async function formatSearchHitPreview(hit: ScopedSearchHit): Promise<string> {
	const core = new Core(hit.root);
	const header = `Project: ${hit.projectName} (${hit.subproject}) · ${hit.type.toUpperCase()}\n${"-".repeat(52)}\n`;
	try {
		if (hit.type === "task") {
			const tasks = await core.filesystem.listTasks();
			const task = await core.getTaskWithSubtasks(hit.id, tasks, { includeCrossBranch: false });
			if (task) return header + formatTaskPlainText(await loadTaskDetail(core, task));
		} else if (hit.type === "document") {
			const doc = await core.getDocument(hit.id);
			if (doc) return `${header}${doc.title}\n\n${doc.rawContent ?? ""}`;
		} else if (hit.type === "decision") {
			const dec = await core.getDecisionForView(hit.id);
			if (dec) return header + formatDecisionPlainText(dec);
		}
	} catch {
		// Fall through to compact summary.
	}
	return `${header}${hit.id} - ${hit.title}`;
}

export async function runSuperprojectSearchTui(
	superprojectRoot: string,
	initialQuery: string | undefined,
	options: { type?: unknown; status?: unknown; excludeStatus?: unknown; limit?: unknown } = {},
): Promise<void> {
	const rootConfig = await new Core(superprojectRoot).filesystem.loadConfig({ useCache: false });
	const rootTitle = rootConfig?.projectName || "Workspace";
	let queryText = (initialQuery ?? "").trim();
	let hits = await collectSuperprojectSearchHits(superprojectRoot, queryText, options);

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
			" {cyan-fg}[↑↓/jk]{/} Nav | {cyan-fg}[Enter]{/} Open Task | {cyan-fg}[/]{/} Edit Query | {cyan-fg}[O]{/} Projects Home | {cyan-fg}[q]{/} Quit",
		);

		const renderAll = () => {
			headerBox.setContent(` Query: ${queryText || "{gray-fg}(all records; press / to search){/gray-fg}"}`);
			leftPane.setLabel?.(` Results (${hits.length}) `);
			const items = hits.map((hit) => {
				const tag = formatScopeTag({ id: hit.subproject, treePath: hit.treePath });
				return ` {cyan-fg}(${hit.type}){/cyan-fg} {bold}${hit.id}{/bold} ${hit.title} {gray-fg}${tag}{/gray-fg}`;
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
			void formatSearchHitPreview(current).then((text) => {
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
		const finish = (next: SearchRoute) => {
			if (settled) return;
			settled = true;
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
		screen.key(["/"], () => {
			if (editing) return;
			editing = true;
			const inputBox = textbox({
				parent: headerBox,
				top: 0,
				left: 8,
				width: "60%",
				height: 1,
				inputOnFocus: true,
				style: { fg: "white", bg: "blue" },
			});
			inputBox.setValue(queryText);
			inputBox.focus();
			screen.render();
			inputBox.on("submit", async (val: unknown) => {
				queryText = String(val ?? "").trim();
				inputBox.destroy();
				editing = false;
				hits = await collectSuperprojectSearchHits(superprojectRoot, queryText, options);
				renderAll();
				syncPreview();
				hitList.focus();
				screen.render();
			});
			inputBox.on("cancel", () => {
				inputBox.destroy();
				editing = false;
				hitList.focus();
				screen.render();
			});
		});
		const openSelectedHit = (index?: number) => {
			if (editing) return;
			const current = hits[index ?? hitList.selected ?? 0];
			if (current?.type === "task") finish({ type: "open-task", hit: current });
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
			const tasks = await core.filesystem.listTasks();
			const task = await core.getTaskWithSubtasks(route.hit.id, tasks, { includeCrossBranch: false });
			await openSubprojectUnifiedSession(superprojectRoot, route.hit.subproject, "task-detail", task ?? undefined);
		}
	} finally {
		releaseTuiInput();
	}
}
