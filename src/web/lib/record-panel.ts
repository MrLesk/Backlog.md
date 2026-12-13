import type { Decision, Document, Task } from "../../types";
import { decisionIdKey } from "../../utils/decision-id";
import { documentIdKey } from "../../utils/document-id";
import { type RecordLinkIndices, resolveTaskReference } from "../utils/task-id-links";
import { createRecordUrlPath, createUrlPath } from "../utils/urlHelpers";
import { type PageAddress, readTaskRouteState, taskRouteOf } from "./task-links";
import { readRememberedTaskLayout, TASK_LAYOUT_PATHS } from "./task-view";
import { projectPageBase } from "./workspace";

export type PanelRecordKind = "task" | "doc" | "decision";

export interface ResolvedRecordLink {
	kind: PanelRecordKind;
	id: string;
	title: string;
	status?: string;
	/** Dedicated page href suitable for opening in a new browser tab. */
	href: string;
}

export interface PanelStackItem {
	kind: PanelRecordKind;
	id: string;
	scrollTop: number;
}

export interface ActivePanelRecord {
	kind: PanelRecordKind;
	id: string;
	/** True for a secondary panel, including a task opened over another task page. */
	overlay: boolean;
}

const PANEL_PARAM_BY_KIND: Readonly<Record<PanelRecordKind, string>> = {
	task: "panelTask",
	doc: "doc",
	decision: "decision",
};

const ALL_PANEL_PARAMS = ["task", "panelTask", "doc", "decision"] as const;

export function resolveRecordFromIndices(
	candidate: string,
	indices: RecordLinkIndices,
	projectId?: string,
	workspaceRecords = false,
): ResolvedRecordLink | null {
	const base = projectId ? projectPageBase(projectId) : workspaceRecords ? "/workspace" : "";
	const task: Task | undefined = resolveTaskReference(indices.tasks, candidate);
	if (task) {
		const layoutPath = TASK_LAYOUT_PATHS[readRememberedTaskLayout()];
		return {
			kind: "task",
			id: task.id,
			title: task.title,
			status: task.status,
			href: `${base}${createUrlPath(layoutPath, task.id, task.title)}`,
		};
	}

	if (/^doc-\d+$/i.test(candidate)) {
		const key = documentIdKey(candidate);
		if (!key || indices.ambiguousDocKeys?.has(key)) return null;
		const doc: Document | undefined = indices.docs.get(key);
		return {
			kind: "doc",
			id: doc?.id ?? key,
			title: doc?.title ?? key,
			href: `${base}${createRecordUrlPath("/documentation", doc ?? { id: key, title: "" })}`,
		};
	}

	if (/^decision-\d+$/i.test(candidate)) {
		const key = decisionIdKey(candidate);
		if (!key || indices.ambiguousDecisionKeys?.has(key)) return null;
		const decision: Decision | undefined = indices.decisions.get(key);
		return {
			kind: "decision",
			id: decision?.id ?? key,
			title: decision?.title ?? key,
			status: decision?.status,
			href: `${base}${createRecordUrlPath("/decisions", decision ?? { id: key, title: "" })}`,
		};
	}

	return null;
}

export function listAllLinkableRecords(
	indices: RecordLinkIndices,
	projectId?: string,
	workspaceRecords = false,
): ResolvedRecordLink[] {
	const items: ResolvedRecordLink[] = [];
	const base = projectId ? projectPageBase(projectId) : workspaceRecords ? "/workspace" : "";
	const layoutPath = TASK_LAYOUT_PATHS[readRememberedTaskLayout()];

	for (const task of indices.tasks.values()) {
		items.push({
			kind: "task",
			id: task.id,
			title: task.title,
			status: task.status,
			href: `${base}${createUrlPath(layoutPath, task.id, task.title)}`,
		});
	}
	for (const doc of indices.docs.values()) {
		items.push({
			kind: "doc",
			id: doc.id,
			title: doc.title,
			href: `${base}${createRecordUrlPath("/documentation", doc)}`,
		});
	}
	for (const decision of indices.decisions.values()) {
		items.push({
			kind: "decision",
			id: decision.id,
			title: decision.title,
			status: decision.status,
			href: `${base}${createRecordUrlPath("/decisions", decision)}`,
		});
	}
	return items;
}

/**
 * Reads whichever slide-over panel record is currently open in the URL query string.
 * `doc`, `decision`, and `panelTask` always render as an overlay panel (even over a dedicated task page).
 * `?task=` renders via Layout's existing TaskPageLayer when not on a dedicated task page.
 */
