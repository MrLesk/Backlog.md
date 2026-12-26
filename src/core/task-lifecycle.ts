import {
	type Decision,
	isWorkingCopyTask,
	type LinkedDecisionSummary,
	type Task,
	type TaskCommentInput,
	type TaskCreateInput,
	type TaskQuestion,
	type TaskUpdateInput,
} from "../types/index.ts";
import { decisionMatchesAnswer } from "../utils/decision-source-question.ts";
import { normalizeDueDate } from "../utils/due-date.ts";
import { decisionReferenceKey } from "../utils/record-reference.ts";

export type TaskReadOnlyReason = "archived" | "cross-branch" | "static-export";

export interface TaskCapabilities {
	canEdit: boolean;
	canChangeProperties: boolean;
	canPromote: boolean;
	canDemote: boolean;
	canArchive: boolean;
	canRestore: boolean;
	canDelete: boolean;
	readOnlyReason?: TaskReadOnlyReason;
}

export function isDraftTaskRecord(task: Pick<Task, "status">, isDraft?: boolean): boolean {
	if (isDraft !== undefined) return isDraft;
	return (task.status ?? "").trim().toLowerCase() === "draft";
}

function readOnlyCapabilities(reason: TaskReadOnlyReason, allowArchiveLifecycle = false): TaskCapabilities {
	return {
		canEdit: false,
		canChangeProperties: false,
		canPromote: false,
		canDemote: false,
		canArchive: false,
		canRestore: allowArchiveLifecycle,
		canDelete: allowArchiveLifecycle,
		readOnlyReason: reason,
	};
}

export function resolveTaskCapabilities(
	task: Task,
	options: { readOnly?: boolean; isDraft?: boolean } = {},
): TaskCapabilities {
	if (options.readOnly) {
		return readOnlyCapabilities("static-export");
	}
	if (!isWorkingCopyTask(task) || task.branch) {
		return readOnlyCapabilities("cross-branch");
	}
	if (task.source === "archived") {
		return readOnlyCapabilities("archived", true);
	}

	const isDraft = isDraftTaskRecord(task, options.isDraft);
	return {
		canEdit: true,
		canChangeProperties: true,
		canPromote: isDraft,
		canDemote: !isDraft,
		canArchive: true,
		canRestore: false,
		canDelete: false,
	};
}

export function getTaskCapabilities(
	task: Task | (Task & { capabilities?: TaskCapabilities }),
	options: { readOnly?: boolean; isDraft?: boolean } = {},
): TaskCapabilities {
	if (options.readOnly || options.isDraft !== undefined) {
		return resolveTaskCapabilities(task, options);
	}
	return (task as { capabilities?: TaskCapabilities }).capabilities ?? resolveTaskCapabilities(task);
}

export type ResolvedTaskQuestionStatus = "open" | "answered" | "promoted" | "orphaned";

export interface ResolvedTaskQuestion {
	index: number;
	status: ResolvedTaskQuestionStatus;
	canAnswer: boolean;
	canPromote: boolean;
	linkedDecision?: LinkedDecisionSummary;
}

function resolveSingleQuestion(
	task: Task,
	question: TaskQuestion,
	activeDecisions: Decision[],
	archivedDecisions: Decision[],
	canEdit: boolean,
): ResolvedTaskQuestion {
	if (!question.answers.length) {
		return {
			index: question.index,
			status: "open",
			canAnswer: canEdit,
			canPromote: false,
		};
	}

	if (!question.decisionId) {
		return {
			index: question.index,
			status: "answered",
			canAnswer: canEdit,
			canPromote: canEdit,
		};
	}

	const decisionId = decisionReferenceKey(question.decisionId);
	const activeMatches = activeDecisions.filter(
		(decision) => decisionId && decisionReferenceKey(decision.id) === decisionId,
	);
	const archivedMatches = archivedDecisions.filter(
		(decision) => decisionId && decisionReferenceKey(decision.id) === decisionId,
	);
	const allMatches = [...activeMatches, ...archivedMatches];
	const matched = allMatches.length === 1 ? allMatches[0] : undefined;

	if (!matched || !decisionMatchesAnswer(matched, task.id, question)) {
		return {
			index: question.index,
			status: "orphaned",
			canAnswer: canEdit,
			canPromote: false,
		};
	}

	return {
		index: question.index,
		status: "promoted",
		canAnswer: canEdit,
		canPromote: false,
		linkedDecision: {
			id: matched.id,
			title: matched.title,
			status: matched.status ?? "proposed",
			archived: archivedMatches.includes(matched),
			...(matched.supersededBy ? { supersededBy: matched.supersededBy } : {}),
		},
	};
}

export function resolveTaskQuestions(
	task: Task,
	activeDecisions: Decision[],
	archivedDecisions: Decision[],
	capabilities: TaskCapabilities = resolveTaskCapabilities(task),
): ResolvedTaskQuestion[] {
	const questions = task.questions ?? [];
	return questions.map((question) =>
		resolveSingleQuestion(task, question, activeDecisions, archivedDecisions, capabilities.canEdit),
	);
}

