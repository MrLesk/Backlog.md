import type { Task } from "../../types";
import type { TranslateFn } from "../contexts/I18nContext";
import { createUrlPath } from "../utils/urlHelpers";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS, taskLayoutOfPath } from "./task-view.ts";
import { projectIdFromPath, projectPageBase } from "./workspace.ts";

export interface PageAddress {
	pathname: string;
	search: string;
	hash?: string;
}

type BrowserAddress = PageAddress & { state?: unknown };

export interface TaskRouteState {
	/** The original view, retained when a panel expands or a link replaces the open task. */
	background?: PageAddress;
	/** A pasted panel address has no previous entry to go back to after expanding. */
	replaceOnClose?: boolean;
	/** Keep the Overview underneath a dedicated task when this history entry reloads. */
	fromOverview?: boolean;
	/** Exact panel address to restore when collapsing, including the source task when following a link. */
	panelAddress?: PageAddress;
	/** A link opened a panel over a full task, with that task one history entry back. */
	returnToTask?: boolean;
	taskRouteError?: string;
}

export function readTaskRouteState(state: unknown): TaskRouteState {
	return state && typeof state === "object" ? (state as TaskRouteState) : {};
}

const TASK_PAGE_PATH = /^(?:\/projects\/[^/]+)?\/(tasks|board|flow)\/([^/]+)(?:\/[^/]+)?\/?$/i;

export type TaskPresentation = "panel" | "page";

/** Path links open a full page. The task query opens the same record over the route in the address bar. */
export function taskRouteOf({
	pathname,
	search,
}: PageAddress): { presentation: TaskPresentation; taskId: string } | null {
	const pathId = TASK_PAGE_PATH.exec(pathname)?.[2];
	if (pathId) {
		let taskId = pathId;
		try {
			taskId = decodeURIComponent(pathId);
		} catch {
			// The existing invalid-ID notice handles a malformed escape.
		}
		return { presentation: "page", taskId };
	}
	const taskId = new URLSearchParams(search).get("task");
	return taskId === null ? null : { presentation: "panel", taskId };
}

/** Strip only the panel selection, leaving the source page's filters and fragment in place. */
function panelOrigin({ pathname, search, hash }: PageAddress, overviewProject?: string): PageAddress {
	const params = new URLSearchParams(search);
	params.delete("task");
	if (overviewProject) params.delete("project");
	const query = params.toString();
	return {
		pathname,
		search: query ? `?${query}` : "",
		...(hash && !hash.startsWith(FILE_FRAGMENT) && !isQuestionFragment(hash) ? { hash } : {}),
	};
}

/** The view to keep mounted and to show again when the task closes, including after opening a shared URL. */
export function pageBeneath(location: BrowserAddress, overviewProject?: string): PageAddress {
	const background = readTaskRouteState(location.state).background;
	if (background) return background;
	if (taskRouteOf(location)?.presentation === "panel") return panelOrigin(location, overviewProject);
	const layout = taskLayoutOfPath(location.pathname.toLowerCase()) ?? readRememberedTaskLayout();
	const params = new URLSearchParams(location.search);
	const overlayKeys = ["panelTask", "doc", "decision"];
	if (!overlayKeys.some((key) => params.has(key)))
		return { pathname: TASK_LAYOUT_PATHS[layout], search: location.search };
	for (const key of overlayKeys) params.delete(key);
	const query = params.toString();
	return { pathname: TASK_LAYOUT_PATHS[layout], search: query ? `?${query}` : "" };
}

/** Within the global Overview router, a panel names its checkout in the query; an expanded task names it in the path. */
export function overviewTaskProject({ pathname, search }: PageAddress): string | undefined {
	if (taskRouteOf({ pathname, search })?.presentation === "page") {
		return projectIdFromPath(pathname);
	}
	const projects = new URLSearchParams(search).getAll("project");
	return projects.length === 1 ? projects[0] : undefined;
}

export function taskPanelAddress(origin: PageAddress, taskId: string, overviewProject?: string): PageAddress {
	const query = new URLSearchParams(origin.search);
	if (overviewProject) query.set("project", overviewProject);
	query.set("task", taskId);
	return { pathname: origin.pathname, search: `?${query}`, hash: origin.hash };
}

interface TaskLinkTarget {
	/** What a plain click in the app opens. */
	to: string;
	/** What the browser opens in a new tab or copies from the link. */
	href: string;
	state?: TaskRouteState;
	replace: boolean;
}

