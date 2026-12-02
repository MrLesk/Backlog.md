import { afterEach, beforeEach, expect, it, spyOn } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { parseDecision, parseTask } from "../markdown/parser.ts";
import DecisionDetail from "../web/components/DecisionDetail.tsx";
import { QuestionDecision } from "../web/components/QuestionDecision.tsx";
import DecisionLog from "../web/components/DecisionLog.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import { setNativeInputValue } from "./react-dom-input.ts";

function decision(id: number, title: string, date: string, status: string, body = "") {
	return parseDecision(`---\nid: decision-${id}\ntitle: ${title}\ndate: '${date}'\nstatus: ${status}\n---\n${body}`);
}

const replaced = { ...decision(22, "First database", "2026-02-01", "superseded"), supersededBy: "decision-4" };
const replacement = decision(4, "Current database", "2026-11-07 19:00", "accepted");
const review = decision(18, "Retention policy", "2026-11-07T01:00:00Z", "Needs counsel");
const records = [replaced, replacement, review];

const originals = new Map<string, PropertyDescriptor | undefined>();
let dom: JSDOM;
let container: HTMLElement;
let root: Root;

beforeEach(() => {
	dom = new JSDOM("<div id='root'></div>", { url: "http://localhost" });
	const { window } = dom;
	Object.assign(window.HTMLElement.prototype, { attachEvent() {}, detachEvent() {} });
	const browser = {
		window,
		document: window.document,
		navigator: window.navigator,
		localStorage: window.localStorage,
		Element: window.Element,
		HTMLElement: window.HTMLElement,
		HTMLInputElement: window.HTMLInputElement,
		requestAnimationFrame: (callback: FrameRequestCallback) => window.setTimeout(callback, 0),
		cancelAnimationFrame: (handle: number) => window.clearTimeout(handle),
		IS_REACT_ACT_ENVIRONMENT: true,
	};
	for (const [name, value] of Object.entries(browser)) {
		originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
	}
	container = document.getElementById("root")!;
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	dom.window.close();
	for (const [name, descriptor] of originals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
	originals.clear();
});

async function render(path: string, route: string, page: ReactNode) {
	await act(async () => {
		root.render(
			<ThemeProvider>
				<MemoryRouter initialEntries={[path]}>
					<Routes>
						<Route path={route} element={page} />
					</Routes>
				</MemoryRouter>
			</ThemeProvider>,
		);
	});
}

async function openLog() {
	await render(
		"/decisions",
		"/decisions",
		<DecisionLog decisions={records} statuses={["accepted", "Needs counsel", "superseded"]} />,
	);
}

function listedTitles() {
	return Array.from(container.querySelectorAll("a"), (link) => link.textContent?.trim()).filter((title) =>
		records.some((record) => record.title === title),
	);
}

it("orders the log by date and links a superseded decision to its replacement", async () => {
	await openLog();
	expect(listedTitles()).toEqual([replacement.title, review.title, replaced.title]);
	const firstTitle = Array.from(container.querySelectorAll("a")).find((link) => link.textContent === replaced.title);
	const row = firstTitle?.closest("tr, li, [role=row]");
	expect(row?.querySelector('a[href^="/decisions/4"]')?.textContent).toContain("decision-4");
});

it("shows the date of a decision in the compact form with the stored value on hover", async () => {
	// The moment the test runs, as a stored UTC date to the minute, so the decision is always from today.
	const date = new Date().toISOString().slice(0, 16).replace("T", " ");
	await render(
		"/decisions",
		"/decisions",
		<DecisionLog decisions={[decision(5, "Fresh decision", date, "proposed")]} statuses={["proposed"]} />,
	);
	const cell = container.querySelector('[role="row"]:last-child > [role="cell"]:last-child');
	expect({ text: cell?.textContent, hover: cell?.querySelector("[title]")?.getAttribute("title") }).toEqual({
		text: "today",
		hover: `${date} (UTC)`,
	});
});

it("filters by a configured status and searches titles and IDs", async () => {
	await openLog();
	const controls = Array.from(container.querySelectorAll("button"));
	const customStatus = controls.find((button) => button.textContent?.trim().toLowerCase() === "needs counsel");
	expect(customStatus).toBeDefined();
	await act(async () => customStatus!.click());
	expect(listedTitles()).toEqual([review.title]);

	const all = controls.find((button) => button.textContent?.trim().toLowerCase() === "all");
	expect(all).toBeDefined();
	await act(async () => all!.click());
	const search = container.querySelector("input");
	expect(search).not.toBeNull();
	await act(async () => setNativeInputValue(search!, "database"));
	expect(listedTitles()).toEqual([replacement.title, replaced.title]);
	await act(async () => setNativeInputValue(search!, "decision-18"));
	expect(listedTitles()).toEqual([review.title]);
});

async function openReader(path: string, response: Response) {
	const request = spyOn(globalThis, "fetch").mockResolvedValue(response);
	try {
		await render(path, "/decisions/:id", <DecisionDetail decisions={[]} onRefreshData={async () => {}} />);
	} finally {
		request.mockRestore();
	}
}

it("reads the four ordered sections and the handwritten Markdown outside them", async () => {
	const record = decision(
		4,
		"Current database",
		"2026-11-07",
		"accepted",
		[
			"A note from the author.",
			"## Decision",
			"Use the [vendor contract][contract].",
			"## Context",
			"The current database is full.",
			"## Follow-up",
			"Review storage in June.",
			"[contract]: https://example.org/contract",
		].join("\n\n"),
	);
	await openReader("/decisions/4", Response.json(record));
	const sectionNames = ["Context", "Decision", "Consequences", "Alternatives"];
	const headings = Array.from(container.querySelectorAll("h2"), (heading) => heading.textContent?.trim());
	expect(headings.filter((name) => sectionNames.includes(name ?? ""))).toEqual(sectionNames);
	expect(container.textContent).toContain("A note from the author.");
	expect(container.textContent).toContain("Review storage in June.");
	expect(container.querySelector('a[href="https://example.org/contract"]')?.textContent).toBe("vendor contract");
});

it("keeps an unfinished code fence inside its marked decision field", async () => {
	const record = decision(
		4,
		"Storage format",
		"2026-11-07",
		"accepted",
		[
			"## Context",
			"<!-- SECTION:CONTEXT:BEGIN -->",
			"~~~text",
			"Example",
			"<!-- SECTION:CONTEXT:END -->",
			"",
			"## Decision",
			"<!-- SECTION:DECISION:BEGIN -->",
			"Use **plain text**.",
			"<!-- SECTION:DECISION:END -->",
			"",
			"## Consequences",
			"<!-- SECTION:CONSEQUENCES:BEGIN -->",
			"Keep existing files.",
			"<!-- SECTION:CONSEQUENCES:END -->",
			"",
			"## Follow-up",
			"Read the [format guide](https://example.org/format).",
		].join("\n"),
	);
	await openReader("/decisions/4", Response.json(record));
	expect(container.querySelector("pre code")?.textContent?.trim()).toBe("Example");
	expect(container.querySelector("strong")?.textContent).toBe("plain text");
	const consequences = Array.from(container.querySelectorAll("h2")).find(
		(heading) => heading.textContent === "Consequences",
	);
	expect(consequences?.nextElementSibling?.textContent).toBe("Keep existing files.");
	expect(container.querySelector('a[href="https://example.org/format"]')?.textContent).toBe("format guide");
});

it("shows a missing decision with a link back to the log", async () => {
	await openReader("/decisions/999", Response.json({ error: "Decision not found" }, { status: 404 }));
	expect(container.textContent).toMatch(/not found|does not exist/i);
	expect(container.querySelector('a[href="/decisions"]')).not.toBeNull();
});

it("reviews an answer before creating its project decision and replaces the action with the link", async () => {
	const question = { index: 2, body: "Which storage?", createdDate: "2026-11-30", answer: { body: "Markdown.", createdDate: "2026-11-30" } };
	const record = { ...replacement, sourceQuestion: { taskId: "BACK-7", index: 2 } };
	const request = spyOn(globalThis, "fetch").mockResolvedValue(Response.json(record));
	try {
		await render("/tasks/BACK-7", "/tasks/:id", <QuestionDecision taskId="BACK-7" question={question} canWrite />);
		const press = async (label: string) => {
			const control = Array.from(container.querySelectorAll("button")).find((item) => item.textContent === label);
			expect(control).toBeDefined();
			await act(async () => control!.click());
		};
		await press("Promote to project decision");
		expect(container.querySelector("input")?.value).toBe(question.body);
		expect(container.querySelector("textarea")?.value).toBe(question.answer.body);
		await press("Cancel");
		expect(request).not.toHaveBeenCalled();
		await press("Promote to project decision");
		await act(async () => setNativeInputValue(container.querySelector("input")!, "Use Markdown"));
		await press("Create project decision");
		const [url, options] = request.mock.calls[0]!;
		expect(url).toBe("/api/tasks/BACK-7/promote-answer");
		expect(JSON.parse(String(options?.body))).toEqual({ index: 2, title: "Use Markdown", decision: "Markdown." });
		expect(container.querySelector("a")?.getAttribute("href")).toContain("fromQuestion=BACK-7%23q2");
		expect(container.querySelector("button")).toBeNull();
	} finally {
		request.mockRestore();
	}
});

it("follows a decision back to its numbered question and refuses the same decision ID if its source changes", async () => {
	const url = "/decisions/4?fromQuestion=BACK-7%23q2";
	const sourceTask = parseTask("---\nid: BACK-7\ntitle: Source task\nstatus: To Do\n---\n");
	sourceTask.questions = [{ index: 2, body: "Which storage?", createdDate: "2026-11-30", decisionId: replacement.id }];
	const stored = spyOn(globalThis, "fetch")
		.mockResolvedValueOnce(Response.json({ ...replacement, sourceQuestion: { taskId: "BACK-7", index: 2 } }))
		.mockResolvedValueOnce(Response.json({ ...sourceTask, source: "archived" }));
	try {
		await render(url, "/decisions/:id", <DecisionDetail decisions={[]} onRefreshData={async () => {}} />);
		expect(stored.mock.calls[1]?.[0]).toBe("/api/task/BACK-7");
	} finally { stored.mockRestore(); }
	expect(container.querySelector('a[href$="#q2"]')?.getAttribute("href")).toContain("/BACK-7");
	await act(async () => root.render(null));
	await openReader(url, Response.json({ ...replacement, sourceQuestion: { taskId: "BACK-9", index: 2 } }));
	expect(container.textContent).not.toContain(replacement.title);
	expect(container.querySelector('[role="alert"]')?.textContent).toContain("no longer available");
});
