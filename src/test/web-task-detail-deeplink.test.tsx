import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DuplicateRepairPlan } from "../core/duplicate-task-repair.ts";
import type { SearchResult, Task } from "../types/index.ts";
import { buildDependencyGraph } from "../utils/dependency-graph.ts";
import { isValidTaskId, resolveTaskById } from "../utils/task-id.ts";
import App from "../web/App.tsx";
import { findCombobox, readComboboxChoices, setNativeInputValue } from "./react-dom-input.ts";

const tasks: Task[] = [
	{
		id: "BACK-101",
		title: "Fix labels / café & docs?",
		status: "To Do",
		assignee: [],
		labels: ["web"],
		dependencies: [],
		createdDate: "2026-07-10",
		type: "Bug",
	},
	{
		id: "BACK-001.02",
		title: "Padded subtask",
		status: "To Do",
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "2026-07-10",
	},
	{
		id: "BACK-7",
		title: "Backlog task",
		status: "To Do",
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "2026-07-10",
	},
	{
		id: "JIRA-007",
		title: "Jira task",
		status: "To Do",
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "2026-07-10",
	},
	{
		id: "TASK-PREFIXED",
		title: "Legacy prefixed task",
		status: "To Do",
		assignee: [],
		labels: [],
		dependencies: [],
		createdDate: "2026-07-10",
	},
];

const searchResults: SearchResult[] = tasks.map((task) => ({ type: "task", task, score: 1 }));

const defaultConfig = {
	projectName: "Route QA",
	statuses: ["To Do", "In Progress", "Done"],
	labels: ["web"],
	types: ["Bug", "Feature", "Customer Request"],
	milestones: [],
	dateFormat: "YYYY-MM-DD",
	remoteOperations: false,
	prefixes: { task: "BACK" },
	zeroPaddedIds: 3,
};

let activeRoot: Root | null = null;
let activeDom: JSDOM | null = null;
const originalFetch = globalThis.fetch;
const originalWebSocket = globalThis.WebSocket;
const originalResizeObserver = globalThis.ResizeObserver;
const originalEvent = globalThis.Event;
const originalCustomEvent = globalThis.CustomEvent;
const originalElement = globalThis.Element;
const originalHTMLElement = globalThis.HTMLElement;
const originalFrame = globalThis.requestAnimationFrame;
const originalCancelFrame = globalThis.cancelAnimationFrame;
const originalNode = globalThis.Node;

const emptyDuplicatePlan = (): DuplicateRepairPlan => ({
	groups: [],
	crossBranchFindings: [],
	changes: [],
	references: [],
	referenceScanComplete: true,
	blockedReasons: [],
	repairable: false,
	fingerprint: "empty",
});
let controlledTimerCleanup: (() => void) | null = null;
const historyWaitCleanups = new Set<() => void>();

type FetchSettlePoint = "body" | "response";

type FetchExpectation = {
	label: string;
	match: (url: URL, init?: RequestInit) => boolean;
	manual?: boolean;
	settleOn?: FetchSettlePoint;
};

type FetchCall = FetchExpectation & {
	url: string;
	started: boolean;
	settled: boolean;
	readerDepth: number;
	response: Promise<Response>;
	resolveResponse: (response: Response) => void;
	settledSignal: Promise<void>;
	resolveSettled: () => void;
};

const fetchOperations = new Set<FetchOperation>();
let activeFetchOperation: FetchOperation | null = null;

class FetchOperation {
	label: string;
	expectations: FetchExpectation[];
	calls: FetchCall[] = [];
	startedSignals = new Map<string, { promise: Promise<void>; resolve: () => void }>();

	constructor(label: string, expectations: FetchExpectation[]) {
		if (activeFetchOperation) {
			throw new Error(`Cannot start fetch operation "${label}" while "${activeFetchOperation.label}" is active`);
		}
		this.label = label;
		this.expectations = expectations;
		for (const expectation of expectations) {
			let resolve = () => {};
			const promise = new Promise<void>((started) => {
				resolve = started;
			});
			this.startedSignals.set(expectation.label, { promise, resolve });
		}
		activeFetchOperation = this;
		fetchOperations.add(this);
	}

	start(url: URL, init?: RequestInit): FetchCall {
		const expectation = this.expectations.find(
			(candidate) => !this.calls.some((call) => call.label === candidate.label) && candidate.match(url, init),
		) ?? {
			label: `unplanned ${init?.method ?? "GET"} ${url.pathname}${url.search}`,
			match: () => true,
		};
		let resolveResponse = (_response: Response) => {};
		const response = new Promise<Response>((resolve) => {
			resolveResponse = resolve;
		});
		let resolveSettled = () => {};
		const settledSignal = new Promise<void>((resolve) => {
			resolveSettled = resolve;
		});
		const call: FetchCall = {
			...expectation,
			url: `${url.pathname}${url.search}`,
			started: true,
			settled: false,
			readerDepth: 0,
			response,
			resolveResponse,
			settledSignal,
			resolveSettled,
		};
		this.calls.push(call);
		this.startedSignals.get(call.label)?.resolve();
		return call;
	}

	trackResponse(call: FetchCall, response: Response): Response {
		if (call.settleOn === "response") this.markSettled(call);
		for (const readerName of ["json", "text"] as const) {
			const read = response[readerName].bind(response);
			response[readerName] = (async (...args: []) => {
				call.readerDepth += 1;
				try {
					return await read(...args);
				} finally {
					call.readerDepth -= 1;
					if (call.readerDepth === 0) this.markSettled(call);
				}
			}) as typeof response[typeof readerName];
		}
		return response;
	}

	markSettled(call: FetchCall) {
		if (call.settled) return;
		call.settled = true;
		call.resolveSettled();
	}

	async settle(...labels: string[]) {
		await Promise.all(
			labels.map((label) => {
				const signal = this.startedSignals.get(label);
				if (!signal) throw new Error(`Fetch operation "${this.label}" does not expect "${label}"`);
				return signal.promise;
			}),
		);
		const calls = labels.map((label) => {
			const call = this.calls.find((candidate) => candidate.label === label);
			if (!call) throw new Error(`Fetch operation "${this.label}" lost started call "${label}"`);
			return call;
		});
		await Promise.all(calls.map((call) => call.settledSignal));
	}

	respond(label: string, response: Response) {
		const call = this.calls.find((candidate) => candidate.label === label);
		if (!call) throw new Error(`Fetch operation "${this.label}" has not started "${label}"`);
		if (!call.manual) throw new Error(`Fetch call "${this.label}:${label}" is not manual`);
		call.resolveResponse(response);
	}

	finish() {
		if (activeFetchOperation === this) activeFetchOperation = null;
	}

	verifyDrained() {
		const missing = this.expectations.filter(
			(expectation) => !this.calls.some((call) => call.label === expectation.label),
		);
		const pending = this.calls.filter((call) => !call.settled);
		if (missing.length === 0 && pending.length === 0) return;
		const details = [
			...missing.map((expectation) => `missing ${expectation.label}`),
			...pending.map((call) => `pending ${call.label} (${call.url}, readers=${call.readerDepth})`),
		];
		throw new Error(`Fetch operation "${this.label}" was not drained: ${details.join(", ")}`);
	}

	cancel() {
		for (const signal of this.startedSignals.values()) signal.resolve();
		for (const call of this.calls) {
			if (call.manual) call.resolveResponse(json({ error: `Cancelled ${this.label}:${call.label}` }, 500));
			this.markSettled(call);
		}
		this.finish();
	}
}

const expectFetch = (
	label: string,
	path: string | RegExp,
	options: Pick<FetchExpectation, "manual" | "settleOn"> = {},
): FetchExpectation => ({
	label,
	match: (url) => (typeof path === "string" ? url.pathname === path : path.test(url.pathname)),
	...options,
});

const controlTimer = (delay: number) => {
	if (controlledTimerCleanup) throw new Error(`Cannot control ${delay}ms timer while another timer is controlled`);
	const callbacks = new Map<number, () => void>();
	let nextTimerId = -1;
	const originalSetTimeout = globalThis.setTimeout;
	const originalClearTimeout = globalThis.clearTimeout;
	globalThis.setTimeout = ((handler: Parameters<typeof setTimeout>[0], timeout?: number, ...args: unknown[]) => {
		if (timeout === delay && typeof handler === "function") {
			const timerId = nextTimerId;
			nextTimerId -= 1;
			callbacks.set(timerId, () => (handler as (...values: unknown[]) => void)(...args));
			return timerId as unknown as ReturnType<typeof setTimeout>;
		}
		return originalSetTimeout(handler, timeout, ...args as never[]);
	}) as typeof setTimeout;
	globalThis.clearTimeout = ((timerId) => {
		if (typeof timerId === "number" && callbacks.delete(timerId)) return;
		(originalClearTimeout as (handle: typeof timerId) => void)(timerId);
	}) as typeof clearTimeout;
	const restore = () => {
		globalThis.setTimeout = originalSetTimeout;
		globalThis.clearTimeout = originalClearTimeout;
		controlledTimerCleanup = null;
	};
	controlledTimerCleanup = restore;
	return {
		advance() {
			if (callbacks.size === 0) throw new Error(`No ${delay}ms timer was scheduled`);
			for (const callback of callbacks.values()) callback();
			callbacks.clear();
		},
		restore,
	};
};

const nextHistoryChange = (expectedPath?: string) => {
	const previousUrl = window.location.href;
	return new Promise<void>((resolve) => {
		const onPopState = () => {
			if (expectedPath ? window.location.pathname !== expectedPath : window.location.href === previousUrl) return;
			cleanup();
			resolve();
		};
		const cleanup = () => {
			window.removeEventListener("popstate", onPopState);
			historyWaitCleanups.delete(cleanup);
		};
		historyWaitCleanups.add(cleanup);
		window.addEventListener("popstate", onPopState);
	});
};

class FakeWebSocket {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSED = 3;
	static instances: FakeWebSocket[] = [];
	readyState = FakeWebSocket.OPEN;
	onopen: (() => void) | null = null;
	onclose: (() => void) | null = null;
	onerror: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;

	constructor() {
		FakeWebSocket.instances.push(this);
	}

	deliver(data: string) {
		if (!this.onmessage) throw new Error(`Cannot deliver ${data}: WebSocket message handler is not installed`);
		this.onmessage({ data });
	}

	disconnect() {
		this.readyState = FakeWebSocket.CLOSED;
		this.onclose?.();
	}

