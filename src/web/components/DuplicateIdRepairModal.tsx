import { useEffect, useRef, useState } from "react";
import type { DuplicateRepairPlan } from "../../core/duplicate-task-repair";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import Modal from "./Modal";

interface DuplicateIdRepairModalProps {
	isOpen: boolean;
	plan: DuplicateRepairPlan;
	onClose: () => void;
	onRepaired: () => Promise<void>;
}

export function DuplicateIdRepairModal({ isOpen, plan, onClose, onRepaired }: DuplicateIdRepairModalProps) {
	const { apiClient } = useBrowserAccess();
	const [showConfirmation, setShowConfirmation] = useState(false);
	const [isRepairing, setIsRepairing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const cancelButtonRef = useRef<HTMLButtonElement>(null);
	const repairButtonRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (isOpen && showConfirmation) repairButtonRef.current?.focus();
	}, [isOpen, showConfirmation]);

	const handleClose = () => {
		if (isRepairing) return;
		setShowConfirmation(false);
		setError(null);
		onClose();
	};

	const handleRepair = async () => {
		setIsRepairing(true);
		setError(null);
		try {
			await apiClient.repairDuplicateTaskIds(plan.fingerprint);
			await onRepaired();
			handleClose();
		} catch (repairError) {
			setError(repairError instanceof Error ? repairError.message : "Duplicate task ID repair failed.");
		} finally {
			setIsRepairing(false);
		}
	};

	return (
		<Modal
			isOpen={isOpen}
			onClose={handleClose}
			title="Repair duplicate task IDs"
			maxWidthClass="max-w-4xl"
			disableEscapeClose={isRepairing}
			initialFocusRef={cancelButtonRef}
		>
			<div className="space-y-5">
				<p className="text-sm text-ink-2">
					Backlog.md found {plan.groups.length} duplicate ID {plan.groups.length === 1 ? "group" : "groups"}. The
					repair keeps one file in each group at its current ID and assigns new incremental IDs to the others.
				</p>

				<div>
					<h3 className="mb-2 text-sm font-semibold text-ink">Files to rename</h3>
					<div className="max-h-64 overflow-y-auto rounded-control border border-line">
						<ul className="divide-y divide-line-soft">
							{plan.changes.map((change) => (
								<li key={change.sourcePath} className="space-y-1 px-4 py-3">
									<div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-ink">
										<span className="break-all font-mono">{change.oldId}</span>
										<span aria-hidden="true">→</span>
										<span className="break-all font-mono text-accent-text">{change.newId}</span>
										<span className="truncate text-ink-2">{change.title}</span>
									</div>
									<p className="break-all font-mono text-xs text-ink-3">{change.sourcePath}</p>
									<p className="break-all font-mono text-xs text-ink-3">{change.targetPath}</p>
								</li>
							))}
						</ul>
					</div>
				</div>

				<div className="rounded-control border border-you bg-you-bg p-4">
					<h3 className="text-sm font-semibold text-you">
						{plan.referenceScanComplete
							? `References requiring review: ${plan.references.length}`
							: "Reference scan incomplete"}
					</h3>
					<p className="mt-1 text-sm text-you">
						{plan.referenceScanComplete
							? "References are not changed automatically because an old duplicate ID does not identify which task was meant."
							: "Backlog.md could not inspect every Markdown file, so automatic repair is blocked until the failures below are resolved."}
					</p>
					{plan.references.length > 0 && (
						<ul className="mt-3 max-h-40 space-y-2 overflow-y-auto text-xs text-you">
							{plan.references.map((reference) => (
								<li key={`${reference.path}:${reference.line}`}>
									<p className="font-mono">{reference.path}:{reference.line}</p>
									{reference.text && <p className="truncate text-you">{reference.text}</p>}
								</li>
							))}
						</ul>
					)}
				</div>

				{plan.blockedReasons.length > 0 && (
					<div className="rounded-control border border-blocked bg-blocked-bg p-4">
						<h3 className="text-sm font-semibold text-blocked">Automatic repair is blocked</h3>
						<ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-blocked">
							{plan.blockedReasons.map((reason) => (
								<li key={reason}>{reason}</li>
							))}
						</ul>
					</div>
				)}

				{showConfirmation && plan.repairable && (
					<div className="rounded-control border border-you bg-you-bg p-4">
						<h3 className="text-sm font-semibold text-you">Confirm repair</h3>
						<p className="mt-1 text-sm text-you">
							Rename {plan.changes.length} task {plan.changes.length === 1 ? "file" : "files"} now? Task content is
							preserved; only each selected filename and frontmatter ID change.
						</p>
					</div>
				)}

				{error && (
					<div role="alert" className="rounded-control bg-blocked-bg p-3 text-sm text-blocked">
						{error}
					</div>
				)}

				<div className="flex flex-wrap justify-end gap-3">
					<button
						ref={cancelButtonRef}
						type="button"
						onClick={handleClose}
						disabled={isRepairing}
						className="rounded-control bg-surface-2 px-4 py-2 text-sm font-medium text-ink-2 hover:bg-hover focus-ring disabled:opacity-50"
					>
						Cancel
					</button>
					{plan.repairable && !showConfirmation && (
						<button
							type="button"
							onClick={() => setShowConfirmation(true)}
							className="rounded-control bg-ink px-4 py-2 text-sm font-semibold text-on-ink hover:opacity-90 focus-ring"
						>
							Continue
						</button>
					)}
					{plan.repairable && showConfirmation && (
						<button
							ref={repairButtonRef}
							type="button"
							onClick={handleRepair}
							disabled={isRepairing}
							className="rounded-control bg-ink px-4 py-2 text-sm font-semibold text-on-ink hover:opacity-90 focus-ring disabled:opacity-50"
						>
							{isRepairing ? "Repairing…" : `Repair ${plan.changes.length} ${plan.changes.length === 1 ? "file" : "files"}`}
						</button>
					)}
				</div>
			</div>
		</Modal>
	);
}
