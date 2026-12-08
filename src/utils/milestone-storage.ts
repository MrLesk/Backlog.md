import { type MilestoneRef, resolveMilestoneId } from "../core/milestone-lifecycle.ts";

export function resolveMilestoneInputForStorage(
	milestone: string,
	activeMilestones: MilestoneRef[],
	archivedMilestones: MilestoneRef[] = [],
): string {
	return resolveMilestoneId(milestone, activeMilestones, archivedMilestones);
}
