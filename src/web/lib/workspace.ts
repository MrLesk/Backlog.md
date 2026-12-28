import type { WorkspaceProject } from "../../file-system/workspace.ts";

export type BrowserWorkspace = {
	/** Stable for this server root, including when another project later uses the same port. */
	viewKey?: string;
	reopenPath?: string;
} & (
	| { mode: "single"; hasArchitecture?: boolean }
	| {
			mode: "workspace";
			rootName?: string;
			hasArchitecture?: boolean;
			projects: Array<WorkspaceProject & { projectName?: string }>;
	  }
);

export const projectPagePaths = [
	"/tasks",
	"/tasks/*",
	"/board",
	"/board/*",
	"/flow",
	"/flow/*",
	"/architecture",
	"/milestones",
	"/drafts",
	"/documentation",
	"/documentation/*",
	"/decisions",
	"/decisions/*",
	"/statistics",
	"/settings",
];

// Browsers remove "." path segments. Mounted project IDs never contain "@".
const ROOT_SEGMENT = "@root";

/** Shared records have a dedicated router. Tasks in the same root use /projects/@root. */
export function recordPageBase(projectId: string): string {
	return projectId === "." ? "/workspace" : projectPageBase(projectId);
}

export function projectPageBase(projectId: string): string {
	return `/projects/${projectId === "." ? ROOT_SEGMENT : encodeURIComponent(projectId)}`;
}

/**
 * A project's Tasks page in the layout the sidebar opens, `tasksPath` ("/tasks" or "/board"): where a project's row in
 * the sidebar and a project found by name in search lead.
 */
export function projectTasksPage(projectId: string, tasksPath: string): string {
	return projectPageBase(projectId) + tasksPath;
}

/**
 * The pages a workspace scope has, and the browser router that shows each. A scope is the workspace root or a parent
 * project (a project with projects of its own). This list is the rule for which workspace pages exist in a scope:
 * - the server serves these addresses in every scope and sends any other page address at the workspace root to the
 *   Overview (src/server/index.ts). A parent project also keeps its own project pages, such as its board;
 * - main.tsx picks the router for an address with `workspaceRouterOf`;
 * - links take the address of a page from `workspacePageAddress`.
 * The Overview router switches between its pages in `OverviewScreen` (components/WorkspacePage.tsx).
 */
export const WORKSPACE_PAGE_ROUTERS = {
	"/": "overview",
	"/tasks": "overview",
	"/milestones": "overview",
	"/architecture": "overview",
	"/statistics": "overview",
	"/documentation": "records",
	"/decisions": "records",
} as const;

type WorkspacePage = keyof typeof WORKSPACE_PAGE_ROUTERS;
type WorkspaceRouter = (typeof WORKSPACE_PAGE_ROUTERS)[WorkspacePage];

/**
 * The address of a page in the workspace root (no `scopeId`) or in a parent project. At the root, record pages sit
 * under /workspace; a parent project has all of its workspace pages under its own base.
 */
export function workspacePageAddress(page: WorkspacePage, scopeId?: string): string {
	if (WORKSPACE_PAGE_ROUTERS[page] === "records") return recordPageBase(scopeId ?? ".") + page;
	const base = scopeId ? projectPageBase(scopeId) : "";
	return page === "/" ? base || "/" : base + page;
}

/** Each page address of the scope with its router. A record page also covers the records beneath it. */
export function workspacePageAddresses(scopeId?: string): Array<{ address: string; router: WorkspaceRouter }> {
	return (Object.keys(WORKSPACE_PAGE_ROUTERS) as WorkspacePage[]).map((page) => ({
		address: workspacePageAddress(page, scopeId),
		router: WORKSPACE_PAGE_ROUTERS[page],
	}));
}

/** The router that shows `pathname` in the scope, or undefined when the scope has no page there. */
export function workspaceRouterOf(pathname: string, scopeId?: string): WorkspaceRouter | undefined {
	return workspacePageAddresses(scopeId).find(
		({ address, router }) => pathname === address || (router === "records" && pathname.startsWith(`${address}/`)),
	)?.router;
}

export function projectIdFromPath(pathname: string): string | undefined {
	const segment = /^\/projects\/([^/]+)(?:\/|$)/.exec(pathname)?.[1];
	if (!segment) return undefined;
	return segment === ROOT_SEGMENT ? "." : decodeURIComponent(segment);
}

export async function fetchBrowserWorkspace(): Promise<BrowserWorkspace> {
	const response = await fetch("/api/workspace");
	if (!response.ok) throw new Error(`Unable to load the workspace (${response.status}).`);
	return response.json();
}
