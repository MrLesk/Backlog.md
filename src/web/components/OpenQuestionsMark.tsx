import type { Task } from "../../types";
import { unansweredQuestions } from "../../utils/task-questions.ts";

/** The wording of the mark wherever it appears: "1 open question", "2 open questions". */
export function describeOpenQuestions(count: number): string {
	return `${count} open ${count === 1 ? "question" : "questions"}`;
}

/** A question mark in a circle: the icon of the compact mark and of a question entry on the Overview. */
export function OpenQuestionIcon({ className }: { className: string }) {
	return (
		<svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
			/>
		</svg>
	);
}

interface OpenQuestionsMarkProps {
	task: Pick<Task, "questions">;
	/**
	 * Only beside the title of the open task: the mark is then the button that spells out the count and moves to the
	 * questions. Rows and cards leave it out, because the row or the card already opens the task.
	 */
	onShowQuestions?: () => void;
}

/**
 * How many questions of a task wait for an answer, in the waiting-for-a-person colors. On rows and cards it is the
 * question icon and the count, with the full wording as its name and tooltip; it is not a control, so it adds no tab
 * stop. A task without open questions shows nothing.
 */
export default function OpenQuestionsMark({ task, onShowQuestions }: OpenQuestionsMarkProps) {
	const count = unansweredQuestions(task).length;
	if (count === 0) return null;
	const label = describeOpenQuestions(count);
	if (onShowQuestions) {
		return (
			<button
				type="button"
				onClick={onShowQuestions}
				className="rounded-control border border-current px-2 py-0.5 font-mono text-xs text-you focus-ring"
			>
				{label}
			</button>
		);
	}
	return (
		<span
			role="img"
			aria-label={label}
			title={label}
			className="inline-flex h-4 shrink-0 items-center gap-1 rounded-chip bg-you-bg px-1.5 font-mono text-[11.5px] font-medium text-you"
		>
			<OpenQuestionIcon className="size-3" />
			{count}
		</span>
	);
}
