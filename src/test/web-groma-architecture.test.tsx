import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { GromaStatusResponse } from "../types/groma.ts";
import InitializationScreen from "../web/components/InitializationScreen";
import ArchitecturePage from "../web/components/ArchitecturePage.tsx";
import SideNavigation from "../web/components/SideNavigation.tsx";
import TaskFileList from "../web/components/TaskFileList.tsx";
import WorkspacePage from "../web/components/WorkspacePage.tsx";
import { AddressBarLocationProvider } from "../web/contexts/AddressBarLocationContext.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { I18nProvider } from "../web/contexts/I18nContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import { WorkspaceProvider } from "../web/contexts/WorkspaceContext.tsx";
import { overviewTaskProject } from "../web/lib/task-links.ts";

const originalFetch = globalThis.fetch;
const globals = [
	"window",
	"document",
	"navigator",
	"localStorage",
	"Node",
	"Element",
	"HTMLElement",
	"HTMLIFrameElement",
	"Event",
	"CustomEvent",
	"WebSocket",
	"ResizeObserver",
	"IS_REACT_ACT_ENVIRONMENT",
];
const originalGlobals = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let root: Root | undefined;
let dom: JSDOM | undefined;

beforeEach(() => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
	globalThis.localStorage = dom.window.localStorage;
	globalThis.Node = dom.window.Node;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLIFrameElement = dom.window.HTMLIFrameElement;
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	Object.assign(globalThis, {
		ResizeObserver: class {
			constructor(private notify: () => void) {}
			observe(panel: HTMLElement) {
				Object.defineProperty(panel, "clientHeight", { value: 166, configurable: true });
				this.notify();
			}
			disconnect() {}
		},
		WebSocket: class {
			close() {}
		},
	});
	dom.window.matchMedia = ((query: string) => ({
		matches: query.includes("dark"),
		media: query,
		onchange: null,
		addListener: () => {},
		removeListener: () => {},
		addEventListener: () => {},
		removeEventListener: () => {},
		dispatchEvent: () => false,
	})) as unknown as typeof window.matchMedia;
});

afterEach(() => {
	act(() => {
		root?.unmount();
	});
	root = undefined;
	dom?.window.close();
	dom = undefined;
	globalThis.fetch = originalFetch;
	for (const [name, descriptor] of originalGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else delete (globalThis as Record<string, unknown>)[name];
	}
});

function renderWithProviders(ui: ReactNode, initialTheme: "light" | "dark" = "dark", entry = "/architecture") {
	localStorage.setItem("backlog-theme", initialTheme);
	const container = document.getElementById("root")!;
	root = createRoot(container);
	return act(async () => {
		root!.render(
			<MemoryRouter initialEntries={[entry]}>
				<I18nProvider>
					<ThemeProvider>
						<BrowserAccessProvider>{ui}</BrowserAccessProvider>
					</ThemeProvider>
				</I18nProvider>
			</MemoryRouter>,
		);
	});
}

async function sendMapMessage(data: object, origin = window.location.origin) {
	await act(async () => {
		window.dispatchEvent(
			new window.MessageEvent("message", {
				origin,
				source: document.querySelector("iframe")?.contentWindow,
				data,
			}),
		);
	});
}

