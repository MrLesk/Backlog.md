import type { WorkspaceProject } from "../../file-system/workspace.ts";

export type BrowserWorkspace =
	| { mode: "single"; hasArchitecture?: boolean }
	| {
			mode: "workspace";
			rootName?: string;
			hasArchitecture?: boolean;
			projects: Array<WorkspaceProject & { projectName?: string }>;
	  };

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
