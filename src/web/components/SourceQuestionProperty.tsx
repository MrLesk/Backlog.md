import { useEffect, useState } from "react";
import type { DecisionSourceQuestion, Task } from "../../types";
import { decisionIdsEqual } from "../../utils/decision-id";
import { formatSourceQuestion } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import TaskLink from "./TaskLink";

export default function SourceQuestionProperty({ source, decisionId }: { source: DecisionSourceQuestion; decisionId: string }) {
	const { apiClient, canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const [task, setTask] = useState<Task | null>();
	useEffect(() => {
		let current = true;
		apiClient.fetchTask(source.taskId).then(
			(record) => { if (current) setTask(record); },
			() => { if (current) setTask(null); },
		);
		return () => { current = false; };
	}, [apiClient, source.taskId]);
	const promotedId = task?.questions?.find(question => question.index === source.index)?.decisionId;
	const available = task && promotedId && decisionIdsEqual(promotedId, decisionId);
	if (task === undefined || (!available && !canWrite)) return null;
	const label = formatSourceQuestion(source);
	return (
		<>
			<dt>{t("decisions.sourceQuestion")}</dt>
			<dd>
				{available ? (
					<TaskLink task={task} questionIndex={source.index} className="rounded text-accent-text underline-offset-2 hover:underline focus-ring">
						{label}
					</TaskLink>
				) : t("decisions.unavailableSuffix", { label })}
			</dd>
		</>
	);
}
