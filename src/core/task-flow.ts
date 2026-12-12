import type { Task } from "../types/index.ts";
import { reachableTaskIds } from "../utils/dependency-graph.ts";
import { getPriorityRank } from "../utils/priority-config.ts";
import { canonicalTaskId } from "../utils/task-id.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import type { TaskListItem } from "./task-detail.ts";

type FlowIdentity =
	| { ambiguous: true; title?: never; status?: never }
	| ({ ambiguous: false } & Pick<Task, "title" | "status">);

export type FlowNode = FlowIdentity &
	Pick<Task, "id" | "priority" | "milestone"> &
	NonNullable<TaskListItem["flow"]> & {
		outsideScope: boolean;
		/** Longest remaining path to this task. Null means no sequence can currently reach it. */
		step: number | null;
		immediateReadyIds: string[];
		downstreamCount: number;
	};

export interface TaskFlow {
	nodes: FlowNode[];
	recommendedId: string | null;
	previewed: string[];
}

function unresolved(node: FlowNode): boolean {
	return node.ambiguous || node.missing.length > 0 || node.archived.length > 0;
}

/** Release a task only when its last prerequisite has a finite step. Cycles stay unresolved. */
function assignSteps(nodes: Map<string, FlowNode>, dependents: Map<string, Set<string>>) {
	const remaining = new Map<string, number>();
	const queue: FlowNode[] = [];
	for (const node of nodes.values()) {
		if (unresolved(node)) continue;
		remaining.set(node.id, node.blockers.length);
		if (!node.blockers.length) queue.push(node);
	}
	for (const node of queue) {
		node.step = node.blockers.reduce((step, id) => Math.max(step, (nodes.get(id)?.step ?? 0) + 1), 0);
		for (const childId of dependents.get(node.id) ?? []) {
			const count = remaining.get(childId);
			const child = nodes.get(childId);
			if (!count || !child) continue;
			remaining.set(childId, count - 1);
			if (count === 1) queue.push(child);
		}
	}
}

/** Build one project's Flow from its complete readiness snapshot and the IDs matching the current filters. */
export function buildTaskFlow(
	tasks: readonly TaskListItem[],
	visible: ReadonlySet<string>,
	priorities?: readonly string[],
	preview: readonly string[] = [],
): TaskFlow {
	const available = new Map<string, FlowNode>();
	const include = new Set<string>();
	for (const { id, title, status, priority, milestone, flow } of sortTasks([...tasks], undefined, priorities)) {
		if (!flow) continue;
		// A contested ID can be shown, but no claimant can supply its title, milestone or edges.
		const key = flow.ambiguous ? canonicalTaskId(id) : id;
		if (visible.has(id)) include.add(key);
		if (flow.ambiguous && !visible.has(id)) continue;
		const record = flow.ambiguous
			? { ambiguous: true as const, started: false, blockers: [], missing: [], archived: [] }
			: { ...flow, ambiguous: false as const, title, status, priority, milestone };
		available.set(key, {
			id: key,
			...record,
			outsideScope: !visible.has(id),
			step: null,
			immediateReadyIds: [],
			downstreamCount: 0,
		});
	}

	// Follow prerequisites out of the filter, never unrelated dependents.
	const nodes = new Map<string, FlowNode>();
	for (const id of include) {
		const node = available.get(id);
		if (!node) continue;
		nodes.set(id, node);
		for (const blocker of node.blockers) include.add(blocker);
	}

	const completed = new Set<string>();
	for (const requested of preview) {
		const key = canonicalTaskId(requested);
		const node = [...nodes.values()].find((item) => canonicalTaskId(item.id) === key);
		if (!node || unresolved(node) || node.blockers.some((id) => !completed.has(id))) {
			throw new Error(`Cannot preview ${requested}. Choose a unique, unblocked task from Now.`);
		}
		nodes.delete(node.id);
		completed.add(node.id);
	}

	const dependents = new Map<string, Set<string>>();
	for (const node of nodes.values()) {
		node.blockers = node.blockers.filter((id) => !completed.has(id));
		for (const id of node.blockers) {
			const children = dependents.get(id) ?? new Set<string>();
			children.add(node.id);
			dependents.set(id, children);
		}
	}
	assignSteps(nodes, dependents);
	const ordered = [...available.values()].filter((node) => nodes.has(node.id));
	for (const node of ordered) {
		node.downstreamCount = reachableTaskIds(node.id, dependents).size;
		const [only] = node.blockers;
		if (only && node.blockers.length === 1 && !node.started && node.step !== null) {
			nodes.get(only)?.immediateReadyIds.push(node.id);
		}
	}
	const rank = (node: FlowNode) => getPriorityRank(node.priority, priorities);
	const ready = ordered.filter((node) => node.step === 0 && !node.started);
	ready.sort(
		(a, b) =>
			rank(b) - rank(a) ||
			b.immediateReadyIds.length - a.immediateReadyIds.length ||
			b.downstreamCount - a.downstreamCount,
	);
	ordered.sort((a, b) => (a.step ?? Number.POSITIVE_INFINITY) - (b.step ?? Number.POSITIVE_INFINITY));
	return { nodes: ordered, recommendedId: ready[0]?.id ?? null, previewed: [...completed] };
}