	close() {
		this.readyState = FakeWebSocket.CLOSED;
	}
}

const getAppDataWebSocket = (): FakeWebSocket => {
	const socket = FakeWebSocket.instances.findLast(
		(candidate) => candidate.readyState === FakeWebSocket.OPEN && candidate.onmessage !== null,
	);
	if (socket) return socket;
	const diagnostics = FakeWebSocket.instances
		.map(
			(candidate, index) =>
				`#${index} readyState=${candidate.readyState} onmessage=${candidate.onmessage ? "installed" : "missing"}`,
		)
		.join(", ");
	throw new Error(`No live App data WebSocket found; instances: ${diagnostics || "none"}`);
};

class FakeResizeObserver {
	disconnect() {}
	observe() {}
	unobserve() {}
}

const json = (data: unknown, status = 200) => Response.json(data, { status });

const resolveMockResponse = async (url: URL): Promise<Response> => {
		if (url.pathname === "/api/status") {
			return json({ initialized: true, projectPath: "/tmp/project" });
		}
		if (url.pathname === "/api/statuses") {
			return json(["To Do", "In Progress", "Done"]);
		}
		if (url.pathname === "/api/config") {
			return json(defaultConfig);
		}
		if (url.pathname === "/api/search") {
			return json(
				url.searchParams.has("query")
					? searchResults.map((result) => ({ ...result, score: 0.1 }))
					: searchResults,
			);
		}
		if (url.pathname === "/api/milestones" || url.pathname === "/api/milestones/archived") {
			return json([]);
		}
		if (url.pathname === "/api/tasks/duplicates") {
			return json(emptyDuplicatePlan());
		}
		if (url.pathname === "/api/project-file" && url.searchParams.get("path") === "src/linked.ts") {
			return json({ path: "src/current.ts", content: "linkedFileContent" });
		}
		if (url.pathname === "/api/version") {
			return json({ version: "test" });
		}
		if (url.pathname.startsWith("/api/task/")) {
			const routeId = decodeURIComponent(url.pathname.slice("/api/task/".length));
			if (routeId === "BACK-1") {
				return json({ error: "Active branch task identity collision" }, 409);
			}
			const resolution = resolveTaskById(tasks, routeId);
			if (resolution.status === "found") {
				return json(resolution.task);
			}
			if (resolution.status === "invalid") {
				return json({ error: `Invalid task ID: ${routeId}` }, 400);
			}
			return json({ error: `Task ${routeId} not found` }, resolution.status === "ambiguous" ? 409 : 404);
		}

		return json([]);
	};

const installFetchMock = () => {
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const value = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
		const url = new URL(value, window.location.origin);
		const operation = activeFetchOperation;
		const call = operation?.start(url, init);
		const response = call?.manual ? await call.response : await resolveMockResponse(url);
		return call && operation ? operation.trackResponse(call, response) : response;
	}) as typeof fetch;
};

const setupDom = (path: string) => {
	activeDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: `http://localhost${path}`,
		pretendToBeVisual: true,
	});
	globalThis.window = activeDom.window as unknown as Window & typeof globalThis;
	globalThis.document = activeDom.window.document;
	globalThis.navigator = activeDom.window.navigator;
	globalThis.localStorage = activeDom.window.localStorage;
	globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
	globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
	globalThis.Event = activeDom.window.Event;
	globalThis.CustomEvent = activeDom.window.CustomEvent;
	globalThis.Element = activeDom.window.Element;
	globalThis.HTMLElement = activeDom.window.HTMLElement;
	globalThis.requestAnimationFrame = activeDom.window.requestAnimationFrame.bind(activeDom.window);
	globalThis.cancelAnimationFrame = activeDom.window.cancelAnimationFrame.bind(activeDom.window);
	globalThis.Node = activeDom.window.Node;
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

	window.matchMedia = () =>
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
	window.scrollTo = () => {};
	window.confirm = () => true;

	const elementPrototype = window.HTMLElement.prototype as unknown as {
		attachEvent?: () => void;
		detachEvent?: () => void;
	};
	elementPrototype.attachEvent ??= () => {};
	elementPrototype.detachEvent ??= () => {};
	installFetchMock();
};

const renderApp = async (
	path: string,
	options: {
		afterInitialStatus?: (container: HTMLElement) => void | Promise<void>;
		beforeInitialStatus?: (container: HTMLElement) => void | Promise<void>;
		manualDuplicatePlan?: boolean;
		operationRef?: { current?: FetchOperation };
	} = {},
): Promise<HTMLElement> => {
	setupDom(path);
	const requestedUrl = new URL(path, window.location.origin);
	const pathname = requestedUrl.pathname;
	const routeMatch = pathname.match(/^\/(?:tasks|board)\/([^/]+)(?:\/[^/]+)?$/);
	const routeId = routeMatch?.[1]
		? decodeURIComponent(routeMatch[1])
		: requestedUrl.searchParams.get("task") || requestedUrl.searchParams.get("highlight")?.trim() || null;
	const controlledTimer = requestedUrl.searchParams.has("highlight") ? controlTimer(100) : null;
	const operation = new FetchOperation(`render ${path}`, [
		expectFetch("initial status", "/api/status"),
		expectFetch("initial search", "/api/search"),
		...(options.manualDuplicatePlan
			? [expectFetch("initial duplicate plan", "/api/tasks/duplicates", { manual: true })]
			: []),
		...(routeId && isValidTaskId(routeId)
			? [expectFetch("routed task", `/api/task/${encodeURIComponent(routeId)}`)]
			: []),
	]);
	if (options.operationRef) options.operationRef.current = operation;
	const container = document.getElementById("root");
	expect(container).toBeTruthy();
	activeRoot = createRoot(container as HTMLElement);
	await act(async () => {
		activeRoot?.render(
			<StrictMode>
				<App />
			</StrictMode>,
		);
		await Promise.resolve();
	});
	if (options.beforeInitialStatus) {
		await act(async () => options.beforeInitialStatus?.(container as HTMLElement));
	}
	await act(async () => operation.settle("initial status"));
	// Runs outside act so the callback can wrap its own act-based waits and then
	// observe flushed DOM state.
	if (options.afterInitialStatus) {
		await options.afterInitialStatus(container as HTMLElement);
	}
	await act(async () => operation.settle("initial search"));
	if (controlledTimer) {
		await act(async () => controlledTimer.advance());
		controlledTimer.restore();
	}
	if (routeId && isValidTaskId(routeId)) {
		await act(async () => operation.settle("routed task"));
	}
	operation.finish();
	return container as HTMLElement;
};

const runOperation = async (label: string, expectations: FetchExpectation[], trigger: () => void | Promise<void>) => {
	const operation = expectations.length > 0 ? new FetchOperation(label, expectations) : null;
	await act(async () => {
		await trigger();
		await Promise.resolve();
	});
	if (!operation) return;
	await act(async () => operation.settle(...expectations.map((expectation) => expectation.label)));
	operation.finish();
};

const click = async (element: Element, expectations: FetchExpectation[] = []) => {
	await runOperation(`click ${element.textContent?.trim() || element.tagName}`, expectations, () => {
		element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
	});
};

const clickWithHistory = async (element: Element, expectations: FetchExpectation[] = []) => {
	const expectedPath = window.location.pathname.startsWith("/board") ? "/board" : "/tasks";
	const navigated = nextHistoryChange(expectedPath);
	await click(element, expectations);
	await act(async () => navigated);
};

const setInputValue = async (input: HTMLInputElement, value: string, expectations: FetchExpectation[] = []) => {
	await runOperation(`set input to ${JSON.stringify(value)}`, expectations, () => {
		setNativeInputValue(input, value);
	});
};

const press = async (element: Element, key: string, init: KeyboardEventInit = {}) => {
	await act(async () => {
		(element as HTMLElement).focus();
		element.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, ...init }));
		await Promise.resolve();
	});
};

const pressWithHistory = async (element: Element, key: string, init: KeyboardEventInit = {}) => {
	const expectedPath = window.location.pathname.startsWith("/board") ? "/board" : "/tasks";
	const navigated = nextHistoryChange(expectedPath);
	await press(element, key, init);
	await act(async () => navigated);
};

const dropTaskIntoStatus = async (
	container: HTMLElement,
	taskId: string,
	sourceStatus: string,
	targetStatus: string,
	requestStarted: Promise<void> | undefined,
) => {
	const targetHeading = Array.from(container.querySelectorAll("h3")).find(
		(heading) => heading.textContent === targetStatus,
	);
	const targetColumn = targetHeading?.closest("[role='group']");
	expect(targetColumn).toBeTruthy();
	const dropEvent = new window.Event("drop", { bubbles: true, cancelable: true });
	Object.defineProperty(dropEvent, "dataTransfer", {
		value: {
			getData: (type: string) => (type === "text/plain" ? taskId : type === "text/status" ? sourceStatus : ""),
		},
	});
	await act(async () => {
		targetColumn?.dispatchEvent(dropEvent);
		await requestStarted;
	});
};

const pushRoute = async (path: string, expectations: FetchExpectation[] = []) => {
	await runOperation(`push route ${path}`, expectations, () => {
		window.history.pushState({}, "", path);
		window.dispatchEvent(new window.PopStateEvent("popstate"));
	});
};

const travel = async (direction: "back" | "forward", expectations: FetchExpectation[] = []) => {
	const navigated = nextHistoryChange();
	await runOperation(`history ${direction}`, expectations, async () => {
		window.history[direction]();
		await navigated;
	});
};

// The same task detail article is presented in the panel and on its dedicated page.
const taskPageOf = (container: HTMLElement) => container.querySelector<HTMLElement>("article");

const expandTaskButton = (container: HTMLElement) =>
	Array.from(taskPageOf(container)?.querySelectorAll("button") ?? []).find((button) => button.textContent?.trim() === "Expand");

const hasTaskPanelUrl = (pathname: string, id: string) =>
	window.location.pathname === pathname && new URLSearchParams(window.location.search).get("task") === id;

// The sidebar's Tasks entry, whose text is its label followed by the task count once the tasks have loaded.
const sidebarTasksLink = (container: HTMLElement) =>
	Array.from(container.querySelectorAll("nav a")).find((element) => /^Tasks\d*$/.test(element.textContent?.trim() ?? ""));

// The sidebar's button that opens search, and the search dialog, which is rendered into the body, outside the app's root.
const sidebarSearchButton = (container: HTMLElement) =>
	Array.from(container.querySelectorAll("button")).find((button) => button.textContent?.includes("Search or jump to"));
