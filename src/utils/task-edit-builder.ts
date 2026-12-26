import type { TaskUpdateInput } from "../types/index.ts";
import type { TaskEditArgs } from "../types/task-edit-args.ts";
import { normalizeAcceptanceCriterionText } from "./acceptance-criteria.ts";
import { normalizeStringList } from "./list-values.ts";

function sanitizeStringArray(values: string[] | undefined): string[] | undefined {
	if (!values) return undefined;
	const trimmed = values.map((value) => String(value).trim()).filter((value) => value.length > 0);
	return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Resolve a clearable list field: blank-only values are a no-op, an explicit empty array clears the list.
 */
function sanitizeClearableStringArray(values: string[] | undefined): string[] | undefined {
	if (values === undefined) return undefined;
	return sanitizeStringArray(values) ?? (values.length === 0 ? [] : undefined);
}

function sanitizeAppend(values: string[] | undefined): string[] | undefined {
	const sanitized = sanitizeStringArray(values);
	if (!sanitized) {
		return undefined;
	}
	return sanitized;
}

function toAcceptanceCriteriaEntries(values: string[] | undefined) {
	if (values === undefined) return undefined;
	const trimmed = values
		.map((value) => normalizeAcceptanceCriterionText(String(value)))
		.filter((value) => value.length > 0);
	return trimmed.map((text) => ({ text }));
}

export function buildTaskUpdateInput(args: TaskEditArgs): TaskUpdateInput {
	const updateInput: TaskUpdateInput = {};

	if (typeof args.title === "string") {
		updateInput.title = args.title;
	}

	if (args.dueDate === null) {
		updateInput.dueDate = null;
	} else if (typeof args.dueDate === "string") {
		updateInput.dueDate = args.dueDate.trim().length > 0 ? args.dueDate : null;
	}

	if (typeof args.description === "string") {
		updateInput.description = args.description;
	}

	if (typeof args.status === "string") {
		updateInput.status = args.status;
	}

	if (typeof args.priority === "string") {
		updateInput.priority = args.priority;
	}

	if (typeof args.type === "string") {
		updateInput.type = args.type;
	}

	if (args.milestone === null) {
		updateInput.milestone = null;
	} else if (typeof args.milestone === "string") {
		const trimmed = args.milestone.trim();
		updateInput.milestone = trimmed.length > 0 ? trimmed : null;
	}

	if (typeof args.ordinal === "number") {
		updateInput.ordinal = args.ordinal;
	}

	if (args.labels !== undefined) {
		const labels = normalizeStringList(args.labels);
		if (labels) {
			updateInput.labels = labels;
		} else if (args.labels.length === 0) {
			updateInput.labels = [];
		}
	}

	const addLabels = normalizeStringList(args.addLabels);
	if (addLabels) {
		updateInput.addLabels = addLabels;
	}

	const removeLabels = normalizeStringList(args.removeLabels);
	if (removeLabels) {
		updateInput.removeLabels = removeLabels;
	}

	const assignee = sanitizeClearableStringArray(args.assignee);
	if (assignee) {
		updateInput.assignee = assignee;
	}

	const dependencies = sanitizeClearableStringArray(args.dependencies);
	if (dependencies) {
		updateInput.dependencies = dependencies;
	}

	const addDependencies = sanitizeStringArray(args.addDependencies);
	if (addDependencies) {
		updateInput.addDependencies = addDependencies;
	}

	const removeDependencies = sanitizeStringArray(args.removeDependencies);
	if (removeDependencies) {
		updateInput.removeDependencies = removeDependencies;
	}

	const references = sanitizeClearableStringArray(args.references);
	if (references) {
		updateInput.references = references;
	}

	const addReferences = sanitizeStringArray(args.addReferences);
	if (addReferences) {
		updateInput.addReferences = addReferences;
	}

	const removeReferences = sanitizeStringArray(args.removeReferences);
	if (removeReferences) {
		updateInput.removeReferences = removeReferences;
	}

	const documentation = sanitizeClearableStringArray(args.documentation);
	if (documentation) {
		updateInput.documentation = documentation;
	}

	const addDocumentation = sanitizeStringArray(args.addDocumentation);
	if (addDocumentation) {
		updateInput.addDocumentation = addDocumentation;
	}

	const removeDocumentation = sanitizeStringArray(args.removeDocumentation);
	if (removeDocumentation) {
		updateInput.removeDocumentation = removeDocumentation;
	}

	const decisions = sanitizeClearableStringArray(args.decisions);
	if (decisions) {
		updateInput.decisions = decisions;
	}

	const addDecisions = sanitizeStringArray(args.addDecisions);
	if (addDecisions) {
		updateInput.addDecisions = addDecisions;
	}

	const removeDecisions = sanitizeStringArray(args.removeDecisions);
	if (removeDecisions) {
		updateInput.removeDecisions = removeDecisions;
	}

	const modifiedFiles = sanitizeClearableStringArray(args.modifiedFiles);
	if (modifiedFiles) {
		updateInput.modifiedFiles = modifiedFiles;
	}

	const addModifiedFiles = sanitizeStringArray(args.addModifiedFiles);
	if (addModifiedFiles) {
		updateInput.addModifiedFiles = addModifiedFiles;
	}

	const removeModifiedFiles = sanitizeStringArray(args.removeModifiedFiles);
	if (removeModifiedFiles) {
		updateInput.removeModifiedFiles = removeModifiedFiles;
	}

	const planSet = args.planSet ?? args.implementationPlan;
	if (typeof planSet === "string") {
		updateInput.implementationPlan = planSet;
	}

	const planAppends = sanitizeAppend(args.planAppend);
	if (planAppends) {
		updateInput.appendImplementationPlan = planAppends;
	}

	if (args.planClear) {
		updateInput.clearImplementationPlan = true;
	}

	const notesSet = args.notesSet ?? args.implementationNotes;
	if (typeof notesSet === "string") {
		updateInput.implementationNotes = notesSet;
	}

	const notesAppends = sanitizeAppend(args.notesAppend);
	if (notesAppends) {
		updateInput.appendImplementationNotes = notesAppends;
	}

	if (args.notesClear) {
		updateInput.clearImplementationNotes = true;
	}

	if (args.author !== undefined) {
		const workflow =
			args.status ||
			args.acceptanceCriteriaCheck?.length ||
			args.acceptanceCriteriaUncheck?.length ||
			args.definitionOfDoneCheck?.length ||
			args.definitionOfDoneUncheck?.length;
		if (!workflow && !args.commentsAppend?.length) {
			throw new Error("--author requires a comment, status or checklist change.");
		}
		updateInput.author = args.author;
	}
	if (args.commentsAppend?.length) {
		const author = args.author;
		updateInput.appendComments = args.commentsAppend.map((body) => ({ body, ...(author && { author }) }));
	}

	if (typeof args.finalSummary === "string") {
		updateInput.finalSummary = args.finalSummary;
	}

	const finalSummaryAppends = sanitizeAppend(args.finalSummaryAppend);
	if (finalSummaryAppends) {
		updateInput.appendFinalSummary = finalSummaryAppends;
	}

	if (args.finalSummaryClear) {
		updateInput.clearFinalSummary = true;
	}

	const criteriaSet = toAcceptanceCriteriaEntries(args.acceptanceCriteriaSet);
	if (criteriaSet) {
		updateInput.acceptanceCriteria = criteriaSet;
	}

	if (Array.isArray(args.acceptanceCriteriaAdd) && args.acceptanceCriteriaAdd.length > 0) {
		const additions = args.acceptanceCriteriaAdd
			.map((text) => normalizeAcceptanceCriterionText(String(text)))
			.filter((text) => text.length > 0)
			.map((text) => ({ text, checked: false }));
		if (additions.length > 0) {
			updateInput.addAcceptanceCriteria = additions;
		}
	}

	if (Array.isArray(args.acceptanceCriteriaRemove) && args.acceptanceCriteriaRemove.length > 0) {
		updateInput.removeAcceptanceCriteria = [...args.acceptanceCriteriaRemove];
	}

	if (Array.isArray(args.acceptanceCriteriaCheck) && args.acceptanceCriteriaCheck.length > 0) {
		updateInput.checkAcceptanceCriteria = [...args.acceptanceCriteriaCheck];
	}

	if (Array.isArray(args.acceptanceCriteriaUncheck) && args.acceptanceCriteriaUncheck.length > 0) {
		updateInput.uncheckAcceptanceCriteria = [...args.acceptanceCriteriaUncheck];
	}

	if (Array.isArray(args.definitionOfDoneAdd) && args.definitionOfDoneAdd.length > 0) {
		const additions = args.definitionOfDoneAdd.map((text) => ({ text, checked: false }));
		if (additions.length > 0) {
			updateInput.addDefinitionOfDone = additions;
		}
	}

	if (Array.isArray(args.definitionOfDoneRemove) && args.definitionOfDoneRemove.length > 0) {
		updateInput.removeDefinitionOfDone = [...args.definitionOfDoneRemove];
	}

	if (Array.isArray(args.definitionOfDoneCheck) && args.definitionOfDoneCheck.length > 0) {
		updateInput.checkDefinitionOfDone = [...args.definitionOfDoneCheck];
	}

	if (Array.isArray(args.definitionOfDoneUncheck) && args.definitionOfDoneUncheck.length > 0) {
		updateInput.uncheckDefinitionOfDone = [...args.definitionOfDoneUncheck];
	}

	return updateInput;
}
