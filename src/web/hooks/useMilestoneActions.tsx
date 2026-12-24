import { type ReactNode, useEffect, useState } from "react";
import type { Milestone } from "../../types";
import type { ProjectField } from "../../utils/milestone-projects";
import { formatVacatedIdCleanupMessage } from "../../utils/task-links";
import MilestoneDialog, { type MilestoneFields } from "../components/MilestoneDialog";
import Modal from "../components/Modal";
import { SuccessToast } from "../components/SuccessToast";
import { Button, CloseIcon, IconButton, SelectPopover } from "../components/ui";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import type { ApiClient } from "../lib/api";
import { findMilestoneAliasConflict, milestoneKey } from "../utils/milestones";

export type EditableMilestone = Pick<Milestone, "id" | "title" | "dueDate">;

interface MilestoneActionsOptions {
	/** The client of the project that has the milestones. */
	apiClient: ApiClient;
	/** The project's active milestones. */
	milestones: EditableMilestone[];
	/** Reads the page's data again after an action changed it. */
	onChanged?: () => Promise<void>;
}

/** The dialog for a new milestone, or for the one to edit. `projects` is its field "Projects", in a workspace only. */
type OpenMilestoneDialog = { milestone?: EditableMilestone; projects?: ProjectField };

export interface MilestoneActions {
	openNew: (projects?: ProjectField) => void;
	openEdit: (milestone: EditableMilestone, projects?: ProjectField) => void;
	openRemove: (milestone: EditableMilestone) => void;
	archive: (milestone: EditableMilestone) => Promise<void>;
	/** Restore and delete take an archived milestone. */
	restore: (milestone: EditableMilestone) => Promise<void>;
	deleteArchived: (milestone: EditableMilestone) => Promise<void>;
	/** The ID of the milestone that is archived, restored or deleted right now. */
	busyId?: string;
	/** Shows an error in `notices` until the next action succeeds or the person dismisses it. Null removes it. */
	showError: (message: string | null) => void;
	/** The running action and the last error. A page shows them under its header. */
	notices: ReactNode;
	/** The open dialog and the message of a finished action. A page renders them once, anywhere. */
	dialogs: ReactNode;
}

/**
 * Everything a person can do with the milestones of one project, with the dialogs and messages for it: create, edit,
 * archive, remove, restore and delete. The Milestones page of a project and the page All milestones of a workspace both
 * use it, so that an action works the same on both.
 */
