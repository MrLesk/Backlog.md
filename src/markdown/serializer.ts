import type { AcceptanceCriterion, Decision, Document, Task } from "../types/index.ts";
import { normalizeAssignee } from "../utils/assignee.ts";
import { formatSourceQuestion } from "../utils/decision-source-question.ts";
import { patchFrontmatter, stringifyFrontmatter } from "./frontmatter.ts";
import { parseDecision } from "./parser.ts";
import {
	AcceptanceCriteriaManager,
	CommentsManager,
	DECISION_SECTION_KEYS,
	DefinitionOfDoneManager,
	getDecisionSections,
	getStructuredSections,
	updateDecisionSections,
	updateStructuredSections,
} from "./structured-sections.ts";
import { writeTaskQuestions } from "./task-questions.ts";

function normalizeOptionalText(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed ? trimmed : undefined;
}

function sectionChanged(
	rawContent: string,
	key: keyof ReturnType<typeof getStructuredSections>,
	nextValue: string,
): boolean {
	const existing = normalizeOptionalText(getStructuredSections(rawContent)[key]);
	return existing !== normalizeOptionalText(nextValue);
}

function checklistItemsEqual(left: AcceptanceCriterion[], right: AcceptanceCriterion[]): boolean {
	if (left.length !== right.length) return false;
	return left.every((item, index) => {
		const other = right[index];
		return other?.index === item.index && other.checked === item.checked && other.text === item.text;
	});
}

function commentItemsEqual(left: Task["comments"], right: Task["comments"]): boolean {
	const leftComments = left ?? [];
	const rightComments = right ?? [];
	if (leftComments.length !== rightComments.length) return false;
	return leftComments.every((item, index) => {
		const other = rightComments[index];
		return (
			other?.index === item.index &&
			other.body === item.body &&
			other.createdDate === item.createdDate &&
			other.author === item.author
		);
	});
}

export function serializeTask(task: Task, originalContent = ""): string {
	normalizeAssignee(task);
	// Omitted optional fields are still owned: clearing one must not recover its original entry.
	const frontmatter = {
		id: task.id,
		title: task.title,
		status: task.status,
		assignee: task.assignee,
		reporter: task.reporter || undefined,
		created_date: task.createdDate,
		updated_date: task.updatedDate || undefined,
		field_updated_at: task.fieldUpdatedAt,
		due_date: task.dueDate || undefined,
		labels: task.labels,
		milestone: task.milestone || undefined,
		dependencies: task.dependencies,
		references: task.references?.length ? task.references : undefined,
		documentation: task.documentation?.length ? task.documentation : undefined,
		decisions: task.decisions?.length ? task.decisions : undefined,
		modified_files: task.modifiedFiles?.length ? task.modifiedFiles : undefined,
		parent_task_id: task.parentTaskId || undefined,
		subtasks: task.subtasks?.length ? task.subtasks : undefined,
		priority: task.priority || undefined,
		type: task.type || undefined,
		ordinal: task.ordinal,
		onStatusChange: task.onStatusChange || undefined,
		workflow_history: task.workflowHistory?.length ? task.workflowHistory : undefined,
	};

	let contentBody = task.rawContent ?? "";
	const rawContent = task.rawContent ?? "";
	if (typeof task.description === "string" && sectionChanged(rawContent, "description", task.description)) {
		contentBody = updateTaskDescription(contentBody, task.description);
	}
	if (Array.isArray(task.acceptanceCriteriaItems)) {
		const existingCriteria = AcceptanceCriteriaManager.parseAllCriteria(task.rawContent ?? "");
		if (
			task.acceptanceCriteriaItems.length === 0 ||
			!checklistItemsEqual(existingCriteria, task.acceptanceCriteriaItems)
		) {
			contentBody = AcceptanceCriteriaManager.updateContent(contentBody, task.acceptanceCriteriaItems);
		}
	}
	if (Array.isArray(task.definitionOfDoneItems)) {
		const existingDefinitionOfDone = DefinitionOfDoneManager.parseAllCriteria(task.rawContent ?? "");
		if (
			task.definitionOfDoneItems.length === 0 ||
			!checklistItemsEqual(existingDefinitionOfDone, task.definitionOfDoneItems)
		) {
			contentBody = DefinitionOfDoneManager.updateContent(contentBody, task.definitionOfDoneItems);
		}
	}
	if (
		typeof task.implementationPlan === "string" &&
		sectionChanged(rawContent, "implementationPlan", task.implementationPlan)
	) {
		contentBody = updateTaskImplementationPlan(contentBody, task.implementationPlan);
	}
	if (
		typeof task.implementationNotes === "string" &&
		sectionChanged(rawContent, "implementationNotes", task.implementationNotes)
	) {
		contentBody = updateTaskImplementationNotes(contentBody, task.implementationNotes);
	}
	if (Array.isArray(task.comments)) {
		const existingComments = CommentsManager.parseAllComments(task.rawContent ?? "");
		const hasExistingComments = existingComments.length > 0;
		if ((task.comments.length > 0 || hasExistingComments) && !commentItemsEqual(existingComments, task.comments)) {
			contentBody = updateTaskComments(contentBody, task.comments);
		}
	}
	if (typeof task.finalSummary === "string" && sectionChanged(rawContent, "finalSummary", task.finalSummary)) {
		contentBody = updateTaskFinalSummary(contentBody, task.finalSummary);
	}

	if (task.questions) contentBody = writeTaskQuestions(contentBody, task.questions);

	const serialized = stringifyFrontmatter(contentBody, frontmatter, originalContent);
	// Ensure there's a blank line between frontmatter and content
	return serialized.replace(/^(---\n(?:.*\n)*?---)\n(?!$)/, "$1\n\n");
}

