import { readFileSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES } from "../constants/index.ts";

export type BacklogDirectorySource = "backlog" | ".backlog" | "custom";
export type BacklogConfigSource = "folder" | "root";

export interface BacklogDirectoryResolution {
	projectRoot: string;
	backlogDir: string | null;
	backlogPath: string | null;
	source: BacklogDirectorySource | null;
	configPath: string | null;
	configSource: BacklogConfigSource | null;
	rootConfigPath: string;
	rootConfigExists: boolean;
}

interface BacklogConfigMetadata {
	projectName: string | null;
	backlogDirectory: string | null;
	hasSubprojects: boolean;
}

function directoryExists(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}

function fileExists(path: string): boolean {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
}

function parseBacklogConfigMetadata(content: string): BacklogConfigMetadata {
	let projectName: string | null = null;
	let backlogDirectory: string | null = null;
	let hasSubprojects = false;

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
		const value = line
			.slice(colonIndex + 1)
			.trim()
			.replace(/^['"]|['"]$/g, "");
		if (key === "project_name" && value) {
			projectName = value;
			continue;
		}
		if (key === "projects") {
			hasSubprojects = true;
			continue;
		}
		if (key === "backlog_directory") {
			backlogDirectory = normalizeProjectBacklogDirectory(value);
		}
	}
	return { projectName, backlogDirectory, hasSubprojects };
}

function readRootBacklogConfigMetadata(rootConfigPath: string): BacklogConfigMetadata | null {
	if (!fileExists(rootConfigPath)) {
		return null;
	}
	try {
		const metadata = parseBacklogConfigMetadata(readFileSync(rootConfigPath, "utf8"));
		return metadata.projectName || metadata.hasSubprojects ? metadata : null;
	} catch {
		return null;
	}
}

function resolveFolderConfigPath(backlogPath: string): string | null {
	const primary = join(backlogPath, DEFAULT_FILES.CONFIG);
	if (fileExists(primary)) {
		return primary;
	}
	const alternate = join(backlogPath, DEFAULT_FILES.CONFIG_YAML);
	return fileExists(alternate) ? alternate : null;
}

function resolveBuiltInBacklogDirectory(projectRoot: string): {
	backlogDir: string;
	backlogPath: string;
	source: "backlog" | ".backlog";
} | null {
	const defaultBacklogPath = join(projectRoot, DEFAULT_DIRECTORIES.BACKLOG);
	const hiddenBacklogPath = join(projectRoot, DEFAULT_DIRECTORIES.HIDDEN_BACKLOG);
	const defaultBacklogExists = directoryExists(defaultBacklogPath);
	const hiddenBacklogExists = directoryExists(hiddenBacklogPath);
	const defaultConfigPath = defaultBacklogExists ? resolveFolderConfigPath(defaultBacklogPath) : null;
	const hiddenConfigPath = hiddenBacklogExists ? resolveFolderConfigPath(hiddenBacklogPath) : null;

	if (defaultConfigPath) {
		return {
			backlogDir: DEFAULT_DIRECTORIES.BACKLOG,
			backlogPath: defaultBacklogPath,
			source: "backlog",
		};
	}

	if (hiddenConfigPath) {
		return {
			backlogDir: DEFAULT_DIRECTORIES.HIDDEN_BACKLOG,
			backlogPath: hiddenBacklogPath,
			source: ".backlog",
		};
	}

	if (defaultBacklogExists) {
		return {
			backlogDir: DEFAULT_DIRECTORIES.BACKLOG,
			backlogPath: defaultBacklogPath,
			source: "backlog",
		};
	}

	if (hiddenBacklogExists) {
		return {
			backlogDir: DEFAULT_DIRECTORIES.HIDDEN_BACKLOG,
			backlogPath: hiddenBacklogPath,
			source: ".backlog",
		};
	}

	return null;
}

export function resolveBacklogDirectoryFromRootConfig(
	projectRoot: string,
	backlogDirectory: string | null | undefined,
	allowMissingBuiltIn = false,
): BacklogDirectoryResolution {
	const rootConfigPath = join(projectRoot, DEFAULT_FILES.ROOT_CONFIG);
	const configuredBacklogDir = normalizeProjectBacklogDirectory(backlogDirectory);
	if (configuredBacklogDir) {
		const configuredBacklogPath = join(projectRoot, configuredBacklogDir);
		const configuredSource: BacklogDirectorySource =
			configuredBacklogDir === DEFAULT_DIRECTORIES.BACKLOG
				? "backlog"
				: configuredBacklogDir === DEFAULT_DIRECTORIES.HIDDEN_BACKLOG
					? ".backlog"
					: "custom";
		return {
			projectRoot,
			backlogDir: configuredBacklogDir,
			backlogPath: configuredBacklogPath,
			source: configuredSource,
			configPath: rootConfigPath,
			configSource: "root",
			rootConfigPath,
			rootConfigExists: true,
		};
	}

	const builtIn = resolveBuiltInBacklogDirectory(projectRoot);
	if (builtIn) {
		return {
			projectRoot,
			backlogDir: builtIn.backlogDir,
			backlogPath: builtIn.backlogPath,
			source: builtIn.source,
			configPath: rootConfigPath,
			configSource: "root",
			rootConfigPath,
			rootConfigExists: true,
		};
	}

	if (allowMissingBuiltIn) {
		return {
			projectRoot,
			backlogDir: DEFAULT_DIRECTORIES.BACKLOG,
			backlogPath: join(projectRoot, DEFAULT_DIRECTORIES.BACKLOG),
			source: "backlog",
			configPath: rootConfigPath,
			configSource: "root",
			rootConfigPath,
			rootConfigExists: true,
		};
	}

	return {
		projectRoot,
		backlogDir: null,
		backlogPath: null,
		source: null,
		configPath: null,
		configSource: null,
		rootConfigPath,
		rootConfigExists: true,
	};
}

export function normalizeProjectBacklogDirectory(value: string | null | undefined): string | null {
	const trimmed = String(value ?? "").trim();
	if (!trimmed) {
		return null;
	}
	if (/^(?:[a-zA-Z]:)?[\\/]/.test(trimmed)) {
		return null;
	}

	const normalized = normalize(trimmed).replace(/\\/g, "/").replace(/\/+$/g, "");
	if (!normalized || normalized === ".") {
		return null;
	}
	if (normalized === ".." || normalized.startsWith("../")) {
		return null;
	}
	return normalized;
}

/** A root config without a folder choice may select a built-in folder that a workspace is about to create. */
export function hasAutomaticProjectDirectory(projectRoot: string): boolean {
	const metadata = readRootBacklogConfigMetadata(join(projectRoot, DEFAULT_FILES.ROOT_CONFIG));
	return metadata !== null && !metadata.backlogDirectory;
}

export function resolveBacklogDirectory(projectRoot: string): BacklogDirectoryResolution {
	const rootConfigPath = join(projectRoot, DEFAULT_FILES.ROOT_CONFIG);
	const rootConfigExists = fileExists(rootConfigPath);

	if (rootConfigExists) {
		const metadata = readRootBacklogConfigMetadata(rootConfigPath);
		if (metadata) {
			return resolveBacklogDirectoryFromRootConfig(projectRoot, metadata.backlogDirectory, metadata.hasSubprojects);
		}
	}

	const builtIn = resolveBuiltInBacklogDirectory(projectRoot);
	if (!builtIn) {
		return {
			projectRoot,
			backlogDir: null,
			backlogPath: null,
			source: null,
			configPath: null,
			configSource: null,
			rootConfigPath,
			rootConfigExists,
		};
	}

	const folderConfigPath = resolveFolderConfigPath(builtIn.backlogPath);
	return {
		projectRoot,
		backlogDir: builtIn.backlogDir,
		backlogPath: builtIn.backlogPath,
		source: builtIn.source,
		configPath: folderConfigPath,
		configSource: folderConfigPath ? "folder" : null,
		rootConfigPath,
		rootConfigExists,
	};
}
