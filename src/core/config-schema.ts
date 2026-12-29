import { DEFAULT_INIT_CONFIG } from "../constants/index.ts";
import type { BacklogConfig } from "../types/index.ts";
import { getDecisionStatusValues } from "../utils/decision-status.ts";
import { getPriorityLabels } from "../utils/priority-config.ts";
import { getTaskTypeValues } from "../utils/task-type-config.ts";

export type ConfigMutabilityTier = "browser-safe" | "cli-only" | "init-only" | "managed";

export const CONFIG_GET_KEYS = [
	"defaultEditor",
	"projectName",
	"defaultAssignee",
	"defaultStatus",
	"statuses",
	"decisionStatuses",
	"labels",
	"priorities",
	"types",
	"milestones",
	"definitionOfDone",
	"dateFormat",
	"maxColumnWidth",
	"defaultPort",
	"autoOpenBrowser",
	"hideEmptyColumns",
	"remoteOperations",
	"autoCommit",
	"filesystemOnly",
	"bypassGitHooks",
	"zeroPaddedIds",
	"autoAssignDocumentIds",
	"checkActiveBranches",
	"activeBranchDays",
] as const;

export const CONFIG_SET_KEYS = [
	"defaultEditor",
	"projectName",
	"defaultAssignee",
	"defaultStatus",
	"dateFormat",
	"maxColumnWidth",
	"autoOpenBrowser",
	"hideEmptyColumns",
	"defaultPort",
	"remoteOperations",
	"autoCommit",
	"filesystemOnly",
	"bypassGitHooks",
	"zeroPaddedIds",
	"autoAssignDocumentIds",
	"checkActiveBranches",
	"activeBranchDays",
] as const;

export const BROWSER_MUTABLE_CONFIG_KEYS = [
	"projectName",
	"dateFormat",
	"autoCommit",
	"remoteOperations",
	"defaultStatus",
	"definitionOfDone",
	"defaultPort",
	"autoOpenBrowser",
	"hideEmptyColumns",
	"maxColumnWidth",
	"zeroPaddedIds",
] as const;

export const CONFIG_AVAILABLE_KEYS = `Available keys: ${CONFIG_GET_KEYS.join(", ")}`;

export type ConfigGetKey = (typeof CONFIG_GET_KEYS)[number];
export type ConfigSetKey = (typeof CONFIG_SET_KEYS)[number];
export type BrowserMutableConfigKey = (typeof BROWSER_MUTABLE_CONFIG_KEYS)[number];

export interface ConfigKeyDescriptor {
	tier: ConfigMutabilityTier;
	cliReadable: boolean;
	cliMutable: boolean;
	browserMutable: boolean;
}

export const CONFIG_SCHEMA: Record<string, ConfigKeyDescriptor> = {
	projectName: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	defaultStatus: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	dateFormat: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	maxColumnWidth: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	defaultPort: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	autoOpenBrowser: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	hideEmptyColumns: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	remoteOperations: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	autoCommit: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	zeroPaddedIds: { tier: "browser-safe", cliReadable: true, cliMutable: true, browserMutable: true },
	definitionOfDone: { tier: "browser-safe", cliReadable: true, cliMutable: false, browserMutable: true },
	defaultEditor: { tier: "cli-only", cliReadable: true, cliMutable: true, browserMutable: false },
	defaultAssignee: { tier: "cli-only", cliReadable: true, cliMutable: true, browserMutable: false },
	filesystemOnly: { tier: "cli-only", cliReadable: true, cliMutable: true, browserMutable: false },
	bypassGitHooks: { tier: "cli-only", cliReadable: true, cliMutable: true, browserMutable: false },
	autoAssignDocumentIds: { tier: "cli-only", cliReadable: true, cliMutable: true, browserMutable: false },
	checkActiveBranches: { tier: "cli-only", cliReadable: true, cliMutable: true, browserMutable: false },
	activeBranchDays: { tier: "cli-only", cliReadable: true, cliMutable: true, browserMutable: false },
	onStatusChange: { tier: "cli-only", cliReadable: false, cliMutable: false, browserMutable: false },
	browserHostname: { tier: "cli-only", cliReadable: false, cliMutable: false, browserMutable: false },
	statuses: { tier: "managed", cliReadable: true, cliMutable: false, browserMutable: false },
	decisionStatuses: { tier: "managed", cliReadable: true, cliMutable: false, browserMutable: false },
	labels: { tier: "managed", cliReadable: true, cliMutable: false, browserMutable: false },
	priorities: { tier: "managed", cliReadable: true, cliMutable: false, browserMutable: false },
	types: { tier: "managed", cliReadable: true, cliMutable: false, browserMutable: false },
	milestones: { tier: "managed", cliReadable: true, cliMutable: false, browserMutable: false },
	projects: { tier: "managed", cliReadable: false, cliMutable: false, browserMutable: false },
	taskPrefix: { tier: "init-only", cliReadable: false, cliMutable: false, browserMutable: false },
	prefixes: { tier: "init-only", cliReadable: false, cliMutable: false, browserMutable: false },
};

