import { type FormEvent, useRef, useState } from "react";
import type { Milestone } from "../../types";
import type { ProjectField } from "../../utils/milestone-projects";
import { useI18n } from "../contexts/I18nContext";
import Modal from "./Modal";
import { ProjectMark } from "./ProjectMark";
import { Button } from "./ui";

const DIALOG_FIELD = "w-full rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink focus-ring";

/** What the dialog saves. */
export interface MilestoneFields {
	/** Without spaces around it. */
	title: string;
	/** "" for none. */
	dueDate: string;
	/** The values of the checked projects. Missing when the dialog has no field "Projects". */
	linkedProjects?: string[];
}

interface MilestoneDialogProps {
	/** The milestone to edit; absent for a new milestone. */
	milestone?: Pick<Milestone, "title" | "dueDate">;
	/** The field "Projects". Only a milestone of a workspace has it. */
	projects?: ProjectField;
	onClose: () => void;
	/** Saves the fields, then closes the dialog. When it throws, the dialog stays open and shows the error's message. */
	onSave: (fields: MilestoneFields) => Promise<void>;
}

/** The dialog that creates or edits a milestone: the same fields in both modes. */
export default function MilestoneDialog({ milestone, projects, onClose, onSave }: MilestoneDialogProps) {
	const { t } = useI18n();
	const isNew = milestone === undefined;
	const saveLabel = isNew ? t("common.create") : t("common.save");
	const [name, setName] = useState(milestone?.title ?? "");
	const [dueDate, setDueDate] = useState(milestone?.dueDate ?? "");
	const [linkedProjects, setLinkedProjects] = useState(projects?.linked ?? []);
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	// Modal focuses the field after it notes the control that opened the dialog, which gets focus back on close.
	const nameField = useRef<HTMLInputElement>(null);

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const value = name.trim();
		if (!value) {
			setError(t("milestones.nameRequired"));
			return;
		}

		setIsSaving(true);
		setError(null);
		try {
			await onSave({ title: value, dueDate, linkedProjects: projects && linkedProjects });
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<Modal
			isOpen
			onClose={onClose}
			title={isNew ? t("milestones.newMilestone") : t("milestones.editMilestone")}
			maxWidthClass="max-w-md"
			initialFocusRef={nameField}
		>
			<form onSubmit={save} className="space-y-4">
				<div className="space-y-2">
					<label htmlFor="milestone-name" className="text-sm font-medium text-ink">
						{t("milestones.milestoneName")}
					</label>
					<input
						ref={nameField}
						id="milestone-name"
						type="text"
						value={name}
						onChange={(event) => {
							setName(event.target.value);
							setError(null);
						}}
						placeholder={t("milestones.namePlaceholder")}
						className={DIALOG_FIELD}
					/>
					{!isNew && <p className="text-xs text-ink-3">{t("milestones.renamingHint")}</p>}
					{error && <p className="text-xs text-blocked">{error}</p>}
				</div>
				<div className="space-y-2">
					<label htmlFor="milestone-due-date" className="text-sm font-medium text-ink">
						{t("common.due")}
					</label>
					<input
						id="milestone-due-date"
						type="date"
						value={dueDate}
						onChange={(event) => setDueDate(event.target.value)}
						className={DIALOG_FIELD}
					/>
				</div>
				{projects && (
					<ProjectCheckboxes
						choices={projects.choices}
						checked={linkedProjects}
						onChange={(checked) => {
							setLinkedProjects(checked);
							setError(null);
						}}
					/>
				)}
				<div className="flex justify-end gap-2">
					<Button variant="secondary" disabled={isSaving} onClick={onClose}>
						{t("common.cancel")}
					</Button>
					<Button type="submit" variant="primary" loading={isSaving} disabled={!name.trim()}>
						{isSaving ? t("common.saving") : saveLabel}
					</Button>
				</div>
			</form>
		</Modal>
	);
}

/** The projects of the workspace that the milestone is linked to. */
function ProjectCheckboxes({
	choices,
	checked,
	onChange,
}: {
	choices: ProjectField["choices"];
	checked: string[];
	onChange: (checked: string[]) => void;
}) {
	const { t } = useI18n();
	if (choices.length === 0) return null;
	return (
		<fieldset>
			<legend className="mb-0.5 text-sm font-medium text-ink">{t("nav.projects")}</legend>
			<div className="max-h-56 overflow-y-auto rounded-control border border-line py-1">
				{choices.map(({ value, id, name }) => (
					<label
						key={value}
						className="flex min-h-8 cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] text-ink hover:bg-hover"
					>
						<input
							type="checkbox"
							checked={checked.includes(value)}
							onChange={(event) =>
								onChange(event.target.checked ? [...checked, value] : checked.filter((item) => item !== value))
							}
							className="checkbox shrink-0 focus-ring"
						/>
						<ProjectMark id={id} />
						<span className="min-w-0 wrap-anywhere">{name}</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}
