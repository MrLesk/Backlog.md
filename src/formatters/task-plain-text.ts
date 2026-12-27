import type { TaskDetail } from "../core/task-detail.ts";
import type { ChecklistItemNumbers, Task, TaskDecisionNotice, WorkflowHistoryEntry } from "../types/index.ts";
import type { ChecklistItem } from "../ui/checklist.ts";
import { transformCodePathsPlain } from "../ui/code-path.ts";
import { formatStatusWithIcon } from "../ui/status-icon.ts";
import { formatPriorityLabel } from "../utils/priority-config.ts";
import { sortByTaskId } from "../utils/task-sorting.ts";
import {
	formatUtcDateForDisplay,
	formatUtcDateForPlainText,
	type UtcDateDisplayOptions,
} from "../utils/utc-date-display.ts";
import { formatDependencyGraphLines } from "./dependency-graph-text.ts";

export type TaskPlainTextOptions = {
	filePathOverride?: string;
	/** For the view commands: their reader can pass the revision to an edit. The terminal UI does not need it. */
	showRevision?: boolean;
};

export function formatDateForDisplay(dateStr: string, options: UtcDateDisplayOptions = {}): string {
	return formatUtcDateForDisplay(dateStr, options);
}

function buildChecklistItems(items: Task["acceptanceCriteriaItems"]): ChecklistItem[] {
	const criteria = items ?? [];
	return criteria
		.slice()
		.sort((a, b) => a.index - b.index)
		.map((criterion, index) => ({
			text: `#${index + 1} ${criterion.text}`,
			checked: criterion.checked,
		}));
}

export function buildAcceptanceCriteriaItems(task: Task): ChecklistItem[] {
	return buildChecklistItems(task.acceptanceCriteriaItems);
}

export function buildDefinitionOfDoneItems(task: Task): ChecklistItem[] {
	return buildChecklistItems(task.definitionOfDoneItems);
}

export function formatAcceptanceCriteriaLines(items: ChecklistItem[]): string[] {
	if (items.length === 0) return [];
	return items.map((item) => {
		const prefix = item.checked ? "- [x]" : "- [ ]";
		return `${prefix} ${transformCodePathsPlain(item.text)}`;
	});
}

function formatPriority(priority?: string): string | null {
	if (!priority) return null;
	return formatPriorityLabel(priority);
}

function formatAssignees(assignee?: string[]): string | null {
	if (!assignee || assignee.length === 0) return null;
	return assignee.map((a) => (a.startsWith("@") ? a : `@${a}`)).join(", ");
}

function formatSubtaskLines(subtasks: Array<{ id: string; title: string }>): string[] {
	if (subtasks.length === 0) return [];
	const sorted = sortByTaskId(subtasks);
	return sorted.map((subtask) => `- ${subtask.id} - ${subtask.title}`);
}

function formatEntryHeader(label: string, entry: { author?: string; createdDate: string }): string {
	const parts = [label];
	if (entry.author) parts.push(entry.author);
	if (entry.createdDate) parts.push(formatUtcDateForPlainText(entry.createdDate));
	return parts.join(" - ");
}

function formatTaskDecisionNotice(notice: TaskDecisionNotice): string {
	const label = notice.title ? `${notice.decisionId} (${notice.title})` : notice.decisionId;
	if (notice.status === "superseded") {
		if (notice.activeSuccessorId) {
			const successorLabel = notice.activeSuccessorTitle
				? `${notice.activeSuccessorId} (${notice.activeSuccessorTitle})`
				: notice.activeSuccessorId;
			return `${label} is superseded by ${successorLabel}.`;
		}
		if (notice.supersededBy) {
			return `${label} is superseded by ${notice.supersededBy}.`;
		}
		return `${label} is superseded.`;
	}
	if (notice.status === "rejected") return `${label} was rejected.`;
	if (notice.status === "archived") return `${label} is archived.`;
	return `${label} was not found.`;
}

/** The graph block task detail renders, with its heading, or no lines at all for an isolated task. */
function formatDependencyGraphBlock(task: TaskDetail): string[] {
	const graphLines = formatDependencyGraphLines(task.dependencyGraph);
	if (graphLines.length === 0) return [];
	return ["", "## Dependency Graph", ...graphLines];
}

