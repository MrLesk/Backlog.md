import { basename } from "node:path";
import {
	type AgentInstructionWriteResult,
	addAgentInstructions,
	resolveInitAgentInstructionFiles,
} from "../agent-instructions.ts";
import { DEFAULT_INIT_CONFIG } from "../constants/index.ts";
import type { BacklogConfig } from "../types/index.ts";
import { normalizeProjectBacklogDirectory } from "../utils/backlog-directory.ts";
import { normalizeBrowserHostname } from "../utils/browser-host.ts";
import { getTaskPrefixError } from "../utils/prefix-config.ts";
import type { Core } from "./backlog.ts";
import { applyFilesystemOnlyCascade } from "./config-schema.ts";

/** At a filesystem root the folder name is empty, so the user must supply one. */
export function defaultProjectName(folder: string, config?: BacklogConfig | null): string {
	return config?.projectName || basename(folder);
}

export function formatAgentInstructionResults(results: AgentInstructionWriteResult[]): string {
	const labels: Array<[AgentInstructionWriteResult["action"], string]> = [
		["created", "Created"],
		["updated", "Updated"],
		["unchanged", "Unchanged"],
	];

	return labels
		.map(([action, label]) => {
			const fileNames = results.filter((result) => result.action === action).map((result) => result.fileName);
			return fileNames.length > 0 ? `${label}: ${fileNames.join(", ")}` : null;
		})
		.filter((line): line is string => line !== null)
		.join("\n");
}

export interface InitializeProjectOptions {
	projectName: string;
	backlogDirectory?: string;
	backlogDirectorySource?: "backlog" | ".backlog" | "custom";
	configLocation?: "folder" | "root";
	filesystemOnly?: boolean;
	advancedConfig?: {
		checkActiveBranches?: boolean;
		remoteOperations?: boolean;
		activeBranchDays?: number;
		bypassGitHooks?: boolean;
		autoCommit?: boolean;
		zeroPaddedIds?: number;
		defaultEditor?: string;
		definitionOfDone?: string[];
		defaultPort?: number;
		autoOpenBrowser?: boolean;
		/** Custom task prefix (e.g., "JIRA"). Only set during first init, read-only after. */
		taskPrefix?: string;
	};
	/** Existing config for re-initialization */
	existingConfig?: BacklogConfig | null;
}

export interface InitializeProjectResult {
	success: boolean;
	projectName: string;
	isReInitialization: boolean;
	config: BacklogConfig;
	agentFilesSummary?: string;
	agentInstructionResults: AgentInstructionWriteResult[];
}

/**
 * Core initialization logic shared between CLI and browser.
 * Both CLI and browser validate input before calling this function.
 */
