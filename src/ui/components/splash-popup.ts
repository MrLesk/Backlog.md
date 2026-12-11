import { box, markdownview } from "neo-neo-bblessed";
import { renderConfiguredTaskIds } from "../../commands/help-schema.ts";
import { formatAgentOverviewWithGuides, formatInstructionGuideMarkdown } from "../../commands/instructions.ts";
import {
	CLI_WORKFLOW_OVERVIEW,
	CLI_WORKSPACE_OVERVIEW,
	INSTRUCTION_GUIDES,
} from "../../guidelines/cli-instructions/index.ts";
import { getHumanGuideByKey } from "../../guidelines/human-instructions/index.ts";
import { getVersion } from "../../utils/version.ts";
import { BACKLOG_ASCII_LOGO_LINES } from "../root-entry.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import { addScrollKeys, type BoxInterface, type MarkdownViewInterface, type ScreenInterface } from "../tui.ts";
import { createInlineActionStrip } from "./action-bar.ts";
import { createPopupChrome } from "./filter-popup.ts";

export type SplashGuideTabId = "quickstart" | "overview" | "authoring" | "agents";

interface SplashGuideTabSpec {
	readonly id: SplashGuideTabId;
	readonly shortcut: string;
	readonly label: string;
}

const SPLASH_GUIDE_TABS: readonly SplashGuideTabSpec[] = [
	{ id: "quickstart", shortcut: "1", label: "Quick Start" },
	{ id: "overview", shortcut: "2", label: "Overview Guide" },
	{ id: "authoring", shortcut: "3", label: "Authoring" },
	{ id: "agents", shortcut: "4", label: "Agent Guides" },
] as const;

export function buildQuickStartMarkdown(options: { version: string; isWorkspace?: boolean }): string {
	const taskViewCmd = renderConfiguredTaskIds("backlog task view {{TASK_ID:123}} --plain");
	const lines: string[] = [
		`# Backlog.md v${options.version}`,
		"",
		"Markdown-native task and project management for humans and AI agents.",
		"",
		"## TUI Navigation",
		"",
		"- `1-9` or `Tab` / `Shift+Tab` : Jump across the 9 views (`Overview` through `Settings`)",
		"- `0` : Open or close this Splash & Guides viewer from any view",
		"- `Ctrl+P` : Open the Command Palette (jump views, switch projects, change theme)",
		"- `?` : View keyboard and mouse shortcuts for the current tab",
		"- `Mouse` : Click tabs, task cards, action pills, filters, or scroll lists",
		"",
	];

	if (options.isWorkspace) {
		lines.push(
			"## Workspace CLI Commands",
			"",
			"- `backlog` : Open the 9-tab workspace TUI on Overview",
			"- `backlog --plain` : Print the plain-text CLI splash summary",
			"- `backlog workspace list` : List workspace projects and task counts",
			"- `backlog workspace add <path>` : Add an initialized Backlog project to this workspace",
			"- `backlog statistics --plain` : Summarize workspace metrics and portfolio health",
			"- `backlog task list --project <id>` : Run a command in one workspace project",
			"- `backlog browser` : Open the workspace Web UI and C4 architecture map",
			"",
		);
	} else {
		lines.push(
			"## Common CLI Workflow",
			"",
			"- `backlog` : Open the 9-tab TUI on Project Overview",
			"- `backlog --plain` : Print the plain-text CLI splash summary",
			'- `backlog search "query" --plain` : Search tasks, docs, and decisions',
			"- `backlog statistics --plain` : Inspect project flow, velocity, and bottlenecks",
			"- `backlog task list --plain` : List tasks in plain text",
			`- \`${taskViewCmd}\` : Read full task context`,
			'- `backlog task create "Title" -d "Description"` : Create a task',
			"- `backlog board` : Open the TUI directly on the Kanban board",
			"- `backlog browser` : Open the Web UI",
			"",
		);
	}

	lines.push(
		"## Shipped Local Guides",
		"",
		"- `backlog instructions` : Open or print shipped human workflow guides",
		"- `backlog instructions authoring` : Authoring reference for tasks, docs, and decisions",
		"- `backlog agent-instructions` : Print the AI agent router and guide index",
	);

	for (const guide of INSTRUCTION_GUIDES) {
		if (guide.key === "overview" || guide.key === "init-required") continue;
		lines.push(`- \`backlog agent-instructions ${guide.key}\` : ${guide.description}`);
	}

	lines.push("", "## Command Help & Docs", "", "- `backlog <command> --help` : Show arguments, options, and examples");
	lines.push("- Docs: https://backlog.md");
	return lines.join("\n");
}

export function buildOverviewWelcomeMarkdown(options: {
	version: string;
	isWorkspace?: boolean;
	includeLogo?: boolean;
}): string {
	const logoBlock = options.includeLogo ? ["```text", ...BACKLOG_ASCII_LOGO_LINES, "```", ""] : [];
	return [...logoBlock, buildQuickStartMarkdown({ version: options.version, isWorkspace: options.isWorkspace })].join(
		"\n",
	);
}

function resolveGuideMarkdown(tab: SplashGuideTabId, version: string, isWorkspace: boolean): string {
	if (tab === "quickstart") {
		return buildQuickStartMarkdown({ version, isWorkspace });
	}
	if (tab === "overview") {
		const guide = getHumanGuideByKey("overview");
		return guide ? formatInstructionGuideMarkdown(guide.markdown).trimEnd() : "Overview guide unavailable.";
	}
	if (tab === "authoring") {
		const guide = getHumanGuideByKey("authoring");
		return guide ? formatInstructionGuideMarkdown(guide.markdown).trimEnd() : "Authoring guide unavailable.";
	}
	return formatAgentOverviewWithGuides(isWorkspace ? CLI_WORKSPACE_OVERVIEW : CLI_WORKFLOW_OVERVIEW).trimEnd();
}

