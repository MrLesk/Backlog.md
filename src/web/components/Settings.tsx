import { type InputHTMLAttributes, type ReactNode, useEffect, useId, useState } from "react";
import type { BacklogConfig } from "../../types";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { PageHeader } from "./PageHeader";
import { TaskPrefix } from "./ProjectMark";
import PropertySelect from "./PropertySelect";
import StatusMark from "./StatusMark";
import { SuccessToast } from "./SuccessToast";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";

const DATE_FORMATS = ["yyyy-mm-dd", "dd/mm/yyyy", "mm/dd/yyyy"];

/** A text or number field of a setting. The form frames every field, as the dialog that creates a task does. */
const FIELD = "property-field text-ink aria-invalid:border-blocked";

/**
 * A Definition of Done item, framed as the fields of the checklist editor of the task page. The items form a list of
 * their own, so their frames line up with the section's edge, where a setting's field lines its text up with the values
 * of its column instead.
 */
const ITEM_FIELD =
	"compact-control min-w-0 flex-1 border border-line bg-surface px-2 text-sm text-ink placeholder:text-ink-3 focus-ring";

/**
 * The config as Save sends it. Definition of Done items are trimmed and empty ones left out. The list is always sent,
 * because an empty list tells the server to clear the saved items.
 */
function configToSave(config: BacklogConfig): BacklogConfig {
	const definitionOfDone = (config.definitionOfDone ?? [])
		.map((item) => item.trim())
		.filter((item) => item.length > 0);
	return { ...config, definitionOfDone };
}

/**
 * The choices of a select for a setting. A stored value the choices do not list, such as a custom date format, is
 * offered as it is, as a task's status is, and a setting with nothing stored is offered as None. Pass the stored value,
 * not the edited one, so that choice stays offered while the setting is edited.
 */
function choicesIncluding(stored: string | undefined, values: string[]) {
	const storedChoice = stored ?? "";
	const listed = values.includes(storedChoice) ? values : [storedChoice, ...values];
	return listed.map((item) => ({ value: item, label: item || "None" }));
}

/** The project's task prefix; a config without one uses the default, task. */
function taskPrefixOf(config: BacklogConfig): string {
	return config.prefixes?.task || "task";
}

/**
 * The messages Save shows under the fields it refuses, keyed by field ID. They follow the order of the page, so the
 * first key names the first invalid field.
 */
function validationErrorsOf(config: BacklogConfig): Record<string, string> {
	const errors: Record<string, string> = {};
	if (!config.projectName.trim()) errors.projectName = "Project name is required";
	if (config.defaultPort && (config.defaultPort < 1 || config.defaultPort > 65535)) {
		errors.defaultPort = "Port must be between 1 and 65535";
	}
	return errors;
}

