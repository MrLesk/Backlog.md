import type React from "react";
import { useI18n } from "../contexts/I18nContext";
import { choiceCardClass, INPUT_FIELD } from "./ui/controls";

export type BacklogDirectoryChoice = "backlog" | ".backlog" | "custom";
export type ConfigLocationChoice = "folder" | "root";

export interface AdvancedInitConfig {
	checkActiveBranches: boolean;
	remoteOperations: boolean;
	activeBranchDays: number;
	bypassGitHooks: boolean;
	autoCommit: boolean;
	zeroPaddedIds: number | null;
	taskPrefix: string;
	defaultPort: number;
	autoOpenBrowser: boolean;
}

interface InitializationAdvancedSettingsProps {
	isOpen: boolean;
	onToggle: () => void;
	backlogDirectorySource: BacklogDirectoryChoice;
	onBacklogDirectorySourceChange: (choice: BacklogDirectoryChoice) => void;
	backlogDirectory: string;
	onBacklogDirectoryChange: (dir: string) => void;
	configLocation: ConfigLocationChoice;
	onConfigLocationChange: (location: ConfigLocationChoice) => void;
	rootConfigPath: string | null;
	advancedConfig: AdvancedInitConfig;
	onAdvancedConfigChange: React.Dispatch<React.SetStateAction<AdvancedInitConfig>>;
}

function CheckboxOption({
	checked,
	onChange,
	title,
	description,
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	title: string;
	description?: string;
}) {
	return (
		<label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
			<input
				type="checkbox"
				checked={checked}
				onChange={(event) => onChange(event.target.checked)}
				className="checkbox focus-ring mt-0.5"
			/>
			<span>
				<span className="block font-medium text-ink">{title}</span>
				{description && <span className="block text-xs text-ink-3">{description}</span>}
			</span>
		</label>
	);
}

function RadioChoiceCard<Value extends string>({
	name,
	value,
	selected,
	onSelect,
	label,
	description,
}: {
	name: string;
	value: Value;
	selected: boolean;
	onSelect: (next: Value) => void;
	label: string;
	description: string;
}) {
	return (
		<label className={choiceCardClass(selected)}>
			<input
				type="radio"
				name={name}
				value={value}
				checked={selected}
				onChange={() => onSelect(value)}
				className="accent-ink focus-ring mt-0.5 shrink-0"
			/>
			<span className="min-w-0">
				<span className="block font-mono text-xs font-medium text-ink">{label}</span>
				<span className="block text-[11.5px] text-ink-3">{description}</span>
			</span>
		</label>
	);
}

function FolderLocationSection({
	backlogDirectorySource,
	onBacklogDirectorySourceChange,
	backlogDirectory,
	onBacklogDirectoryChange,
	configLocation,
	onConfigLocationChange,
	rootConfigFile,
}: {
	backlogDirectorySource: BacklogDirectoryChoice;
	onBacklogDirectorySourceChange: (choice: BacklogDirectoryChoice) => void;
	backlogDirectory: string;
	onBacklogDirectoryChange: (dir: string) => void;
	configLocation: ConfigLocationChoice;
	onConfigLocationChange: (location: ConfigLocationChoice) => void;
	rootConfigFile: string;
}) {
	const { t } = useI18n();
	const folderChoices = [
		{ id: "backlog" as const, label: "backlog/", description: t("init.storeInBacklog") },
		{ id: ".backlog" as const, label: ".backlog/", description: t("init.storeInDotBacklog") },
		{ id: "custom" as const, label: t("init.customPath"), description: t("init.useRootPointer", { file: rootConfigFile }) },
	];
	const configChoices = [
		{ id: "folder" as const, label: `${backlogDirectory}/config.yml`, description: t("init.storeConfigInFolder") },
		{ id: "root" as const, label: "backlog.config.yml", description: t("init.storeConfigInRoot") },
	];

	return (
		<div className="space-y-2">
			<h3 className="section-caption">{t("init.backlogFolder")}</h3>
			<div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
				{folderChoices.map((option) => (
					<RadioChoiceCard
						key={option.id}
						name="backlogDirectorySource"
						value={option.id}
						selected={backlogDirectorySource === option.id}
						onSelect={onBacklogDirectorySourceChange}
						label={option.label}
						description={option.description}
					/>
				))}
			</div>

			{backlogDirectorySource === "custom" ? (
				<div className="space-y-1 pt-1">
					<label htmlFor="customBacklogDir" className="block text-xs font-medium text-ink-2">
						{t("init.relativeDirLabel")}
					</label>
					<input
						id="customBacklogDir"
						type="text"
						value={backlogDirectory}
						onChange={(e) => onBacklogDirectoryChange(e.target.value)}
						placeholder={t("init.relativeDirPlaceholder")}
						className={`${INPUT_FIELD} font-mono text-xs`}
					/>
					<p className="text-[11.5px] text-ink-3">{t("init.relativeDirHint", { file: rootConfigFile })}</p>
				</div>
			) : (
				<div className="space-y-1.5 pt-2">
					<span className="block text-xs font-medium text-ink-2">{t("init.configLocation")}</span>
					<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
						{configChoices.map((option) => (
							<RadioChoiceCard
								key={option.id}
								name="configLocation"
								value={option.id}
								selected={configLocation === option.id}
								onSelect={onConfigLocationChange}
								label={option.label}
								description={option.description}
							/>
						))}
					</div>
				</div>
			)}
		</div>
	);
}