const searchDialog = () => document.querySelector<HTMLElement>("[role='dialog']");
const searchField = () => searchDialog()?.querySelector<HTMLInputElement>("input[role='combobox']");

/** Opens search from the focused sidebar button, types `text`, waits for the search and returns the result links. */
const searchFromSidebar = async (container: HTMLElement, text: string) => {
	const button = sidebarSearchButton(container) as HTMLButtonElement;
	button.focus();
	await click(button);
	await setInputValue(searchField() as HTMLInputElement, text, [expectFetch("dialog search", "/api/search")]);
	return Array.from(searchDialog()?.querySelectorAll<HTMLAnchorElement>("a[role='option']") ?? []);
};

const assertState = (predicate: () => boolean, message: string) => {
	expect(predicate(), message).toBe(true);
};

// The header indexing indicator appears 250ms after a loading message arrives and
// fades out 200ms after it clears; these waits let real timers cross those windows.
const waitForIndicatorAppearance = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 350));
	});
const waitForIndicatorExit = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 300));
	});

afterEach(async () => {
	const fetchErrors: Error[] = [];
	controlledTimerCleanup?.();
	for (const cleanup of historyWaitCleanups) cleanup();
	for (const operation of fetchOperations) {
		try {
			operation.verifyDrained();
		} catch (error) {
			fetchErrors.push(error as Error);
		}
	}
	await act(async () => {
		for (const operation of fetchOperations) operation.cancel();
		await Promise.resolve();
	});
	fetchOperations.clear();
	activeFetchOperation = null;
	if (activeRoot) {
		await act(async () => activeRoot?.unmount());
		activeRoot = null;
	}
	activeDom?.window.close();
	activeDom = null;
	globalThis.fetch = originalFetch;
	globalThis.WebSocket = originalWebSocket;
	globalThis.ResizeObserver = originalResizeObserver;
	globalThis.Event = originalEvent;
	globalThis.CustomEvent = originalCustomEvent;
	globalThis.Element = originalElement;
	globalThis.HTMLElement = originalHTMLElement;
	globalThis.requestAnimationFrame = originalFrame;
	globalThis.cancelAnimationFrame = originalCancelFrame;
	globalThis.Node = originalNode;
	FakeWebSocket.instances = [];
	if (fetchErrors.length > 0) throw new AggregateError(fetchErrors, "Fetch mock lifecycle verification failed");
});