const Settings = () => {
	const { apiClient, canWrite } = useBrowserAccess();
	const [config, setConfig] = useState<BacklogConfig | null>(null);
	const [originalConfig, setOriginalConfig] = useState<BacklogConfig | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [showSuccess, setShowSuccess] = useState(false);
	const [statuses, setStatuses] = useState<string[]>([]);
	const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
	// The Definition of Done item that Add item appended: its field takes keyboard focus as it appears.
	const [addedItemIndex, setAddedItemIndex] = useState<number | null>(null);

	useEffect(() => {
		loadConfig();
		loadStatuses();
	}, [apiClient]);

	// A config that cannot be read stays null, and the page says it could not load.
	const loadConfig = async () => {
		try {
			setLoading(true);
			const data = await apiClient.fetchConfig();
			setConfig(data);
			setOriginalConfig(data);
		} catch (err) {
			console.error("Failed to load configuration:", err);
		} finally {
			setLoading(false);
		}
	};

	// A published site answers from its snapshot, so the status marks show there too.
	const loadStatuses = async () => {
		try {
			const data = await apiClient.fetchStatuses();
			setStatuses(data);
		} catch (err) {
			console.error("Failed to load statuses:", err);
		}
	};

	const handleInputChange = <Field extends keyof BacklogConfig>(field: Field, value: BacklogConfig[Field]) => {
		if (!config) return;

		setConfig({
			...config,
			[field]: value,
		});

		// Clear validation error for this field
		if (validationErrors[field]) {
			setValidationErrors({
				...validationErrors,
				[field]: "",
			});
		}
	};

	const handleSave = async () => {
		if (!config) return;
		const errors = validationErrorsOf(config);
		setValidationErrors(errors);
		const firstInvalidField = Object.keys(errors)[0];
		if (firstInvalidField) {
			// Save sits in the header, so the message under the field can be out of view; focus scrolls the field into it.
			document.getElementById(firstInvalidField)?.focus();
			return;
		}

		try {
			setSaving(true);
			// The server decides which of these fields a browser may change and returns what it saved.
			const savedConfig = await apiClient.updateConfig(configToSave(config));
			setConfig(savedConfig);
			setOriginalConfig(savedConfig);
			setShowSuccess(true);
			setTimeout(() => setShowSuccess(false), 3000);
			setSaveError(null);
		} catch (err) {
			setSaveError(err instanceof Error ? err.message : "Failed to save configuration");
		} finally {
			setSaving(false);
		}
	};

	// Back to what is stored: the changes, their validation messages and the message of a failed save all go.
	const handleCancel = () => {
		setConfig(originalConfig);
		setValidationErrors({});
		setSaveError(null);
	};

	// Compared as Save sends them, so an empty item or a change of spaces alone sends nothing.
	const hasUnsavedChanges =
		config !== null &&
		originalConfig !== null &&
		JSON.stringify(configToSave(config)) !== JSON.stringify(configToSave(originalConfig));

	// A writable browser shows Cancel and Save from the first paint, disabled until there is a change to save, so the
	// header keeps its height when the settings arrive. A failed save says why beside them, where Save was clicked.
	const toolbar = canWrite ? (
		<div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
			{saveError && (
				<p role="alert" className="text-[13px] text-blocked">
					{saveError}
				</p>
			)}
			<div className="flex gap-1.5">
				<button type="button" onClick={handleCancel} disabled={!hasUnsavedChanges || saving} className={SECONDARY_BUTTON}>
					Cancel
				</button>
				<button type="button" onClick={handleSave} disabled={!hasUnsavedChanges || saving} className={PRIMARY_BUTTON}>
					{saving ? "Saving…" : "Save"}
				</button>
			</div>
		</div>
	) : undefined;

	if (loading) {
		return (
			<SettingsPage toolbar={toolbar}>
				<p role="status" className="text-sm text-ink-2">
					Loading settings…
				</p>
			</SettingsPage>
		);
	}

	if (!config) {
		return (
			<SettingsPage toolbar={toolbar}>
				<p role="alert" className="text-sm text-blocked">
					Failed to load configuration
				</p>
			</SettingsPage>
		);
	}

	if (!canWrite) {
		return (
			<SettingsPage>
				<PublishedSettings config={config} statuses={statuses} />
			</SettingsPage>
		);
	}

	const definitionOfDone = config.definitionOfDone ?? [];
	// What is stored: a select keeps offering its stored value, None included, while the setting is edited.
	const storedConfig = originalConfig ?? config;

	return (
		<>
			<SettingsPage toolbar={toolbar}>
				<SettingsSection title="Project">
					<SettingRows>
						<SettingRow label="Project name" labelFor="projectName">
							<input
								id="projectName"
								type="text"
								value={config.projectName}
								onChange={(e) => handleInputChange("projectName", e.target.value)}
								aria-invalid={validationErrors.projectName ? true : undefined}
								aria-describedby={validationErrors.projectName ? "projectName-error" : undefined}
								className={FIELD}
							/>
							<FieldError id="projectName-error" message={validationErrors.projectName} />
						</SettingRow>
						<SettingRow label="Date display format">
							<PropertySelect
								label="Date display format"
								value={config.dateFormat}
								choices={choicesIncluding(storedConfig.dateFormat, DATE_FORMATS)}
								onChange={(value) => handleInputChange("dateFormat", value)}
							>
								<span className="truncate font-mono text-xs">{config.dateFormat}</span>
							</PropertySelect>
						</SettingRow>
					</SettingRows>
				</SettingsSection>

				<SettingsSection title="Workflow">
					<SettingRows>
						<CheckboxSetting
							id="autoCommit"
							label="Auto commit"
							checked={config.autoCommit}
							onChange={(checked) => handleInputChange("autoCommit", checked)}
						/>
						<CheckboxSetting
							id="remoteOperations"
							label="Remote operations"
							checked={config.remoteOperations}
							onChange={(checked) => handleInputChange("remoteOperations", checked)}
						/>
						<SettingRow label="Default status">
							<PropertySelect
								label="Default status"
								value={config.defaultStatus ?? ""}
								choices={choicesIncluding(storedConfig.defaultStatus, statuses)}
								// None is the empty choice: back to nothing stored, so choosing it again leaves nothing to save.
								onChange={(value) => handleInputChange("defaultStatus", value || undefined)}
							>
								<DefaultStatus status={config.defaultStatus} statuses={statuses} />
							</PropertySelect>
						</SettingRow>
					</SettingRows>
				</SettingsSection>

				<SettingsSection title="Definition of Done defaults">
					{definitionOfDone.length > 0 && (
						<ul className="flex flex-col gap-2">
							{definitionOfDone.map((item, index) => (
								<li key={`definition-of-done-${index}`} className="flex items-center gap-2">
									<input
										type="text"
										value={item}
										onChange={(e) => {
											const next = [...definitionOfDone];
											next[index] = e.target.value;
											handleInputChange("definitionOfDone", next);
										}}
										aria-label={`Definition of Done item ${index + 1}`}
										autoFocus={index === addedItemIndex}
										placeholder="Checklist item"
										className={ITEM_FIELD}
									/>
									<button
										type="button"
										onClick={() =>
											handleInputChange(
												"definitionOfDone",
												definitionOfDone.filter((_, idx) => idx !== index),
											)
										}
										aria-label={`Remove Definition of Done item ${index + 1}`}
										className="inline-flex compact-control shrink-0 items-center px-2 text-xs font-medium text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-blocked focus-ring"
									>
										Remove
									</button>
								</li>
							))}
						</ul>
					)}
					<button
						type="button"
						onClick={() => {
							setAddedItemIndex(definitionOfDone.length);
							handleInputChange("definitionOfDone", [...definitionOfDone, ""]);
						}}
						className={`${SECONDARY_BUTTON} self-start`}
					>
						<svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
							<path d="M8 3.5v9M3.5 8h9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
						</svg>
						Add item
					</button>
				</SettingsSection>

				<SettingsSection title="Web UI">
					<SettingRows>
						<SettingRow label="Default port" labelFor="defaultPort">
							<NumberField
								id="defaultPort"
								min="1"
								max="65535"
								value={config.defaultPort || 6420}
								onChange={(e) => handleInputChange("defaultPort", parseInt(e.target.value) || 6420)}
								aria-invalid={validationErrors.defaultPort ? true : undefined}
								aria-describedby={validationErrors.defaultPort ? "defaultPort-error" : undefined}
							/>
							<FieldError id="defaultPort-error" message={validationErrors.defaultPort} />
						</SettingRow>
						<CheckboxSetting
							id="autoOpenBrowser"
							label="Auto open browser"
							checked={config.autoOpenBrowser}
							onChange={(checked) => handleInputChange("autoOpenBrowser", checked)}
						/>
						<CheckboxSetting
							id="hideEmptyColumns"
							label="Hide empty columns"
							checked={config.hideEmptyColumns}
							onChange={(checked) => handleInputChange("hideEmptyColumns", checked)}
						/>
					</SettingRows>
				</SettingsSection>

				<SettingsSection title="Advanced">
					<SettingRows>
						<SettingRow label="Max column width" labelFor="maxColumnWidth">
							<NumberField
								id="maxColumnWidth"
								min="20"
								max="200"
								value={config.maxColumnWidth}
								onChange={(e) => handleInputChange("maxColumnWidth", parseInt(e.target.value) || 80)}
							/>
						</SettingRow>
						<SettingRow label="Zero-padded IDs" labelFor="zeroPaddedIds">
							<NumberField
								id="zeroPaddedIds"
								min="0"
								max="10"
								value={config.zeroPaddedIds || 0}
								onChange={(e) => handleInputChange("zeroPaddedIds", parseInt(e.target.value) || 0)}
							/>
							<span className="text-xs text-ink-3">digits</span>
						</SettingRow>
						<SettingRow label="Task prefix">
							<TaskPrefix prefix={taskPrefixOf(config)} />
							<p className="basis-full text-xs text-balance text-ink-3">
								Changing it in config.yml breaks existing task IDs.
							</p>
						</SettingRow>
					</SettingRows>
				</SettingsSection>
			</SettingsPage>

			{showSuccess && (
				<SuccessToast message="Settings saved successfully!" onDismiss={() => setShowSuccess(false)} />
			)}
		</>
	);
};

