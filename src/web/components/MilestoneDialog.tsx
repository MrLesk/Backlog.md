import { type FormEvent, useRef, useState } from "react";
import MarkdownEditor from "./MarkdownEditor";
import Modal from "./Modal";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./TaskPageLayout";

/** A field of the milestone dialogs: this one, and the remove dialog's choice of milestone (MilestonesPage). */
export const DIALOG_FIELD = "w-full rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink focus-ring";

interface MilestoneDialogProps {
	/** The name, due date and description of the milestone to edit; absent for a new milestone. */
	milestone?: { name: string; dueDate: string; description: string };
	onClose: () => void;
	/**
	 * Saves the trimmed name, the due date ("" for none) and, when editing, the description, then closes the dialog. When it throws, the dialog stays
	 * open and shows the error's message.
	 */
	onSave: (name: string, dueDate: string, description: string) => Promise<void>;
}

/** The dialog that creates a milestone with a name and due date, or changes the name, due date and description of one. */
export default function MilestoneDialog({ milestone, onClose, onSave }: MilestoneDialogProps) {
	const isNew = milestone === undefined;
	const saveLabel = isNew ? "Create" : "Save";
	const [name, setName] = useState(milestone?.name ?? "");
	const [dueDate, setDueDate] = useState(milestone?.dueDate ?? "");
	const [description, setDescription] = useState(milestone?.description ?? "");
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	// Modal focuses the field after it notes the control that opened the dialog, which gets focus back on close.
	const nameField = useRef<HTMLInputElement>(null);

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const value = name.trim();
		if (!value) {
			setError("Milestone name cannot be empty.");
			return;
		}

		setIsSaving(true);
		setError(null);
		try {
			await onSave(value, dueDate, description);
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
			title={isNew ? "New milestone" : "Edit milestone"}
			maxWidthClass={isNew ? "max-w-md" : "max-w-3xl"}
			initialFocusRef={nameField}
		>
			<form onSubmit={save} className="space-y-4">
				<div className="space-y-2">
					<label htmlFor="milestone-name" className="text-sm font-medium text-ink">
						Milestone name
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
						placeholder="e.g. Release 1.0"
						className={DIALOG_FIELD}
					/>
					{!isNew && <p className="text-xs text-ink-3">Renaming updates local tasks that reference this milestone.</p>}
					{error && <p className="text-xs text-blocked">{error}</p>}
				</div>
				<div className="space-y-2">
					<label htmlFor="milestone-due-date" className="text-sm font-medium text-ink">
						Due
					</label>
					<input
						id="milestone-due-date"
						type="date"
						value={dueDate}
						onChange={(event) => setDueDate(event.target.value)}
						className={DIALOG_FIELD}
					/>
				</div>
				{!isNew && (
					<div className="space-y-2">
						<span className="text-sm font-medium text-ink">Description</span>
						<MarkdownEditor value={description} onChange={setDescription} height={320} label="Description" />
					</div>
				)}
				<div className="flex justify-end gap-2">
					<button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
						Cancel
					</button>
					<button type="submit" disabled={isSaving || !name.trim()} className={PRIMARY_BUTTON}>
						{isSaving ? "Saving..." : saveLabel}
					</button>
				</div>
			</form>
		</Modal>
	);
}
