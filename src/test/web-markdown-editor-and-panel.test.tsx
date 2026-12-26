import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { Decision, Document, Task } from "../types/index.ts";
import DecisionEditor from "../web/components/DecisionEditor";
import MarkdownEditor from "../web/components/MarkdownEditor.tsx";
import { RecordLink } from "../web/components/RecordProjects";
import RecordInspectPanel from "../web/components/RecordInspectPanel.tsx";
import { AddressBarLocationProvider } from "../web/contexts/AddressBarLocationContext.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { I18nProvider } from "../web/contexts/I18nContext.tsx";
import { TaskIdIndexProvider } from "../web/contexts/TaskIdIndexContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";

const DOM_GLOBALS = [
	"window",
	"document",
	"navigator",
	"localStorage",
	"DOMParser",
	"Node",
	"Range",
	"Element",
	"HTMLElement",
	"HTMLInputElement",
	"HTMLTextAreaElement",
	"HTMLSelectElement",
	"Event",
	"MouseEvent",
	"KeyboardEvent",
	"CustomEvent",
	"MutationObserver",
	"requestAnimationFrame",
	"cancelAnimationFrame",
	"IS_REACT_ACT_ENVIRONMENT",
] as const;

let dom: JSDOM | undefined;
let root: Root | undefined;
let container: HTMLElement;
const savedGlobals = new Map<string, PropertyDescriptor | undefined>();
const originalFetch = globalThis.fetch;

beforeEach(() => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost/documentation/doc-9",
	});
	const win = dom.window;
	Object.assign(win.HTMLElement.prototype, {
		attachEvent() {},
		detachEvent() {},
		scrollIntoView() {},
	});
	if (!win.matchMedia) {
		win.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
	}
	const bindings: Record<string, unknown> = {
		window: win,
		document: win.document,
		navigator: win.navigator,
		localStorage: win.localStorage,
		DOMParser: win.DOMParser,
		Node: win.Node,
		Range: win.Range,
		Element: win.Element,
		HTMLElement: win.HTMLElement,
		HTMLInputElement: win.HTMLInputElement,
		HTMLTextAreaElement: win.HTMLTextAreaElement,
		HTMLSelectElement: win.HTMLSelectElement,
		Event: win.Event,
		MouseEvent: win.MouseEvent,
		KeyboardEvent: win.KeyboardEvent,
		CustomEvent: win.CustomEvent,
		MutationObserver: win.MutationObserver,
		requestAnimationFrame: (cb: FrameRequestCallback) => win.setTimeout(cb, 0),
		cancelAnimationFrame: (id: number) => win.clearTimeout(id),
		IS_REACT_ACT_ENVIRONMENT: true,
	};
	for (const key of DOM_GLOBALS) {
		savedGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
		Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: bindings[key] });
	}
	container = win.document.getElementById("root")!;
	root = createRoot(container);
});

afterEach(() => {
	act(() => root?.unmount());
	root = undefined;
	dom?.window.close();
	dom = undefined;
	globalThis.fetch = originalFetch;
	for (const [key, descriptor] of savedGlobals) {
		if (descriptor) Object.defineProperty(globalThis, key, descriptor);
		else Reflect.deleteProperty(globalThis, key);
	}
	savedGlobals.clear();
});

const FIXTURE_TASKS: Task[] = [
	{
		id: "BACK-42",
		title: "Preserve exact Markdown diffs",
		status: "In Progress",
		assignee: ["@alex"],
		createdDate: "2026-12-01",
		labels: ["web"],
		dependencies: [],
		description: "Keep rounded-b-[9px] intact.",
	},
];

const FIXTURE_DOCS: Document[] = [
	{
		id: "doc-1",
		title: "Editor Architecture",
		path: "doc-1 - Editor-Architecture.md",
		createdDate: "2026-12-01",
		labels: ["guide"],
		rawContent: "Follow decision-2 and check BACK-42 for details.",
	},
];

