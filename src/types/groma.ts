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