function WorkflowAndIdSections({
	advancedConfig,
	onAdvancedConfigChange,
}: {
	advancedConfig: AdvancedInitConfig;
	onAdvancedConfigChange: React.Dispatch<React.SetStateAction<AdvancedInitConfig>>;
}) {
	const { t } = useI18n();
	const update = (patch: Partial<AdvancedInitConfig>) =>
		onAdvancedConfigChange((prev) => ({ ...prev, ...patch }));

	return (
		<>
			<div className="grid grid-cols-1 gap-4 border-t border-line-soft pt-3.5 sm:grid-cols-2">
				<div className="space-y-2.5">
					<h3 className="section-caption">{t("init.branchSettings")}</h3>
					<CheckboxOption
						checked={advancedConfig.checkActiveBranches}
						onChange={(checked) =>
							update({
								checkActiveBranches: checked,
								remoteOperations: checked ? advancedConfig.remoteOperations : false,
							})
						}
						title={t("init.checkActiveBranches")}
						description={t("init.checkActiveBranchesDesc")}
					/>
					{advancedConfig.checkActiveBranches && (
						<div className="space-y-2.5 pl-6">
							<CheckboxOption
								checked={advancedConfig.remoteOperations}
								onChange={(remoteOperations) => update({ remoteOperations })}
								title={t("init.includeRemoteBranches")}
								description={t("init.includeRemoteBranchesDesc")}
							/>
							<div className="flex items-center gap-2">
								<label htmlFor="activeBranchDays" className="text-xs text-ink-2">
									{t("init.activeBranchDays")}
								</label>
								<input
									id="activeBranchDays"
									type="number"
									min={1}
									max={365}
									value={advancedConfig.activeBranchDays}
									onChange={(e) => update({ activeBranchDays: Number.parseInt(e.target.value, 10) || 30 })}
									className={`${INPUT_FIELD} w-20 font-mono text-xs`}
								/>
							</div>
						</div>
					)}
				</div>

				<div className="space-y-2.5">
					<h3 className="section-caption">{t("init.gitSettings")}</h3>
					<CheckboxOption
						checked={advancedConfig.autoCommit}
						onChange={(autoCommit) => update({ autoCommit })}
						title={t("init.autoCommit")}
						description={t("init.autoCommitDesc")}
					/>
					<CheckboxOption
						checked={advancedConfig.bypassGitHooks}
						onChange={(bypassGitHooks) => update({ bypassGitHooks })}
						title={t("init.bypassGitHooks")}
						description={t("init.bypassGitHooksDesc")}
					/>
				</div>
			</div>

			<div className="grid grid-cols-1 gap-4 border-t border-line-soft pt-3.5 sm:grid-cols-2">
				<div className="space-y-2.5">
					<h3 className="section-caption">{t("init.idFormatting")}</h3>
					<div className="space-y-1">
						<label htmlFor="initTaskPrefix" className="block text-xs font-medium text-ink-2">
							{t("init.taskPrefix")}
						</label>
						<input
							id="initTaskPrefix"
							type="text"
							value={advancedConfig.taskPrefix}
							onChange={(e) => update({ taskPrefix: e.target.value.replace(/[^a-zA-Z]/g, "") })}
							placeholder="task"
							className={`${INPUT_FIELD} w-28 font-mono text-xs`}
						/>
						<p className="text-[11.5px] text-ink-3">{t("init.taskPrefixDesc")}</p>
					</div>
					<CheckboxOption
						checked={advancedConfig.zeroPaddedIds !== null}
						onChange={(enabled) => update({ zeroPaddedIds: enabled ? 3 : null })}
						title={t("init.zeroPaddedIds")}
						description={t("init.zeroPaddedIdsDesc")}
					/>
					{advancedConfig.zeroPaddedIds !== null && (
						<div className="flex items-center gap-2 pl-6">
							<label htmlFor="zeroPadDigits" className="text-xs text-ink-2">
								{t("init.numberOfDigits")}
							</label>
							<input
								id="zeroPadDigits"
								type="number"
								min={1}
								max={10}
								value={advancedConfig.zeroPaddedIds}
								onChange={(e) => update({ zeroPaddedIds: Number.parseInt(e.target.value, 10) || 3 })}
								className={`${INPUT_FIELD} w-20 font-mono text-xs`}
							/>
						</div>
					)}
				</div>

				<div className="space-y-2.5">
					<h3 className="section-caption">{t("init.webUi")}</h3>
					<div className="space-y-1">
						<label htmlFor="initDefaultPort" className="block text-xs font-medium text-ink-2">
							{t("init.defaultPort")}
						</label>
						<input
							id="initDefaultPort"
							type="number"
							min={1}
							max={65535}
							value={advancedConfig.defaultPort}
							onChange={(e) => update({ defaultPort: Number.parseInt(e.target.value, 10) || 6420 })}
							className={`${INPUT_FIELD} w-28 font-mono text-xs`}
						/>
					</div>
					<CheckboxOption
						checked={advancedConfig.autoOpenBrowser}
						onChange={(autoOpenBrowser) => update({ autoOpenBrowser })}
						title={t("init.autoOpenBrowser")}
					/>
				</div>
			</div>
		</>
	);
}

