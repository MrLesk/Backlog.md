import type { TaskCommentInput } from "../types/index.ts";

/** Comment blocks reserve marker tags and standalone delimiter lines in the task Markdown. */
export function commentInputError({ body, author, createdDate }: TaskCommentInput): string | undefined {
	if (!body.trim()) return "Comment text is required.";
	for (const [field, value] of [
		["body", body],
		["author", author],
		["created date", createdDate],
	] as const) {
		if (!value) continue;
		if (/<!--\s*COMMENTS?:/i.test(value)) return `Comment ${field} cannot contain Backlog comment markers.`;
		if (/^\s*---\s*$/m.test(value)) return `Comment ${field} cannot contain standalone '---' delimiter lines.`;
	}
}
