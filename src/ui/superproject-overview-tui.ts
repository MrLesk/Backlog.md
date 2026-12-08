import { box, list, type ScreenInterface, textbox } from "neo-neo-bblessed";
import { addConfiguredSubprojects, removeConfiguredSubproject } from "../file-system/workspace.ts";
import type { Task } from "../types/index.ts";
import { openConfirmPopup } from "./components/confirm-popup.ts";
import { createPopupChrome, createScrollableViewport } from "./components/filter-popup.ts";
import { loadWorkspaceOverviewViewModel, printPlainWorkspaceOverview } from "./superproject-overview-model.ts";
import { openSubprojectUnifiedSession } from "./superproject-session.ts";
import { createScreen, formatTuiTitle } from "./tui.ts";

export type WorkspaceProjectsTabResult =
	| { type: "quit" }
	| { type: "back" }
	| { type: "domain"; root: string }
	| { type: "tab-kanban" }
	| { type: "tasks" }
	| { type: "search" }
	| { type: "statistics" }
	| { type: "reload"; notice?: string }
	| { type: "open-repo"; projectId: string; view: "kanban" | "task-detail"; task?: Task };

function promptProjectPathPopup(screen: ScreenInterface): Promise<string | null> {
	return new Promise((resolve) => {
		let settled = false;
		const { popup, close } = createPopupChrome({
			screen,
			title: "Add Project to Workspace",
			helpText: " {cyan-fg}[Enter]{/} Add | {cyan-fg}[Esc]{/} Cancel",
			width: 64,
			height: 9,
		});
		box({
			parent: popup,
			top: 1,
			left: 2,
			right: 2,
			height: 1,
			content: "Relative path to an initialized Backlog project:",
		});
		const input = textbox({
			parent: popup,
			top: 3,
			left: 2,
			right: 2,
			height: 1,
			inputOnFocus: true,
			keys: true,
			mouse: true,
			style: { fg: "white", bg: "blue" },
		});
		const finish = (val: string | null) => {
			if (settled) return;
			settled = true;
			input.destroy();
			close();
			screen.render();
			resolve(val);
		};
		input.on("submit", (val: unknown) => {
			const trimmed = String(val ?? "").trim();
			finish(trimmed || null);
		});
		input.on("cancel", () => finish(null));
		popup.key(["escape"], () => finish(null));
		setImmediate(() => {
			input.focus();
			screen.render();
		});
	});
}

