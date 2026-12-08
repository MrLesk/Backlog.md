import type { Command } from "commander";
import {
	CLI_WORKSPACE_OVERVIEW,
	getInstructionGuideByKey,
	INSTRUCTION_GUIDE_KEYS,
	INSTRUCTION_GUIDES,
	type InstructionGuideKey,
	type WorkflowGuideDefinition,
} from "../guidelines/cli-instructions/index.ts";
import {
	getHumanGuideByKey,
	HUMAN_GUIDE_KEYS,
	HUMAN_GUIDES,
	type HumanGuideKey,
} from "../guidelines/human-instructions/index.ts";
import { scrollableViewer } from "../ui/tui.ts";
import { findBacklogContext } from "../utils/find-backlog-root.ts";
import { resolveRuntimeCwd } from "../utils/runtime-cwd.ts";
import { addHelpSchema, choiceType, renderConfiguredTaskIds } from "./help-schema.ts";

type HumanInstructionsOptions = {
	plain?: boolean;
	list?: boolean;
};

type AgentInstructionsOptions = {
	list?: boolean;
};

function isHumanGuideKey(value: string): value is HumanGuideKey {
	return (HUMAN_GUIDE_KEYS as readonly string[]).includes(value);
}

function isInstructionGuideKey(value: string): value is InstructionGuideKey {
	return (INSTRUCTION_GUIDE_KEYS as readonly string[]).includes(value);
}

function guideCommand(guide: WorkflowGuideDefinition): string {
	return `backlog agent-instructions ${guide.key}`;
}

function quoteCommand(command: string): string {
	return `'${command}'`;
}

function commandLine(command: string, description: string): string {
	return `  ${quoteCommand(command).padEnd(50)} ${description}`;
}

export function formatHumanGuideIndex(): string {
	const lines: string[] = ["Backlog.md human guides", ""];
	for (const guide of HUMAN_GUIDES) {
		lines.push(commandLine(`backlog instructions ${guide.key}`, guide.description));
	}
	lines.push("");
	lines.push("Run `backlog agent-instructions` for AI agent workflow guides.");
	lines.push("");
	return lines.join("\n");
}

export function formatInstructionGuideIndex(): string {
	const lines: string[] = [
		"Backlog.md agent instructions",
		"",
		"Start here:",
		commandLine("backlog agent-instructions", "Print the overview and task guide table"),
		commandLine("backlog <command> --help", "Show options, fields, and examples"),
		"",
		"Guides:",
	];

	for (const guide of INSTRUCTION_GUIDES) {
		lines.push(`  ${guide.key}`);
		lines.push(`    ${quoteCommand(guideCommand(guide))}`);
		lines.push(`      -> ${guide.description}`);
	}
	lines.push("");
	return lines.join("\n");
}

export function formatAgentOverviewWithGuides(overviewMarkdown: string): string {
	const tableLines: string[] = [
		overviewMarkdown.trimEnd(),
		"",
		"### Task Guides",
		"",
		"| Guide | When to read | Command |",
		"| --- | --- | --- |",
	];
	for (const guide of INSTRUCTION_GUIDES) {
		if (guide.key === "overview") continue;
		tableLines.push(`| ${guide.name} | ${guide.description} | \`${guideCommand(guide)}\` |`);
	}
	tableLines.push("");
	tableLines.push("Run `backlog <command> --help` for command flags and `backlog instructions` for human guides.");
	return formatInstructionGuideMarkdown(tableLines.join("\n"));
}

export function formatInstructionGuideMarkdown(markdown: string): string {
	const rendered = renderConfiguredTaskIds(markdown);
	return rendered.endsWith("\n") ? rendered : `${rendered}\n`;
}