describe("Architecture navigation and Groma onboarding states", () => {
	it("shows the task prefix before Advanced Settings and remembers the config location across Custom", async () => {
		globalThis.fetch = (async () => Response.json({ initialized: false, defaultProjectName: "Shop", projectPath: "/work/shop" })) as unknown as typeof fetch;
		await renderWithProviders(<InitializationScreen onInitialized={() => {}} />);
		const form = document.querySelector("form")!;
		expect(form.querySelector<HTMLInputElement>("#initProjectName")?.value).toBe("Shop");
		expect(form.querySelector("#initTaskPrefix")).toBeTruthy();
		await act(async () => form.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click());
		const choose = (value: string) => form.querySelector<HTMLInputElement>(`input[name="backlogDirectorySource"][value="${value}"]`)!.click();
		await act(async () => choose("custom"));
		await act(async () => choose(".backlog"));
		expect(form.querySelector<HTMLInputElement>('input[name="configLocation"]:checked')?.value).toBe("folder");
	});

	it("keeps a child element selected on a nested map after checking for Groma again", async () => {
		let installed = false;
		globalThis.fetch = (async () =>
			Response.json({
				cliInstalled: installed,
				mountKey: "shop",
				projectLinks: [{ backlogId: "storefront_web", gromaKey: "storefront-web" }],
				architectureInitialized: true,
				installer: { manager: null, command: null },
			})) as unknown as typeof fetch;
		function TaskOrMap() {
			const { pathname } = useLocation();
			if (pathname === "/projects/commerce/architecture") return <ArchitecturePage projectId="commerce" />;
			return (
				<BrowserAccessProvider projectId="storefront_web">
					<TaskFileList
						title="References"
						items={[
							{ value: "wishlist", kind: "element", element: { id: "wishlist", kind: "component" } },
							{ value: "src/App.tsx", kind: "path" },
							{ value: "https://example.com", kind: "url" },
							{ value: "complete-a-storefront-purchase", kind: "text" },
						]}
						emptyText=""
						entryName="reference"
						fileViewer={{ viewedFile: null }}
					/>
				</BrowserAccessProvider>
			);
		}
		await renderWithProviders(
			<WorkspaceProvider scopeId="commerce" projects={[]}>
				<TaskOrMap />
			</WorkspaceProvider>,
			"dark",
			"/projects/commerce/tasks?project=storefront_web&task=TASK-1",
		);
		const [element, file, url, ...rest] = document.querySelectorAll("a");
		expect(rest).toHaveLength(0);
		expect(new URL(element!.href).searchParams.get("component")).toBe("storefront_web::wishlist");
		expect(file?.hash).toBe("#file=src/App.tsx");
		expect(file?.closest("li")?.querySelector("button")).not.toBeNull();
		expect(url?.getAttribute("href")).toBe("https://example.com");
		expect(element?.closest("li")?.querySelector("button")).toBeNull();
		const text = [...document.querySelectorAll("li")].find((row) => row.textContent === "complete-a-storefront-purchase");
		expect(text?.querySelector("button")).toBeNull();
		await act(async () => element?.click());
		expect(document.querySelector("iframe")).toBeNull();
		installed = true;
		const checkAgain = [...document.querySelectorAll("button")].find((button) => button.textContent === "Check again");
		expect(checkAgain).toBeDefined();
		await act(async () => checkAgain?.click());
		const map = new URL(document.querySelector("iframe")?.src ?? "");
		expect(map.pathname).toBe("/plugins/groma/projects/shop/");
		expect(map.searchParams.get("component")).toBe("storefront-web::wishlist");
	});

	it("opens a referenced flow on the map of the project that owns the task", async () => {
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const { pathname, searchParams } = new URL(String(input), window.location.origin);
			if (pathname !== "/api/groma/status") return Response.json([]);
			const project = searchParams.get("project");
			return Response.json({ cliInstalled: true, architectureInitialized: true, ...(project ? { mountKey: project } : {}) });
		}) as typeof fetch;
		const flowReference = (value: string, projectId: string) => (
			<BrowserAccessProvider projectId={projectId}>
				<TaskFileList
					title="References"
					items={[{ value, kind: "flow" }]}
					emptyText=""
					entryName="reference"
					fileViewer={{ viewedFile: null }}
				/>
			</BrowserAccessProvider>
		);
		function WorkspaceOverview() {
			const { pathname } = useLocation();
			if (pathname === "/architecture") return <ArchitecturePage />;
			return (
				<>
					{flowReference("complete-checkout", ".")}
					{flowReference("place-an-order", "storefront")}
				</>
			);
		}
		const storefront = { id: "storefront", path: "./storefront" };
		await renderWithProviders(
			<WorkspaceProvider rootName="Company" projects={[storefront]}>
				<WorkspaceOverview />
			</WorkspaceProvider>,
			"dark",
			"/tasks?project=.&task=ORB-1",
		);
		const [rootFlow, childFlow] = document.querySelectorAll("a");
		// The workspace map can leave out a child project's flows, so the child's own map page loads.
		expect(childFlow?.getAttribute("href")).toBe("/projects/storefront/architecture?flow=place-an-order");
		let loadsPage: boolean | undefined;
		document.addEventListener("click", (event) => {
			loadsPage = !event.defaultPrevented;
			event.preventDefault();
		}, { once: true });
		await act(async () => childFlow?.click());
		expect(loadsPage).toBe(true);
		expect(rootFlow?.getAttribute("href")).toBe("/architecture?flow=complete-checkout");
		await act(async () => rootFlow?.click());
		expect(new URL(document.querySelector("iframe")?.src ?? "").searchParams.get("flow")).toBe("complete-checkout");

		act(() => root?.unmount());
		await renderWithProviders(
			<WorkspaceProvider selectedId="storefront" projects={[storefront]}>
				<ArchitecturePage projectId="storefront" />
			</WorkspaceProvider>,
			"dark",
			"/architecture?flow=place-an-order",
		);
		const map = new URL(document.querySelector("iframe")?.src ?? "");
		expect(map.pathname).toBe("/plugins/groma/projects/storefront/");
		expect(map.searchParams.get("flow")).toBe("place-an-order");
	});

	it("keeps the live map on Back or Close but focuses an explicit element link", async () => {
		globalThis.fetch = (async (input: RequestInfo | URL) =>
			String(input).startsWith("/api/groma/status")
				? Response.json({ cliInstalled: true, architectureInitialized: true, mountKey: "storefront" })
				: Response.json({ projectName: "Storefront", openTasks: 1 })) as typeof fetch;
		const storefront = { id: "storefront", path: "./commerce/storefront", treePath: "commerce/storefront" };
		function ProjectMap() {
			// Single-project pages render their own route beneath the address bar's task.
			const location = useLocation();
			const navigate = useNavigate();
			return (
				<AddressBarLocationProvider>
					<Routes location={location}>
						<Route path="/architecture" element={<ArchitecturePage projectId="storefront" />} />
					</Routes>
					<button type="button" onClick={() => navigate(-1)}>Back</button>
					<Link to="/architecture?component=wishlist">Wishlist</Link>
				</AddressBarLocationProvider>
			);
		}
		await renderWithProviders(
			<WorkspaceProvider selectedId="storefront" projects={[storefront]}>
				<ProjectMap />
			</WorkspaceProvider>,
			"dark",
			"/architecture?component=wishlist&task=TASK-1",
		);
		const iframe = document.querySelector("iframe");
		expect(new URL(iframe?.src ?? "").pathname).toBe("/plugins/groma/projects/storefront/");
		const frame = iframe?.contentWindow;
		if (!frame) throw new Error("Missing embedded map");
		const messages: unknown[] = [];
		frame.postMessage = (data: unknown) => messages.push(data);
		function expectTaskClearedInPlace() {
			expect(messages).toContainEqual({ gromaClearTask: true });
			expect(messages).not.toContainEqual({ gromaView: "?component=wishlist" });
			messages.length = 0;
		}

		await sendMapMessage({ gromaCloseTask: true });
		expectTaskClearedInPlace();
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1" } });
		await act(async () => document.querySelector("button")?.click());
		expectTaskClearedInPlace();
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1" } });
		await sendMapMessage({ gromaCloseTask: true });
		expectTaskClearedInPlace();
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1" } });
		await act(async () => document.querySelector("a")!.click());
		expect(messages).toContainEqual({ gromaView: "?component=wishlist" });
	});

	it("keeps the workspace map loaded under an expanded task and on return", async () => {
		const address = "/architecture?component=storefront%3A%3Awishlist";
		window.history.replaceState(null, "", address);
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const path = new URL(String(input), window.location.origin).pathname;
			if (path === "/api/groma/status") {
				return Response.json({
					cliInstalled: true,
					architectureInitialized: true,
					projectLinks: [{ backlogId: "storefront", gromaKey: "sales-storefront" }],
				});
			}
			if (path.endsWith("/api/status")) return Response.json({ initialized: true });
			if (path.endsWith("/api/overview")) return Response.json({ projectName: "Storefront", openTasks: 1 });
			if (path.endsWith("/api/task/TASK-1")) {
				return Response.json({ id: "TASK-1", title: "Wishlist", status: "To Do", labels: [], assignee: [], dependencies: [] });
			}
			return Response.json([]);
		}) as typeof fetch;
		root = createRoot(document.getElementById("root")!);
		await act(async () => {
			root!.render(
				<WorkspaceProvider rootName="Company" projects={[{ id: "storefront", path: "./storefront" }]}>
					<WorkspacePage />
				</WorkspaceProvider>,
			);
		});
		const iframe = document.querySelector("iframe")!;
		expect(new URL(iframe.src).searchParams.get("component")).toBe("sales-storefront::wishlist");
		const map = iframe.contentDocument;
		expect(map).toBeTruthy();
		expect(window.getComputedStyle(iframe).visibility).toBe("hidden");
		await act(async () => {
			iframe.dispatchEvent(new Event("load"));
		});
		expect(window.getComputedStyle(iframe).visibility).toBe("visible");
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1", projectKey: "sales-storefront" } });
		expect(new URLSearchParams(window.location.search).get("project")).toBe("storefront");
		expect(document.querySelector("[data-panel-scroll-body] h1")?.textContent).toBe("Wishlist");
		expect(document.querySelector("iframe")?.contentDocument).toBe(map);
		await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Expand"]')!.click());
		expect(window.location.pathname).toContain("/TASK-1");
		expect(document.querySelector("iframe")?.contentDocument).toBe(map);
		await act(async () => {
			const back = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
			document.querySelector<HTMLButtonElement>('button[aria-label="Close task"]')!.click();
			await back;
		});
		expect(window.location.pathname + window.location.search).toBe(address);
		expect(document.querySelector("iframe")?.contentDocument).toBe(map);
		expect(window.getComputedStyle(iframe).visibility).toBe("visible");
	});

	it("resolves embedded tasks in the displayed scope and never guesses a shared task owner", async () => {
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const path = new URL(String(input), window.location.origin).pathname;
			if (path === "/api/groma/status") {
				return Response.json({
					cliInstalled: true,
					architectureInitialized: true,
					mountKey: "commerce",
					projectLinks: [{ backlogId: "checkout", gromaKey: "checkout-api" }],
				});
			}
			const ids = path.startsWith("/projects/checkout/") ? ["TASK-1"] : ["TASK-1", "TASK-2"];
			return Response.json({
				config: { statuses: ["To Do", "Done"] },
				tasks: ids.map((id) => ({ id, title: id, status: "To Do", labels: [], assignee: [], dependencies: [] })),
				decisions: [],
				drafts: [],
			});
		}) as typeof fetch;
		const projects = [
			{ id: "commerce", path: "./commerce", treePath: "commerce", children: ["checkout"] },
			{ id: "checkout", path: "./commerce/checkout", treePath: "commerce/checkout", parentId: "commerce" },
		];
		function TaskOwner() {
			return <output>{overviewTaskProject(useLocation())}</output>;
		}
		await renderWithProviders(
			<WorkspaceProvider rootName="Company" projects={projects}>
				<ArchitecturePage projectId="commerce" />
				<TaskOwner />
			</WorkspaceProvider>,
		);
		async function openTask(taskId: string, projectKey?: string) {
			await sendMapMessage({ gromaOpenTask: { taskId, projectKey } });
			return document.querySelector("output")?.textContent;
		}

		expect(await openTask("TASK-1", "root")).toBe("commerce");
		expect(await openTask("TASK-1", "checkout-api")).toBe("checkout");
		expect(await openTask("TASK-1", "checkout")).toBe("");
		expect(await openTask("TASK-1")).toBe("");
		expect(await openTask("TASK-2")).toBe("commerce");
		expect(await openTask("TASK-1", "unknown")).toBe("");
	});

	it("does not open a same-named Groma project without a matching checkout", async () => {
		globalThis.fetch = (async () =>
			Response.json({ cliInstalled: true, architectureInitialized: true, projectLinks: [] })) as unknown as typeof fetch;
		await renderWithProviders(
			<WorkspaceProvider selectedId="checkout" projects={[]}>
				<ArchitecturePage projectId="checkout" />
			</WorkspaceProvider>,
		);
		expect(document.querySelector("iframe")).toBeNull();
		expect(document.querySelector('[role="alert"]')).not.toBeNull();
	});

	it("always shows Architecture in SideNavigation on live sessions", async () => {
		globalThis.fetch = (async () => new Response(JSON.stringify({ version: "2.0.0" }))) as unknown as typeof fetch;
		await renderWithProviders(<SideNavigation hasArchitecture={false} />);
		const links = [...document.querySelectorAll("a")].map((link) => link.textContent?.trim());
		expect(links).toContain("Architecture");
	});

	it("shows the global install card when groma CLI is missing and runs global install on click", async () => {
		let currentStatus: GromaStatusResponse = {
			cliInstalled: false,
			needsUpgrade: false,
			architectureInitialized: false,
			running: false,
			canInstall: true,
			installer: {
				detectedSource: "bun",
				manager: "bun",
				command: "bun add -g groma.md",
			},
			releasesUrl: "https://github.com/MrLesk/groma.md/releases/latest",
		};
		let installCalled = false;

		globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			if (url.startsWith("/api/groma/install") && init?.method === "POST") {
				installCalled = true;
				currentStatus = { ...currentStatus, cliInstalled: true };
				return new Response(
					JSON.stringify({
						success: true,
						command: "bun add -g groma.md",
						output: "installed groma.md",
						status: currentStatus,
					}),
				);
			}
			return new Response(JSON.stringify(currentStatus));
		}) as unknown as typeof fetch;

		await renderWithProviders(<ArchitecturePage />, "dark");

		expect(document.querySelector("iframe")).toBeNull();
		expect(document.body.textContent).toContain("bun add -g groma.md");

		const installButton = [...document.querySelectorAll("button")].find((btn) =>
			btn.textContent?.includes("Install Groma"),
		);
		expect(installButton).toBeDefined();

		await act(async () => {
			installButton!.click();
		});
		expect(installCalled).toBe(true);
		// After CLI installation on an uninitialized repo, user sees the Set up architecture map CTA without eager iframe spawn.
		expect(document.querySelector("iframe")).toBeNull();
		expect(document.body.textContent).toContain("Set up architecture map");

		const setupButton = [...document.querySelectorAll("button")].find((btn) =>
			btn.textContent?.includes("Set up architecture map"),
		);
		expect(setupButton).toBeDefined();

		await act(async () => {
			setupButton!.click();
		});
		const iframe = document.querySelector("iframe");
		expect(iframe).not.toBeNull();
		expect(iframe?.getAttribute("src")).toBe("/plugins/groma/?embed=backlog&search=backlog&theme=backlog-dark");
	});

	it("offers only manual recovery when the server does not allow global upgrades", async () => {
		globalThis.fetch = (async () =>
			Response.json({
				cliInstalled: true,
				needsUpgrade: true,
				architectureInitialized: false,
				canInstall: false,
				installer: { manager: "npm", command: "npm install -g groma.md@latest" },
			})) as unknown as typeof fetch;
		await renderWithProviders(<ArchitecturePage />);

		const buttons = [...document.querySelectorAll("button")].map((button) => button.textContent);
		expect(buttons).not.toContain("Upgrade Groma");
		expect(buttons).toContain("Check again");
		expect(document.querySelector("code")?.textContent).toBe("npm install -g groma.md@latest");
		expect(document.querySelector("iframe")).toBeNull();
	});

	it("keeps the requested project and element when an upgrade leaves the old command active", async () => {
		let needsUpgrade = true;
		let installUrl = "";
		globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			const status = {
				cliInstalled: true,
				needsUpgrade,
				mountKey: "storefront",
				architectureInitialized: true,
				canInstall: true,
				installer: { manager: "bun", command: "bun add -g groma.md@latest" },
			};
			if (init?.method === "POST") {
				installUrl = String(input);
				return Response.json({ success: false, output: "Package installed", status }, { status: 500 });
			}
			return Response.json(status);
		}) as typeof fetch;
		await renderWithProviders(
			<WorkspaceProvider scopeId="storefront" projects={[]}>
				<ArchitecturePage projectId="storefront" />
			</WorkspaceProvider>,
			"dark",
			"/projects/storefront/architecture?component=wishlist",
		);
		expect(document.querySelector("iframe")).toBeNull();
		const upgrade = [...document.querySelectorAll("button")].find((button) => button.textContent === "Upgrade Groma");
		expect(upgrade).toBeDefined();
		await act(async () => upgrade?.click());
		expect(installUrl).toBe("/api/groma/install?project=storefront");
		expect(document.querySelector('[role="alert"]')?.textContent).toContain("Package installed");
		expect(document.querySelector("iframe")).toBeNull();

		needsUpgrade = false;
		const checkAgain = [...document.querySelectorAll("button")].find((button) => button.textContent === "Check again");
		await act(async () => checkAgain?.click());
		const map = new URL(document.querySelector("iframe")?.src ?? "");
		expect(map.pathname).toBe("/plugins/groma/projects/storefront/");
		expect(map.searchParams.get("component")).toBe("wishlist");
	});

	it("opens initialized repositories directly with backlog-light when Backlog is in light mode", async () => {
		const readyStatus: GromaStatusResponse = {
			cliInstalled: true,
			needsUpgrade: false,
			architectureInitialized: true,
			running: true,
			canInstall: true,
			installer: {
				detectedSource: "npm",
				manager: "npm",
				command: "npm install -g groma.md",
			},
			releasesUrl: "https://github.com/MrLesk/groma.md/releases/latest",
		};
		globalThis.fetch = (async () => new Response(JSON.stringify(readyStatus))) as unknown as typeof fetch;

		await renderWithProviders(<><SideNavigation /><ArchitecturePage /></>, "light");
		const iframe = document.querySelector("iframe");
		expect(iframe).not.toBeNull();
		expect(iframe?.getAttribute("src")).toBe("/plugins/groma/?embed=backlog&search=backlog&theme=backlog-light");
		await sendMapMessage({ gromaOpenSearch: true }, "https://another.example");
		expect(document.querySelector('input[type="search"]')).toBeNull();
		await sendMapMessage({ gromaOpenSearch: true });
		expect(document.querySelector('input[type="search"]')).toBeTruthy();
	});
});