export default function InitializationAdvancedSettings({
	isOpen,
	onToggle,
	backlogDirectorySource,
	onBacklogDirectorySourceChange,
	backlogDirectory,
	onBacklogDirectoryChange,
	configLocation,
	onConfigLocationChange,
	rootConfigPath,
	advancedConfig,
	onAdvancedConfigChange,
}: InitializationAdvancedSettingsProps) {
	const { t } = useI18n();
	const rootConfigFile = rootConfigPath ?? "backlog.config.yml";
	const configSummary =
		configLocation === "root" || backlogDirectorySource === "custom"
			? rootConfigFile
			: `${backlogDirectory}/config.yml`;

	return (
		<div className="rounded-control border border-line bg-surface-2/45">
			<button
				type="button"
				aria-expanded={isOpen}
				onClick={onToggle}
				className="flex w-full items-center justify-between gap-3 rounded-control px-3.5 py-2.5 text-left transition-colors duration-150 hover:bg-hover focus-ring"
			>
				<span className="flex items-center gap-2 text-[13px] font-medium text-ink">
					<svg
						viewBox="0 0 16 16"
						className={`size-3.5 shrink-0 text-ink-3 transition-transform duration-150 ${isOpen ? "rotate-90" : ""}`}
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
						strokeLinecap="round"
						strokeLinejoin="round"
						aria-hidden="true"
					>
						<path d="m6 4 4 4-4 4" />
					</svg>
					<span>{t("init.advancedHeading")}</span>
				</span>
				<span className="truncate font-mono text-xs text-ink-3">
					{configSummary} · :{advancedConfig.defaultPort}
				</span>
			</button>

			{isOpen && (
				<div className="space-y-5 border-t border-line-soft px-3.5 py-3.5">
					<FolderLocationSection
						backlogDirectorySource={backlogDirectorySource}
						onBacklogDirectorySourceChange={onBacklogDirectorySourceChange}
						backlogDirectory={backlogDirectory}
						onBacklogDirectoryChange={onBacklogDirectoryChange}
						configLocation={configLocation}
						onConfigLocationChange={onConfigLocationChange}
						rootConfigFile={rootConfigFile}
					/>
					<WorkflowAndIdSections
						advancedConfig={advancedConfig}
						onAdvancedConfigChange={onAdvancedConfigChange}
					/>
				</div>
			)}
		</div>
	);
}