function formatPrimaryMetadataLine(task: TaskDetail): string {
	// An archived task is off the board whatever its status says, so the status segment says so.
	const parts = [
		`Status: ${formatStatusWithIcon(task.status, task.dependencyGraph.nodes[0]?.completed)}${task.source === "archived" ? " (archived)" : ""}`,
	];
	const priorityLabel = formatPriority(task.priority);
	if (priorityLabel) {
		parts.push(`Priority: ${priorityLabel}`);
	}
	if (task.type) {
		parts.push(`Type: ${task.type}`);
	}
	if (task.ordinal !== undefined) {
		parts.push(`Ordinal: ${task.ordinal}`);
	}
	const assigneeText = formatAssignees(task.assignee);
	if (assigneeText) {
		parts.push(`Assignee: ${assigneeText}`);
	}
	if (task.reporter) {
		const reporter = task.reporter.startsWith("@") ? task.reporter : `@${task.reporter}`;
		parts.push(`Reporter: ${reporter}`);
	}
	return parts.join(" | ");
}

function formatDatesLine(task: Task): string {
	const parts = [`Created: ${formatUtcDateForPlainText(task.createdDate)}`];
	if (task.updatedDate) {
		parts.push(`Updated: ${formatUtcDateForPlainText(task.updatedDate)}`);
	}
	if (task.dueDate) {
		// A due date is a plain day: no time to mark UTC, and no timezone meaning to explain.
		parts.push(`Due: ${formatDateForDisplay(task.dueDate)}`);
	}
	return parts.join(" | ");
}