describe("task detail routes", () => {
	it("preserves a retained Core phase when initial data loading starts after the socket connects", async () => {
		const phase = "Loading tasks from local and remote branches...";
		let observedWhileSearchPending = false;
		await renderApp("/board", {
			beforeInitialStatus: async () => {
				getAppDataWebSocket().deliver(JSON.stringify({ type: "loading", message: phase }));
				await Promise.resolve();
			},
			afterInitialStatus: async (rendered) => {
				await waitForIndicatorAppearance();
				observedWhileSearchPending = rendered.textContent?.includes(phase) ?? false;
			},
		});
		expect(observedWhileSearchPending).toBe(true);
	});

	it("does not duplicate a completed HTTP refresh when the loaded frame arrives later", async () => {
		await renderApp("/board");
		const dataSocket = getAppDataWebSocket();
		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "loading", message: "Loading local tasks..." }));
			await Promise.resolve();
		});

		const overlappingRefresh = new FetchOperation("HTTP refresh overlapping shared loading", [
			expectFetch("overlapping config", "/api/config"),
			expectFetch("overlapping search", "/api/search"),
		]);
		await act(async () => {
			dataSocket.deliver("config-updated");
			await Promise.resolve();
		});
		await act(async () => overlappingRefresh.settle("overlapping config", "overlapping search"));
		overlappingRefresh.finish();

		const duplicate = new FetchOperation("late loaded frame after initial reconciliation", []);
		await act(async () => {
			getAppDataWebSocket().deliver(JSON.stringify({ type: "loaded" }));
			await Promise.resolve();
		});
		await Promise.all(duplicate.calls.map((call) => call.settledSignal));
		expect(duplicate.calls.filter((call) => call.url.startsWith("/api/search"))).toHaveLength(0);
		duplicate.finish();
	});

	it("reconciles a passive client when another browser retry completes", async () => {
		const container = await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		const phase = "Loading tasks from local branches...";

		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "loading", message: phase }));
			await Promise.resolve();
		});
		await waitForIndicatorAppearance();
		expect(container.textContent).toContain(phase);

		const reconciliation = new FetchOperation("passive shared retry completion", [
			expectFetch("passive config", "/api/config"),
			expectFetch("passive search", "/api/search"),
		]);
		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "loaded" }));
			await Promise.resolve();
		});
		await act(async () => reconciliation.settle("passive config", "passive search"));
		reconciliation.finish();

		await waitForIndicatorExit();
		expect(container.textContent).not.toContain(phase);
		expect(container.querySelector("[aria-label='Loading tasks']")).toBeNull();
		expect(container.textContent).toContain(tasks[0]?.title ?? "");
	});

	it("does not duplicate an active data request when shared loading completes", async () => {
		await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		// A tasks-updated broadcast triggers the incremental refresh, which only
		// refetches the search corpus.
		const activeRefresh = new FetchOperation("active refresh during shared completion", [
			expectFetch("active search", "/api/search", { manual: true }),
		]);

		await act(async () => {
			dataSocket.deliver("tasks-updated");
			await Promise.resolve();
		});
		await activeRefresh.startedSignals.get("active search")?.promise;
		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "loading", message: "Loading local tasks..." }));
			dataSocket.deliver(JSON.stringify({ type: "loaded" }));
			await Promise.resolve();
		});
		expect(activeRefresh.calls.filter((call) => call.url === "/api/search?includeReadiness=true")).toHaveLength(1);

		await act(async () => {
			activeRefresh.respond("active search", json(searchResults));
			await activeRefresh.settle("active search");
		});
		activeRefresh.finish();
	});

	it("combines broadcasts during one board refresh into one final search", async () => {
		await renderApp("/board?lane=none");
		const socket = getAppDataWebSocket();
		const refresh = new FetchOperation("busy board", [
			expectFetch("first", "/api/search", { manual: true }),
			expectFetch("last", "/api/search", { manual: true }),
		]);
		await act(async () => socket.deliver("tasks-updated"));
		await act(async () => {
			socket.deliver("tasks-updated");
			socket.deliver("tasks-updated");
		});
		expect(refresh.calls).toHaveLength(1);
		await act(async () => {
			refresh.respond("first", json(searchResults));
			await refresh.settle("first");
		});
		await refresh.startedSignals.get("last")?.promise;
		await act(async () => {
			refresh.respond("last", json(searchResults));
			await refresh.settle("last");
		});
		refresh.finish();
	});

	it("reconciles protocol-only loading when the data socket closes", async () => {
		const container = await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		const phase = "Loading tasks from local branches...";
		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "loading", message: phase }));
			await Promise.resolve();
		});
		await waitForIndicatorAppearance();
		expect(container.textContent).toContain(phase);

		const recovery = new FetchOperation("protocol-only socket close recovery", []);
		await act(async () => {
			dataSocket.disconnect();
			await Promise.resolve();
		});
		await Promise.all(recovery.calls.map((call) => call.settledSignal));
		expect(recovery.calls.filter((call) => call.url === "/api/search?includeReadiness=true")).toHaveLength(1);
		expect(container.querySelector("[aria-label='Loading tasks']")).toBeNull();
		expect(container.textContent).toContain(tasks[0]?.title ?? "");
		recovery.finish();
	});

	it("clears a stale terminal error and shows cached content when indexing restarts", async () => {
		const container = await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "error", message: "corpus failed" }));
			await Promise.resolve();
		});
		expect(container.textContent).toContain("Failed to load tasks");

		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "loading", message: "Loading tasks from local branches..." }));
			await Promise.resolve();
		});
		expect(container.textContent).not.toContain("Failed to load tasks");
		expect(container.querySelector("[aria-label='Loading tasks']")).toBeNull();
		expect(container.textContent).toContain(tasks[0]?.title ?? "");
	});

	it("preserves a terminal shared error when the data socket closes", async () => {
		const container = await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		const error = "corpus failed";
		await act(async () => {
			dataSocket.deliver(JSON.stringify({ type: "loading", message: "Loading local tasks..." }));
			dataSocket.deliver(JSON.stringify({ type: "error", message: error }));
			await Promise.resolve();
		});
		expect(container.textContent).toContain("Failed to load tasks");
		expect(container.textContent).toContain(error);
		expect(container.textContent).toContain("Retry");

		const duplicate = new FetchOperation("terminal shared error socket close", []);
		await act(async () => {
			dataSocket.disconnect();
			await Promise.resolve();
		});
		expect(duplicate.calls).toHaveLength(0);
		expect(container.textContent).toContain("Failed to load tasks");
		expect(container.textContent).toContain(error);
		expect(container.textContent).toContain("Retry");
		duplicate.finish();
	});

	it("keeps a newer WebSocket-reconciled task when an earlier reorder response arrives late", async () => {
		const container = await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		const sourceTask = tasks[0];
		if (!sourceTask) throw new Error("Expected a source task");
		const staleResponseTask: Task = {
			...sourceTask,
			title: "Stale reorder response",
			status: "In Progress",
			ordinal: 2000,
		};
		const externallyEditedTask: Task = {
			...sourceTask,
			title: "Newer external edit",
			status: "In Progress",
			ordinal: 2500,
		};

		const reorder = new FetchOperation("delayed reorder response", [
			expectFetch("reorder response", "/api/tasks/reorder", { manual: true }),
		]);
		await dropTaskIntoStatus(
			container,
			sourceTask.id,
			"To Do",
			"In Progress",
			reorder.startedSignals.get("reorder response")?.promise,
		);
		reorder.finish();

		// The reconciliation edits an existing task, so the ID set is unchanged
		// and the duplicate repair plan is not refetched.
		const reconciliation = new FetchOperation("newer WebSocket reconciliation", [
			expectFetch("newer search", "/api/search", { manual: true }),
		]);
		await act(async () => {
			dataSocket.deliver("tasks-updated");
			await Promise.resolve();
		});
		await act(async () => {
			reconciliation.respond(
				"newer search",
				json([
					...searchResults.filter(
						(result) => result.type !== "task" || result.task.id !== externallyEditedTask.id,
					),
					{ type: "task", task: externallyEditedTask, score: 1 } satisfies SearchResult,
				]),
			);
			await reconciliation.settle("newer search");
		});
		reconciliation.finish();
		expect(container.textContent).toContain(externallyEditedTask.title);

		await act(async () => {
			reorder.respond(
				"reorder response",
				json({ success: true, task: staleResponseTask, changedTasks: [staleResponseTask] }),
			);
			await reorder.settle("reorder response");
		});

		expect(container.textContent).toContain(externallyEditedTask.title);
		expect(container.textContent).not.toContain(staleResponseTask.title);
	});

	it("applies every rebalanced task when the data WebSocket is disconnected", async () => {
		const container = await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		await act(async () => dataSocket.disconnect());
		const sourceTask = tasks[0];
		const siblingTask = tasks[1];
		if (!sourceTask || !siblingTask) throw new Error("Expected source and sibling tasks");
		const updatedSourceTask: Task = { ...sourceTask, ordinal: 2000 };
		const updatedSiblingTask: Task = { ...siblingTask, ordinal: 1000 };

		const reorder = new FetchOperation("disconnected WebSocket reorder response", [
			expectFetch("reorder response", "/api/tasks/reorder", { manual: true }),
		]);
		const requestStarted = reorder.startedSignals.get("reorder response")?.promise;
		await dropTaskIntoStatus(container, sourceTask.id, "To Do", "To Do", requestStarted);
		await act(async () => {
			reorder.respond(
				"reorder response",
				json({
					success: true,
					task: updatedSourceTask,
					changedTasks: [updatedSourceTask, updatedSiblingTask],
				}),
			);
			await reorder.settle("reorder response");
		});
		reorder.finish();

		const targetHeading = Array.from(container.querySelectorAll("h3")).find(
			(heading) => heading.textContent === "To Do",
		);
		const targetColumn = targetHeading?.closest("[role='group']");
		const visibleTaskTitles = Array.from(targetColumn?.querySelectorAll("[draggable='true'] h4") ?? []).map(
			(element) => element.textContent,
		);
		expect(visibleTaskTitles.slice(0, 2)).toEqual([siblingTask.title, sourceTask.title]);
	});

	it.each(["In Progress", "Done"])("refreshes readiness when moving a blocker to %s with a disconnected socket", async (status) => {
		const container = await renderApp("/board?lane=none");
		const dataSocket = getAppDataWebSocket();
		const [sourceTask, siblingTask] = tasks;
		if (!sourceTask || !siblingTask) throw new Error("Expected blocker and dependent tasks");
		const moved = { ...sourceTask, status };
		const finish = new FetchOperation("disconnected status change", [
			expectFetch("move", "/api/tasks/reorder", { manual: true }),
			expectFetch("read readiness", "/api/search", { manual: true }),
		]);
		await dropTaskIntoStatus(container, sourceTask.id, "To Do", status, finish.startedSignals.get("move")?.promise);
		await act(async () => dataSocket.disconnect());
		await act(async () => {
			finish.respond("move", json({ success: true, task: moved, changedTasks: [moved] }));
			await finish.settle("move");
			await finish.startedSignals.get("read readiness")?.promise;
			const results = searchResults.map((result) => {
				if (result.type !== "task") return result;
				if (result.task.id === moved.id) return { ...result, task: { ...moved, isReady: false } };
				if (result.task.id === siblingTask.id) {
					return { ...result, task: { ...siblingTask, dependencies: [sourceTask.id], isReady: status === "Done" } };
				}
				return result;
			});
			finish.respond("read readiness", json(results));
			await finish.settle("read readiness");
		});
		finish.finish();

		const ready = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Ready");
		if (!ready) throw new Error("Ready control missing");
		await click(ready);
		expect(Boolean(container.querySelector(`[aria-label="Open ${siblingTask.id}: ${siblingTask.title}"]`))).toBe(status === "Done");
		expect(container.querySelector(`[aria-label^="Open ${sourceTask.id}:"]`)).toBeNull();
	});

	it("opens the task panel on the board and closes it with browser Back", async () => {
		const container = await renderApp("/board");
		assertState(() => container.textContent?.includes(tasks[0]?.title ?? "") ?? false, "board task");
		expect(window.location.pathname).toBe("/board");
		const tasksLink = sidebarTasksLink(container);
		expect(tasksLink?.getAttribute("href")).toBe("/board");
		expect(tasksLink?.getAttribute("aria-current")).toBe("page");

		const title = Array.from(container.querySelectorAll("h4")).find((element) => element.textContent === tasks[0]?.title);
		const card = title?.closest("[draggable='true']");
		expect(card).toBeTruthy();
		await click(card as HTMLElement, [expectFetch("opened task", "/api/task/BACK-101")]);

		assertState(
			() =>
				hasTaskPanelUrl("/board", "BACK-101") &&
				Boolean(taskPageOf(container)),
			"board with its task panel open",
		);

		await travel("back");
		assertState(
			() => window.location.pathname === "/board" && taskPageOf(container) === null,
			"Back to the canonical board",
		);
	});

	it("reads a graph link once, keeps the linked editor mounted and guards Back to the source page", async () => {
		const foundation: Task = {
			id: "BACK-201",
			title: "Graph foundation",
			status: "To Do",
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: "2026-07-10",
		};
		const follower: Task = {
			id: "BACK-202",
			title: "Graph follower",
			status: "To Do",
			assignee: [],
			labels: [],
			dependencies: ["BACK-201"],
			createdDate: "2026-07-10",
		};
		const corpus = { tasks: [foundation, follower], archivedTasks: [], statuses: defaultConfig.statuses };
		// The /api/task fixtures are details carrying their graphs; the search results stay plain
		// list records, exactly as the real endpoints answer.
		const detailFoundation = Object.assign({}, foundation, {
			dependencyGraph: buildDependencyGraph(foundation, corpus),
		});
		const detailFollower = Object.assign({}, follower, { dependencyGraph: buildDependencyGraph(follower, corpus) });
		tasks.push(detailFoundation, detailFollower);
		const addedResults: SearchResult[] = [
			{ type: "task", task: foundation, score: 1 },
			{ type: "task", task: follower, score: 1 },
		];
		searchResults.push(...addedResults);

		try {
			const container = await renderApp("/board/BACK-201");
			const link = taskPageOf(container)!.querySelector('a[aria-label="Open BACK-202: Graph follower"]');
			expect(link).toBeTruthy();

			const operation = new FetchOperation("graph link navigation", [
				expectFetch("linked task", "/api/task/BACK-202"),
			]);
			await act(async () => {
				(link as HTMLElement).dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
				await Promise.resolve();
			});
			await act(async () => operation.settle("linked task"));
			// Give a redundant page-sync refetch every chance to fire before counting requests. The
			// sync effect compares the previous task's record against the newly opened one; only
			// matching task IDs may trigger a follow-up detail read.
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 25));
			});
			operation.finish();
			const detailFetches = operation.calls.filter((call) => call.url.startsWith("/api/task/"));
			expect(detailFetches.map((call) => call.url)).toEqual(["/api/task/BACK-202"]);
			const linked = () => container.querySelector<HTMLElement>("article[aria-label^='BACK-202:']");
			const edit = Array.from(linked()!.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Edit")!;
			await click(edit);
			const title = linked()!.querySelector<HTMLInputElement>("input[aria-label='Title']")!;
			await setInputValue(title, "Unsaved graph edit");
			await click(Array.from(linked()!.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Expand")!);
			expect(window.location.pathname).toStartWith("/board/BACK-202/");
			expect(linked()!.contains(title)).toBe(true);
			await click(linked()!.querySelector<HTMLButtonElement>("button[aria-label='Collapse']")!);
			const back = Array.from(linked()!.querySelectorAll("button")).find((button) => button.textContent?.includes("Back to BACK-201"))!;
			window.confirm = () => false;
			await click(back);
			expect(linked()!.contains(title)).toBe(true);
			window.confirm = () => true;
			const returned = nextHistoryChange("/board/BACK-201");
			await click(back);
			await act(async () => returned);
			expect(window.location.pathname + window.location.search).toBe("/board/BACK-201");
			expect(linked()).toBeNull();
			expect(link?.isConnected).toBe(true);
		} finally {
			tasks.splice(tasks.indexOf(detailFoundation), 1);
			tasks.splice(tasks.indexOf(detailFollower), 1);
			for (const result of addedResults) searchResults.splice(searchResults.indexOf(result), 1);
		}
	});

	it("opens the searched task after expanding a reference, regardless of earlier panel history", async () => {
		const first = tasks[0]!;
		const second = tasks[1]!;
		const originalFirst = first.dependencies;
		const originalSecond = second.dependencies;
		first.dependencies = [second.id];
		second.dependencies = ["BACK-7"];
		try {
			const container = await renderApp("/tasks?task=BACK-101");
			const openReference = async (id: string) => {
				const link = taskPageOf(container)!.querySelector<HTMLAnchorElement>(`a[aria-label^="Open ${id}:"]`);
				await click(link!, [expectFetch("opened reference", "/api/task/" + id)]);
			};
			await openReference(second.id);
			await click(expandTaskButton(container)!);
			await openReference("BACK-7");
			const panel = container.querySelector("article[aria-label^='BACK-7:']")!;
			expect(panel.textContent).toContain("Back to BACK-001.02");
			await click(Array.from(panel.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Expand")!);

			const results = await searchFromSidebar(container, "Jira");
			const jira = results.find((link) => link.textContent?.includes("Jira task"));
			await click(jira!, [expectFetch("selected search result", "/api/task/JIRA-007")]);
			expect(window.location.pathname).toStartWith("/tasks/JIRA-007/");
			expect(taskPageOf(container)?.getAttribute("aria-label")).toContain("JIRA-007");
			expect(container.querySelector("article[aria-label^='BACK-7:']")).toBeNull();
		} finally {
			first.dependencies = originalFirst;
			second.dependencies = originalSecond;
		}
	});

	it("keeps every key typed into the task search while the URL follows", async () => {
		const container = await renderApp("/tasks");
		const field = container.querySelector("input[aria-label='Search tasks']") as HTMLInputElement;

		// Each key lands on the field as it is when the key arrives, before React has rendered the previous one.
		await act(async () => {
			for (const key of "lab") setNativeInputValue(field, `${field.value}${key}`);
			await Promise.resolve();
		});

		expect(field.value).toBe("lab");
		expect(new URLSearchParams(window.location.search).get("search")).toBe("lab");
	});

	it("preserves a type filter through board task Back, Forward, and close navigation", async () => {
		const container = await renderApp("/board?type=bug&lane=none");
		assertState(
			() =>
				new URLSearchParams(window.location.search).get("type") === "Bug" &&
				(container.textContent?.includes(tasks[0]?.title ?? "") ?? false),
			"canonical filtered board",
		);
		const filteredSearch = window.location.search;

		const title = Array.from(container.querySelectorAll("h4")).find((element) => element.textContent === tasks[0]?.title);
		const card = title?.closest("[draggable='true']");
		expect(card).toBeTruthy();
		await click(card as HTMLElement, [expectFetch("opened task", "/api/task/BACK-101")]);

		assertState(
			() =>
				hasTaskPanelUrl("/board", "BACK-101") &&
				Boolean(taskPageOf(container)),
			"filtered board task route",
		);
		expect(new URLSearchParams(window.location.search).get("type")).toBe("Bug");

		await travel("back");
		assertState(
			() => window.location.pathname === "/board" && taskPageOf(container) === null,
			"filtered board Back",
		);
		expect(window.location.search).toBe(filteredSearch);

		await travel("forward", [expectFetch("reopened task", "/api/task/BACK-101")]);
		assertState(
			() =>
				hasTaskPanelUrl("/board", "BACK-101") &&
				Boolean(taskPageOf(container)),
			"filtered board Forward",
		);
		expect(new URLSearchParams(window.location.search).get("type")).toBe("Bug");

		await clickWithHistory(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);
		assertState(
			() => window.location.pathname === "/board" && taskPageOf(container) === null,
			"filtered board close",
		);
		expect(window.location.search).toBe(filteredSearch);
	});

	it.each([
		{ origin: "/board?label=web&lane=none", expand: false },
		{ origin: "/milestones", expand: true },
	])("closes a shared panel back to $origin (expanded: $expand)", async ({ origin, expand }) => {
		const panelUrl = new URL(origin, "http://localhost");
		panelUrl.searchParams.set("task", "BACK-101");
		const container = await renderApp(panelUrl.pathname + panelUrl.search);
		expect(taskPageOf(container)?.getAttribute("aria-label")).toContain("Fix labels");
		const expandButton = expandTaskButton(container);
		expect(expandButton).toBeTruthy();

		if (expand) {
			await click(expandButton as HTMLButtonElement);
			expect(window.location.pathname).toBe("/board/BACK-101/fix-labels-caf-docs");
		}
		await click(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);
		expect(taskPageOf(container)).toBeNull();
		expect(window.location.pathname + window.location.search).toBe(origin);
	});

	it("expands a panel to its link's dedicated page, keeps edits, and closes to the same list", async () => {
		const container = await renderApp("/tasks?label=web");
		const link = container.querySelector<HTMLAnchorElement>("a[aria-label^='Open BACK-101:']");
		const dedicatedPath = "/tasks/BACK-101/fix-labels-caf-docs?label=web";
		expect(link?.getAttribute("href")).toBe(dedicatedPath);
		await click(link as HTMLAnchorElement, [expectFetch("opened panel task", "/api/task/BACK-101")]);
		expect(hasTaskPanelUrl("/tasks", "BACK-101")).toBe(true);

		const edit = Array.from(taskPageOf(container)?.querySelectorAll("button") ?? []).find(
			(button) => button.textContent?.trim() === "Edit",
		);
		await click(edit as HTMLButtonElement);
		const titleField = () => taskPageOf(container)?.querySelector<HTMLInputElement>("input[aria-label='Title']");
		const title = titleField()!;
		await setInputValue(title, "Unsaved panel edit");
		title.setSelectionRange(2, 6);
		const body = title.closest("article")!.querySelector<HTMLElement>("[data-panel-scroll-body]")!;
		body.scrollTop = 137;
		body.dispatchEvent(new window.Event("scroll"));

		const prompts: string[] = [];
		window.confirm = (message) => {
			prompts.push(String(message));
			return true;
		};
		await click(expandTaskButton(container) as HTMLButtonElement);
		expect(window.location.pathname + window.location.search).toBe(dedicatedPath);
		expect(expandTaskButton(container)).toBeUndefined();
		const expectSameEditor = () => {
			expect(titleField()).toBe(title);
			expect(title.value).toBe("Unsaved panel edit");
			expect([title.selectionStart, title.selectionEnd]).toEqual([2, 6]);
			expect(body.scrollTop).toBe(137);
			expect(prompts).toHaveLength(0);
		};
		expectSameEditor();

		await click(container.querySelector<HTMLButtonElement>("button[aria-label='Collapse']")!);
		expect(hasTaskPanelUrl("/tasks", "BACK-101")).toBe(true);
		expectSameEditor();
		await click(expandTaskButton(container)!);

		await clickWithHistory(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);
		expect(prompts).toHaveLength(1);
		expect(window.location.pathname + window.location.search).toBe("/tasks?label=web");
		expect(taskPageOf(container)).toBeNull();
	});

	it("keeps edits when expanding a panel opened through a short task ID", async () => {
		const container = await renderApp("/tasks?task=101");
		const edit = Array.from(taskPageOf(container)?.querySelectorAll("button") ?? []).find(
			(button) => button.textContent?.trim() === "Edit",
		);
		await click(edit as HTMLButtonElement);
		const titleField = () => taskPageOf(container)?.querySelector<HTMLInputElement>("input[aria-label='Title']");
		await setInputValue(titleField() as HTMLInputElement, "Unsaved title from an alias");

		await click(expandTaskButton(container) as HTMLButtonElement);
		expect(window.location.pathname).toStartWith("/tasks/");
		expect(titleField()?.value).toBe("Unsaved title from an alias");
	});

	it("preserves a type filter when closing a direct board task route", async () => {
		const container = await renderApp("/board/BACK-101/fix-labels-caf-docs?type=Bug&lane=none");
		assertState(() => Boolean(taskPageOf(container)), "direct filtered board task");

		await click(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);
		assertState(
			() => window.location.pathname === "/board" && taskPageOf(container) === null,
			"direct filtered board close",
		);
		expect(window.location.search).toBe("?type=Bug&lane=none");
	});

	it("keeps the latest config and tasks when overlapping refreshes resolve out of order", async () => {
		const container = await renderApp("/board?type=Customer%20Request");
		const dataSocket = getAppDataWebSocket();
		expect(new URLSearchParams(window.location.search).get("type")).toBe("Customer Request");

		const customerTask: Task = {
			id: "BACK-202",
			title: "Newest customer request",
			status: "To Do",
			assignee: [],
			labels: ["web"],
			dependencies: [],
			createdDate: "2026-07-10",
			type: "Customer Request",
		};

		const staleRefresh = new FetchOperation("stale config refresh", [
			expectFetch("stale config", "/api/config", { manual: true }),
			expectFetch("stale search", "/api/search"),
		]);
		await act(async () => {
			dataSocket.deliver("config-updated");
			await Promise.resolve();
		});
		staleRefresh.finish();

		// The newer refresh rides a tasks-updated broadcast, so it is incremental
		// and leaves config alone; the stale full refresh must still lose.
		const newerRefresh = new FetchOperation("newer task refresh", [
			expectFetch("newer search", "/api/search", { manual: true }),
		]);
		await act(async () => {
			dataSocket.deliver("tasks-updated");
			await Promise.resolve();
		});
		await act(async () => {
			newerRefresh.respond(
				"newer search",
				json([{ type: "task", task: customerTask, score: 1 } satisfies SearchResult]),
			);
			await newerRefresh.settle("newer search");
		});
		newerRefresh.finish();

		expect(container.textContent).toContain(customerTask.title);
		expect(new URLSearchParams(window.location.search).get("type")).toBe("Customer Request");

		await act(async () => {
			staleRefresh.respond("stale config", json({ ...defaultConfig, types: ["Bug"] }));
			await staleRefresh.settle("stale config", "stale search");
		});

		expect(container.textContent).toContain(customerTask.title);
		expect(container.textContent).not.toContain(tasks[0]?.title ?? "");
		expect(new URLSearchParams(window.location.search).get("type")).toBe("Customer Request");
		await click(container.querySelector("button[aria-controls='task-filters']") as HTMLButtonElement);
		const typeSelect = findCombobox(container, "Filter by type");
		expect(readComboboxChoices(typeSelect).map((option) => option.value)).toContain("Customer Request");
	});

	it("keeps a filtered board query when a search result opens and closes", async () => {
		const container = await renderApp("/board?type=bug&lane=none");
		assertState(
			() =>
				new URLSearchParams(window.location.search).get("type") === "Bug" &&
				(container.textContent?.includes(tasks[0]?.title ?? "") ?? false),
			"filtered board before search",
		);
		const filteredSearch = window.location.search;
		const resultLink = (await searchFromSidebar(container, "Fix labels")).find(
			(link) => link.textContent?.includes(tasks[0]?.title ?? "") ?? false,
		);
		expect(resultLink?.getAttribute("href")).toContain(filteredSearch);
		await click(resultLink as HTMLAnchorElement, [expectFetch("opened search result", "/api/task/BACK-101")]);

		assertState(
			() =>
				hasTaskPanelUrl("/board", "BACK-101") &&
				Boolean(taskPageOf(container)),
			"search result over the filtered board",
		);
		expect(searchDialog()).toBeNull();
		expect(new URLSearchParams(window.location.search).get("type")).toBe("Bug");

		await clickWithHistory(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);
		assertState(
			() => window.location.pathname === "/board" && taskPageOf(container) === null,
			"return to filtered board after search",
		);
		expect(window.location.search).toBe(filteredSearch);
		// Search closed as the task opened, giving focus back to the button that opened it, so the task gives focus back to
		// that button when it closes.
		expect(document.activeElement).toBe(sidebarSearchButton(container) as HTMLButtonElement);
	});

	// The Tasks page beneath tidies the spelling of its filters, but not while a task is open over it: that would replace
	// the task's address and close the task.
	for (const path of [
		"/tasks/BACK-101?labels=web,docs",
		"/board/BACK-101/fix-labels-caf-docs?status=to%20do",
		"/board/BACK-101?priority=HIGH",
	]) {
		it(`keeps a direct task link open when the Tasks page beneath would tidy its query: ${path}`, async () => {
			const container = await renderApp(path);
			await act(async () => {
				await Promise.resolve();
			});

			expect(taskPageOf(container)?.getAttribute("aria-label")).toContain(tasks[0]?.title ?? "");
			expect(`${window.location.pathname}${window.location.search}`).toBe(path);
		});
	}

	it("tidies the query of a direct task link once the task closes to the Tasks page", async () => {
		const container = await renderApp("/tasks/BACK-101?status=to%20do&label=web&label=docs");
		await click(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);

		expect(taskPageOf(container)).toBeNull();
		expect(window.location.pathname).toBe("/tasks");
		expect(new URLSearchParams(window.location.search).getAll("status")).toEqual(["To Do"]);
		expect(new URLSearchParams(window.location.search).getAll("label")).toEqual(["web", "docs"]);
	});

	it("cancels only the promote form on Escape and returns to the answer", async () => {
		const task = tasks[0]!;
		task.questions = [{ index: 1, body: "Which **date**?", createdDate: "2026-03-01", answers: [{ body: "Today", createdDate: "2026-03-02" }, { body: "Use `UTC` tomorrow", createdDate: "2026-03-03" }] }];
		try {
			const container = await renderApp("/tasks?task=BACK-101");
			const promote = () => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "A2 · Promote to project decision");
			expect(container.querySelector("#q1 strong")?.textContent).toBe("date");
			expect(container.querySelector("#q1 code")?.textContent).toBe("UTC");
			expect(container.querySelector("#q1 textarea[aria-label='Answer Q1']")).toBeTruthy();
			await click(promote()!);
			expect(container.querySelector<HTMLTextAreaElement>("form[aria-label='Promote to project decision'] textarea")?.value).toBe("Use `UTC` tomorrow");
			const title = container.querySelector<HTMLInputElement>("form[aria-label='Promote to project decision'] input")!;
			expect(document.activeElement).toBe(title);
			await press(title, "Escape");
			expect(title.isConnected).toBe(false);
			expect(taskPageOf(container)).toBeTruthy();
			expect(document.activeElement).toBe(promote()!);
		} finally {
			delete task.questions;
		}
	});

	it("keeps a typed answer on Escape until the answer is empty", async () => {
		const task = tasks[0]!;
		task.questions = [{ index: 1, body: "Which date?", createdDate: "2026-03-01", answers: [] }];
		try {
			const container = await renderApp("/tasks?task=BACK-101");
			const answer = container.querySelector<HTMLTextAreaElement>("textarea[aria-label='Answer Q1']")!;
			await act(async () => setNativeInputValue(answer, "Today"));
			await press(answer, "Escape");
			expect(answer.isConnected).toBe(true);
			expect(answer.value).toBe("Today");
			await act(async () => setNativeInputValue(answer, ""));
			await press(answer, "Escape");
			expect(taskPageOf(container)).toBeNull();
		} finally {
			delete task.questions;
		}
	});

	it("returns focus to Needs feedback when a live answer removes the row that opened the task", async () => {
		const task = tasks[0];
		const savedResult = searchResults[0];
		if (!task || !savedResult) throw new Error("Missing test task");
		const question = { index: 1, body: "Which date?", createdDate: "2026-03-01", answers: [] };
		task.questions = [question];
		try {
			const container = await renderApp("/tasks?needsFeedback=true");
			const opener = Array.from(container.querySelectorAll("a")).find(link => link.textContent === task.title);
			if (!opener) throw new Error("Missing feedback task link");
			const page = opener.closest("main");
			opener.focus();
			await click(opener, [expectFetch("opened task", "/api/task/BACK-101")]);
			expect(document.activeElement?.id).toBe("q1");
			// Beside its title the open task shows the open-questions mark as a button named in the wording of rows and cards.
			const buttonNames = Array.from(taskPageOf(container)?.querySelectorAll("button") ?? [], (button) => button.textContent);
			expect(buttonNames).toContain("1 open question");
			searchResults[0] = { type: "task", task: { ...task, questions: [{ ...question, answers: [{ body: "Today", createdDate: "2026-03-02" }] }] }, score: 1 };
			await runOperation("refreshed feedback", [expectFetch("search", "/api/search")], () => getAppDataWebSocket().deliver("tasks-updated"));
			expect(opener.isConnected).toBe(false);
			await travel("back");
			expect(window.location.search).toBe("?needsFeedback=true");
			expect(document.activeElement).toBe(page);
		} finally {
			delete task.questions;
			searchResults[0] = savedResult;
		}
	});

	it("keeps the filtered list mounted through panel Back, Forward, and Escape", async () => {
		const container = await renderApp("/tasks?status=To%20Do");
		assertState(() => container.textContent?.includes(tasks[0]?.title ?? "") ?? false, "task list");
		const ownerDocument = container.ownerDocument;

		// The expanded sidebar must not claim focus on mount.
		expect(ownerDocument.activeElement).not.toBe(sidebarSearchButton(container));

		// The collapsed sidebar's search icon opens search, and Escape gives focus back to the icon.
		const collapseButton = container.querySelector("button[aria-label='Collapse sidebar']");
		expect(collapseButton).toBeTruthy();
		await click(collapseButton as HTMLButtonElement);
		const collapsedSearch = container.querySelector<HTMLButtonElement>("button[title='Search (⌘K)']");
		expect(collapsedSearch).toBeTruthy();
		collapsedSearch?.focus();
		await click(collapsedSearch as HTMLButtonElement);
		expect(ownerDocument.activeElement).toBe(searchField() as HTMLInputElement);
		await press(searchField() as HTMLInputElement, "Escape");
		expect(searchDialog()).toBeNull();
		expect(ownerDocument.activeElement).toBe(collapsedSearch);

		// Ctrl+K opens it too, and the sidebar stays collapsed.
		await press(ownerDocument.body, "k", { ctrlKey: true });
		expect(ownerDocument.activeElement).toBe(searchField() as HTMLInputElement);
		expect(container.querySelector("button[aria-label='Expand sidebar']")).toBeTruthy();
		await press(searchField() as HTMLInputElement, "Escape");

		// Expanding the sidebar leaves focus on the button that expanded it.
		const expandButton = container.querySelector<HTMLButtonElement>("button[aria-label='Expand sidebar']");
		expandButton?.focus();
		await click(expandButton as HTMLButtonElement);
		expect(expandButton?.getAttribute("aria-label")).toBe("Collapse sidebar");
		expect(ownerDocument.activeElement).toBe(expandButton);

		const title = Array.from(container.querySelectorAll("a")).find(
			(element) => element.textContent === tasks[0]?.title,
		);
		expect(title).toBeTruthy();
		(title as HTMLAnchorElement).focus();
		await click(title as HTMLAnchorElement, [expectFetch("opened task", "/api/task/BACK-101")]);

		assertState(
			() =>
				hasTaskPanelUrl("/tasks", "BACK-101") &&
				taskPageOf(container) !== null,
			"stable task route and task page",
		);
		const taskPage = taskPageOf(container);
		expect(ownerDocument.activeElement).toBe(taskPage);
		expect(new URLSearchParams(window.location.search).get("status")).toBe("To Do");
		// The list stays mounted beneath the page, out of reach until the page closes.
		expect(title?.closest("[inert]")).toBeTruthy();

		// The task is a page of the app, not a dialog, so the search shortcut still opens search over it. Escape closes
		// search, not the task, and gives focus back to the task.
		await press(taskPage as HTMLElement, "k", { ctrlKey: true });
		expect(ownerDocument.activeElement).toBe(searchField() as HTMLInputElement);
		await press(searchField() as HTMLInputElement, "Escape");
		expect(taskPageOf(container)).toBe(taskPage);
		expect(ownerDocument.activeElement).toBe(taskPage);

		await travel("back");
		assertState(
			() => window.location.pathname === "/tasks" && taskPageOf(container) === null,
			"Back to close the task page",
		);
		// The very link that opened the task has focus again: the list was never rebuilt, so its open groups and
		// scroll position are as the person left them.
		expect(ownerDocument.activeElement).toBe(title as HTMLAnchorElement);
		expect(title?.closest("[inert]")).toBeNull();

		await travel("forward", [expectFetch("reopened task", "/api/task/BACK-101")]);
		assertState(
			() =>
				hasTaskPanelUrl("/tasks", "BACK-101") &&
				taskPageOf(container) !== null,
			"Forward to reopen the task page",
		);
		expect(ownerDocument.activeElement).toBe(taskPageOf(container));

		await pressWithHistory(taskPageOf(container) as HTMLElement, "Escape");
		assertState(
			() => window.location.pathname === "/tasks" && taskPageOf(container) === null,
			"Escape to return to the list",
		);
		expect(ownerDocument.activeElement).toBe(title as HTMLAnchorElement);
	});

	it("opens a subtask from its parent's Subtasks tree and closes back to the filtered list", async () => {
		const parent: Task = {
			id: "BACK-301",
			title: "Tree parent",
			status: "To Do",
			assignee: [],
			labels: ["web"],
			dependencies: [],
			createdDate: "2026-07-10",
		};
		const subtask: Task = { ...parent, id: "BACK-301.1", title: "Tree child", parentTaskId: "BACK-301" };
		tasks.push(parent, subtask);
		const addedResults: SearchResult[] = [
			{ type: "task", task: parent, score: 1 },
			{ type: "task", task: subtask, score: 1 },
		];
		searchResults.push(...addedResults);

		try {
			const container = await renderApp("/tasks?label=web");
			assertState(() => container.textContent?.includes(parent.title) ?? false, "filtered list");
			const title = container.querySelector<HTMLAnchorElement>("a[aria-label='Open BACK-301: Tree parent']");
			expect(title).toBeTruthy();
			(title as HTMLAnchorElement).focus();
			await click(title as HTMLAnchorElement, [expectFetch("opened parent", "/api/task/BACK-301")]);
			assertState(
				() => hasTaskPanelUrl("/tasks", "BACK-301") && taskPageOf(container) !== null,
				"parent task page",
			);

			const page = taskPageOf(container) as HTMLElement;
			const subtaskTitle = page.querySelector("a[aria-label='Open BACK-301.1: Tree child']");
			expect(subtaskTitle).toBeTruthy();
			await click(subtaskTitle as HTMLElement, [expectFetch("opened subtask", "/api/task/BACK-301.1")]);
			assertState(
				() =>
					hasTaskPanelUrl("/tasks", "BACK-301.1") &&
					taskPageOf(container)?.getAttribute("aria-label")?.includes("Tree child") === true,
				"subtask page",
			);
			expect(new URLSearchParams(window.location.search).get("label")).toBe("web");

			await pressWithHistory(taskPageOf(container) as HTMLElement, "Escape");
			assertState(
				() => window.location.pathname === "/tasks" && taskPageOf(container) === null,
				"closed back to the list",
			);
			expect(window.location.search).toBe("?label=web");
			expect(container.ownerDocument.activeElement).toBe(title);
		} finally {
			tasks.splice(tasks.indexOf(parent), 1);
			tasks.splice(tasks.indexOf(subtask), 1);
			for (const result of addedResults) searchResults.splice(searchResults.indexOf(result), 1);
		}
	});

	for (const scenario of [
		{
			name: "a missing task",
			path: "/tasks/BACK-999/missing",
			message: 'Task "BACK-999" was not found.',
		},
		{
			name: "an ambiguous task",
			path: "/tasks/7/ambiguous",
			message: 'Task "7" is ambiguous. Repair duplicate task IDs before opening this link.',
		},
		{
			name: "an active-branch collision",
			path: "/tasks/BACK-1/collision-shadow",
			message: 'Task "BACK-1" is ambiguous. Repair duplicate task IDs before opening this link.',
		},
	]) {
		it(`clears the previous task page when routing to ${scenario.name} and preserves Back`, async () => {
			const container = await renderApp("/tasks/BACK-101/original");
			assertState(() => Boolean(taskPageOf(container)), "initial routed task page");
			expect(taskPageOf(container)?.getAttribute("aria-label")).toContain(tasks[0]?.title ?? "");
			expect(container.ownerDocument.activeElement).toBe(taskPageOf(container));

			const scenarioId = scenario.path.split("/")[2] ?? "";
			await pushRoute(scenario.path, [
				expectFetch("failed routed task", `/api/task/${encodeURIComponent(scenarioId)}`),
			]);
			assertState(
				() => window.location.pathname === "/tasks" && Boolean(container.querySelector("[role='alert']")),
				`${scenario.name} route fallback`,
			);
			const alert = container.querySelector("[role='alert']");
			expect(taskPageOf(container)).toBeNull();
			expect(alert?.textContent).toContain(scenario.message);
			expect(container.ownerDocument.activeElement).toBe(alert);

			await travel("back", [expectFetch("restored routed task", "/api/task/BACK-101")]);
			assertState(
				() =>
					window.location.pathname === "/tasks/BACK-101/original" &&
					Boolean(taskPageOf(container)),
				"Back to the previous routed task page",
			);
			expect(taskPageOf(container)?.getAttribute("aria-label")).toContain(tasks[0]?.title ?? "");
			expect(container.ownerDocument.activeElement).toBe(taskPageOf(container));
		});
	}

	it("renders a focused repair alert instead of a task page for a direct active-branch collision link", async () => {
		const container = await renderApp("/tasks/BACK-1/collision-shadow");
		assertState(
			() => window.location.pathname === "/tasks" && Boolean(container.querySelector("[role='alert']")),
			"active-branch collision repair alert",
		);
		const alert = container.querySelector("[role='alert']");
		expect(alert?.textContent).toContain(
			'Task "BACK-1" is ambiguous. Repair duplicate task IDs before opening this link.',
		);
		expect(taskPageOf(container)).toBeNull();
		expect(container.ownerDocument.activeElement).toBe(alert);
	});

	it("keeps an explicit task prefix when equal numeric IDs would be ambiguous", async () => {
		const container = await renderApp("/tasks");
		assertState(() => container.textContent?.includes("Jira task") ?? false, "cross-prefix task list");

		const title = Array.from(container.querySelectorAll("a")).find(
			(element) => element.textContent === "Jira task",
		);
		expect(title).toBeTruthy();
		await click(title as HTMLAnchorElement, [expectFetch("opened Jira task", "/api/task/JIRA-007")]);

		assertState(
			() =>
				hasTaskPanelUrl("/tasks", "JIRA-007") &&
				taskPageOf(container)?.getAttribute("aria-label")?.includes("Jira task") === true,
			"unambiguous cross-prefix task route",
		);
		expect(container.querySelector("[role='alert']")).toBeNull();
	});

	it("opens an exact legacy task ID from an ordinary list click", async () => {
		const container = await renderApp("/tasks");
		assertState(() => container.textContent?.includes("Legacy prefixed task") ?? false, "legacy task list row");

		const title = Array.from(container.querySelectorAll("a")).find(
			(element) => element.textContent === "Legacy prefixed task",
		);
		expect(title).toBeTruthy();
		await click(title as HTMLAnchorElement, [expectFetch("opened legacy task", "/api/task/TASK-PREFIXED")]);

		assertState(
			() =>
				hasTaskPanelUrl("/tasks", "TASK-PREFIXED") &&
				taskPageOf(container)?.getAttribute("aria-label")?.includes("Legacy prefixed task") === true,
			"legacy task route",
		);
		expect(container.querySelector("[role='alert']")).toBeNull();
	});

	it("opens an exact legacy task ID from a direct route", async () => {
		const container = await renderApp("/board/task-prefixed/cosmetic-slug");
		assertState(() => Boolean(taskPageOf(container)), "direct legacy task page");
		expect(taskPageOf(container)?.getAttribute("aria-label")).toContain("Legacy prefixed task");
		expect(container.querySelector("[role='alert']")).toBeNull();
	});

	it("returns a missing legacy task route to the list with a focused not-found error", async () => {
		const container = await renderApp("/tasks/TASK-MISSING");
		assertState(
			() => window.location.pathname === "/tasks" && Boolean(container.querySelector("[role='alert']")),
			"missing legacy route fallback",
		);

		const alert = container.querySelector("[role='alert']");
		expect(alert?.textContent).toContain('Task "TASK-MISSING" was not found.');
		expect(document.activeElement).toBe(alert);
		expect(taskPageOf(container)).toBeNull();
	});

	it("opens a task from Milestones over that page, which keeps its search, its open list and focus", async () => {
		// More unassigned tasks than the Milestones page lists before "Show all".
		const fillers: Task[] = Array.from({ length: 14 }, (_, index) => ({
			...(tasks[2] as Task),
			id: `BACK-${500 + index}`,
			title: `Filler task ${index + 1}`,
		}));
		const fillerResults: SearchResult[] = fillers.map((task) => ({ type: "task", task, score: 1 }));
		tasks.push(...fillers);
		searchResults.push(...fillerResults);

		try {
			const container = await renderApp("/milestones");
			const search = container.querySelector("input[aria-label='Search tasks']") as HTMLInputElement;
			await setInputValue(search, "Filler");
			const showAll = Array.from(container.querySelectorAll("button")).find(
				(button) => button.textContent === "Show all 14 tasks",
			);
			expect(showAll).toBeTruthy();
			await click(showAll as HTMLButtonElement);
			const row = Array.from(container.querySelectorAll("a")).find((link) => link.textContent?.includes("Filler task 14"));
			expect(row).toBeTruthy();
			(row as HTMLAnchorElement).focus();

			await click(row as HTMLAnchorElement, [expectFetch("milestone task detail", "/api/task/BACK-513")]);
			// The task query belongs to Milestones, which stays mounted beneath the panel.
			assertState(
				() => hasTaskPanelUrl("/milestones", "BACK-513") && Boolean(taskPageOf(container)),
				"task page over Milestones",
			);
			expect(search.isConnected).toBe(true);
			expect(search.closest("[inert]")).toBeTruthy();
			const breadcrumb = Array.from(container.querySelectorAll<HTMLAnchorElement>("nav[aria-label='Breadcrumb'] a")).find(
				(link) => link.textContent === "Milestones",
			);
			expect(breadcrumb?.getAttribute("href")).toBe("/milestones?search=Filler");

			const returnedToMilestones = nextHistoryChange("/milestones");
			await click(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);
			await act(async () => returnedToMilestones);
			expect(taskPageOf(container)).toBeNull();
			// The same page, as it was: the search typed, the whole list shown, and focus on the row that opened the task.
			expect(search.isConnected).toBe(true);
			expect(search.value).toBe("Filler");
			expect(container.textContent).toContain("Show less");
			expect(container.ownerDocument.activeElement).toBe(row as HTMLAnchorElement);
		} finally {
			tasks.splice(tasks.indexOf(fillers[0] as Task), fillers.length);
			searchResults.splice(searchResults.indexOf(fillerResults[0] as SearchResult), fillerResults.length);
		}
	});

	it("archives a routed task with a single history close", async () => {
		const container = await renderApp("/milestones");
		const tasksLink = sidebarTasksLink(container);
		expect(tasksLink).toBeTruthy();
		await click(tasksLink as HTMLAnchorElement);
		assertState(() => window.location.pathname === "/board", "Tasks entry opens the board first");
		const listLink = Array.from(container.querySelectorAll("nav[aria-label='Layout'] a")).find(
			(element) => element.textContent?.trim() === "List",
		);
		expect(listLink).toBeTruthy();
		await click(listLink as HTMLAnchorElement);
		assertState(
			() => window.location.pathname === "/tasks" && container.textContent?.includes(tasks[0]?.title ?? "") === true,
			"task list navigation",
		);

		const title = Array.from(container.querySelectorAll("a")).find(
			(element) => element.textContent === tasks[0]?.title,
		);
		expect(title).toBeTruthy();
		await click(title as HTMLAnchorElement, [expectFetch("opened task", "/api/task/BACK-101")]);
		assertState(
			() =>
				hasTaskPanelUrl("/tasks", "BACK-101") &&
				Boolean(taskPageOf(container)),
			"routed task page",
		);

		await click(container.querySelector("button[aria-label='More actions']") as HTMLButtonElement);
		const archiveItem = Array.from(container.querySelectorAll("[role='menuitem']")).find(
			(element) => element.textContent === "Archive",
		);
		expect(archiveItem).toBeTruthy();
		await clickWithHistory(archiveItem as HTMLButtonElement, [
			expectFetch("archive response", "/api/tasks/BACK-101/archive", { settleOn: "response" }),
			expectFetch("archive refresh", "/api/search"),
		]);
		assertState(
			() => window.location.pathname === "/tasks" && taskPageOf(container) === null,
			"single archive close",
		);
		expect(window.location.pathname).toBe("/tasks");
	});

	it("shows a renamed file only in its linked panel and keeps the original deep link", async () => {
		const container = await renderApp("/tasks/BACK-101?panelTask=BACK-001.02#file=src/linked.ts");
		const source = container.querySelector("article[aria-label^='BACK-101:']");
		const linked = container.querySelector("article[aria-label^='BACK-001.02:']");
		expect(linked?.textContent).toContain("src/linked.ts → src/current.ts");
		expect(linked?.querySelector('ol[aria-label="src/current.ts"]')?.textContent).toContain("linkedFileContent");
		expect(window.location.hash).toBe("#file=src/linked.ts");
		expect(source?.textContent).not.toContain("linkedFileContent");
	});

	it.each(["search", "dependency"])("keeps edits made through %s when an earlier archive finishes", async (entry) => {
		const first = tasks[0]!;
		const formerDependencies = first.dependencies;
		first.dependencies = ["BACK-001.02"];
		const container = await renderApp("/tasks/BACK-101").finally(() => { first.dependencies = formerDependencies; });
		await click(container.querySelector("button[aria-label='More actions']") as HTMLButtonElement);
		const archiveItem = Array.from(container.querySelectorAll("[role='menuitem']")).find(
			(element) => element.textContent === "Archive",
		);
		const archive = new FetchOperation("pending archive", [
			expectFetch("archive", "/api/tasks/BACK-101/archive", { manual: true, settleOn: "response" }),
		]);
		await click(archiveItem as HTMLButtonElement);
		archive.finish();

		const result = entry === "dependency"
			? taskPageOf(container)?.querySelector("a[aria-label^='Open BACK-001.02:']")
			: (await searchFromSidebar(container, "Padded")).find((link) => link.textContent?.includes("Padded subtask"));
		await click(result!, [expectFetch("second task", "/api/task/BACK-001.02")]);
		const secondPage = () => container.querySelector("article[aria-label^='BACK-001.02:']");
		const edit = Array.from(secondPage()!.querySelectorAll("button")).find((button) => button.textContent === "Edit");
		await click(edit!);
		const titleField = () => secondPage()?.querySelector<HTMLInputElement>("input[placeholder='Enter task title']");
		await setInputValue(titleField() as HTMLInputElement, "Unsaved title");

		await runOperation("refresh after archive", [expectFetch("updated tasks", "/api/search")], () => {
			archive.respond("archive", json({}));
		});
		if (entry === "search") expect(window.location.pathname).toBe("/tasks/BACK-001.02/padded-subtask");
		else expect(new URLSearchParams(window.location.search).get("panelTask")).toBe("BACK-001.02");
		expect(titleField()?.value).toBe("Unsaved title");
	});

	it("ignores a stale route response when a newer task wins the navigation race", async () => {
		const container = await renderApp("/tasks");
		assertState(() => container.textContent?.includes(tasks[0]?.title ?? "") ?? false, "task list");

		const firstTitle = Array.from(container.querySelectorAll("a")).find(
			(element) => element.textContent === tasks[0]?.title,
		);
		const staleRoute = new FetchOperation("stale task route", [
			expectFetch("stale task", "/api/task/BACK-101", { manual: true }),
		]);
		await click(firstTitle as HTMLAnchorElement);
		staleRoute.finish();
		expect(hasTaskPanelUrl("/tasks", "BACK-101")).toBe(true);
		// While the first read is pending, the page is already there with its head, over the list.
		expect(taskPageOf(container)?.getAttribute("aria-busy")).toBe("true");
		expect(firstTitle?.closest("[inert]")).toBeTruthy();

		// The route moves on to another task before the first read answers, as Forward or a link would.
		await pushRoute("/tasks/BACK-001.02/padded-subtask", [expectFetch("newer task", "/api/task/BACK-001.02")]);
		assertState(
			() =>
				window.location.pathname === "/tasks/BACK-001.02/padded-subtask" &&
				taskPageOf(container)?.getAttribute("aria-label")?.includes("Padded subtask") === true,
			"newer task page",
		);

		await act(async () => {
			staleRoute.respond("stale task", json(tasks[0]));
			await staleRoute.settle("stale task");
		});
		expect(window.location.pathname).toBe("/tasks/BACK-001.02/padded-subtask");
		expect(taskPageOf(container)?.getAttribute("aria-label")).toContain("Padded subtask");

		// The newer route came from outside the app (no history state of its own), so closing its task leaves it for the
		// Tasks page beneath rather than going back.
		await click(container.querySelector("button[aria-label='Close task']") as HTMLButtonElement);
		assertState(
			() => window.location.pathname === "/tasks" && taskPageOf(container) === null,
			"race winner close",
		);
	});

	it("keeps the page on screen while a task linked from it loads", async () => {
		const container = await renderApp("/tasks/BACK-101/fix-labels-caf-docs");
		assertState(() => taskPageOf(container)?.getAttribute("aria-busy") === "false", "first task read");
		const resultLink = (await searchFromSidebar(container, "Padded")).find((link) =>
			link.textContent?.includes(tasks[1]?.title ?? ""),
		);
		expect(resultLink).toBeTruthy();

		const nextRead = new FetchOperation("next task", [
			expectFetch("next task", "/api/task/BACK-001.02", { manual: true }),
		]);
		await click(resultLink as HTMLAnchorElement);
		nextRead.finish();
		expect(window.location.pathname).toBe("/tasks/BACK-001.02/padded-subtask");
		// Between the two tasks the page keeps its head and names the next task; the list never shows through.
		const loadingPage = taskPageOf(container);
		expect(loadingPage?.getAttribute("aria-busy")).toBe("true");
		expect(loadingPage?.getAttribute("aria-label")).toBe("BACK-001.02");

		await act(async () => {
			nextRead.respond("next task", json(tasks[1]));
			await nextRead.settle("next task");
		});
		expect(taskPageOf(container)?.getAttribute("aria-label")).toContain("Padded subtask");
	});

	it("names the project first in the breadcrumb and leads back to the filtered Tasks page", async () => {
		const container = await renderApp("/tasks/BACK-101/fix-labels-caf-docs?status=To%20Do");
		const breadcrumb = container.querySelector("nav[aria-label='Breadcrumb']");
		const entries = Array.from(breadcrumb?.querySelectorAll("li:not([aria-hidden])") ?? [], (entry) => entry.textContent);
		expect(entries).toEqual(["Route QA", "Tasks", "BACK-101"]);
		const [project, tasksPage] = Array.from(breadcrumb?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
		// The project's name leads to its start page; the page beneath the task keeps its filters.
		expect(project?.getAttribute("href")).toBe("/");
		expect(tasksPage?.getAttribute("href")).toBe("/tasks?status=To%20Do");

		await click(tasksPage as HTMLAnchorElement);
		expect(`${window.location.pathname}${window.location.search}`).toBe("/tasks?status=To%20Do");
		expect(taskPageOf(container)).toBeNull();
	});

	it("names the project and its task prefix above the title of the Tasks page", async () => {
		const container = await renderApp("/tasks");
		const header = container.querySelector("main header");
		expect(header?.querySelector("h1")?.textContent).toBe("Tasks");
		// The project's name, then its task prefix, come before the title.
		expect(header?.textContent).toMatch(/^Route QA\s*BACK\s*Tasks/);
	});

	it("ignores a stale duplicate repair plan when a newer data load wins", async () => {
		const stalePlan: DuplicateRepairPlan = {
			...emptyDuplicatePlan(),
			groups: [
				{
					id: "BACK-101",
					tasks: [
						{ ...tasks[0], filePath: "backlog/tasks/back-101 - Alpha.md" } as Task,
						{ ...tasks[0], title: "Duplicate", filePath: "backlog/tasks/back-0101 - Duplicate.md" } as Task,
					],
				},
			],
			repairable: true,
			fingerprint: "stale-plan",
		};
		const initialLoadRef: { current?: FetchOperation } = {};
		const container = await renderApp("/tasks", {
			manualDuplicatePlan: true,
			operationRef: initialLoadRef,
		});
		const dataSocket = getAppDataWebSocket();
		// The initial plan read has not landed yet, so the incremental refresh
		// fetches a replacement plan; bumping the request counter is what
		// invalidates the stale initial response below.
		const newerLoad = new FetchOperation("newer data load", [
			expectFetch("newer search", "/api/search"),
			expectFetch("newer duplicate plan", "/api/tasks/duplicates"),
		]);
		await act(async () => {
			dataSocket.deliver("tasks-updated");
			await Promise.resolve();
		});
		await act(async () => {
			await newerLoad.settle("newer search", "newer duplicate plan");
		});
		newerLoad.finish();
		assertState(() => container.textContent?.includes(tasks[0]?.title ?? "") ?? false, "newer data load");
		const initialLoad = initialLoadRef.current;
		if (!initialLoad) throw new Error("Initial data-load operation was not captured");
		await act(async () => {
			initialLoad.respond("initial duplicate plan", json(stalePlan));
			await initialLoad.settle("initial duplicate plan");
		});

		expect(container.textContent).not.toContain("Duplicate task IDs:");
	});

	it("opens a padded custom-prefix subtask directly and closes to the board", async () => {
		const container = await renderApp("/board/001.02/cosmetic-slug");
		assertState(() => Boolean(taskPageOf(container)), "direct board task page");
		expect(taskPageOf(container)?.getAttribute("aria-label")).toContain("Padded subtask");

		const closeButton = container.querySelector("button[aria-label='Close task']");
		expect(closeButton).toBeTruthy();
		await click(closeButton as HTMLButtonElement);
		assertState(
			() => window.location.pathname === "/board" && taskPageOf(container) === null,
			"direct route close",
		);
	});

	it("returns a malformed legacy route to the list with a focused human-readable error", async () => {
		const container = await renderApp("/tasks/TASK-..%2Fsecret");
		assertState(
			() => window.location.pathname === "/tasks" && Boolean(container.querySelector("[role='alert']")),
			"invalid route fallback",
		);

		const alert = container.querySelector("[role='alert']");
		expect(alert?.textContent).toContain('"TASK-../secret" is not a valid task ID.');
		expect(document.activeElement).toBe(alert);
		expect(taskPageOf(container)).toBeNull();
	});

	it("handles malformed deeper paths at the client SPA boundary", async () => {
		const container = await renderApp("/board/101/cosmetic/extra?lane=none");
		assertState(
			() => window.location.pathname === "/board" && Boolean(container.querySelector("[role='alert']")),
			"malformed route fallback",
		);
		expect(window.location.search).toBe("?lane=none");
		expect(container.querySelector("[role='alert']")?.textContent).toContain("That task link is not valid.");
		expect(taskPageOf(container)).toBeNull();
	});
});