export async function renderWorkspaceProjectsTab(
	workspaceRoot: string,
	options: { parentSessionRoot?: string; activeProjectId?: string; notice?: string } = {},
): Promise<WorkspaceProjectsTabResult> {
	const { rootTitle, entries, rows, totalRepos, totalOpen, totalDone, totalTasks } =
		await loadWorkspaceOverviewViewModel(workspaceRoot, options.activeProjectId);

	if (!process.stdout.isTTY) {
		printPlainWorkspaceOverview(rootTitle, rows, totalRepos, totalOpen, totalDone, totalTasks);
		return { type: "quit" };
	}

	const pct = totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;

	return await new Promise<WorkspaceProjectsTabResult>((resolve) => {
		const screen = createScreen({ title: formatTuiTitle("Projects", rootTitle) });
		const noticeText = options.notice ? `  {yellow-fg}${options.notice}{/yellow-fg}` : "";
		const headerBar = box({
			parent: screen,
			top: 0,
			left: 0,
			width: "100%",
			height: 1,
			tags: true,
			content: ` {bold}{cyan-fg}[Projects]{/cyan-fg}{/bold} · Kanban · Tasks   {bold}${rootTitle}{/bold}  {gray-fg}(${totalRepos} ${totalRepos === 1 ? "repository" : "repositories"} · ${totalOpen} open · ${pct}% completed){/gray-fg}${noticeText}`,
		});

		const leftBox = box({
			parent: screen,
			top: 1,
			left: 0,
			width: "54%",
			height: "100%-3",
			border: { type: "line" },
			label: " Waiting for You & Projects ",
			style: { border: { fg: "cyan" } },
		});

		const detailViewport = createScrollableViewport({
			parent: screen,
			top: 1,
			left: "54%",
			width: "46%",
			height: "100%-3",
			border: { type: "line" },
			label: " Details ",
			tags: true,
			keys: true,
			vi: true,
			mouse: true,
			style: { border: { fg: "gray" } },
		});

		const backHint = options.parentSessionRoot ? " | {cyan-fg}[Bksp]{/} Parent Scope" : "";
		box({
			parent: screen,
			bottom: 0,
			left: 0,
			width: "100%",
			height: 2,
			tags: true,
			content: ` {cyan-fg}[Tab]{/} Kanban | {cyan-fg}[Enter]{/} Open | {cyan-fg}[S]{/} Stats | {cyan-fg}[A]{/} Add | {cyan-fg}[X]{/} Remove | {cyan-fg}[T]{/} All Tasks | {cyan-fg}[/]{/} Search${backHint} | {cyan-fg}[q]{/} Quit`,
		});

		const navList = list({
			parent: leftBox,
			top: 0,
			left: 0,
			width: "100%-2",
			height: "100%-2",
			items: rows.map((row) => row.label),
			keys: true,
			vi: true,
			mouse: true,
			tags: true,
			scrollable: true,
			style: { selected: { inverse: true, bold: true } },
		});

		navList.select(
			Math.max(
				0,
				rows.findIndex((row) => row.kind !== "heading"),
			),
		);

		let modalOpen = false;
		let settled = false;
		const finish = (action: WorkspaceProjectsTabResult) => {
			if (settled) return;
			settled = true;
			screen.destroy();
			resolve(action);
		};

		const setNotice = (msg: string) => {
			headerBar.setContent(
				` {bold}{cyan-fg}[Projects]{/cyan-fg}{/bold} · Kanban · Tasks   {bold}${rootTitle}{/bold}  {yellow-fg}${msg}{/yellow-fg}`,
			);
			screen.render();
		};

		const syncPreview = () => {
			const current = rows[navList.selected ?? 0];
			const text =
				current && "detail" in current
					? current.detail
					: "{gray-fg}Select a waiting item or workspace project.{/gray-fg}";
			detailViewport.setContent(text);
			screen.render();
		};

		const activateRow = (index?: number) => {
			if (modalOpen) return;
			const current = rows[index ?? navList.selected ?? 0];
			if (!current) return;
			if (current.kind === "domain") finish({ type: "domain", root: current.root });
			else if (current.kind === "question") {
				finish({ type: "open-repo", projectId: current.projectId, view: "task-detail", task: current.task });
			} else if (current.kind === "repo" && !entries.find((e) => e.id === current.projectId)?.error) {
				finish({ type: "open-repo", projectId: current.projectId, view: "kanban" });
			}
		};

		screen.key(["q", "escape", "C-c"], () => {
			if (!modalOpen) finish({ type: "quit" });
		});
		screen.key(["tab"], () => {
			if (modalOpen) return;
			if (totalRepos === 0) {
				setNotice("Add a project first with [A].");
				return;
			}
			finish({ type: "tab-kanban" });
		});
		if (options.parentSessionRoot) {
			screen.key(["backspace"], () => {
				if (!modalOpen) finish({ type: "back" });
			});
		}
		screen.key(["t", "T"], () => {
			if (!modalOpen) finish({ type: "tasks" });
		});
		screen.key(["s", "S"], () => {
			if (!modalOpen) finish({ type: "statistics" });
		});
		screen.key(["/"], () => {
			if (!modalOpen) finish({ type: "search" });
		});
		screen.key(["a", "A"], async () => {
			if (modalOpen) return;
			modalOpen = true;
			const rawPath = await promptProjectPathPopup(screen);
			modalOpen = false;
			if (!rawPath) {
				navList.focus();
				screen.render();
				return;
			}
			try {
				await addConfiguredSubprojects(workspaceRoot, [rawPath]);
				finish({ type: "reload", notice: `Added ${rawPath}` });
			} catch (error) {
				setNotice(error instanceof Error ? error.message : String(error));
				navList.focus();
				screen.render();
			}
		});
		screen.key(["x", "X", "delete"], async () => {
			if (modalOpen) return;
			const current = rows[navList.selected ?? 0];
			if (!current || (current.kind !== "repo" && current.kind !== "domain")) return;
			if (!current.isDirectChild) {
				setNotice("Scope into the owning nested workspace first to remove this project.");
				return;
			}
			modalOpen = true;
			const confirmed = await openConfirmPopup({
				screen,
				title: "Remove Project",
				message: `Remove "${current.projectId}" from this workspace?\n(Project files stay untouched)`,
			});
			modalOpen = false;
			if (!confirmed) {
				navList.focus();
				screen.render();
				return;
			}
			try {
				await removeConfiguredSubproject(workspaceRoot, current.projectId);
				finish({ type: "reload", notice: `Removed ${current.projectId}` });
			} catch (error) {
				setNotice(error instanceof Error ? error.message : String(error));
				navList.focus();
				screen.render();
			}
		});

		navList.key(["enter", "linefeed"], () => activateRow());
		navList.on("select", (...args: unknown[]) => {
			const idx = typeof args[1] === "number" ? args[1] : undefined;
			activateRow(idx);
		});

		navList.on("select item", syncPreview);
		navList.focus();
		syncPreview();
	});
}

export async function runSuperprojectOverviewTui(workspaceRoot: string): Promise<void> {
	if (!process.stdout.isTTY) {
		await renderWorkspaceProjectsTab(workspaceRoot);
		return;
	}
	await openSubprojectUnifiedSession(workspaceRoot, undefined, "projects");
}
