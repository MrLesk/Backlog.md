/**
 * Everything a person can do with the milestones of one project in the terminal, with the questions for it: create,
 * edit, archive, remove, restore and delete. The Milestones tab of a project (milestones-view.ts) and the tab of a
 * workspace (workspace-milestones-view.ts) both use it, so that an action works the same in both.
 */

import blessed from "neo-neo-bblessed";
import { MilestoneHandlers } from "../../core/milestones.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { openSingleSelectFilterPopup } from "../components/filter-popup.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import type { ShellTabContext } from "./view-types.ts";

/** The milestone that a question is about. It stays the same while the question is open. */
export interface MilestoneToChange {
	/** Its ID, or the title when it has no file. */
	id: string;
	title: string;
	dueDate?: string;
}

/** Asks for the projects a workspace milestone is linked to. Resolves to null when the person cancels. */
export type AskLinkedProjects = () => Promise<string[] | null>;

interface MilestoneActionsOptions {
	ctx: ShellTabContext;
	/** Reads the milestones again after an action changed them. */
	reload: () => Promise<void>;
	showAnswer: (message: string) => void | Promise<void>;
	showError: (message: string) => void | Promise<void>;
	/** Gives the keys back to the tab after the last question. */
	focusTab: () => void;
}

/** The actions for a milestone take the selected one. Without a milestone they do nothing. */
export interface MilestoneActions {
	/** True while a question is open or its answer is saved. */
	isRunning(): boolean;
	/** Runs one action at a time. `action` returns the answer to show, or undefined when the person cancelled. */
	run(action: () => Promise<string | undefined>): Promise<void>;
	/** `askProjects` is the last question, in a workspace only. */
	create(askProjects?: AskLinkedProjects): Promise<void>;
	edit(milestone: MilestoneToChange | undefined, askProjects?: AskLinkedProjects): Promise<void>;
	archive(milestone: MilestoneToChange | undefined): Promise<void>;
	remove(milestone: MilestoneToChange | undefined): Promise<void>;
	/** Restore and delete take an archived milestone. */
	restore(milestone: MilestoneToChange | undefined): Promise<void>;
	deleteArchived(milestone: MilestoneToChange | undefined): Promise<void>;
}

export function createMilestoneActions({
	ctx,
	reload,
	showAnswer,
	showError,
	focusTab,
}: MilestoneActionsOptions): MilestoneActions {
	const { screen } = ctx;
	const handlers = new MilestoneHandlers(ctx.core);
	let isRunning = false;

	const run = async (action: () => Promise<string | undefined>) => {
		if (isRunning) return;
		isRunning = true;
		try {
			const answer = await action();
			if (answer === undefined) return;
			ctx.onDataChanged?.();
			await reload();
			await showAnswer(answer);
		} catch (error) {
			await showError(error instanceof Error ? error.message : String(error));
		} finally {
			isRunning = false;
			focusTab();
		}
	};

	return {
		isRunning: () => isRunning,
		run,

		create: (askProjects) =>
			run(async () => {
				const name = await openTextPromptPopup({
					screen,
					title: "New Milestone",
					label: "Milestone title:",
					placeholder: "Release 2.1",
					confirmLabel: "Next",
				});
				if (!name) return;
				const dueDate = await openTextPromptPopup({
					screen,
					title: "Milestone Due Date (Optional)",
					label: "Due date (YYYY-MM-DD, or leave blank):",
					allowEmpty: true,
					confirmLabel: askProjects ? "Next" : "Create",
				});
				if (dueDate === null) return;
				const linkProjects = await askProjects?.();
				if (linkProjects === null) return;
				const { message } = await handlers.addMilestone({ name, ...(dueDate ? { dueDate } : {}), linkProjects });
				return message;
			}),

		edit: (milestone, askProjects) =>
			run(async () => {
				if (!milestone) return;
				const confirmLabel = askProjects ? "Next" : "Save";
				const title = await openTextPromptPopup({
					screen,
					title: `Edit Milestone (${milestone.title})`,
					label: "Milestone title:",
					initialValue: milestone.title,
					confirmLabel,
				});
				if (!title) return;
				const dueDate = await openTextPromptPopup({
					screen,
					title: "Edit Due Date",
					label: "Due date (YYYY-MM-DD, or clear to remove):",
					initialValue: milestone.dueDate ?? "",
					allowEmpty: true,
					confirmLabel,
				});
				if (dueDate === null) return;
				const linkedProjects = await askProjects?.();
				if (linkedProjects === null) return;
				const { message } = await handlers.editMilestone({
					from: milestone.id,
					to: title,
					dueDate: dueDate || null,
					updateTasks: true,
					linkedProjects,
				});
				return message;
			}),

		archive: (milestone) =>
			run(async () => {
				if (!milestone) return;
				const isConfirmed = await openConfirmPopup({
					screen,
					title: "Archive Milestone",
					message: `Archive "${blessed.helpers.escape(milestone.title)}"?`,
				});
				if (!isConfirmed) return;
				return (await handlers.archiveMilestone({ name: milestone.id })).message;
			}),

		remove: (milestone) =>
			run(async () => {
				if (!milestone) return;
				const taskHandling = await openSingleSelectFilterPopup({
					screen,
					title: `Remove "${milestone.title}"`,
					selectedValue: "clear",
					choices: [
						{ value: "clear", label: "Clear milestone from assigned tasks" },
						{ value: "keep", label: "Keep raw milestone value on tasks" },
					],
				});
				if (!taskHandling) return;
				const { message } = await handlers.removeMilestone({
					name: milestone.id,
					taskHandling: taskHandling === "keep" ? "keep" : "clear",
				});
				return message;
			}),

		restore: (milestone) =>
			run(async () => {
				if (!milestone) return;
				return (await handlers.restoreMilestone({ name: milestone.id })).message;
			}),

		deleteArchived: (milestone) =>
			run(async () => {
				if (!milestone) return;
				const isConfirmed = await openConfirmPopup({
					screen,
					title: "Delete Archived Milestone",
					message: `Permanently delete "${blessed.helpers.escape(milestone.title)}"?`,
				});
				if (!isConfirmed) return;
				return (await handlers.deleteMilestone({ name: milestone.id })).message;
			}),
	};
}
