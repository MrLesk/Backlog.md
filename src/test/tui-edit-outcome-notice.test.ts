import { describe, expect, it } from "bun:test";
import { stripBlessedTags, visibleWidth } from "neo-neo-bblessed";
import { DraftParseError } from "../file-system/operations.ts";
import { parseTask } from "../markdown/parser.ts";
import type { Task } from "../types/index.ts";
import { formatFooterContent } from "../ui/footer-content.ts";
import { formatEditTaskOutcomeNotice } from "../ui/task-lifecycle.ts";
import { RecordChangedError } from "../utils/revision.ts";

const TERMINAL_WIDTH = 80;
const editedTask: Task = {
	id: "TASK-3",
	title: "Clear invalid promo codes",
	status: "To Do",
	assignee: [],
	createdDate: "2025-01-01",
	labels: [],
	dependencies: [],
};
const blankTitleReason = "Keep the original task ID and a non-empty title.";

/** The multi-line message core passes on when the edited frontmatter is not valid YAML. */
function brokenYamlReason(): string {
	try {
		parseTask("---\nid: TASK-3\ntitle: a: b: [c\nstatus: To Do\n---\n");
	} catch (error) {
		return (error as Error).message;
	}
	throw new Error("Expected the frontmatter to be rejected");
}

/** The footer rows Tasks, Kanban and Drafts show for a notice, without colour tags. */
function footerRows(notice: string): { rows: string[]; height: number } {
	const footer = formatFooterContent(notice, TERMINAL_WIDTH);
	return { rows: stripBlessedTags(footer.content).split("\n"), height: footer.height };
}

/**
 * Text without spacing or " | " separators, to compare what is shown wherever the rows break.
 * The footer drops a separator where it starts a new row, including the "|" gutter of a YAML error.
 */
function withoutSpacing(text: string): string {
	return text.replace(/\s+|\|/g, "");
}

describe("refused editor save notice", () => {
	it.each([
		["a blank title", blankTitleReason],
		["a concurrent change", new RecordChangedError(`Task ${editedTask.id}`).message],
		[
			"a draft that cannot be parsed",
			new DraftParseError("draft-1 - Write-launch-notes-for-the-promo-release.md").message,
		],
		["frontmatter that is not valid YAML", brokenYamlReason()],
	])("shows the whole reason for %s, then the recovery path on its own row", (_, reason) => {
		// A macOS temp folder makes the kept copy's path longer than the terminal is wide.
		const recoveryPath =
			"/var/folders/xy/abcdefghijklmnopqrstuvwxyz01/T/backlog-edit-AbC123/task-3 - Clear-invalid-promo-codes-when-cart-changes.md";
		const notice = formatEditTaskOutcomeNotice(editedTask, { reason: "unsaved", error: reason, recoveryPath });

		const { rows, height } = footerRows(notice);
		expect(height).toBe(rows.length);
		for (const row of rows) expect(visibleWidth(row)).toBeLessThanOrEqual(TERMINAL_WIDTH);
		const pathRow = rows.findIndex((row) => row.trim().startsWith("Edit kept in"));
		expect(pathRow).toBeGreaterThan(0);
		expect(withoutSpacing(rows.slice(0, pathRow).join(""))).toBe(withoutSpacing(reason));
		expect(withoutSpacing(rows.slice(pathRow).join(""))).toBe(withoutSpacing(`Edit kept in ${recoveryPath}`));
	});

	it("shows only the reason when no recovery file was kept", () => {
		const notice = formatEditTaskOutcomeNotice(editedTask, { reason: "unsaved", error: blankTitleReason });

		expect(footerRows(notice).rows.map((row) => row.trim())).toEqual([blankTitleReason]);
	});
});
