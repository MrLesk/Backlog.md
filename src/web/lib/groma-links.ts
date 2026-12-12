import { GROMA_ELEMENT_TYPES, type GromaReference } from "../../types/groma.ts";
import { projectPageBase } from "./workspace.ts";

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
