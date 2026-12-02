import { resolve } from "node:path";
import type { Command } from "commander";
import { readWorkspaceProjectSummary } from "../core/workspace.ts";
import { type FolderMatches, searchWorkspace, type WorkspaceSearch } from "../core/workspace-search.ts";
import { DEFAULT_WORKSPACE_FILE, readWorkspaceProjects } from "../file-system/workspace.ts";
import { printJson, workspaceSearchJson } from "../formatters/json-output.ts";
import { formatSearchPlainText } from "../formatters/search-plain-text.ts";
import { SEARCH_RESULT_TYPES } from "../types/index.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";
import { parsePositiveIntegerOption } from "../utils/list-window.ts";
import { type ReadOutputOptions, resolveReadOutputMode } from "../utils/read-output-mode.ts";
import { resolveRuntimeCwd } from "../utils/runtime-cwd.ts";
import { parseSearchTypeOption } from "../utils/search-type-option.ts";
import { addHelpSchema, choiceType } from "./help-schema.ts";

export async function resolveWorkspaceFile(file?: string): Promise<string> {
	const { cwd } = await resolveRuntimeCwd();
	if (file) return resolve(cwd, file);
	const context = await findBacklogContext(cwd);
	return context?.kind === "workspace" ? context.file : resolve(cwd, DEFAULT_WORKSPACE_FILE);
}

/** The workspace commands name a project by its name, its key and its checkout. */
function projectHeading(project: { id: string; name: string; path: string }): string {
	return `${project.name} (${project.id}) — ${project.path}`;
}

/** The workspace's own records, then each project: the reason it could not be read, or its results indented. */
function formatWorkspaceSearch({ workspace, projects }: WorkspaceSearch): string {
	const groups = [
		formatSearchGroup(`Workspace — ${workspace.path}`, workspace),
		...projects.map((project) => formatSearchGroup(projectHeading(project), project)),
	];
	return groups.join("\n\n");
}

function formatSearchGroup(heading: string, matches: FolderMatches | { error: string }): string {
	const body = "error" in matches ? matches.error : formatSearchPlainText(matches.results);
	return [heading, ...body.split("\n").map((line) => (line ? `  ${line}` : line))].join("\n");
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
						"error" in project ? project : { ...project, statusCounts: Object.fromEntries(project.statusCounts) },
					),
				});
				return;
			}
			if (projects.length === 0) console.log("No projects in this workspace.");
			for (const project of projects) {
				console.log(projectHeading(project));
				if ("error" in project) {
					console.log(`  ${project.error}`);
				} else {
					const counts = Array.from(project.statusCounts).map(([status, count]) => `${status}: ${count}`);
					console.log(`  Prefix: ${project.taskPrefix}   ${counts.join("  ")}`);
				}
			}
		});

	addHelpSchema(workspace.command("search <query>"), {
		reads:
			"The working copy of every project in the workspace file, and the documents and decisions of the workspace itself",
		writes: "None; this is a read-only command",
		required: [{ name: "query", type: "String", description: "Fuzzy search text" }],
		optional: [
			{ name: "type", type: choiceType(SEARCH_RESULT_TYPES, { multiple: true }), description: "Result types" },
			{
				name: "limit",
				type: "Integer",
				description: "Cap the results of each project and of the workspace's own records",
			},
			{ name: "file", type: "Path", description: "Workspace YAML file in the current directory or at the given path" },
			{ name: "plain", type: "Boolean", description: "Use plain text output" },
			{ name: "json", type: "Boolean", description: "Use versioned machine-readable JSON output" },
		],
		output:
			"The workspace's own documents and decisions, then each project in file order under its name and key. Each project lists the results backlog --workspace-project <key> search --plain prints for its working copy; results are not ranked across projects. A project that cannot be read, or whose task files claim one ID twice, shows the reason instead of results. --limit caps the results of each project and of the workspace's own records. --json prints the same groups; each result has the form backlog search --json gives it.",
		examples: [
			'backlog workspace search "invoice" --plain',
			'backlog workspace search "invoice" --type task --limit 5 --plain',
			'backlog workspace search "invoice" --file ../team.yml --json',
		],
	})
		.description("search every project and the workspace's own documents and decisions")
		.option("--file <path>", "workspace YAML file in the current directory or at the given path")
		.option(
			"--type <type>",
			`limit results to type (${SEARCH_RESULT_TYPES.join(", ")})`,
			(value: string, previous: string[] = []) => [...previous, value],
		)
		.option("--limit <number>", "cap the results of each project and of the workspace's own records")
		.option("--plain", "print plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.action(
			async (
				query: string,
				options: ReadOutputOptions & { file?: string; type?: string[]; limit?: string },
				command: Command,
			) => {
				const mode = resolveReadOutputMode(options, false);
				const types = options.type ? parseSearchTypeOption(options.type) : undefined;
				const limit =
					options.limit === undefined
						? undefined
						: parsePositiveIntegerOption(options.limit, "--limit", "backlog workspace search --help");
				if (limit === null) return;
				const file = await resolveWorkspaceFile(options.file ?? command.optsWithGlobals().workspaceFile);
				const search = await searchWorkspace(file, { query, types, limit });
				if (mode === "json") printJson(workspaceSearchJson(search));
				else console.log(formatWorkspaceSearch(search));
			},
		);
	return workspace;
}
