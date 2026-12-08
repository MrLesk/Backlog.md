import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { ResolvedTaskQuestion } from "../../core/task-lifecycle";
import type { Decision, LinkedDecisionSummary, TaskQuestion } from "../../types";
import { formatSourceQuestion, sameSourceQuestion } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useOverviewTaskProject } from "../contexts/WorkspaceContext";
import { projectPageBase } from "../lib/workspace";
import { createRecordUrlPath } from "../utils/urlHelpers";
import { INPUT_FIELD, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./ui/controls";

const TEXTAREA_FIELD =
	"w-full rounded-control border border-line bg-surface px-2.5 py-2 text-[13px] text-ink placeholder:text-ink-3 transition-colors duration-200 focus-ring";

/** An ID may be reused after a decision leaves the project. Only link to the decision made from this answer. */
function QuestionDecisionLink({
	id,
	taskId,
	index,
	created,
	resolved,
}: {
	id: string;
	taskId: string;
	index: number;
	created?: Decision;
	resolved?: ResolvedTaskQuestion;
}) {
	const { apiClient, canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const project = useOverviewTaskProject();
	const link = useRef<HTMLAnchorElement>(null);
	useEffect(() => {
		if (created) link.current?.focus();
	}, [created]);

	const preResolved: LinkedDecisionSummary | Decision | null | undefined = created
		? created
		: resolved
			? resolved.status === "promoted" && resolved.linkedDecision
				? resolved.linkedDecision
				: null
			: undefined;

	const [fetched, setFetched] = useState<Decision | null | undefined>(undefined);
	useEffect(() => {
		if (preResolved !== undefined) return;
		let current = true;
		apiClient.fetchDecision(id).then(
			(record) => {
				if (current) setFetched(record);
			},
			() => {
				if (current) setFetched(null);
			},
		);
		return () => {
			current = false;
		};
	}, [apiClient, id, preResolved]);

	const source = { taskId, index };
	let validTarget: { id: string; title: string } | null | undefined;
	if (created) {
		validTarget = sameSourceQuestion(created.sourceQuestion, source) ? created : null;
	} else if (resolved !== undefined) {
		validTarget = resolved.status === "promoted" && resolved.linkedDecision ? resolved.linkedDecision : null;
	} else if (fetched === undefined) {
		validTarget = undefined;
	} else {
		validTarget = fetched && sameSourceQuestion(fetched.sourceQuestion, source) ? fetched : null;
	}

	if (!validTarget) {
		return canWrite && validTarget === null ? (
			<span className="text-xs text-ink-3">{t("taskDetails.projectDecisionUnavailable")}</span>
		) : null;
	}
	const path = createRecordUrlPath("/decisions", validTarget);
	const query = new URLSearchParams({ fromQuestion: formatSourceQuestion(source) });
	return (
		<Link
			ref={link}
			to={`${project ? projectPageBase(project) : ""}${path}?${query}`}
			reloadDocument={Boolean(project)}
			className="rounded font-medium text-accent-text underline-offset-2 hover:underline focus-ring"
		>
			{validTarget.id} · {validTarget.title}
		</Link>
	);
}

/** Asking for feedback and proposing a decision are separate actions. Promotion keeps the original answer. */
export function QuestionDecision({
	taskId,
	question,
	resolved,
	canWrite,
	onPromoted,
}: {
	taskId: string;
	question: TaskQuestion;
	resolved?: ResolvedTaskQuestion;
	canWrite: boolean;
	onPromoted?: () => void;
}) {
	const { apiClient, sections } = useBrowserAccess();
	const { t } = useI18n();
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
			<QuestionDecisionLink
				key={decisionId}
				id={decisionId}
				index={question.index}
				taskId={taskId}
				created={created}
				resolved={resolved}
			/>
		);
	if (!canWrite || (resolved && !resolved.canPromote)) return null;
	if (!edit)
		return (
			<button
				ref={promoteButton}
				type="button"
				className={`${SECONDARY_BUTTON} text-accent-text`}
				onClick={() => {
					setEdit({ title: (question.body.split("\n", 1)[0] ?? "").trim(), decision: question.answer?.body ?? "" });
					setError("");
				}}
			>
				{t("taskDetails.promoteToDecision")}
			</button>
		);

	return (
		<form
			aria-label={t("taskDetails.promoteToDecision")}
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
				<legend className="mb-2 text-sm font-semibold text-ink">{t("taskDetails.promoteToDecision")}</legend>
				<label className="block space-y-1 text-[13px] font-medium text-ink-2">
					<span>{t("common.title")}</span>
					<input
						ref={titleInput}
						className={INPUT_FIELD}
						required
						value={edit.title}
						onChange={(e) => setEdit({ ...edit, title: e.target.value })}
					/>
				</label>
				<div className="space-y-1">
					<label htmlFor={decisionInputId} className="block text-[13px] font-medium text-ink-2">{t("decisions.section.decision")}</label>
					<textarea
						id={decisionInputId}
						className={TEXTAREA_FIELD}
						rows={3}
						required
						value={edit.decision}
						onChange={(e) => setEdit({ ...edit, decision: e.target.value })}
					/>
				</div>
				{error && (
					<p role="alert" className="text-xs text-blocked">
						{error}
					</p>
				)}
				<div className="flex flex-wrap gap-2">
					<button
						type="submit"
						disabled={!edit.title.trim() || !edit.decision.trim()}
						className={PRIMARY_BUTTON}
					>
						{t("taskDetails.createProjectDecision")}
					</button>
					<button type="button" className={SECONDARY_BUTTON} onClick={() => setEdit(null)}>
						{t("common.cancel")}
					</button>
				</div>
			</fieldset>
		</form>
	);
}
