import { GROMA_ELEMENT_TYPES, type GromaProjectLink, type GromaReference } from "../../types/groma.ts";
import { projectPageBase } from "./workspace.ts";

/** Backlog URLs keep Backlog project IDs, even when Groma is not installed yet. */
export function architectureLink(reference: GromaReference, overviewProject?: string, scopeId?: string): string {
	const base = scopeId ? projectPageBase(scopeId) : "";
	const child = overviewProject && overviewProject !== (scopeId ?? ".");
	const id = child ? `${overviewProject}::${reference.id}` : reference.id;
	return `${base}/architecture?${new URLSearchParams({ [reference.kind]: id })}`;
}

/**
 * A flow opens on the map of the project that owns it, the task's project: a combined map can leave out a child
 * project's flows. Each map page has its own router, so the map of another project is a page load.
 */
export function flowLink(flowId: string, overviewProject?: string, scopeId?: string) {
	const search = `?${new URLSearchParams({ flow: flowId })}`;
	if (overviewProject && overviewProject !== (scopeId ?? ".")) {
		return { to: `${projectPageBase(overviewProject)}/architecture${search}`, reloadDocument: true };
	}
	return { to: `${scopeId ? projectPageBase(scopeId) : ""}/architecture${search}` };
}

/** The query parameters that select something on the map: an element of one kind, or a flow. */
const MAP_SELECTIONS = [...GROMA_ELEMENT_TYPES.values(), "flow"];

/** Only the map receives Groma keys. An unmatched project must not select a different checkout. */
export function gromaMapSelection(search: string, links: GromaProjectLink[] = []): string | undefined {
	const params = new URLSearchParams(search);
	const selection = new URLSearchParams();
	for (const parameter of MAP_SELECTIONS) {
		const id = params.get(parameter);
		if (!id) continue;
		const separator = id.indexOf("::");
		if (separator < 0) {
			selection.set(parameter, id);
			continue;
		}
		const projectId = id.slice(0, separator);
		const link = links.find((item) => item.backlogId === projectId);
		if (!link) return undefined;
		selection.set(parameter, link.gromaKey + id.slice(separator));
	}
	return selection.toString();
}
