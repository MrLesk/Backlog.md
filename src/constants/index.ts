import { DEFAULT_BROWSER_HOSTNAME } from "../utils/browser-host.ts";

/** Bump only when project data needs a migration. CLI and instruction releases are independent. */
export const BACKLOG_DATA_VERSION = "v2.0.2";

/**
 * Default directory structure for backlog projects
 */
export const DEFAULT_DIRECTORIES = {
	/** Main backlog directory */
	BACKLOG: "backlog",
	/** Hidden backlog directory */
	HIDDEN_BACKLOG: ".backlog",
	/** Active tasks directory */
	TASKS: "tasks",
	/** Completed tasks directory */
	COMPLETED: "completed",
	/** Draft tasks directory */
	DRAFTS: "drafts",
	/** Archive root directory */
	ARCHIVE: "archive",
	/** Archived tasks directory */
	ARCHIVE_TASKS: "archive/tasks",
	/** Archived drafts directory */
	ARCHIVE_DRAFTS: "archive/drafts",
	/** Archived milestones directory */
	ARCHIVE_MILESTONES: "archive/milestones",
	/** Archived documents directory. A document keeps the relative path it had under the docs directory. */
	ARCHIVE_DOCS: "archive/docs",
	/** Documentation directory */
	DOCS: "docs",
	/** Decision logs directory */
	DECISIONS: "decisions",
	/** Archived decisions directory. Decisions are stored flat, so a decision keeps its file name. */
	ARCHIVE_DECISIONS: "archive/decisions",
	/** Milestones directory */
	MILESTONES: "milestones",
} as const;

/**
 * Default configuration file names
 */
export const DEFAULT_FILES = {
	/** Main configuration file */
	CONFIG: "config.yml",
	/** Alternate config filename accepted for discovery */
	CONFIG_YAML: "config.yaml",
	/** Root-level backlog configuration file */
	ROOT_CONFIG: "backlog.config.yml",
} as const;

/**
 * Default task statuses
 */
export const DEFAULT_STATUSES = ["To Do", "In Progress", "Done"] as const;
export const DEFAULT_DECISION_STATUSES = ["proposed", "accepted", "rejected", "superseded"] as const;

/**
 * Fallback status when no default is configured
 */
export const FALLBACK_STATUS = "To Do";

/**
 * Default task types, used when no `types` are configured
 */
export const DEFAULT_TASK_TYPES = ["bug", "feature", "enhancement", "task", "chore", "docs", "spike"] as const;

/**
 * Maximum width for wrapped text lines in UI components
 */
export const WRAP_LIMIT = 72;

/**
 * Default values for advanced configuration options used during project initialization.
 * Shared between CLI and browser wizard to ensure consistent defaults.
 */
export const DEFAULT_INIT_CONFIG = {
	checkActiveBranches: true,
	remoteOperations: true,
	activeBranchDays: 0,
	bypassGitHooks: false,
	autoCommit: false,
	filesystemOnly: false,
	zeroPaddedIds: undefined as number | undefined,
	defaultEditor: undefined as string | undefined,
	defaultPort: 6420,
	browserHostname: DEFAULT_BROWSER_HOSTNAME,
	autoOpenBrowser: true,
} as const;

export * from "../guidelines/index.ts";
