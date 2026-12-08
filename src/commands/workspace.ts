import type { Command } from "commander";
import { readWorkspaceProjectSummary } from "../core/workspace.ts";
import {
	addConfiguredSubprojects,
	readWorkspaceProjects,
	removeConfiguredSubproject,
} from "../file-system/workspace.ts";
import { printJson } from "../formatters/json-output.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";
import { type ReadOutputOptions, resolveReadOutputMode } from "../utils/read-output-mode.ts";
import { resolveRuntimeCwd } from "../utils/runtime-cwd.ts";
import { countLeafReposInSubtree, subtreeProjectsOfScope } from "../utils/subproject-tree.ts";
import { addHelpSchema } from "./help-schema.ts";

type ProjectSummaryItem = Awaited<ReturnType<typeof readWorkspaceProjectSummary>> & {
	subtreeRepositories?: number;
	subtreeOpenTasks?: number;
};

function withSubtreeRollups(summaries: ProjectSummaryItem[]): ProjectSummaryItem[] {
	return summaries.map((project) => {
		if (!project.isSuperproject) return project;
		const subtree = subtreeProjectsOfScope(summaries, project.id);
		const subtreeOpenTasks = subtree.reduce(
			(sum, item) => ("openTasks" in item && typeof item.openTasks === "number" ? sum + item.openTasks : sum),
			0,
		);
		return {
			...project,
			subtreeRepositories: countLeafReposInSubtree(summaries, project.id),
			subtreeOpenTasks,
		};
	});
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
		lines.push(`${indent}  ${repoCount} ${repoWord} · ${openTasks} open ${taskWord}`);
	}
	if ("statusCounts" in project) {
		const hasOwnTasks = Array.from(project.statusCounts.values()).some((count) => count > 0);
		if (!project.isSuperproject || hasOwnTasks) {
			const counts = Array.from(project.statusCounts.entries()).map(([status, count]) => `${status}: ${count}`);
			lines.push(`${indent}  Prefix: ${project.taskPrefix}   ${counts.join("  ")}`);
		}
	}
	return lines;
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
		.description("list workspace projects recursively and their task counts")
		.option("--plain", "print plain text output (default)")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options: ReadOutputOptions) => {
			const mode = resolveReadOutputMode(options, false);
			const root = await resolveWorkspaceTarget();
			const entries = await readWorkspaceProjects(root);
			const rawProjects: ProjectSummaryItem[] = [];
			for (const entry of entries) {
				rawProjects.push(await readWorkspaceProjectSummary(entry));
			}
			const projects = withSubtreeRollups(rawProjects);

			if (mode === "json") {
				printJson({
					schemaVersion: 1,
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
			for (const project of projects) {
				const depth = project.treePath ? project.treePath.split("/").length - 1 : 0;
				const indent = "  ".repeat(depth);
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
