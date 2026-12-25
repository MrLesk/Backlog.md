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
import {
	ArchiveBoxIcon,
	Button,
	CloseIcon,
	Collapsible,
	Drawer,
	IconButton,
	SegmentedControl,
	SelectPopover,
} from "../web/components/ui/index.ts";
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

it("renders animated loading spinners and prevents duplicate activation across Button, IconButton, and SelectPopover", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);
	let buttonClicks = 0;
	let iconClicks = 0;

	await act(async () => {
		activeRoot?.render(
			<div>
				<Button
					variant="primary"
					loading
					leadingIcon={<ArchiveBoxIcon />}
					onClick={() => {
						buttonClicks += 1;
					}}
				>
					Saving
				</Button>
				<IconButton
					label="Close drawer"
					loading
					onClick={() => {
						iconClicks += 1;
					}}
				>
					<CloseIcon />
				</IconButton>
				<SelectPopover
					label="Task status"
					value="In Progress"
					saving
					showCaret
					choices={[
						{ value: "To Do", label: "To Do" },
						{ value: "In Progress", label: "In Progress" },
					]}
					onChange={() => {}}
				/>
			</div>,
		);
	});

	const saveBtn = [...container.querySelectorAll<HTMLButtonElement>("button")].find((btn) =>
		(btn.textContent ?? "").includes("Saving"),
	)!;
	expect(saveBtn.disabled).toBe(true);
	expect(saveBtn.getAttribute("aria-busy")).toBe("true");
	expect(saveBtn.getAttribute("data-loading")).toBe("true");
	expect(saveBtn.querySelector('svg[class~="motion-safe:animate-spin"]')).toBeTruthy();

	const closeBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Close drawer"]')!;
	expect(closeBtn.disabled).toBe(true);
	expect(closeBtn.getAttribute("aria-busy")).toBe("true");
	expect(closeBtn.querySelector('svg[class~="motion-safe:animate-spin"]')).toBeTruthy();

	const selectTrigger = container.querySelector<HTMLButtonElement>('button[role="combobox"]')!;
	expect(selectTrigger.getAttribute("aria-busy")).toBe("true");
	expect(selectTrigger.getAttribute("aria-disabled")).toBe("true");
	expect(selectTrigger.querySelector('svg[class~="motion-safe:animate-spin"]')).toBeTruthy();

	await act(async () => {
		saveBtn.click();
		closeBtn.click();
		selectTrigger.click();
	});
	expect(buttonClicks).toBe(0);
	expect(iconClicks).toBe(0);
	expect(container.querySelector('[role="listbox"]')).toBeNull();
});

