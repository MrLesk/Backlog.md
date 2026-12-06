import React, { useState, useEffect } from 'react';
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { APP_PAGES } from "../lib/app-pages";
import { PageHeader } from "./PageHeader";
import { SuccessToast } from './SuccessToast';
import type { BacklogConfig } from '../../types';

const switchTrackClass =
	"relative h-6 w-11 rounded-circle bg-ink-3 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-strong peer-checked:bg-ink after:absolute after:top-[2px] after:left-[2px] after:h-5 after:w-5 after:rounded-circle after:bg-on-ink after:transition-transform after:content-[''] peer-checked:after:translate-x-full";

function PublishedSettings({ config }: { config: BacklogConfig }) {
	const values = [
		["Project Name", config.projectName],
		["Date Format", config.dateFormat],
		["Default Status", config.defaultStatus],
		["Definition of Done Defaults", config.definitionOfDone?.join("\n")],
		["Hide Empty Columns", config.hideEmptyColumns ? "Yes" : "No"],
		["Max Column Width", config.maxColumnWidth],
		["Zero-Padded IDs", config.zeroPaddedIds ?? 0],
		["Task Prefix", (config.prefixes?.task ?? "task").toUpperCase()],
	] as const;

	return (
		<>
		<PageHeader title={APP_PAGES.settings.label} />
		<div className="page-shell">
			<div className="max-w-4xl mx-auto">
				<dl className="divide-y divide-line-soft rounded-panel bg-surface px-6 shadow">
					{values.map(([label, value]) => (
						<div key={label} className="flex flex-wrap items-baseline justify-between gap-2 py-4 text-sm">
							<dt className="font-medium text-ink-2">{label}</dt>
							<dd className="whitespace-pre-line text-ink">{value ?? "—"}</dd>
						</div>
					))}
				</dl>
			</div>
		</div>
		</>
	);
}