export function useMilestoneActions({ apiClient, milestones, onChanged }: MilestoneActionsOptions): MilestoneActions {
	const { t } = useI18n();
	const [success, setSuccess] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [archiving, setArchiving] = useState<EditableMilestone | null>(null);
	const [archivedBusyId, setArchivedBusyId] = useState<string | null>(null);
	const [milestoneDialog, setMilestoneDialog] = useState<OpenMilestoneDialog | null>(null);

	useEffect(() => {
		if (!success) return;
		const timer = setTimeout(() => setSuccess(null), 3000);
		return () => clearTimeout(timer);
	}, [success]);

	// A finished action: its message shows for three seconds, and the error of an earlier one goes.
	const finish = async (message: string) => {
		setError(null);
		setSuccess(message);
		await onChanged?.();
	};

	const { openRemove, removeDialog } = useRemoveMilestoneDialog({ apiClient, milestones, onRemoved: finish });

	const createMilestone = async ({ title, dueDate, linkedProjects }: MilestoneFields) => {
		await apiClient.createMilestone(title, undefined, dueDate || undefined, linkedProjects);
		setMilestoneDialog(null);
		await finish(t("milestones.addedSuccess", { name: title }));
	};

	const updateMilestone = async (
		milestone: EditableMilestone,
		{ title, dueDate, linkedProjects }: MilestoneFields,
		linkedBefore: string[] = [],
	) => {
		// Without a change of the selection, the links are not sent, so the milestone keeps them as they are.
		const newLinks = linkedProjects && !hasSameItems(linkedProjects, linkedBefore) ? linkedProjects : undefined;
		// Saving what the milestone already has changes nothing, so it sends nothing.
		if (title === milestone.title && dueDate === (milestone.dueDate ?? "") && !newLinks) {
			setMilestoneDialog(null);
			return;
		}

		const duplicate = findMilestoneAliasConflict(title, milestones, milestone.id);
		if (duplicate) throw new Error(t("milestones.alreadyExists", { title: duplicate.title }));

		await apiClient.updateMilestone(milestone.id, title, dueDate || null, newLinks);
		setMilestoneDialog(null);
		await finish(
			milestone.title === title
				? t("milestones.updatedSuccess", { name: title })
				: t("milestones.renamedSuccess", { from: milestone.title, to: title }),
		);
	};

	const archive = async (milestone: EditableMilestone) => {
		if (!window.confirm(t("milestones.confirmArchive", { name: milestone.title }))) return;

		setArchiving(milestone);
		try {
			await apiClient.archiveMilestone(milestone.id);
			await finish(t("milestones.archivedSuccess", { name: milestone.title }));
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to archive milestone.");
		} finally {
			setArchiving(null);
		}
	};

	const restore = async (milestone: EditableMilestone) => {
		if (!window.confirm(t("milestones.confirmRestore", { name: milestone.title }))) return;
		setArchivedBusyId(milestone.id);
		try {
			await apiClient.restoreMilestone(milestone.id);
			await finish(t("milestones.restoredSuccess", { name: milestone.title }));
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to restore milestone.");
		} finally {
			setArchivedBusyId(null);
		}
	};

	const deleteArchived = async (milestone: EditableMilestone) => {
		if (!window.confirm(t("recordArchive.confirmDelete", { title: milestone.title }))) return;
		setArchivedBusyId(milestone.id);
		try {
			const report = await apiClient.deleteMilestone(milestone.id);
			// The tasks and drafts that lost the milestone are named in the same words as the CLI uses.
			const cleanup = formatVacatedIdCleanupMessage(milestone.id, report);
			const deleted = t("milestones.deletedSuccess", { name: milestone.title });
			await finish(cleanup ? `${deleted}\n${cleanup}` : deleted);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to delete milestone.");
		} finally {
			setArchivedBusyId(null);
		}
	};

	const notices = (
		<>
			{archiving && (
				<p role="status" className="border-b border-line-soft panel-gutter py-2.5 text-sm text-ink-2">
					{t("milestones.archiving", { name: archiving.title })}
				</p>
			)}
			{error && (
				<div
					role="alert"
					className="flex items-start gap-3 border-b border-line-soft bg-blocked-bg panel-gutter py-2.5 text-sm text-blocked"
				>
					<p className="min-w-0 flex-1 wrap-anywhere">{error}</p>
					<IconButton
						label={t("common.dismiss")}
						size="sm"
						onClick={() => setError(null)}
						className="text-blocked hover:text-blocked"
					>
						<CloseIcon className="size-3.5 shrink-0" />
					</IconButton>
				</div>
			)}
		</>
	);

	const editedMilestone = milestoneDialog?.milestone;
	const dialogs = (
		<>
			{milestoneDialog && (
				<MilestoneDialog
					milestone={editedMilestone}
					projects={milestoneDialog.projects}
					onClose={() => setMilestoneDialog(null)}
					onSave={(fields) =>
						editedMilestone
							? updateMilestone(editedMilestone, fields, milestoneDialog.projects?.linked)
							: createMilestone(fields)
					}
				/>
			)}
			{removeDialog}
			{success && <SuccessToast message={success} onDismiss={() => setSuccess(null)} />}
		</>
	);

	return {
		openNew: (projects) => setMilestoneDialog({ projects }),
		openEdit: (milestone, projects) => setMilestoneDialog({ milestone, projects }),
		openRemove,
		archive,
		restore,
		deleteArchived,
		busyId: archiving?.id ?? archivedBusyId ?? undefined,
		showError: setError,
		notices,
		dialogs,
	};
}

function hasSameItems(left: string[], right: string[]): boolean {
	return left.every((item) => right.includes(item)) && right.every((item) => left.includes(item));
}

type RemoveTaskHandling = "clear" | "reassign";

