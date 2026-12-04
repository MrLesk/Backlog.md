import { useEffect, useState } from "react";
import { formatDependencyCleanupMessage } from "../../utils/dependency-graph";
import { SuccessToast } from "../components/SuccessToast";

export type ReportDependencyCleanup = (taskId: string, cleanedTaskIds: string[]) => void;

/** The originating page keeps the result visible after the demoted task closes. */
export function useDependencyCleanupNotice() {
	const [notice, setNotice] = useState<{ message: string } | null>(null);
	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), 4000);
		return () => clearTimeout(timer);
	}, [notice]);

	const onDependencyCleanup: ReportDependencyCleanup = (taskId, cleanedTaskIds = []) => {
		const message = formatDependencyCleanupMessage(taskId, cleanedTaskIds);
		if (message) setNotice({ message });
	};
	return {
		onDependencyCleanup,
		toast: notice && <SuccessToast message={notice.message} onDismiss={() => setNotice(null)} />,
	};
}