export async function initializeProject(
	core: Core,
	options: InitializeProjectOptions,
): Promise<InitializeProjectResult> {
	const { projectName, advancedConfig = {}, existingConfig, filesystemOnly = false } = options;

	const isReInitialization = !!existingConfig;
	const taskPrefixError = getTaskPrefixError(advancedConfig.taskPrefix ?? "");
	if (taskPrefixError) {
		throw new Error(taskPrefixError);
	}
	const projectRoot = core.filesystem.rootDir;
	const effectiveFilesystemOnly = filesystemOnly || existingConfig?.filesystemOnly === true;
	const normalizedAdvancedConfig = effectiveFilesystemOnly
		? applyFilesystemOnlyCascade(advancedConfig, true)
		: advancedConfig;
	const hasDefaultEditorOverride = Object.hasOwn(normalizedAdvancedConfig, "defaultEditor");
	const hasZeroPaddedIdsOverride = Object.hasOwn(normalizedAdvancedConfig, "zeroPaddedIds");
	const hasDefinitionOfDoneOverride = Object.hasOwn(normalizedAdvancedConfig, "definitionOfDone");

	const d = DEFAULT_INIT_CONFIG;
	const baseConfig: BacklogConfig = {
		projectName,
		statuses: ["To Do", "In Progress", "Done"],
		labels: [],
		defaultStatus: "To Do",
		dateFormat: "yyyy-mm-dd",
		maxColumnWidth: 20,
		filesystemOnly: effectiveFilesystemOnly || d.filesystemOnly,
		autoCommit: normalizedAdvancedConfig.autoCommit ?? existingConfig?.autoCommit ?? d.autoCommit,
		remoteOperations:
			normalizedAdvancedConfig.remoteOperations ?? existingConfig?.remoteOperations ?? d.remoteOperations,
		bypassGitHooks: normalizedAdvancedConfig.bypassGitHooks ?? existingConfig?.bypassGitHooks ?? d.bypassGitHooks,
		checkActiveBranches:
			normalizedAdvancedConfig.checkActiveBranches ?? existingConfig?.checkActiveBranches ?? d.checkActiveBranches,
		activeBranchDays:
			normalizedAdvancedConfig.activeBranchDays ?? existingConfig?.activeBranchDays ?? d.activeBranchDays,
		defaultPort: normalizedAdvancedConfig.defaultPort ?? existingConfig?.defaultPort ?? d.defaultPort,
		autoOpenBrowser: normalizedAdvancedConfig.autoOpenBrowser ?? existingConfig?.autoOpenBrowser ?? d.autoOpenBrowser,
		prefixes: existingConfig?.prefixes || {
			task: normalizedAdvancedConfig.taskPrefix || "task",
		},
	};
	const config: BacklogConfig = {
		...baseConfig,
		...(existingConfig ?? {}),
		projectName,
		filesystemOnly: effectiveFilesystemOnly || d.filesystemOnly,
		autoCommit: normalizedAdvancedConfig.autoCommit ?? existingConfig?.autoCommit ?? d.autoCommit,
		remoteOperations:
			normalizedAdvancedConfig.remoteOperations ?? existingConfig?.remoteOperations ?? d.remoteOperations,
		bypassGitHooks: normalizedAdvancedConfig.bypassGitHooks ?? existingConfig?.bypassGitHooks ?? d.bypassGitHooks,
		checkActiveBranches:
			normalizedAdvancedConfig.checkActiveBranches ?? existingConfig?.checkActiveBranches ?? d.checkActiveBranches,
		activeBranchDays:
			normalizedAdvancedConfig.activeBranchDays ?? existingConfig?.activeBranchDays ?? d.activeBranchDays,
		defaultPort: normalizedAdvancedConfig.defaultPort ?? existingConfig?.defaultPort ?? d.defaultPort,
		browserHostname: normalizeBrowserHostname(existingConfig?.browserHostname ?? d.browserHostname),
		autoOpenBrowser: normalizedAdvancedConfig.autoOpenBrowser ?? existingConfig?.autoOpenBrowser ?? d.autoOpenBrowser,
		prefixes: existingConfig?.prefixes || {
			task: normalizedAdvancedConfig.taskPrefix || "task",
		},
		...(hasDefaultEditorOverride && normalizedAdvancedConfig.defaultEditor
			? { defaultEditor: normalizedAdvancedConfig.defaultEditor }
			: {}),
		...(hasZeroPaddedIdsOverride &&
		typeof normalizedAdvancedConfig.zeroPaddedIds === "number" &&
		normalizedAdvancedConfig.zeroPaddedIds > 0
			? { zeroPaddedIds: normalizedAdvancedConfig.zeroPaddedIds }
			: {}),
		...(hasDefinitionOfDoneOverride && Array.isArray(normalizedAdvancedConfig.definitionOfDone)
			? { definitionOfDone: [...normalizedAdvancedConfig.definitionOfDone] }
			: {}),
	};
	if (hasDefaultEditorOverride && !normalizedAdvancedConfig.defaultEditor) {
		delete config.defaultEditor;
	}
	if (
		hasZeroPaddedIdsOverride &&
		!(typeof normalizedAdvancedConfig.zeroPaddedIds === "number" && normalizedAdvancedConfig.zeroPaddedIds > 0)
	) {
		delete config.zeroPaddedIds;
	}
	if (hasDefinitionOfDoneOverride && !Array.isArray(normalizedAdvancedConfig.definitionOfDone)) {
		delete config.definitionOfDone;
	}

	if (isReInitialization) {
		await core.filesystem.saveConfig(config);
	} else {
		const normalizedBacklogDirectory = normalizeProjectBacklogDirectory(options.backlogDirectory);
		const inferredBacklogDirectorySource = normalizedBacklogDirectory
			? normalizedBacklogDirectory === ".backlog"
				? ".backlog"
				: normalizedBacklogDirectory === "backlog"
					? "backlog"
					: "custom"
			: undefined;
		if (
			options.backlogDirectorySource &&
			inferredBacklogDirectorySource &&
			options.backlogDirectorySource !== inferredBacklogDirectorySource
		) {
			throw new Error("Backlog directory source and backlog directory value must agree.");
		}
		const effectiveBacklogDirectorySource = options.backlogDirectorySource ?? inferredBacklogDirectorySource;
		if (effectiveBacklogDirectorySource === "custom" && !normalizedBacklogDirectory) {
			throw new Error("Backlog directory must be a valid project-relative path.");
		}
		const effectiveConfigLocation =
			options.configLocation ?? (effectiveBacklogDirectorySource === "custom" ? "root" : "folder");
		if (effectiveBacklogDirectorySource === "custom" && effectiveConfigLocation !== "root") {
			throw new Error("Custom backlog directories require root config discovery.");
		}
		const selectedBacklogDirectory =
			normalizedBacklogDirectory ?? (effectiveBacklogDirectorySource === ".backlog" ? ".backlog" : "backlog");
		core.filesystem.setBacklogDirectory(selectedBacklogDirectory);
		core.filesystem.setConfigLocation(effectiveConfigLocation);
		await core.filesystem.ensureBacklogStructure();
		// An existing collection needs the same review as an older project.
		const unreadable: string[] = [];
		const existingDocs = await core.filesystem.listDocuments(unreadable);
		config.autoAssignDocumentIds = !unreadable.length && !existingDocs.some((doc) => doc.kind === "file");
		await core.filesystem.saveConfig(config);
		await core.ensureConfigLoaded();
	}

	const targetInstructionFiles = resolveInitAgentInstructionFiles(projectRoot);
	const agentInstructionResults = await addAgentInstructions(
		projectRoot,
		core.gitOps,
		targetInstructionFiles,
		config.autoCommit,
	);
	const agentFilesSummary = formatAgentInstructionResults(agentInstructionResults);

	return {
		success: true,
		projectName,
		isReInitialization,
		config,
		agentFilesSummary: agentFilesSummary || undefined,
		agentInstructionResults,
	};
}
