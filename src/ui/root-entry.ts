import { renderConfiguredTaskIds } from "../commands/help-schema.ts";
import { INSTRUCTION_GUIDES } from "../guidelines/cli-instructions/index.ts";

type RootEntryOptions = {
	version: string;
	initialized: boolean;
	workspace?: boolean;
	color?: boolean;
};

const ANSI = {
	reset: "\u001B[0m",
	logo: "\u001B[1;36m",
	title: "\u001B[1m",
	section: "\u001B[1;33m",
} as const;

export const BACKLOG_ASCII_LOGO_LINES = [
	"██████╗  █████╗  █████╗ ██╗  ██╗██╗      █████╗  ██████╗    ███╗   ███╗██████╗ ",
	"██╔══██╗██╔══██╗██╔══██╗██║ ██╔╝██║     ██╔══██╗██╔════╝    ████╗ ████║██╔══██╗",
	"██████╦╝███████║██║  ╚═╝█████═╝ ██║     ██║  ██║██║  ██╗    ██╔████╔██║██║  ██║",
	"██╔══██╗██╔══██║██║  ██╗██╔═██╗ ██║     ██║  ██║██║  ╚██╗   ██║╚██╔╝██║██║  ██║",
	"██████╦╝██║  ██║╚█████╔╝██║ ╚██╗███████╗╚█████╔╝╚██████╔╝██╗██║ ╚═╝ ██║██████╔╝",
	"╚═════╝ ╚═╝  ╚═╝ ╚════╝ ╚═╝  ╚═╝╚══════╝ ╚════╝  ╚═════╝ ╚═╝╚═╝     ╚═╝╚═════╝ ",
] as const;

function commandLine(command: string, description: string): string {
	return `  ${command.padEnd(46)} ${description}`;
}

function colorize(value: string, code: string, enabled: boolean): string {
	return enabled ? `${code}${value}${ANSI.reset}` : value;
}

function sectionTitle(value: string, color: boolean): string {
	return colorize(value, ANSI.section, color);
}

export function formatRootEntry({ version, initialized, workspace, color = false }: RootEntryOptions): string {
	const logoLines = BACKLOG_ASCII_LOGO_LINES.map((line) => colorize(line, ANSI.logo, color));
	const lines: string[] = [...logoLines, "", `${colorize("Backlog.md", ANSI.title, color)} v${version}`, ""];

	if (workspace) {
		lines.push(sectionTitle("Workspace:", color));
		lines.push(commandLine("backlog", "Open the 9-tab workspace TUI on Overview"));
		lines.push(commandLine("backlog board", "Open the TUI Kanban board with the tasks of all projects"));
		lines.push(commandLine("backlog overview", "Open Workspace Projects Home & Waiting for You"));
		lines.push(commandLine("backlog statistics --plain", "Summarize workspace metrics and portfolio health"));
		lines.push(commandLine("backlog workspace list", "List workspace projects and task counts"));
		lines.push(commandLine("backlog workspace add <path>", "Add a Backlog project to this workspace"));
		lines.push(commandLine("backlog task list", "Browse or stream tasks across all projects"));
		lines.push(commandLine("backlog browser", "Open the workspace and optional Groma map"));
		lines.push("");
	} else if (!initialized) {
		lines.push("This directory is not initialized for Backlog.md.", "");
		lines.push(sectionTitle("Project setup:", color));
		lines.push(commandLine("backlog init", "Initialize Backlog.md interactively"));
		lines.push(commandLine('backlog init "My Project" --defaults', "Initialize with default settings"));
		lines.push(commandLine('backlog init "My Project" --defaults --no-git', "Initialize without Git integration"));
		lines.push("");
	} else {
		lines.push(sectionTitle("Common workflow:", color));
		lines.push(commandLine("backlog", "Open the 9-tab TUI on Project Overview"));
		lines.push(commandLine('backlog search "query" --plain', "Search tasks, docs, and decisions"));
		lines.push(commandLine("backlog statistics --plain", "Inspect project flow, velocity, and bottlenecks"));
		lines.push(commandLine("backlog task list --plain", "List tasks"));
		lines.push(commandLine(renderConfiguredTaskIds("backlog task view {{TASK_ID:123}} --plain"), "Read task context"));
		lines.push(commandLine('backlog task create "Title" -d "Description"', "Create a task"));
		lines.push(commandLine("backlog board", "Open the TUI Kanban board"));
		lines.push(commandLine("backlog browser", "Open the Web UI Kanban board and optional Groma map"));
		lines.push("");
	}

	lines.push(sectionTitle("Local instructions:", color));
	lines.push(commandLine("backlog instructions", "Open or print shipped human guides"));
	lines.push(commandLine("backlog instructions authoring", "Authoring reference for tasks, docs, and decisions"));
	lines.push(commandLine("backlog agent-instructions", "Print the AI agent router and guide index"));
	for (const guide of INSTRUCTION_GUIDES) {
		if (guide.key === "overview" || guide.key === "init-required") continue;
		lines.push(commandLine(`backlog agent-instructions ${guide.key}`, guide.description));
	}
	lines.push("");

	lines.push(sectionTitle("Command help:", color));
	lines.push(commandLine("backlog <command> --help", "Show arguments, options, and examples"));
	lines.push("");
	lines.push("Docs: https://backlog.md");
	lines.push("");

	return `${lines.join("\n")}\n`;
}

export async function printRootEntry(options: RootEntryOptions): Promise<void> {
	const color = options.color ?? (Boolean(process.stdout.isTTY) && !process.env.NO_COLOR);
	process.stdout.write(formatRootEntry({ ...options, color }));
}
