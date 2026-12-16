export {
	buildMilestoneBuckets,
	buildMilestoneSummary,
	collectArchivedMilestoneKeys,
	collectMilestoneIds,
	findMilestoneAliasConflict,
	getMilestoneLabel,
	listsNoMilestoneBucket,
	type MilestoneCapabilities,
	milestoneKey,
	normalizeMilestoneName,
	resolveMilestoneCapabilities,
	resolveMilestoneId,
	resolveMilestoneLabel,
	summarizeMilestoneTasks,
	validateMilestoneName,
} from "../../core/milestone-lifecycle.ts";

export type { MilestoneBucket, MilestoneSummary } from "../../types/index.ts";
