/**
 * The Milestones tab of a workspace: the rows of `backlog milestone list` for all its projects. Only the milestones of
 * the workspace itself are changed here. Those of another project are changed in that project, and a task opens in its
 * own project too. The Milestones tab of one project is milestones-view.ts.
 */

import blessed, { renderHorizontalSmoothBar, visibleWidth } from "neo-neo-bblessed";
import {
	type ArchivedMilestoneRow,
	type BrokenMilestoneLinkRow,
	type CountedTasks,
	listArchivedMilestones,
	listMilestonesWithTasks,
	type MilestoneListScope,
	type MilestoneRowWithTasks,
} from "../../core/milestone-progress.ts";
import { watchTerminalWorkspace } from "../../core/workspace-watch.ts";
import { readWorkspaceProjects, type WorkspaceProject } from "../../file-system/workspace.ts";
import { backgroundRefresh } from "../../git/refresh.ts";
import type { Task } from "../../types/index.ts";
import { milestoneProjectField } from "../../utils/milestone-projects.ts";
import { relativeLineageLabel } from "../../utils/subproject-tree.ts";
import { isTerminalStatus } from "../../utils/terminal-status.ts";
import { formatUtcDateForDisplay } from "../../utils/utc-date-display.ts";
import type { InlineActionPill } from "../components/action-bar.ts";
import { openMultiSelectFilterPopup } from "../components/filter-popup.ts";
import { createLiveRows, type LiveRow } from "../components/live-rows.ts";
import { openTextPopup } from "../components/text-popup.ts";
import { formatShellKeyHints, wrapTaggedLines } from "../footer-content.ts";
import { getStatusIcon } from "../status-icon.ts";
import { clipTitle, formatProjectHeading } from "../task-row.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ElementInterface, ListInterface } from "../tui.ts";
import { type AskLinkedProjects, createMilestoneActions } from "./milestone-actions.ts";
import { createMilestonePanes, type MilestoneFilter, nextMilestoneFilter } from "./milestone-panes.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

const escapeTags = blessed.helpers.escape;

/** What one refresh reads. */
interface WorkspaceMilestones {
	rows: MilestoneRowWithTasks[];
	archivedRows: ArchivedMilestoneRow[];
	/** All projects of the workspace, without the workspace itself. */
	projects: WorkspaceProject[];
	/** Names a project as the list Switch Project does: `Shop / Storefront`. */
	nameOf: (project: WorkspaceProject) => string;
}

type MilestoneRow = MilestoneRowWithTasks | BrokenMilestoneLinkRow | ArchivedMilestoneRow;

/** A milestone in the left pane. */
interface MilestoneEntry {
	/** Names the milestone and those above it, because one milestone can be linked to several others. */
	path: string;
	/** How many milestones are above it: 0 for a listed milestone, 1 for one that is linked to it. */
	depth: number;
	row: MilestoneRow;
}

/** A task in the right pane. */
interface TaskEntry {
	project: CountedTasks;
	task: Task;
}

/** Whether the milestone belongs to the open workspace itself, so that it can be changed here. */
function isOfWorkspace({ treePath }: MilestoneRow): boolean {
	return treePath === ".";
}

function toEntries(rows: MilestoneRow[], depth = 0, parentPath = ""): MilestoneEntry[] {
	return rows.flatMap((row) => {
		const path = `${parentPath}/${row.treePath}::${row.id}`;
		const linked = "linkedMilestones" in row ? toEntries(row.linkedMilestones, depth + 1, path) : [];
		return [{ path, depth, row }, ...linked];
	});
}

function filterEntries({ rows, archivedRows }: WorkspaceMilestones, filter: MilestoneFilter): MilestoneEntry[] {
	if (filter === "archived") return toEntries(archivedRows);
	return toEntries(rows.filter((row) => row.isCompleted === (filter === "completed")));
}

/** How a row names a project, for example `Shop / Storefront`, and `Storefront` where that is too long. */
interface ProjectNames {
	full: string;
	short: string;
}

/** One column stays empty. Blessed breaks a row that fills the whole list and ends in a color. */
function rowWidth(list: ListInterface): number {
	return Number(list.width) - 1;
}

/** The columns that a title and a project name keep when they share a row. */
const MIN_TITLE_WIDTH = 5;
const MIN_PROJECT_WIDTH = 5;

