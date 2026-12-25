import { useLinkExitGuard } from "../hooks/useLinkExitGuard";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { DECISION_SECTION_KEYS } from "../../markdown/structured-sections";
import type { Decision, DecisionUpdateInput } from "../../types";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { TranslationKey } from "../i18n";
import { isRecordChangedError } from "../lib/api";
import DecisionPageLayout from "./DecisionPageLayout";
import { configuredDecisionStatus, DecisionStatusSelect, useDecisionStatuses } from "./DecisionStatus";
import MarkdownEditor from "./MarkdownEditor";
import NewerVersionNotice from "./NewerVersionNotice";
import { RecordTitleField } from "./RecordPage";
import { Button } from "./ui";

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
	/** The server refused the save because the file has changed. The caller must read the decision again. */
	onRecordChanged: () => void;
}

/**
 * The decision page while a decision is edited or created: one edit session in the page's frame. DecisionReader is the
 * same page while it is read. Only the fields changed since opening the session belong in an update.
 */
export default function DecisionEditor({ record, dateFormat, onCancel, onSaved, onRecordChanged }: DecisionEditorProps) {
	const { apiClient } = useBrowserAccess();
	const { t } = useI18n();
	const { statuses, error: statusListError } = useDecisionStatuses();
	// The version being edited. `record` moves on when the file changes.
	const [opened, setOpened] = useState(record);
	const initial = decisionFields(opened);
	const [fields, setFields] = useState(initial);
	const [saveError, setSaveError] = useState("");
	const [saving, setSaving] = useState(false);
	const active = useRef(false);
	const saveInFlight = useRef(false);
	const statusControl = useRef<HTMLButtonElement>(null);
	const saveErrorAlert = useRef<HTMLParagraphElement>(null);
	useEffect(() => {
		active.current = true;
		return () => {
			active.current = false;
		};
	}, []);
	// Save and Ctrl or Cmd+S work from anywhere on the page, so a refusal is brought into view where it is drawn.
	useEffect(() => {
		if (saveError) saveErrorAlert.current?.scrollIntoView({ block: "nearest" });
	}, [saveError]);

	const changes: DecisionUpdateInput = {};
	if (fields.title !== initial.title) changes.title = fields.title;
	// The stored status in another letter case is the same status, as on the reading page.
	if (configuredDecisionStatus(fields.status, statuses) !== configuredDecisionStatus(initial.status, statuses)) {
		changes.status = fields.status;
	}
	for (const key of DECISION_SECTION_KEYS) {
		if (fields[key] !== initial[key]) changes[key] = fields[key];
	}
	const dirty = Object.keys(changes).length > 0;
	// During a save the live update can bring this page's own change before the answer arrives.
	const outdated = !saving && record?.revision !== opened?.revision;
	const canSave = Boolean(fields.title.trim()) && dirty && !saving && !outdated;
	const mayDiscard = () => !dirty || window.confirm(t("taskDetails.discardUnsaved"));
	useLinkExitGuard(mayDiscard);
	function cancel() {
		if (mayDiscard()) onCancel();
	}

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!canSave || saveInFlight.current) return;
		saveInFlight.current = true;
		setSaving(true);
		setSaveError("");
		try {
			let saved: Pick<Decision, "id" | "title">;
			if (record) {
				await apiClient.updateDecision(record.id, { ...changes, expectedRevision: opened?.revision });
				saved = { id: record.id, title: fields.title };
			} else {
				saved = await apiClient.createDecision({ ...changes, title: fields.title });
			}
			if (active.current) onSaved(saved);
		} catch (error) {
			if (active.current) {
				setSaveError(error instanceof Error ? error.message : "Could not save the decision.");
				if (isRecordChangedError(error)) onRecordChanged();
			}
		} finally {
			saveInFlight.current = false;
			if (active.current) setSaving(false);
		}
	}

	function refresh() {
		setOpened(record);
		setFields(decisionFields(record));
		setSaveError("");
	}

	function change(key: keyof typeof fields, value: string) {
		setFields((previous) => ({ ...previous, [key]: value }));
	}

	const actions = (
		<>
			<Button variant="secondary" disabled={saving} onClick={cancel}>
				{t("common.cancel")}
			</Button>
			<Button type="submit" variant="primary" loading={saving} disabled={!canSave}>
				{saving ? t("common.saving") : record ? t("common.save") : t("common.create")}
			</Button>
		</>
	);
	const titleField = (
		<RecordTitleField
			autoFocus={!record}
			value={fields.title}
			placeholder={t("decisions.titlePlaceholder")}
			onChange={(value) => change("title", value)}
		/>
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
	const sections = (
		<div className="flex flex-col gap-[22px]">
			{DECISION_SECTION_KEYS.map((key) => {
				const sectionTitle = t(`decisions.section.${key}` as TranslationKey);
				return (
					<section key={key} className="flex flex-col gap-3.5">
						<h2 className="record-section-heading">{sectionTitle}</h2>
						<MarkdownEditor
							compact
							value={fields[key]}
							onChange={(value) => change(key, value)}
							dirty={dirty}
							height={220}
							label={sectionTitle}
						/>
					</section>
				);
			})}
		</div>
	);

	// The form fills the page (h-full), so the frame scrolls inside it and keeps its header, with Cancel and Save, pinned.
	return (
		<form
			aria-label={record ? t("decisions.editDecision") : t("decisions.newDecision")}
			className="h-full"
			onSubmit={save}
			onKeyDown={(event) => {
				// Escape on the Status control belongs to its list of choices, not to the edit.
				if (event.key === "Escape" && !saving && event.target !== statusControl.current) {
					event.preventDefault();
					cancel();
				} else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
					event.preventDefault();
					event.currentTarget.requestSubmit();
				}
			}}
		>
			{/* While the save runs, every field and button of the page is disabled. */}
			<fieldset disabled={saving} className="contents">
				<DecisionPageLayout
					record={record}
					dateFormat={dateFormat}
					actions={actions}
					title={titleField}
					status={statusField}
				>
					{outdated && (
						<div className="sticky top-3 z-10">
							<NewerVersionNotice message={t("decisions.newerVersion")} onRefresh={refresh} />
						</div>
					)}
					{saveError && !outdated && (
						<p
							ref={saveErrorAlert}
							role="alert"
							className="scroll-mt-4 rounded-control border border-blocked bg-blocked-bg p-3 text-sm text-blocked"
						>
							{saveError}
						</p>
					)}
					{sections}
				</DecisionPageLayout>
			</fieldset>
		</form>
	);
}
