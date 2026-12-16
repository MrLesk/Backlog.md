import type { Command } from "commander";
import { readWorkspaceProjectSummary } from "../core/workspace.ts";
import {
	addConfiguredSubprojects,
	mapWorkspaceProjects,
	readWorkspaceProjects,
	removeConfiguredSubproject,
	type WorkspaceProject,
} from "../file-system/workspace.ts";
import { JSON_SCHEMA_VERSION, printJson } from "../formatters/json-output.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";
import { type ReadOutputOptions, resolveReadOutputMode } from "../utils/read-output-mode.ts";
import { resolveRuntimeCwd } from "../utils/runtime-cwd.ts";
import { countLeafReposInSubtree, subtreeProjectsOfScope } from "../utils/subproject-tree.ts";
import { addHelpSchema } from "./help-schema.ts";

type ProjectSummaryItem = Awaited<ReturnType<typeof readWorkspaceProjectSummary>> & {
	subtreeRepositories?: number;
	subtreeOpenTasks?: number;
};

/** The key `--project` accepts for the workspace's own project. */
const WORKSPACE_ROOT_KEY = ".";

function withSubtreeRollups(summaries: ProjectSummaryItem[]): ProjectSummaryItem[] {
	return summaries.map((project) => {
		if (!project.isSuperproject) return project;
		// The workspace's own project lists no children, so its roll-up covers every listed project.
		const scopeId = project.id === WORKSPACE_ROOT_KEY ? undefined : project.id;
		const subtree = subtreeProjectsOfScope(summaries, scopeId);
		const subtreeOpenTasks = subtree.reduce(
			(sum, item) => ("openTasks" in item && typeof item.openTasks === "number" ? sum + item.openTasks : sum),
			0,
		);
		return {
			...project,
			subtreeRepositories: countLeafReposInSubtree(summaries, scopeId),
			subtreeOpenTasks,
		};
	});
}

function treeDepth(project: ProjectSummaryItem): number {
	return project.treePath ? project.treePath.split("/").length - 1 : 0;
}

function formatWorkspaceProjectDetailLines(project: ProjectSummaryItem, indent: string): string[] {
	if ("error" in project && project.error !== undefined) {
		return [`${indent}  ${project.error}`];
	}
	const lines: string[] = [];
	if (project.isSuperproject) {
		const repoCount = project.subtreeRepositories ?? 0;
		const openTasks = project.subtreeOpenTasks ?? 0;
		const repoWord = repoCount === 1 ? "repository" : "repositories";
		const taskWord = openTasks === 1 ? "task" : "tasks";
		lines.push(`${indent}  With mounted projects: ${repoCount} ${repoWord} · ${openTasks} open ${taskWord}`);
	}
	if ("statusCounts" in project) {
		const counts = Array.from(project.statusCounts.entries()).map(([status, count]) => `${status}: ${count}`);
		const prefixAndCounts = `Prefix: ${project.taskPrefix}   ${counts.join("  ")}`;
		const hasOwnTasks = Array.from(project.statusCounts.values()).some((count) => count > 0);
		if (!project.isSuperproject) {
			lines.push(`${indent}  ${prefixAndCounts}`);
		} else if (hasOwnTasks) {
			lines.push(`${indent}  Own tasks: ${prefixAndCounts}`);
		}
	}
	return lines;
}

/**
 * The projects `workspace list` prints, in order, each under the key `--project` accepts at the workspace root.
 * Without a selected project, the workspace's own project comes first as `.`. Like the browser's root entry in
 * src/web/contexts/WorkspaceContext.tsx, it owns records and lists no children, so the top-level projects keep no
 * parent. With a selected project, the list is that project and its descendants, as the unscoped list prints them.
 * Outside a workspace there are no projects to list.
 */
