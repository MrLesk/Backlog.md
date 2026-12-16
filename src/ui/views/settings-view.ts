import blessed, { box, list, markdownview } from "neo-neo-bblessed";
import { DEFAULT_INIT_CONFIG } from "../../constants/index.ts";
import { applyCliConfigSet } from "../../core/config-schema.ts";
import type { BacklogConfig } from "../../types/index.ts";
import { getDecisionStatusValues } from "../../utils/decision-status.ts";
import { isEditorAvailable } from "../../utils/editor.ts";
import { getPriorityOptions } from "../../utils/priority-config.ts";
import { getTaskTypeValues } from "../../utils/task-type-config.ts";
import { ActionBar, createInlineActionStrip, type InlineActionPill } from "../components/action-bar.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { openSingleSelectFilterPopup } from "../components/filter-popup.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import { formatShellKeyHints } from "../footer-content.ts";
import {
	type BacklogTuiTheme,
	cycleTuiColorMode,
	getTuiColorMode,
	getTuiTheme,
	ROUNDED_BORDER,
	setTuiColorMode,
	type TuiColorMode,
	tuiFg,
} from "../theme.ts";
import { addScrollKeys, type BoxInterface, type ListInterface, type MarkdownViewInterface } from "../tui.ts";
import { createScopedKeyBinder, type MountedTabController, type ShellTabContext } from "./view-types.ts";

type SettingRow =
	| { kind: "section"; label: string }
	| { kind: "theme" }
	| { kind: "boolean"; key: BooleanConfigKey; label: string }
	| { kind: "picker"; key: "defaultStatus" | "dateFormat"; label: string }
	| { kind: "text"; key: TextConfigKey; label: string; allowEmpty?: boolean; placeholder?: string }
	| { kind: "readonly"; label: string; getValue: (cfg: BacklogConfig) => string }
	| { kind: "dod-add" }
	| { kind: "dod-item"; index: number; text: string }
	| { kind: "open-config" };

type BooleanConfigKey =
	| "hideEmptyColumns"
	| "filesystemOnly"
	| "autoCommit"
	| "remoteOperations"
	| "bypassGitHooks"
	| "checkActiveBranches"
	| "autoOpenBrowser";

type TextConfigKey =
	| "projectName"
	| "defaultAssignee"
	| "maxColumnWidth"
	| "defaultEditor"
	| "zeroPaddedIds"
	| "activeBranchDays"
	| "defaultPort";

const DATE_FORMATS = ["yyyy-mm-dd", "dd/mm/yyyy", "mm/dd/yyyy"] as const;
const THEME_CHOICES: ReadonlyArray<{ label: string; value: TuiColorMode }> = [
	{ label: "Auto (match terminal polarity)", value: "auto" },
	{ label: "Dark (Backlog Teal #00C0C9)", value: "dark" },
	{ label: "Light (Backlog Teal #008A93)", value: "light" },
	{ label: "ANSI 16-color", value: "ansi" },
	{ label: "Monochrome (no color)", value: "none" },
];

function readBooleanValue(config: BacklogConfig, key: BooleanConfigKey): boolean {
	if (key === "checkActiveBranches") return config.checkActiveBranches ?? true;
	return Boolean(config[key]);
}

function readTextValue(config: BacklogConfig, key: TextConfigKey): string {
	switch (key) {
		case "projectName":
			return config.projectName;
		case "defaultAssignee":
			return (config.defaultAssignee ?? []).join(", ");
		case "maxColumnWidth":
			return config.maxColumnWidth !== undefined ? String(config.maxColumnWidth) : "";
		case "defaultEditor":
			return config.defaultEditor ?? "";
		case "zeroPaddedIds":
			return config.zeroPaddedIds !== undefined ? String(config.zeroPaddedIds) : "0";
		case "activeBranchDays":
			return String(config.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays);
		case "defaultPort":
			return String(config.defaultPort ?? 6420);
	}
}

