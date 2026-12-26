import { useEffect, useId, useRef, useState } from "react";
import type { ResolvedTaskQuestion } from "../../core/task-lifecycle";
import type { Decision, LinkedDecisionSummary, TaskQuestion } from "../../types";
import { formatSourceQuestion, sameSourceQuestion } from "../../utils/decision-source-question";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { splitProjectReference } from "../../utils/record-reference";
import { RecordLink } from "./RecordProjects";
import { Button, INPUT_FIELD } from "./ui";

const TEXTAREA_FIELD =
	"w-full rounded-control border border-line bg-surface px-2.5 py-2 text-[13px] text-ink placeholder:text-ink-3 transition-colors duration-200 focus-ring";

/** An ID may be reused after a decision leaves the project. Only link to the decision made from this answer. */
function QuestionDecisionLink({
	id,
	taskId,
	index,
	answer,
	created,
	resolved,
}: {
	id: string;
	taskId: string;
	index: number;
	answer?: number;
	created?: Decision;
	resolved?: ResolvedTaskQuestion;
}) {
	const { apiClient, canWrite, projectId } = useBrowserAccess();
	const { t } = useI18n();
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

	const source = { taskId, index, projectId: splitProjectReference(id).project ? projectId : undefined };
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
	const query = new URLSearchParams({ fromQuestion: formatSourceQuestion(source) });
	return (
		<RecordLink
			ref={link}
			base="/decisions"
			record={validTarget}
			suffix={`?${query}`}
			className="rounded font-medium text-accent-text underline-offset-2 hover:underline focus-ring"
		>
			{answer && `A${answer} · `}{validTarget.id} · {validTarget.title}
		</RecordLink>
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
	const [edit, setEdit] = useState<{ title: string; decision: string; answer: number } | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [created, setCreated] = useState<Decision>();
	const decisionInputId = useId();
	const titleInput = useRef<HTMLInputElement>(null);
	const selected = useRef(1);
	const promoteButton = useRef<HTMLButtonElement>(null);
	const opened = useRef(false);
	const editing = edit !== null;
	useEffect(() => {
		if (editing) titleInput.current?.focus();
		else if (opened.current) promoteButton.current?.focus();
		opened.current = editing;
	}, [editing]);
	if (!question.answers.length || !sections.decisions) return null;
	const decisionId = question.decisionId ?? created?.id;
	if (decisionId)
		return (
			<QuestionDecisionLink
				key={decisionId}
				id={decisionId}
				index={question.index}
				answer={question.answers.length > 1 ? question.decisionAnswer ?? selected.current : undefined}
				taskId={taskId}
				created={created}
				resolved={resolved}
			/>
		);
	if (!canWrite || (resolved && !resolved.canPromote)) return null;
	if (!edit)
		return (
			<div className="flex flex-wrap gap-2">
				{question.answers.map((answer, i) => {
					const number = i + 1;
					if (question.decisionAnswer && question.decisionAnswer !== number) return null;
					return (
						<Button
							key={number}
							ref={number === selected.current ? promoteButton : undefined}
							variant="secondary"
							className="text-accent-text"
							onClick={() => {
								selected.current = number;
								setEdit({ title: (question.body.split("\n", 1)[0] ?? "").trim(), decision: answer.body, answer: number });
								setError("");
							}}
						>
							{question.answers.length > 1 && `A${number} · `}{t("taskDetails.promoteToDecision")}
						</Button>
					);
				})}
			</div>
		);

	return (
		<form
			aria-label={t("taskDetails.promoteToDecision")}
			className="ui-panel-swap"
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				event.preventDefault();
				event.stopPropagation();
				if (!saving) setEdit(null);
			}}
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
					<Button
						type="submit"
						variant="primary"
						loading={saving}
						disabled={!edit.title.trim() || !edit.decision.trim()}
					>
						{t("taskDetails.createProjectDecision")}
					</Button>
					<Button variant="secondary" disabled={saving} onClick={() => setEdit(null)}>
						{t("common.cancel")}
					</Button>
				</div>
			</fieldset>
		</form>
	);
}
