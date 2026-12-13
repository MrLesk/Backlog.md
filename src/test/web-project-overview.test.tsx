import { afterEach, expect, it } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Core } from "../core/backlog.ts";
import { firstSummaryLine } from "../core/overview.ts";
import { BacklogServer } from "../server/index.ts";
import type { Decision, Task } from "../types/index.ts";
import Layout from "../web/components/Layout.tsx";
import ProjectOverview from "../web/components/ProjectOverview.tsx";
import { AddressBarLocationProvider } from "../web/contexts/AddressBarLocationContext.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { I18nProvider } from "../web/contexts/I18nContext.tsx";
import { ProjectProvider } from "../web/contexts/ProjectContext.tsx";
import { TaskIdIndexProvider } from "../web/contexts/TaskIdIndexContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import { taskRouteOf } from "../web/lib/task-links.ts";
import { createTestDirOutsideRepository, safeCleanup } from "./test-utils.ts";

let projectRoot = "";
let server: BacklogServer | null = null;
let activeRoot: Root | null = null;
const originalFetch = globalThis.fetch;
const originalWebSocket = globalThis.WebSocket;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalNavigator = globalThis.navigator;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const originalEvent = globalThis.Event;
const originalCustomEvent = globalThis.CustomEvent;
const originalElement = globalThis.Element;
const originalHTMLElement = globalThis.HTMLElement;
const originalNode = globalThis.Node;
const originalRAF = globalThis.requestAnimationFrame;
const originalCAF = globalThis.cancelAnimationFrame;

class InertWebSocket {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSED = 3;
	readyState = InertWebSocket.OPEN;
	onopen: (() => void) | null = null;
	onclose: (() => void) | null = null;
	onerror: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;

	constructor(readonly url: string) {
		Promise.resolve().then(() => {
			if (this.readyState === InertWebSocket.OPEN) this.onopen?.();
		});
	}

	close() {
		this.readyState = InertWebSocket.CLOSED;
	}
}

async function waitFor(predicate: () => boolean, label: string) {
	for (let attempt = 0; attempt < 120; attempt++) {
		if (predicate()) return;
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 10));
		});
	}
	throw new Error(`Timed out waiting for ${label}`);
}

async function setupOverviewServerFixture(): Promise<void> {
	projectRoot = await createTestDirOutsideRepository("project-overview");
	await mkdir(join(projectRoot, "backlog"), { recursive: true });
	await writeFile(join(projectRoot, "backlog", "config.yml"), "project_name: Overview QA\nfilesystem_only: true\n");
	const core = new Core(projectRoot, { enableWatchers: false });

	const active = await core.createTaskFromInput(
		{
			title: "Implement regional failover",
			status: "In Progress",
			assignee: ["@alex"],
			acceptanceCriteria: [
				{ text: "Detect region outage", checked: true },
				{ text: "Promote standby replica", checked: false },
			],
		},
		false,
	);
	await core.updateTaskFromInput(
		active.task.id,
		{ askQuestion: { body: "Which fallback region should be primary?" } },
		false,
	);

	for (let index = 1; index <= 6; index++) {
		await core.createTaskFromInput({ title: `Ready queue item ${index}`, status: "To Do" }, false);
	}

	const olderDone = await core.createTaskFromInput(
		{
			title: "Older completed migration",
			status: "Done",
			finalSummary: "- Migrated **legacy** schema\n- Extra detail line",
		},
		false,
	);
	await core.updateTaskFromInput(
		olderDone.task.id,
		{ finalSummary: "- Migrated **legacy** schema\n- Extra detail line" },
		false,
	);
	await new Promise((resolve) => setTimeout(resolve, 15));
	await core.createTaskFromInput(
		{
			title: "Latest completed rollout",
			status: "Done",
			finalSummary: "## Shipped `label-based` document filters",
		},
		false,
	);

	await core.createTaskFromInput({ title: "Explore WebSocket batching", status: "Draft" }, false);
	await core.createTaskFromInput({ title: "Sketch mobile shortcuts", status: "Draft" }, false);
	await core.createDecisionFromInput(
		{ title: "Unify document classification on labels", status: "Proposed" },
		false,
	);

	server = new BacklogServer(projectRoot);
	await server.start(0, false);
}