function buildSettingRows(config: BacklogConfig): SettingRow[] {
	const dodItems: SettingRow[] = (config.definitionOfDone ?? []).map((text, index) => ({
		kind: "dod-item",
		index,
		text,
	}));

	return [
		{ kind: "section", label: "Appearance" },
		{ kind: "theme" },
		{ kind: "section", label: "Project & Workflow" },
		{ kind: "text", key: "projectName", label: "Project Name" },
		{ kind: "picker", key: "defaultStatus", label: "Default Status" },
		{ kind: "text", key: "defaultAssignee", label: "Default Assignee", allowEmpty: true, placeholder: "@alice" },
		{ kind: "picker", key: "dateFormat", label: "Date Format" },
		{ kind: "text", key: "zeroPaddedIds", label: "Zero-Padded IDs", placeholder: "0" },
		{ kind: "readonly", label: "Task Prefix", getValue: (cfg) => `${cfg.prefixes?.task || "task"} (init-only)` },
		{ kind: "section", label: "Board & Editor" },
		{ kind: "boolean", key: "hideEmptyColumns", label: "Hide Empty Columns" },
		{ kind: "text", key: "maxColumnWidth", label: "Max Column Width", placeholder: "20" },
		{ kind: "text", key: "defaultEditor", label: "Default Editor", allowEmpty: true, placeholder: "nvim" },
		{ kind: "section", label: "Git & Branches" },
		{ kind: "boolean", key: "filesystemOnly", label: "Filesystem Only" },
		{ kind: "boolean", key: "autoCommit", label: "Auto Commit" },
		{ kind: "boolean", key: "remoteOperations", label: "Remote Operations" },
		{ kind: "boolean", key: "bypassGitHooks", label: "Bypass Git Hooks" },
		{ kind: "boolean", key: "checkActiveBranches", label: "Check Active Branches" },
		{
			kind: "text",
			key: "activeBranchDays",
			label: "Active Branch Days (0 = all)",
			placeholder: String(DEFAULT_INIT_CONFIG.activeBranchDays),
		},
		{ kind: "section", label: "Browser Server" },
		{ kind: "text", key: "defaultPort", label: "Default Port", placeholder: "6420" },
		{ kind: "boolean", key: "autoOpenBrowser", label: "Auto-Open Browser" },
		{ kind: "section", label: "Definition of Done Defaults" },
		...dodItems,
		{ kind: "dod-add" },
		{ kind: "section", label: "Config File" },
		{ kind: "open-config" },
	];
}

function formatBooleanBadge(on: boolean, theme: BacklogTuiTheme): string {
	return on ? tuiFg("● ON", theme.success, { bold: true }) : tuiFg("○ OFF", theme.muted);
}

function formatSettingRow(row: SettingRow, config: BacklogConfig, theme: BacklogTuiTheme): string {
	switch (row.kind) {
		case "section":
			return ` ${tuiFg(`── ${row.label} ──`, theme.muted, { bold: true })}`;
		case "theme": {
			const mode = getTuiColorMode();
			const active = `${mode} (${theme.mode})`;
			return ` {bold}TUI Color Theme{/bold} · ${tuiFg(active, theme.accentText, { bold: true })}`;
		}
		case "boolean": {
			const badge = formatBooleanBadge(readBooleanValue(config, row.key), theme);
			return ` ${row.label} · ${badge}`;
		}
		case "picker": {
			const val = blessed.helpers.escape(
				(row.key === "defaultStatus" ? config.defaultStatus : config.dateFormat) || "(unset)",
			);
			return ` ${row.label} · ${tuiFg(val, theme.accentText)}`;
		}
		case "text": {
			const raw = readTextValue(config, row.key);
			const val = raw ? tuiFg(blessed.helpers.escape(raw), theme.accentText) : tuiFg("(not set)", theme.muted);
			return ` ${row.label} · ${val}`;
		}
		case "readonly":
			return ` ${row.label} · ${tuiFg(blessed.helpers.escape(row.getValue(config)), theme.muted)}`;
		case "dod-item":
			return `   ${tuiFg(`#${row.index + 1}`, theme.accentText)} ${blessed.helpers.escape(row.text)}`;
		case "dod-add":
			return `   ${tuiFg("[+]", theme.accentText, { bold: true })}${tuiFg("Add Definition of Done Item", theme.ink)}`;
		case "open-config":
			return ` ${tuiFg("[E]", theme.accentText, { bold: true })}${tuiFg("Open config.yml in Editor", theme.ink)}`;
	}
}

