import { createContext, type ReactNode, useContext, useMemo } from "react";
import { ApiClient, apiClient } from "../lib/api.ts";
import { type BrowserSnapshot, browserSnapshot } from "../lib/browser-snapshot.ts";

const fullSections = { tasks: true, docs: true, decisions: true, milestones: true };
const BrowserAccessContext = createContext({
	canWrite: true,
	sections: fullSections,
	projectId: undefined as string | undefined,
	apiClient,
});

export function BrowserAccessProvider({
	snapshot,
	projectId,
	children,
}: {
	snapshot?: BrowserSnapshot;
	projectId?: string;
	children: ReactNode;
}) {
	const client = useMemo(
		() => !projectId && snapshot === browserSnapshot ? apiClient : new ApiClient({ projectId }, snapshot),
		[projectId, snapshot],
	);
	const sections = snapshot
		? {
				tasks: snapshot.tasks !== undefined,
				docs: snapshot.docs !== undefined,
				decisions: snapshot.decisions !== undefined,
				milestones: snapshot.milestones !== undefined,
			}
		: fullSections;
	const access = { canWrite: !snapshot, sections, projectId, apiClient: client };
	return <BrowserAccessContext.Provider value={access}>{children}</BrowserAccessContext.Provider>;
}

export function useBrowserAccess() {
	return useContext(BrowserAccessContext);
}

/** In a workspace, Project names the checkout; the configured task field is its Subproject. */
export function useTaskProjectLabel() {
	return useBrowserAccess().projectId ? "Subproject" : "Project";
}
