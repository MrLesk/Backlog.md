import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { EditorView } from "@codemirror/view";
import { JSDOM } from "jsdom";
import { act, type ReactNode, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toTaskDetail } from "../core/task-detail.ts";
import type { Decision, Document, Task } from "../types/index.ts";
import DecisionEditor from "../web/components/DecisionEditor.tsx";
import DecisionPageLayout from "../web/components/DecisionPageLayout.tsx";
import DecisionDetail from "../web/components/DecisionDetail.tsx";
import DecisionReviewDrawer from "../web/components/DecisionReviewDrawer.tsx";
import DecisionLog from "../web/components/DecisionLog.tsx";
import DocumentationDetail from "../web/components/DocumentationDetail.tsx";
import DocumentationIndex from "../web/components/DocumentationIndex.tsx";
import MarkdownEditor from "../web/components/MarkdownEditor.tsx";
import MermaidMarkdown from "../web/components/MermaidMarkdown.tsx";
import { RecordBacklinksSection } from "../web/components/RecordPage.tsx";
import TaskDetails from "../web/components/TaskDetails.tsx";
import WorkspaceNavigation from "../web/components/WorkspaceNavigation.tsx";
import WorkspaceRecords from "../web/components/WorkspaceRecords.tsx";
import { RecordReader } from "../web/components/RecordPage.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { TaskIdIndexProvider } from "../web/contexts/TaskIdIndexContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import { WorkspaceProvider } from "../web/contexts/WorkspaceContext.tsx";
import type { BrowserTaskDetail, DecisionWithDetail, DocumentWithDetail } from "../web/lib/api.ts";
import { setNativeInputValue } from "./react-dom-input.ts";

const originalFetch = globalThis.fetch;
const globals = [
	"window",
	"document",
	"navigator",
	"localStorage",
	"Element",
	"HTMLElement",
	"HTMLInputElement",
	"HTMLTextAreaElement",
	"HTMLSelectElement",
	"Event",
	"CustomEvent",
	"EventSource",
	"WebSocket",
	"requestAnimationFrame",
	"cancelAnimationFrame",
	"IS_REACT_ACT_ENVIRONMENT",
] as const;
const savedGlobals = new Map<string, PropertyDescriptor | undefined>();

let dom: JSDOM | undefined;
let root: Root | undefined;
let container: HTMLElement;

beforeEach(() => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost",
	});
	const { window } = dom;
	Object.assign(window.HTMLElement.prototype, {
		attachEvent() {},
		detachEvent() {},
		scrollIntoView() {},
	});
	if (!window.matchMedia) {
		window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
	}
	const bindings: Record<string, unknown> = {
		window,
		document: window.document,
		navigator: window.navigator,
		localStorage: window.localStorage,
		Element: window.Element,
		HTMLElement: window.HTMLElement,
		HTMLInputElement: window.HTMLInputElement,
		HTMLTextAreaElement: window.HTMLTextAreaElement,
		HTMLSelectElement: window.HTMLSelectElement,
		Event: window.Event,
		CustomEvent: window.CustomEvent,
		// Live updates stay closed: each test supplies its data through fetch.
		EventSource: class { close() {} },
		WebSocket: class { close() {} },
		requestAnimationFrame: (cb: FrameRequestCallback) => window.setTimeout(cb, 0),
		cancelAnimationFrame: (id: number) => window.clearTimeout(id),
		IS_REACT_ACT_ENVIRONMENT: true,
	};
	for (const key of globals) {
		savedGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
		Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: bindings[key] });
	}
	container = window.document.getElementById("root")!;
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

async function mount(node: ReactNode, initialEntry = "/") {
	await act(async () => {
		root?.render(
			<ThemeProvider>
				<BrowserAccessProvider>
					<MemoryRouter initialEntries={[initialEntry]}>{node}</MemoryRouter>
				</BrowserAccessProvider>
			</ThemeProvider>,
		);
	});
}

function findButton(label: string): HTMLButtonElement | undefined {
	return Array.from(container.querySelectorAll("button")).find(
		(btn) => btn.textContent?.trim() === label,
	) as HTMLButtonElement | undefined;
}

it("reviews a proposal with the owner’s allowed actions and keeps it open on failure", async () => {
	const decision: Decision = {
		id: "decision-1", title: "Use trace headers", date: "2026-04-04", status: "proposed",
		context: "Correlation", decision: "Use W3C", consequences: "Linked traces",
		rawContent: "## Context\n\nCorrelation\n\n## Evidence\n\nTraces.",
	};
	const requests: string[] = [];
	globalThis.fetch = (async (input, init) => {
		const url = String(input);
		if (url.endsWith("/workspace/api/decision-statuses")) return Response.json(["Proposed", "Accepted"]);
		if (init?.method === "PUT") {
			requests.push(`${url} ${JSON.parse(String(init.body)).status}`);
			if (requests.length > 1) return Response.json({});
			return Response.json({ error: "Review changed" }, { status: 409 });
		}
		return Response.json({}, { status: 404 });
	}) as typeof fetch;
	let resolved = 0;
	let closed = 0;
	await mount(<DecisionReviewDrawer decision={decision} project={{ id: ".", path: "/workspace", name: "Team" }}
		onResolved={() => { resolved++; }} onClose={() => { closed++; }} />);
	expect(findButton("Reject")).toBeUndefined();
	expect(container.querySelector("aside a")?.getAttribute("href")).toBe("/workspace/decisions/1/use-trace-headers");
	const accept = findButton("Accept")!;
	await act(async () => { accept.click(); accept.click(); });
	expect(requests).toEqual(["/workspace/api/decisions/decision-1 Accepted"]);
	expect(resolved).toBe(0);
	expect(container.querySelector('[role="alert"]')?.textContent).toContain("Review changed");
	await act(async () => accept.click());
	expect(resolved).toBe(1);
	expect(closed).toBe(0);
});

