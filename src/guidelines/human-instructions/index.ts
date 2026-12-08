import authoring from "./authoring.md" with { type: "text" };
import overview from "./overview.md" with { type: "text" };

export const HUMAN_GUIDE_KEYS = ["overview", "authoring"] as const;
export type HumanGuideKey = (typeof HUMAN_GUIDE_KEYS)[number];

export interface HumanGuideDefinition {
	key: HumanGuideKey;
	title: string;
	description: string;
	markdown: string;
}

export const HUMAN_GUIDES: HumanGuideDefinition[] = [
	{
		key: "overview",
		title: "Backlog.md Overview",
		description: "How Backlog.md works, its core loop, and main commands",
		markdown: overview.trim(),
	},
	{
		key: "authoring",
		title: "Backlog.md Authoring Guide",
		description: "Authoring tasks, checklists, questions, docs, decisions, milestones, and workspaces",
		markdown: authoring.trim(),
	},
];

export function getHumanGuideByKey(key: HumanGuideKey): HumanGuideDefinition | undefined {
	return HUMAN_GUIDES.find((guide) => guide.key === key);
}
