import { describe, expect, it, spyOn } from "bun:test";
import * as markdown from "mdast-util-from-markdown";
import { updateMarkdownFile } from "../markdown/document-file.ts";
import { parseFrontmatter } from "../markdown/frontmatter.ts";
import { parseDecision, parseDocument, parseMarkdown, parseTask } from "../markdown/parser.ts";
import { serializeDecision, serializeDocument, serializeTask } from "../markdown/serializer.ts";
import { updateStructuredSections } from "../markdown/structured-sections.ts";
import type { Decision, Task } from "../types/index.ts";

describe("Markdown Parser", () => {
	it("preserves owned timestamp scalars without changing opaque YAML dates", () => {
		const value = "2026-10-19T00:00:00Z";
		const flow = `---\n{id: task-1, title: Midnight, created_date: &stamp ${value}, updated_date: *stamp, custom_timestamp: ${value}}\n---`;
		expect(parseTask(flow)).toMatchObject({ createdDate: value, updatedDate: value });
		expect(parseFrontmatter(flow).data.custom_timestamp).toBeInstanceOf(Date);
		const tagged = `---\nid: doc-1\ntitle: Midnight\ncreated_date: !!timestamp ${value}\nupdated_date: '${value}'\n---`;
		expect(parseDocument(tagged)).toMatchObject({ createdDate: value, updatedDate: value });
		expect(parseDecision(`---\nid: decision-1\ndate: ${value}\n---`).date).toBe(value);
		expect(parseTask("---\ncreated_date: 2026-10-19\n---").createdDate).toBe("2026-10-19");
	});
	it("keeps the written due day on a title edit with any YAML opening line", () => {
		for (const opening of ["---", "\uFEFF---", "---yaml", "\uFEFF---YML"]) {
			const source = `${opening}\r\nid: task-1\r\ntitle: Before\r\ndue_date: 2026-09-05T00:30:00+14:00\r\n---\r\nBody`;
			const task = parseTask(source);
			expect(task.dueDate).toBe("2026-09-05");
			const edited = serializeTask({ ...task, title: "After" }, source);
			expect(parseTask(edited).dueDate).toBe("2026-09-05");
		}
	});
	describe("parseMarkdown", () => {
		it("rejects non-YAML headers, even when their metadata is empty", () => {
			expect(() => parseMarkdown('---json\n{"title":"Example"}\n---')).toThrow(/frontmatter must use YAML/i);
			expect(() => parseMarkdown("\uFEFF---JavaScript\r\n\r\n---")).toThrow(/frontmatter must use YAML/i);
		});

		it("reads explicitly labeled YAML and leaves Markdown rules in the body", () => {
			for (const label of ["yaml", "YML"]) {
				expect(parseMarkdown(`\uFEFF---${label}\r\ntitle: Example\r\n---\r\nBody`)).toEqual({
					frontmatter: { title: "Example" },
					content: "Body",
				});
			}
			expect(parseMarkdown("----\nBody")).toEqual({ frontmatter: {}, content: "----\nBody" });
		});

		it("should parse frontmatter and content", () => {
			const content = `---
title: "Test Task"
status: "To Do"
labels: ["bug", "urgent"]
---

This is the task description.

## Acceptance Criteria

- [ ] First criterion
- [ ] Second criterion`;

			const result = parseMarkdown(content);

			expect(result.frontmatter.title).toBe("Test Task");
			expect(result.frontmatter.status).toBe("To Do");
			expect(result.frontmatter.labels).toEqual(["bug", "urgent"]);
			expect(result.content).toContain("This is the task description");
		});

		it("should handle content without frontmatter", () => {
			const content = "Just some markdown content";
			const result = parseMarkdown(content);

			expect(result.frontmatter).toEqual({});
			expect(result.content).toBe("Just some markdown content");
		});

		it("should handle empty content", () => {
			const content = "";
			const result = parseMarkdown(content);

			expect(result.frontmatter).toEqual({});
			expect(result.content).toBe("");
		});
	});

	describe("parseTask", () => {
		it("should parse a complete task", () => {
			const content = `---
id: task-1
title: "Fix login bug"
status: "In Progress"
assignee: "@developer"
reporter: "@manager"
created_date: "2025-06-03"
labels: ["bug", "frontend"]
milestone: "v1.0"
dependencies: ["task-0"]
modified_files: ["src/auth/login.ts", "src/web/LoginForm.tsx"]
parent_task_id: "task-parent"
subtasks: ["task-1.1", "task-1.2"]
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the login bug that prevents users from signing in.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Login form validates correctly
- [ ] #2 Error messages are displayed properly
<!-- AC:END -->`;

			const task = parseTask(content);

			expect(task.id).toBe("task-1");
			expect(task.title).toBe("Fix login bug");
			expect(task.status).toBe("In Progress");
			expect(task.assignee).toEqual(["@developer"]);
			expect(task.reporter).toBe("@manager");
			expect(task.createdDate).toBe("2025-06-03");
			expect(task.labels).toEqual(["bug", "frontend"]);
			expect(task.milestone).toBe("v1.0");
			expect(task.dependencies).toEqual(["task-0"]);
			expect(task.modifiedFiles).toEqual(["src/auth/login.ts", "src/web/LoginForm.tsx"]);
			expect(task.parentTaskId).toBe("task-parent");
			expect(task.subtasks).toEqual(["task-1.1", "task-1.2"]);
			expect(task.acceptanceCriteriaItems?.map((item) => item.text)).toEqual([
				"Login form validates correctly",
				"Error messages are displayed properly",
			]);
		});

		it("should parse a task with minimal fields", () => {
			const content = `---
id: task-2
title: "Simple task"
---

Just a basic task.`;

			const task = parseTask(content);

			expect(task.id).toBe("task-2");
			expect(task.title).toBe("Simple task");
			expect(task.status).toBe("");
			expect(task.assignee).toEqual([]);
			expect(task.reporter).toBeUndefined();
			expect(task.labels).toEqual([]);
			expect(task.dependencies).toEqual([]);
			expect(task.acceptanceCriteriaItems).toEqual([]);
			expect(task.parentTaskId).toBeUndefined();
			expect(task.subtasks).toBeUndefined();
		});

		it("keeps empty body fields independent and includes trailing whitespace in the file revision", () => {
			const header = "---\nid: task-2\ntitle: Simple task\n---";
			const task = parseTask(header);
			const padded = parseTask(`${header}\r\n \t\r\n`);

			expect(task).toMatchObject({
				rawContent: "",
				description: "",
				acceptanceCriteriaItems: [],
				definitionOfDoneItems: [],
				comments: [],
			});
			expect(task).not.toHaveProperty("questions");
			expect(padded.fileRevision).not.toBe(task.fileRevision);
			expect(padded).toStrictEqual({ ...task, fileRevision: padded.fileRevision });
			expect(padded.acceptanceCriteriaItems).not.toBe(task.acceptanceCriteriaItems);
			expect(padded.definitionOfDoneItems).not.toBe(task.definitionOfDoneItems);
			expect(padded.comments).not.toBe(task.comments);
		});

		it("should parse unquoted created_date", () => {
			const content = `---
id: task-5
title: "Unquoted"
created_date: 2025-06-08
---`;

			const task = parseTask(content);

			expect(task.createdDate).toBe("2025-06-08");
		});

		it("leaves ambiguous two-digit year dates untouched instead of guessing a century", () => {
			const content = `---
id: task-6
title: "Short"
created_date: 08-06-25
---`;

			const task = parseTask(content);

			expect(task.createdDate).toBe("08-06-25");
		});

		it("should preserve frontmatter when title contains dollar-sign digit sequences", () => {
			const content = `---
id: task-112.11
title: 'Build ~$15,000 System (Magnepan 1.7x)'
status: To Do
assignee: []
created_date: "2026-02-10 18:24"
labels:
  - TLR
dependencies: []
priority: high
---

Task body.`;

			const task = parseTask(content);

			expect(task.id).toBe("task-112.11");
			expect(task.title).toBe("Build ~$15,000 System (Magnepan 1.7x)");
			expect(task.status).toBe("To Do");
			expect(task.createdDate).toBe("2026-02-10 18:24");
			expect(task.labels).toEqual(["TLR"]);
			expect(task.priority).toBe("high");
		});

		it("should extract acceptance criteria with checked items", () => {
			const content = `---
id: task-4
title: "Test with mixed criteria"
---

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Todo item
- [x] #2 Done item
- [ ] #3 Another todo
<!-- AC:END -->`;

			const task = parseTask(content);

			expect(task.acceptanceCriteriaItems?.map((item) => item.text)).toEqual([
				"Todo item",
				"Done item",
				"Another todo",
			]);
		});

		it("leaves unmarked task headings out of managed sections", () => {
			const content = `---
id: task-unmarked
title: "Unmarked headings"
---

## Description

Unmarked description text.

## Acceptance Criteria

- [ ] Unmarked criterion`;

			const task = parseTask(content);

			expect(task.description).toBe("");
			expect(task.acceptanceCriteriaItems).toEqual([]);
			expect(task.rawContent).toContain("## Description");
			expect(task.rawContent).toContain("- [ ] Unmarked criterion");
		});

		it("should parse unquoted assignee names starting with @", () => {
			const content = `---
id: task-5
title: "Assignee Test"
assignee: @MrLesk
---

Test task.`;

			const task = parseTask(content);

			expect(task.assignee).toEqual(["@MrLesk"]);
		});

		it("should parse unquoted reporter names starting with @", () => {
			const content = `---
id: task-6
title: "Reporter Test"
assignee: []
reporter: @MrLesk
created_date: 2025-06-08
---

Test task with reporter.`;

			const task = parseTask(content);

			expect(task.reporter).toBe("@MrLesk");
		});

		it("should parse inline assignee lists with unquoted @ handles", () => {
			const content = `---
id: task-7
title: "Inline Assignees"
assignee: [@alice, "@bob"]
status: To Do
created_date: 2025-06-08
---

Test task with inline list.`;

			const task = parseTask(content);

			expect(task.assignee).toEqual(["@alice", "@bob"]);
		});

		it("should escape backslashes in inline @ lists", () => {
			const content = `---
id: task-8
title: "Backslash Inline Assignees"
assignee: [@domain\\\\user]
status: To Do
created_date: 2025-06-08
---

Test task with inline list containing backslash.`;

			const task = parseTask(content);

			expect(task.assignee).toEqual(["@domain\\\\user"]);
		});
	});

	describe("parseDecision", () => {
		it("should parse a decision log", () => {
			const content = `---
id: decision-1
title: "Use TypeScript for backend"
date: "2025-06-03"
status: "accepted"
---

## Context

We need to choose a language for the backend.

## Decision

We will use TypeScript for better type safety.

## Consequences

Better development experience but steeper learning curve.`;

			const decision = parseDecision(content);

			expect(decision.id).toBe("decision-1");
			expect(decision.title).toBe("Use TypeScript for backend");
			expect(decision.status).toBe("accepted");
			expect(decision.context).toBe("We need to choose a language for the backend.");
			expect(decision.decision).toBe("We will use TypeScript for better type safety.");
			expect(decision.consequences).toBe("Better development experience but steeper learning curve.");
		});

		it("should parse decision log with alternatives", () => {
			const content = `---
id: decision-2
title: "Choose database"
date: "2025-06-03"
status: "proposed"
---

## Context

Need a database solution.

## Decision

Use PostgreSQL.

## Consequences

Good performance and reliability.

## Alternatives

Considered MongoDB and MySQL.`;

			const decision = parseDecision(content);

			expect(decision.alternatives).toBe("Considered MongoDB and MySQL.");
		});

		it("should handle missing sections", () => {
			const content = `---
id: decision-3
title: "Minimal decision"
date: "2025-06-03"
status: "proposed"
---

## Context

Some context.`;

			const decision = parseDecision(content);

			expect(decision.context).toBe("Some context.");
			expect(decision.decision).toBe("");
			expect(decision.consequences).toBe("");
			expect(decision.alternatives).toBeUndefined();
		});
	});

	describe("parseDocument", () => {
		it("should parse and serialize a document with labels and omit empty labels", () => {
			const content = `---
id: doc-1
title: "API Guide"
created_date: 2025-06-07
labels: [api, guide]
---

Document body.`;

			const doc = parseDocument(content);

			expect(doc.id).toBe("doc-1");
			expect(doc.title).toBe("API Guide");
			expect(doc.createdDate).toBe("2025-06-07");
			expect(doc.labels).toEqual(["api", "guide"]);
			expect(doc.rawContent).toBe("Document body.");

			const serialized = serializeDocument({ ...doc, labels: [] });
			const reparsed = parseMarkdown(serialized);
			expect(reparsed.frontmatter).not.toHaveProperty("labels");
			expect(reparsed.frontmatter).not.toHaveProperty("type");
		});
	});
});