describe("Task architecture references", () => {
	async function addReference(value: string) {
		const label = Array.from(container.querySelectorAll("label")).find((item) => item.textContent === "Add reference");
		const field = label?.control as HTMLInputElement;
		expect(field).toBeTruthy();
		await act(async () => {
			setNativeInputValue(field, value);
			field.form!.requestSubmit();
		});
	}

	it("includes a new reference only when the user creates the task", async () => {
		const created: Partial<Task>[] = [];
		await mount(
			<TaskDetails
				onClose={() => {}}
				onSubmit={async (data) => {
					created.push(data);
				}}
			/>,
		);
		const title = container.querySelector<HTMLInputElement>('input[aria-label="Title"]')!;
		await act(async () => setNativeInputValue(title, "Build cart"));
		await addReference("cart");
		expect(created).toHaveLength(0);
		await act(async () => findButton("Create")?.click());
		expect(created).toMatchObject([{ title: "Build cart", references: ["cart"] }]);
	});

	it("saves the first reference from the compact task panel and still allows adding one after removal", async () => {
		const task: Task = {
			id: "TASK-12",
			title: "Build cart",
			status: "To Do",
			assignee: [],
			createdDate: "2026-01-10",
			labels: [],
			dependencies: [],
		};
		const writes: string[][] = [];
		globalThis.fetch = (async (_input, init) => {
			const { references } = JSON.parse(String(init?.body));
			writes.push(references);
			return Response.json({ ...task, references });
		}) as typeof fetch;
		const detail = toTaskDetail(task, { tasks: [task], archivedTasks: [], statuses: undefined });
		await mount(<TaskDetails presentation="panel" task={detail} onClose={() => {}} />);
		await addReference("cart");
		await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Remove reference cart"]')?.click());
		await addReference("catalog");
		expect(writes).toEqual([["cart"], [], ["catalog"]]);
	});
});