/** The title of a row and its project, if it names one. Without room for both, the title is cut first. */
function formatTitle(title: string, project: ProjectNames | undefined, width: number): string {
	const separator = " · ";
	const projectRoom = width - MIN_TITLE_WIDTH - separator.length;
	if (!project || projectRoom < MIN_PROJECT_WIDTH) return `{bold}${escapeTags(clipTitle(title, width))}{/bold}`;

	const hasRoomForAll = blessed.unicode.stringDisplayWidth(title + separator + project.full) <= width;
	const note = separator + (hasRoomForAll ? project.full : clipTitle(project.short, projectRoom));
	const shownTitle = clipTitle(title, width - blessed.unicode.stringDisplayWidth(note));
	return `{bold}${escapeTags(shownTitle)}{/bold}${tuiFg(escapeTags(note), getTuiTheme().accentText)}`;
}

function formatProgressBar(progress: number, width: number, color: string): string {
	return renderHorizontalSmoothBar(progress / 100, width, { color, trackColor: getTuiTheme().borderMuted });
}

function formatTaskRow({ project, task }: TaskEntry, width: number): string {
	const icon = getStatusIcon(task.status, isTerminalStatus(task.status, project.statuses));
	const start = ` ${icon} {bold}${escapeTags(task.id)}{/bold} - `;
	const status = ` ${tuiFg(`[${escapeTags(task.status)}]`, getTuiTheme().muted)}`;
	const title = clipTitle(task.title, width - visibleWidth(start) - visibleWidth(status));
	return start + escapeTags(title) + status;
}