const LINE_BREAK_PATTERN = /[\r\n\u2028\u2029]/;

export function isValidSingleLineText(value: unknown): value is string {
	return typeof value === "string" && !LINE_BREAK_PATTERN.test(value);
}

export function isValidProjectName(value: unknown): value is string {
	return isValidSingleLineText(value) && value.trim().length > 0;
}

export function isValidPortNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 65535;
}

/**
 * Enabling filesystemOnly disables all Git-dependent settings consistently across CLI and init.
 */
export function applyFilesystemOnlyCascade<
	T extends {
		filesystemOnly?: boolean;
		checkActiveBranches?: boolean;
		remoteOperations?: boolean;
		autoCommit?: boolean;
		bypassGitHooks?: boolean;
	},
>(target: T, enabled: boolean): T {
	if (!enabled) {
		return { ...target, filesystemOnly: false };
	}
	return {
		...target,
		filesystemOnly: true,
		checkActiveBranches: false,
		remoteOperations: false,
		autoCommit: false,
		bypassGitHooks: false,
	};
}

/** Only expose the settings printed by the CLI. Keep the order of the plain list. */
export function configReadValues(config: BacklogConfig, milestoneIds: string[] = []) {
	return {
		projectName: config.projectName,
		defaultEditor: config.defaultEditor || null,
		defaultAssignee: config.defaultAssignee ?? [],
		defaultStatus: config.defaultStatus || null,
		statuses: config.statuses,
		decisionStatuses: getDecisionStatusValues(config),
		labels: config.labels,
		priorities: getPriorityLabels(config),
		types: getTaskTypeValues(config),
		milestones: milestoneIds,
		definitionOfDone: config.definitionOfDone ?? [],
		dateFormat: config.dateFormat,
		maxColumnWidth: config.maxColumnWidth ?? null,
		autoOpenBrowser: config.autoOpenBrowser ?? null,
		hideEmptyColumns: config.hideEmptyColumns ?? false,
		defaultPort: config.defaultPort ?? null,
		remoteOperations: config.remoteOperations ?? null,
		autoCommit: config.autoCommit ?? null,
		filesystemOnly: config.filesystemOnly ?? false,
		bypassGitHooks: config.bypassGitHooks ?? null,
		zeroPaddedIds: config.zeroPaddedIds ?? null,
		taskPrefix: config.prefixes?.task || "task",
		autoAssignDocumentIds: config.autoAssignDocumentIds ?? false,
		checkActiveBranches: config.checkActiveBranches ?? true,
		activeBranchDays: config.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays,
	} satisfies Record<ConfigGetKey | "taskPrefix", string | string[] | number | boolean | null>;
}

export type ConfigReadValues = ReturnType<typeof configReadValues>;

export function formatConfigGetValue(values: ConfigReadValues, key: ConfigGetKey): string {
	const value = values[key];
	if (key === "zeroPaddedIds" && value === null) return "(disabled)";
	return Array.isArray(value) ? value.join(", ") : String(value ?? "");
}

export function formatConfigListLines(config: BacklogConfig, milestoneIds: string[]): string[] {
	const values = configReadValues(config, milestoneIds);
	const display = {
		...values,
		maxColumnWidth: values.maxColumnWidth || null,
		hideEmptyColumns: config.hideEmptyColumns,
		zeroPaddedIds: values.zeroPaddedIds ?? "(disabled)",
		taskPrefix: `${values.taskPrefix} (read-only)`,
	};

	const lines = ["Configuration:"];
	for (const [key, value] of Object.entries(display)) {
		const text = Array.isArray(value) ? `[${value.join(", ")}]` : (value ?? "(not set)");
		lines.push(`  ${key}: ${text}`);
	}
	return lines;
}

function parseCliBoolean(value: string): boolean | null {
	const normalized = value.toLowerCase();
	if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
	if (normalized === "false" || normalized === "0" || normalized === "no") return false;
	return null;
}

function parseDelimitedAssignees(value: string): string[] | undefined {
	const items = value
		.split(",")
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
	return items.length > 0 ? items : undefined;
}

const MANAGED_LIST_KEYS = new Set(["statuses", "decisionStatuses", "labels", "types", "priorities"]);

function managedOrInitRefusal(key: string): string[] | null {
	if (key === "projects") {
		return [
			"projects cannot be set directly.",
			"Manage workspace projects with `backlog workspace add`, `backlog workspace list`, and `backlog workspace remove`.",
		];
	}
	if (key === "milestones") {
		return [
			"milestones cannot be set directly.",
			"Use milestone files via milestone commands (e.g. `backlog milestone list`, `backlog milestone add`).",
		];
	}
	if (key === "definitionOfDone") {
		return [
			"definitionOfDone cannot be set directly.",
			"Use `backlog config` for interactive editing, update the project config file (`backlog/config.yml`, `.backlog/config.yml`, or `backlog.config.yml`), or use Web UI Settings.",
		];
	}
	if (MANAGED_LIST_KEYS.has(key)) {
		return [
			`${key} cannot be set directly. View current values with 'backlog config get ${key}'.`,
			"Edit the list in the project config file (`backlog/config.yml`, `.backlog/config.yml`, or `backlog.config.yml`) directly.",
		];
	}
	if (key === "taskPrefix" || key === "prefixes") {
		return [
			"Task prefix cannot be changed after initialization.",
			"The prefix is set during 'backlog init' and is permanent to avoid breaking existing task IDs.",
		];
	}
	return null;
}

