import type { FlowNode } from "../../core/task-flow.ts";
import { reachableTaskIds } from "../../utils/dependency-graph.ts";

export const CARD_WIDTH = 194;
export const CARD_HEIGHT = 84;
const GAP = 40;
const COLUMN = CARD_WIDTH + GAP;
const ROW = CARD_HEIGHT + 14;
const HEADER = 36;

interface Position {
	x: number;
	y: number;
}

// A dependency can skip a whole step. Keep its long segment horizontal, in a free row between columns.
function connector(start: Position, end: Position, positions: Map<string, Position>, bottom: number) {
	const x = start.x + CARD_WIDTH;
	const y = start.y + CARD_HEIGHT / 2;
	const dest = end.y + CARD_HEIGHT / 2;
	const bend = end.x - GAP;
	let line = `M${x},${y}`;
	if (x < bend) {
		const crossesCard = [...positions.values()].some(
			(p) => p.x > start.x && p.x < end.x && y >= p.y && y <= p.y + CARD_HEIGHT,
		);
		line += crossesCard ? ` h16 V${bottom - 7} H${bend}` : ` H${bend}`;
		if (crossesCard) return `${line} h16 V${dest} H${end.x - 3}`;
	}
	return `${line} C${bend + 24},${y} ${end.x - 24},${dest} ${end.x - 3},${dest}`;
}

/** Keep unrelated chains in separate rows. A fork needs enough rows to display its children side by side. */
export function layoutFlow(nodes: FlowNode[], recommendedId: string | null) {
	const columns = new Map<number, FlowNode[]>();
	const positions = new Map<string, Position>();
	const links: { from: string; to: string; line: string; x: number; y: number }[] = [];
	const parents = new Map(nodes.map((node) => [node.id, node.blockers]));
	const children = new Map<string, string[]>();
	const rows = new Map<string, number>();
	for (const node of nodes.toReversed()) {
		for (const id of node.blockers) {
			const list = children.get(id) ?? [];
			list.push(node.id);
			children.set(id, list);
			if (node.step !== null && node.blockers.length === 1) {
				rows.set(id, (rows.get(id) ?? 0) + (rows.get(node.id) ?? 1));
			}
		}
	}

	const independent: Extract<FlowNode, { ambiguous: false }>[] = [];
	const stalled: FlowNode[] = [];
	const connected = new Map<string, FlowNode>();
	const recommendedFirst = [...nodes].sort((a, b) => Number(b.id === recommendedId) - Number(a.id === recommendedId));
	for (const node of recommendedFirst) {
		if (node.ambiguous || node.step === null) stalled.push(node);
		else if (node.blockers.length || children.has(node.id)) connected.set(node.id, node);
		else independent.push(node);
	}

	let height = HEADER;
	for (const first of connected.values()) {
		const chain: FlowNode[] = [];
		const ids = new Set([first.id]);
		for (const id of ids) {
			const node = connected.get(id);
			if (!node) continue;
			connected.delete(id);
			chain.push(node);
			for (const parent of node.blockers) ids.add(parent);
			for (const child of children.get(id) ?? []) ids.add(child);
		}
		const top = height;
		const nextRow = new Map<number, number>();
		chain.sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
		for (const node of chain) {
			const step = node.step ?? 0;
			const span = rows.get(node.id) ?? 1;
			const parentY = node.blockers.map((id) => positions.get(id)?.y ?? top);
			const offset = ((span - 1) * ROW) / 2;
			const center = parentY.length ? (Math.min(...parentY) + Math.max(...parentY)) / 2 : top;
			const [parent] = node.blockers;
			const firstRow =
				parent && parentY.length === 1 ? center - (((rows.get(parent) ?? 1) - 1) * ROW) / 2 : center - offset;
			const y = Math.max(nextRow.get(step) ?? top, firstRow) + offset;
			positions.set(node.id, { x: step * COLUMN, y });
			nextRow.set(step, y + offset + ROW);
			height = Math.max(height, y + offset + ROW);
			const column = columns.get(step) ?? [];
			column.push(node);
			columns.set(step, column);
		}
		for (const node of chain) {
			const end = positions.get(node.id);
			if (!end) continue;
			for (const from of node.blockers) {
				const start = positions.get(from);
				if (!start) continue;
				const line = connector(start, end, positions, height);
				links.push({ from, to: node.id, line, x: end.x - 3, y: end.y + CARD_HEIGHT / 2 });
			}
		}
	}

	// Walk each direction independently so selecting a task doesn't also highlight its siblings.
	function selectedPath(id: string) {
		return new Set([id, ...reachableTaskIds(id, parents), ...reachableTaskIds(id, children)]);
	}
	return { columns, positions, links, independent, stalled, width: columns.size * COLUMN - GAP, height, selectedPath };
}
