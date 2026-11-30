import { createContext, type ReactNode, useContext, useMemo } from "react";
import { ApiClient, apiClient } from "../lib/api.ts";
import { type BrowserSnapshot, browserSnapshot } from "../lib/browser-snapshot.ts";

const fullSections = { tasks: true, docs: true, decisions: true, milestones: true };
const BrowserAccessContext = createContext({
	canWrite: true,
	workspaceRecords: false,
	sections: fullSections,
	projectId: undefined as string | undefined,
	apiClient,
});

export function BrowserAccessProvider({
	snapshot,
	projectId,
	workspaceRecords = false,
	children,
}: {
	snapshot?: BrowserSnapshot;
	projectId?: string;
	workspaceRecords?: boolean;
	children: ReactNode;
}) {
	const client = useMemo(
		() => {
			if (!projectId && !workspaceRecords && snapshot === browserSnapshot) return apiClient;
			return new ApiClient({ projectId, workspaceRecords }, snapshot);
		},
		[projectId, workspaceRecords, snapshot],
	);
	const sections = snapshot
		? {
				tasks: snapshot.tasks !== undefined,
				docs: snapshot.docs !== undefined,
				decisions: snapshot.decisions !== undefined,
				milestones: snapshot.milestones !== undefined,
			}
		: workspaceRecords ? { tasks: false, docs: true, decisions: true, milestones: false } : fullSections;
	const access = { canWrite: !snapshot, workspaceRecords, sections, projectId, apiClient: client };
	return <BrowserAccessContext.Provider value={access}>{children}</BrowserAccessContext.Provider>;
}

export function useBrowserAccess() {
	return useContext(BrowserAccessContext);
}

/** In a workspace, Project names the checkout; the configured task field is its Subproject. */
export function useTaskProjectLabel() {
	return useBrowserAccess().projectId ? "Subproject" : "Project";
}
