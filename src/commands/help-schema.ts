import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { type Argument, type Command, Help, type Option } from "commander";
import { DEFAULT_STATUSES } from "../constants/index.ts";
import { FileSystem } from "../file-system/operations.ts";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";
import { getDecisionStatusValues } from "../utils/decision-status.ts";
import { quoteShellArgument } from "../utils/list-window.ts";
import { getPriorityLabels } from "../utils/priority-config.ts";
import { BACKLOG_CWD_ENV } from "../utils/runtime-cwd.ts";
import { getTaskTypeValues } from "../utils/task-type-config.ts";

export type ResolvableText = string | (() => string);

export interface HelpArgument {
	name: string;
	description: ResolvableText;
}

export interface HelpOption {
	flag: string;
	description: ResolvableText;
}

export interface HelpSchema {
	arguments?: HelpArgument[];
	options?: HelpOption[];
	markdownFlag?: string;
	notes?: ResolvableText[];
	examples?: ResolvableText[];
}

function resolveText(value: ResolvableText | undefined): string {
	if (value === undefined) return "";
	return typeof value === "function" ? value() : value;
}

function normalizeFlagName(flag: string): string {
	return flag.trim().replace(/^-+/, "");
}

function matchesOption(option: Option, targetFlag: string): boolean {
	const normalized = normalizeFlagName(targetFlag);
	const longName = option.long ? normalizeFlagName(option.long) : "";
	const shortName = option.short ? normalizeFlagName(option.short) : "";
	return normalized === longName || normalized === shortName;
}

function applyDynamicDescriptions(command: Command, schema: HelpSchema): void {
	if (schema.arguments) {
		for (const entry of schema.arguments) {
			const match = command.registeredArguments.find((arg: Argument) => arg.name() === entry.name);
			if (match) {
				match.description = resolveText(entry.description);
			}
		}
	}
	if (schema.options) {
		for (const entry of schema.options) {
			const match = command.options.find((opt: Option) => matchesOption(opt, entry.flag));
			if (match) {
				match.description = resolveText(entry.description);
			}
		}
	}
}

function renderAfterHelp(schema: HelpSchema): string {
	const notes: string[] = [];
	if (schema.markdownFlag) {
		const flagName = normalizeFlagName(schema.markdownFlag);
		notes.push(
			`Multi-line Markdown values need real newlines (a literal \\n is stored as text), e.g. --${flagName} $'First line\\nSecond line'`,
		);
	}
	for (const note of schema.notes ?? []) {
		const resolved = resolveText(note).trim();
		if (resolved) notes.push(renderConfiguredTaskIds(resolved));
	}

	const sections: string[] = [];
	if (notes.length > 0) {
		sections.push(["Notes:", ...notes.map((note) => `  - ${note}`)].join("\n"));
	}
	if (schema.examples && schema.examples.length > 0) {
		const examples = schema.examples.map((example) => {
			const text = typeof example === "string" ? renderConfiguredTaskIds(example) : example();
			return `  ${renderProjectCommands(text)}`;
		});
		sections.push(["Examples:", ...examples].join("\n"));
	}

	return sections.length > 0 ? `\n${sections.join("\n\n")}\n` : "";
}

export function addHelpSchema(command: Command, schema: HelpSchema): Command {
	applyDynamicDescriptions(command, schema);
	const baseHelp = new Help();
	command.configureHelp({
		visibleArguments(cmd) {
			applyDynamicDescriptions(cmd, schema);
			return baseHelp.visibleArguments(cmd);
		},
		visibleOptions(cmd) {
			applyDynamicDescriptions(cmd, schema);
			return baseHelp.visibleOptions(cmd);
		},
	});
	return command.addHelpText("after", () => renderAfterHelp(schema));
}