export function serializeDecision(decision: Decision, originalContent = ""): string {
	const frontmatter = {
		id: decision.id,
		title: decision.title,
		date: decision.date,
		status: decision.status,
		updated_date: decision.updatedDate,
		superseded_by: decision.supersededBy,
		source_question: decision.sourceQuestion && formatSourceQuestion(decision.sourceQuestion),
		answer_promotion: decision.promotionId,
	};
	// Keep the original opening line, including any YAML label. parseDecision validates the header below.
	const header = originalContent.match(/^\uFEFF?---(?!-)[^\n]*\n[\s\S]*?\r?\n---[^\r\n]*(?:\r?\n|$)/)?.[0] ?? "";
	const originalBody = originalContent ? originalContent.slice(header.length) : decision.rawContent;
	const sections = getDecisionSections(originalBody);
	const updates: Partial<Record<(typeof DECISION_SECTION_KEYS)[number], string>> = {};
	for (const key of DECISION_SECTION_KEYS) {
		if (decision[key] !== undefined && (!originalContent || decision[key] !== (sections[key] ?? "")))
			updates[key] = decision[key];
	}
	const newline = (header || originalBody).includes("\r\n") ? "\r\n" : "\n";
	const body = updateDecisionSections(originalBody, updates, newline);
	if (!originalContent) return stringifyFrontmatter(body, frontmatter);

	const previous = parseDecision(originalContent.replace(/^\uFEFF/, ""));
	const metadataUpdates: Record<string, unknown> = {};
	const metadataFields = {
		id: "id",
		title: "title",
		date: "date",
		status: "status",
		updated_date: "updatedDate",
		superseded_by: "supersededBy",
	} as const;
	for (const [key, field] of Object.entries(metadataFields)) {
		if (decision[field] !== previous[field]) metadataUpdates[key] = decision[field];
	}
	const updatedHeader = patchFrontmatter(header, metadataUpdates);
	return updatedHeader + body;
}

export function serializeDocument(document: Document, originalContent = ""): string {
	const managed = document.kind !== "file" ? document : undefined;
	const frontmatter = {
		id: document.id,
		title: document.title,
		created_date: document.createdDate,
		updated_date: document.updatedDate || undefined,
		labels: document.labels && document.labels.length > 0 ? document.labels : undefined,
		source_project: managed?.sourceProject || undefined,
		source_document: managed?.sourceDocumentId || undefined,
		promotion_pending: managed?.pendingPromotion || undefined,
	};

	return stringifyFrontmatter(document.rawContent, frontmatter, originalContent);
}

export function updateTaskAcceptanceCriteria(content: string, criteria: string[]): string {
	// Normalize to LF while computing, preserve original EOL at return
	const useCRLF = /\r\n/.test(content);
	const src = content.replace(/\r\n/g, "\n");
	// Find if there's already an Acceptance Criteria section
	const criteriaRegex = /## Acceptance Criteria\s*\n([\s\S]*?)(?=\n## |$)/i;
	const match = src.match(criteriaRegex);

	const newCriteria = criteria.map((criterion) => `- [ ] ${criterion}`).join("\n");
	const newSection = `## Acceptance Criteria\n\n${newCriteria}`;

	let out: string | undefined;
	if (match) {
		// Replace existing section
		out = src.replace(criteriaRegex, newSection);
	} else {
		// Add new section at the end
		out = `${src}\n\n${newSection}`;
	}
	return useCRLF ? out.replace(/\n/g, "\r\n") : out;
}

export function updateTaskImplementationPlan(content: string, plan: string): string {
	const sections = getStructuredSections(content);
	return updateStructuredSections(content, {
		description: sections.description ?? "",
		implementationPlan: plan,
		implementationNotes: sections.implementationNotes ?? "",
		finalSummary: sections.finalSummary ?? "",
	});
}

export function updateTaskImplementationNotes(content: string, notes: string): string {
	const sections = getStructuredSections(content);
	return updateStructuredSections(content, {
		description: sections.description ?? "",
		implementationPlan: sections.implementationPlan ?? "",
		implementationNotes: notes,
		finalSummary: sections.finalSummary ?? "",
	});
}

export function updateTaskFinalSummary(content: string, summary: string): string {
	const sections = getStructuredSections(content);
	return updateStructuredSections(content, {
		description: sections.description ?? "",
		implementationPlan: sections.implementationPlan ?? "",
		implementationNotes: sections.implementationNotes ?? "",
		finalSummary: summary,
	});
}

export function updateTaskComments(content: string, comments: NonNullable<Task["comments"]>): string {
	return CommentsManager.updateContent(content, comments);
}

export function appendTaskImplementationNotes(content: string, notesChunks: string | string[]): string {
	const chunks = (Array.isArray(notesChunks) ? notesChunks : [notesChunks])
		.map((c) => String(c))
		.map((c) => c.replace(/\r\n/g, "\n"))
		.map((c) => c.trim())
		.filter(Boolean);

	const sections = getStructuredSections(content);
	const appendedBlock = chunks.join("\n\n");
	const existingNotes = sections.implementationNotes?.trim();
	const combined = existingNotes ? `${existingNotes}\n\n${appendedBlock}` : appendedBlock;
	return updateStructuredSections(content, {
		description: sections.description ?? "",
		implementationPlan: sections.implementationPlan ?? "",
		implementationNotes: combined,
		finalSummary: sections.finalSummary ?? "",
	});
}

export function updateTaskDescription(content: string, description: string): string {
	const sections = getStructuredSections(content);
	return updateStructuredSections(content, {
		description,
		implementationPlan: sections.implementationPlan ?? "",
		implementationNotes: sections.implementationNotes ?? "",
		finalSummary: sections.finalSummary ?? "",
	});
}