export function readActivePanelRecord(location: PageAddress): ActivePanelRecord | null {
	const params = new URLSearchParams(location.search);
	const docId = params.get("doc");
	if (docId) return { kind: "doc", id: docId, overlay: true };

	const decisionId = params.get("decision");
	if (decisionId) return { kind: "decision", id: decisionId, overlay: true };

	const panelTask = params.get("panelTask");
	if (panelTask) return { kind: "task", id: panelTask, overlay: true };

	const route = taskRouteOf(location);
	if (route?.presentation === "panel") {
		return { kind: "task", id: route.taskId, overlay: false };
	}
	return null;
}

export interface PanelNavigationState {
	panelStack?: PanelStackItem[];
	restorePanelScrollTop?: number;
}

export function readPanelNavigationState(state: unknown): PanelNavigationState {
	if (!state || typeof state !== "object") return {};
	const record = state as PanelNavigationState;
	return {
		panelStack: Array.isArray(record.panelStack) ? record.panelStack : undefined,
		restorePanelScrollTop: typeof record.restorePanelScrollTop === "number" ? record.restorePanelScrollTop : undefined,
	};
}

function buildSearchForRecord(
	currentSearch: string,
	pathname: string,
	target: { kind: PanelRecordKind; id: string },
): string {
	const params = new URLSearchParams(currentSearch);
	for (const key of ALL_PANEL_PARAMS) params.delete(key);

	const onDedicatedTaskPage = taskRouteOf({ pathname, search: "" })?.presentation === "page";
	if (target.kind === "task" && !onDedicatedTaskPage) {
		params.set("task", target.id);
	} else {
		params.set(PANEL_PARAM_BY_KIND[target.kind], target.id);
	}

	const query = params.toString();
	return query ? `?${query}` : "";
}

/**
 * Builds the navigation target that opens `target` in the right slide-over panel over the current page,
 * pushing any currently open panel record onto `panelStack` with its `currentScrollTop`.
 */
export function buildOpenPanelNavigation(
	location: PageAddress & { state?: unknown },
	target: { kind: PanelRecordKind; id: string },
	currentScrollTop = 0,
): { to: string; state: Record<string, unknown>; replace: boolean } {
	const active = readActivePanelRecord(location);
	const existingTaskState = readTaskRouteState(location.state);
	const priorStack = active ? (readPanelNavigationState(location.state).panelStack ?? []) : [];

	const sameAsActive = active && active.kind === target.kind && active.id.toUpperCase() === target.id.toUpperCase();
	const nextStack =
		active && !sameAsActive
			? [...priorStack, { kind: active.kind, id: active.id, scrollTop: currentScrollTop }]
			: priorStack;

	const overTask = taskRouteOf(location)?.presentation === "page";
	const background =
		existingTaskState.background ??
		(active || overTask
			? undefined
			: {
					pathname: location.pathname,
					search: location.search,
					...(location.hash ? { hash: location.hash } : {}),
				});

	const search = buildSearchForRecord(location.search, location.pathname, target);
	return {
		to: `${location.pathname}${search}`,
		state: {
			...(location.state && typeof location.state === "object" ? (location.state as Record<string, unknown>) : {}),
			...(background ? { background } : {}),
			...(overTask && !active ? { returnToTask: true, panelAddress: undefined } : {}),
			panelStack: nextStack,
			restorePanelScrollTop: 0,
		},
		replace: Boolean(active),
	};
}

/**
 * Pops the top entry off `panelStack` and builds the target to return to it with its saved `scrollTop`.
 */
export function buildPopPanelNavigation(
	location: PageAddress & { state?: unknown },
): { to: string; state: Record<string, unknown>; replace: true } | null {
	const stack = readPanelNavigationState(location.state).panelStack ?? [];
	const previous = stack.at(-1);
	if (!previous) return null;

	const remaining = stack.slice(0, -1);
	const search = buildSearchForRecord(location.search, location.pathname, previous);
	return {
		to: `${location.pathname}${search}`,
		state: {
			...(location.state && typeof location.state === "object" ? (location.state as Record<string, unknown>) : {}),
			panelStack: remaining,
			restorePanelScrollTop: previous.scrollTop,
		},
		replace: true,
	};
}

/**
 * Strips all overlay panel query params (`panelTask`, `doc`, `decision`, `task`) to close the right panel
 * while keeping the underlying page and its filters intact.
 */
export function buildCloseOverlayPanelNavigation(location: PageAddress & { state?: unknown }): {
	to: string;
	state: Record<string, unknown>;
	replace: true;
} {
	const params = new URLSearchParams(location.search);
	for (const key of ALL_PANEL_PARAMS) params.delete(key);
	const query = params.toString();
	const nextState = {
		...(location.state && typeof location.state === "object" ? (location.state as Record<string, unknown>) : {}),
	};
	delete nextState.panelStack;
	delete nextState.returnToTask;
	delete nextState.restorePanelScrollTop;
	return {
		to: `${location.pathname}${query ? `?${query}` : ""}${location.hash ?? ""}`,
		state: nextState,
		replace: true,
	};
}
