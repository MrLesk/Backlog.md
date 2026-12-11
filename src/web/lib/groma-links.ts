import { projectPageBase } from "./workspace.ts";

export interface GromaReference {
	id: string;
	kind: "actor" | "system" | "container" | "component";
}

/** Groma stores C4 types in Markdown and uses the corresponding kind as the map query parameter. */
export const GROMA_ELEMENT_TYPES = new Map<string, GromaReference["kind"]>([
	["C4 Actor", "actor"],
	["C4 System", "system"],
	["C4 Container", "container"],
	["C4 Component", "component"],
]);

/** A map's own IDs are local. Only descendants need a project key on a combined map. */
export function architectureLink(reference: GromaReference, overviewProject?: string, scopeId?: string): string {
	const base = scopeId ? projectPageBase(scopeId) : "";
	const child = overviewProject && overviewProject !== (scopeId ?? ".");
	const id = child ? `${overviewProject}::${reference.id}` : reference.id;
	return `${base}/architecture?${new URLSearchParams({ [reference.kind]: id })}`;
}

/** Backlog owns the task panel. Only pass the architecture selection to the map. */
export function gromaElementSearch(search: string): string {
	const params = new URLSearchParams(search);
	const selection = new URLSearchParams();
	for (const kind of GROMA_ELEMENT_TYPES.values()) {
		const id = params.get(kind);
		if (id) selection.set(kind, id);
	}
	return selection.toString();
}