export function registerInstructionsCommand(program: Command): void {
	const humanCmd = addHelpSchema(program.command("instructions [guide]"), {
		reads: "Shipped Backlog.md human guides",
		required: [],
		optional: [
			{
				name: "guide",
				type: choiceType(HUMAN_GUIDE_KEYS),
				description: "Human guide to open or print (default: overview)",
			},
			{ name: "--plain", type: "Boolean", description: "Print plain Markdown instead of opening the terminal viewer" },
			{ name: "--list", type: "Boolean", description: "List available human guides" },
		],
		output: "Interactive terminal guide on TTY, or plain Markdown when --plain is passed or output is piped",
		examples: ["backlog instructions", "backlog instructions authoring", "backlog instructions --plain"],
	});

	humanCmd
		.description("open or print a shipped human guide")
		.option("--plain", "print plain Markdown text")
		.option("--list", "list available human guides")
		.action(async (guide: string | undefined, options: HumanInstructionsOptions) => {
			if (options.list) {
				process.stdout.write(formatHumanGuideIndex());
				return;
			}
			const key = guide ?? "overview";
			if (!isHumanGuideKey(key)) {
				console.error(`Unknown human guide: ${key}`);
				console.error(`Valid guides: ${HUMAN_GUIDE_KEYS.join(", ")}`);
				console.error("Run `backlog agent-instructions` if you are looking for AI agent guides.");
				process.exit(1);
			}
			const selected = getHumanGuideByKey(key);
			if (!selected) {
				console.error(`Human guide is not available: ${key}`);
				process.exit(1);
			}
			const rendered = formatInstructionGuideMarkdown(selected.markdown);
			const forcePlain = Boolean(
				options.plain || program.opts().plain || !process.stdout.isTTY || !process.stdin.isTTY,
			);
			if (forcePlain) {
				process.stdout.write(rendered);
				return;
			}
			await scrollableViewer(rendered.trimEnd(), false);
		});

	addHelpSchema(program.command("agent-instructions [guide]"), {
		reads: "Shipped Backlog.md AI agent workflow guides",
		required: [],
		optional: [
			{ name: "guide", type: choiceType(INSTRUCTION_GUIDE_KEYS), description: "Named agent workflow guide to print" },
			{ name: "--list", type: "Boolean", description: "List available agent workflow guides" },
		],
		output: "Agent overview and guide table by default, or the named agent guide in Markdown",
		examples: [
			"backlog agent-instructions",
			"backlog agent-instructions task-creation",
			"backlog agent-instructions task-execution",
			"backlog agent-instructions task-finalization",
		],
	})
		.description("print the agent guide index, or one named guide")
		.option("--list", "list available agent workflow guides")
		.action(async (guide: string | undefined, options: AgentInstructionsOptions) => {
			if (options.list) {
				process.stdout.write(formatInstructionGuideIndex());
				return;
			}

			if (guide === undefined) {
				const { cwd } = await resolveRuntimeCwd();
				const context = await findBacklogContext(cwd);
				if (context?.kind === "workspace") {
					process.stdout.write(formatAgentOverviewWithGuides(CLI_WORKSPACE_OVERVIEW));
					return;
				}
				const overviewGuide = getInstructionGuideByKey("overview");
				process.stdout.write(formatAgentOverviewWithGuides(overviewGuide?.resourceText ?? ""));
				return;
			}

			if (!isInstructionGuideKey(guide)) {
				console.error(`Unknown agent instruction guide: ${guide}`);
				console.error(`Valid guides: ${INSTRUCTION_GUIDE_KEYS.join(", ")}`);
				console.error("Run `backlog agent-instructions --list` to see available guides.");
				process.exit(1);
			}

			if (guide === "overview") {
				const { cwd } = await resolveRuntimeCwd();
				const context = await findBacklogContext(cwd);
				if (context?.kind === "workspace") {
					process.stdout.write(formatInstructionGuideMarkdown(CLI_WORKSPACE_OVERVIEW));
					return;
				}
			}

			const selectedGuide = getInstructionGuideByKey(guide);
			if (!selectedGuide) {
				console.error(`Agent instruction guide is not available: ${guide}`);
				process.exit(1);
			}

			process.stdout.write(formatInstructionGuideMarkdown(selectedGuide.resourceText));
		});
}
