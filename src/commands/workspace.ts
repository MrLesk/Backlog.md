import { resolve } from "node:path";
import type { Command } from "commander";
import { readWorkspaceProjectSummary } from "../core/workspace.ts";
import { DEFAULT_WORKSPACE_FILE, readWorkspaceProjects } from "../file-system/workspace.ts";
import { printJson } from "../formatters/json-output.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";
import { type ReadOutputOptions, resolveReadOutputMode } from "../utils/read-output-mode.ts";
import { resolveRuntimeCwd } from "../utils/runtime-cwd.ts";
import { addHelpSchema } from "./help-schema.ts";

export async function resolveWorkspaceFile(file?: string): Promise<string> {
	const { cwd } = await resolveRuntimeCwd();
	if (file) return resolve(cwd, file);
	const context = await findBacklogContext(cwd);
	return context?.kind === "workspace" ? context.file : resolve(cwd, DEFAULT_WORKSPACE_FILE);
}

export function registerWorkspaceCommand(program: Command): Command {
	const workspace = program
		.command("workspace")
		.description("manage the projects, documents and decisions in a workspace");
	addHelpSchema(workspace.command("browse"), {
		reads: "Documents and decisions owned by the selected workspace and decisions in an explicitly selected project.",
		writes: "Creates or edits workspace records, or moves a project decision to the workspace after confirmation.",
		examples: ["backlog workspace browse", "backlog workspace browse --file ../team.yml"],
	})
		.description("open workspace documents and decisions in the terminal")
		.option("--file <path>", "workspace YAML file")
		.action(async (options: { file?: string }, command: Command) => {
			const file = await resolveWorkspaceFile(options.file ?? command.optsWithGlobals().workspaceFile);
			const { runWorkspaceRecordBrowser } = await import("../ui/workspace-records.ts");
			await runWorkspaceRecordBrowser(file);
		});

	addHelpSchema(workspace.command("list"), {
		reads:
			"A YAML projects mapping. Each project key has a path, relative to the workspace file or absolute, and an optional name.",
		output:
			"Project ID, name, checkout path, task prefix and active task counts by status, or the reason a project could not be read.",
		examples: ["backlog workspace list", "backlog workspace list --file ../team.yml --json"],
	})
		.description("list the projects in a workspace and their task counts")
		.option("--file <path>", "workspace YAML file in the current directory or at the given path")
		.option("--plain", "print plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options: ReadOutputOptions & { file?: string }, command: Command) => {
			const mode = resolveReadOutputMode(options, false);
			const file = await resolveWorkspaceFile(options.file ?? command.optsWithGlobals().workspaceFile);
			const entries = await readWorkspaceProjects(file);
			const projects = [];
			for (const entry of entries) {
				projects.push(await readWorkspaceProjectSummary(entry));
			}

			if (mode === "json") {
				printJson({
					schemaVersion: 1,
					kind: "workspace-list",
					projects: projects.map((project) =>
						project.statusCounts ? { ...project, statusCounts: Object.fromEntries(project.statusCounts) } : project,
					),
				});
				return;
			}
			if (projects.length === 0) console.log("No projects in this workspace.");
			for (const project of projects) {
				console.log(`${project.name} (${project.id}) — ${project.path}`);
				if (project.error !== undefined) {
					console.log(`  ${project.error}`);
				} else {
					const counts = Array.from(project.statusCounts).map(([status, count]) => `${status}: ${count}`);
					console.log(`  Prefix: ${project.taskPrefix}   ${counts.join("  ")}`);
				}
			}
		});
	return workspace;
}