describe("Backlog 2.0 Web UI docs, decisions, assets, and governance", () => {
	it("lets readers hide details, remembers that choice and restores the outline", async () => {
		const reader = (id: string) => (
			<RecordReader key={id} id={id} index={{ label: "Docs", path: "/documentation" }}
				closeLabel="Close" properties={<div>Owner</div>} outlineKey={id}>
				<div data-record-prose><h2>Results</h2></div>
			</RecordReader>
		);
		await mount(reader("doc-1"));
		const toggle = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
		const collapse = toggle("Collapse details");
		expect(collapse.getAttribute("aria-controls")).toBe(container.querySelector("aside")!.id);
		await act(async () => collapse.click());
		expect(container.querySelector("aside")?.hidden).toBe(true);
		await mount(reader("doc-2"));
		const expand = toggle("Expand details");
		expect(expand.getAttribute("aria-expanded")).toBe("false");
		await act(async () => expand.click());
		expect(container.querySelector("aside")?.hidden).toBe(false);
		expect(container.querySelector("aside nav button")?.textContent).toBe("Results");
	});

	it("auto-links doc-N and decision-N references outside code/paths and rewrites workspace/standalone asset URLs", () => {
		const docs: Document[] = [
			{
				id: "doc-1",
				title: "Architecture Guide",
				createdDate: "2026-01-01",
				rawContent: "",
				path: "doc-1.md",
			},
		];
		const decisions: Decision[] = [
			{
				id: "decision-4",
				title: "Use Postgres",
				date: "2026-01-02",
				status: "accepted",
				context: "",
				decision: "",
				consequences: "",
				rawContent: "",
			},
		];

		const html = renderToString(
			<MemoryRouter basename="/workspace" initialEntries={["/workspace/documentation/1"]}>
				<BrowserAccessProvider workspaceRecords>
					<TaskIdIndexProvider tasks={[]} docs={docs} decisions={decisions}>
						<MermaidMarkdown
							source={
								"Read doc-1 and DECISION-04 (`doc-1` in code and backlog/docs/doc-1.md stay plain).\n\n![Diagram](assets/arch.png)"
							}
						/>
					</TaskIdIndexProvider>
				</BrowserAccessProvider>
			</MemoryRouter>,
		);
		const parsed = new JSDOM(html).window.document;
		const hrefs = Array.from(parsed.querySelectorAll("a"), (a) => a.getAttribute("href"));
		expect(hrefs).toEqual([
			"/workspace/documentation/1/architecture-guide",
			"/workspace/decisions/4/use-postgres",
		]);
		expect(parsed.querySelector("img")?.getAttribute("src")).toBe("/workspace/assets/arch.png");

		const standaloneHtml = renderToString(
			<MemoryRouter initialEntries={["/documentation/1/architecture-guide"]}>
				<BrowserAccessProvider>
					<MermaidMarkdown source="![Local](assets/local.png)" />
				</BrowserAccessProvider>
			</MemoryRouter>,
		);
		const standaloneDoc = new JSDOM(standaloneHtml).window.document;
		expect(standaloneDoc.querySelector("img")?.getAttribute("src")).toBe("/assets/local.png");
	});

	for (const section of ["documentation", "decisions"]) {
		it(`focuses the title and requires text before creating a record in ${section}`, async () => {
			globalThis.fetch = (async (input) => {
				if (String(input).endsWith("/api/decision-statuses")) return Response.json(["Proposed"]);
				return Response.json({}, { status: 404 });
			}) as typeof fetch;
			await mount(
				<Routes>
					<Route path="/documentation/:id" element={<DocumentationDetail refreshVersion={0} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />} />
					<Route path="/decisions/:id" element={<DecisionDetail decisions={[]} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />} />
				</Routes>,
				`/${section}/new`,
			);
			const title = container.querySelector<HTMLInputElement>("input[required]")!;
			const create = findButton("Create")!;
			expect(create.disabled).toBe(true);
			expect(document.activeElement).toBe(title);
			await act(async () => setNativeInputValue(title, "   "));
			expect(create.disabled).toBe(true);
			await act(async () => setNativeInputValue(title, "Security review"));
			expect(create.disabled).toBe(false);
		});
	}

	it("keeps a decision title on declined navigation, Cancel and Escape and lets a reverted edit close", async () => {
		let cancels = 0;
		let prompts = 0;
		window.confirm = () => { prompts++; return false; };
		globalThis.fetch = (async () => Response.json(["Proposed", "Accepted"])) as unknown as typeof fetch;
		const record: Decision = { id: "decision-1", title: "Use traces", date: "2026-01-01", status: "Proposed", context: "", decision: "", consequences: "", rawContent: "" };
		await mount(<><a href="/tasks">Tasks</a><DecisionEditor record={record} onCancel={() => { cancels++; }} onSaved={() => {}} onRecordChanged={() => {}} /></>, "/decisions/1");
		const title = container.querySelector<HTMLInputElement>("input[required]")!;
		await act(async () => setNativeInputValue(title, "Keep this title"));
		await act(async () => {
			container.querySelector<HTMLAnchorElement>('a[href="/tasks"]')!.click();
			findButton("Cancel")!.click();
			title.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		});
		expect(prompts).toBe(3);
		expect(cancels).toBe(0);
		expect(title.value).toBe("Keep this title");
		await act(async () => setNativeInputValue(title, record.title));
		await act(async () => findButton("Cancel")!.click());
		expect(prompts).toBe(3);
		expect(cancels).toBe(1);
	});

	it("switches shared record lists in place and asks before leaving unsaved Markdown", async () => {
		await act(async () => {
			root?.render(
				<ThemeProvider>
					<MemoryRouter basename="/workspace" initialEntries={["/workspace/documentation/new"]}>
						<WorkspaceProvider projects={[]}>
							<BrowserAccessProvider workspaceRecords>
								<WorkspaceNavigation collapsed={false}>{null}</WorkspaceNavigation>
								<Routes>
									<Route path="documentation/:id" element={<DocumentationDetail refreshVersion={0} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />} />
									<Route path="documentation" element={<DocumentationIndex docs={[]} isLoading={false} onRetry={() => {}} />} />
									<Route path="decisions" element={<DecisionLog decisions={[]} statuses={[]} />} />
								</Routes>
							</BrowserAccessProvider>
						</WorkspaceProvider>
					</MemoryRouter>,
				</ThemeProvider>
			);
		});
		const docs = container.querySelector<HTMLAnchorElement>('nav a[href="/workspace/documentation"]')!;
		const decisions = container.querySelector<HTMLAnchorElement>('nav a[href="/workspace/decisions"]')!;
		const body = container.querySelector<HTMLElement>('[role="textbox"][aria-label="Document text"]')!;
		await act(async () => {
			const paste = new window.Event("paste", { bubbles: true, cancelable: true });
			Object.defineProperty(paste, "clipboardData", {
				value: {
					files: [],
					items: [],
					getData: (type: string) => type === "text/html" ? "<p>Keep this text</p>" : "Keep this text",
				},
			});
			body.dispatchEvent(paste);
		});
		let prompts = 0;
		window.confirm = () => {
			prompts++;
			return prompts === 2;
		};
		await act(async () => decisions.click());
		expect(prompts).toBe(1);
		expect(body.isConnected).toBe(true);
		expect(body.textContent).toBe("Keep this text");

		await act(async () => decisions.click());
		expect(decisions.getAttribute("aria-current")).toBe("page");
		expect(container.querySelector('a[href="/workspace/decisions/new"]')).toBeTruthy();
		await act(async () => docs.click());
		expect(docs.getAttribute("aria-current")).toBe("page");
		expect(container.querySelector('a[href="/workspace/documentation/new"]')).toBeTruthy();
		expect(prompts).toBe(2);
	});

	it("uploads pasted images into MarkdownEditor, toggles Write/Split/Preview, and guards dirty beforeunload", async () => {
		let uploads = 0;
		globalThis.fetch = (async (input) => {
			if (String(input).endsWith("/api/assets")) {
				uploads += 1;
				return Response.json(
					{
						filename: "sketch.png",
						relativePath: "assets/sketch.png",
						absolutePath: "/tmp/assets/sketch.png",
						mimeType: "image/png",
						size: 4,
						markdown: "![sketch](assets/sketch.png)",
						deduplicated: false,
					},
					{ status: 201 },
				);
			}
			return Response.json({}, { status: 404 });
		}) as typeof fetch;

		function Harness() {
			const [value, setValue] = useState("Intro");
			return <MarkdownEditor value={value} onChange={setValue} height={240} label="Body" />;
		}

		await mount(<Harness />);
		const inputs = container.querySelectorAll<HTMLElement>('[aria-label="Body"]');
		expect(inputs).toHaveLength(1);
		const editor = inputs[0]!;
		expect(editor.textContent).toBe("Intro");

		const file = new File([new Uint8Array([1, 2, 3, 4])], "sketch.png", { type: "image/png" });
		await act(async () => {
			const pasteEvent = new window.Event("paste", { bubbles: true, cancelable: true });
			Object.defineProperty(pasteEvent, "clipboardData", {
				value: { files: [file], items: [] },
			});
			editor.dispatchEvent(pasteEvent);
		});

		expect(uploads).toBe(1);
		expect(editor.textContent).toContain("![sketch](assets/sketch.png)");

		// Switch to Preview mode and verify the uploaded asset renders as an <img> with /assets/sketch.png
		await act(async () => findButton("Preview")?.click());
		expect(container.querySelector("img")?.getAttribute("src")).toBe("/assets/sketch.png");

		// Verify beforeunload listener prevents accidental unload while dirty
		const unloadEvent = new window.Event("beforeunload", { cancelable: true });
		window.dispatchEvent(unloadEvent);
		expect(unloadEvent.defaultPrevented).toBe(true);
	});

	it("renders document backlinks, adopts an unmanaged file, and restores/deletes archived documents", async () => {
		let adoptedCalled = false;
		let restoredCalled = false;
		window.confirm = () => true;

		const unmanagedFile: DocumentWithDetail = {
			id: "",
			kind: "file",
			path: "notes.md",
			title: "Notes",
			createdDate: "2026-01-01",
			rawContent: "Plain notes.",
			capabilities: {
				canEdit: true,
				canEditMetadata: false,
				canAdopt: true,
				canArchive: false,
				canRestore: false,
				canDelete: false,
			},
		};
		const adoptedDoc: DocumentWithDetail = {
			id: "doc-7",
			title: "Notes",
			path: "doc-7 - Notes.md",
			createdDate: "2026-01-01",
			rawContent: "Plain notes.",
			capabilities: {
				canEdit: true,
				canEditMetadata: true,
				canAdopt: false,
				canArchive: true,
				canRestore: false,
				canDelete: false,
			},
			referencedBy: {
				tasks: [{ id: "TASK-3", title: "Write notes", status: "In Progress", relation: "explicit" }],
				documents: [],
				decisions: [],
			},
		};

		globalThis.fetch = (async (input, init) => {
			const url = String(input);
			if (url.includes("/api/document-files/adopt") && init?.method === "POST") {
				adoptedCalled = true;
				return Response.json({ success: true, ...adoptedDoc });
			}
			if (url.includes("/api/document-files")) {
				return Response.json(unmanagedFile);
			}
			if (url.endsWith("/api/docs/doc-7/restore") && init?.method === "POST") {
				restoredCalled = true;
				return Response.json({ success: true });
			}
			if (url.endsWith("/api/docs/doc-7/delete") && init?.method === "POST") {
				return Response.json({ success: true, cleanedRecordIds: ["TASK-3"], notCleaned: [] });
			}
			if (url.endsWith("/api/docs/doc-7")) {
				return Response.json(
					restoredCalled || adoptedCalled
						? adoptedDoc
						: {
								...adoptedDoc,
								archived: true,
								capabilities: {
									canEdit: false,
									canEditMetadata: false,
									canAdopt: false,
									canArchive: false,
									canRestore: true,
									canDelete: true,
								},
							},
				);
			}
			return Response.json({}, { status: 404 });
		}) as typeof fetch;

		await mount(
			<Routes>
				<Route
					path="/documentation/:id/:title?"
					element={<DocumentationDetail refreshVersion={0} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />}
				/>
			</Routes>,
			"/documentation/file?path=notes.md",
		);

		expect(findButton("Adopt as doc")).toBeTruthy();
		await act(async () => findButton("Adopt as doc")?.click());
		expect(adoptedCalled).toBe(true);
		expect(container.textContent).toContain("doc-7");
		expect(container.querySelector('section[aria-label="Referenced by"]')?.textContent).toContain("TASK-3");

		// Now open an archived doc-7 in a fresh router instance and restore it in place
		adoptedCalled = false;
		await mount(
			<Routes key="archived-session">
				<Route
					path="/documentation/:id/:title?"
					element={<DocumentationDetail key="archived-doc" refreshVersion={1} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />}
				/>
			</Routes>,
			"/documentation/7/notes",
		);
		expect(findButton("Restore")).toBeTruthy();
		expect(findButton("Delete")).toBeTruthy();
		await act(async () => findButton("Restore")?.click());
		expect(restoredCalled).toBe(true);

		// Delete the archived doc-7 in another session: the page reports the records that lost their link.
		restoredCalled = false;
		const reported: unknown[] = [];
		await mount(
			<Routes key="delete-session">
				<Route
					path="/documentation/:id/:title?"
					element={
						<DocumentationDetail
							key="deleted-doc"
							refreshVersion={2}
							onRefreshData={async () => {}}
							onDependencyCleanup={(id, report) => reported.push([id, report])}
						/>
					}
				/>
			</Routes>,
			"/documentation/7/notes",
		);
		await act(async () => findButton("Delete")?.click());
		expect(reported).toEqual([["doc-7", { success: true, cleanedRecordIds: ["TASK-3"], notCleaned: [] }]]);
	});

	it.each([
		["/documentation/1", "Git is updating this checkout."],
		["/decisions/1", "Git is updating this checkout."],
		["/documentation?archived=true", "Git is updating this checkout."],
		["/decisions?archived=true", "Unable to load decisions."],
	])("shows an error at %s when the read fails", async (url, message) => {
		globalThis.fetch = (async () =>
			Response.json({ error: "Git is updating this checkout." }, { status: 500 })) as unknown as typeof fetch;
		await mount(
			<Routes>
				<Route path="/documentation" element={<DocumentationIndex docs={[]} isLoading={false} onRetry={() => {}} />} />
				<Route path="/documentation/:id" element={<DocumentationDetail refreshVersion={0} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />} />
				<Route path="/decisions" element={<DecisionLog decisions={[]} statuses={[]} />} />
				<Route path="/decisions/:id" element={<DecisionDetail decisions={[]} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />} />
			</Routes>,
			url,
		);
		expect(container.querySelector('[role="alert"]')?.textContent).toContain(message);
	});

	describe("an open page whose file changes or cannot be read", () => {
		let stored: DocumentWithDetail | DecisionWithDetail | BrowserTaskDetail;
		let saves: object[];
		let refreshVersion = 0;

		// Like the real server, this one holds one version of the record and refuses a save made on another version.
		beforeEach(() => {
			saves = [];
			globalThis.fetch = (async (input, init) => {
				if (String(input).endsWith("/api/decision-statuses")) return Response.json(["proposed", "accepted"]);
				if (init?.method !== "PUT") return Response.json(stored);
				const { expectedRevision, ...changes } = JSON.parse(String(init.body));
				if (expectedRevision !== stored.revision) {
					return Response.json({ error: "The file has changed.", code: "RECORD_CHANGED" }, { status: 409 });
				}
				saves.push(changes);
				const rawContent = changes.content ?? stored.rawContent;
				stored = { ...stored, ...changes, rawContent, revision: `${stored.revision}, saved` };
				return Response.json({ success: true, ...stored });
			}) as typeof fetch;
		});

		const documentVersion = (revision: string, rawContent: string): DocumentWithDetail => ({
			id: "doc-1", title: "Guide", path: "guide.md", createdDate: "2026-01-01", labels: ["ops"], rawContent, revision,
		});
		const decisionVersion = (revision: string, context: string): DecisionWithDetail => ({
			id: "decision-1", title: "Use UTC", date: "2026-01-01", status: "proposed",
			context, decision: "", consequences: "", rawContent: "", revision,
		});

		const taskVersion = (revision: string, description: string): BrowserTaskDetail => {
			const task: Task = {
				id: "TASK-1", title: "Export", status: "To Do", createdDate: "2026-01-01", assignee: [], labels: [], dependencies: [], description,
			};
			return { ...toTaskDetail(task, { tasks: [task], archivedTasks: [], statuses: undefined }), revision };
		};

		/** The first call opens the page. Later calls bring a live update to the open page. */
		async function show(url: string) {
			refreshVersion += 1;
			await mount(
				<Routes>
					<Route path="/tasks/:id" element={<TaskDetails task={stored as BrowserTaskDetail} onClose={() => {}} />} />
					<Route
						path="/documentation/:id/:title?"
						element={
							<DocumentationDetail refreshVersion={refreshVersion} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />
						}
					/>
					<Route
						path="/decisions/:id/:title?"
						element={
							<DecisionDetail decisions={[{ ...(stored as Decision) }]} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />
						}
					/>
				</Routes>,
				url,
			);
		}
		const click = (label: string) => act(async () => findButton(label)!.click());
		const editorOf = (label: string) =>
			EditorView.findFromDOM(container.querySelector<HTMLElement>(`[role="textbox"][aria-label="${label}"]`)!)!;
		const textOf = (label: string) => editorOf(label).state.doc.toString();
		const typeAtStart = (label: string, text: string) =>
			act(async () => editorOf(label).dispatch({ changes: { from: 0, insert: text } }));
		const warnsOnReload = () => !window.dispatchEvent(new window.Event("beforeunload", { cancelable: true }));
		const hasNotice = () => container.querySelector('[role="alert"]')?.textContent?.includes("A newer version of this") ?? false;

		for (const { kind, url, label, field, version } of [
			{ kind: "task", url: "/tasks/TASK-1", label: "Description", field: "description", version: taskVersion },
			{ kind: "document", url: "/documentation/1", label: "Document text", field: "content", version: documentVersion },
			{ kind: "decision", url: "/decisions/1", label: "Context", field: "context", version: decisionVersion },
		]) {
			it.each(["live update", "refused save"])(`keeps typed ${kind} text after a %s and asks to refresh`, async (cause) => {
				stored = version("v1", "First line.");
				await show(url);
				await click("Edit");
				await typeAtStart(label, "Typed. ");

				stored = version("v2", "First line. Added outside.");
				if (cause === "live update") await show(url);
				else await click("Save");
				expect(hasNotice()).toBe(true);
				expect(textOf(label)).toBe("Typed. First line.");
				expect(findButton("Save")!.disabled).toBe(true);
				expect(warnsOnReload()).toBe(true);

				await click("Refresh and discard edits");
				// The Markdown editors of the task form compare with the text they opened with, so they still warn here.
				if (kind !== "task") expect(warnsOnReload()).toBe(false);
				await typeAtStart(label, "Second. ");
				await click("Save");
				await click("Edit");
				await typeAtStart(label, "Third. ");
				await click("Save");
				expect(hasNotice()).toBe(false);
				expect(saves).toMatchObject([
					{ [field]: "Second. First line. Added outside." },
					{ [field]: "Third. Second. First line. Added outside." },
				]);
			});
		}

		it("shows no notice after a label change while document text is typed", async () => {
			stored = documentVersion("v1", "First line.");
			await show("/documentation/1");
			await click("Edit");
			await typeAtStart("Document text", "Typed. ");
			await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Remove ops"]')!.click());
			await show("/documentation/1");
			expect(hasNotice()).toBe(false);
			await click("Save");
			expect(saves).toEqual([{ labels: [] }, { content: "Typed. First line." }]);
		});

		it.each([
			["Unix", "\n"],
			["Windows", "\r\n"],
		])("follows a document with %s line endings while nothing is typed", async (_name, lineEnding) => {
			stored = documentVersion("v1", `First version.${lineEnding}More.`);
			await show("/documentation/1");
			await click("Edit");
			expect(warnsOnReload()).toBe(false);
			for (const version of ["Second version.", "Third version."]) {
				stored = documentVersion(version, `${version}${lineEnding}More.`);
				await show("/documentation/1");
				expect(textOf("Document text")).toBe(`${version}\nMore.`);
				expect(hasNotice()).toBe(false);
			}
		});

		it("keeps typed decision text when Save is refused because two files have the same ID", async () => {
			stored = decisionVersion("v1", "First line.");
			await show("/decisions/1");
			await click("Edit");
			await typeAtStart("Context", "Typed. ");
			const refusal = { error: "Two files have this ID." };
			globalThis.fetch = (async () => Response.json(refusal, { status: 409 })) as unknown as typeof fetch;
			await click("Save");
			expect(textOf("Context")).toBe("Typed. First line.");
			expect(container.querySelector('[role="alert"]')?.textContent).toContain(refusal.error);
		});

		it("keeps an open decision and shows the reason when a live update cannot read it", async () => {
			stored = decisionVersion("v1", "First line.");
			await show("/decisions/1");
			const failure = { error: "Git is updating this checkout." };
			globalThis.fetch = (async () => Response.json(failure, { status: 500 })) as unknown as typeof fetch;
			await show("/decisions/1");
			expect(container.querySelector('[role="alert"]')?.textContent).toBe(failure.error);
			expect(container.querySelector("h1")?.textContent).toBe(stored.title);
		});
	});

	it.each(["api", "store"])("checks the answer owner in an old link when %s uses the same IDs", async (owner) => {
		const decision: Decision = {
			id: "decision-1", title: "Use UTC", date: "2026-01-01", status: "accepted",
			context: "", decision: "", consequences: "", rawContent: "",
			sourceQuestion: { taskId: "TASK-1", index: 1 }, sourceProject: owner,
		};
		globalThis.fetch = (async (input) =>
			Response.json(String(input).endsWith("/api/decision-statuses") ? ["proposed", "accepted"] : decision)) as typeof fetch;
		await mount(
			<Routes>
				<Route path="/decisions/:id/:title?"
					element={<DecisionDetail decisions={[decision]} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />} />
			</Routes>,
			"/decisions/1/use-utc?fromQuestion=api%3A%3ATASK-1%23q1",
		);
		expect(container.textContent?.includes(decision.title)).toBe(owner === "api");
	});

	it("renders decision lineage and supersedes via the modal", async () => {
		let supersedePayload: unknown = null;
		const oldDecision: DecisionWithDetail = {
			id: "decision-1",
			title: "Use SQLite",
			date: "2026-01-01",
			status: "accepted",
			context: "Small app",
			decision: "SQLite",
			consequences: "Single node",
			rawContent: "## Context\n\nSmall app\n\n## Decision\n\nSQLite\n\n## Consequences\n\nSingle node",
			capabilities: {
				canEdit: true,
				canAccept: false,
				canReject: true,
				canSupersede: true,
				canArchive: true,
				canRestore: false,
				canDelete: false,
				acceptedStatus: "accepted",
				rejectedStatus: "rejected",
				supersededStatus: "superseded",
			},
			lineage: {
				supersedes: [{ id: "decision-0", title: "Flat files", status: "superseded" }],
			},
			referencedBy: {
				tasks: [],
				documents: [{ id: "doc-2", selector: "doc-2", title: "Storage Spec" }],
				decisions: [],
			},
		};
		const newDecision: DecisionWithDetail = {
			id: "decision-2",
			title: "Use Postgres",
			date: "2026-02-01",
			status: "accepted",
			context: "Multi-node",
			decision: "Postgres",
			consequences: "Managed DB",
			rawContent: "## Context\n\nMulti-node\n\n## Decision\n\nPostgres\n\n## Consequences\n\nManaged DB",
		};

		globalThis.fetch = (async (input, init) => {
			const url = String(input);
			if (url.endsWith("/api/decision-statuses")) {
				return Response.json(["proposed", "accepted", "rejected", "superseded"]);
			}
			if (url.endsWith("/api/decisions/decision-1/supersede") && init?.method === "POST") {
				supersedePayload = JSON.parse(String(init.body));
				return Response.json({
					superseded: { ...oldDecision, status: "superseded", supersededBy: "decision-2" },
					successor: newDecision,
					createdSuccessor: true,
				});
			}
			if (url.endsWith("/api/decisions/decision-2")) {
				return Response.json(newDecision);
			}
			return Response.json(oldDecision);
		}) as typeof fetch;

		await mount(
			<Routes>
				<Route
					path="/decisions/:id/:title?"
					element={<DecisionDetail decisions={[oldDecision]} onRefreshData={async () => {}} onDependencyCleanup={() => {}} />}
				/>
			</Routes>,
			"/decisions/1/use-sqlite",
		);

		expect(container.textContent).toContain("Supersedes");
		expect(container.textContent).toContain("decision-0");
		expect(container.querySelector('section[aria-label="Referenced by"]')?.textContent).toContain("Storage Spec");

		const moreActions = container.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')!;
		await act(async () => moreActions.click());
		await act(async () => findButton("Supersede")?.click());

		const modalInput = container.querySelector<HTMLInputElement>('form#supersede-decision-form input[type="text"]')!;
		await act(async () => setNativeInputValue(modalInput, "Use Postgres"));
		const submitBtn = Array.from(container.querySelectorAll("button")).find(
			(btn) => btn.getAttribute("form") === "supersede-decision-form",
		)!;
		await act(async () => submitBtn.click());

		expect(supersedePayload).toEqual({ title: "Use Postgres" });
		expect(container.querySelector("h1")?.textContent).toBe("Use Postgres");
	});

	it("keeps the owner's records first and keeps matching IDs, folder names and new records in their own project", async () => {
		const own = { id: ".", treePath: ".", projectName: "Commerce" };
		const api = { id: "api", treePath: "api", projectName: "API Service" };
		const docs: DocumentWithDetail[] = [
			{ id: "doc-1", title: "API Guide", path: "ops/guide.md", createdDate: "2026-03-01", rawContent: "", projectScope: api },
			{ id: "doc-1", title: "Team Charter", path: "ops/charter.md", createdDate: "2026-01-01", rawContent: "", projectScope: own },
			{ id: "doc-2", title: "Handbook", path: "handbook.md", createdDate: "2026-02-01", rawContent: "", projectScope: own },
		];
		const decision = {
			id: "decision-1", status: "accepted", date: "2026-01-01", context: "", decision: "", consequences: "", rawContent: "",
		};
		const decisions = [
			{ ...decision, title: "API Policy", date: "2026-02-01", projectScope: api, supersededBy: "decision-2", status: "superseded" },
			{ ...decision, title: "Return Policy", projectScope: own },
		];
		const renderIndex = async (route: string, node: ReactNode) => {
			await act(async () => {
				root?.render(
					<ThemeProvider>
						<BrowserAccessProvider workspaceRecords projectId="commerce">
							<MemoryRouter key={route} basename="/projects/commerce" initialEntries={[`/projects/commerce/${route}`]}>
								{node}
							</MemoryRouter>
						</BrowserAccessProvider>
					</ThemeProvider>,
				);
			});
		};
		const headings = () => [...container.querySelectorAll("h2")].map((heading) => heading.textContent);
		const findRecord = (title: string) =>
			[...container.querySelectorAll("a")].find((item) => item.textContent?.includes(title));
		const chooseProject = async (value: string) => {
			const filter = container.querySelector<HTMLSelectElement>('select[aria-label="Project scope"]')!;
			await act(async () => {
				filter.value = value;
				filter.dispatchEvent(new window.Event("change", { bubbles: true }));
			});
		};
		// New creates the record in the project the list is filtered to, so it opens that project's own new-record page.
		const newRecordHref = (label: string) =>
			[...container.querySelectorAll("a")].find((link) => link.textContent === label)?.getAttribute("href");
		await renderIndex("documentation", <DocumentationIndex docs={docs} isLoading={false} onRetry={() => {}} />);
		expect(findRecord("Team Charter")?.getAttribute("href")).toBe("/projects/commerce/documentation/1/team-charter");
		expect(findRecord("API Guide")?.getAttribute("href")).toBe("/projects/api/documentation/1/api-guide");
		expect(headings()).toEqual([expect.stringContaining(own.projectName), expect.stringContaining(api.projectName)]);
		const folders = [...container.querySelectorAll<HTMLButtonElement>("h3 button")].filter((item) =>
			item.textContent?.includes("ops"),
		);
		expect(folders).toHaveLength(2);
		await act(async () => folders[0]!.click());
		expect(findRecord("Team Charter")?.closest("[hidden]")).toBeTruthy();
		expect(findRecord("API Guide")?.closest("[hidden]")).toBeNull();
		expect(container.querySelector('select[aria-label="Project scope"]')).toBeTruthy();
		expect(newRecordHref("New doc")).toBe("/projects/commerce/documentation/new");
		await chooseProject("api");
		expect(findRecord("Handbook")).toBeUndefined();
		expect(findRecord("API Guide")).toBeTruthy();
		expect(newRecordHref("New doc")).toBe("/projects/api/documentation/new");
		await renderIndex(
			"decisions",
			<DecisionLog decisions={decisions} statuses={["proposed", "accepted", "superseded"]} />,
		);
		expect(container.querySelector('select[aria-label="Project scope"]')).toBeTruthy();
		expect(findRecord("Return Policy")?.getAttribute("href")).toBe("/projects/commerce/decisions/1/return-policy");
		expect(findRecord("API Policy")?.getAttribute("href")).toBe("/projects/api/decisions/1/api-policy");
		expect(findRecord("decision-2")?.getAttribute("href")).toStartWith("/projects/api/decisions/2");
		expect(headings()).toEqual([expect.stringContaining(own.projectName), expect.stringContaining(api.projectName)]);
		expect(newRecordHref("New decision")).toBe("/projects/commerce/decisions/new");
		await chooseProject("api");
		expect(newRecordHref("New decision")).toBe("/projects/api/decisions/new");
		await chooseProject(".");
		expect(newRecordHref("New decision")).toBe("/projects/commerce/decisions/new");
	});

	it("links the owner's task IDs in its own documents to the task's page, from the text and from the editor", async () => {
		const task = (id: string, title: string) => ({
			id, title, status: "To Do", assignee: [], labels: [], dependencies: [], createdDate: "2026-12-01",
		});
		const tasksByOverview: Record<string, ReturnType<typeof task>[]> = {
			"/projects/@root/api/overview": [task("ORB-1", "Roll out the cluster")],
			"/projects/commerce/api/overview": [task("COM-1", "Open the storefront")],
		};
		const doc: DocumentWithDetail = {
			id: "doc-1", title: "Orbit overview", path: "doc-1 - Orbit-overview.md", createdDate: "2026-12-01",
			rawContent: "Related rollout task: [[ORB-1]], also ORB-1. Storefront: COM-1.",
		};
		const requests: string[] = [];
		globalThis.fetch = (async (input) => {
			const { pathname, search } = new URL(String(input), "http://localhost");
			requests.push(pathname + search);
			if (pathname.endsWith("/api/record-index")) return Response.json({ docs: [doc], decisions: [], statuses: [] });
			if (pathname.endsWith("/api/docs/doc-1")) return Response.json(doc);
			// The Overview's read of a project, which the sidebar also makes: its counts and, with its records, its tasks.
			const tasks = tasksByOverview[pathname];
			if (tasks) return Response.json({ projectName: "Orbit", openTasks: tasks.length, tasks });
			return Response.json({}, { status: 404 });
		}) as typeof fetch;
		let pageLoads = 0;
		const openDocument = async ({ projectId, query = "", rootHasBacklog = true }: {
			projectId?: string;
			query?: string;
			rootHasBacklog?: boolean;
		} = {}) => {
			const base = projectId ? `/projects/${projectId}` : "/workspace";
			const page = ++pageLoads;
			await act(async () => {
				root?.render(
					// Each call loads a fresh page: the workspace provider reads its root name only when it mounts.
					<ThemeProvider key={page}>
						<WorkspaceProvider
							rootName={rootHasBacklog ? "Orbit" : undefined}
							projects={[{ id: "commerce", path: "./commerce", isSuperproject: true }]}
						>
							<MemoryRouter basename={base} initialEntries={[`${base}/documentation/1${query}`]}>
								<BrowserAccessProvider workspaceRecords projectId={projectId}>
									<WorkspaceRecords onDependencyCleanup={() => {}} />
								</BrowserAccessProvider>
							</MemoryRouter>
						</WorkspaceProvider>
					</ThemeProvider>,
				);
			});
			// The records, then the document, arrive in turn.
			for (let step = 0; step < 5; step++) await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
		};
		const taskLinks = (id: string) =>
			[...container.querySelectorAll<HTMLAnchorElement>(".wmde-markdown a")].filter((link) => link.textContent === id);
		// Compare addresses, never elements: printing a failed comparison of DOM elements does not finish.
		const taskHrefs = (id: string) => taskLinks(id).map((link) => link.getAttribute("href"));
		const rootTaskPage = "/projects/@root/board/ORB-1/roll-out-the-cluster";

		await openDocument();
		expect(taskHrefs("ORB-1")).toEqual([rootTaskPage, rootTaskPage]);
		expect(taskHrefs("COM-1")).toEqual([]);
		// The records router has no task routes, so a plain click is left to the browser, which loads the task's page.
		let followed: boolean | undefined;
		document.addEventListener("click", (event) => {
			followed = !event.defaultPrevented;
			event.preventDefault();
		}, { once: true });
		await act(async () => taskLinks("ORB-1")[0]!.click());
		expect(followed).toBe(true);

		// A parent project's records link its own tasks only.
		await openDocument({ projectId: "commerce" });
		expect(taskHrefs("COM-1")).toEqual(["/projects/commerce/board/COM-1/open-the-storefront"]);
		expect(taskHrefs("ORB-1")).toEqual([]);

		// A workspace root without its own Backlog project has no tasks to read: its document still opens, unlinked.
		requests.length = 0;
		await openDocument({ rootHasBacklog: false });
		expect(container.querySelector(".wmde-markdown")?.textContent).toContain("Related rollout task");
		expect(taskHrefs("ORB-1")).toEqual([]);
		expect(requests.filter((request) => request.startsWith("/projects/@root/api/overview"))).toEqual([]);

		await openDocument({ query: "?edit=true" });
		const mark = container.querySelector<HTMLElement>('.cm-record-link[data-record-id="ORB-1"]')!;
		// Cmd or Ctrl click in the editor opens this address in a new tab.
		expect(mark.dataset.recordHref).toBe(rootTaskPage);
		await act(async () => mark.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true })));
		const cardLinks = [...container.querySelectorAll<HTMLAnchorElement>("a")].filter((link) =>
			link.textContent?.startsWith("Open in"),
		);
		expect(cardLinks.map((link) => [link.textContent?.trim(), link.getAttribute("href")])).toEqual([
			["Open in new tab↗", rootTaskPage],
		]);
		// Reading the task list (/api/tasks) would create the owner's missing backlog folders.
		expect(requests.filter((path) => path.endsWith("/api/tasks"))).toEqual([]);
	});

	it("opens return links and the source question in a parent project using its remembered layout", async () => {
		localStorage.setItem("backlog.tasks.layout", "flow");
		const record: Decision = {
			id: "decision-1", title: "Stock", status: "Accepted", date: "2026-01-01",
			context: "", decision: "", consequences: "", rawContent: "",
			sourceQuestion: { taskId: "COM-1", index: 2 },
		};
		await mount(
			<BrowserAccessProvider workspaceRecords projectId="commerce">
				<DecisionPageLayout outlineKey="decision-1" record={{...record, referencedBy: {
					tasks: [{ id: "COM-1", title: "Check orders", status: "Done", relation: "explicit" }],
					documents: [], decisions: [],
				}}} title={record.title} status={record.status}>{record.context}</DecisionPageLayout>
			</BrowserAccessProvider>, "/decisions/1",
		);
		expect(container.querySelector('a[href="/projects/commerce/flow/COM-1/check-orders"]')).toBeTruthy();
		expect(container.querySelector('a[href="/projects/commerce/flow/COM-1#q2"]')?.textContent).toBe("commerce::COM-1#q2");
	});

	it("opens the owning record from a task, Markdown and the return links after a workspace move", async () => {
		// The data of the projects does not load. Links to them still open.
		globalThis.fetch = (async () => Response.json({}, { status: 404 })) as unknown as typeof fetch;
		const projects = [{ id: "api", path: "./api" }, { id: "ops", path: "./ops" }];
		const task: Task = {
			id: "TASK-12",
			title: "Migrate storage layer",
			status: "In Progress",
			assignee: [],
			createdDate: "2026-01-10",
			labels: [],
			dependencies: [],
			decisions: [".::decision-1"],
			documentation: [".::doc-2#export"],
			references: ["ops::doc-2", "src/index.ts"],
			description: "See [[.::doc-2]] and ops::decision-1.",
		};
		const detail: BrowserTaskDetail = {
			...toTaskDetail(task, { tasks: [task], archivedTasks: [], statuses: ["To Do", "In Progress", "Done"] }),
			resolvedDecisions: [{ id: ".::decision-1", title: "Use SQLite", status: "accepted" }],
			resolvedDocuments: [{ id: ".::doc-2", selector: ".::doc-2", title: "Storage guide" }],
		};
		await mount(
			<WorkspaceProvider projects={projects} selectedId="api">
				<BrowserAccessProvider projectId="api"><TaskDetails task={detail} onClose={() => {}} /></BrowserAccessProvider>
			</WorkspaceProvider>,
			"/tasks/TASK-12",
		);
		const destinations = () => [...container.querySelectorAll("a")].map((link) => link.getAttribute("href"));
		expect(destinations()).toEqual(expect.arrayContaining([
			"/workspace/decisions/1/use-sqlite",
			"/workspace/documentation/2/storage-guide#export",
			"/projects/ops/documentation/2",
			"/workspace/documentation/2",
			"/projects/ops/decisions/1",
		]));
		await mount(
			<WorkspaceProvider projects={projects}>
				<BrowserAccessProvider workspaceRecords>
					<RecordBacklinksSection referencedBy={{
						tasks: [{ id: "api::TASK-12", title: task.title, status: task.status, relation: "explicit" }],
						documents: [{id:"api::doc-1",selector:"api::doc-1",title:"Notes"}],
						decisions: [{id:"ops::decision-1",title:"Replicas",status:"accepted"}],
					}} />
				</BrowserAccessProvider>
			</WorkspaceProvider>,
			"/documentation/2",
		);
		expect(destinations()).toEqual([
			"/projects/api/tasks/TASK-12/migrate-storage-layer",
			"/projects/api/documentation/1/notes",
			"/projects/ops/decisions/1/replicas",
		]);
	});

	it("shows links to a missing project as text and opens a later project with its ID only from a backlink", async () => {
		globalThis.fetch = (async () => Response.json({}, { status: 404 })) as unknown as typeof fetch;
		const task: Task = {
			id: "TASK-12",
			title: "Migrate storage layer",
			status: "In Progress",
			assignee: [],
			createdDate: "2026-01-10",
			labels: [],
			dependencies: [],
			decisions: ["ops::decision-1"],
			documentation: ["ops::doc-2", ".::doc-2"],
			description: "See ops::doc-3.",
		};
		const detail = toTaskDetail(task, { tasks: [task], archivedTasks: [], statuses: ["To Do", "In Progress", "Done"] });
		await mount(
			<WorkspaceProvider
				selectedId="api"
				projects={[
					{ id: "api", path: "./api" },
					{ id: "ops", path: "./ops", error: "Folder not found" },
					{ id: "ops", path: "./shop/ops" },
				]}
			>
				<BrowserAccessProvider projectId="api">
					<TaskDetails task={detail} onClose={() => {}} />
					<RecordBacklinksSection referencedBy={{
						tasks: [],
						documents: [{ id: "ops::doc-1", selector: "ops::doc-1", title: "Notes" }],
						decisions: [{ id: "ops::decision-2", title: "Rules", status: "accepted" }],
					}} />
				</BrowserAccessProvider>
			</WorkspaceProvider>,
			"/tasks/TASK-12",
		);
		const destination = (text: string) =>
			[...container.querySelectorAll("a")].find((link) => link.textContent?.includes(text))?.getAttribute("href");
		for (const name of ["ops::decision-1", "ops::doc-2", "ops::doc-3"]) {
			expect(container.textContent).toContain(name);
			expect(destination(name)).toBeUndefined();
		}
		expect(destination(".::doc-2")).toBe("/workspace/documentation/2");
		expect(destination("ops::doc-1")).toBe("/projects/ops/documentation/1/notes");
		expect(destination("ops::decision-2")).toBe("/projects/ops/decisions/2/rules");
	});

	it("surfaces governing decisions and supersession warnings with active successor link on TaskDetails", async () => {
		const baseTask: Task = {
			id: "TASK-12",
			title: "Migrate storage layer",
			status: "In Progress",
			assignee: [],
			createdDate: "2026-01-10",
			labels: [],
			dependencies: [],
			decisions: ["decision-1"],
		};
		const task: BrowserTaskDetail = {
			...toTaskDetail(baseTask, {
				tasks: [baseTask],
				archivedTasks: [],
				statuses: ["To Do", "In Progress", "Done"],
			}),
			resolvedDecisions: [{ id: "decision-1", title: "Use SQLite", status: "superseded" }],
			decisionNotices: [
				{
					decisionId: "decision-1",
					title: "Use SQLite",
					status: "superseded",
					supersededBy: "decision-2",
					activeSuccessorId: "decision-3",
					activeSuccessorTitle: "Use Managed Postgres",
				},
			],
		};

		await mount(<TaskDetails task={task} onClose={() => {}} />, "/tasks/TASK-12");
		expect(container.textContent).toContain("Governing decision decision-1 was superseded.");
		expect(container.textContent).toContain("Use Managed Postgres");
		expect(container.querySelector('a[href="/decisions/3"]')?.textContent).toBe("decision-3");
		expect(container.textContent).toContain("Use SQLite");
	});
});
