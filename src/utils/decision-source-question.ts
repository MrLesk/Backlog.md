import type { DecisionSourceQuestion } from "../types/index.ts";
import { isValidTaskId, taskIdsEqual } from "./task-id.ts";

export function formatSourceQuestion(source: DecisionSourceQuestion): string {
	return `${source.taskId}#q${source.index}`;
}

export function parseSourceQuestion(value: unknown): DecisionSourceQuestion | undefined {
	if (typeof value !== "string") return undefined;
	const match = /^([^#]+)#q([1-9]\d*)$/.exec(value);
	if (!match?.[1] || !isValidTaskId(match[1])) return undefined;
	const index = Number(match[2]);
	return Number.isSafeInteger(index) ? { taskId: match[1], index } : undefined;
}

export function sameSourceQuestion(
	source: DecisionSourceQuestion | undefined,
	target: DecisionSourceQuestion,
): boolean {
	return source !== undefined && source.index === target.index && taskIdsEqual(source.taskId, target.taskId);
}
