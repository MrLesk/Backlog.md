import type React from "react";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_INIT_CONFIG } from "../../constants/index.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { browserView } from "../lib/view-preferences";
import BrandMark from "./BrandMark";
import InitializationAdvancedSettings, {
	type AdvancedInitConfig,
	type BacklogDirectoryChoice,
	type ConfigLocationChoice,
} from "./InitializationAdvancedSettings";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeToggle from "./ThemeToggle";
import { Button, INPUT_FIELD } from "./ui";

interface InitializationScreenProps {
	onInitialized: () => void;
}

const INITIAL_ADVANCED_CONFIG: AdvancedInitConfig = {
	checkActiveBranches: DEFAULT_INIT_CONFIG.checkActiveBranches,
	remoteOperations: DEFAULT_INIT_CONFIG.remoteOperations,
	activeBranchDays: DEFAULT_INIT_CONFIG.activeBranchDays,
	bypassGitHooks: DEFAULT_INIT_CONFIG.bypassGitHooks,
	autoCommit: DEFAULT_INIT_CONFIG.autoCommit,
	zeroPaddedIds: DEFAULT_INIT_CONFIG.zeroPaddedIds ?? null,
	taskPrefix: "",
	defaultPort: DEFAULT_INIT_CONFIG.defaultPort,
	autoOpenBrowser: DEFAULT_INIT_CONFIG.autoOpenBrowser,
};

function normalizeRelativeBacklogDirectory(value: string): string | null {
	const trimmed = value.trim();
	if (!trimmed) return null;
	if (/^(?:[a-zA-Z]:)?[\\/]/.test(trimmed)) return null;
	const normalized = trimmed.replace(/\\/g, "/").replace(/\/+$/g, "");
	if (!normalized || normalized === "." || normalized === ".." || normalized.startsWith("../")) {
		return null;
	}
	return normalized;
}

