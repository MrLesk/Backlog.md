import type { WorkspaceProject } from "../../file-system/workspace.ts";

export type BrowserWorkspace =
	| { mode: "single" }
	| { mode: "workspace"; projects: Array<WorkspaceProject & { projectName?: string }> };

export function projectPageBase(projectId: string): string {
	return `/projects/${encodeURIComponent(projectId)}`;
}

export function projectIdFromPath(pathname: string): string | undefined {
	const segment = /^\/projects\/([^/]+)(?:\/|$)/.exec(pathname)?.[1];
	return segment === undefined ? undefined : decodeURIComponent(segment);
}

export async function fetchBrowserWorkspace(): Promise<BrowserWorkspace> {
	const response = await fetch("/api/workspace");
	if (!response.ok) throw new Error(`Unable to load the workspace (${response.status}).`);
	return response.json();
}