describe("Markdown file titles", () => {
	it("keeps the full body without parsing it to read a leading title", () => {
		const parse = spyOn(markdown, "fromMarkdown");
		try {
			const body = "\r\n   # *API* &amp; `CLI` ###\r\n\r\nBody for display\r\n";
			expect(parseDocument(body, "guide.md")).toMatchObject({ title: "API & CLI", rawContent: body });
			expect(parse.mock.calls.some(([input]) => input.toString().includes("Body for display"))).toBe(false);
		} finally {
			parse.mockRestore();
		}
	});

	it.each([
		["---\ntitle: Preferred\n---\n# Body title", "Preferred"],
		["---\nid: doc-1\n---\n# *Managed* title\n\nBody", "Managed title"],
		["# Read [this][id]\n\n[id]: ./here.md", "Read this"],
		["~~~\n# Example\n~~~\n\nReal name\n=========", "Real name"],
		["    # Indented code\n\n## Subtitle", "Notes"],
	])("uses the first level-one heading when no title is set in %s", (source, title) => {
		expect(parseDocument(source, "guides/Notes.md").title).toBe(title);
	});

	it("preserves a pasted body with a different front matter language as literal Markdown", () => {
		const body = "---toml\ntitle = 'Excerpt'\n---\nBody";
		expect(parseDocument(updateMarkdownFile("old", "Notes", { content: body }), "notes.md").rawContent).toBe(body);
	});

	it("reports an invalid YAML field instead of treating its block as Markdown", () => {
		expect(() => parseDocument("---\nowner: [unfinished\n---\nBody", "notes.md")).toThrow();
	});

	it("edits a title inside a flow mapping without changing neighboring fields or comments", () => {
		const before = "\uFEFF--- yaml\r\n# header\r\n{owner: 'Team A', \"title\" : ";
		const after = ", tags: [ a, b ]} # keep this\r\n---\r\n\r\nBody.  \r\n";
		const source = `${before}Old${after}`;
		const saved = updateMarkdownFile(source, "Old", { title: "false" });
		expect(parseFrontmatter(saved).data.title).toBe("false");
		expect(saved.startsWith(before)).toBe(true);
		expect(saved.endsWith(after)).toBe(true);
	});

	it("adds a title to comment-only metadata without erasing the comments", () => {
		const source = "---\r\n# team notes\r\n\r\n---\r\nBody";
		const saved = updateMarkdownFile(source, "Old", { title: "Team notes" });
		expect(parseDocument(saved, "notes.md").title).toBe("Team notes");
		expect(saved.replace(/^title:[^\r\n]*\r\n/m, "")).toBe(source);
	});

	it("refuses to change the meaning of another field that refers to the title", () => {
		const source = "---\ntitle: &name Old\nowner: *name\n---\nBody";
		expect(() => updateMarkdownFile(source, "Old", { title: "New" })).toThrow(/reference/);
	});
});

