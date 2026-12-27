import { stripDecisionSectionMarkers } from "../markdown/structured-sections.ts";
import type { Decision, DecisionDetail, RecordBacklinks } from "../types/index.ts";
import { formatSourceQuestion, questionOwner } from "../utils/decision-source-question.ts";
import { formatUtcDateForPlainText } from "../utils/utc-date-display.ts";

function formatReferencedByLine(referencedBy: RecordBacklinks): string | null {
	const items = [
		...referencedBy.tasks.map((task) => task.id),
		...referencedBy.documents.map((doc) => doc.id),
		...referencedBy.decisions.map((decision) => decision.id),
	];
	return items.length > 0 ? `Referenced by: ${items.join(", ")}` : null;
}

/**
 * Human-readable decision metadata followed by its full Markdown body. `showRevision` is for the view command: its
 * reader can pass the revision to an edit. The terminal UI does not need it.
 */
export function formatDecisionPlainText(
	input: Decision | DecisionDetail,
	options: { showRevision?: boolean } = {},
): string {
	const isDetail = "capabilities" in input && "decision" in input;
	const decision = isDetail ? input.decision : input;
	const lines = [
		`${decision.id} - ${decision.title}`,
		...(decision.archived ? ["Archived — read-only. Restore before editing."] : []),
		`Date: ${formatUtcDateForPlainText(decision.date)}`,
		`Status: ${decision.status}`,
		...(options.showRevision ? [`Revision: ${decision.revision}`] : []),
	];
	if (decision.sourceQuestion) {
		const { taskId, index } = decision.sourceQuestion;
		const projectId = questionOwner(decision);
		const project = projectId ? `${projectId}/` : "";
		lines.push(`Source question: ${project}${formatSourceQuestion({ taskId, index })}`);
	}
	if (decision.supersededBy) lines.push(`Superseded by: ${decision.supersededBy}`);
	if (isDetail) {
		if (input.lineage.supersedes.length > 0) {
			lines.push(`Supersedes: ${input.lineage.supersedes.map((item) => item.id).join(", ")}`);
		}
		if (input.lineage.activeSuccessor && input.lineage.activeSuccessor.id !== decision.supersededBy) {
			lines.push(`Active successor: ${input.lineage.activeSuccessor.id}`);
		}
		const referencedLine = formatReferencedByLine(input.referencedBy);
		if (referencedLine) lines.push(referencedLine);
	}
	if (decision.updatedDate) lines.push(`Updated: ${formatUtcDateForPlainText(decision.updatedDate)}`);
	return `${lines.join("\n")}\n\n${stripDecisionSectionMarkers(decision.rawContent)}`;
}
