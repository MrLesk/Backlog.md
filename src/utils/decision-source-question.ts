import type { Decision, DecisionSourceQuestion, TaskQuestion } from "../types/index.ts";
import { projectReference, splitProjectReference } from "./record-reference.ts";
import { isValidTaskId, taskIdsEqual } from "./task-id.ts";

/** A promoted decision already records its source project. A later move may put the answer in a third project. */
export function questionOwner(decision: Pick<Decision, "sourceProject" | "sourceQuestion">): string | undefined {
	return decision.sourceQuestion?.projectId ?? decision.sourceProject;
}

export function formatSourceQuestion(source: DecisionSourceQuestion): string {
	return `${projectReference(source.projectId, source.taskId)}#q${source.index}`;
}

export function parseSourceQuestion(value: unknown): DecisionSourceQuestion | undefined {
	if (typeof value !== "string") return undefined;
	const match = /^([^#]+)#q([1-9]\d*)$/.exec(value);
	if (!match?.[1]) return undefined;
	const { project, id } = splitProjectReference(match[1]);
	if (!isValidTaskId(id)) return undefined;
	const index = Number(match[2]);
	return Number.isSafeInteger(index) ? { ...(project && { projectId: project }), taskId: id, index } : undefined;
}

export function sameSourceQuestion(
	source: DecisionSourceQuestion | undefined,
	target: DecisionSourceQuestion,
): boolean {
	return source !== undefined && source.index === target.index && taskIdsEqual(source.taskId, target.taskId);
}

/** Untagged links written before promotion IDs remain readable within their original project. */
export function decisionMatchesAnswer(
	decision: Decision | null | undefined,
	taskId: string,
	question: TaskQuestion,
): boolean {
	return (
		decision?.promotionId === question.promotionId &&
		sameSourceQuestion(decision?.sourceQuestion, { taskId, index: question.index })
	);
}