/** `ctx.core` is the core of the workspace at `workspaceRoot`, so the actions change the milestones of the workspace. */
export function mountWorkspaceMilestonesTab(ctx: ShellTabContext, workspaceRoot: string): MountedTabController {
	const theme = getTuiTheme();
	const panes = createMilestonePanes(ctx);
	const { milestoneList, detailActionStrip, detailSummaryBox, milestoneTaskList, actionBar } = panes;

	/** Undefined until the first refresh has read the workspace. */
	let workspace: WorkspaceMilestones | undefined;
	let filter: MilestoneFilter = "active";
	/** The milestone whose tasks the right pane shows. */
	let shownPath: string | undefined;

	const milestones = createLiveRows<MilestoneEntry>(milestoneList, {
		isSame: (a, b) => a.path === b.path,
		onSelect: () => showSelectedMilestone(),
	});
	const tasks = createLiveRows<TaskEntry>(milestoneTaskList, {
		// Two projects can use the same task ID.
		isSame: (a, b) => a.project.treePath === b.project.treePath && a.task.id === b.task.id,
	});

	const findProject = ({ treePath }: Pick<MilestoneRow, "treePath">) =>
		workspace?.projects.find((project) => project.treePath === treePath);
	/** The names of a row's project. The workspace itself and a project that is not in it any more have only one name. */
	const nameProject = (row: Pick<MilestoneRow, "treePath" | "projectName">): ProjectNames => {
		const project = findProject(row);
		if (!workspace || !project) return { full: row.projectName, short: row.projectName };
		return { full: workspace.nameOf(project), short: project.name ?? project.id };
	};

	// --- What the panes show ---

	const formatMilestoneRow = ({ depth, row }: MilestoneEntry): string => {
		const indent = " ".repeat(1 + 2 * depth);
		const width = rowWidth(milestoneList) - indent.length;
		const project = nameProject(row);
		if ("error" in row) {
			const text = clipTitle(`${project.full} ${row.id} · ${row.error}`, width);
			return indent + tuiFg(escapeTags(text), theme.danger);
		}
		const namedProject = isOfWorkspace(row) ? undefined : project;
		if (!("tasks" in row)) {
			return `${indent}${tuiFg("▣", theme.muted)} ${formatTitle(row.title, namedProject, width - 2)}`;
		}
		const bar = `${formatProgressBar(row.progress, 6, theme.accent)} `;
		const count = ` (${row.doneCount}/${row.total}${row.archived ? ", archived" : ""})`;
		const title = formatTitle(row.title, namedProject, width - visibleWidth(bar) - count.length);
		return indent + bar + title + tuiFg(count, theme.muted);
	};

	const showMilestones = () => {
		panes.showFilter(filter, setFilter);
		if (!workspace) return;
		const entries = filterEntries(workspace, filter);
		panes.setMilestoneCount(entries.filter(({ depth }) => depth === 0).length);
		const empty = { text: ` ${tuiFg(`No ${filter} milestones.`, theme.muted)}` };
		milestones.show(
			entries.length > 0 ? entries.map((entry) => ({ text: formatMilestoneRow(entry), value: entry })) : [empty],
		);
	};

	const showSummary = (lines: string[]) => {
		const fitted = lines.flatMap((line) => wrapTaggedLines(line, Number(detailSummaryBox.width)));
		detailSummaryBox.setContent(fitted.join("\n"));
		panes.setSummaryHeight(fitted.length + 1);
	};

	const summarize = (row: MilestoneRow): string[] => {
		const project = escapeTags(nameProject(row).full);
		if ("error" in row) {
			return [`{bold}${escapeTags(row.id)}{/bold}`, project, tuiFg(escapeTags(row.error), theme.danger)];
		}
		const facts = [project];
		if (row.dueDate) facts.push(`Due ${formatUtcDateForDisplay(row.dueDate)}`);
		if (!("tasks" in row) || row.archived) facts.push("Archived");
		const lines = [`{bold}${escapeTags(`${row.id} · ${row.title}`)}{/bold}`, tuiFg(facts.join(" · "), theme.muted)];
		if ("tasks" in row) {
			const bar = formatProgressBar(row.progress, 18, theme.success);
			lines.push(`${bar} {bold}${row.progress}%{/bold} (${row.doneCount}/${row.total} done)`);
		}
		return lines;
	};

	const formatTasks = (row: MilestoneRow): LiveRow<TaskEntry>[] => {
		if (!("tasks" in row)) return [];
		if (row.total === 0) return [{ text: ` ${tuiFg("No tasks assigned to this milestone.", theme.muted)}` }];
		const width = rowWidth(milestoneTaskList);
		return [...Map.groupBy(row.tasks, ({ treePath }) => treePath).values()].flatMap((counted) => {
			const entries = counted.flatMap((project) => project.tasks.map((task) => ({ project, task })));
			const [first] = entries;
			if (!first) return [];
			const heading = { text: ` ${formatProjectHeading(nameProject(first.project).full, width - 1)}` };
			return [heading, ...entries.map((entry) => ({ text: formatTaskRow(entry, width), value: entry }))];
		});
	};

	const showSelectedMilestone = () => {
		const entry = milestones.selected();
		if (entry) {
			showSummary(summarize(entry.row));
			tasks.show(formatTasks(entry.row));
		} else if (workspace) {
			showSummary([tuiFg("No milestones in this view.", theme.muted)]);
			tasks.show([]);
		}
		if (entry?.path !== shownPath) tasks.selectFirst();
		shownPath = entry?.path;
		detailActionStrip.update(currentActions());
		showFooter();
		ctx.screen.render();
	};

	const setFilter = (next: MilestoneFilter) => {
		filter = next;
		showMilestones();
		milestones.selectFirst();
		showSelectedMilestone();
	};

	const showFooter = () => {
		const key = (keys: string, label: string) => `${tuiFg(`[${keys}]`, theme.accentText)}${label}`;
		const milestoneActions = currentActions();
		const parts = [key("Tab", "Next Tab")];
		if (!milestoneActions.some(({ shortcut }) => shortcut === "R")) parts.push(key("R", "Project"));
		parts.push(key("V", "Active/Done/Arch"));
		if (tasks.selected()) parts.push(key("←→", "Pane"));
		if (tasks.selected() && panes.activePane() === "tasks") parts.push(key("Enter/Click", "Open"));
		for (const { shortcut, label } of milestoneActions) parts.push(key(shortcut, label));
		parts.push(formatShellKeyHints(theme));
		actionBar.setContent(` ${parts.join(" | ")}`);
	};

	/** A message that fits in one line is a notice in the footer. A longer one stays open until the person closes it. */
	const showMessage = async (message: string, color: string) => {
		const text = tuiFg(escapeTags(message), color);
		if (!message.includes("\n") && visibleWidth(text) < ctx.screen.width - 1) {
			actionBar.showNotice(` ${text}`);
			return;
		}
		await openTextPopup({ screen: ctx.screen, title: "Milestones", text, closeLabel: "Close", closeKeys: ["enter"] });
	};

	// --- Reading the workspace ---

	let latestRefresh = 0;
	const refresh = async () => {
		const thisRefresh = ++latestRefresh;
		const scope: MilestoneListScope = {
			workspace: { root: workspaceRoot },
			ownRecordsOnly: false,
			unreadable: "skip",
		};
		const [rows, archivedRows, projects] = await Promise.all([
			listMilestonesWithTasks(scope),
			listArchivedMilestones(scope),
			readWorkspaceProjects(workspaceRoot),
		]);
		// A later refresh has newer records, and a closed tab has nothing to show them in.
		if (thisRefresh !== latestRefresh) return;
		const projectsById = new Map(projects.map((project) => [project.id, project]));
		const nameOf = (project: WorkspaceProject) => relativeLineageLabel(project, undefined, projectsById);
		workspace = { rows, archivedRows, projects, nameOf };
		showMilestones();
		showSelectedMilestone();
	};

	// --- What a person can do ---

	const actions = createMilestoneActions({
		ctx,
		reload: () => backgroundRefresh.run(true, refresh),
		showAnswer: (message) => showMessage(message, theme.success),
		showError: (message) => showMessage(message, theme.danger),
		focusTab: () => panes.setPaneFocus(panes.activePane()),
	});

	/** The question which projects a milestone is linked to, or undefined when there is no project to link. */
	const projectQuestion = (links: MilestoneRowWithTasks["linkedMilestones"] = []): AskLinkedProjects | undefined => {
		if (!workspace) return undefined;
		const { projects, nameOf } = workspace;
		const { choices, linked } = milestoneProjectField(projects, links, { nameOf });
		if (choices.length === 0) return undefined;
		return () =>
			openMultiSelectFilterPopup({
				screen: ctx.screen,
				title: "Linked Projects",
				choices: choices.map(({ value, name }) => ({ value, label: escapeTags(name) })),
				selectedValues: linked,
			});
	};

	/** The actions that work right now. The strip and the footer show exactly these, and only their keys do something. */
	const currentActions = (): (InlineActionPill & { shortcut: string })[] => {
		if (!workspace) return [];
		const row = milestones.selected()?.row;
		const create = { id: "new", shortcut: "N", label: "New", onPress: () => void actions.create(projectQuestion()) };
		if (!row || "error" in row || !isOfWorkspace(row)) return [create];
		if (!("tasks" in row)) {
			return [
				create,
				{ id: "restore", shortcut: "R", label: "Restore", tone: "success", onPress: () => void actions.restore(row) },
				{
					id: "delete",
					shortcut: "X",
					label: "Delete",
					tone: "danger",
					onPress: () => void actions.deleteArchived(row),
				},
			];
		}
		const edit = () => void actions.edit(row, projectQuestion(row.linkedMilestones));
		return [
			create,
			{ id: "edit", shortcut: "E", label: "Edit", onPress: edit },
			{ id: "archive", shortcut: "A", label: "Archive", tone: "waiting", onPress: () => void actions.archive(row) },
			{ id: "remove", shortcut: "X", label: "Remove", tone: "danger", onPress: () => void actions.remove(row) },
		];
	};
	const runAction = (key: string): boolean => {
		const action = currentActions().find(({ shortcut }) => shortcut === key);
		action?.onPress();
		return Boolean(action);
	};

	const isBusy = () => Boolean(ctx.isOverlayOpen?.()) || actions.isRunning();

	const openTask = ({ project, task }: TaskEntry) => {
		// The task is counted through a link, but the workspace cannot open its project, for example a second `web`.
		const reason = findProject(project)?.error;
		if (reason) {
			// It runs as an action, so that the keys of this tab do nothing while the message is open.
			void actions.run(async () => {
				await showMessage(reason, theme.danger);
			});
			return;
		}
		ctx.navigate({
			tab: "workspace-project",
			projectId: project.subproject,
			targetTab: "tasks",
			selectedTask: task,
		});
	};

	milestoneList.key(["right", "l", "enter"], () => {
		if (tasks.selected()) panes.setPaneFocus("tasks");
	});
	milestoneList.on("element click", () => panes.setPaneFocus("milestones"));
	milestoneTaskList.key(["enter", "linefeed"], () => {
		const entry = tasks.selected();
		if (entry && !isBusy()) openTask(entry);
	});
	milestoneTaskList.on("element click", (item: ElementInterface) => {
		if (isBusy()) return;
		panes.setPaneFocus("tasks");
		const entry = tasks.valueOf(item);
		if (entry) openTask(entry);
	});
	for (const list of [milestoneList, milestoneTaskList]) list.on("focus", showFooter);

	const keys = createScopedKeyBinder(ctx.screen, isBusy);
	keys.bind(["v", "V"], () => setFilter(nextMilestoneFilter(filter)));
	for (const key of ["N", "E", "A", "X"]) keys.bind([key.toLowerCase(), key], () => runAction(key));
	keys.bind(["r", "R"], () => {
		if (!runAction("R")) ctx.onOpenProjectSwitcher?.();
	});

	milestones.show([{ text: ` ${tuiFg("Loading milestones...", theme.muted)}` }]);
	showMilestones();
	showSelectedMilestone();
	panes.setPaneFocus("milestones");

	// The first load is the first refresh.
	const stopWatching = watchTerminalWorkspace(workspaceRoot, refresh, (message) => {
		if (!workspace) {
			milestones.show([]);
			showSummary([tuiFg(escapeTags(message), theme.danger)]);
		}
		actionBar.showNotice(` ${tuiFg(escapeTags(message), theme.danger)}`);
	});

	return {
		helpContext: "workspace-milestones",
		isModalActive: actions.isRunning,
		focus: () => panes.setPaneFocus(panes.activePane()),
		onResize: () => {
			actionBar.refresh();
			showMilestones();
			showSelectedMilestone();
		},
		destroy: () => {
			latestRefresh++;
			stopWatching();
			keys.unbindAll();
			panes.destroy();
		},
	};
}