afterEach(async () => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	globalThis.fetch = originalFetch;
	globalThis.WebSocket = originalWebSocket;
	globalThis.window = originalWindow;
	globalThis.document = originalDocument;
	if (originalNavigator) Object.defineProperty(globalThis, "navigator", { value: originalNavigator, configurable: true });
	if (originalLocalStorage) Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
	else Reflect.deleteProperty(globalThis, "localStorage");
	globalThis.Event = originalEvent;
	globalThis.CustomEvent = originalCustomEvent;
	globalThis.Element = originalElement;
	globalThis.HTMLElement = originalHTMLElement;
	globalThis.Node = originalNode;
	globalThis.requestAnimationFrame = originalRAF;
	globalThis.cancelAnimationFrame = originalCAF;
	await server?.stop();
	server = null;
	if (projectRoot) await safeCleanup(projectRoot);
});

it("strips Markdown list, heading, and inline emphasis markers from firstSummaryLine", () => {
	expect(firstSummaryLine("\n\n- Shipped **label-based** `docs` filter\n- Follow-up line")).toBe(
		"Shipped label-based docs filter",
	);
	expect(firstSummaryLine("### Summary heading\nDetails")).toBe("Summary heading");
	expect(firstSummaryLine("   ")).toBe("");
});

it("serves standalone /api/overview, navigates to Overview on BrandMark click, toggles waiting drafts, and reviews decisions inline", async () => {
	await setupOverviewServerFixture();
	const origin = `http://127.0.0.1:${server!.getPort()}`;

	const overviewRes = await fetch(`${origin}/api/overview?records=true`);
	expect(overviewRes.status).toBe(200);
	const overviewJson = (await overviewRes.json()) as {
		config: Parameters<typeof ProjectProvider>[0]["config"];
		openTasks: number;
		tasks: Task[];
		decisions: Decision[];
		drafts: Array<{ id: string; title: string }>;
	};
	expect(overviewJson.openTasks).toBe(7);
	expect(overviewJson.drafts).toHaveLength(2);
	expect(overviewJson.decisions.map((item) => item.status)).toEqual(["proposed"]);

	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: `${origin}/board`,
		pretendToBeVisual: true,
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
	globalThis.localStorage = dom.window.localStorage;
	globalThis.localStorage.setItem("backlog-theme", "light");
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.Node = dom.window.Node;
	globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
	globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
	globalThis.WebSocket = InertWebSocket as unknown as typeof WebSocket;

	dom.window.matchMedia = () =>
		({
			matches: false,
			media: "",
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}) as MediaQueryList;
	dom.window.scrollTo = () => {};

	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		const resolved =
			typeof input === "string" || input instanceof URL ? new URL(String(input), origin).toString() : input;
		return originalFetch(resolved, init);
	}) as typeof fetch;

	let newTaskClicks = 0;
	let refreshCalls = 0;
	const onRefreshData = async () => {
		refreshCalls += 1;
	};
	const container = dom.window.document.getElementById("root")!;
	activeRoot = createRoot(container);

	const layoutElement = (
		<Layout
			pagePath="/"
			tasks={overviewJson.tasks}
			milestoneCount={0}
			docs={[]}
			decisions={overviewJson.decisions}
			statuses={["To Do", "In Progress", "Done"]}
			isLoading={false}
			onRefreshData={onRefreshData}
		/>
	);
	const overviewElement = (
		<ProjectOverview
			refreshVersion={0}
			onNewTask={() => {
				newTaskClicks += 1;
			}}
			onRefreshData={onRefreshData}
		/>
	);
	const routedShell = (
		<Routes>
			<Route path="/" element={layoutElement}>
				<Route index element={overviewElement} />
				<Route path="board" element={<div>Board screen ready</div>} />
			</Route>
		</Routes>
	);

	await act(async () => {
		activeRoot?.render(
			<StrictMode>
				<BrowserRouter useTransitions={false}>
					<I18nProvider>
						<ThemeProvider>
							<BrowserAccessProvider>
								<ProjectProvider config={overviewJson.config}>
									<TaskIdIndexProvider tasks={overviewJson.tasks} docs={[]} decisions={overviewJson.decisions}>
										<AddressBarLocationProvider>
											{routedShell}
										</AddressBarLocationProvider>
									</TaskIdIndexProvider>
								</ProjectProvider>
							</BrowserAccessProvider>
						</ThemeProvider>
					</I18nProvider>
				</BrowserRouter>
			</StrictMode>,
		);
	});

	await waitFor(
		() => (container.textContent ?? "").includes("Board screen ready"),
		"board route to render",
	);
	expect(dom.window.location.pathname).toBe("/board");

	// Clicking the Backlog.md logo navigates to single-project Overview at /.
	const brandLogo = [...container.querySelectorAll<HTMLAnchorElement>('a[href="/"]')].find((link) =>
		(link.textContent ?? "").includes("Backlog.md"),
	);
	expect(brandLogo).toBeTruthy();
	await act(async () => {
		brandLogo!.click();
	});

	await waitFor(
		() =>
			dom.window.location.pathname === "/" &&
			container.querySelector("h1")?.textContent === "Overview" &&
			(container.textContent ?? "").includes("Which fallback region should be primary?"),
		"Overview homescreen to render",
	);

	// Sidebar Overview link is active and shows the amber count of blocking items (1 open question + 1 proposed decision).
	const sidebarOverview = [...container.querySelectorAll<HTMLAnchorElement>('nav a[href="/"]')][0];
	expect(sidebarOverview?.getAttribute("aria-current")).toBe("page");
	expect(sidebarOverview?.textContent?.replace(/\s/g, "")).toBe("Overview2");

	// Waiting for you totals 4 items (1 question + 1 decision + 2 drafts).
	const waitingHeading = [...container.querySelectorAll("section h2")].find((node) =>
		(node.textContent ?? "").includes("Waiting for you"),
	);
	expect(waitingHeading?.querySelector("span")?.textContent).toBe("4");
	expect(container.querySelector('a[href*="#q1"]')).toBeTruthy();
	expect((container.textContent ?? "").includes("Explore WebSocket batching")).toBe(true);

	// Collapsing Drafts hides draft rows while keeping blocking items visible and persisting to localStorage.
	const draftsToggle = container.querySelector<HTMLButtonElement>(".overview-drafts-toggle")!;
	expect(draftsToggle.getAttribute("aria-expanded")).toBe("true");
	await act(async () => {
		draftsToggle.click();
	});
	expect(draftsToggle.getAttribute("aria-expanded")).toBe("false");
	expect(dom.window.localStorage.getItem("overviewDraftsCollapsed")).toBe("true");
	expect((container.textContent ?? "").includes("Explore WebSocket batching")).toBe(false);
	expect((container.textContent ?? "").includes("Which fallback region should be primary?")).toBe(true);

	await act(async () => {
		draftsToggle.click();
	});
	expect((container.textContent ?? "").includes("Explore WebSocket batching")).toBe(true);

	// In progress, Up next (+1 more ready link), Recently completed (ordered by recency with clean summary preview), and header actions.
	expect(container.querySelector('a[href="/board?ready=true"]')?.textContent).toBe("+1 more");
	const completedRows = [...container.querySelectorAll(".overview-completed")].map((row) => row.textContent ?? "");
	expect(completedRows).toHaveLength(2);
	expect(completedRows[0]).toContain("Latest completed rollout");
	expect(completedRows[0]).toContain("Shipped label-based document filters");
	expect(completedRows[1]).toContain("Older completed migration");
	expect(completedRows[1]).toContain("Migrated legacy schema");
	expect(
		[...container.querySelectorAll("button")].some((btn) => (btn.textContent ?? "").includes("Clean up old tasks")),
	).toBe(true);
	const newTaskButton = [...container.querySelectorAll<HTMLButtonElement>("button")].find((btn) =>
		(btn.textContent ?? "").includes("New task"),
	)!;
	await act(async () => {
		newTaskButton.click();
	});
	expect(newTaskClicks).toBe(1);

	// Clicking Review on the proposed decision opens DecisionReviewDrawer inline and accepting resolves it.
	const decisionRow = [...container.querySelectorAll<HTMLAnchorElement>(".overview-waiting")].find((link) =>
		(link.textContent ?? "").includes("Unify document classification on labels"),
	)!;
	await act(async () => {
		decisionRow.click();
	});
	const findAcceptButton = () =>
		[...container.querySelectorAll<HTMLButtonElement>("aside button")].find(
			(button) => button.textContent?.trim() === "Accept",
		);
	await waitFor(() => Boolean(findAcceptButton()), "the drawer to load the project's review actions");
	await act(async () => {
		findAcceptButton()!.click();
	});
	await waitFor(
		() =>
			container.querySelector("aside") === null &&
			waitingHeading?.querySelector("span")?.textContent === "3",
		"accepted decision to leave Waiting for you",
	);
	expect(refreshCalls).toBe(1);
	// Follow an individual draft both as a separate page and as an in-app panel over this Overview.
	const draft = overviewJson.drafts[1]!;
	const row = [...container.querySelectorAll<HTMLAnchorElement>("a.overview-waiting")].find((link) =>
		link.textContent?.includes(draft.title),
	);
	expect(row).toBeDefined();
	expect(taskRouteOf({ pathname: row!.pathname, search: row!.search })).toEqual({
		presentation: "page",
		taskId: draft.id,
	});
	await act(async () => {
		row!.click();
	});
	expect(dom.window.location.pathname).toBe("/");
	expect(new URLSearchParams(dom.window.location.search).get("task")).toBe(draft.id);
});