const Settings: React.FC = () => {
	const { apiClient, canWrite } = useBrowserAccess();
	const [config, setConfig] = useState<BacklogConfig | null>(null);
	const [originalConfig, setOriginalConfig] = useState<BacklogConfig | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [showSuccess, setShowSuccess] = useState(false);
	const [statuses, setStatuses] = useState<string[]>([]);
	const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

	useEffect(() => {
		loadConfig();
		if (canWrite) loadStatuses();
	}, [canWrite]);

	const loadConfig = async () => {
		try {
			setLoading(true);
			const data = await apiClient.fetchConfig();
			setConfig(data);
			setOriginalConfig(data);
			setError(null);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to load configuration');
		} finally {
			setLoading(false);
		}
	};

	const loadStatuses = async () => {
		try {
			const data = await apiClient.fetchStatuses();
			setStatuses(data);
		} catch (err) {
			console.error('Failed to load statuses:', err);
		}
	};

	const handleInputChange = (field: keyof BacklogConfig, value: any) => {
		if (!config) return;
		
		setConfig({
			...config,
			[field]: value
		});

		// Clear validation error for this field
		if (validationErrors[field]) {
			setValidationErrors({
				...validationErrors,
				[field]: ''
			});
		}
	};

	// Always returns a list: an empty list tells the server to clear the saved items.
	const normalizeDefinitionOfDone = (items: string[] | undefined): string[] =>
		(items ?? []).map((item) => item.trim()).filter((item) => item.length > 0);

	const validateConfig = (): boolean => {
		const errors: Record<string, string> = {};

		if (!config) return false;

		// Validate project name
		if (!config.projectName.trim()) {
			errors.projectName = 'Project name is required';
		}

		// Validate port number
		if (config.defaultPort && (config.defaultPort < 1 || config.defaultPort > 65535)) {
			errors.defaultPort = 'Port must be between 1 and 65535';
		}


		setValidationErrors(errors);
		return Object.keys(errors).length === 0;
	};

	const handleSave = async () => {
		if (!config || !validateConfig()) return;

		try {
			setSaving(true);
			// The server decides which of these fields a browser may change and returns what it saved.
			const savedConfig = await apiClient.updateConfig({
				...config,
				definitionOfDone: normalizeDefinitionOfDone(config.definitionOfDone),
			});
			setConfig(savedConfig);
			setOriginalConfig(savedConfig);
			setShowSuccess(true);
			setTimeout(() => setShowSuccess(false), 3000);
			setError(null);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to save configuration');
		} finally {
			setSaving(false);
		}
	};

	const handleCancel = () => {
		setConfig(originalConfig);
		setValidationErrors({});
	};

	const hasUnsavedChanges = JSON.stringify(config) !== JSON.stringify(originalConfig);

	if (loading) {
		return (
			<div className="page-shell">
				<div className="flex items-center justify-center py-12">
					<div className="text-lg text-ink-2">Loading settings...</div>
				</div>
			</div>
		);
	}

	if (!config) {
		return (
			<div className="page-shell">
				<div className="flex items-center justify-center py-12">
					<div className="text-blocked">Failed to load configuration</div>
				</div>
			</div>
		);
	}

	if (!canWrite) return <PublishedSettings config={config} />;

	return (
		<>
		<PageHeader title={APP_PAGES.settings.label} />
		<div className="page-shell transition-colors duration-200">
			<div className="max-w-4xl mx-auto">
				{error && (
					<div className="mb-6 p-4 bg-blocked-bg border border-blocked rounded-control">
						<p className="text-sm text-blocked">{error}</p>
					</div>
				)}

				<div className="space-y-8">
					{/* Project Settings */}
					<div className="bg-surface rounded-panel shadow p-6">
						<h2 className="text-lg font-semibold text-ink mb-4">Project Settings</h2>
						<div className="space-y-4">
							<div>
								<label htmlFor="projectName" className="block text-sm font-medium text-ink-2 mb-1">
									Project Name
								</label>
								<input
									id="projectName"
									type="text"
									value={config.projectName}
									onChange={(e) => handleInputChange('projectName', e.target.value)}
									className={`w-full px-3 py-2 border rounded-control text-ink bg-surface focus-ring transition-colors duration-200 ${
										validationErrors.projectName 
											? 'border-blocked'
											: 'border-line'
									}`}
								/>
								{validationErrors.projectName && (
									<p className="mt-1 text-sm text-blocked">{validationErrors.projectName}</p>
								)}
							</div>

							<div>
								<label htmlFor="dateFormat" className="block text-sm font-medium text-ink-2 mb-1">
									Date Format
								</label>
								<select
									id="dateFormat"
									value={config.dateFormat}
									onChange={(e) => handleInputChange('dateFormat', e.target.value)}
									className="w-full h-10 px-3 py-2 border border-line rounded-control bg-surface text-ink focus-ring transition-colors duration-200"
								>
									<option value="yyyy-mm-dd">yyyy-mm-dd</option>
									<option value="dd/mm/yyyy">dd/mm/yyyy</option>
									<option value="mm/dd/yyyy">mm/dd/yyyy</option>
								</select>
								<p className="mt-1 text-sm text-ink-3">
									Controls how dates are displayed in the web UI and TUI. Dates in markdown files are always stored as yyyy-mm-dd.
								</p>
							</div>
						</div>
					</div>

					{/* Workflow Settings */}
					<div className="bg-surface rounded-panel shadow p-6">
						<h2 className="text-lg font-semibold text-ink mb-4">Workflow Settings</h2>
						<div className="space-y-4">
							<div>
								<label className="flex items-center justify-between">
									<div>
										<span className="text-sm font-medium text-ink-2">Auto Commit</span>
										<p className="text-sm text-ink-3 mt-1">
											Automatically commit changes to Git after task operations
										</p>
									</div>
									<div className="relative inline-flex items-center cursor-pointer">
										<input
											type="checkbox"
											checked={config.autoCommit}
											onChange={(e) => handleInputChange('autoCommit', e.target.checked)}
											className="sr-only peer"
										/>
										<div className={switchTrackClass}></div>
									</div>
								</label>
							</div>

							<div>
								<label className="flex items-center justify-between">
									<div>
										<span className="text-sm font-medium text-ink-2">Remote Operations</span>
										<p className="text-sm text-ink-3 mt-1">
											Fetch tasks information from remote branches
										</p>
									</div>
									<div className="relative inline-flex items-center cursor-pointer">
										<input
											type="checkbox"
											checked={config.remoteOperations}
											onChange={(e) => handleInputChange('remoteOperations', e.target.checked)}
											className="sr-only peer"
										/>
										<div className={switchTrackClass}></div>
									</div>
								</label>
							</div>

							<div>
								<label htmlFor="defaultStatus" className="block text-sm font-medium text-ink-2 mb-1">
									Default Status
								</label>
								<select
									id="defaultStatus"
									value={config.defaultStatus}
									onChange={(e) => handleInputChange('defaultStatus', e.target.value)}
									className="w-full h-10 px-3 py-2 border border-line rounded-control bg-surface text-ink focus-ring transition-colors duration-200"
								>
									{statuses.map(status => (
										<option key={status} value={status}>{status}</option>
									))}
								</select>
								<p className="mt-1 text-sm text-ink-3">
									Default status for new tasks
								</p>
							</div>

						</div>
					</div>

					{/* Definition of Done Defaults */}
					<div className="bg-surface rounded-panel shadow p-6">
						<h2 className="text-lg font-semibold text-ink mb-2">Definition of Done Defaults</h2>
						<p className="text-sm text-ink-3 mb-4">
							These checklist items are added to new tasks by default.
						</p>
						<div className="space-y-3">
							{(config.definitionOfDone ?? []).map((item, index) => (
								<div key={`definition-of-done-${index}`} className="flex items-center gap-2">
									<input
										type="text"
										value={item}
										onChange={(e) => {
											const next = [...(config.definitionOfDone ?? [])];
											next[index] = e.target.value;
											handleInputChange('definitionOfDone', next);
										}}
										className="flex-1 px-3 py-2 border border-line rounded-control text-ink bg-surface focus-ring transition-colors duration-200"
										placeholder="Checklist item"
									/>
									<button
										type="button"
										onClick={() => {
											const next = (config.definitionOfDone ?? []).filter((_, idx) => idx !== index);
											handleInputChange('definitionOfDone', next);
										}}
										className="focus-ring px-3 py-2 text-sm text-blocked hover:underline"
									>
										Remove
									</button>
								</div>
							))}
							<button
								type="button"
								onClick={() => handleInputChange('definitionOfDone', [...(config.definitionOfDone ?? []), ""])}
								className="focus-ring inline-flex items-center px-3 py-2 text-sm font-medium text-accent-text hover:underline"
							>
								+ Add item
							</button>
						</div>
					</div>

					{/* Web UI Settings */}
					<div className="bg-surface rounded-panel shadow p-6">
						<h2 className="text-lg font-semibold text-ink mb-4">Web UI Settings</h2>
						<div className="space-y-4">
							<div>
								<label htmlFor="defaultPort" className="block text-sm font-medium text-ink-2 mb-1">
									Default Port
								</label>
								<input
									id="defaultPort"
									type="number"
									min="1"
									max="65535"
									value={config.defaultPort || 6420}
									onChange={(e) => handleInputChange('defaultPort', parseInt(e.target.value) || 6420)}
									className={`w-full px-3 py-2 border rounded-control text-ink bg-surface focus-ring transition-colors duration-200 ${
										validationErrors.defaultPort 
											? 'border-blocked'
											: 'border-line'
									}`}
								/>
								{validationErrors.defaultPort && (
									<p className="mt-1 text-sm text-blocked">{validationErrors.defaultPort}</p>
								)}
							</div>

							<div>
								<label className="flex items-center justify-between">
									<div>
										<span className="text-sm font-medium text-ink-2">Auto Open Browser</span>
										<p className="text-sm text-ink-3 mt-1">
											Automatically open browser when starting web UI
										</p>
									</div>
									<div className="relative inline-flex items-center cursor-pointer">
										<input
											type="checkbox"
											checked={config.autoOpenBrowser}
											onChange={(e) => handleInputChange('autoOpenBrowser', e.target.checked)}
											className="sr-only peer"
										/>
										<div className={switchTrackClass}></div>
									</div>
								</label>
							</div>

							<div>
								<label className="flex items-center justify-between">
									<div>
										<span className="text-sm font-medium text-ink-2">Hide Empty Columns</span>
										<p className="text-sm text-ink-3 mt-1">
											Hide board columns whose status has no tasks. Columns reappear while dragging a task so they remain valid drop targets.
										</p>
									</div>
									<div className="relative inline-flex items-center cursor-pointer">
										<input
											type="checkbox"
											checked={config.hideEmptyColumns ?? false}
											onChange={(e) => handleInputChange('hideEmptyColumns', e.target.checked)}
											className="sr-only peer"
										/>
										<div className={switchTrackClass}></div>
									</div>
								</label>
							</div>
						</div>
					</div>

					{/* Advanced Settings */}
					<div className="bg-surface rounded-panel shadow p-6">
						<h2 className="text-lg font-semibold text-ink mb-4">Advanced Settings</h2>
						<div className="space-y-4">
							<div>
								<label htmlFor="maxColumnWidth" className="block text-sm font-medium text-ink-2 mb-1">
									Max Column Width
								</label>
								<input
									id="maxColumnWidth"
									type="number"
									min="20"
									max="200"
									value={config.maxColumnWidth}
									onChange={(e) => handleInputChange('maxColumnWidth', parseInt(e.target.value) || 80)}
									className="w-full px-3 py-2 border border-line rounded-control text-ink bg-surface focus-ring transition-colors duration-200"
								/>
								<p className="mt-1 text-sm text-ink-3">
									Maximum width for text columns in CLI output
								</p>
							</div>

							<div>
								<label htmlFor="zeroPaddedIds" className="block text-sm font-medium text-ink-2 mb-1">
									Zero-Padded IDs
								</label>
								<input
									id="zeroPaddedIds"
									type="number"
									min="0"
									max="10"
									value={config.zeroPaddedIds || 0}
									onChange={(e) => handleInputChange('zeroPaddedIds', parseInt(e.target.value) || 0)}
									className="w-full px-3 py-2 border border-line rounded-control text-ink bg-surface focus-ring transition-colors duration-200"
								/>
								<p className="mt-1 text-sm text-ink-3">
									Number of digits for ID padding (0 = disabled, 3 = task-001, 4 = task-0001)
								</p>
							</div>

							<div>
								<label className="block text-sm font-medium text-ink-2 mb-1">
									Task Prefix <span className="text-ink-3 font-normal">(read-only)</span>
								</label>
								<input
									type="text"
									value={(config.prefixes?.task || 'task').toUpperCase()}
									disabled
									className="focus-ring w-full px-3 py-2 border border-line rounded-control text-ink-3 bg-surface-2 cursor-not-allowed"
								/>
								<p className="mt-1 text-sm text-ink-3">
									Set during initialization. Cannot be changed to avoid breaking existing task IDs.
								</p>
							</div>
						</div>
					</div>

					{/* Save/Cancel Buttons */}
						<div className="flex items-center justify-end space-x-4">
							<button
								onClick={handleCancel}
								disabled={!hasUnsavedChanges || saving}
								className="px-4 py-2 text-ink-2 bg-surface border border-line rounded-control hover:bg-hover focus-ring disabled:opacity-50 transition-colors duration-200"
							>
								Cancel
							</button>
							<button
								onClick={handleSave}
								disabled={!hasUnsavedChanges || saving}
								className="px-4 py-2 bg-ink text-on-ink rounded-control hover:opacity-90 focus-ring disabled:opacity-50 transition-colors duration-200"
							>
								{saving ? 'Saving...' : 'Save Changes'}
							</button>
						</div>
				</div>
			</div>

			{/* Success Toast */}
			{showSuccess && (
				<SuccessToast
					message="Settings saved successfully!"
					onDismiss={() => setShowSuccess(false)}
				/>
			)}
		</div>
		</>
	);
};

export default Settings;