const FIXTURE_DECISIONS: Decision[] = [
	{
		id: "decision-2",
		title: "Use CodeMirror 6 for Markdown editing",
		date: "2026-12-02",
		status: "accepted",
		context: "Rich AST editors rewrite untouched Markdown.",
		decision: "Use CodeMirror 6 with zero-shift line decorations.",
		consequences: "Diffs stay exact.",
		rawContent: "",
	},
];

async function mountApp(node: ReactNode, initialEntry = "/documentation/doc-9", basename = "", projectId?: string) {
	await act(async () => {
		root?.render(
			<I18nProvider>
				<ThemeProvider>
					<BrowserAccessProvider projectId={projectId} workspaceRecords={basename === "/workspace"}>
						<MemoryRouter basename={basename || "/"} initialEntries={[basename + initialEntry]}>
							<AddressBarLocationProvider>
								<TaskIdIndexProvider tasks={FIXTURE_TASKS} docs={FIXTURE_DOCS} decisions={FIXTURE_DECISIONS}>
									{node}
								</TaskIdIndexProvider>
							</AddressBarLocationProvider>
						</MemoryRouter>
					</BrowserAccessProvider>
				</ThemeProvider>
			</I18nProvider>,
		);
	});
}

function buttonByAriaLabel(label: string): HTMLButtonElement {
	const btn = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
	if (!btn) throw new Error(`Missing button with aria-label="${label}"`);
	return btn;
}

function buttonByText(label: string): HTMLButtonElement {
	const btn = Array.from(container.querySelectorAll("button")).find(
		(el) => el.textContent?.trim() === label,
	) as HTMLButtonElement | undefined;
	if (!btn) throw new Error(`Missing button "${label}"`);
	return btn;
}