export function formatTaskPlainText(task: TaskDetail, options: TaskPlainTextOptions = {}): string {
	const lines: string[] = [];
	const filePath = options.filePathOverride ?? task.filePath;

	if (filePath) {
		lines.push(`File: ${filePath}`);
		lines.push("");
	}

	lines.push(`# ${task.id} - ${task.title}`);
	lines.push(formatPrimaryMetadataLine(task));
	lines.push(formatDatesLine(task));
	if (options.showRevision) lines.push(`Revision: ${task.revision}`);

	if (task.labels?.length) {
		lines.push(`Labels: ${task.labels.join(", ")}`);
	}

	if (task.milestone) {
		// The name says which milestone it is; the ID is the unambiguous value to pass back to commands.
		const milestone = task.resolvedMilestone;
		const milestoneLabel = milestone ? `${milestone.title} (${milestone.id})` : task.milestone;
		lines.push(`Milestone: ${milestoneLabel}`);
	}

	if (task.parentTaskId) {
		const parentLabel = task.parentTaskTitle ? `${task.parentTaskId} - ${task.parentTaskTitle}` : task.parentTaskId;
		lines.push(`Parent: ${parentLabel}`);
	}

	const subtaskSummaries = task.subtaskSummaries ?? [];
	const subtaskCount = subtaskSummaries.length > 0 ? subtaskSummaries.length : (task.subtasks?.length ?? 0);
	if (subtaskCount > 0) {
		const subtaskLines = formatSubtaskLines(subtaskSummaries);
		if (subtaskLines.length > 0) {
			lines.push(`Subtasks (${subtaskCount}):`);
			lines.push(...subtaskLines);
		} else {
			lines.push(`Subtasks: ${subtaskCount}`);
		}
	}

	if (task.references?.length) {
		lines.push(`References: ${task.references.join(", ")}`);
	}

	if (task.documentation?.length) {
		lines.push(`Documentation: ${task.documentation.join(", ")}`);
	}

	if (task.decisions?.length) {
		lines.push(`Decisions: ${task.decisions.join(", ")}`);
		for (const notice of task.decisionNotices ?? []) {
			lines.push(`Decision warning: ${formatTaskDecisionNotice(notice)}`);
		}
	}

	// Every plain task output is a detail read, so this replaces the raw dependency ID list entirely.
	lines.push(...formatDependencyGraphBlock(task));

	lines.push("");
	lines.push("## Description");
	const description = task.description?.trim();
	lines.push(transformCodePathsPlain(description && description.length > 0 ? description : "No description provided"));
	lines.push("");

	lines.push("## Acceptance Criteria");
	const criteriaItems = buildAcceptanceCriteriaItems(task);
	if (criteriaItems.length > 0) {
		lines.push(...formatAcceptanceCriteriaLines(criteriaItems));
	} else {
		lines.push("No acceptance criteria defined");
	}
	lines.push("");

	lines.push("## Definition of Done");
	const definitionItems = buildDefinitionOfDoneItems(task);
	if (definitionItems.length > 0) {
		lines.push(...formatAcceptanceCriteriaLines(definitionItems));
	} else {
		lines.push("No Definition of Done items defined");
	}
	lines.push("");

	const implementationPlan = task.implementationPlan?.trim();
	if (implementationPlan) {
		lines.push("## Implementation Plan");
		lines.push(transformCodePathsPlain(implementationPlan));
		lines.push("");
	}

	const implementationNotes = task.implementationNotes?.trim();
	if (implementationNotes) {
		lines.push("## Implementation Notes");
		lines.push(transformCodePathsPlain(implementationNotes));
		lines.push("");
	}

	// Records what the work touched, so it belongs with the plan and the notes rather than with the
	// metadata you read before starting.
	if (task.modifiedFiles?.length) {
		lines.push(`Modified files: ${task.modifiedFiles.join(", ")}`);
		lines.push("");
	}

	if (task.questions?.length) {
		lines.push("## Questions and Answers");
		for (const question of task.questions) {
			lines.push(formatEntryHeader(`Q${question.index}`, question), transformCodePathsPlain(question.body));
			if (!question.answers.length) lines.push("Unanswered");
			for (const [i, answer] of question.answers.entries()) {
				lines.push(formatEntryHeader(`A${i + 1}`, answer), transformCodePathsPlain(answer.body));
				if (question.decisionId && question.decisionAnswer === i + 1) {
					const linked = task.questionDecisionLinks?.[question.index];
					lines.push(linked ? `Project decision: ${linked}` : "Project decision unavailable");
				}
			}
			lines.push("");
		}
	}

	const comments = (task.comments ?? []).filter((comment) => comment.body.trim().length > 0);
	if (comments.length > 0) {
		lines.push("## Comments");
		for (const comment of comments) {
			lines.push(formatEntryHeader(`#${comment.index}`, comment));
			lines.push(transformCodePathsPlain(comment.body.trim()));
			lines.push("");
		}
	}

	const finalSummary = task.finalSummary?.trim();
	if (finalSummary) {
		lines.push("## Final Summary");
		lines.push(transformCodePathsPlain(finalSummary));
		lines.push("");
	}

	if (task.workflowHistory?.length) {
		lines.push("## Workflow History");
		lines.push(...task.workflowHistory.map(formatWorkflowHistoryLine));
		lines.push("");
	}

	return lines.join("\n");
}

function formatItemNumbers(label: string, numbers: ChecklistItemNumbers): string {
	const lists: string[] = [];
	if (numbers.ac) lists.push(`AC ${numbers.ac.map((number) => `#${number}`).join(", ")}`);
	if (numbers.dod) lists.push(`DoD ${numbers.dod.map((number) => `#${number}`).join(", ")}`);
	return `${label}: ${lists.join("; ")}`;
}

/** For example: `- 2026-12-14 20:23 (UTC): Status: To Do -> In Progress | Checked: AC #1, #2` */
function formatWorkflowHistoryLine(entry: WorkflowHistoryEntry): string {
	const changes: string[] = [];
	if (entry.status !== undefined) {
		changes.push(`Status: ${entry.from === undefined ? entry.status : `${entry.from} -> ${entry.status}`}`);
	}
	if (entry.checked) changes.push(formatItemNumbers("Checked", entry.checked));
	if (entry.unchecked) changes.push(formatItemNumbers("Unchecked", entry.unchecked));
	if (entry.author) changes.push(`reported by ${entry.author}`);
	return `- ${formatUtcDateForPlainText(entry.at)}: ${changes.join(" | ")}`;
}