describe("malformed frontmatter", () => {
	// gray-matter caches the file object before parsing, so an uncached second parse used to
	// return empty frontmatter and make an unparseable file look like one with no id.
	it("fails on every parse, not just the first", () => {
		const malformed = "---\nid: doc-2\ntitle: [unterminated\n---\n\nBody\n";

		for (const parse of [parseDocument, parseDecision, parseTask, parseMarkdown]) {
			expect(() => parse(malformed)).toThrow();
		}
	});
});

describe("frontmatter parse cache", () => {
	// gray-matter hands the same data object to every caller that parses identical content, so a
	// caller mutating its own result used to change what later parses of that content returned.
	const content = "---\nid: task-608\ntitle: Cache probe\nlabels: [cache]\n---\n\nBody text\n";

	it("parses a task correctly after an earlier parse of the same content was mutated", () => {
		const parsed = parseMarkdown(content);
		parsed.frontmatter.title = "mutated title";
		parsed.frontmatter.status = "Done";
		delete parsed.frontmatter.id;

		const task = parseTask(content);
		expect(task.id).toBe("task-608");
		expect(task.title).toBe("Cache probe");
		expect(task.status).toBe("");
		expect(task.labels).toEqual(["cache"]);
	});
});

describe("Markdown Serializer", () => {
	it("rejects non-YAML metadata when preserving an existing document header", () => {
		const document = parseDocument("---\nid: doc-1\ntitle: Example\n---\nBody");
		const original = '---json\n{"id":"doc-1","custom":true}\n---\nBody';
		expect(() => serializeDocument(document, original)).toThrow(/frontmatter must use YAML/i);
	});

	it("preserves an explicitly labeled YAML header when editing a decision", () => {
		const source =
			"\uFEFF---YML\r\nid: decision-1\r\ntitle: Example\r\nstatus: proposed\r\ncustom: keep\r\n---\r\nBody";
		const saved = serializeDecision({ ...parseDecision(source), status: "accepted" }, source);
		expect(saved).toBe(source.replace("status: proposed", "status: accepted"));
	});

	it("preserves header-like text supplied as a new decision body", () => {
		const decision = parseDecision("---\nid: decision-1\ntitle: Example\n---\nBody");
		const body = '---json\n{"example":true}\n---\nBody';
		const saved = parseMarkdown(serializeDecision({ ...decision, rawContent: body }));
		expect(saved.content).toStartWith(`${body}\n\n`);
		expect(saved.frontmatter).not.toHaveProperty("example");
	});

	describe("serializeTask", () => {
		it("should serialize a task correctly", () => {
			const task: Task = {
				id: "task-1",
				title: "Test Task",
				status: "To Do",
				assignee: ["@developer"],
				reporter: "@manager",
				createdDate: "2025-06-03",
				labels: ["bug", "frontend"],
				milestone: "v1.0",
				dependencies: ["task-0"],
				modifiedFiles: ["src/auth/login.ts", "src/web/LoginForm.tsx"],
				description: "This is a test task description.",
			};

			const result = serializeTask(task);

			expect(result).toContain("id: task-1");
			expect(result).toContain("title: Test Task");
			expect(result).toContain("status: To Do");
			expect(result).toContain("created_date: '2025-06-03'");
			expect(result).toContain("labels:");
			expect(result).toContain("- bug");
			expect(result).toContain("- frontend");
			expect(result).toContain("modified_files:");
			expect(result).toContain("- src/auth/login.ts");
			expect(result).toContain("- src/web/LoginForm.tsx");
			expect(result).toContain("## Description");
			expect(result).toContain("This is a test task description.");
		});

		it("should serialize task with subtasks", () => {
			const task: Task = {
				id: "task-parent",
				title: "Parent Task",
				status: "In Progress",
				assignee: [],
				createdDate: "2025-06-03",
				labels: [],
				dependencies: [],
				description: "A parent task with subtasks.",
				subtasks: ["task-parent.1", "task-parent.2"],
			};

			const result = serializeTask(task);

			expect(result).toContain("subtasks:");
			expect(result).toContain("- task-parent.1");
			expect(result).toContain("- task-parent.2");
		});

		it("should serialize task with parent", () => {
			const task: Task = {
				id: "task-1.1",
				title: "Subtask",
				status: "To Do",
				assignee: [],
				createdDate: "2025-06-03",
				labels: [],
				dependencies: [],
				description: "A subtask.",
				parentTaskId: "task-1",
			};

			const result = serializeTask(task);

			expect(result).toContain("parent_task_id: task-1");
		});

		it("should serialize minimal task", () => {
			const task: Task = {
				id: "task-minimal",
				title: "Minimal Task",
				status: "Draft",
				assignee: [],
				createdDate: "2025-06-03",
				labels: [],
				dependencies: [],
				description: "Minimal task.",
			};

			const result = serializeTask(task);

			expect(result).toContain("id: task-minimal");
			expect(result).toContain("title: Minimal Task");
			expect(result).toContain("assignee: []");
			expect(result).not.toContain("reporter:");
			expect(result).not.toContain("updated_date:");
		});

		it("removes acceptance criteria section when list becomes empty", () => {
			const task: Task = {
				id: "task-clean",
				title: "Cleanup Task",
				status: "To Do",
				assignee: [],
				createdDate: "2025-06-10",
				labels: [],
				dependencies: [],
				description: "Some details",
				acceptanceCriteriaItems: [],
			};

			const result = serializeTask(task);

			expect(result).not.toContain("## Acceptance Criteria");
			expect(result).not.toContain("<!-- AC:BEGIN -->");
			expect(result).toContain("## Description");
			expect(result).toContain("Some details");
		});

		it("removes an empty marked acceptance criteria section without disturbing surrounding sections", () => {
			const rawContent = [
				"## Description",
				"",
				"<!-- SECTION:DESCRIPTION:BEGIN -->",
				"Some details",
				"<!-- SECTION:DESCRIPTION:END -->",
				"",
				"## Acceptance Criteria",
				"<!-- AC:BEGIN -->",
				"<!-- AC:END -->",
				"",
				"## Implementation Plan",
				"",
				"<!-- SECTION:PLAN:BEGIN -->",
				"Implement carefully",
				"<!-- SECTION:PLAN:END -->",
				"",
				"## Custom Details",
				"",
				"Keep this exactly.",
			].join("\n");
			const task: Task = {
				id: "task-empty-ac",
				title: "Empty Acceptance Criteria",
				status: "To Do",
				assignee: [],
				createdDate: "2026-07-12",
				labels: [],
				dependencies: [],
				description: "Some details",
				acceptanceCriteriaItems: [],
				implementationPlan: "Implement carefully",
				rawContent,
			};

			const result = serializeTask(task);

			expect(result).not.toContain("## Acceptance Criteria");
			expect(result).not.toContain("<!-- AC:BEGIN -->");
			expect(result).toContain("<!-- SECTION:DESCRIPTION:END -->\n\n## Implementation Plan");
			expect(result).toContain("## Custom Details\n\nKeep this exactly.");
			expect(result).not.toMatch(/\n{3,}/);
		});

		it("removes an empty marked definition of done section without disturbing surrounding sections", () => {
			const rawContent = [
				"## Description",
				"",
				"<!-- SECTION:DESCRIPTION:BEGIN -->",
				"Some details",
				"<!-- SECTION:DESCRIPTION:END -->",
				"",
				"## Acceptance Criteria",
				"<!-- AC:BEGIN -->",
				"- [ ] #1 Existing criterion",
				"<!-- AC:END -->",
				"",
				"## Definition of Done",
				"<!-- DOD:BEGIN -->",
				"<!-- DOD:END -->",
				"",
				"## Implementation Plan",
				"",
				"<!-- SECTION:PLAN:BEGIN -->",
				"Implement carefully",
				"<!-- SECTION:PLAN:END -->",
				"",
				"## Custom Details",
				"",
				"Keep this exactly.",
			].join("\n");
			const task: Task = {
				id: "task-empty-dod",
				title: "Empty Definition of Done",
				status: "To Do",
				assignee: [],
				createdDate: "2026-07-12",
				labels: [],
				dependencies: [],
				description: "Some details",
				acceptanceCriteriaItems: [{ index: 1, text: "Existing criterion", checked: false }],
				definitionOfDoneItems: [],
				implementationPlan: "Implement carefully",
				rawContent,
			};

			const result = serializeTask(task);

			expect(result).not.toContain("## Definition of Done");
			expect(result).not.toContain("<!-- DOD:BEGIN -->");
			expect(result).toContain("<!-- AC:END -->\n\n## Implementation Plan");
			expect(result).toContain("## Custom Details\n\nKeep this exactly.");
			expect(result).not.toMatch(/\n{3,}/);
		});

		it("keeps all structured sections in canonical order when the plan changes", () => {
			const rawContent = [
				"## Description",
				"",
				"<!-- SECTION:DESCRIPTION:BEGIN -->",
				"Details",
				"<!-- SECTION:DESCRIPTION:END -->",
				"",
				"## Acceptance Criteria",
				"<!-- AC:BEGIN -->",
				"- [ ] #1 Accepted",
				"<!-- AC:END -->",
				"",
				"## Definition of Done",
				"<!-- DOD:BEGIN -->",
				"- [ ] #1 Verified",
				"<!-- DOD:END -->",
				"",
				"## Implementation Plan",
				"",
				"<!-- SECTION:PLAN:BEGIN -->",
				"Old plan",
				"<!-- SECTION:PLAN:END -->",
				"",
				"## Implementation Notes",
				"",
				"<!-- SECTION:NOTES:BEGIN -->",
				"Notes",
				"<!-- SECTION:NOTES:END -->",
				"",
				"## Comments",
				"",
				"<!-- COMMENTS:BEGIN -->",
				"created: 2026-07-12 12:00",
				"---",
				"Comment",
				"---",
				"<!-- COMMENTS:END -->",
				"",
				"## Final Summary",
				"",
				"<!-- SECTION:FINAL_SUMMARY:BEGIN -->",
				"Summary",
				"<!-- SECTION:FINAL_SUMMARY:END -->",
			].join("\n");
			const task: Task = {
				id: "task-plan-order",
				title: "Plan Order",
				status: "In Progress",
				assignee: [],
				createdDate: "2026-07-12",
				labels: [],
				dependencies: [],
				description: "Details",
				acceptanceCriteriaItems: [{ index: 1, text: "Accepted", checked: false }],
				definitionOfDoneItems: [{ index: 1, text: "Verified", checked: false }],
				implementationPlan: "New plan",
				implementationNotes: "Notes",
				finalSummary: "Summary",
				rawContent,
			};

			const result = serializeTask(task);
			const headings = [
				"## Description",
				"## Acceptance Criteria",
				"## Definition of Done",
				"## Implementation Plan",
				"## Implementation Notes",
				"## Comments",
				"## Final Summary",
			].map((heading) => result.indexOf(heading));

			expect(headings).toEqual([...headings].sort((left, right) => left - right));
			expect(result).toContain("New plan");
			expect(result).not.toContain("Old plan");
			expect(result).not.toMatch(/\n{3,}/);
		});

		it("uses Definition of Done in structured-section fallback ordering without changing no-DoD ordering", () => {
			const acceptanceCriteria = [
				"## Acceptance Criteria",
				"<!-- AC:BEGIN -->",
				"- [ ] #1 Accepted",
				"<!-- AC:END -->",
			].join("\n");
			const definitionOfDone = [
				"## Definition of Done",
				"<!-- DOD:BEGIN -->",
				"- [ ] #1 Verified",
				"<!-- DOD:END -->",
			].join("\n");
			const comments = [
				"## Comments",
				"",
				"<!-- COMMENTS:BEGIN -->",
				"created: 2026-07-12 12:00",
				"---",
				"Comment",
				"---",
				"<!-- COMMENTS:END -->",
			].join("\n");
			const withDod = updateStructuredSections(`${acceptanceCriteria}\n\n${definitionOfDone}\n\n${comments}`, {
				implementationNotes: "Notes",
				finalSummary: "Summary",
			});
			const withDodHeadings = [
				"## Acceptance Criteria",
				"## Definition of Done",
				"## Implementation Notes",
				"## Comments",
				"## Final Summary",
			].map((heading) => withDod.indexOf(heading));
			expect(withDodHeadings).toEqual([...withDodHeadings].sort((left, right) => left - right));

			const finalAfterDod = updateStructuredSections(`${acceptanceCriteria}\n\n${definitionOfDone}`, {
				finalSummary: "Summary",
			});
			expect(finalAfterDod.indexOf("## Final Summary")).toBeGreaterThan(finalAfterDod.indexOf("## Definition of Done"));

			const withoutDod = updateStructuredSections(`${acceptanceCriteria}\n\n${comments}`, {
				implementationNotes: "Notes",
				finalSummary: "Summary",
			});
			const withoutDodHeadings = [
				"## Acceptance Criteria",
				"## Implementation Notes",
				"## Comments",
				"## Final Summary",
			].map((heading) => withoutDod.indexOf(heading));
			expect(withoutDodHeadings).toEqual([...withoutDodHeadings].sort((left, right) => left - right));
			expect(withoutDod).not.toContain("## Definition of Done");
		});

		it("serializes acceptance criteria when structured items exist", () => {
			const task: Task = {
				id: "task-freeform",
				title: "Legacy Criteria Task",
				status: "To Do",
				assignee: [],
				createdDate: "2025-06-11",
				labels: [],
				dependencies: [],
				description: "Some details",
				acceptanceCriteriaItems: [{ index: 1, text: "Criterion A", checked: false }],
			};

			const result = serializeTask(task);

			expect(result).toContain("## Acceptance Criteria");
			expect(result).toContain("- [ ] #1 Criterion A");
		});
	});

	describe("serializeDecision", () => {
		it("should serialize a decision log correctly", () => {
			const decision: Decision = {
				id: "decision-1",
				title: "Use TypeScript",
				date: "2025-06-03",
				status: "accepted",
				context: "We need type safety",
				decision: "Use TypeScript",
				consequences: "Better DX",
				rawContent: "",
			};

			const result = serializeDecision(decision);

			expect(result).toContain("id: decision-1");
			expect(result).toContain("## Context");
			expect(result).toContain("We need type safety");
			expect(result).toContain("## Decision");
			expect(result).toContain("Use TypeScript");
		});

		it("should serialize decision log with alternatives", () => {
			const decision: Decision = {
				id: "decision-2",
				title: "Database Choice",
				date: "2025-06-03",
				status: "accepted",
				context: "Need database",
				decision: "PostgreSQL",
				consequences: "Good performance",
				alternatives: "Considered MongoDB",
				rawContent: "",
			};

			const result = serializeDecision(decision);

			expect(result).toContain("## Alternatives");
			expect(result).toContain("Considered MongoDB");
		});
	});
});
