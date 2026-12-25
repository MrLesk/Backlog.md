import React, { createContext, useContext, useMemo } from "react";
import type { Decision, Document, Task } from "../../types";
import {
	buildDecisionIdIndex,
	buildDocumentIdIndex,
	buildTaskIdIndex,
	type RecordLinkIndices,
	type TaskIdIndex,
} from "../utils/task-id-links";

const EMPTY_RECORD_INDICES: RecordLinkIndices = {
	tasks: new Map(),
	docs: new Map(),
	decisions: new Map(),
};

const RecordLinkIndexContext = createContext<RecordLinkIndices>(EMPTY_RECORD_INDICES);

/** Known task IDs, used to auto-link task references in rendered markdown. */
export const useTaskIdIndex = (): TaskIdIndex => useContext(RecordLinkIndexContext).tasks;

/** Known task, document, and decision IDs, used to auto-link record references in rendered markdown. */
export const useRecordLinkIndices = (): RecordLinkIndices => useContext(RecordLinkIndexContext);

interface TaskIdIndexProviderProps {
	tasks: Task[];
	docs?: readonly Document[];
	decisions?: readonly Decision[];
	children: React.ReactNode;
}

export const TaskIdIndexProvider: React.FC<TaskIdIndexProviderProps> = ({
	tasks,
	docs = [],
	decisions = [],
	children,
}) => {
	const indices = useMemo<RecordLinkIndices>(() => {
		const docIndex = buildDocumentIdIndex(docs);
		const decisionIndex = buildDecisionIdIndex(decisions);
		return {
			tasks: buildTaskIdIndex(tasks),
			docs: docIndex.index,
			decisions: decisionIndex.index,
			ambiguousDocKeys: docIndex.ambiguousKeys,
			ambiguousDecisionKeys: decisionIndex.ambiguousKeys,
		};
	}, [tasks, docs, decisions]);

	return <RecordLinkIndexContext.Provider value={indices}>{children}</RecordLinkIndexContext.Provider>;
};