/** The dialog that removes a milestone and asks what happens to its tasks. */
function useRemoveMilestoneDialog({
	apiClient,
	milestones,
	onRemoved,
}: {
	apiClient: ApiClient;
	milestones: EditableMilestone[];
	onRemoved: (message: string) => Promise<void>;
}) {
	const { canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const [removing, setRemoving] = useState<EditableMilestone | null>(null);
	const [taskHandling, setTaskHandling] = useState<RemoveTaskHandling>("clear");
	const [reassignTo, setReassignTo] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isRemoving, setIsRemoving] = useState(false);

	const milestonesBesides = (milestone: EditableMilestone | null) =>
		milestones.filter(({ id }) => !milestone || milestoneKey(id) !== milestoneKey(milestone.id));
	const reassignOptions = milestonesBesides(removing);
	const canReassign = reassignOptions.length > 0;

	const openRemove = (milestone: EditableMilestone) => {
		setRemoving(milestone);
		setTaskHandling("clear");
		setReassignTo(milestonesBesides(milestone)[0]?.id ?? "");
		setError(null);
	};

	const close = () => {
		setRemoving(null);
		setTaskHandling("clear");
		setReassignTo("");
		setError(null);
	};

	const remove = async () => {
		if (!removing) return;
		if (taskHandling === "reassign" && !reassignTo) {
			setError(t("milestones.reassignTasksChoice"));
			return;
		}

		setIsRemoving(true);
		setError(null);
		try {
			await apiClient.removeMilestone(removing.id, {
				taskHandling,
				reassignTo: taskHandling === "reassign" ? reassignTo : undefined,
			});
			close();
			await onRemoved(
				taskHandling === "reassign"
					? t("milestones.removedReassigned", { name: removing.title })
					: t("milestones.removedCleared", { name: removing.title }),
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to remove milestone.");
		} finally {
			setIsRemoving(false);
		}
	};

	const removeDialog = (
		<Modal isOpen={canWrite && removing !== null} onClose={close} title={t("milestones.removeMilestone")} maxWidthClass="max-w-md">
			<div className="space-y-4">
				<p className="text-sm text-ink-2">{t("milestones.removePrompt", { name: removing?.title ?? "" })}</p>
				<div className="space-y-3">
					<label className="flex cursor-pointer items-start gap-3 rounded-control border border-line px-3 py-3 text-sm text-ink-2">
						<input
							type="radio"
							name="remove-milestone-task-handling"
							value="clear"
							checked={taskHandling === "clear"}
							onChange={() => {
								setTaskHandling("clear");
								setError(null);
							}}
							className="accent-ink focus-ring mt-0.5"
						/>
						<span>
							<span className="block font-medium text-ink">{t("milestones.leaveTasksTitle")}</span>
							<span className="block text-xs text-ink-3">{t("milestones.leaveTasksDesc")}</span>
						</span>
					</label>
					<div className="rounded-control border border-line px-3 py-3 text-sm text-ink-2">
						<label className="flex cursor-pointer items-start gap-3">
							<input
								type="radio"
								name="remove-milestone-task-handling"
								value="reassign"
								checked={taskHandling === "reassign"}
								disabled={!canReassign}
								onChange={() => {
									setTaskHandling("reassign");
									setError(null);
								}}
								className="accent-ink focus-ring mt-0.5"
							/>
							<span className="flex-1">
								<span className="block font-medium text-ink">{t("milestones.reassignTasksTitle")}</span>
								<span className="block text-xs text-ink-3">{t("milestones.reassignTasksDesc")}</span>
							</span>
						</label>
						<div className="mt-2 pl-7">
							<SelectPopover
								label={t("milestones.reassignTasksTitle")}
								value={reassignTo}
								choices={reassignOptions.map((milestone) => ({ value: milestone.id, label: milestone.title }))}
								onChange={(nextValue) => {
									setReassignTo(nextValue);
									setError(null);
								}}
								disabled={taskHandling !== "reassign" || !canReassign}
								showCaret
								wrapperClassName="relative flex w-full"
								menuClassName="w-full max-h-56"
							/>
						</div>
					</div>
				</div>
				{error && <p className="text-xs text-blocked">{error}</p>}
				<div className="flex justify-end gap-2">
					<Button variant="secondary" disabled={isRemoving} onClick={close}>
						{t("common.cancel")}
					</Button>
					<Button
						variant="destructive"
						loading={isRemoving}
						disabled={taskHandling === "reassign" && !reassignTo}
						onClick={() => void remove()}
					>
						{isRemoving ? t("milestones.removing") : t("milestones.removeMilestone")}
					</Button>
				</div>
			</div>
		</Modal>
	);

	return { openRemove, removeDialog };
}
