import { useState, type FormEvent } from "react";
import type { Task, TaskQuestion, TaskUpdateInput } from "../../types";
import { unansweredQuestions } from "../../utils/task-questions.ts";
import { QuestionDecision } from "./QuestionDecision";
import MermaidMarkdown from "./MermaidMarkdown";
import StoredDate from "./StoredDate";
import { TaskSection } from "./TaskPageLayout";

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
					disabled={saving} aria-label={asking ? "Question" : `Answer Q${index}`}
					placeholder={asking ? "Ask a question about this task…" : "Write an answer…"}
					className="min-h-9 min-w-[8rem] flex-1 resize-y rounded-control border border-line bg-paper px-3 py-1.5 text-sm text-ink placeholder:text-ink-3 focus-ring" />
				<button type="submit" disabled={!text.trim() || saving}
					className={`min-h-9 rounded-control border px-3 text-sm font-semibold focus-ring disabled:cursor-not-allowed disabled:opacity-70 ${asking ? "border-line text-accent-text hover:bg-hover" : "border-transparent bg-accent-text text-surface hover:brightness-110"}`}>
					{asking ? "Ask a question" : "Answer"}
				</button>
			</div>
			{error && <p role="alert" className="text-sm text-blocked">{error}</p>}
		</form>
	);
}

function Byline({ label, entry, dateFormat }: { label: string; entry: Pick<TaskQuestion, "author" | "createdDate">; dateFormat?: string }) {
	return (
		<p className="font-mono text-xs text-ink-3">
			{label}{entry.author && ` by ${entry.author}`} · <StoredDate value={entry.createdDate} dateFormat={dateFormat} compact />
		</p>
	);
}

export default function TaskQuestions({ task, canWrite, onSave, onPromoted, dateFormat, theme }: Props) {
	// Open questions first, in the order unansweredQuestions gives every view; the answered ones after them, newest first.
	const open = unansweredQuestions(task);
	const answered = (task.questions ?? []).filter(q => q.answer).sort((a, b) => b.index - a.index);
	const questions = [...open, ...answered];
	if (!canWrite && questions.length === 0) return null;
	return (
		<TaskSection title="Questions & answers" detail={questions.length > 0 &&
			<span className="font-mono text-xs text-ink-3">{open.length} open · {answered.length} answered</span>}>
			{questions.map(question => (
				<article key={question.index} id={`q${question.index}`} tabIndex={-1}
					data-open-question={question.answer ? undefined : ""}
					aria-label={`Question ${question.index}`}
					className={`min-w-0 space-y-2 rounded-[8px] border border-line px-4 py-3 focus-ring ${!question.answer ? "border-l-[3px] border-l-you" : ""}`}>
					<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
						<span className={`font-mono text-xs ${question.answer ? "text-ink-3" : "text-you"}`}>Q{question.index} · {question.answer ? "answered" : "open"}</span>
						<span className="min-w-0 whitespace-pre-wrap wrap-anywhere text-sm font-semibold text-ink">{question.body}</span>
					</div>
					<Byline label="Asked" entry={question} dateFormat={dateFormat} />
					{question.answer ? (
						<div className="space-y-1 border-l-2 border-accent-strong bg-surface-2 px-3 py-2">
							<div className="task-markdown [&_.wmde-markdown]:bg-transparent!" data-color-mode={theme}>
								<MermaidMarkdown source={question.answer.body} theme={theme} />
							</div>
							<Byline label="Answered" entry={question.answer} dateFormat={dateFormat} />
						</div>
					) : canWrite && <QuestionForm index={question.index} onSave={onSave} />}
					{question.answer && <QuestionDecision taskId={task.id} question={question} canWrite={canWrite} onPromoted={onPromoted} />}
				</article>
			))}
			{canWrite && <QuestionForm onSave={onSave} />}
		</TaskSection>
	);
}