const InitializationScreen: React.FC<InitializationScreenProps> = ({ onInitialized }) => {
	const { apiClient } = useBrowserAccess();
	const { t } = useI18n();

	const [projectName, setProjectName] = useState("");
	const [projectPath, setProjectPath] = useState<string | null>(null);
	const userEditedProjectName = useRef(false);

	const [showAdvanced, setShowAdvanced] = useState(false);
	const [backlogDirectorySource, setBacklogDirectorySource] = useState<BacklogDirectoryChoice>("backlog");
	const [backlogDirectory, setBacklogDirectory] = useState("backlog");
	const [configLocation, setConfigLocation] = useState<ConfigLocationChoice>("folder");
	const [advancedConfig, setAdvancedConfig] = useState<AdvancedInitConfig>(INITIAL_ADVANCED_CONFIG);

	const [pending, setPending] = useState<"init" | "reopen" | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let active = true;
		const loadDefaults = async () => {
			try {
				const status = await apiClient.checkStatus();
				if (!active || status.initialized) return;
				setProjectPath(status.projectPath || null);
				if (!userEditedProjectName.current) setProjectName(status.defaultProjectName);
				const suggestedSource = status.backlogDirectorySource ?? "backlog";
				const suggestedDirectory = status.backlogDirectory ?? "backlog";
				setBacklogDirectorySource(suggestedSource);
				setBacklogDirectory(suggestedDirectory);
				setConfigLocation(status.configLocation ?? (suggestedSource === "custom" ? "root" : "folder"));
			} catch {
				// Keep built-in defaults when status lookup fails.
			}
		};
		void loadDefaults();
		return () => {
			active = false;
		};
	}, [apiClient]);

	const handleDirectorySourceChange = (choice: BacklogDirectoryChoice) => {
		setBacklogDirectorySource(choice);
		if (choice !== "custom") setBacklogDirectory(choice);
	};

	const isCustomDirValid =
		backlogDirectorySource !== "custom" || normalizeRelativeBacklogDirectory(backlogDirectory) !== null;
	const isAdvancedCustomized = JSON.stringify(advancedConfig) !== JSON.stringify(INITIAL_ADVANCED_CONFIG);
	const canSubmit = projectName.trim().length > 0 && isCustomDirValid && !pending;

	const reopenLast = async () => {
		setPending("reopen");
		setError(null);
		try {
			await apiClient.reopenLast();
			window.location.replace("/?reopened");
		} catch (err) {
			setError(err instanceof Error ? err.message : t("common.tryAgain"));
			setPending(null);
		}
	};

	const handleInitialize = async (event: React.FormEvent) => {
		event.preventDefault();
		if (!projectName.trim()) {
			setError(t("init.projectNameRequired"));
			return;
		}
		if (!isCustomDirValid) return;

		setPending("init");
		setError(null);

		try {
			const normalizedBacklogDirectory =
				backlogDirectorySource === "custom"
					? normalizeRelativeBacklogDirectory(backlogDirectory) ?? backlogDirectory
					: backlogDirectory;
			await apiClient.initializeProject({
				projectName: projectName.trim(),
				backlogDirectory: normalizedBacklogDirectory,
				backlogDirectorySource,
				configLocation: backlogDirectorySource === "custom" ? "root" : configLocation,
				advancedConfig: isAdvancedCustomized
					? {
							...advancedConfig,
							zeroPaddedIds: advancedConfig.zeroPaddedIds || undefined,
							taskPrefix: advancedConfig.taskPrefix || undefined,
						}
					: undefined,
			});
			onInitialized();
		} catch (err) {
			setError(err instanceof Error ? err.message : t("init.failedToInitialize"));
			setPending(null);
		}
	};

	const handleProjectNameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		userEditedProjectName.current = true;
		setProjectName(event.target.value);
		if (error) setError(null);
	};

	const toggleAdvanced = () => setShowAdvanced((open) => !open);

	const isInitializing = pending === "init";
	const submitLabel = isInitializing ? t("init.initializing") : t("init.initializeProject");

	const projectFields = (
		<div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,1fr)]">
			<div className="space-y-1.5">
				<label htmlFor="initProjectName" className="block text-[13px] font-medium text-ink-2">
					{t("init.projectNameHeading")}
				</label>
				<input
					id="initProjectName"
					type="text"
					value={projectName}
					onChange={handleProjectNameChange}
					placeholder={t("init.projectNamePlaceholder")}
					className={INPUT_FIELD}
					autoFocus={!browserView.reopenPath}
				/>
			</div>
			<div className="space-y-1">
				<label htmlFor="initTaskPrefix" className="block text-[13px] font-medium text-ink-2">
					{t("init.taskPrefix")}
				</label>
				<input
					id="initTaskPrefix"
					type="text"
					value={advancedConfig.taskPrefix}
					onChange={(e) => setAdvancedConfig({ ...advancedConfig, taskPrefix: e.target.value.replace(/[^a-zA-Z]/g, "") })}
					placeholder="task"
					className={`${INPUT_FIELD} w-28 font-mono text-xs`}
				/>
				<p className="text-[11.5px] text-ink-3">{t("init.taskPrefixDesc")}</p>
			</div>
		</div>
	);

	return (
		<div className="flex min-h-screen flex-col items-center justify-center bg-paper px-4 py-8 transition-colors duration-200">
			<div className="w-full max-w-xl space-y-3">
				<div className="flex items-center justify-between gap-3 px-1">
					<BrandMark />
					<div className="flex items-center gap-1.5">
						<ThemeToggle />
						<LanguageSwitcher variant="pill" />
					</div>
				</div>

				{browserView.reopenPath && (
					<button
						type="button"
						autoFocus
						disabled={!!pending}
						onClick={reopenLast}
						className="focus-ring flex w-full items-center gap-3 rounded-panel border border-line bg-surface px-6 py-4 text-left shadow-xs hover:border-ink-3 disabled:opacity-60"
					>
						<span className="shrink-0 text-sm font-semibold text-ink">{t("init.openLast")}</span>
						<span dir="rtl" className="min-w-0 flex-1 truncate text-left font-mono text-xs text-ink-2" title={browserView.reopenPath}>
							<bdi dir="ltr">{browserView.reopenPath}</bdi>
						</span>
						<span aria-hidden="true" className="text-ink-2">→</span>
					</button>
				)}

				<form
					onSubmit={handleInitialize}
					className="space-y-5 rounded-panel border border-line bg-surface p-6 shadow-xs"
				>
					<div className="space-y-1">
						<h1 className="text-lg font-semibold tracking-tight text-ink">{t("init.title")}</h1>
						{projectPath && (
							<p dir="rtl" className="truncate text-left font-mono text-xs text-ink-3" title={projectPath}>
								<bdi dir="ltr">{projectPath}</bdi>
							</p>
						)}
					</div>

					{error && (
						<div
							role="alert"
							className="rounded-control border border-blocked bg-blocked-bg px-3 py-2 text-[13px] text-blocked"
						>
							{error}
						</div>
					)}

					{projectFields}

					<InitializationAdvancedSettings
						isOpen={showAdvanced}
						onToggle={toggleAdvanced}
						backlogDirectorySource={backlogDirectorySource}
						onBacklogDirectorySourceChange={handleDirectorySourceChange}
						backlogDirectory={backlogDirectory}
						onBacklogDirectoryChange={setBacklogDirectory}
						configLocation={configLocation}
						onConfigLocationChange={setConfigLocation}
						advancedConfig={advancedConfig}
						onAdvancedConfigChange={setAdvancedConfig}
					/>

					<div className="flex items-center justify-end border-t border-line-soft pt-4">
						<Button type="submit" variant="primary" loading={isInitializing} disabled={!canSubmit}>
							{submitLabel}
						</Button>
					</div>
				</form>
			</div>
		</div>
	);
};

export default InitializationScreen;
