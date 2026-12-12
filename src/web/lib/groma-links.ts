import { GROMA_ELEMENT_TYPES, type GromaProjectLink, type GromaReference } from "../../types/groma.ts";
import { projectPageBase } from "./workspace.ts";

/** Backlog URLs keep Backlog project IDs, even when Groma is not installed yet. */
export function architectureLink(reference: GromaReference, overviewProject?: string, scopeId?: string): string {
	const base = scopeId ? projectPageBase(scopeId) : "";
	const child = overviewProject && overviewProject !== (scopeId ?? ".");
	const id = child ? `${overviewProject}::${reference.id}` : reference.id;
	return `${base}/architecture?${new URLSearchParams({ [reference.kind]: id })}`;
}

/** Only the map receives Groma keys. An unmatched project must not select a different checkout. */
export function gromaElementSearch(search: string, links: GromaProjectLink[] = []): string | undefined {
	const params = new URLSearchParams(search);
	const selection = new URLSearchParams();
	for (const kind of GROMA_ELEMENT_TYPES.values()) {
		const id = params.get(kind);
		if (!id) continue;
		const separator = id.indexOf("::");
		if (separator < 0) {
			selection.set(kind, id);
			continue;
		}
		const projectId = id.slice(0, separator);
		const link = links.find((item) => item.backlogId === projectId);
		if (!link) return undefined;
		selection.set(kind, link.gromaKey + id.slice(separator));
	}
	return selection.toString();
}
