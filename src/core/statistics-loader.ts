import { DEFAULT_STATUSES } from "../constants/index.ts";
import { readWorkspaceProjects, resolveSuperprojectRoot } from "../file-system/workspace.ts";
import type { BacklogConfig, Task } from "../types/index.ts";
import { resolveBacklogDirectory } from "../utils/backlog-directory.ts";
import { subtreeProjectsOfScope } from "../utils/subproject-tree.ts";
import { Core } from "./backlog.ts";
import type { TaskCorpusSnapshot } from "./content-store.ts";
import {
	computeProjectStatistics,
	computeWorkspaceStatistics,
	type ProjectStatisticsInput,
	type StatisticsSnapshot,
	type WorkspaceNodeInput,
} from "./statistics.ts";
import { requireWorkspaceProject } from "./workspace.ts";

export interface LoadProjectStatisticsOptions {
	projectId?: string;
	projectName?: string;
	treePath?: string;
	windowDays?: number | null;
	includeCrossBranch?: boolean;
	corpus?: TaskCorpusSnapshot;
	currentConfig?: BacklogConfig | null;
	referenceDate?: Date;
	progressCallback?: (message: string) => void;
}

export async function readProjectStatisticsInput(
	core: Core,
	options: LoadProjectStatisticsOptions = {},
): Promise<ProjectStatisticsInput> {
	const fs = core.filesystem;
	let tasks: Task[];
	let drafts: Task[];
	let statuses: string[];
	let priorities: string[];
	let ambiguousIds: ReadonlySet<string> | undefined;
	const currentConfig =
		options.currentConfig !== undefined
			? options.currentConfig
			: await fs.loadConfig(options.corpus ? undefined : { useCache: false });
	const effectiveConfig = options.corpus?.config ?? currentConfig;

	if (options.corpus) {
		tasks = options.corpus.identityIndex?.getTasks(true) ?? options.corpus.activeTasks;
		ambiguousIds = options.corpus.identityIndex?.getContestedIds();
		drafts = await fs.listDrafts();
		statuses = (effectiveConfig?.statuses || DEFAULT_STATUSES) as string[];
		priorities = currentConfig?.priorities ?? effectiveConfig?.priorities ?? [];
	} else if (options.includeCrossBranch ?? true) {
		const loaded = await core.loadAllTasksForStatistics(options.progressCallback);
		tasks = loaded.tasks;
		ambiguousIds = loaded.ambiguousIds;
		drafts = loaded.drafts;
		statuses = loaded.statuses;
		priorities = currentConfig?.priorities ?? loaded.priorities;
	} else {
		const index = await core.loadWorkingCopyTaskIndex();
		tasks = index.getTasks(true);
		ambiguousIds = index.getContestedIds();
		drafts = await fs.listDrafts();
		statuses = currentConfig?.statuses ?? [...DEFAULT_STATUSES];
		priorities = currentConfig?.priorities ?? [];
	}

	const [milestones, archivedMilestones, activeDocs, archivedDocs, activeDecisions, archivedDecisions] =
		await Promise.all([
			fs.listMilestones(),
			fs.listArchivedMilestones(),
			fs.listDocuments(),
			fs.listArchivedDocuments(),
			fs.listDecisions(),
			fs.listArchivedDecisions(),
		]);

	return {
		projectId: options.projectId,
		projectName: options.projectName ?? effectiveConfig?.projectName ?? currentConfig?.projectName ?? "Project",
		projectPath: fs.rootDir,
		treePath: options.treePath,
		tasks,
		drafts,
		statuses,
		priorities,
		types: currentConfig?.types ?? effectiveConfig?.types,
		decisionStatuses: currentConfig?.decisionStatuses ?? effectiveConfig?.decisionStatuses,
		ambiguousIds,
		milestones,
		archivedMilestones,
		documents: [...activeDocs, ...archivedDocs],
		decisions: [...activeDecisions, ...archivedDecisions],
		windowDays: options.windowDays,
		referenceDate: options.referenceDate,
	};
}

