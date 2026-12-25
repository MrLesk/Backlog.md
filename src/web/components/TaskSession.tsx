import { type ComponentProps, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Task } from "../../types";
import { isValidTaskId } from "../../utils/task-id";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useOverviewTaskProject } from "../contexts/WorkspaceContext";
import { ApiError, readMovedFailureState } from "../lib/api";
import { buildCloseOverlayPanelNavigation } from "../lib/record-panel";
import {
	isQuestionFragment,
	pageBeneath,
	readTaskRouteState,
	taskLinkTarget,
	taskPanelAddress,
	type TaskPresentation,
	viewedFileOf,
} from "../lib/task-links";
import TaskDetails from "./TaskDetails";
import { useCloseTaskRoute } from "./TaskLink";
import TaskPageLayout from "./TaskPageLayout";

type Props = Omit<ComponentProps<typeof TaskDetails>, "onClose" | "task" | "onTaskUpdated"> & {
	taskId: string;
	presentation: TaskPresentation;
	dataVersion: number;
	onUpdated: () => void;
};

/** Keyed by the requested task ID. A new task gets a new reader, changing layout keeps the same editor. */
export default function TaskSession({ taskId, presentation, sourceTaskId, active = true, dataVersion, onUpdated, ...props }: Props) {
	const { apiClient, canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const location = useAddressBarLocation();
	const overviewProject = useOverviewTaskProject();
	const navigate = useNavigate();
	const closeRoute = useCloseTaskRoute(overviewProject);
	const state = readTaskRouteState(location.state);
	const [task, setTask] = useState<ComponentProps<typeof TaskDetails>["task"]>();
	const read = useRef<{ version: number; promise: ReturnType<typeof apiClient.fetchTask> } | null>(null);
	// A covered page stays mounted. Finishing an earlier action must never close the new panel.
	const isActive = useRef(active);
	useLayoutEffect(() => {
		isActive.current = active;
		return () => { isActive.current = false; };
	}, [active]);

	function close() {
		if (!isActive.current) return;
		if (!sourceTaskId) return closeRoute();
		if (state.returnToTask) return navigate(-1);
		const target = buildCloseOverlayPanelNavigation(state.panelAddress ?? location);
		navigate(target.to, { replace: true, state: target.state });
	}

	// A later failed refresh leaves the last successful read visible.
	const reportFailure = useEffectEvent((error?: unknown) => {
		if (task) return;
		const status = error instanceof ApiError ? error.status : undefined;
		const message = !isValidTaskId(taskId) || status === 400 ? t("app.invalidTaskId", { taskId })
			: status === 409 ? t("app.ambiguousTaskId", { taskId })
			: status === 404 ? t("app.taskNotFound", { taskId })
			: t("app.taskOpenFailed", { taskId });
		const target = sourceTaskId
			? buildCloseOverlayPanelNavigation(state.panelAddress ?? location).to
			: pageBeneath(location, overviewProject);
		navigate(target, { replace: true, state: { taskRouteError: message } });
	});

	useEffect(() => {
		if (!isValidTaskId(taskId)) {
			reportFailure();
			return;
		}
		// Replaying the effect for the same version shares the in-flight request.
		if (read.current?.version !== dataVersion) {
			read.current = { version: dataVersion, promise: apiClient.fetchTask(taskId) };
		}
		const request = read.current;
		let current = true;
		void request.promise.then(
			(detail) => { if (current && read.current === request) setTask(detail); },
			(error) => { if (current && read.current === request) reportFailure(error); },
		);
		return () => { current = false; };
	}, [apiClient, taskId, dataVersion]);

	/** `updated` is the save response, the same task detail that `fetchTask` reads. */
	function acknowledge(updated: Task) {
		// Invalidate outstanding reads before publishing the acknowledged revision.
		read.current = null;
		setTask(updated);
		onUpdated();
	}

	async function archive(id: string) {
		try {
			await apiClient.archiveTask(id);
		} catch (error) {
			if (!readMovedFailureState(error, "archiveState")) throw error;
			window.alert(t("app.archiveCommitFailed"));
		}
		close();
		await props.onSaved?.();
	}

	function togglePresentation() {
		const { pathname, search, hash } = location;
		const fragment = viewedFileOf(location) || isQuestionFragment(hash) ? hash : "";
		const background = pageBeneath(location, overviewProject);
		if (presentation === "panel") {
			const target = taskLinkTarget({ id: taskId, title: task?.title ?? "" }, location, overviewProject);
			navigate(target.href + fragment, {
				replace: true,
				state: {
					...state,
					background,
					replaceOnClose: state.replaceOnClose ?? !state.background,
					...(overviewProject ? { fromOverview: true } : {}),
					panelAddress: sourceTaskId ? { pathname, search } : undefined,
				},
			});
		} else {
			const panel = state.panelAddress ?? taskPanelAddress(background, taskId, overviewProject);
			navigate({ ...panel, hash: fragment || panel.hash || "" }, {
				replace: true,
				state: { ...state, panelAddress: undefined },
			});
		}
	}

	const layout = { presentation, sourceTaskId, onClose: close, onTogglePresentation: togglePresentation };
	if (!task) return <TaskPageLayout taskId={taskId} {...layout} />;
	return (
		<TaskDetails
			{...props}
			{...layout}
			active={active}
			task={task}
			onTaskUpdated={acknowledge}
			onArchive={canWrite ? () => archive(task.id) : undefined}
		/>
	);
}
