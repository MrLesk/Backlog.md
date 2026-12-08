import { type FormEvent, useRef, useState } from "react";
import { useI18n } from "../contexts/I18nContext";
import Modal from "./Modal";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";

/** A field of the milestone dialogs: this one, and the remove dialog's choice of milestone (MilestonesPage). */
export const DIALOG_FIELD = "w-full rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink focus-ring";

interface MilestoneDialogProps {
	/** The name and due date of the milestone to edit; absent for a new milestone. */
	milestone?: { name: string; dueDate: string };
	onClose: () => void;
	/**
	 * Saves the trimmed name and the due date ("" for none), then closes the dialog. When it throws, the dialog stays
	 * open and shows the error's message.
	 */
	onSave: (name: string, dueDate: string) => Promise<void>;
}

/** The dialog that creates a milestone, or changes the name and due date of one: the same fields in both modes. */
export default function MilestoneDialog({ milestone, onClose, onSave }: MilestoneDialogProps) {
	const { t } = useI18n();
	const isNew = milestone === undefined;
	const saveLabel = isNew ? t("common.create") : t("common.save");
	const [name, setName] = useState(milestone?.name ?? "");
	const [dueDate, setDueDate] = useState(milestone?.dueDate ?? "");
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
			await onSave(value, dueDate);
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
				<div className="flex justify-end gap-2">
					<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
						{t("common.cancel")}
					</button>
					<button type="submit" disabled={isSaving || !name.trim()} className={PRIMARY_BUTTON}>
						{isSaving ? t("common.saving") : saveLabel}
					</button>
				</div>
			</form>
		</Modal>
	);
}
