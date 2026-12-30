import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { Task } from "../types/index.ts";
import { findMarkdownCheckboxes } from "../markdown/task-list.ts";
import MermaidMarkdown from "../web/components/MermaidMarkdown.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { TaskIdIndexProvider } from "../web/contexts/TaskIdIndexContext.tsx";

afterEach(() => {
	delete (globalThis as { window?: Window & typeof globalThis }).window;
	delete (globalThis as { document?: Document }).document;
	delete (globalThis as { navigator?: Navigator }).navigator;
});

const taskFixtures = (...ids: string[]): Task[] =>
	ids.map((id) => ({
		id,
		title: `Task ${id}`,
		status: "To Do",
		assignee: [],
		createdDate: "2026-07-24",
		labels: [],
		dependencies: [],
	}));

const knownTasks = taskFixtures("TASK-358.8", "BACK-123", "TASK-100", "TASK-200", "TASK-123", "BACK-1", "TASK-PREFIXED");

// Rendered on the List, so an auto-linked task ID is a task link to the List's task route.
function renderMarkdown(source: string, tasks: Task[] = knownTasks): string {
	return renderToString(
		<MemoryRouter initialEntries={["/tasks"]}>
			<TaskIdIndexProvider tasks={tasks}>
				<MermaidMarkdown source={source} />
			</TaskIdIndexProvider>
		</MemoryRouter>,
	);
}

function taskLinks(html: string): string[] {
	const rendered = new JSDOM(html).window.document;
	return Array.from(rendered.querySelectorAll('a[href^="/tasks/"]')).map((link) => link.getAttribute("href") ?? "");
}

/** The preview parsed into a DOM, so assertions read what the browser shows rather than the markup. */
function renderDocument(source: string): Document {
	return new JSDOM(renderMarkdown(source)).window.document;
}

function textOf(rendered: Document, selector: string): string[] {
	return Array.from(rendered.querySelectorAll(selector), (element) => element.textContent ?? "");
}

