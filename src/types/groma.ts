export interface GromaReference {
	id: string;
	kind: "actor" | "system" | "container" | "component";
}

export type BacklogInstallSource = "bun" | "npm" | "brew" | "binary";
export type GromaPackageManager = "bun" | "npm";

export interface GromaInstallerInfo {
	detectedSource: BacklogInstallSource;
	manager: GromaPackageManager | null;
	command: string | null;
}

export interface GromaProjectLink {
	backlogId: string;
	gromaKey: string;
}

export interface GromaStatusResponse {
	cliInstalled: boolean;
	needsUpgrade: boolean;
	architectureInitialized: boolean;
	/** The displayed project's key in the workspace viewer's /projects/ route. */
	mountKey?: string;
	/** Descendant keys are local to the displayed map. */
	projectLinks?: GromaProjectLink[];
	running: boolean;
	canInstall: boolean;
	installer: GromaInstallerInfo;
	releasesUrl: string;
}

export interface GromaInstallResponse {
	success: boolean;
	command: string;
	output: string;
	status: GromaStatusResponse;
	error?: string;
}

/** The type of a saved flow, a scenario walked through on the map. Groma stores each one at flows/<id>.md. */
export const GROMA_FLOW_TYPE = "Groma Flow";

/** Groma stores C4 types in Markdown and uses the corresponding kind as the map query parameter. */
export const GROMA_ELEMENT_TYPES = new Map<string, GromaReference["kind"]>([
	["C4 Actor", "actor"],
	["C4 System", "system"],
	["C4 Container", "container"],
	["C4 Component", "component"],
]);
