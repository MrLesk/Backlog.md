import {
	type ChecklistItemNumbers,
	type Decision,
	type Document,
	type Milestone,
	type ParsedMarkdown,
	type PendingPromotion,
	TASK_FIELDS,
	type Task,
	type TaskFieldTimes,
	type WorkflowHistoryEntry,
} from "../types/index.ts";
import { parseSourceQuestion } from "../utils/decision-source-question.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import { normalizePriorityValue } from "../utils/priority-config.ts";
import { getTaskRevision } from "../utils/task-revision.ts";
import { formatUtcTimestamp, parseStoredUtcDate } from "../utils/utc-timestamp.ts";
import { DOCUMENT_EXCLUSION_FIELD, markdownHeader, readMarkdownFile } from "./document-file.ts";
import { normalizeYamlOpeningLine, parseFrontmatter, preprocessFrontmatter } from "./frontmatter.ts";
import {
	AcceptanceCriteriaManager,
	CommentsManager,
	DefinitionOfDoneManager,
	getDecisionSections,
	getStructuredSections,
} from "./structured-sections.ts";
import { readTaskQuestions } from "./task-questions.ts";

function normalizeDate(value: unknown): string {
	if (!value) return "";
	if (value instanceof Date) {
		return value.toISOString();
	}
	const str = String(value)
		.trim()
		.replace(/^['"]|['"]$/g, "");
	if (!str) return "";

	// Check for date-only format (YYYY-MM-DD)
	const match = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	if (match) {
		return `${match[1]}-${match[2]}-${match[3]}`;
	}
	return str;
}

export function parseMarkdown(content: string, dateFields: readonly string[] = []): ParsedMarkdown {
	const source = normalizeYamlOpeningLine(content).replace(
		/^---\r?\n([\s\S]*?)\r?\n---/,
		(_header, fields: string) => `---\n${preprocessFrontmatter(fields)}\n---`,
	);
	const parsed = parseFrontmatter(source, dateFields);
	return {
		frontmatter: parsed.data,
		content: parsed.content.trim(),
	};
}

export class TaskDependenciesParseError extends Error {
	constructor(taskId: string, entryIndex?: number) {
		const location = entryIndex === undefined ? "the field" : `entry ${entryIndex + 1}`;
		super(
			`Invalid dependencies in task ${taskId || "(missing id)"}: ${location} contains a mapping or nested list. Use a list of task IDs in the task Markdown.`,
		);
		this.name = "TaskDependenciesParseError";
	}
}

function isStructuredDependency(value: unknown): boolean {
	return Array.isArray(value) || Object.prototype.toString.call(value) === "[object Object]";
}

function readFieldTimes(value: unknown): TaskFieldTimes | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value)) return;
	const times: TaskFieldTimes = {};
	for (const field of TASK_FIELDS) {
		const time = normalizeDate((value as Record<string, unknown>)[field]);
		if (time && Number.isFinite(Date.parse(time))) times[field] = new Date(time).toISOString();
	}
	return Object.keys(times).length ? times : undefined;
}

function readItemNumbers(value: unknown): ChecklistItemNumbers | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value)) return;
	const numbers: ChecklistItemNumbers = {};
	for (const list of ["ac", "dod"] as const) {
		const items = (value as Record<string, unknown>)[list];
		const readable = Array.isArray(items)
			? items.filter((item): item is number => typeof item === "number" && Number.isInteger(item) && item > 0)
			: [];
		if (readable.length) numbers[list] = readable;
	}
	return numbers.ac || numbers.dod ? numbers : undefined;
}

/** Keep each readable entry, as field_updated_at does. Entries are rebuilt in one key order. */
function readWorkflowHistory(value: unknown): WorkflowHistoryEntry[] | undefined {
	if (!Array.isArray(value)) return;
	const entries: WorkflowHistoryEntry[] = [];
	for (const item of value) {
		if (!item || typeof item !== "object" || Array.isArray(item)) continue;
		const fields = item as Record<string, unknown>;
		// YAML reads an unquoted timestamp as a Date.
		const at = fields.at instanceof Date ? fields.at : parseStoredUtcDate(String(fields.at ?? ""));
		if (!at || Number.isNaN(at.getTime())) continue;
		const entry: WorkflowHistoryEntry = { at: formatUtcTimestamp(at) };
		if (typeof fields.from === "string") entry.from = fields.from;
		if (typeof fields.status === "string") entry.status = fields.status;
		const checked = readItemNumbers(fields.checked);
		if (checked) entry.checked = checked;
		const unchecked = readItemNumbers(fields.unchecked);
		if (unchecked) entry.unchecked = unchecked;
		if (entry.status !== undefined || checked || unchecked) entries.push(entry);
	}
	return entries.length ? entries : undefined;
}

