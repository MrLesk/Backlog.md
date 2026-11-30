import { generateTaskListSchema, generateTaskSearchSchema } from "../../utils/schema-generators.ts";
import type { JsonSchema } from "../../validation/validators.ts";

export const taskListSchema: JsonSchema = generateTaskListSchema({});

export const taskSearchSchema: JsonSchema = generateTaskSearchSchema({});

export const taskViewSchema: JsonSchema = {
	type: "object",
	properties: {
		id: {
			type: "string",
			minLength: 1,
			maxLength: 50,
		},
	},
	required: ["id"],
	additionalProperties: false,
};

const questionFields: Record<string, JsonSchema> = {
	id: { type: "string", minLength: 1, maxLength: 50 },
	body: { type: "string", minLength: 1, description: "Markdown text of the entry." },
	author: { type: "string", description: "Optional name to record with the entry." },
};

export const taskAskSchema: JsonSchema = {
	type: "object",
	properties: questionFields,
	required: ["id", "body"],
	additionalProperties: false,
};

export const taskAnswerSchema: JsonSchema = {
	type: "object",
	properties: {
		...questionFields,
		number: { type: "integer", minimum: 1, description: "Stable question number shown by task_view." },
	},
	required: ["id", "number", "body"],
	additionalProperties: false,
};

export const taskArchiveSchema: JsonSchema = {
	type: "object",
	properties: {
		id: {
			type: "string",
			minLength: 1,
			maxLength: 50,
		},
	},
	required: ["id"],
	additionalProperties: false,
};

/** Delete and restore take the same input as archive: the ID of one task. */
export const taskDeleteSchema: JsonSchema = taskArchiveSchema;
export const taskRestoreSchema: JsonSchema = taskArchiveSchema;

export const taskDemoteSchema: JsonSchema = {
	type: "object",
	properties: {
		id: {
			type: "string",
			minLength: 1,
			maxLength: 50,
		},
	},
	required: ["id"],
	additionalProperties: false,
};

export const taskPromoteAnswerSchema: JsonSchema = {
	type: "object",
	properties: {
		id: { type: "string", minLength: 1, description: "ID of the task containing the answered question." },
		number: { type: "integer", minimum: 1, description: "Question number from task_view." },
		title: {
			type: "string",
			minLength: 1,
			description: "Optional decision title, defaulting to the first line of the question.",
		},
		decision: {
			type: "string",
			minLength: 1,
			preserveWhitespace: true,
			description: "Optional decision text, defaulting to the answer.",
		},
	},
	required: ["id", "number"],
	additionalProperties: false,
};
