import { useEffect, useMemo, useState } from "react";
import type { Task, TaskRecordState } from "../../types";
import { createTaskSearchIndex } from "../../utils/task-search";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";

/** Published pages hold full records. Live pages ask the server to match the body and keep the original cards and readiness. */
export function useTaskTextSearch(tasks: Task[], text: string, state: TaskRecordState, refreshVersion: number) {
	const { apiClient } = useBrowserAccess();
	const query = text.trim();
	const live = Boolean(query) && tasks.some((task) => task.rowSummary);
	const [result, setResult] = useState<{ query: string; state: TaskRecordState; ids?: string[]; error?: Error }>();
	// A body edit can leave every visible field unchanged, so the refresh itself invalidates a search.
	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshVersion includes body-only edits.
	useEffect(() => {
		setResult(undefined);
		if (!live) return;
		let current = true;
		void apiClient.fetchTasks({ search: query, state, crossBranch: state === "active" }).then(
			(rows) => {
				if (current) setResult({ query, state, ids: rows.map((row) => row.id) });
			},
			(error) => {
				if (current) setResult({ query, state, error });
			},
		);
		return () => {
			current = false;
		};
	}, [live, apiClient, query, state, refreshVersion]);
	return useMemo(() => {
		if (!query) return { matches: tasks };
		if (!live) return { matches: createTaskSearchIndex(tasks).search({ query }) };
		if (result?.query !== query || result.state !== state) return { matches: [], loading: true };
		const byId = new Map(tasks.map((task) => [task.id, task]));
		return { matches: (result.ids ?? []).flatMap((id) => byId.get(id) ?? []), error: result.error };
	}, [tasks, query, live, result, state]);
}
