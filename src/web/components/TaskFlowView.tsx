import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from "react";
import type { TaskListItem } from "../../core/task-detail.ts";
import { buildTaskFlow, type FlowNode } from "../../core/task-flow.ts";
import type { Task } from "../../types";
import { useI18n } from "../contexts/I18nContext";
import { CARD_HEIGHT, CARD_WIDTH, layoutFlow } from "../lib/flow-layout";
import { taskLinkLabel } from "../lib/task-links";
import AcceptanceCriteriaProgress from "./AcceptanceCriteriaProgress";
import OpenQuestionsMark from "./OpenQuestionsMark";
import PriorityBars from "./PriorityBars";
import TaskLink from "./TaskLink";
import { Button } from "./ui";

interface FlowProps {
	tasks: Task[];
	visibleTasks: Task[];
	priorities?: string[];
	project?: string;
	filter?: ReactNode;
}

export default function TaskFlowView({ tasks, visibleTasks, priorities, project, filter }: FlowProps) {
	const { t, tPlural } = useI18n();
	const items = useMemo(() => tasks.filter((task): task is TaskListItem => "flow" in task && Boolean(task.flow)), [tasks]);
	const tasksById = useMemo(() => {
		const unambiguous = items.filter((task) => !task.flow?.ambiguous);
		return new Map(unambiguous.map((task) => [task.id, task]));
	}, [items]);
	const visible = useMemo(() => new Set(visibleTasks.map((task) => task.id)), [visibleTasks]);
	const { nodes, recommendedId } = useMemo(() => buildTaskFlow(items, visible, priorities), [items, visible, priorities]);
	const [selectedId, setSelectedId] = useState<string>();
	const cards = useRef(new Map<string, HTMLButtonElement>());
	const graph = useMemo(() => layoutFlow(nodes, recommendedId), [nodes, recommendedId]);
	// In All tasks, independent rows open their task directly. Only cards drive the path and detail panel.
	const compact = project !== undefined && graph.independent.length > 0;
	const cardNodes = compact ? nodes.filter((node) => node.step === null || graph.positions.has(node.id)) : nodes;
	const selected = cardNodes.find((node) => node.id === selectedId)
		?? cardNodes.find((node) => node.id === recommendedId)
		?? cardNodes[0];
	const selectedTask = selected && tasksById.get(selected.id);
	const path = useMemo(() => selected ? graph.selectedPath(selected.id) : new Set<string>(), [graph, selected]);
	const ready = nodes.filter((node) => node.step === 0 && !node.started).length;
	const active = nodes.filter((node) => node.step === 0 && node.started).length;

	function indicators(node: FlowNode, density: "card" | "list") {
		const task = tasksById.get(node.id);
		if (!task) return null;
		return (
			<>
				{task.priority && <PriorityBars priority={task.priority} priorities={priorities} />}
				<AcceptanceCriteriaProgress task={task} density={density} />
			</>
		);
	}

	const rows = compact && (
		<ul className="divide-y divide-line-soft bg-surface">
			{graph.independent.map((node) => (
				<li key={node.id}>
					<TaskLink task={node} overviewProject={project}
						className="flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-2 text-[13px] hover:bg-hover focus-ring">
						<span className="flow-dot" data-status={node.started ? "active" : "ready"} />
						<span className="max-w-1/3 truncate font-mono text-xs text-ink-2">{node.id}</span>
						<span className="order-last min-w-0 basis-full font-medium text-ink [overflow-wrap:anywhere] @lg:order-none @lg:basis-0 @lg:grow">{node.title}</span>
						{ready > 1 && node.id === recommendedId && <span className="text-xs text-accent-text">{t("flow.suggested")}</span>}
						{indicators(node, "list")}
						<span className="ml-auto max-w-1/3 truncate text-xs text-ink-2">{node.started ? node.status : t("tasks.ready")}</span>
					</TaskLink>
				</li>
			))}
		</ul>
	);
	if (compact && !cardNodes.length) return rows;

	function show(id: string) {
		setSelectedId(id);
		const card = cards.current.get(id);
		card?.focus({ preventScroll: true });
		card?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
	}

	function card(node: FlowNode) {
		const position = graph.positions.get(node.id);
		const state = node.step !== 0 ? "waiting" : node.started ? "active" : "ready";
		const label = state === "active" ? node.status : t(state === "ready" ? "tasks.ready" : "flow.waiting");
		return (
			<button
				type="button"
				key={node.id}
				ref={(element) => {
					if (element) cards.current.set(node.id, element);
					else cards.current.delete(node.id);
				}}
				className="flow-card focus-ring"
				data-status={state}
				data-path={path.has(node.id)}
				aria-pressed={selected?.id === node.id}
				title={node.title}
				onClick={() => setSelectedId(node.id)}
				style={position && { left: position.x, top: position.y }}
			>
				<span className="flex items-center gap-1.5 text-[11px] text-ink-2">
					<span className="flow-dot" data-status={state} />
					<span className="mr-auto font-mono truncate">{node.id}</span>
					<span className="sr-only">{label}</span>
					{indicators(node, "card")}
				</span>
				<span className="line-clamp-2 break-words">{node.title ?? t("flow.ambiguous")}</span>
				{node.outsideScope && <span className="flow-outside truncate text-[11px] text-you">{t("flow.outside")}</span>}
				{node.blockers.length > 0 && (
					<span className="flow-needs text-xs text-ink-3">{t("taskDetails.blockedBy", { ids: node.blockers.join(", ") })}</span>
				)}
			</button>
		);
	}

	const columnName = (step: number) => step === 0 ? t("flow.now") : tPlural(step, "flow.step", "flow.steps", { count: step });
	function group(label: string, items: FlowNode[]) {
		return (
			<section key={label}>
				<h3 className="flex h-8 items-center gap-2 text-xs font-medium text-ink-2">
					{label} <span className="rounded-chip bg-surface-2 px-1.5 font-mono text-ink-3">{items.length}</span>
				</h3>
				<div className="flow-cards">{items.map(card)}</div>
			</section>
		);
	}

	const blocker = selected?.blockers[0];
	const showReason = (node: FlowNode) => {
		const reasons = [];
		if (node.id === recommendedId) reasons.push(t("flow.suggested"));
		if (node.ambiguous) reasons.push(t("flow.ambiguous"));
		if (node.missing.length) reasons.push(tPlural(node.missing.length, "taskDetails.unknownDependencyOne", "taskDetails.unknownDependencyOther", { ids: node.missing.join(", ") }));
		if (node.archived.length) reasons.push(t("flow.archived", { ids: node.archived.join(", ") }));
		if (node.step === null && !reasons.length) reasons.push(t("flow.stalled"));
		if (node.blockers.length) reasons.push(t("taskDetails.blockedBy", { ids: node.blockers.join(", ") }));
		if (node.immediateReadyIds.length) reasons.push(t("flow.unlocks", { ids: node.immediateReadyIds.join(", ") }));
		else if (node.downstreamCount) reasons.push(t("stats.downstreamHeld", { count: node.downstreamCount }));
		return reasons.join(" · ") || node.status;
	};

	return (
		<div className="task-flow flex grow flex-col">
			<div className="panel-gutter flex flex-wrap items-center gap-3 border-b border-line-soft py-2.5">
				{filter}
				<div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-ink-2" aria-live="polite">
					<span><i className="flow-dot" data-status="ready" /> {ready} {t("tasks.ready")}</span>
					<span><i className="flow-dot" data-status="active" /> {active} {t("stats.inProgress")}</span>
					<span><i className="flow-dot" /> {nodes.length - ready - active} {t("flow.waiting")}</span>
				</div>
			</div>
			<div className="panel-gutter flex grow flex-col gap-3 pb-5 pt-2">
				{graph.columns.size > 0 && (
					<div className="flow-scroll">
						<div className="flow-map" style={{
							"--width": graph.width + "px", "--height": graph.height + "px",
							"--card-width": CARD_WIDTH + "px", "--card-height": CARD_HEIGHT + "px",
						} as CSSProperties}>
							<svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
								{graph.links.map(({ from, to, line, x, y }) => {
									const focused = path.has(from) && path.has(to);
									return (
										<g key={from + "/" + to} className={focused ? "text-accent-strong" : "text-ink-3/60"}>
											<path d={line} stroke="currentColor" strokeWidth={focused ? 2 : 1.25} fill="none" />
											<circle cx={x} cy={y} r="2.5" fill="currentColor" />
										</g>
									);
								})}
							</svg>
							{[...graph.columns].map(([step, items]) => group(columnName(step), items))}
						</div>
					</div>
				)}
				{!compact && graph.independent.length > 0 && group(t(graph.columns.size ? "flow.independent" : "flow.now"), graph.independent)}
				{graph.stalled.length > 0 && group(t("flow.unresolved"), graph.stalled)}
				{!nodes.length && (
					<p className="py-6 text-sm text-ink-2">{t(visibleTasks.length ? "flow.empty" : "tasks.noTasksMatch")}</p>
				)}
			</div>
			{selected && (
				<div className="flow-detail panel-gutter sticky bottom-0 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-surface py-3">
					<div className="min-w-0 flex-1 text-[13px]" aria-live="polite">
						{selected.ambiguous ? selected.id : (
							<TaskLink task={selected} overviewProject={project} aria-label={taskLinkLabel(selected, t)}
								className="font-medium hover:text-accent-text hover:underline focus-ring">
								{selected.id} · {selected.title} ↗
							</TaskLink>
						)}
						<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
							<span>{showReason(selected)}</span>
							{selectedTask && selectedTask.assignee.length > 0 && (
								<span>{t("tasks.assigneeChipValue", { value: selectedTask.assignee.join(", ") })}</span>
							)}
							{selectedTask && <OpenQuestionsMark task={selectedTask} />}
						</div>
					</div>
					{blocker && <Button onClick={() => show(blocker)}>{t("flow.showBlocker")}</Button>}
				</div>
			)}
			{compact && (
				<section className="border-t border-line">
					<h3 className="px-3.5 py-2 text-xs font-medium text-ink-2">{t("flow.independent")}</h3>
					{rows}
				</section>
			)}
		</div>
	);
}