function stripYamlScalar(value: string): string {
	return value
		.trim()
		.replace(/^['"]|['"]$/g, "")
		.trim();
}

function parseFlowList(value: string): string[] | null {
	const trimmed = value.trim();
	if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
		return null;
	}

	return trimmed.slice(1, -1).split(",").map(stripYamlScalar).filter(Boolean);
}

function parseArrayFromConfig(content: string, keyName: string): string[] | null {
	const lines = content.split(/\r?\n/);
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index]?.trim() ?? "";
		if (!line || line.startsWith("#")) {
			continue;
		}
		const match = line.match(new RegExp(`^${keyName}\\s*:\\s*(.*)$`));
		if (!match) {
			continue;
		}

		const inlineValue = match[1] ?? "";
		const flowList = parseFlowList(inlineValue);
		if (flowList) {
			return flowList;
		}

		const blockValues: string[] = [];
		for (let blockIndex = index + 1; blockIndex < lines.length; blockIndex++) {
			const blockLine = lines[blockIndex] ?? "";
			const trimmedBlockLine = blockLine.trim();
			if (!trimmedBlockLine || trimmedBlockLine.startsWith("#")) {
				continue;
			}
			if (/^[A-Za-z_][A-Za-z0-9_]*\s*:/.test(trimmedBlockLine)) {
				break;
			}
			const itemMatch = trimmedBlockLine.match(/^-\s*(.+)$/);
			if (itemMatch?.[1]) {
				blockValues.push(stripYamlScalar(itemMatch[1]));
			}
		}
		return blockValues.filter(Boolean);
	}

	return null;
}

function parseStatusesFromConfig(content: string): string[] | null {
	return parseArrayFromConfig(content, "statuses");
}

function parsePrioritiesFromConfig(content: string): string[] | null {
	return parseArrayFromConfig(content, "priorities");
}

function parseTaskTypesFromConfig(content: string): string[] | null {
	return parseArrayFromConfig(content, "types");
}

function parseStringValueFromConfig(content: string, keys: string[]): string | null {
	for (const rawLine of content.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) {
			continue;
		}
		const colonIndex = line.indexOf(":");
		if (colonIndex === -1) {
			continue;
		}
		const key = line.slice(0, colonIndex).trim();
		if (!keys.includes(key)) {
			continue;
		}
		const value = stripYamlScalar(line.slice(colonIndex + 1));
		return value || null;
	}
	return null;
}

function findBacklogConfigPathSync(startDir: string): string | null {
	let current = startDir;
	while (current !== dirname(current)) {
		const resolution = resolveBacklogDirectory(current);
		if (resolution.configPath) {
			return resolution.configPath;
		}
		if (existsSync(join(current, ".git"))) {
			return null;
		}
		current = dirname(current);
	}
	return null;
}

function getRuntimeConfigStartDir(): string {
	const override = process.env[BACKLOG_CWD_ENV]?.trim();
	return override ? resolve(override) : process.cwd();
}

function includeDraftStatus(statuses: string[]): string[] {
	const normalizedStatuses = normalizeStatusValues(statuses);
	const hasDraft = normalizedStatuses.some((status) => status.toLowerCase() === "draft");
	return hasDraft ? normalizedStatuses : ["Draft", ...normalizedStatuses];
}

function normalizeStatusValues(statuses: string[]): string[] {
	return statuses.map((status) => status.trim()).filter(Boolean);
}

export function getCliStatusValues(options?: { includeDraft?: boolean }): string[] {
	let configuredStatuses: string[] = [...DEFAULT_STATUSES];
	const configPath = findBacklogConfigPathSync(getRuntimeConfigStartDir());
	if (configPath) {
		try {
			const parsed = parseStatusesFromConfig(readFileSync(configPath, "utf8"));
			if (parsed && parsed.length > 0) {
				configuredStatuses = parsed;
			}
		} catch {
			configuredStatuses = [...DEFAULT_STATUSES];
		}
	}

	const normalizedStatuses = normalizeStatusValues(configuredStatuses);
	return options?.includeDraft ? includeDraftStatus(normalizedStatuses) : normalizedStatuses;
}

export function getCliPriorityValues(): string[] {
	const configPath = findBacklogConfigPathSync(getRuntimeConfigStartDir());
	if (configPath) {
		try {
			const parsed = parsePrioritiesFromConfig(readFileSync(configPath, "utf8"));
			if (parsed && parsed.length > 0) {
				return getPriorityLabels(parsed);
			}
		} catch {
			return getPriorityLabels();
		}
	}
	return getPriorityLabels();
}

