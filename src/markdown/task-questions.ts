import type { TaskQuestion, TaskQuestionMessage } from "../types/index.ts";
import { findTaskQuestionSection, TASK_QUESTIONS_SECTION } from "./structured-sections.ts";

function readMessage(label: "Asked" | "Answered", metadata?: string, quote?: string): TaskQuestionMessage {
	const match = /^(Asked|Answered) (\S+)(?: by (.+))?$/.exec(metadata ?? "");
	const lines = quote?.split("\n") ?? [];
	if (match?.[1] !== label || !match[2] || !lines.length || !lines.every((line) => /^>( |$)/.test(line))) {
		throw new Error(`Invalid task question. Use '${label} <date> by <author>' followed by a Markdown block quote.`);
	}
	const body = lines.map((line) => line.replace(/^> ?/, "")).join("\n");
	if (!body.trim()) throw new Error("A task question or answer cannot be empty.");
	return { body, createdDate: match[2], ...(match[3] && { author: match[3] }) };
}

export function readTaskQuestions(body: string): TaskQuestion[] {
	const section = findTaskQuestionSection(body);
	const content = section && body.slice(section.bodyStart, section.bodyEnd).replace(/\r\n/g, "\n").trim();
	if (!content) return [];
	const seen = new Set<number>();
	return content.split(/\n+(?=### Q\d+\s*(?:\n|$))/).map((entry) => {
		const [title, asked, questionBody, ...rest] = entry.split(/\n[\t ]*\n+/);
		const index = Number(/^### Q([1-9]\d*)$/.exec(title ?? "")?.[1]);
		if (!Number.isSafeInteger(index) || seen.has(index)) {
			throw new Error(
				"Invalid Questions & answers entry. Each question needs a unique numbered heading such as '### Q1'.",
			);
		}
		const answers: TaskQuestionMessage[] = [];
		while (rest[0]?.startsWith("Answered ")) {
			answers.push(readMessage("Answered", rest.shift(), rest.shift()));
		}
		const [decisionLink] = rest;
		const link =
			decisionLink &&
			/^(Decision|Promoting to): ((?:(?:\.|[a-z0-9][a-z0-9_-]*)::)?decision-[a-zA-Z0-9._-]+)(?: \(A([1-9]\d*)\))?(?: <!-- promotion: ([a-z0-9-]+) -->)?$/.exec(
				decisionLink,
			);
		const decisionAnswer = Number(link?.[3] ?? 1);
		if (rest.length > 1 || (decisionLink && (!link || decisionAnswer > answers.length)))
			throw new Error(`Invalid decision link for Q${index}.`);
		seen.add(index);
		return {
			index,
			...readMessage("Asked", asked, questionBody),
			answers,
			...(link && { decisionAnswer }),
			...(link?.[4] && { promotionId: link[4] }),
			...(link && (link[1] === "Decision" ? { decisionId: link[2] } : { pendingDecisionId: link[2] })),
		};
	});
}

function formatMessage(label: string, message: TaskQuestionMessage): string {
	const quote = message.body
		.split("\n")
		.map((line) => (line ? `> ${line}` : ">"))
		.join("\n");
	return `${label} ${message.createdDate}${message.author ? ` by ${message.author}` : ""}\n\n${quote}`;
}

function formatQuestions(questions: TaskQuestion[]): string {
	return questions
		.map((q) => {
			const blocks = [`### Q${q.index}`, formatMessage("Asked", q)];
			for (const answer of q.answers) blocks.push(formatMessage("Answered", answer));
			const selection = q.answers.length > 1 && q.decisionAnswer ? ` (A${q.decisionAnswer})` : "";
			const tag = selection + (q.promotionId ? ` <!-- promotion: ${q.promotionId} -->` : "");
			if (q.decisionId) blocks.push(`Decision: ${q.decisionId}${tag}`);
			else if (q.pendingDecisionId) blocks.push(`Promoting to: ${q.pendingDecisionId}${tag}`);
			return blocks.join("\n\n");
		})
		.join("\n\n");
}

export function writeTaskQuestions(body: string, questions: TaskQuestion[]): string {
	const current = readTaskQuestions(body);
	if (!questions.length && !current.length) return body;
	const formatted = formatQuestions(questions);
	if (formatted === formatQuestions(current)) return body;
	const newline = body.includes("\r\n") ? "\r\n" : "\n";
	const section = findTaskQuestionSection(body);
	const content = `${newline}${formatted.replaceAll("\n", newline)}${newline}`;
	if (section) return body.slice(0, section.bodyStart) + content + body.slice(section.bodyEnd);
	const { heading, begin, end } = TASK_QUESTIONS_SECTION;
	const block = `${heading}${newline}${newline}${begin}${content}${end}`;
	if (!body) return block;
	const appended = `${body}${newline}${newline}${block}`;
	// The original has no question markers. Its last Markdown block can absorb a new
	// section (e.g. an unfinished code fence) or just its opening marker (HTML comment).
	// In either case insert before that text, preserving the original Markdown as written.
	try {
		if (findTaskQuestionSection(appended)) return appended;
	} catch {
		// Only the appended candidate is ambiguous; the original body was read above.
	}
	return `${block}${newline}${newline}${body}`;
}
