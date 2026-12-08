import type { Task } from "../../types";
import { unansweredQuestions } from "../../utils/task-questions.ts";
import { useI18n } from "../contexts/I18nContext";

/** The wording of the mark wherever it appears: "1 open question", "2 open questions". */
export function describeOpenQuestions(count: number): string {
	return `${count} open ${count === 1 ? "question" : "questions"}`;
}

/**
 * The speech bubble of open questions: the sidebar's Needs feedback item, the mark and the Overview's question entries
 * all draw it. Its line stays 1.33px wide at every size, the weight of the sidebar's other icons, so the 12px icon of
 * the mark reads as clearly as the 16px one of the sidebar.
 */
export function OpenQuestionsIcon({ className }: { className: string }) {
	return (
		<svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.33} aria-hidden="true">
			<path
				vectorEffect="non-scaling-stroke"
				strokeLinecap="round"
				strokeLinejoin="round"
				d="M20 14a3 3 0 0 1-3 3H9l-5 4v-4a2 2 0 0 1-1-2V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3zM8 8h7M8 12h4"
			/>
		</svg>
	);
}

// The size of the label chips of rows and cards (TaskTags), in the waiting-for-a-person colors.
const CHIP =
	"inline-block whitespace-nowrap rounded-chip bg-you-bg px-1.5 py-0.5 font-mono text-[11.5px] font-medium leading-4 text-you";

interface OpenQuestionsMarkProps {
	task: Pick<Task, "questions">;
	/**
	 * Makes the mark a button, which also spells out the wording, as beside the title of the open task. Rows and cards
	 * leave it out: the row or the card already opens the task.
	 */
	onClick?: () => void;
}

/**
 * How many questions of a task wait for an answer: a chip with the speech bubble and the count, named and titled with
 * the full wording. On rows and cards it is no control and adds no tab stop. A task without open questions shows
 * nothing.
 */
export default function OpenQuestionsMark({ task, onClick }: OpenQuestionsMarkProps) {
	const { tPlural } = useI18n();
	const count = unansweredQuestions(task).length;
	if (count === 0) return null;
	const wording = tPlural(count, "tasks.openQuestionOne", "tasks.openQuestionOther");
	const icon = <OpenQuestionsIcon className="mr-1 inline size-3 align-[-2px]" />;
	if (onClick) {
		return (
			<button type="button" onClick={onClick} className={`${CHIP} focus-ring`}>
				{icon}
				{wording}
			</button>
		);
	}
	return (
		<span role="img" aria-label={wording} title={wording} className={CHIP}>
			{icon}
			{count}
		</span>
	);
}