export type CliConfigSetResult =
	{ ok: true; next: BacklogConfig; requiresEditorValidation?: string } | { ok: false; errorLines: string[] };

const CLI_BOOLEAN_FIELDS = [
	"autoOpenBrowser",
	"hideEmptyColumns",
	"remoteOperations",
	"autoCommit",
	"bypassGitHooks",
	"autoAssignDocumentIds",
	"checkActiveBranches",
] as const;

export function applyCliConfigSet(current: BacklogConfig, key: string, value: string): CliConfigSetResult {
	const refusal = managedOrInitRefusal(key);
	if (refusal) {
		return { ok: false, errorLines: refusal };
	}

	if ((CLI_BOOLEAN_FIELDS as readonly string[]).includes(key)) {
		const parsed = parseCliBoolean(value);
		if (parsed === null) {
			return { ok: false, errorLines: [`${key} must be true or false`] };
		}
		return { ok: true, next: { ...current, [key]: parsed } };
	}

	switch (key) {
		case "defaultEditor":
			return {
				ok: true,
				next: { ...current, defaultEditor: value },
				...(value ? { requiresEditorValidation: value } : {}),
			};
		case "projectName":
			return { ok: true, next: { ...current, projectName: value } };
		case "defaultAssignee":
			return { ok: true, next: { ...current, defaultAssignee: parseDelimitedAssignees(value) } };
		case "defaultStatus":
			return { ok: true, next: { ...current, defaultStatus: value } };
		case "dateFormat":
			return { ok: true, next: { ...current, dateFormat: value } };
		case "maxColumnWidth": {
			const width = Number.parseInt(value, 10);
			if (Number.isNaN(width) || width <= 0) {
				return { ok: false, errorLines: ["maxColumnWidth must be a positive number"] };
			}
			return { ok: true, next: { ...current, maxColumnWidth: width } };
		}
		case "defaultPort": {
			const port = Number.parseInt(value, 10);
			if (Number.isNaN(port) || port < 1 || port > 65535) {
				return { ok: false, errorLines: ["defaultPort must be a valid port number (1-65535)"] };
			}
			return { ok: true, next: { ...current, defaultPort: port } };
		}
		case "filesystemOnly": {
			const parsed = parseCliBoolean(value);
			if (parsed === null) {
				return { ok: false, errorLines: ["filesystemOnly must be true or false"] };
			}
			return { ok: true, next: applyFilesystemOnlyCascade(current, parsed) };
		}
		case "zeroPaddedIds": {
			const padding = Number.parseInt(value, 10);
			if (Number.isNaN(padding) || padding < 0) {
				return { ok: false, errorLines: ["zeroPaddedIds must be a non-negative number."] };
			}
			return { ok: true, next: { ...current, zeroPaddedIds: padding > 0 ? padding : undefined } };
		}
		case "activeBranchDays": {
			const days = Number.parseInt(value, 10);
			if (Number.isNaN(days) || days < 0) {
				return { ok: false, errorLines: ["activeBranchDays must be a non-negative number."] };
			}
			return { ok: true, next: { ...current, activeBranchDays: days } };
		}
		default:
			return { ok: false, errorLines: [`Unknown config key: ${key}`, CONFIG_AVAILABLE_KEYS] };
	}
}

function isValidBrowserConfigField(field: BrowserMutableConfigKey, value: unknown): boolean {
	switch (field) {
		case "projectName":
			return isValidProjectName(value);
		case "dateFormat":
		case "defaultStatus":
			return isValidSingleLineText(value);
		case "definitionOfDone":
			return Array.isArray(value) && value.every((item) => typeof item === "string");
		case "defaultPort":
			return isValidPortNumber(value);
		case "maxColumnWidth":
			return typeof value === "number" && Number.isInteger(value) && value > 0;
		case "zeroPaddedIds":
			return typeof value === "number" && Number.isInteger(value) && value >= 0;
		case "autoCommit":
		case "remoteOperations":
		case "autoOpenBrowser":
		case "hideEmptyColumns":
			return typeof value === "boolean";
	}
}

export function applyBrowserConfigUpdates(
	current: BacklogConfig,
	input: unknown,
): { ok: true; next: BacklogConfig } | { ok: false; error: string } {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		return { ok: false, error: "Invalid configuration" };
	}

	const record = input as Record<string, unknown>;
	const updated: BacklogConfig = { ...current };
	for (const field of BROWSER_MUTABLE_CONFIG_KEYS) {
		if (!Object.hasOwn(record, field)) continue;
		const value = record[field];
		if (!isValidBrowserConfigField(field, value)) {
			return { ok: false, error: `Invalid ${field}` };
		}
		(updated as unknown as Record<string, unknown>)[field] = value;
	}

	return { ok: true, next: updated };
}
