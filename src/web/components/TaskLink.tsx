import { type ComponentProps, type MouseEvent, useCallback } from "react";
import { useHref, useLinkClickHandler, useNavigate } from "react-router-dom";
import type { Task } from "../../types";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext.tsx";
import { useOverviewTaskProject } from "../contexts/WorkspaceContext";
import { buildOpenPanelNavigation } from "../lib/record-panel";
import { pageBeneath, readTaskRouteState, taskLinkTarget } from "../lib/task-links.ts";

type TaskLinkProps = Omit<ComponentProps<"a">, "href"> & {
	task: Pick<Task, "id" | "title">;
	overviewProject?: string;
	questionIndex?: number;
};

/**
 * A link to a task, built by taskLinkTarget. It is a real link: a plain click opens the task in the app, and
 * Ctrl/Cmd-click, middle-click and the context menu open it in a new tab.
 */
export default function TaskLink({ task, overviewProject, questionIndex, onClick, target, ...linkProps }: TaskLinkProps) {
	const editorProject = useOverviewTaskProject();
	const { href, to, state, replace } = taskLinkTarget(task, useAddressBarLocation(), overviewProject ?? editorProject, questionIndex);
	const openTask = useOpenTask();
	const openInApp = useLinkClickHandler(to, { state, replace, target });
	return (
		<a
			{...linkProps}
			href={useHref(href)}
			target={target}
			onClick={(event) => {
				onClick?.(event);
				if (event.defaultPrevented) return;
				const body = event.currentTarget.closest<HTMLElement>("[data-panel-scroll-body]");
				if (body && (!target || target === "_self") && event.button === 0 &&
					!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
					event.preventDefault();
					openTask(task, body.scrollTop);
					return;
				}
				openInApp(event);
			}}
		/>
	);
}

/**
 * Whether a click on a row or a card opens its task. A row or a card opens its task on a plain click anywhere outside
 * the links inside it, as a shortcut for the mouse: a click on a link belongs to that link alone. A click with Ctrl,
 * Cmd, Shift or Alt is left to the browser, which opens a link in a new tab, and to the Board, which selects cards with
 * it.
 */
export function isTaskOpeningClick(event: MouseEvent): boolean {
	const isOnLink = Boolean((event.target as Element | null)?.closest?.("a"));
	return !isOnLink && !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
}

/**
 * Opens a task where its TaskLink would go. For the mouse shortcuts that are not links themselves, such as a click
 * elsewhere on a row or a card, and for links of older versions that name a task in the query.
 */
export function useOpenTask() {
	const location = useAddressBarLocation();
	const overviewProject = useOverviewTaskProject();
	const navigate = useNavigate();
	return useCallback(
		(task: Pick<Task, "id" | "title">, panelScrollTop?: number) => {
			const target = panelScrollTop === undefined
				? taskLinkTarget(task, location, overviewProject)
				: buildOpenPanelNavigation(location, { kind: "task", id: task.id }, panelScrollTop);
			navigate(target.to, { state: target.state, replace: target.replace });
		},
		[location, navigate, overviewProject],
	);
}

/** Return to the entry that opened the task, or replace a shared task address with its originating view. */
export function useCloseTaskRoute(overviewProject?: string) {
	const location = useAddressBarLocation();
	const navigate = useNavigate();
	return () => {
		const state = readTaskRouteState(location.state);
		if (state.background && !state.replaceOnClose) navigate(-1);
		else navigate(pageBeneath(location, overviewProject), { replace: true });
	};
}