export async function loadSingleProjectStatistics(
	core: Core,
	options: LoadProjectStatisticsOptions = {},
): Promise<StatisticsSnapshot> {
	const input = await readProjectStatisticsInput(core, options);
	return computeProjectStatistics(input);
}

export interface LoadWorkspaceStatisticsOptions {
	scopeSelector?: string;
	windowDays?: number | null;
	referenceDate?: Date;
	progressCallback?: (message: string) => void;
}

export async function loadWorkspaceStatistics(
	rootOrConfigPath: string,
	options: LoadWorkspaceStatisticsOptions = {},
): Promise<StatisticsSnapshot> {
	const workspaceRoot = resolveSuperprojectRoot(rootOrConfigPath);
	const rootCore = new Core(workspaceRoot);
	const rootConfig = await rootCore.filesystem.loadConfig({ useCache: false });
	const rootName = rootConfig?.projectName || "Workspace";

	if (options.scopeSelector === ".") {
		return loadSingleProjectStatistics(rootCore, {
			projectId: ".",
			projectName: rootName,
			treePath: ".",
			windowDays: options.windowDays,
			includeCrossBranch: false,
			referenceDate: options.referenceDate,
			progressCallback: options.progressCallback,
		});
	}

	const entries = await readWorkspaceProjects(workspaceRoot);
	let targetScopeId: string | undefined;
	let scopeName = rootName;
	let scopePath = workspaceRoot;

	if (options.scopeSelector) {
		const target = requireWorkspaceProject(entries, options.scopeSelector, workspaceRoot);
		if (!target.isSuperproject || (target.children?.length ?? 0) === 0) {
			const leafCore = new Core(target.path);
			const leafConfig = await leafCore.filesystem.loadConfig({ useCache: false });
			return loadSingleProjectStatistics(leafCore, {
				projectId: target.id,
				projectName: target.name ?? leafConfig?.projectName ?? target.id,
				treePath: target.treePath ?? target.id,
				windowDays: options.windowDays,
				includeCrossBranch: false,
				referenceDate: options.referenceDate,
				progressCallback: options.progressCallback,
			});
		}
		targetScopeId = target.id;
		scopeName = target.name ?? target.id;
		scopePath = target.path;
	}

	const neededIds = new Set(subtreeProjectsOfScope(entries, targetScopeId).map((e) => e.id));
	const nodes: WorkspaceNodeInput[] = [];

	for (const entry of entries) {
		if (!neededIds.has(entry.id) || entry.error || !resolveBacklogDirectory(entry.path).configPath) {
			nodes.push({ ...entry });
			continue;
		}
		try {
			options.progressCallback?.(`Reading ${entry.name ?? entry.id}...`);
			const projectInput = await readProjectStatisticsInput(new Core(entry.path), {
				projectId: entry.id,
				projectName: entry.name,
				treePath: entry.treePath ?? entry.id,
				windowDays: options.windowDays,
				includeCrossBranch: false,
				referenceDate: options.referenceDate,
			});
			nodes.push({
				...entry,
				name: entry.name ?? projectInput.projectName,
				projectInput,
			});
		} catch (error) {
			nodes.push({
				...entry,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}

	let rootInput: ProjectStatisticsInput | undefined;
	if (!targetScopeId && resolveBacklogDirectory(workspaceRoot).configPath) {
		try {
			rootInput = await readProjectStatisticsInput(rootCore, {
				projectId: ".",
				projectName: rootName,
				treePath: ".",
				windowDays: options.windowDays,
				includeCrossBranch: false,
				referenceDate: options.referenceDate,
			});
		} catch {
			// Workspace root may only hold config.yml with projects: and no local record folders.
		}
	}

	return computeWorkspaceStatistics({
		scopeId: targetScopeId,
		scopeName,
		scopePath,
		rootInput,
		nodes,
		windowDays: options.windowDays,
		referenceDate: options.referenceDate,
	});
}
