import { describe, expect, it } from "bun:test";
import {
	extractStructuredSection,
	planUnmarkedTaskSectionMigration,
	updateStructuredSections,
} from "../markdown/structured-sections.ts";

function roundTripNotes(notes: string): string {
	const content = updateStructuredSections("# Task\n\nInitial description", { implementationNotes: notes });
	const extracted = extractStructuredSection(content, "implementationNotes");
	expect(extracted).toBeDefined();
	return extracted ?? "";
}

function htmlCommentCloser(bang: "" | "!"): string {
	return `--${bang}>`;
}

function assertHtmlCommentHidesFences(closer: string): void {
	const notes = ["<!--", "```", closer, "after", "", "", "", "more"].join("\n");
	expect(roundTripNotes(notes)).toBe(["<!--", "```", closer, "after", "", "more"].join("\n"));
}

describe("structured sections blank-line normalization with code fences", () => {
	it("preserves consecutive blank lines inside backtick fences byte-for-byte", () => {
		const notes = [
			"intro",
			"",
			"```python",
			"def a():",
			"    pass",
			"",
			"",
			"",
			"def b():",
			"    pass",
			"```",
			"outro",
		].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("preserves consecutive blank lines inside tilde fences byte-for-byte", () => {
		const notes = ["~~~", "line one", "", "", "", "line two", "~~~"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("preserves blank lines directly after the opening fence", () => {
		const notes = ["```", "", "", "code", "```"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("preserves blank lines directly before the closing fence", () => {
		const notes = ["```", "code", "", "", "```"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("preserves the rest of the text after an unterminated backtick fence", () => {
		const notes = ["intro", "", "```", "opened", "", "", "still fenced", "", "", "also fenced"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("preserves the rest of the text after an unterminated tilde fence", () => {
		const notes = ["~~~", "", "", "still fenced"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("keeps a fence open when the closing run is shorter than the opening run", () => {
		const notes = ["````", "", "", "```", "", "", "code"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("keeps a fence open when a different fence character appears", () => {
		const notes = ["~~~", "", "", "```", "", "", "code"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("treats fences indented up to three spaces as fenced code blocks", () => {
		const notes = ["text", "", "   ```", "", "", "x", "   ```"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("does not treat four-space indentation as a fence opener", () => {
		const notes = ["text", "", "    ```", "", "", "x"].join("\n");
		expect(roundTripNotes(notes)).toBe("text\n\n    ```\n\nx");
	});

	it("does not treat a backtick info string containing backticks as a fence opener", () => {
		const notes = ["```js `example`", "", "", "x"].join("\n");
		expect(roundTripNotes(notes)).toBe("```js `example`\n\nx");
	});

	it("allows backticks in tilde fence info strings", () => {
		const notes = ["~~~js ```", "", "", "x"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("still collapses consecutive blank lines in prose around fences", () => {
		const notes = [
			"before",
			"",
			"",
			"",
			"```",
			"code",
			"",
			"",
			"code2",
			"```",
			"",
			"",
			"",
			"after",
			"",
			"",
			"",
			"",
		].join("\n");
		const expected = ["before", "", "```", "code", "", "", "code2", "```", "", "after"].join("\n");
		expect(roundTripNotes(notes)).toBe(expected);
	});

	it("normalizes prose without fences exactly as before", () => {
		expect(roundTripNotes(["a", "", "", "", "b"].join("\n"))).toBe("a\n\nb");
		expect(roundTripNotes(["a", "", "b"].join("\n"))).toBe("a\n\nb");
	});

	it("is idempotent across repeated edits", () => {
		const notes = ["```", "", "", "kept", "```", "", "", "collapsed once"].join("\n");
		const once = roundTripNotes(notes);
		expect(roundTripNotes(once)).toBe(once);
	});

	it("scopes unterminated fences to their section so later sections normalize prose", () => {
		const notes = ["intro", "", "```", "opened", "", "", "still fenced"].join("\n");
		const summary = ["alpha", "", "", "", "beta"].join("\n");
		const content = updateStructuredSections("# Task\n\nInitial description", {
			implementationNotes: notes,
			finalSummary: summary,
		});
		expect(extractStructuredSection(content, "implementationNotes")).toBe(notes);
		expect(extractStructuredSection(content, "finalSummary")).toBe("alpha\n\nbeta");
	});

	it("preserves blank lines in a fence nested inside a list item", () => {
		const notes = ["- item", "", "    ```", "    code", "", "", "    more", "    ```", "done"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("preserves blank lines in a fence nested deeply inside nested list items", () => {
		const notes = [
			"1. outer",
			"   - inner",
			"",
			"       ```",
			"       x",
			"",
			"",
			"       y",
			"       ```",
			"after",
		].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("ignores fence-like lines inside html comments and normalizes following prose", () => {
		assertHtmlCommentHidesFences(htmlCommentCloser(""));
	});

	it("ignores fence-like lines inside html comments closed with a bang sequence", () => {
		assertHtmlCommentHidesFences(htmlCommentCloser("!"));
	});

	it("ignores fence-like lines inside html block tags and normalizes following prose", () => {
		const notes = ["<div>", "```", "</div>", "", "", "", "after"].join("\n");
		expect(roundTripNotes(notes)).toBe("<div>\n```\n</div>\n\nafter");
	});

	it("keeps sentinel-shaped examples inside a fence from becoming section boundaries", () => {
		const notes = ["```", "<!-- SECTION:DESCRIPTION:BEGIN -->", "", "", "still fenced", "```"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("keeps sentinel end examples inside a fence from becoming section boundaries", () => {
		const notes = ["```", "<!-- SECTION:DESCRIPTION:END -->", "", "", "still fenced", "```"].join("\n");
		expect(roundTripNotes(notes)).toBe(notes);
	});

	it("honors list indentation when detecting raw html blocks", () => {
		const notes = ["- item", "    <div>", "    ```", "", "", "    foo", "    </div>", "after", "", "", "more"].join(
			"\n",
		);
		expect(roundTripNotes(notes)).toBe(
			["- item", "    <div>", "    ```", "", "    foo", "    </div>", "after", "", "more"].join("\n"),
		);
	});
});

describe("markers-only sections and fenced examples (#1466)", () => {
	it("preserves fenced headings matching every managed section when editing notes", () => {
		const fenced = [
			"## Description",
			"",
			"<!-- SECTION:DESCRIPTION:BEGIN -->",
			"d",
			"<!-- SECTION:DESCRIPTION:END -->",
			"",
			"## Template",
			"",
			"```md",
			"## Description",
			"",
			"Example description",
			"",
			"## Implementation Plan",
			"",
			"Example plan",
			"",
			"## Implementation Notes",
			"",
			"Example notes",
			"",
			"## Final Summary",
			"",
			"Example summary",
			"```",
		].join("\n");

		const updated = updateStructuredSections(fenced, { description: "d", implementationNotes: "n" });
		expect(updated).toContain("```md\n## Description\n\nExample description");
		expect(updated).toContain("## Final Summary\n\nExample summary\n```");
		expect(extractStructuredSection(updated, "description")).toBe("d");
		expect(extractStructuredSection(updated, "implementationNotes")).toBe("n");
		expect(extractStructuredSection(updated, "implementationPlan")).toBeUndefined();
		expect(extractStructuredSection(updated, "finalSummary")).toBeUndefined();
	});

	it("preserves fenced sentinel markers for descriptions, checklists, and comments", () => {
		const body = [
			"## Description",
			"",
			"<!-- SECTION:DESCRIPTION:BEGIN -->",
			"real description",
			"<!-- SECTION:DESCRIPTION:END -->",
			"",
			"## Example",
			"",
			"````md",
			"```md",
			"## Description",
			"",
			"<!-- SECTION:DESCRIPTION:BEGIN -->",
			"fake description",
			"<!-- SECTION:DESCRIPTION:END -->",
			"```",
			"",
			"## Acceptance Criteria",
			"<!-- AC:BEGIN -->",
			"- [ ] #1 fake criterion",
			"<!-- AC:END -->",
			"",
			"## Comments",
			"",
			"<!-- COMMENTS:BEGIN -->",
			"---",
			"fake comment",
			"---",
			"<!-- COMMENTS:END -->",
			"````",
		].join("\n");

		const updated = updateStructuredSections(body, {
			description: "updated description",
			implementationNotes: "added notes",
		});
		expect(updated).toContain(
			"<!-- SECTION:DESCRIPTION:BEGIN -->\nupdated description\n<!-- SECTION:DESCRIPTION:END -->",
		);
		expect(updated).toContain("<!-- SECTION:DESCRIPTION:BEGIN -->\nfake description\n<!-- SECTION:DESCRIPTION:END -->");
		expect(updated).toContain("- [ ] #1 fake criterion");
		expect(updated).toContain("fake comment");
		expect(extractStructuredSection(updated, "description")).toBe("updated description");
		expect(extractStructuredSection(updated, "implementationNotes")).toBe("added notes");
	});

	it("leaves cross-section examples inside another marked section untouched on edit", () => {
		const notesExample = [
			"Example:",
			"",
			"## Description",
			"",
			"<!-- SECTION:DESCRIPTION:BEGIN -->",
			"quoted description",
			"<!-- SECTION:DESCRIPTION:END -->",
		].join("\n");
		const body = [
			"## Description",
			"",
			"<!-- SECTION:DESCRIPTION:BEGIN -->",
			"real description",
			"<!-- SECTION:DESCRIPTION:END -->",
			"",
			"## Implementation Notes",
			"",
			"<!-- SECTION:NOTES:BEGIN -->",
			notesExample,
			"<!-- SECTION:NOTES:END -->",
		].join("\n");

		const updated = updateStructuredSections(body, {
			description: "new description",
			implementationNotes: notesExample,
		});
		expect(extractStructuredSection(updated, "description")).toBe("new description");
		expect(extractStructuredSection(updated, "implementationNotes")).toBe(notesExample);
	});

	it("ignores tilde fences and respects html comments hiding fake fence openers in migration plans", () => {
		const body = [
			"<!--",
			"~~~",
			"-->",
			"",
			"## Description",
			"",
			"Real description",
			"",
			"~~~md",
			"## Implementation Notes",
			"",
			"Fenced notes example",
			"~~~",
			"",
		].join("\n");
		const plan = planUnmarkedTaskSectionMigration(body);
		expect(plan.repairableCount).toBe(1);
		expect(plan.blockedCount).toBe(0);
		expect(plan.rewrittenBody).toContain(
			"<!-- SECTION:DESCRIPTION:BEGIN -->\nReal description\n\n~~~md\n## Implementation Notes\n\nFenced notes example\n~~~\n<!-- SECTION:DESCRIPTION:END -->",
		);
	});

	it("preserves indented sub-checkboxes when migrating unmarked checklists", () => {
		const body = ["## Acceptance Criteria", "", "- [ ] Parent", "  - [ ] Child", "- [ ] Second", ""].join("\n");
		const plan = planUnmarkedTaskSectionMigration(body);
		expect(plan.repairableCount).toBe(1);
		expect(plan.blockedCount).toBe(0);
		expect(plan.rewrittenBody).toBe(
			[
				"## Acceptance Criteria",
				"<!-- AC:BEGIN -->",
				"- [ ] #1 Parent",
				"  - [ ] Child",
				"- [ ] #2 Second",
				"<!-- AC:END -->",
				"",
			].join("\n"),
		);
	});

	it("ignores custom headings matching Object.prototype properties during migration", () => {
		const body = [
			"## Constructor",
			"",
			"Custom section text",
			"",
			"## __proto__",
			"",
			"Another custom section",
			"",
		].join("\n");
		const plan = planUnmarkedTaskSectionMigration(body);
		expect(plan.findings).toEqual([]);
		expect(plan.repairableCount).toBe(0);
		expect(plan.blockedCount).toBe(0);
		expect(plan.rewrittenBody).toBeUndefined();
	});

	it("ends an unclosed list-nested code fence when the enclosing list outdents", () => {
		const body = [
			"- item",
			"  ```md",
			"  unclosed inside list",
			"",
			"## Description",
			"",
			"<!-- SECTION:DESCRIPTION:BEGIN -->",
			"Real description",
			"<!-- SECTION:DESCRIPTION:END -->",
		].join("\n");
		expect(extractStructuredSection(body, "description")).toBe("Real description");
		const updated = updateStructuredSections(body, { description: "Updated description" });
		expect(extractStructuredSection(updated, "description")).toBe("Updated description");
		expect(updated.match(/<!-- SECTION:DESCRIPTION:BEGIN -->/g)).toHaveLength(1);
	});
});
