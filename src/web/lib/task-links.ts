import type { Task } from "../../types";
import { createUrlPath } from "../utils/urlHelpers";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS, taskLayoutOfPath } from "./task-view.ts";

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
	taskRouteError?: string;
}

export function readTaskRouteState(state: unknown): TaskRouteState {
	return state && typeof state === "object" ? (state as TaskRouteState) : {};
}

const TASK_PAGE_PATH = /^\/(tasks|board)\/([^/]+)(?:\/[^/]+)?\/?$/i;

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
function panelOrigin({ pathname, search, hash }: PageAddress): PageAddress {
	const params = new URLSearchParams(search);
	params.delete("task");
	const query = params.toString();
	return { pathname, search: query ? `?${query}` : "", ...(hash && !hash.startsWith(FILE_FRAGMENT) ? { hash } : {}) };
}

/** The view to keep mounted and to show again when the task closes, including after opening a shared URL. */
export function pageBeneath(location: BrowserAddress): PageAddress {
	const background = readTaskRouteState(location.state).background;
	if (background) return background;
	if (taskRouteOf(location)?.presentation === "panel") return panelOrigin(location);
	const layout = taskLayoutOfPath(location.pathname.toLowerCase()) ?? readRememberedTaskLayout();
	return { pathname: TASK_LAYOUT_PATHS[layout], search: location.search };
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
export function taskLinkTarget(task: Pick<Task, "id" | "title">, location: BrowserAddress): TaskLinkTarget {
	const open = taskRouteOf(location);
	const origin = open
		? pageBeneath(location)
		: {
				pathname: location.pathname,
				search: location.search,
				...(location.hash ? { hash: location.hash } : {}),
			};
	const layout = taskLayoutOfPath(location.pathname.toLowerCase());
	const tasksPath = TASK_LAYOUT_PATHS[layout ?? readRememberedTaskLayout()];
	const query = open?.presentation === "page" ? location.search : origin.search;
	const href = `${createUrlPath(tasksPath, task.id, task.title)}${layout ? query : ""}`;
	const state = open ? readTaskRouteState(location.state) : { background: origin };
	return {
		to:
			open?.presentation === "page"
				? href
				: `${origin.pathname}${origin.search}${origin.search ? "&" : "?"}task=${encodeURIComponent(task.id)}${origin.hash ?? ""}`,
		href,
		state: state.background ? state : undefined,
		replace: Boolean(open),
	};
}

/** The accessible name of a link that opens a task, the same wherever the link is. */
export function taskLinkLabel(task: Pick<Task, "id" | "title">): string {
	return task.title ? `Open ${task.id}: ${task.title}` : `Open ${task.id}`;
}

/**
 * The fragment of an open task's address that names the file shown in its viewer, by its path from the project root:
 * /tasks/BACK-1/title#file=src/index.ts. A reload or a copied link opens the same file.
 */
const FILE_FRAGMENT = "#file=";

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
