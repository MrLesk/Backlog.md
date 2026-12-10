import { afterEach, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import BrowserFrame from "../web/components/BrowserFrame.tsx";
import Modal from "../web/components/Modal.tsx";
import { NewButton, PageHeader } from "../web/components/PageHeader.tsx";
import { RecordFilterTabs, RecordIndexHeader } from "../web/components/RecordPage.tsx";
import SideNavigation from "../web/components/SideNavigation.tsx";
import { ArchiveBoxIcon, Button } from "../web/components/ui/index.ts";
import { I18nProvider } from "../web/contexts/I18nContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";

let activeRoot: Root | null = null;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalEvent = globalThis.Event;
const originalCustomEvent = globalThis.CustomEvent;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

afterEach(() => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	globalThis.window = originalWindow;
	globalThis.document = originalDocument;
	globalThis.Event = originalEvent;
	globalThis.CustomEvent = originalCustomEvent;
	if (originalLocalStorage) Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
	else Reflect.deleteProperty(globalThis, "localStorage");
});

function installDom(narrowScreen: boolean) {
	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost/",
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	globalThis.localStorage = dom.window.localStorage;
	globalThis.localStorage.setItem("backlog-theme", "dark");

	dom.window.matchMedia = ((query: string) =>
		({
			matches: narrowScreen && query.includes("64rem"),
			media: query,
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}) as MediaQueryList) as typeof window.matchMedia;

	dom.window.HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	dom.window.HTMLDialogElement.prototype.close = function () {
		this.open = false;
	};

	return dom.window.document.getElementById("root")!;
}

it("keeps shell icon buttons on the 32px SVG IconButton scale and aligns header secondary actions with NewButton", async () => {
	const container = installDom(true);
	activeRoot = createRoot(container);

	await act(async () => {
		activeRoot?.render(
			<MemoryRouter>
				<I18nProvider>
					<ThemeProvider>
						<BrowserFrame navigation={(drawer) => <SideNavigation {...drawer} />}>
							<PageHeader title="Overview">
								<div className="flex items-center gap-2">
									<Button variant="secondary" leadingIcon={<ArchiveBoxIcon />} onClick={() => {}}>
										Clean up old tasks
									</Button>
									<NewButton label="New task" onClick={() => {}} />
								</div>
							</PageHeader>
						</BrowserFrame>
					</ThemeProvider>
				</I18nProvider>
			</MemoryRouter>,
		);
	});

	const openMenuBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')!;
	const closeMenuBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Close navigation menu"]')!;
	expect(openMenuBtn.className).toContain("size-8");
	expect(openMenuBtn.className).not.toContain("size-11");
	expect(openMenuBtn.querySelector("svg")).toBeTruthy();

	expect(closeMenuBtn.className).toContain("size-8");
	expect(closeMenuBtn.className).not.toContain("size-11");
	expect(closeMenuBtn.querySelector("svg")).toBeTruthy();
	expect(closeMenuBtn.textContent?.trim()).toBe("");

	const headerButtons = [...container.querySelectorAll<HTMLButtonElement>("header button")].filter((btn) =>
		["Clean up old tasks", "New task"].some((label) => (btn.textContent ?? "").includes(label)),
	);
	expect(headerButtons).toHaveLength(2);
	for (const button of headerButtons) {
		expect(button.className).toContain("h-8");
		expect(button.className).toContain("border");
		expect(button.className).toContain("rounded-control");
	}
	expect(headerButtons[0]?.className).toContain("dark:bg-surface-2");
	expect(headerButtons[1]?.className).toContain("dark:bg-clip-padding");
});

it("drives RecordFilterTabs through SegmentedControl and renders Modal close via IconButton", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);

	function Harness() {
		const [filter, setFilter] = useState("active");
		const [open, setOpen] = useState(true);
		return (
			<MemoryRouter>
				<I18nProvider>
					<RecordIndexHeader
						title="Docs"
						count={4}
						filter={
							<RecordFilterTabs
								label="Record state"
								options={[
									{ value: "active", label: "Active" },
									{ value: "archived", label: "Archived" },
								]}
								value={filter}
								onChange={setFilter}
							/>
						}
						search={{ label: "Search docs", value: "", onChange: () => {} }}
						create={{ label: "New doc", to: "/documentation/new" }}
					/>
					<Modal isOpen={open} onClose={() => setOpen(false)} title="Confirm">
						<p>Body</p>
					</Modal>
				</I18nProvider>
			</MemoryRouter>
		);
	}

	await act(async () => {
		activeRoot?.render(<Harness />);
	});

	const group = container.querySelector('[role="group"][aria-label="Record state"]')!;
	const [activeTab, archivedTab] = [...group.querySelectorAll<HTMLButtonElement>("button")];
	expect(activeTab?.getAttribute("aria-pressed")).toBe("true");
	expect(archivedTab?.getAttribute("aria-pressed")).toBe("false");

	await act(async () => {
		archivedTab?.click();
	});
	expect(activeTab?.getAttribute("aria-pressed")).toBe("false");
	expect(archivedTab?.getAttribute("aria-pressed")).toBe("true");

	const createLink = container.querySelector<HTMLAnchorElement>('a[href="/documentation/new"]')!;
	expect(createLink.className).toContain("h-8");

	const closeModalBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Close modal"]')!;
	expect(closeModalBtn.className).toContain("size-8");
	expect(closeModalBtn.querySelector("svg")).toBeTruthy();
	await act(async () => {
		closeModalBtn.click();
	});
	expect(container.querySelector('[role="dialog"]')).toBeNull();
});