/** Rows, cards, Markdown and related task links all use these two addresses. */
export function taskLinkTarget(
	task: Pick<Task, "id" | "title">,
	location: BrowserAddress,
	overviewProject?: string,
	questionIndex?: number,
): TaskLinkTarget {
	const open = taskRouteOf(location);
	const origin = open
		? pageBeneath(location, overviewProject)
		: {
				pathname: location.pathname,
				search: location.search,
				...(location.hash ? { hash: location.hash } : {}),
			};
	const projectBase = overviewProject ? projectPageBase(overviewProject) : "";
	const path =
		projectBase && location.pathname.startsWith(`${projectBase}/`)
			? location.pathname.slice(projectBase.length)
			: location.pathname;
	const layout = taskLayoutOfPath(path.toLowerCase());
	const tasksPath = TASK_LAYOUT_PATHS[layout ?? readRememberedTaskLayout()];
	// The page of a workspace and the page of a project give the same filter another meaning: m-0 is a milestone of each.
	const query = layout && !overviewProject ? origin.search : "";
	const questionHash = questionIndex === undefined ? "" : `#q${questionIndex}`;
	const href = `${projectBase}${createUrlPath(tasksPath, task.id, task.title)}${query}${questionHash}`;
	const { background, replaceOnClose } = open ? readTaskRouteState(location.state) : { background: origin };
	const panel = taskPanelAddress(origin, task.id, overviewProject);
	// A new selection (for example via Search) gets its own history. Only the underlying view travels with it.
	return {
		to: open?.presentation === "page" ? href : `${panel.pathname}${panel.search}${questionHash || panel.hash || ""}`,
		href,
		state: background ? { background, replaceOnClose, ...(overviewProject ? { fromOverview: true } : {}) } : undefined,
		replace: Boolean(open),
	};
}

/**
 * The full address of a task's own page, in the task layout used last: where a new tab opens the task. A project page
 * puts its project in front. The workspace's document and decision pages have no task routes, so a task ID there
 * leads to the task's page in the project that owns those records, the parent project or the workspace root
 * (/projects/@root), the address the Overview's task rows use too.
 */
export function taskPageHref(task: Pick<Task, "id" | "title">, projectId?: string, workspaceRecords = false): string {
	const owner = projectId ?? (workspaceRecords ? "." : undefined);
	const path = createUrlPath(TASK_LAYOUT_PATHS[readRememberedTaskLayout()], task.id, task.title);
	return owner ? projectPageBase(owner) + path : path;
}

/** Parent record pages follow the layout used by task IDs in the text. Root and cross-project links keep their list route. */
export function recordTaskHref(task: Pick<Task, "id" | "title">, owner: string, projectId?: string): string {
	return owner === projectId
		? taskPageHref(task, owner)
		: projectPageBase(owner) + createUrlPath("/tasks", task.id, task.title);
}

/** The accessible name of a link that opens a task, the same wherever the link is. */
export function taskLinkLabel(task: Pick<Task, "id" | "title">, t?: TranslateFn): string {
	if (t) {
		return task.title ? t("common.openItem", { id: task.id, title: task.title }) : t("common.openId", { id: task.id });
	}
	return task.title ? `Open ${task.id}: ${task.title}` : `Open ${task.id}`;
}

/**
 * The fragment of an open task's address that names the file shown in its viewer, by its path from the project root:
 * /tasks/BACK-1/title#file=src/index.ts. A reload or a copied link opens the same file.
 */
const FILE_FRAGMENT = "#file=";

export function isQuestionFragment(hash: string): boolean {
	return /^#q[1-9]\d*$/.test(hash);
}

/** The file that the address at `location` opens in the task's viewer, or null when it shows the task text. */
export function viewedFileOf(location: { hash: string }): string | null {
	if (!location.hash.startsWith(FILE_FRAGMENT)) return null;
	try {
		return decodeURIComponent(location.hash.slice(FILE_FRAGMENT.length)) || null;
	} catch {
		// A malformed escape names no file.
		return null;
	}
}

/**
 * The link to a file of the task open at `location`, shown in its viewer. Only the fragment changes: the task route,
 * its query and its history state (the page beneath) stay, and the link replaces the current entry, so browser Back
 * still closes the task. Slashes stay readable in the address.
 */
export function taskFileLinkTarget(path: string, location: { pathname: string; search: string; state?: unknown }) {
	return sameTaskTarget(location, `${FILE_FRAGMENT}${encodeURIComponent(path).replaceAll("%2F", "/")}`);
}

/** The way back from a file to the text of the task open at `location`: the same address without the fragment. */
export function taskTextTarget(location: { pathname: string; search: string; state?: unknown }) {
	return sameTaskTarget(location, "");
}

function sameTaskTarget(location: { pathname: string; search: string; state?: unknown }, hash: string) {
	return {
		to: `${location.pathname}${location.search}${hash}`,
		state: readTaskRouteState(location.state),
		replace: true,
	};
}