export interface OpenSplashPopupOptions {
	screen: ScreenInterface;
	isWorkspace?: boolean;
	projectLabel?: string;
	initialTab?: SplashGuideTabId;
	onClose?: () => void;
}

export async function openSplashPopup(options: OpenSplashPopupOptions): Promise<void> {
	const version = await getVersion();
	const isWorkspace = Boolean(options.isWorkspace);
	let activeTab: SplashGuideTabId = options.initialTab ?? "quickstart";

	return await new Promise<void>((resolve) => {
		const theme = getTuiTheme();
		let closed = false;
		let finish = () => {};

		const helpText = ` ${tuiFg("[←→/1-4]", theme.accentText)} Guide | ${tuiFg("[↑↓/PgUp/PgDn]", theme.accentText)} Scroll | ${tuiFg("[0/Esc/q]", theme.accentText)} Close`;
		const { popup, close, reflow } = createPopupChrome({
			screen: options.screen,
			title: `Backlog.md v${version}`,
			helpText,
			width: "88%",
			height: "88%",
			onDismiss: () => finish(),
		});

		const bannerBox = box({
			parent: popup,
			top: 0,
			left: 1,
			right: 1,
			height: 7,
			tags: true,
			wrap: false,
			style: { bg: "default", fg: "default" },
		}) as BoxInterface;

		const tabStrip = createInlineActionStrip({
			parent: popup,
			top: 7,
			left: 1,
			right: 1,
		});

		const reader = markdownview({
			parent: popup,
			top: 8,
			left: 1,
			right: 1,
			bottom: 1,
			markdown: "",
			style: { bg: "default", fg: "default" },
		}) as MarkdownViewInterface;
		addScrollKeys(reader, options.screen);

		const syncLayoutAndContent = (resetScroll = false) => {
			const curTheme = getTuiTheme();
			const screenCols = typeof options.screen.width === "number" ? options.screen.width : 120;
			const screenRows = typeof options.screen.height === "number" ? options.screen.height : 38;
			const showFullAsciiLogo = screenCols >= 96 && screenRows >= 28;
			const scopeTag = options.projectLabel ? ` · ${options.projectLabel}` : "";

			if (showFullAsciiLogo) {
				const logoText = BACKLOG_ASCII_LOGO_LINES.map((line) => tuiFg(line, curTheme.accent, { bold: true })).join(
					"\n",
				);
				const subtitle = `{bold}Backlog.md{/bold} ${tuiFg(`v${version}`, curTheme.accentText)}${tuiFg(scopeTag, curTheme.muted)}`;
				bannerBox.height = 7;
				bannerBox.setContent(`${logoText}\n${subtitle}`);
				tabStrip.box.top = 7;
				reader.top = 8;
			} else {
				bannerBox.height = 1;
				bannerBox.setContent(
					` ${tuiFg("◈", curTheme.accent, { bold: true })} {bold}Backlog.md{/bold} ${tuiFg(`v${version}`, curTheme.accentText)}${tuiFg(scopeTag, curTheme.muted)}`,
				);
				tabStrip.box.top = 1;
				reader.top = 2;
			}

			tabStrip.update([
				...SPLASH_GUIDE_TABS.map((spec) => ({
					id: spec.id,
					shortcut: spec.shortcut,
					label: spec.label,
					active: spec.id === activeTab,
					onPress: () => selectTab(spec.id),
				})),
				{
					id: "close",
					shortcut: "0",
					label: "Close",
					tone: "muted" as const,
					onPress: () => finish(),
				},
			]);

			reader.setMarkdown(resolveGuideMarkdown(activeTab, version, isWorkspace));
			if (resetScroll) {
				reader.scrollTo?.(0);
			}
			options.screen.render();
		};

		const selectTab = (nextTab: SplashGuideTabId) => {
			if (activeTab === nextTab) return;
			activeTab = nextTab;
			syncLayoutAndContent(true);
		};

		const stepTab = (delta: 1 | -1) => {
			const idx = SPLASH_GUIDE_TABS.findIndex((spec) => spec.id === activeTab);
			const next = SPLASH_GUIDE_TABS[(Math.max(0, idx) + delta + SPLASH_GUIDE_TABS.length) % SPLASH_GUIDE_TABS.length];
			if (next) selectTab(next.id);
		};

		const handleResize = () => {
			reflow("88%", "88%", helpText);
			syncLayoutAndContent(false);
		};
		options.screen.on("resize", handleResize);

		finish = () => {
			if (closed) return;
			closed = true;
			options.screen.removeListener?.("resize", handleResize);
			reader.destroy();
			tabStrip.destroy();
			bannerBox.destroy();
			close();
			options.onClose?.();
			options.screen.render();
			resolve();
		};

		for (const target of [popup, reader]) {
			target.key(["0", "escape", "q", "C-c"], () => {
				finish();
				return false;
			});
			target.key(["left", "h", "[", "S-tab"], () => {
				stepTab(-1);
				return false;
			});
			target.key(["right", "l", "]", "tab"], () => {
				stepTab(1);
				return false;
			});
			SPLASH_GUIDE_TABS.forEach((spec, idx) => {
				target.key([String(idx + 1)], () => {
					selectTab(spec.id);
					return false;
				});
			});
		}

		syncLayoutAndContent(true);
		setImmediate(() => {
			if (!closed) {
				reader.focus();
				options.screen.render();
			}
		});
	});
}