describe("MermaidMarkdown", () => {
	it("keeps Markdown anchor IDs when the leading heading repeats the visible record title", () => {
		const source = "# Service **guide**\n\n[Back to title](#service-guide)\n\n# Service guide";
		const preview = (title: string) => new JSDOM(renderToString(
			<MemoryRouter><MermaidMarkdown source={source} omitLeadingTitle={title} /></MemoryRouter>,
		)).window.document;
		const duplicateTitle = preview("Service guide");
		expect(duplicateTitle.querySelectorAll("h1")).toHaveLength(1);
		expect(duplicateTitle.getElementById("service-guide")?.tagName).toBe("SPAN");
		expect(duplicateTitle.getElementById("service-guide-1")?.tagName).toBe("H1");
		expect(preview("Other title").getElementById("service-guide")?.tagName).toBe("H1");
	});

	it("opens Markdown attachments and record links in the project that owns the Markdown", () => {
		const source = "![Screenshot](assets/image.png) [Report](/assets/report.pdf) [Plan](/documentation/doc-1)";
		const html = renderToString(
			<MemoryRouter>
				<BrowserAccessProvider projectId="docs">
					<MermaidMarkdown source={source} />
				</BrowserAccessProvider>
			</MemoryRouter>,
		);
		const page = new JSDOM(html).window.document;
		expect(page.querySelector("img")?.getAttribute("src")).toBe("/projects/docs/assets/image.png");
		expect(Array.from(page.querySelectorAll("p a"), link => link.getAttribute("href"))).toEqual([
			"/projects/docs/assets/report.pdf",
			"/projects/docs/documentation/doc-1",
		]);
	});

	it("renders angle-bracket type strings without throwing", () => {
		const source =
			"Implemented contracts: getDishesByMenu(String menuId) -> Result<List<MenuItem>>";

		expect(() => renderToString(<MemoryRouter><MermaidMarkdown source={source} /></MemoryRouter>)).not.toThrow();

		const html = renderToString(<MemoryRouter><MermaidMarkdown source={source} /></MemoryRouter>);
		expect(html).toContain("Result&lt;List&lt;MenuItem&gt;&gt;");
	});

	it("keeps markdown rendering functional for normal content", () => {
		const source = "## Heading\n\nRegular **markdown** content.";
		const html = renderToString(<MemoryRouter><MermaidMarkdown source={source} /></MemoryRouter>);

		expect(html).toContain("Heading");
		expect(html).toContain("<strong>markdown</strong>");
	});

	it("hides prose comments before rendering Markdown and linking tasks", () => {
		const page = renderDocument([
			"Before",
			"<!-- Review **this** for TASK-100\n\n[Details](/draft) -->",
			"See <!-- TASK-200 -->BACK-123.<!-- remove me --!>",
		].join("\n\n"));

		expect(textOf(page, "p")).toEqual(["Before", "See BACK-123."]);
		expect(textOf(page, "a")).toEqual(["BACK-123"]);
	});

	it("keeps comment examples in code and shows an unfinished comment as text", () => {
		const page = renderDocument([
			"<!-- still editing",
			"Inline `<!-- example -->`",
			"```md\n<!-- fenced -->\n```",
			"    <!-- indented -->",
		].join("\n\n"));

		expect(textOf(page, "code")).toEqual(["<!-- example -->", "<!-- fenced -->\n", "<!-- indented -->\n"]);
		expect(textOf(page, "p")).toEqual(["<!-- still editing", "Inline <!-- example -->"]);
	});

	it("shows angle brackets inside inline code as written", () => {
		const rendered = renderDocument("Inline `<repo>`, `</repo>` and `&lt;mode&gt;`.");

		expect(textOf(rendered, "code")).toEqual(["<repo>", "</repo>", "&lt;mode&gt;"]);
	});

	it("shows angle brackets inside fenced code blocks as written", () => {
		const rendered = renderDocument('```\n<mode>\n<repo>\n```\n\n```html\n<div class="x">hi</div>\n```');

		expect(textOf(rendered, "pre code")).toEqual(["<mode>\n<repo>\n", '<div class="x">hi</div>\n']);
	});

	it("shows angle brackets in prose as written and keeps the Markdown around them", () => {
		const rendered = renderDocument("<title> is **required**; use <repo>name</repo> when a < b and c > d.");

		expect(textOf(rendered, "p")).toEqual(["<title> is required; use <repo>name</repo> when a < b and c > d."]);
		expect(textOf(rendered, "p strong")).toEqual(["required"]);
	});

	it("renders URI and email autolinks as links", () => {
		const rendered = renderDocument("Links: <https://example.com>, <ftp://example.com/file> and <user@example.com>");
		const hrefs = Array.from(rendered.querySelectorAll("p a"), (link) => link.getAttribute("href"));

		expect(hrefs).toEqual(["https://example.com", "ftp://example.com/file", "mailto:user@example.com"]);
	});

	it("shows HTML in Markdown as inert text instead of rendering it", () => {
		const unsafeHtml = [
			"<script>alert(1)</script>",
			'<img src="x" onerror="alert(1)">',
			'<a href="javascript:alert(1)">link</a>',
			'<iframe srcdoc="<script>alert(1)</script>"></iframe>',
			'<div onclick="alert(1)">\nclick\n</div>',
			"Inline <img src=x onerror=alert(1)> in a sentence.",
		];
		const rendered = renderDocument(unsafeHtml.join("\n\n"));
		const elements = Array.from(rendered.body.querySelectorAll("*"));
		const eventHandlers = elements.flatMap((element) => element.getAttributeNames()).filter((name) => name.startsWith("on"));

		// Each snippet is one paragraph of text, and nothing but the preview's wrappers and paragraphs exists.
		expect(textOf(rendered, "p")).toEqual(unsafeHtml);
		expect(new Set(elements.map((element) => element.localName))).toEqual(new Set(["div", "p"]));
		expect(eventHandlers).toEqual([]);
	});

	it("keeps hash-only markdown links on the current route when a base href is present", () => {
		const dom = new JSDOM("<!doctype html><html><head><base href='/'></head><body></body></html>", {
			url: "http://localhost/tasks/BACK-426?view=detail",
		});
		globalThis.window = dom.window as unknown as Window & typeof globalThis;
		globalThis.document = dom.window.document as Document;
		globalThis.navigator = dom.window.navigator as Navigator;

		const source = "# First Heading\n\n[First](#first-heading) [Second](#second-heading)\n\n## Second Heading";
		const html = renderToString(<MemoryRouter><MermaidMarkdown source={source} /></MemoryRouter>);
		const renderedDocument = new JSDOM(html).window.document;
		const links = Array.from(renderedDocument.querySelectorAll("p a")).map((link) => link.getAttribute("href"));

		expect(renderedDocument.querySelector("#first-heading")).toBeTruthy();
		expect(renderedDocument.querySelector("#second-heading")).toBeTruthy();
		expect(links).toEqual([
			"/tasks/BACK-426?view=detail#first-heading",
			"/tasks/BACK-426?view=detail#second-heading",
		]);
	});

	it("automatically links task IDs to their task route", () => {
		const html = renderMarkdown("Related task: TASK-358.8 and BACK-123.");

		expect(taskLinks(html)).toEqual(["/tasks/TASK-358.8/task-task-3588", "/tasks/BACK-123/task-back-123"]);
	});

	it("hides paired wiki brackets only for a recognized mention in prose", () => {
		const source = "See [[AUTH-1]] and [[AUTH-2]]. Keep [[AUTH-3]], [AUTH-1], `[[AUTH-2]]` and [example](/docs).";
		const html = renderMarkdown(source, taskFixtures("AUTH-1", "AUTH-2"));
		const page = new JSDOM(html).window.document;
		expect(page.querySelector("p")?.textContent).toBe("See AUTH-1 and AUTH-2. Keep [[AUTH-3]], [AUTH-1], [[AUTH-2]] and example.");
		expect(taskLinks(html)).toEqual(["/tasks/AUTH-1/task-auth-1", "/tasks/AUTH-2/task-auth-2", "/tasks/AUTH-1/task-auth-1"]);
	});

	it("links task IDs written in lower case to their canonical task", () => {
		const html = renderMarkdown("See back-123 for context.");

		expect(taskLinks(html)).toEqual(["/tasks/BACK-123/task-back-123"]);
	});

	it("does not auto-link task IDs inside code backticks or existing links", () => {
		const html = renderMarkdown("Code `TASK-100` and link [TASK-200](/tasks/TASK-200?view=detail)");

		expect(html).toContain("<code>TASK-100</code>");
		expect(taskLinks(html)).toEqual(["/tasks/TASK-200?view=detail"]);
	});

	it("does not auto-link task IDs inside fenced code blocks", () => {
		const html = renderMarkdown("Run this:\n\n```bash\nbacklog task view TASK-100\n```\n\nThen open BACK-123.");

		expect(taskLinks(html)).toEqual(["/tasks/BACK-123/task-back-123"]);
	});

	it("does not auto-link tokens that only look like task IDs", () => {
		const html = renderMarkdown("Encoding UTF-8, dates in ISO-8601, release v1.2.3, file BACK-1.md.");

		expect(taskLinks(html)).toEqual([]);
	});

	it("does not auto-link an ID-shaped tail of a longer identifier", () => {
		const html = renderMarkdown("Branch my-task-123 and path backlog/tasks/TASK-123 stay plain.");

		expect(taskLinks(html)).toEqual([]);
	});

	it("does not auto-link IDs inside Windows-style paths", () => {
		const html = renderMarkdown("File backlog\\tasks\\BACK-123 - Title.md stays plain.");

		expect(taskLinks(html)).toEqual([]);
	});

	it("does not auto-link IDs that match no known task", () => {
		const html = renderMarkdown("Unknown reference BACK-9999 stays plain.");

		expect(taskLinks(html)).toEqual([]);
	});

	it("links task IDs inside list items and headings", () => {
		const html = renderMarkdown("## Blocked by BACK-123\n\n- depends on TASK-100\n");

		expect(taskLinks(html)).toEqual(["/tasks/BACK-123/task-back-123", "/tasks/TASK-100/task-task-100"]);
	});

	it("links zero-padded references to the canonical task", () => {
		const html = renderMarkdown("Padded reference BACK-0123 resolves.");

		expect(taskLinks(html)).toEqual(["/tasks/BACK-123/task-back-123"]);
	});

	it("links legacy non-numeric task IDs", () => {
		const html = renderMarkdown("Legacy reference TASK-PREFIXED resolves.");

		expect(taskLinks(html)).toEqual(["/tasks/TASK-PREFIXED/task-task-prefixed"]);
	});

	it("leaves references plain when two loaded tasks share a canonical ID", () => {
		const ambiguousTasks = taskFixtures("BACK-1", "BACK-01", "BACK-2");
		const html = renderMarkdown("Ambiguous BACK-1 and unambiguous BACK-2.", ambiguousTasks);

		expect(taskLinks(html)).toEqual(["/tasks/BACK-2/task-back-2"]);
	});

	it("does not auto-link IDs embedded in non-ASCII identifiers", () => {
		const html = renderMarkdown("Tokens caféBACK-123 and BACK-123ä stay plain.");

		expect(taskLinks(html)).toEqual([]);
	});

	it("keeps checkboxes disabled without onToggleCheckbox and enables indexed checkboxes with it", () => {
		const source = [
			"<!-- hidden - [ ] ignored -->",
			"- [ ] First",
			"  - [x] Nested",
			"```md",
			"- [ ] Code",
			"```",
			"- [ ] Last",
		].join("\n");

		const disabledPage = renderDocument(source);
		const disabledInputs = Array.from(disabledPage.querySelectorAll('input[type="checkbox"]'));
		expect(disabledInputs).toHaveLength(3);
		expect(disabledInputs.every((input) => input.hasAttribute("disabled"))).toBe(true);

		const interactiveHtml = renderToString(
			<MemoryRouter>
				<MermaidMarkdown source={source} onToggleCheckbox={() => {}} />
			</MemoryRouter>,
		);
		const interactivePage = new JSDOM(interactiveHtml).window.document;
		const enabledInputs = Array.from(interactivePage.querySelectorAll('input[type="checkbox"]'));
		expect(enabledInputs).toHaveLength(3);
		expect(enabledInputs.every((input) => !input.hasAttribute("disabled"))).toBe(true);
		expect(enabledInputs.map((input) => input.getAttribute("data-checkbox-index"))).toEqual(["0", "1", "2"]);
	});

	it("indexes multiline task items in parity with findMarkdownCheckboxes", () => {
		const source = "-\n  [ ] First\n- [ ] Second";
		expect(findMarkdownCheckboxes(source)).toHaveLength(2);
		const html = renderToString(
			<MemoryRouter>
				<MermaidMarkdown source={source} onToggleCheckbox={() => {}} />
			</MemoryRouter>,
		);
		const inputs = Array.from(new JSDOM(html).window.document.querySelectorAll('input[type="checkbox"]'));
		expect(inputs.map((input) => input.getAttribute("data-checkbox-index"))).toEqual(["0", "1"]);
	});
});