/**
 * The settings a published site carries, as text: the site is read-only, so it offers no field or button.
 *
 * A new setting takes more than a row of the form above: the server saves only the fields listed in handleUpdateConfig
 * (src/server/project.ts), and a published site carries only the fields publishedConfig copies
 * (src/server/browser-export.ts), which this list then shows.
 */
function PublishedSettings({ config, statuses }: { config: BacklogConfig; statuses: string[] }) {
	const definitionOfDone = config.definitionOfDone ?? [];
	return (
		<>
			<SettingsSection title="Project">
				<SettingRows>
					<SettingRow label="Project name">
						<SettingValue value={config.projectName} />
					</SettingRow>
					<SettingRow label="Date display format">
						<SettingValue value={config.dateFormat} mono />
					</SettingRow>
				</SettingRows>
			</SettingsSection>

			<SettingsSection title="Workflow">
				<SettingRows>
					<SettingRow label="Default status">
						<DefaultStatus status={config.defaultStatus} statuses={statuses} />
					</SettingRow>
				</SettingRows>
			</SettingsSection>

			<SettingsSection title="Definition of Done defaults">
				{definitionOfDone.length > 0 ? (
					<ul className="flex flex-col gap-1.5 text-sm text-ink">
						{definitionOfDone.map((item, index) => (
							<li key={`definition-of-done-${index}`} className="wrap-anywhere">
								{/* Numbered as a task's checklist is, so long items do not run together. */}
								<span className="mr-1.5 font-mono text-xs font-medium text-ink-3">#{index + 1}</span>
								{item}
							</li>
						))}
					</ul>
				) : (
					<SettingValue />
				)}
			</SettingsSection>

			<SettingsSection title="Web UI">
				<SettingRows>
					<SettingRow label="Hide empty columns">
						<SettingValue value={config.hideEmptyColumns ? "Yes" : "No"} />
					</SettingRow>
				</SettingRows>
			</SettingsSection>

			<SettingsSection title="Advanced">
				<SettingRows>
					<SettingRow label="Max column width">
						<SettingValue value={config.maxColumnWidth} mono />
					</SettingRow>
					<SettingRow label="Zero-padded IDs">
						<SettingValue value={config.zeroPaddedIds ?? 0} mono />
						<span className="text-xs text-ink-3">digits</span>
					</SettingRow>
					<SettingRow label="Task prefix">
						<TaskPrefix prefix={taskPrefixOf(config)} />
					</SettingRow>
				</SettingRows>
			</SettingsSection>
		</>
	);
}