async function readListedProjects(selection: {
	selectedProjectId: string | undefined;
	workspaceRoot: string | undefined;
}): Promise<WorkspaceProject[]> {
	const { selectedProjectId, workspaceRoot } = selection;
	if (selectedProjectId && selectedProjectId !== WORKSPACE_ROOT_KEY && workspaceRoot) {
		return subtreeProjectsOfScope(await readWorkspaceProjects(workspaceRoot), selectedProjectId);
	}
	const root = await resolveWorkspaceTarget();
	const mounted = await readWorkspaceProjects(root);
	if (mounted.length === 0) return [];
	const ownProject: WorkspaceProject = {
		id: WORKSPACE_ROOT_KEY,
		path: root,
		relativePath: ".",
		treePath: ".",
		isSuperproject: true,
		hasOwnRecords: true,
	};
	return [ownProject, ...mounted];
}

export async function resolveWorkspaceTarget(): Promise<string> {
	const { cwd } = await resolveRuntimeCwd();
	const context = await findBacklogContext(cwd);
	if (context) return context.root;
	return cwd;
}

export function registerWorkspaceCommands(program: Command): Command {
	const group = program.command("workspace").description("manage projects in a multi-repo Backlog workspace");

	addHelpSchema(group.command("list"), {
		examples: ["backlog workspace list", "backlog workspace list --json"],
	})
		.description("list workspace projects recursively with their --project keys and task counts")
		.option("--plain", "print plain text output (default)")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options: ReadOutputOptions) => {
			const mode = resolveReadOutputMode(options, false);
			// The --project hook in src/cli.ts sets both when --project names a mounted project.
			const listed = await readListedProjects({
				selectedProjectId: process.env.BACKLOG_ACTIVE_SUBPROJECT,
				workspaceRoot: process.env.BACKLOG_SUPERPROJECT_ROOT,
			});
			const rawProjects = await mapWorkspaceProjects(listed, readWorkspaceProjectSummary);
			const projects = withSubtreeRollups(rawProjects);

			if (mode === "json") {
				printJson({
					schemaVersion: JSON_SCHEMA_VERSION,
					kind: "workspace-list",
					projects: projects.map((project) =>
						"statusCounts" in project && project.statusCounts
							? { ...project, statusCounts: Object.fromEntries(project.statusCounts) }
							: project,
					),
				});
				return;
			}
			if (projects.length === 0) {
				console.log("No projects configured.");
				return;
			}
			// A selected project starts at the left edge, and its descendants are indented below it.
			const topDepth = Math.min(...projects.map(treeDepth));
			for (const project of projects) {
				const indent = "  ".repeat(treeDepth(project) - topDepth);
				const displayPath = project.relativePath ?? project.path;
				console.log(`${indent}${project.name} (${project.id}) - ${displayPath}`);
				for (const detailLine of formatWorkspaceProjectDetailLines(project, indent)) {
					console.log(detailLine);
				}
			}
		});

	addHelpSchema(group.command("add <paths...>"), {
		arguments: [{ name: "paths", description: "One or more relative child project directories" }],
		examples: ["backlog workspace add ./shop-fe ./shop-be"],
	})
		.description("add one or more Backlog projects to this workspace")
		.action(async (paths: string[]) => {
			const { cwd } = await resolveRuntimeCwd();
			const updated = await addConfiguredSubprojects(cwd, paths);
			console.log(`Configured ${updated.length} project(s): ${updated.join(", ")}`);
		});

	addHelpSchema(group.command("remove <project>"), {
		arguments: [{ name: "project", description: "Direct child project ID or relative path to remove" }],
		examples: ["backlog workspace remove shop-fe"],
	})
		.description("remove a configured project from this workspace")
		.action(async (project: string) => {
			const root = await resolveWorkspaceTarget();
			const updated = await removeConfiguredSubproject(root, project);
			console.log(
				updated.length > 0 ? `Remaining projects (${updated.length}): ${updated.join(", ")}` : "Removed last project.",
			);
		});

	return group;
}