describe("CodeMirror 6 MarkdownEditor and right-panel Back stack", () => {
	it("applies Jira/GitHub toolbar formatting with a fixed 140px text-style dropdown and persists Write/Split/Preview mode", async () => {
		let latest = "Overview line";
		function Harness({ id }: { id: string }) {
			const [val, setVal] = useState(latest);
			return (
				<MarkdownEditor
					key={id}
					value={val}
					onChange={(next) => {
						latest = next;
						setVal(next);
					}}
					height={260}
					label="Spec"
				/>
			);
		}

		await mountApp(<Harness id="first" />);

		// Default mode is Write
		expect(buttonByText("Write").getAttribute("aria-pressed")).toBe("true");

		// Text-style dropdown button keeps fixed 140px width across heading changes
		const styleBtn = buttonByAriaLabel("Text style");
		expect(styleBtn.style.width).toBe("140px");
		expect(styleBtn.textContent?.trim()).toBe("Normal text");

		await act(async () => styleBtn.click());
		await act(async () => buttonByAriaLabel("Heading 2").click());
		expect(latest).toBe("## Overview line");
		expect(buttonByAriaLabel("Text style").style.width).toBe("140px");

		// Insert @ID record reference from toolbar picker
		await act(async () => buttonByAriaLabel("Link task, document, or decision").click());
		const recordOption = Array.from(container.querySelectorAll("button")).find((el) =>
			el.textContent?.includes("BACK-42"),
		);
		expect(recordOption).toBeTruthy();
		await act(async () => recordOption?.click());
		expect(latest).toContain("BACK-42");

		// Insert 2x2 table from 5x5 grid picker
		await act(async () => buttonByAriaLabel("Insert table").click());
		await act(async () => buttonByAriaLabel("2 x 2 Table").click());
		expect(latest).toContain("| Column 1 | Column 2 |");

		// Persist Split mode to localStorage and verify a newly mounted editor opens in Split
		await act(async () => buttonByText("Split").click());
		expect(window.localStorage.getItem("backlog.markdownEditorMode")).toBe("split");

		await mountApp(<Harness id="second" />);
		expect(buttonByText("Split").getAttribute("aria-pressed")).toBe("true");
	});

	it("converts pasted rich HTML into GFM Markdown at the cursor while keeping untouched lines byte-for-byte exact", async () => {
		const untouched = "Keep rounded-b-[9px] and <AcceptanceCriteriaProgress /> exact.\n\n";
		let latest = untouched;

		function Harness() {
			const [val, setVal] = useState(untouched);
			return (
				<MarkdownEditor
					value={val}
					onChange={(next) => {
						latest = next;
						setVal(next);
					}}
					height={240}
					label="Body"
				/>
			);
		}

		await mountApp(<Harness />);
		const cmContent = container.querySelector<HTMLElement>(".cm-content");
		expect(cmContent).toBeTruthy();

		const richHtml =
			"<h3>Pasted Spec</h3><p>Check <strong>bold</strong> and <a href=\"https://backlog.md\">guide</a>.</p><table><tr><th>Name</th><th>State</th></tr><tr><td>Editor</td><td>Ready</td></tr><tr><td>a\\|b</td><td>Kept</td></tr></table>" +
			"<p>Scripts <a href=\"JavaScript:alert(1)\">one</a> <a href=\"data:text/html,x\">two</a> <a href=\"vbscript:x\">three</a>.</p>";

		await act(async () => {
			const paste = new window.Event("paste", { bubbles: true, cancelable: true });
			Object.defineProperty(paste, "clipboardData", {
				value: {
					files: [],
					items: [],
					getData: (mime: string) => (mime === "text/html" ? richHtml : "Pasted Spec"),
				},
			});
			cmContent?.dispatchEvent(paste);
		});

		expect(latest).toContain("Keep rounded-b-[9px] and <AcceptanceCriteriaProgress /> exact.");
		expect(latest).not.toContain("\\[9px]");
		expect(latest).not.toContain("\\<AcceptanceCriteriaProgress");
		expect(latest).toContain("### Pasted Spec");
		expect(latest).toContain("**bold**");
		expect(latest).toContain("[guide](https://backlog.md)");
		expect(latest).toContain("| Name | State |");
		expect(latest).toContain(String.raw`| a\\\|b | Kept |`);
		expect(latest).toContain("Scripts one two three.");
	});

	it.each(["", "/workspace", "/projects/shop"])("expands linked records once under the page base %s", async (base) => {
		globalThis.fetch = (async () => Response.json({}, { status: 404 })) as unknown as typeof fetch;
		await mountApp(
			<RecordInspectPanel docs={FIXTURE_DOCS} decisions={FIXTURE_DECISIONS} />,
			"/tasks?doc=doc-1", base, base.startsWith("/projects/") ? "shop" : undefined,
		);
		const expand = () => container.querySelector("article header a")?.getAttribute("href");
		expect(expand()).toBe(base + "/documentation/1/editor-architecture");
		const link = Array.from(container.querySelectorAll("article a")).find(a => a.textContent === "decision-2")!;
		await act(async () => { link.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })); });
		expect(expand()).toBe(base + "/decisions/2/use-codemirror-6-for-markdown-editing");
	});

	it.each([undefined, FIXTURE_DECISIONS[0]])("offers formatting and attachments on all compact decision sections", async (record) => {
		globalThis.fetch = (async () => Response.json(["proposed", "accepted"])) as unknown as typeof fetch;
		await mountApp(<DecisionEditor record={record} onSaved={() => {}} onCancel={() => {}} onRecordChanged={() => {}} />, "/decisions/new");
		expect(container.querySelectorAll('button[aria-label^="Aa ·"]')).toHaveLength(4);
		expect(container.querySelectorAll('button[aria-label="Attach image or PDF"]')).toHaveLength(4);
	});

	it("stacks a task property link while preserving its full source-question address", async () => {
		globalThis.fetch = (async () => Response.json({}, { status: 404 })) as unknown as typeof fetch;
		await mountApp(
			<>
				<div data-panel-scroll-body="true">
					<RecordLink base="/decisions" record={FIXTURE_DECISIONS[0]!} suffix="?fromQuestion=BACK-42%23q1" className="property">
						Decision
					</RecordLink>
				</div>
				<RecordInspectPanel docs={FIXTURE_DOCS} decisions={FIXTURE_DECISIONS} />
			</>,
			"/tasks?task=BACK-42",
		);
		const link = container.querySelector("a.property")!;
		expect(link.getAttribute("href")).toBe("/decisions/2/use-codemirror-6-for-markdown-editing?fromQuestion=BACK-42%23q1");
		await act(async () => { link.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })); });
		expect(container.querySelector("article[aria-label='decision-2']")).toBeTruthy();
		expect(container.textContent).toContain("Back to BACK-42");
	});

	it("does not link the ID of another project's record in the editor to a record of this project", async () => {
		await mountApp(
			<MarkdownEditor value="Follow decision-2, not api::decision-2." onChange={() => {}} height={240} label="Draft" />,
		);

		const links = Array.from(container.querySelectorAll(".cm-record-link"), (link) => link.textContent);
		expect(links).toEqual(["decision-2"]);
	});

	it("opens auto-linked doc and decision references in the right panel over an active editor with a Back stack and scroll restoration", async () => {
		globalThis.fetch = (async () => Response.json({}, { status: 404 })) as unknown as typeof fetch;

		function WorkspaceWithPanel() {
			const [draft, setDraft] = useState("Unsaved draft referencing doc-1 in Split mode.");
			return (
				<div className="relative">
					<MarkdownEditor value={draft} onChange={setDraft} height={240} label="Draft" defaultMode="split" />
					<RecordInspectPanel docs={FIXTURE_DOCS} decisions={FIXTURE_DECISIONS} />
				</div>
			);
		}

		await mountApp(<WorkspaceWithPanel />);

		// Link inside Split preview carries real href for Cmd/Ctrl+Click new tab
		const docLink = Array.from(container.querySelectorAll("a")).find((a) => a.textContent === "doc-1")!;
		expect(docLink.getAttribute("href")).toBe("/documentation/1/editor-architecture");

		// Plain left-click opens doc-1 in the right slide-over panel without unmounting the editor
		await act(async () => {
			docLink.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
		});

		const panel = container.querySelector("article[aria-label='doc-1']");
		expect(panel).toBeTruthy();
		expect(panel?.textContent).toContain("Editor Architecture");
		expect(container.querySelector('[role="textbox"][aria-label="Draft"]')?.textContent).toContain(
			"Unsaved draft referencing doc-1",
		);

		// Scroll inside doc-1 panel, then click decision-2 to push doc-1 onto Back stack
		const scrollBody = panel!.querySelector<HTMLElement>("[data-panel-scroll-body]")!;
		scrollBody.scrollTop = 175;
		const decisionLink = Array.from(panel!.querySelectorAll("a")).find((a) => a.textContent === "decision-2")!;
		expect(decisionLink.getAttribute("href")).toBe("/decisions/2/use-codemirror-6-for-markdown-editing");

		await act(async () => {
			decisionLink.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
		});

		const decisionPanel = container.querySelector("article[aria-label='decision-2']");
		expect(decisionPanel).toBeTruthy();
		expect(decisionPanel?.textContent).toContain("Use CodeMirror 6 for Markdown editing");

		// Click "Back to doc-1" and verify doc-1 returns with restored scrollTop
		const backBtn = Array.from(decisionPanel!.querySelectorAll("button")).find((b) =>
			b.textContent?.includes("Back to doc-1"),
		)!;
		expect(backBtn).toBeTruthy();
		await act(async () => backBtn.click());

		const restoredDocPanel = container.querySelector("article[aria-label='doc-1']")!;
		expect(restoredDocPanel).toBeTruthy();
		expect(restoredDocPanel.querySelector<HTMLElement>("[data-panel-scroll-body]")?.scrollTop).toBe(175);

		// Close panel and confirm editor draft is still intact
		const closeBtn = restoredDocPanel.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!;
		await act(async () => closeBtn.click());
		expect(container.querySelector("article[aria-label='doc-1']")).toBeNull();
		expect(container.querySelector('[role="textbox"][aria-label="Draft"]')?.textContent).toContain(
			"Unsaved draft referencing doc-1",
		);
	});
});