function formatSummaryMarkdown(
	config: BacklogConfig,
	configPath: string,
	selectedRow: SettingRow | undefined,
	theme: BacklogTuiTheme,
): string {
	const priorities = getPriorityOptions(config)
		.map((item) => item.label)
		.join(", ");
	const lines = [
		`# ${config.projectName}`,
		"",
		`Config file: \`${configPath}\` · TUI Theme: **${getTuiColorMode()}** (resolved: **${theme.mode}**)`,
		"",
		"---",
		"",
		"## Managed Lists (`config.yml`)",
		"",
		`- **Statuses**: ${config.statuses.join(", ") || "(none)"}`,
		`- **Priorities**: ${priorities || "(none)"}`,
		`- **Types**: ${getTaskTypeValues(config).join(", ") || "(none)"}`,
		`- **Labels**: ${config.labels.join(", ") || "(none)"}`,
		`- **Decision Statuses**: ${getDecisionStatusValues(config).join(", ") || "(none)"}`,
	];

	if (selectedRow && selectedRow.kind === "dod-item") {
		lines.push("", "---", "", `## Selected DoD Item #${selectedRow.index + 1}`, "", selectedRow.text);
	}
	return lines.join("\n");
}

export async function mountSettingsTab(ctx: ShellTabContext): Promise<MountedTabController> {
	let theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);
	let modalOpen = false;
	let config: BacklogConfig = (await ctx.core.filesystem.loadConfig()) ?? {
		projectName: "Backlog",
		statuses: ["To Do", "In Progress", "Done"],
		labels: [],
		dateFormat: "yyyy-mm-dd",
	};
	let rows: SettingRow[] = [];

	const leftPane = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: "52%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Settings ",
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightPane = box({
		parent: ctx.viewport,
		top: 0,
		left: "52%",
		width: "48%",
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: " Configuration Summary ",
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const settingsList = list({
		parent: leftPane,
		top: 0,
		left: 1,
		width: "100%-4",
		height: "100%-2",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		style: { bg: "default", selected: { inverse: true, bold: true } },
	}) as ListInterface;

	const actionStrip = createInlineActionStrip({
		parent: rightPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const summaryView = markdownview({
		parent: rightPane,
		top: 1,
		left: 1,
		right: 1,
		bottom: 0,
		markdown: "",
		scrollbar: { ch: " ", inverse: true },
		style: { bg: "default", fg: "default", scrollbar: { bg: theme.borderMuted } },
	}) as MarkdownViewInterface;
	addScrollKeys(summaryView, ctx.screen);

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (h) => {
			leftPane.height = `100%-${h}`;
			rightPane.height = `100%-${h}`;
		},
	});
	const renderFooter = () => {
		const parts = [
			`${tuiFg("[Tab]", theme.accentText)}Next Tab`,
			`${tuiFg("[Enter/Space]", theme.accentText)}Toggle / Edit`,
			`${tuiFg("[T]", theme.accentText)}Cycle Theme`,
			`${tuiFg("[+]", theme.accentText)}Add DoD`,
			`${tuiFg("[X]", theme.accentText)}Remove DoD`,
			`${tuiFg("[E]", theme.accentText)}Open config.yml`,
			formatShellKeyHints(theme),
		];
		actionBar.setContent(` ${parts.join(" | ")}`);
	};

	const currentRow = (): SettingRow | undefined => rows[settingsList.selected ?? 0];

	const syncSummary = () => {
		theme = getTuiTheme();
		leftPane.style.border = { fg: theme.borderFocus };
		rightPane.style.border = { fg: theme.borderMuted };
		const selected = currentRow();
		const pills: InlineActionPill[] = [];
		if (selected && selected.kind !== "section" && selected.kind !== "readonly") {
			const isBoolean = selected.kind === "boolean";
			pills.push({
				id: "activate",
				shortcut: isBoolean ? "Space" : "Enter",
				label: isBoolean ? "Toggle" : "Edit",
				active: true,
				onPress: () => void activateSelectedRow(),
			});
		}
		if (selected && selected.kind === "theme") {
			pills.push({ id: "pick-theme", shortcut: "T", label: "Pick Theme", onPress: () => void pickThemeModal() });
		}
		if (selected && selected.kind === "dod-item") {
			pills.push({
				id: "remove-dod",
				shortcut: "X",
				label: "Remove Item",
				tone: "danger",
				onPress: () => void removeSelectedDodItem(),
			});
		}
		pills.push({ id: "add-dod", shortcut: "+", label: "Add DoD", onPress: () => void addDodItem() });
		pills.push({ id: "open-cfg", shortcut: "E", label: "config.yml", onPress: () => void openConfigInEditor() });
		actionStrip.update(pills);

		summaryView.setMarkdown(formatSummaryMarkdown(config, ctx.core.filesystem.configFilePath, selected, theme));
		ctx.screen.render();
	};

	const rebuildRows = (preserveIndex?: number) => {
		theme = getTuiTheme();
		rows = buildSettingRows(config);
		settingsList.setItems(rows.map((r) => formatSettingRow(r, config, theme)));
		const fallback = rows.findIndex((r) => r.kind !== "section");
		const target =
			preserveIndex !== undefined && preserveIndex >= 0 && preserveIndex < rows.length
				? preserveIndex
				: Math.max(0, fallback);
		settingsList.select(target);
		renderFooter();
		syncSummary();
	};

	const persistConfig = async (next: BacklogConfig, message: string) => {
		const idx = settingsList.selected ?? 0;
		await ctx.core.filesystem.saveConfig(next);
		config = (await ctx.core.filesystem.loadConfig()) ?? next;
		ctx.onConfigChanged?.(config);
		ctx.onDataChanged?.();
		rebuildRows(idx);
		actionBar.showNotice(` ${tuiFg(message, theme.success)}`);
	};

	const runModal = async (fn: () => Promise<void>) => {
		if (modalOpen) return;
		modalOpen = true;
		try {
			await fn();
		} catch (error) {
			actionBar.showNotice(` ${tuiFg(error instanceof Error ? error.message : String(error), theme.danger)}`);
		} finally {
			modalOpen = false;
			settingsList.focus();
			ctx.screen.render();
		}
	};

	const pickThemeModal = () =>
		runModal(async () => {
			const idx = settingsList.selected ?? 0;
			const chosen = await openSingleSelectFilterPopup({
				screen: ctx.screen,
				title: "TUI Color Theme",
				choices: [...THEME_CHOICES],
				selectedValue: getTuiColorMode(),
			});
			if (!chosen) return;
			theme = setTuiColorMode(chosen as TuiColorMode);
			ctx.onThemeChanged?.();
			rebuildRows(idx);
			actionBar.showNotice(` ${tuiFg(`TUI color theme: ${chosen} (${theme.mode})`, theme.success)}`);
		});

	const cycleThemeQuick = () => {
		if (modalOpen) return;
		const idx = settingsList.selected ?? 0;
		theme = cycleTuiColorMode();
		ctx.onThemeChanged?.();
		rebuildRows(idx);
		actionBar.showNotice(` ${tuiFg(`TUI color theme: ${getTuiColorMode()} (${theme.mode})`, theme.success)}`);
	};

	const openConfigInEditor = () =>
		runModal(async () => {
			const idx = settingsList.selected ?? 0;
			const ok = await ctx.core.openEditor(ctx.core.filesystem.configFilePath, ctx.screen);
			const reloaded = await ctx.core.filesystem.loadConfig();
			if (reloaded) {
				config = reloaded;
				ctx.onConfigChanged?.(config);
				ctx.onDataChanged?.();
			}
			rebuildRows(idx);
			actionBar.showNotice(
				ok
					? ` ${tuiFg("Reloaded config.yml.", theme.success)}`
					: ` ${tuiFg("Editor exited with an error.", theme.danger)}`,
			);
		});

	const addDodItem = () =>
		runModal(async () => {
			const item = await openTextPromptPopup({
				screen: ctx.screen,
				title: "Add Definition of Done Default",
				label: "Checklist item:",
				placeholder: "bun run test passes",
				confirmLabel: "Add",
			});
			if (!item) return;
			const nextDod = [...(config.definitionOfDone ?? []), item];
			await persistConfig({ ...config, definitionOfDone: nextDod }, "Added Definition of Done item.");
		});

	const removeSelectedDodItem = () =>
		runModal(async () => {
			const row = currentRow();
			if (row?.kind !== "dod-item") return;
			const ok = await openConfirmPopup({
				screen: ctx.screen,
				title: "Remove Definition of Done Item",
				message: `Remove "${row.text}" from project defaults?`,
			});
			if (!ok) return;
			const nextDod = (config.definitionOfDone ?? []).filter((_, i) => i !== row.index);
			await persistConfig({ ...config, definitionOfDone: nextDod }, "Removed Definition of Done item.");
		});

	const editTextSetting = (row: Extract<SettingRow, { kind: "text" }>) =>
		runModal(async () => {
			const nextValue = await openTextPromptPopup({
				screen: ctx.screen,
				title: row.label,
				label: `${row.label}:`,
				initialValue: readTextValue(config, row.key),
				placeholder: row.placeholder,
				allowEmpty: row.allowEmpty,
				confirmLabel: "Save",
			});
			if (nextValue === null) return;
			const applied = applyCliConfigSet(config, row.key, nextValue);
			if (!applied.ok) {
				actionBar.showNotice(` ${tuiFg(applied.errorLines[0] ?? "Invalid value.", theme.danger)}`);
				return;
			}
			if (applied.requiresEditorValidation && !(await isEditorAvailable(applied.requiresEditorValidation))) {
				actionBar.showNotice(
					` ${tuiFg(`Editor command not found: ${applied.requiresEditorValidation}`, theme.danger)}`,
				);
				return;
			}
			await persistConfig(applied.next, `Updated ${row.key}.`);
		});

	const editPickerSetting = (row: Extract<SettingRow, { kind: "picker" }>) =>
		runModal(async () => {
			const values = row.key === "defaultStatus" ? config.statuses : [...DATE_FORMATS];
			const current = (row.key === "defaultStatus" ? config.defaultStatus : config.dateFormat) ?? "";
			const chosen = await openSingleSelectFilterPopup({
				screen: ctx.screen,
				title: row.label,
				choices: values.map((v) => ({ label: v, value: v })),
				selectedValue: current,
			});
			if (chosen === null) return;
			const applied = applyCliConfigSet(config, row.key, chosen);
			if (!applied.ok) {
				actionBar.showNotice(` ${tuiFg(applied.errorLines[0] ?? "Invalid selection.", theme.danger)}`);
				return;
			}
			await persistConfig(applied.next, `Updated ${row.key} to ${chosen}.`);
		});

	const toggleBooleanSetting = async (row: Extract<SettingRow, { kind: "boolean" }>) => {
		if (modalOpen) return;
		const nextBool = !readBooleanValue(config, row.key);
		const applied = applyCliConfigSet(config, row.key, String(nextBool));
		if (!applied.ok) {
			actionBar.showNotice(` ${tuiFg(applied.errorLines[0] ?? "Invalid toggle.", theme.danger)}`);
			return;
		}
		await persistConfig(applied.next, `${row.key}: ${nextBool ? "ON" : "OFF"}`);
	};

	const editDodItem = (row: Extract<SettingRow, { kind: "dod-item" }>) =>
		runModal(async () => {
			const updated = await openTextPromptPopup({
				screen: ctx.screen,
				title: `Edit DoD Item #${row.index + 1}`,
				label: "Checklist item:",
				initialValue: row.text,
				confirmLabel: "Save",
			});
			if (!updated) return;
			const nextDod = [...(config.definitionOfDone ?? [])];
			nextDod[row.index] = updated;
			await persistConfig({ ...config, definitionOfDone: nextDod }, `Updated DoD item #${row.index + 1}.`);
		});

	const activateSelectedRow = async () => {
		const row = currentRow();
		if (!row || modalOpen) return;
		switch (row.kind) {
			case "section":
				return;
			case "readonly":
				actionBar.showNotice(` ${tuiFg("Task prefix is permanent after backlog init.", theme.muted)}`);
				return;
			case "theme":
				cycleThemeQuick();
				return;
			case "boolean":
				await toggleBooleanSetting(row);
				return;
			case "picker":
				await editPickerSetting(row);
				return;
			case "text":
				await editTextSetting(row);
				return;
			case "dod-add":
				await addDodItem();
				return;
			case "dod-item":
				await editDodItem(row);
				return;
			case "open-config":
				await openConfigInEditor();
				return;
		}
	};

	let selectedBeforeMouseDown = -1;
	settingsList.on("element mousedown", () => {
		selectedBeforeMouseDown = settingsList.selected ?? -1;
	});
	settingsList.on("select item", () => {
		syncSummary();
	});
	settingsList.on("select", () => {
		void activateSelectedRow();
	});
	settingsList.on("element click", () => {
		const idx = settingsList.selected ?? -1;
		const row = rows[idx];
		if (idx >= 0 && idx !== selectedBeforeMouseDown && (row?.kind === "boolean" || row?.kind === "theme")) {
			void activateSelectedRow();
		}
	});
	settingsList.key(["space"], () => {
		void activateSelectedRow();
	});

	keys.bind(["t", "T"], () => cycleThemeQuick());
	keys.bind(["+", "="], () => void addDodItem());
	keys.bind(["x", "X", "delete", "backspace"], () => void removeSelectedDodItem());
	keys.bind(["e", "E"], () => void openConfigInEditor());

	rebuildRows(1);
	settingsList.focus();

	return {
		isModalActive: () => modalOpen,
		focus: () => settingsList.focus(),
		onResize: () => actionBar.refresh(),
		destroy: () => {
			keys.unbindAll();
			actionBar.destroy();
			actionStrip.destroy();
			summaryView.destroy();
			settingsList.destroy();
			leftPane.destroy();
			rightPane.destroy();
		},
	};
}
