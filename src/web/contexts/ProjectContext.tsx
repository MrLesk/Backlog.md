import { createContext, type ReactNode, useContext, useMemo } from "react";
import { type BacklogConfig, EntityType } from "../../types";
import { getPrefixForType } from "../../utils/prefix-config";
import { projectPageBase } from "../lib/workspace";
import { useBrowserAccess } from "./BrowserAccessContext";
import { useOverviewTaskProject, useWorkspace } from "./WorkspaceContext";

/** The project a page belongs to, as the page's header names it. */
export interface PageProject {
	/** Its key in the workspace file, which picks the color of its mark; none without a workspace file. */
	id?: string;
	name: string;
	/** Empty until the project's configuration has loaded. */
	taskPrefix: string;
	/** Where the project's name leads: its start page, in this page's router, or from the Overview a page of its own. */
	startPage: { to: string; reloadDocument: boolean };
}

/** The name and task prefix a project's configuration gives, or "loading" until the configuration has loaded. */
type ConfiguredProject = { name: string; taskPrefix: string } | "loading";
const ConfiguredProjectContext = createContext<ConfiguredProject | null>(null);

/** The pages of a project (AppContent) share the name and the task prefix of the configuration they loaded. */
export function ProjectProvider({ config, children }: { config: BacklogConfig | null; children: ReactNode }) {
	const configured = useMemo<ConfiguredProject>(
		() =>
			config
				? { name: config.projectName, taskPrefix: getPrefixForType(EntityType.Task, config).toUpperCase() }
				: "loading",
		[config],
	);
	return <ConfiguredProjectContext.Provider value={configured}>{children}</ConfiguredProjectContext.Provider>;
}

/**
 * The project the page belongs to, or "loading" while the name of a project without a workspace file is still on its
 * way with the configuration. Null outside a project: in a workspace, the Overview and the workspace's own documents
 * and decisions belong to no project.
 */
export function useProject(): PageProject | "loading" | null {
	const { projectId } = useBrowserAccess();
	const workspace = useWorkspace();
	const overviewProject = useOverviewTaskProject();
	const configured = useContext(ConfiguredProjectContext);
	const loaded = configured === "loading" ? null : configured;
	// In a workspace the project keeps the name the sidebar gives it, known from the first paint.
	const listed = projectId === undefined ? undefined : workspace?.projects.find((project) => project.id === projectId);
	const name = listed?.name ?? loaded?.name;
	if (name === undefined) return configured === "loading" ? "loading" : null;
	return {
		id: projectId,
		name,
		taskPrefix: loaded?.taskPrefix ?? "",
		// From the Overview the project's pages are another page of the browser, as in the sidebar's list of projects.
		startPage: overviewProject
			? { to: projectPageBase(overviewProject), reloadDocument: true }
			: { to: "/", reloadDocument: false },
	};
}