function readTaskBody(content: string) {
	// Title-only tasks and workspace link checks can both supply just the header.
	if (!content) return;
	return {
		acceptanceCriteriaItems: AcceptanceCriteriaManager.parseAllCriteria(content),
		definitionOfDoneItems: DefinitionOfDoneManager.parseAllCriteria(content),
		comments: CommentsManager.parseAllComments(content),
		questions: readTaskQuestions(content),
		sections: getStructuredSections(content),
	};
}

export function parseTask(content: string): Task {
	const { frontmatter, content: rawContent } = parseMarkdown(content, ["created_date", "updated_date"]);
	const id = String(frontmatter.id || "");
	const dependencies = frontmatter.dependencies;
	if (Array.isArray(dependencies)) {
		const invalidIndex = dependencies.findIndex(isStructuredDependency);
		if (invalidIndex !== -1) throw new TaskDependenciesParseError(id, invalidIndex);
	} else if (isStructuredDependency(dependencies)) {
		throw new TaskDependenciesParseError(id);
	}

	const priority = normalizePriorityValue(frontmatter.priority ? String(frontmatter.priority) : undefined);
	const body = readTaskBody(rawContent);

	return {
		revision: getTaskRevision(content),
		fieldUpdatedAt: readFieldTimes(frontmatter.field_updated_at),
		id,
		title: String(frontmatter.title || ""),
		status: String(frontmatter.status || ""),
		assignee: Array.isArray(frontmatter.assignee)
			? frontmatter.assignee.map(String)
			: frontmatter.assignee
				? [String(frontmatter.assignee)]
				: [],
		reporter: frontmatter.reporter ? String(frontmatter.reporter) : undefined,
		createdDate: normalizeDate(frontmatter.created_date),
		updatedDate: frontmatter.updated_date ? normalizeDate(frontmatter.updated_date) : undefined,
		dueDate: normalizeDueDate(frontmatter.due_date, "due_date"),
		labels: Array.isArray(frontmatter.labels) ? frontmatter.labels.map(String) : [],
		milestone: frontmatter.milestone ? String(frontmatter.milestone) : undefined,
		dependencies: Array.isArray(dependencies) ? dependencies.map(String) : [],
		references: Array.isArray(frontmatter.references) ? frontmatter.references.map(String) : [],
		documentation: Array.isArray(frontmatter.documentation) ? frontmatter.documentation.map(String) : [],
		decisions: Array.isArray(frontmatter.decisions) ? frontmatter.decisions.map(String) : [],
		modifiedFiles: Array.isArray(frontmatter.modified_files) ? frontmatter.modified_files.map(String) : [],
		rawContent,
		acceptanceCriteriaItems: body?.acceptanceCriteriaItems ?? [],
		definitionOfDoneItems: body?.definitionOfDoneItems ?? [],
		description: body?.sections.description ?? "",
		implementationPlan: body?.sections.implementationPlan,
		implementationNotes: body?.sections.implementationNotes,
		comments: body?.comments ?? [],
		...(body?.questions.length && { questions: body.questions }),
		finalSummary: body?.sections.finalSummary,
		parentTaskId: frontmatter.parent_task_id ? String(frontmatter.parent_task_id) : undefined,
		subtasks: Array.isArray(frontmatter.subtasks) ? frontmatter.subtasks.map(String) : undefined,
		priority,
		type: frontmatter.type ? String(frontmatter.type) : undefined,
		ordinal: frontmatter.ordinal !== undefined ? Number(frontmatter.ordinal) : undefined,
		onStatusChange: frontmatter.onStatusChange ? String(frontmatter.onStatusChange) : undefined,
		workflowHistory: readWorkflowHistory(frontmatter.workflow_history),
	};
}

