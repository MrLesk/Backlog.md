import { type FormEvent, useEffect, useRef, useState } from "react";
import { DECISION_SECTION_KEYS, decisionSectionTitle } from "../../markdown/structured-sections";
import type { Decision, DecisionUpdateInput } from "../../types";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import DecisionPageLayout from "./DecisionPageLayout";
import { configuredDecisionStatus, DecisionStatusSelect, useDecisionStatuses } from "./DecisionStatus";
import MarkdownEditor from "./MarkdownEditor";
import { RecordTitleField } from "./RecordPage";
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TaskSection } from "./TaskPageLayout";

function decisionFields(record?: Decision) {
	return {
		title: record?.title ?? "",
		status: record?.status ?? "",
		context: record?.context ?? "",
		decision: record?.decision ?? "",
		consequences: record?.consequences ?? "",
		alternatives: record?.alternatives ?? "",
	};
}

interface DecisionEditorProps {
	/** The decision to edit, or none to create one. */
	record?: Decision;
	dateFormat?: string;
	onCancel: () => void;
	onSaved: (record: Pick<Decision, "id" | "title">) => void;
}

/**
 * The decision page while a decision is edited or created: one edit session in the page's frame. DecisionReader is the
 * same page while it is read. Only the fields changed since opening the session belong in an update.
 */
export default function DecisionEditor({ record, dateFormat, onCancel, onSaved }: DecisionEditorProps) {
	const { apiClient } = useBrowserAccess();
	const { statuses, error: statusListError } = useDecisionStatuses();
	const [initial] = useState(() => decisionFields(record));
	const [fields, setFields] = useState(initial);
	const [saveError, setSaveError] = useState("");
	const [saving, setSaving] = useState(false);
	const active = useRef(false);
	const saveInFlight = useRef(false);
	const statusControl = useRef<HTMLSelectElement>(null);
	useEffect(() => {
		active.current = true;
		return () => {
			active.current = false;
		};
	}, []);

	const changes: DecisionUpdateInput = {};
	if (fields.title !== initial.title) changes.title = fields.title;
	// The stored status in another letter case is the same status, as on the reading page.
	if (configuredDecisionStatus(fields.status, statuses) !== configuredDecisionStatus(initial.status, statuses)) {
		changes.status = fields.status;
	}
	for (const key of DECISION_SECTION_KEYS) {
		if (fields[key] !== initial[key]) changes[key] = fields[key];
	}
	const canSave = Boolean(fields.title.trim()) && Object.keys(changes).length > 0 && !saving;

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!canSave || saveInFlight.current) return;
		saveInFlight.current = true;
		setSaving(true);
		setSaveError("");
		try {
			let saved: Pick<Decision, "id" | "title">;
			if (record) {
				await apiClient.updateDecision(record.id, changes);
				saved = { id: record.id, title: fields.title };
			} else {
				saved = await apiClient.createDecision({ ...changes, title: fields.title });
			}
			if (active.current) onSaved(saved);
		} catch (error) {
			if (active.current) setSaveError(error instanceof Error ? error.message : "Could not save the decision.");
		} finally {
			saveInFlight.current = false;
			if (active.current) setSaving(false);
		}
	}

	function change(key: keyof typeof fields, value: string) {
		setFields((previous) => ({ ...previous, [key]: value }));
	}

	// The button that creates a decision says Create, as on the document and task pages.
	const submitLabel = record ? "Save" : "Create";
	const actions = (
		<>
			<button type="button" className={SECONDARY_BUTTON} onClick={onCancel}>
				Cancel
			</button>
			<button type="submit" className={PRIMARY_BUTTON} disabled={!canSave}>
				{saving ? "Saving..." : submitLabel}
			</button>
		</>
	);
	const titleField = (
		<RecordTitleField value={fields.title} placeholder="Decision title" onChange={(value) => change("title", value)} />
	);
	const statusField = (
		<DecisionStatusSelect
			ref={statusControl}
			stored={initial.status}
			value={fields.status}
			statuses={statuses}
			loadError={statusListError}
			onChange={(status) => change("status", status)}
		/>
	);

	return (
		<form
			aria-label={record ? "Edit decision" : "New decision"}
			className="h-full"
			onSubmit={save}
			onKeyDown={(event) => {
				// Escape on the Status control belongs to its list of choices, not to the edit.
				if (record && event.key === "Escape" && !saving && event.target !== statusControl.current) {
					event.preventDefault();
					onCancel();
				} else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
					event.preventDefault();
					event.currentTarget.requestSubmit();
				}
			}}
		>
			{/* While the save runs, every control of the page is disabled: the fields, Cancel and Save. */}
			<fieldset disabled={saving} className="contents">
				<DecisionPageLayout
					record={record}
					dateFormat={dateFormat}
					actions={actions}
					title={titleField}
					status={statusField}
				>
					{saveError && (
						<p role="alert" className="text-sm text-blocked">
							{saveError}
						</p>
					)}
					{DECISION_SECTION_KEYS.map((key) => (
						<TaskSection key={key} title={decisionSectionTitle(key)}>
							<MarkdownEditor
								value={fields[key]}
								onChange={(value) => change(key, value)}
								height={220}
								label={decisionSectionTitle(key)}
							/>
						</TaskSection>
					))}
				</DecisionPageLayout>
			</fieldset>
		</form>
	);
}