export function getCliTaskTypeValues(): string[] {
	const configPath = findBacklogConfigPathSync(getRuntimeConfigStartDir());
	if (configPath) {
		try {
			const parsed = parseTaskTypesFromConfig(readFileSync(configPath, "utf8"));
			return getTaskTypeValues(parsed);
		} catch {
			return getTaskTypeValues();
		}
	}
	return getTaskTypeValues();
}

export function getCliDecisionStatusValues(): string[] {
	const cwd = getRuntimeConfigStartDir();
	const configPath = findBacklogConfigPathSync(cwd);
	if (configPath) {
		try {
			return getDecisionStatusValues(new FileSystem(cwd).parseConfig(readFileSync(configPath, "utf8")));
		} catch {
			// Help still renders when config cannot be parsed; write commands report validation errors.
		}
	}
	return getDecisionStatusValues();
}

export function getCliTaskPrefix(): string {
	const configPath = findBacklogConfigPathSync(getRuntimeConfigStartDir());
	if (configPath) {
		try {
			return parseStringValueFromConfig(readFileSync(configPath, "utf8"), ["task_prefix", "taskPrefix"]) ?? "task";
		} catch {
			return "task";
		}
	}
	return "task";
}

export function taskIdExample(body: string): string {
	return `${getCliTaskPrefix().toUpperCase()}-${body}`;
}

/** Scope command lines and inline code in help and guides, leaving workspace operations at the root. */
export function renderProjectCommands(text: string): string {
	const project = process.env.BACKLOG_ACTIVE_SUBPROJECT;
	if (!project) return text;
	const scoped = text.replace(
		/(^|`)backlog (?!--project\b|init\b|workspace\b|(?:doc|decision) (?:promote|demote)\b)/gm,
		`$1backlog --project ${project} `,
	);

	// Groma and Backlog can name the same checkout differently. Both accept its path.
	const workspace = process.env.BACKLOG_SUPERPROJECT_ROOT;
	if (!workspace || project === ".") return scoped;
	const checkout = relative(workspace, getRuntimeConfigStartDir()).split(sep).join("/");
	return scoped.replace(
		/`groma (?=view |agent-instructions\b)/g,
		() => `\`groma --in ${quoteShellArgument(checkout)} `,
	);
}

export function renderConfiguredTaskIds(text: string): string {
	const taskTypes = getCliTaskTypeValues();
	const statuses = getCliStatusValues();
	const initialStatus = statuses[0] ?? "To Do";
	const activeStatus = statuses.length > 1 ? (statuses[1] ?? initialStatus) : initialStatus;
	const finalStatus = statuses[statuses.length - 1] ?? "Done";

	return text
		.replace(/\{\{STATUS_INITIAL\}\}/g, initialStatus)
		.replace(/\{\{STATUS_ACTIVE\}\}/g, activeStatus)
		.replace(/\{\{STATUS_FINAL\}\}/g, finalStatus)
		.replace(/\{\{TASK_TYPE:(\d+)\}\}/g, (_match, index: string) => {
			return JSON.stringify(taskTypes[Number(index) - 1] ?? "task");
		})
		.replace(/\{\{TASK_ID:(\d+(?:\.\d+)*)\}\}/g, (_match, body: string) => taskIdExample(body))
		.replace(/\b(?:BACK|TASK)-(\d+(?:\.\d+)*)\b/g, (_match, body: string) => taskIdExample(body));
}

export function choiceType(values: readonly string[], options?: { multiple?: boolean }): string {
	return `${options?.multiple ? "one or more of" : "one of"}: ${values.join(", ")}`;
}

export function statusType(options?: { includeDraft?: boolean; multiple?: boolean }): string {
	const prefix = options?.multiple ? "repeatable or comma-separated" : "case-insensitive";
	return `${getCliStatusValues(options).join(", ")} (${prefix})`;
}

export function decisionStatusType(): string {
	return getCliDecisionStatusValues().join(", ");
}

export function priorityType(): string {
	return getCliPriorityValues().join(", ");
}

export function taskType(options?: { multiple?: boolean }): string {
	const suffix = options?.multiple ? " (repeatable or comma-separated)" : "";
	return `${getCliTaskTypeValues().join(", ")}${suffix}`;
}