export type ParsedDueDateResult = { ok: true; value: string | null | undefined } | { ok: false; error: string };

export function parseDueDatePayload(value: unknown, clearable: boolean): ParsedDueDateResult {
	if (value === undefined) return { ok: true, value: undefined };
	if (value === null) {
		return clearable ? { ok: true, value: null } : { ok: false, error: "Due date must be a string." };
	}
	if (typeof value !== "string") {
		return { ok: false, error: `Due date must be a string${clearable ? " or null" : ""}.` };
	}
	try {
		return { ok: true, value: normalizeDueDate(value, "Due date") };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : String(error) };
	}
}

function normalizeChecklistItems(raw: unknown): Array<{ text: string; checked: boolean }> {
	if (!Array.isArray(raw)) return [];
	return raw
		.map((item) => {
			if (typeof item === "string") {
				return { text: item, checked: false };
			}
			const entry = (item ?? {}) as { text?: unknown; checked?: unknown };
			return {
				text: String(entry.text ?? ""),
				checked: Boolean(entry.checked),
			};
		})
		.filter((item) => item.text.length > 0);
}

function definitionOfDoneStrings(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((item) => String(item ?? ""));
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readOptionalString(record: Record<string, unknown>, key: string): string | undefined {
	const value = record[key];
	return typeof value === "string" ? value : undefined;
}

function readOptionalStringArray(record: Record<string, unknown>, key: string): string[] | undefined {
	const value = record[key];
	return Array.isArray(value) ? (value as string[]) : undefined;
}

export function normalizeTaskCreatePayload(
	payload: unknown,
): { ok: true; input: TaskCreateInput } | { ok: false; error: string } {
	if (!isPlainRecord(payload) || typeof payload.title !== "string" || payload.title.trim().length === 0) {
		return { ok: false, error: "Title is required" };
	}

	const dueDate = parseDueDatePayload(payload.dueDate, false);
	if (!dueDate.ok) return dueDate;

	const rawCriteria = Array.isArray(payload.acceptanceCriteria)
		? payload.acceptanceCriteria
		: payload.acceptanceCriteriaItems;

	return {
		ok: true,
		input: {
			title: payload.title,
			dueDate: dueDate.value ?? undefined,
			description: readOptionalString(payload, "description"),
			status: readOptionalString(payload, "status"),
			force: payload.force === true,
			priority: readOptionalString(payload, "priority"),
			type: readOptionalString(payload, "type"),
			milestone: readOptionalString(payload, "milestone"),
			labels: readOptionalStringArray(payload, "labels"),
			assignee: readOptionalStringArray(payload, "assignee"),
			dependencies: readOptionalStringArray(payload, "dependencies"),
			references: readOptionalStringArray(payload, "references"),
			documentation: readOptionalStringArray(payload, "documentation"),
			decisions: readOptionalStringArray(payload, "decisions"),
			modifiedFiles: readOptionalStringArray(payload, "modifiedFiles"),
			parentTaskId: readOptionalString(payload, "parentTaskId"),
			implementationPlan: readOptionalString(payload, "implementationPlan"),
			implementationNotes: readOptionalString(payload, "implementationNotes"),
			finalSummary: readOptionalString(payload, "finalSummary"),
			acceptanceCriteria: normalizeChecklistItems(rawCriteria),
			definitionOfDoneAdd: definitionOfDoneStrings(payload.definitionOfDoneAdd),
			disableDefinitionOfDoneDefaults: Boolean(payload.disableDefinitionOfDoneDefaults),
		},
	};
}

const DOD_INDEX_FIELDS = [
	["definitionOfDoneRemove", "removeDefinitionOfDone"],
	["removeDefinitionOfDone", "removeDefinitionOfDone"],
	["definitionOfDoneCheck", "checkDefinitionOfDone"],
	["checkDefinitionOfDone", "checkDefinitionOfDone"],
	["definitionOfDoneUncheck", "uncheckDefinitionOfDone"],
	["uncheckDefinitionOfDone", "uncheckDefinitionOfDone"],
] as const;

const STRING_UPDATE_FIELDS = [
	"title",
	"description",
	"status",
	"priority",
	"type",
	"implementationPlan",
	"implementationNotes",
	"finalSummary",
] as const;

const ARRAY_UPDATE_FIELDS = [
	"labels",
	"assignee",
	"dependencies",
	"references",
	"documentation",
	"decisions",
	"modifiedFiles",
] as const;

function normalizeCommentsPayload(updates: Record<string, unknown>): TaskCommentInput[] | undefined {
	if ("appendComments" in updates && Array.isArray(updates.appendComments)) {
		return updates.appendComments.map((entry) => {
			if (typeof entry === "string") return { body: entry.trim() };
			const record = (entry ?? {}) as { body?: unknown; author?: unknown };
			const author = typeof record.author === "string" && record.author.trim() ? record.author.trim() : undefined;
			return { body: String(record.body ?? "").trim(), ...(author ? { author } : {}) };
		});
	}

	if (!("commentsAppend" in updates) || !Array.isArray(updates.commentsAppend)) {
		return undefined;
	}

	const author =
		typeof updates.author === "string" && updates.author.trim().length > 0 ? updates.author.trim() : undefined;
	return updates.commentsAppend.map((body) => ({
		body: String(body ?? "").trim(),
		...(author ? { author } : {}),
	}));
}

function applyDodIndexFields(updates: Record<string, unknown>, updateInput: TaskUpdateInput): string | null {
	for (const [field, inputField] of DOD_INDEX_FIELDS) {
		if (!(field in updates)) continue;
		const indices = updates[field];
		if (!Array.isArray(indices) || indices.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
			return `${field} must be an array of finite numbers.`;
		}
		updateInput[inputField] = indices;
	}
	return null;
}

export function normalizeTaskUpdatePayload(
	payload: unknown,
): { ok: true; input: TaskUpdateInput } | { ok: false; error: string } {
	if (!isPlainRecord(payload)) {
		return { ok: false, error: "Request body must be a JSON object." };
	}

	const dueDate = parseDueDatePayload(payload.dueDate, true);
	if (!dueDate.ok) return dueDate;

	const updateInput: TaskUpdateInput = {};
	if ("workspaceMove" in payload) {
		const move = payload.workspaceMove;
		if (!isPlainRecord(move) || (move.confirmedHook !== undefined && typeof move.confirmedHook !== "string")) {
			return { ok: false, error: "Invalid workspace move confirmation." };
		}
		updateInput.workspaceMove = { confirmedHook: move.confirmedHook };
	}
	if (payload.force === true) updateInput.force = true;
	if ("takeOver" in payload) {
		if (typeof payload.takeOver !== "string" || !payload.takeOver || !Array.isArray(payload.assignee)) {
			return { ok: false, error: "takeOver requires a revision and an assignee list." };
		}
		updateInput.takeOver = payload.takeOver;
	}
	if ("expectedRevision" in payload) {
		if (typeof payload.expectedRevision !== "string" || !payload.expectedRevision) {
			return { ok: false, error: "expectedRevision must be a non-empty string." };
		}
		updateInput.expectedRevision = payload.expectedRevision;
	}

	const dodError = applyDodIndexFields(payload, updateInput);
	if (dodError) return { ok: false, error: dodError };

	for (const field of STRING_UPDATE_FIELDS) {
		if (field in payload && typeof payload[field] === "string") {
			updateInput[field] = payload[field] as string;
		}
	}

	if ("dueDate" in payload) {
		updateInput.dueDate = dueDate.value ?? null;
	}
	if ("milestone" in payload && (typeof payload.milestone === "string" || payload.milestone === null)) {
		updateInput.milestone = payload.milestone;
	}

	for (const field of ARRAY_UPDATE_FIELDS) {
		if (field in payload && Array.isArray(payload[field])) {
			updateInput[field] = payload[field] as string[];
		}
	}

	if ("askQuestion" in payload) {
		updateInput.askQuestion = payload.askQuestion as TaskUpdateInput["askQuestion"];
	}
	if ("answerQuestion" in payload) {
		updateInput.answerQuestion = payload.answerQuestion as TaskUpdateInput["answerQuestion"];
	}

	const appendComments = normalizeCommentsPayload(payload);
	if (appendComments !== undefined) {
		updateInput.appendComments = appendComments;
	}

	if ("acceptanceCriteria" in payload && Array.isArray(payload.acceptanceCriteria)) {
		updateInput.acceptanceCriteria = normalizeChecklistItems(payload.acceptanceCriteria);
	} else if ("acceptanceCriteriaItems" in payload && Array.isArray(payload.acceptanceCriteriaItems)) {
		updateInput.acceptanceCriteria = normalizeChecklistItems(payload.acceptanceCriteriaItems);
	}

	if ("addDefinitionOfDone" in payload && Array.isArray(payload.addDefinitionOfDone)) {
		updateInput.addDefinitionOfDone = normalizeChecklistItems(payload.addDefinitionOfDone);
	} else if ("definitionOfDoneAdd" in payload && Array.isArray(payload.definitionOfDoneAdd)) {
		updateInput.addDefinitionOfDone = definitionOfDoneStrings(payload.definitionOfDoneAdd).map((text) => ({
			text,
			checked: false,
		}));
	}

	if (payload.author !== undefined) {
		if (typeof payload.author !== "string") return { ok: false, error: "The author must be text." };
		if (
			!appendComments?.length &&
			!updateInput.status &&
			!updateInput.acceptanceCriteria &&
			!updateInput.checkDefinitionOfDone?.length &&
			!updateInput.uncheckDefinitionOfDone?.length
		) {
			return { ok: false, error: "An author requires a comment, status or checklist change." };
		}
		updateInput.author = payload.author.replace(/\s+/g, " ").trim();
	}
	return { ok: true, input: updateInput };
}