interface SettingsPageProps {
	/** Cancel and Save, with the message of a failed save; a read-only site has none. */
	toolbar?: ReactNode;
	/** The sections of the page, or the line that says it is loading or could not load. */
	children: ReactNode;
}

/**
 * The frame of every state of the page: the header, then one column at the left with a hairline between its sections.
 * From md up the header stays in place and only the column scrolls, as on the Tasks page, so Cancel and Save stay in
 * reach. The column frames every field of the form, as the dialog that creates a task does (data-framed-fields).
 */
function SettingsPage({ toolbar, children }: SettingsPageProps) {
	return (
		<div className="flex min-h-full flex-col md:h-full">
			<PageHeader title={APP_PAGES.settings.label}>{toolbar}</PageHeader>
			<div className="panel-gutter pt-5 pb-10 md:min-h-0 md:flex-1 md:overflow-y-auto">
				<div data-framed-fields className="flex max-w-xl flex-col divide-y divide-line-soft">
					{children}
				</div>
			</div>
		</div>
	);
}

/** A group of settings under its caption. */
function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-3 py-5 first:pt-0">
			<h2 id={headingId} className="section-caption">
				{title}
			</h2>
			{children}
		</section>
	);
}

/** The settings of a group: a column of labels and a column of controls or values, as the Properties of a task. */
function SettingRows({ children }: { children: ReactNode }) {
	return <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-2">{children}</dl>;
}

