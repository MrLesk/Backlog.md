import { useEffect, useRef, useState, type FormEvent } from "react";
import { DECISION_SECTION_KEYS, decisionSectionTitle } from "../../markdown/structured-sections";
import type { Decision, DecisionUpdateInput } from "../../types";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { PageHeader } from "./PageHeader";

const FIELD = "w-full rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink focus-ring";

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
	record?: Decision;
	onCancel: () => void;
	onSaved: (record: Pick<Decision, "id" | "title">) => void;
}

/** One edit session. Only the fields changed since opening it belong in an update. */
export default function DecisionEditor({ record, onCancel, onSaved }: DecisionEditorProps) {
	const { apiClient, workspaceRecords } = useBrowserAccess();
	const [initial] = useState(() => decisionFields(record));
	const [fields, setFields] = useState(initial);
	const [statuses, setStatuses] = useState<string[]>([]);
	const [statusError, setStatusError] = useState("");
	const [saveError, setSaveError] = useState("");
	const [saving, setSaving] = useState(false);
	const active = useRef(false);
	const saveInFlight = useRef(false);
	useEffect(() => {
		active.current = true;
		let current = true;
		apiClient.getDecisionStatuses().then(
			values => { if (current) setStatuses(values); },
			error => { if (current) setStatusError(error instanceof Error ? error.message : "Could not load decision statuses."); },
		);
		return () => { active.current = false; current = false; };
	}, [apiClient]);

	const changes: DecisionUpdateInput = {};
	for (const key of ["title", "status", ...DECISION_SECTION_KEYS] as const) {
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
		setFields(previous => ({ ...previous, [key]: value }));
	}

	return (
		<form
			aria-label={record ? "Edit decision" : "New decision"}
			onSubmit={save}
			onKeyDown={event => {
				if (record && event.key === "Escape" && !saving && event.target !== event.currentTarget.elements.namedItem("status")) {
					event.preventDefault();
					onCancel();
				} else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
					event.preventDefault();
					event.currentTarget.requestSubmit();
				}
			}}
		>
			<PageHeader title={record ? "Edit decision" : "New decision"}>
				<div className="flex justify-end gap-2">
					<button type="button" className="compact-control border border-line bg-surface px-3 text-sm text-ink hover:bg-hover focus-ring" disabled={saving} onClick={onCancel}>Cancel</button>
					<button type="submit" className="compact-control bg-ink px-3 text-sm text-on-ink focus-ring disabled:opacity-50" disabled={!canSave}>{saving ? "Saving..." : "Save"}</button>
				</div>
			</PageHeader>
			<div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-4 sm:px-8 sm:py-6">
				{saveError && <p role="alert" className="text-sm text-blocked">{saveError}</p>}
				<fieldset disabled={saving} className="flex min-w-0 flex-col gap-4">
					<div className="flex flex-col gap-1">
						<label className="text-sm font-medium text-ink" htmlFor="decision-title">Title</label>
						<input
							autoFocus
							id="decision-title"
							type="text"
							name="title"
							className={FIELD}
							value={fields.title}
							placeholder="Decision title"
							required
							onChange={event => change("title", event.target.value)}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label className="text-sm font-medium text-ink" htmlFor="decision-status">Status</label>
						<select
							id="decision-status"
							name="status"
							className={FIELD}
							aria-busy={!statuses.length && !statusError}
							value={fields.status}
							onChange={event => change("status", event.target.value)}
						>
							{!record && <option value="">{workspaceRecords ? "Workspace default" : "Project default"}</option>}
							{record && !statuses.includes(initial.status) && <option value={initial.status} disabled>{initial.status}</option>}
							{statuses.map(status => <option key={status} value={status}>{status}</option>)}
						</select>
						{statusError && <p role="alert" className="text-sm text-blocked">{statusError}</p>}
					</div>
					{DECISION_SECTION_KEYS.map(key => (
						<div key={key} className="flex flex-col gap-1">
							<label className="text-sm font-medium text-ink" htmlFor={`decision-${key}`}>{decisionSectionTitle(key)}</label>
							<textarea
								id={`decision-${key}`}
								rows={4}
								className={FIELD}
								name={key}
								value={fields[key]}
								onChange={event => change(key, event.target.value)}
							/>
						</div>
					))}
				</fieldset>
			</div>
		</form>
	);
}
