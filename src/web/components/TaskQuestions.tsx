import { type FormEvent, useMemo, useState } from "react";
import type { TaskDetail } from "../../core/task-detail";
import type { Task, TaskQuestion, TaskUpdateInput } from "../../types";
import { unansweredQuestions } from "../../utils/task-questions.ts";
import { useI18n } from "../contexts/I18nContext";
import { QuestionDecision } from "./QuestionDecision";
import MermaidMarkdown from "./MermaidMarkdown";
import StoredDate from "./StoredDate";
import { TaskSection } from "./TaskPageLayout";
import { SpinnerIcon } from "./ui";

type QuestionCommand = Pick<TaskUpdateInput, "askQuestion" | "answerQuestion">;

interface Props {
	task: Task;
	canWrite: boolean;
	onSave: (command: QuestionCommand) => Promise<void>;
	onPromoted?: () => void;
	dateFormat?: string;
	theme: "light" | "dark";
}

function QuestionForm({ index, onSave }: { index?: number; onSave: Props["onSave"] }) {
	const { t } = useI18n();
	const [text, setText] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const asking = index === undefined;
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const body = text.trim();
		if (!body || saving) return;
		setSaving(true);
		setError("");
		try {
			await onSave(asking ? { askQuestion: { body } } : { answerQuestion: { index, body } });
			setText("");
		} catch (error) {
			setError(error instanceof Error ? error.message : String(error));
		} finally {
			setSaving(false);
		}
	};
	return (
		<form onSubmit={submit} className="flex flex-col gap-1">
			<div className="flex flex-wrap items-start gap-2">
				<textarea rows={1} value={text} onChange={(e) => setText(e.target.value)}
					onKeyDown={(event) => {
						if (!asking && text && event.key === "Escape") {
							event.preventDefault();
							event.stopPropagation();
						}
					}}
					disabled={saving} aria-label={asking ? t("taskDetails.question") : t("taskDetails.answerQuestion", { index })}
					placeholder={asking ? t("taskDetails.askPlaceholder") : t("taskDetails.answerPlaceholder")}
					className="min-h-9 min-w-[8rem] flex-1 resize-y rounded-control border border-line bg-paper px-3 py-1.5 text-sm text-ink placeholder:text-ink-3 focus-ring" />
				<button type="submit" disabled={!text.trim() || saving} aria-busy={saving || undefined}
					className={`inline-flex min-h-9 items-center gap-1.5 rounded-control border px-3 text-sm font-semibold transition-[background-color,border-color,color,opacity,transform] duration-150 motion-safe:active:scale-[0.98] focus-ring disabled:cursor-not-allowed disabled:opacity-70 ${asking ? "border-line text-accent-text hover:bg-hover" : "border-transparent bg-accent-text text-surface hover:brightness-110"}`}>
					{saving && <SpinnerIcon className="size-3.5 shrink-0" />}
					{asking ? t("taskDetails.askQuestion") : t("taskDetails.answer")}
				</button>
			</div>
			{error && <p role="alert" className="text-sm text-blocked">{error}</p>}
		</form>
	);
}

function Byline({ label, entry, dateFormat }: { label: string; entry: Pick<TaskQuestion, "author" | "createdDate">; dateFormat?: string }) {
	const { t } = useI18n();
	return (
		<p className="font-mono text-xs text-ink-3">
			{label}{entry.author && t("taskDetails.byAuthor", { author: entry.author })} · <StoredDate value={entry.createdDate} dateFormat={dateFormat} compact />
		</p>
	);
}

export default function TaskQuestions({ task, canWrite, onSave, onPromoted, dateFormat, theme }: Props) {
	const { t } = useI18n();
	const resolvedByIndex = useMemo(
		() => new Map(((task as Partial<TaskDetail>).resolvedQuestions ?? []).map((item) => [item.index, item])),
		[task],
	);
	// Open questions first, in the order unansweredQuestions gives every view; the answered ones after them, newest first.
	const open = unansweredQuestions(task);
	const answered = (task.questions ?? []).filter(q => q.answers.length).sort((a, b) => b.index - a.index);
	const questions = [...open, ...answered];
	if (!canWrite && questions.length === 0) return null;
	return (
		<TaskSection title={t("taskDetails.questionsAndAnswers")} detail={questions.length > 0 &&
			<span className="font-mono text-xs text-ink-3">{t("taskDetails.openAndAnswered", { open: open.length, answered: answered.length })}</span>}>
			{questions.map(question => {
				const resolved = resolvedByIndex.get(question.index);
				const isOpen = question.answers.length === 0;
				const canAnswerQuestion = resolved ? canWrite && resolved.canAnswer : canWrite;
				return (
					<article key={question.index} id={`q${question.index}`} tabIndex={-1}
						data-open-question={isOpen ? "" : undefined}
						aria-label={t("taskDetails.questionNumber", { index: question.index })}
						className={`min-w-0 space-y-2 rounded-[8px] border border-line px-4 py-3 focus-ring ${isOpen ? "border-l-[3px] border-l-you" : ""}`}>
						<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
							<span className={`font-mono text-xs ${isOpen ? "text-you" : "text-ink-3"}`}>Q{question.index} · {isOpen ? t("taskDetails.statusOpen") : t("taskDetails.statusAnswered")}</span>
						</div>
						<div className="task-markdown [&_.wmde-markdown]:bg-transparent!" data-color-mode={theme}>
							<MermaidMarkdown source={question.body} theme={theme} />
						</div>
						<Byline label={t("taskDetails.asked")} entry={question} dateFormat={dateFormat} />
						{question.answers.map((answer, i) => (
							<div key={i} className="space-y-1 border-l-2 border-accent-strong bg-surface-2 px-3 py-2">
								<div className="task-markdown [&_.wmde-markdown]:bg-transparent!" data-color-mode={theme}>
									<MermaidMarkdown source={answer.body} theme={theme} />
								</div>
								<Byline label={`A${i + 1} · ${t("taskDetails.answered")}`} entry={answer} dateFormat={dateFormat} />
							</div>
						))}
						{canAnswerQuestion && <QuestionForm index={question.index} onSave={onSave} />}
						{!isOpen && <QuestionDecision taskId={task.id} question={question} resolved={resolved} canWrite={canWrite} onPromoted={onPromoted} />}
					</article>
				);
			})}
			{canWrite && <QuestionForm onSave={onSave} />}
		</TaskSection>
	);
}
