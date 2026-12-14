import type { Task } from "../types/index.ts";

export const TASK_LIST_PARAMS = { taskFields: "parsed" } as const;

export function requestsParsedTasks(query: URLSearchParams): boolean {
	return query.get("taskFields") === TASK_LIST_PARAMS.taskFields;
}

/** List reads and board updates use the same parsed fields. Leave the source Markdown on the stored task. */
export function browserTaskRow<T extends Task>({ rawContent: _rawContent, ...row }: T) {
	return row;
}
