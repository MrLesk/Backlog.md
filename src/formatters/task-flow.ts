import type { FlowNode, TaskFlow } from "../core/task-flow.ts";

export function flowStepLabel(step: number | null): string {
	if (step === null) return "Unresolved";
	if (step === 0) return "Now";
	return step === 1 ? "1 step away" : `${step} steps away`;
}

export function flowTaskSummary(node: FlowNode): string {
	if (node.ambiguous) return "Ambiguous ID";
	const parts = [node.started ? node.status : node.step === 0 ? "Ready" : "Waiting"];
	if (node.outsideScope) parts.push("Outside filter");
	if (node.blockers.length) parts.push(`Needs ${node.blockers.join(", ")}`);
	if (node.missing.length) parts.push(`Unknown or ambiguous ${node.missing.join(", ")}`);
	if (node.archived.length) parts.push(`Archived unfinished ${node.archived.join(", ")}`);
	if (node.step === null && !node.missing.length && !node.archived.length)
		parts.push("Cycle or unresolved prerequisite");
	if (node.immediateReadyIds.length) parts.push(`Unlocks ${node.immediateReadyIds.join(", ")}`);
	if (node.downstreamCount) parts.push(`${node.downstreamCount} downstream`);
	return parts.join(" · ");
}

export function formatFlow(flow: TaskFlow) {
	const lines: string[] = [];
	if (flow.previewed.length) lines.push(`Preview only · ${flow.previewed.join(" → ")}`);
	if (flow.recommendedId) lines.push(`Recommended next · ${flow.recommendedId}`);
	if (!flow.nodes.length) lines.push("No open tasks.");
	let lastStep: number | null | undefined;
	for (const node of flow.nodes) {
		if (node.step !== lastStep) lines.push("", flowStepLabel(node.step));
		lastStep = node.step;
		const label = node.ambiguous ? node.id : `${node.id}  ${node.title}`;
		lines.push(`  ${label}  ·  ${flowTaskSummary(node)}`);
	}
	return lines.join("\n").trim();
}