function readPendingPromotion(receipt: unknown): PendingPromotion | undefined {
	if (!receipt || typeof receipt !== "object") return;
	if (!("sourceHash" in receipt) || typeof receipt.sourceHash !== "string") return;
	if (!("sourceFile" in receipt) || typeof receipt.sourceFile !== "string") return;
	const result: PendingPromotion = { sourceHash: receipt.sourceHash, sourceFile: receipt.sourceFile };
	if ("linkHashes" in receipt && receipt.linkHashes && typeof receipt.linkHashes === "object") {
		result.linkHashes = Object.fromEntries(
			Object.entries(receipt.linkHashes).filter(([, hash]) => typeof hash === "string"),
		);
	}
	return result;
}

export function parseDecision(content: string): Decision {
	const { frontmatter, content: rawContent } = parseMarkdown(content, ["date", "updated_date"]);
	const sections = getDecisionSections(rawContent);
	const pendingPromotion = readPendingPromotion(frontmatter.promotion_pending);

	return {
		id: String(frontmatter.id || ""),
		title: String(frontmatter.title || ""),
		date: normalizeDate(frontmatter.date),
		updatedDate: frontmatter.updated_date ? normalizeDate(frontmatter.updated_date) : undefined,
		sourceQuestion: parseSourceQuestion(frontmatter.source_question),
		...(typeof frontmatter.answer_promotion === "string" && { promotionId: frontmatter.answer_promotion }),
		...(typeof frontmatter.source_project === "string" && { sourceProject: frontmatter.source_project }),
		...(typeof frontmatter.source_decision === "string" && { sourceDecisionId: frontmatter.source_decision }),
		...(pendingPromotion && { pendingPromotion }),
		supersededBy: frontmatter.superseded_by ? String(frontmatter.superseded_by) : undefined,
		status: String(frontmatter.status || "proposed"),
		context: sections.context ?? "",
		decision: sections.decision ?? "",
		consequences: sections.consequences ?? "",
		alternatives: sections.alternatives,
		rawContent, // Raw markdown content without frontmatter
	};
}

export function parseDocument(content: string, path?: string): Document {
	const header = path === undefined ? "" : markdownHeader(content);
	if (path !== undefined && !header) {
		return readMarkdownFile(content.replace(/^\uFEFF/, ""), path, "");
	}
	const { frontmatter, content: rawContent } = parseMarkdown(content, ["created_date", "updated_date"]);
	const exclusion = frontmatter[DOCUMENT_EXCLUSION_FIELD] === true ? { excludedFromBacklog: true } : {};
	if (path !== undefined && !Object.hasOwn(frontmatter, "id")) {
		return { ...readMarkdownFile(content.slice(header.length), path, String(frontmatter.title || "")), ...exclusion };
	}
	const pendingPromotion = readPendingPromotion(frontmatter.promotion_pending);
	return {
		...exclusion,
		...(path !== undefined && { path }),
		id: String(frontmatter.id || ""),
		title: String(frontmatter.title || (path ? readMarkdownFile(rawContent, path, "").title : "")),
		createdDate: normalizeDate(frontmatter.created_date),
		updatedDate: frontmatter.updated_date ? normalizeDate(frontmatter.updated_date) : undefined,
		...(typeof frontmatter.source_project === "string" && { sourceProject: frontmatter.source_project }),
		...(typeof frontmatter.source_document === "string" && { sourceDocumentId: frontmatter.source_document }),
		...(pendingPromotion && { pendingPromotion }),
		rawContent,
		labels: Array.isArray(frontmatter.labels) ? frontmatter.labels.map(String) : undefined,
	};
}

export function parseMilestone(content: string): Milestone {
	const { frontmatter, content: rawContent } = parseMarkdown(content);

	return {
		id: String(frontmatter.id || ""),
		title: String(frontmatter.title || ""),
		dueDate: normalizeDueDate(frontmatter.due_date, "due_date"),
		description: extractSection(rawContent, "Description") || "",
		rawContent,
	};
}

export function extractSection(content: string, sectionTitle: string): string | undefined {
	// Normalize to LF for reliable matching across platforms
	const src = content.replace(/\r\n/g, "\n");
	const regex = new RegExp(`(?:^|\\n)## ${sectionTitle}[\\t ]*(?=\\n|$)([\\s\\S]*?)(?=\\n## |$)`, "i");
	const match = src.match(regex);
	return match?.[1]?.trim();
}