/**
 * One setting: its label, and its control or its value. `labelFor` is the ID of the field the label names; a select
 * names itself instead, as in the Properties of a task. The labels are a shade darker than the Properties ones, because
 * on this page the label is what a person reads first, and a checkbox has no text of its own.
 */
function SettingRow({ label, labelFor, children }: { label: string; labelFor?: string; children: ReactNode }) {
	return (
		<>
			<dt className="flex min-h-[26px] items-center text-[13px] text-ink-2">
				{labelFor ? <label htmlFor={labelFor}>{label}</label> : label}
			</dt>
			<dd className="flex min-h-[26px] min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">{children}</dd>
		</>
	);
}

/** A setting that is on or off: the shared checkbox, which its label toggles too. A setting not stored draws unchecked. */
function CheckboxSetting({
	id,
	label,
	checked,
	onChange,
}: { id: string; label: string; checked: boolean | undefined; onChange: (checked: boolean) => void }) {
	return (
		<SettingRow label={label} labelFor={id}>
			<input
				id={id}
				type="checkbox"
				checked={checked ?? false}
				onChange={(e) => onChange(e.target.checked)}
				className="checkbox focus-ring"
			/>
		</SettingRow>
	);
}

/**
 * A number field of a setting, narrow and in mono, as the Due date field of a task. The narrow box sets its width,
 * because a property-field takes the width of what holds it.
 */
function NumberField(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "className">) {
	return (
		<div className="w-24">
			<input type="number" {...props} className={`${FIELD} font-mono text-xs`} />
		</div>
	);
}

/** A field's validation message, under it. The field points to it with aria-describedby. */
function FieldError({ id, message }: { id: string; message?: string }) {
	if (!message) return null;
	return (
		<p id={id} role="alert" className="basis-full text-xs text-blocked">
			{message}
		</p>
	);
}

/** The default status as the task page draws a status: its mark and its name. */
function DefaultStatus({ status, statuses }: { status?: string; statuses: string[] }) {
	if (!status) return <SettingValue />;
	return (
		<>
			<StatusMark status={status} statuses={statuses} decorative />
			<span className="truncate font-medium">{status}</span>
		</>
	);
}

/**
 * A setting's value as text, drawn as the Properties of a task draw a value: text in medium weight, a code-like value in
 * mono, and an empty value as None.
 */
function SettingValue({ value, mono = false }: { value?: string | number; mono?: boolean }) {
	if (value === undefined || value === "") return <span className="font-mono text-xs text-ink-3">None</span>;
	return <span className={`min-w-0 wrap-anywhere ${mono ? "font-mono text-xs text-ink-2" : "font-medium"}`}>{value}</span>;
}

export default Settings;
