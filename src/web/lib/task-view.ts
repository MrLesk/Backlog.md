/**
 * How the Tasks page shows its tasks: the layout, which the path names (/tasks, /board or /flow), and the lanes of the
 * board, which the `lane` parameter names. Both are also remembered in this browser, so the sidebar's Tasks entry
 * and the start page open the layout used last, and the board keeps the lanes used last.
 */

import type { LaneMode } from "./lanes.ts";
import { readView, rememberView } from "./view-preferences.ts";

export type TaskLayout = "list" | "board" | "flow";

export const TASK_LAYOUT_PATHS: Record<TaskLayout, string> = { list: "/tasks", board: "/board", flow: "/flow" };

// The Tasks page layout this browser used last. Without it, the board opens.
const LAYOUT_STORAGE_KEY = "tasks.layout";
const LANE_STORAGE_KEY = "board.lane";

/** The layout a path shows, or null outside the Tasks page. A task route keeps the layout it opens over. */
export function taskLayoutOfPath(pathname: string): TaskLayout | null {
	if (pathname === "/tasks" || pathname.startsWith("/tasks/")) return "list";
	if (pathname === "/board" || pathname.startsWith("/board/")) return "board";
	if (pathname === "/flow" || pathname.startsWith("/flow/")) return "flow";
	return null;
}

export function readRememberedTaskLayout(scope?: string, fallback: TaskLayout = "board"): TaskLayout {
	const saved = readView(LAYOUT_STORAGE_KEY, scope);
	return saved === "list" || saved === "flow" || saved === "board" ? saved : fallback;
}

export function rememberTaskLayout(layout: TaskLayout): void {
	rememberView(LAYOUT_STORAGE_KEY, layout);
}

function parseLaneMode(value: string | null): LaneMode | null {
	return value === "milestone" || value === "none" ? value : null;
}

/** The lanes of the board: the `lane` parameter, else the lanes used last, else none. */
export function readLaneMode(params: URLSearchParams): LaneMode {
	return parseLaneMode(params.get("lane")) ?? parseLaneMode(readView(LANE_STORAGE_KEY)) ?? "none";
}

export function rememberLaneMode(mode: LaneMode): void {
	rememberView(LANE_STORAGE_KEY, mode);
}
