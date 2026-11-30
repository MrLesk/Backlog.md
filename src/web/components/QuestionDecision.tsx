import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Decision, TaskQuestion } from "../../types";
import { formatSourceQuestion, sameSourceQuestion } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useOverviewTaskProject } from "../contexts/WorkspaceContext";
import { projectPageBase } from "../lib/workspace";
import { createRecordUrlPath } from "../utils/urlHelpers";

const button =
	"rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-ring disabled:opacity-50";
const field = "w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink focus-ring";

/** An ID may be reused after a decision leaves the project. Only link to the decision made from this answer. */
function QuestionDecisionLink({
	id,
	taskId,
	index,
	created,
}: {
	id: string;
	taskId: string;
	index: number;
	created?: Decision;
}) {
	const { apiClient, canWrite } = useBrowserAccess();
	const project = useOverviewTaskProject();
	const link = useRef<HTMLAnchorElement>(null);
	useEffect(() => {
		if (created) link.current?.focus();
	}, [created]);
	const [found, setFound] = useState<Decision | null | undefined>(created);
	useEffect(() => {
		if (created) return;
		let current = true;
		apiClient.fetchDecision(id).then(
			(record) => {
				if (current) setFound(record);
			},
			() => {
				if (current) setFound(null);
			},
		);
		return () => {
			current = false;
		};
	}, [apiClient, created, id]);
	const source = { taskId, index };
	if (!found || !sameSourceQuestion(found.sourceQuestion, source)) {
		return canWrite && found !== undefined ? (
			<span className="text-xs text-ink-3">Project decision unavailable</span>
		) : null;
	}
	const path = createRecordUrlPath("/decisions", found);
	const query = new URLSearchParams({ fromQuestion: formatSourceQuestion(source) });
	return (
		<Link
			ref={link}
			to={`${project ? projectPageBase(project) : ""}${path}?${query}`}
			reloadDocument={Boolean(project)}
			className="rounded font-medium text-accent-text underline-offset-2 hover:underline focus-ring"
		>
			{found.id} · {found.title}
		</Link>
	);
}

/** Asking for feedback and proposing a decision are separate actions. Promotion keeps the original answer. */
export function QuestionDecision({
	taskId,
	question,
	canWrite,
	onPromoted,
}: {
	taskId: string;
	question: TaskQuestion;
	canWrite: boolean;
	onPromoted?: () => void;
}) {
	const { apiClient, sections } = useBrowserAccess();
	const [edit, setEdit] = useState<{ title: string; decision: string } | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [created, setCreated] = useState<Decision>();
	const decisionInputId = useId();
	const titleInput = useRef<HTMLInputElement>(null);
	const promoteButton = useRef<HTMLButtonElement>(null);
	const opened = useRef(false);
	const editing = edit !== null;
	useEffect(() => {
		if (editing) titleInput.current?.focus();
		else if (opened.current) promoteButton.current?.focus();
		opened.current = editing;
	}, [editing]);
	if (!question.answer || !sections.decisions) return null;
	const decisionId = question.decisionId ?? created?.id;
	if (decisionId)
		return (
			<QuestionDecisionLink key={decisionId} id={decisionId} index={question.index} taskId={taskId} created={created} />
		);
	if (!canWrite) return null;
	if (!edit)
		return (
			<button
				ref={promoteButton}
				type="button"
				className={`${button} text-accent-text`}
				onClick={() => {
					setEdit({ title: (question.body.split("\n", 1)[0] ?? "").trim(), decision: question.answer?.body ?? "" });
					setError("");
				}}
			>
				Promote to project decision
			</button>
		);

	return (
		<form
			aria-label="Promote to project decision"
			onSubmit={async (event) => {
				event.preventDefault();
				if (saving || !edit.title.trim() || !edit.decision.trim()) return;
				setSaving(true);
				setError("");
				try {
					const decision = await apiClient.promoteTaskAnswer(taskId, question.index, edit);
					setCreated(decision);
					onPromoted?.();
				} catch (cause) {
					setError(cause instanceof Error ? cause.message : "Unable to create the project decision.");
				} finally {
					setSaving(false);
				}
			}}
		>
			<fieldset disabled={saving} className="space-y-3">
				<legend className="mb-2 text-sm font-semibold text-ink">Promote to project decision</legend>
				<label className="block text-sm text-ink-2">
					Title
					<input
						ref={titleInput}
						className={field}
						required
						value={edit.title}
						onChange={(e) => setEdit({ ...edit, title: e.target.value })}
					/>
				</label>
				<div>
					<label htmlFor={decisionInputId} className="block text-sm text-ink-2">Decision</label>
					<textarea
						id={decisionInputId}
						className={field}
						rows={3}
						required
						value={edit.decision}
						onChange={(e) => setEdit({ ...edit, decision: e.target.value })}
					/>
				</div>
				{error && (
					<p role="alert" className="text-sm text-blocked">
						{error}
					</p>
				)}
				<div className="flex flex-wrap gap-2">
					<button
						type="submit"
						disabled={!edit.title.trim() || !edit.decision.trim()}
						className={`${button} bg-ink text-on-ink hover:bg-ink/90`}
					>
						Create project decision
					</button>
					<button type="button" className={button} onClick={() => setEdit(null)}>
						Cancel
					</button>
				</div>
			</fieldset>
		</form>
	);
}