it("keeps Drawer and Collapsible mounted during CSS exit animations and unmounts synchronously under prefers-reduced-motion", async () => {
	const container = installDom(false);
	let reducedMotion = false;
	window.matchMedia = ((query: string) =>
		({
			matches: reducedMotion && query.includes("prefers-reduced-motion"),
			media: query,
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}) as MediaQueryList) as typeof window.matchMedia;

	class FakeAnimationEvent extends window.Event {
		animationName = "ui-exit";
	}
	(window as unknown as { AnimationEvent?: typeof Event }).AnimationEvent = FakeAnimationEvent;

	const baseGetComputedStyle = window.getComputedStyle.bind(window);
	window.getComputedStyle = ((element: Element) => {
		const computed = baseGetComputedStyle(element);
		const animName =
			element.getAttribute("data-state") === "closed" &&
			(element.classList.contains("ui-sheet-right") || element.classList.contains("ui-collapsible"))
				? "ui-exit"
				: "none";
		return new Proxy(computed, {
			get(target, prop) {
				if (prop === "animationName") return animName;
				const value = Reflect.get(target, prop);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
	}) as typeof window.getComputedStyle;

	activeRoot = createRoot(container);

	function Harness({ open }: { open: boolean }) {
		return (
			<div>
				<Drawer open={open} onClose={() => {}} label="Decision review">
					<p>Drawer content</p>
				</Drawer>
				<Collapsible open={open}>
					<p>Collapsible draft row</p>
				</Collapsible>
			</div>
		);
	}

	await act(async () => {
		activeRoot?.render(<Harness open />);
	});

	const drawerEl = container.querySelector<HTMLElement>('aside[aria-label="Decision review"]')!;
	expect(drawerEl.getAttribute("data-state")).toBe("open");
	expect((container.textContent ?? "").includes("Collapsible draft row")).toBe(true);

	await act(async () => {
		activeRoot?.render(<Harness open={false} />);
	});

	const exitingDrawer = container.querySelector<HTMLElement>('aside[aria-label="Decision review"]')!;
	const exitingCollapsible = container.querySelector<HTMLElement>(".ui-collapsible")!;
	expect(exitingDrawer).toBeTruthy();
	expect(exitingDrawer.getAttribute("data-state")).toBe("closed");
	expect(exitingCollapsible.getAttribute("data-state")).toBe("closed");

	await act(async () => {
		const cancelled = new FakeAnimationEvent("animationcancel", { bubbles: true });
		cancelled.animationName = "ui-enter";
		exitingDrawer.dispatchEvent(cancelled);
	});
	expect(exitingDrawer.isConnected).toBe(true);
	await act(async () => {
		exitingDrawer.dispatchEvent(new FakeAnimationEvent("animationend", { bubbles: true }));
		exitingCollapsible.dispatchEvent(new FakeAnimationEvent("animationend", { bubbles: true }));
	});

	expect(container.querySelector('aside[aria-label="Decision review"]')).toBeNull();
	expect(container.querySelector(".ui-collapsible")).toBeNull();

	reducedMotion = true;
	await act(async () => {
		activeRoot?.render(<Harness open />);
	});
	expect(container.querySelector('aside[aria-label="Decision review"]')).toBeTruthy();

	await act(async () => {
		activeRoot?.render(<Harness open={false} />);
	});
	expect(container.querySelector('aside[aria-label="Decision review"]')).toBeNull();
	expect(container.querySelector(".ui-collapsible")).toBeNull();
});

it("positions SegmentedControl thumb without animation on mount and enables glide animation when switching options", async () => {
	const container = installDom(false);
	class InitialFiringResizeObserver {
		private readonly callback: ResizeObserverCallback;
		constructor(callback: ResizeObserverCallback) {
			this.callback = callback;
		}
		observe() {
			// Real browsers fire ResizeObserver once when observe() is called; that initial tick must not clobber data-animate.
			this.callback([], this as unknown as ResizeObserver);
		}
		unobserve() {}
		disconnect() {}
	}
	const prevResizeObserver = globalThis.ResizeObserver;
	globalThis.ResizeObserver = InitialFiringResizeObserver as unknown as typeof ResizeObserver;

	Object.defineProperty(window.HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 84 });
	Object.defineProperty(window.HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 28 });
	Object.defineProperty(window.HTMLElement.prototype, "offsetTop", { configurable: true, get: () => 2 });
	Object.defineProperty(window.HTMLElement.prototype, "offsetLeft", {
		configurable: true,
		get(this: HTMLElement) {
			return (this.textContent ?? "").includes("List") ? 90 : 2;
		},
	});

	activeRoot = createRoot(container);

	function SwitchHarness() {
		const [mode, setMode] = useState<"board" | "list">("board");
		return (
			<SegmentedControl
				label="View layout"
				value={mode}
				onChange={setMode}
				options={[
					{ value: "board", label: "Board" },
					{ value: "list", label: "List" },
				]}
			/>
		);
	}

	try {
		await act(async () => {
			activeRoot?.render(<SwitchHarness />);
		});

		const thumb = container.querySelector<HTMLElement>('[data-segmented-thumb="true"]')!;
		expect(thumb).toBeTruthy();
		expect(thumb.getAttribute("data-animate")).toBe("false");
		expect(thumb.style.transform).toContain("translate3d(2px, 2px");

		const listBtn = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
			(btn) => btn.textContent === "List",
		)!;
		await act(async () => {
			listBtn.click();
		});

		const movedThumb = container.querySelector<HTMLElement>('[data-segmented-thumb="true"]')!;
		expect(movedThumb.getAttribute("data-animate")).toBe("true");
		expect(movedThumb.style.transform).toContain("translate3d(90px, 2px");
	} finally {
		globalThis.ResizeObserver = prevResizeObserver;
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetWidth");
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetHeight");
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetTop");
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetLeft");
	}
});
