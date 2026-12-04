import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { type Location, MemoryRouter, useLocation, useNavigationType } from "react-router-dom";
import type { Task } from "../types/index.ts";
import TaskDetails from "../web/components/TaskDetails";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { TaskIdIndexProvider } from "../web/contexts/TaskIdIndexContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext";
import { ApiError, apiClient } from "../web/lib/api";

// The file viewer of the task page: file rows are links to #file=<path> on the task's own address, the viewer takes
// the place of the task text, and Back, Escape and the breadcrumb return to it.

const task: Task = {
	id: "BACK-1",
	title: "Task with files",
	status: "To Do",
	assignee: [],
	createdDate: "2026-08-07",
	labels: [],
	dependencies: [],
	references: ["src/app.ts", "https://example.com/spec"],
	modifiedFiles: ["src/app.ts", "src/other.ts"],
};

const FILES: Record<string, string> = {
	"src/app.ts": "const answer = 42;\nlet name = 'backlog';\n",
	"src/other.ts": "export {};\n",
};

const originalFetchProjectFile = apiClient.fetchProjectFile;
const originalOpenProjectFileInEditor = apiClient.openProjectFileInEditor;

let activeRoot: Root | null = null;
let activeDom: JSDOM | null = null;
let current: { location: Location; navigationType: string } | null = null;
let readPaths: string[] = [];

const setupDom = () => {
	activeDom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = activeDom.window as unknown as Window & typeof globalThis;
	globalThis.document = activeDom.window.document as Document;
	globalThis.navigator = activeDom.window.navigator as Navigator;
	globalThis.localStorage = activeDom.window.localStorage;
	globalThis.Element = activeDom.window.Element;
	globalThis.HTMLElement = activeDom.window.HTMLElement;
	globalThis.HTMLInputElement = activeDom.window.HTMLInputElement;
	globalThis.HTMLTextAreaElement = activeDom.window.HTMLTextAreaElement;
	globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => window.setTimeout(callback, 0);
	globalThis.cancelAnimationFrame = (handle: number) => window.clearTimeout(handle);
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
};

function LocationProbe() {
	current = { location: useLocation(), navigationType: useNavigationType() };
	return null;
}

/** The task page at `entry`, opened from Milestones (its history state names the page beneath). */
const renderPage = async (
	entry: { pathname: string; search?: string; hash?: string },
	wrap: (page: ReactNode) => ReactNode = (page) => page,
): Promise<HTMLElement> => {
	setupDom();
	readPaths = [];
	apiClient.fetchProjectFile = async (path: string) => {
		readPaths.push(path);
		const content = FILES[path];
		if (content === undefined) throw new ApiError(`${path} is a binary file, so the viewer does not show it.`, 422);
		return { path, content };
	};
	const container = document.getElementById("root") as HTMLElement;
	activeRoot = createRoot(container);
	await act(async () => {
		activeRoot?.render(
			<MemoryRouter initialEntries={[{ ...entry, state: { background: { pathname: "/milestones", search: "" } } }]}>
				<ThemeProvider>
					<TaskIdIndexProvider tasks={[task]}>
						<LocationProbe />
						{wrap(<TaskDetails task={task} onClose={() => {}} availableTasks={[task]} />)}
					</TaskIdIndexProvider>
				</ThemeProvider>
			</MemoryRouter>,
		);
		await Promise.resolve();
	});
	await settle();
	return container;
};

/** Lets the file read and the renders after it finish. */
const settle = async () => {
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
};

const click = async (element: Element) => {
	await act(async () => {
		element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
		await Promise.resolve();
	});
	await settle();
};

const pressKey = async (element: Element, key: string) => {
	await act(async () => {
		element.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
		await Promise.resolve();
	});
	await settle();
};

const panel = (container: HTMLElement, title: string) =>
	Array.from(container.querySelectorAll("section")).find((section) =>
		section.querySelector("h3")?.textContent?.startsWith(title),
	) as HTMLElement;

const fileLink = (container: HTMLElement, panelTitle: string, path: string) =>
	Array.from(panel(container, panelTitle).querySelectorAll("a")).find(
		(link) => link.textContent === path,
	) as HTMLAnchorElement;

const viewer = (container: HTMLElement) => container.querySelector('section[aria-label="File viewer"]');
const taskTitle = (container: HTMLElement) => container.querySelector("h2");
const isShown = (element: Element | null) => Boolean(element) && !element?.closest(".hidden");

afterEach(() => {
	if (activeRoot) {
		act(() => {
			activeRoot?.unmount();
		});
		activeRoot = null;
	}
	activeDom?.window.close();
	activeDom = null;
	apiClient.fetchProjectFile = originalFetchProjectFile;
	apiClient.openProjectFileInEditor = originalOpenProjectFileInEditor;
});

describe("Task file viewer", () => {
	it("opens a file from its row in place of the task text, keeping the task's address and history state", async () => {
		const container = await renderPage({ pathname: "/tasks/BACK-1/Task-with-files", search: "?labels=web" });

		const reference = fileLink(container, "References", "src/app.ts");
		expect(reference.getAttribute("href")).toBe("/tasks/BACK-1/Task-with-files?labels=web#file=src/app.ts");
		await click(reference);

		expect(current?.location.hash).toBe("#file=src/app.ts");
		expect(current?.navigationType).toBe("REPLACE");
		expect(current?.location.state).toEqual({ background: { pathname: "/milestones", search: "" } });
		expect(readPaths).toEqual(["src/app.ts"]);
		expect(isShown(taskTitle(container))).toBe(false);
		const shown = viewer(container);
		expect(shown?.textContent).toContain("2 lines");
		const lines = Array.from(shown?.querySelectorAll("ol li") ?? []);
		expect(lines.map((line) => line.textContent)).toEqual(["1const answer = 42;", "2let name = 'backlog';"]);
		expect(lines[0]?.querySelector(".text-syntax-keyword")?.textContent).toBe("const");
		// The open file is marked in both lists; the head shows the file's name after the task ID.
		expect(fileLink(container, "References", "src/app.ts").getAttribute("aria-current")).toBe("true");
		expect(fileLink(container, "Modified files", "src/app.ts").getAttribute("aria-current")).toBe("true");
		expect(container.querySelector('nav[aria-label="Breadcrumb"]')?.textContent).toContain("BACK-1app.ts");

		await click(fileLink(container, "Modified files", "src/other.ts"));
		expect(current?.location.hash).toBe("#file=src/other.ts");
		expect(readPaths).toEqual(["src/app.ts", "src/other.ts"]);
		expect(viewer(container)?.textContent).toContain("1 line");
	});

	it("reopens the file of the address, and Back, Escape and the breadcrumb return to the task text", async () => {
		const container = await renderPage({ pathname: "/tasks/BACK-1", hash: "#file=src/app.ts" });
		expect(isShown(viewer(container))).toBe(true);

		// E edits the task only while its text is shown.
		await pressKey(container.querySelector("article") as Element, "e");
		expect(container.textContent).not.toContain("Save");

		await pressKey(container.querySelector("article") as Element, "Escape");
		expect(current?.location.hash).toBe("");
		expect(current?.navigationType).toBe("REPLACE");
		expect(current?.location.state).toEqual({ background: { pathname: "/milestones", search: "" } });
		expect(viewer(container)).toBeNull();
		expect(isShown(taskTitle(container))).toBe(true);

		const row = fileLink(container, "Modified files", "src/app.ts");
		row.focus();
		await click(row);
		const back = Array.from(viewer(container)?.querySelectorAll("button") ?? []).find(
			(button) => button.textContent?.trim() === "Back",
		) as HTMLButtonElement;
		back.focus();
		await click(back);
		expect(current?.location.hash).toBe("");
		expect(document.activeElement).toBe(fileLink(container, "Modified files", "src/app.ts"));

		await click(fileLink(container, "References", "src/app.ts"));
		const taskCrumb = Array.from(container.querySelectorAll('nav[aria-label="Breadcrumb"] a')).find(
			(link) => link.textContent === "BACK-1",
		) as HTMLAnchorElement;
		await click(taskCrumb);
		expect(current?.location.hash).toBe("");
		expect(viewer(container)).toBeNull();
	});

	it("shows the server's reason for a file it does not show", async () => {
		const container = await renderPage({ pathname: "/tasks/BACK-1", hash: "#file=assets/logo.png" });

		expect(viewer(container)?.textContent).toContain("assets/logo.png is a binary file, so the viewer does not show it.");
		expect(viewer(container)?.querySelector("ol")).toBeNull();
	});

	it("opens a file in the editor once per request and shows why it could not, with the path", async () => {
		const requests: string[] = [];
		let reject: (error: Error) => void = () => {};
		apiClient.openProjectFileInEditor = (path: string) => {
			requests.push(path);
			return new Promise((_, rejectRequest) => {
				reject = rejectRequest;
			});
		};
		const container = await renderPage({ pathname: "/tasks/BACK-1" });
		const editorButton = panel(container, "Modified files").querySelector(
			'button[aria-label="Open src/other.ts in your editor"]',
		) as HTMLButtonElement;

		await click(editorButton);
		await click(editorButton);
		expect(requests).toEqual(["src/other.ts"]);

		const reason =
			"nano runs in a terminal, so the browser cannot open it. It is the default editor when neither EDITOR nor defaultEditor is set.";
		await act(async () => {
			reject(new ApiError(reason, 422, "Unprocessable Content", { error: reason, path: "src/other.ts" }));
			await Promise.resolve();
		});
		const notice = panel(container, "Modified files").querySelector('[role="alert"]');
		expect(notice?.textContent).toContain(reason);
		expect(notice?.querySelector("code")?.textContent).toBe("src/other.ts");
	});

	it("keeps the viewer's editor failure with its file", async () => {
		const reason = "code is not installed or not on the PATH of the server. It is set by the EDITOR environment variable.";
		apiClient.openProjectFileInEditor = async (path: string) => {
			throw new ApiError(reason, 422, "Unprocessable Content", { error: reason, path });
		};
		const container = await renderPage({ pathname: "/tasks/BACK-1", hash: "#file=src/app.ts" });
		const openInEditor = Array.from(viewer(container)?.querySelectorAll("button") ?? []).find(
			(button) => button.textContent?.trim() === "Open in editor",
		) as HTMLButtonElement;

		await click(openInEditor);
		expect(viewer(container)?.querySelector('[role="alert"] code')?.textContent).toBe("src/app.ts");

		await click(fileLink(container, "Modified files", "src/other.ts"));
		expect(viewer(container)?.textContent).toContain("1 line");
		expect(viewer(container)?.querySelector('[role="alert"]')).toBeNull();
	});

	it("keeps plain rows in edit mode and in a static export", async () => {
		const editing = await renderPage({ pathname: "/tasks/BACK-1" });
		const editButton = Array.from(editing.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Edit");
		await click(editButton as Element);
		expect(panel(editing, "Modified files").querySelector("a")).toBeNull();
		expect(editing.querySelector('button[aria-label$="in your editor"]')).toBeNull();
		act(() => activeRoot?.unmount());
		activeRoot = null;

		const exported = await renderPage({ pathname: "/tasks/BACK-1", hash: "#file=src/app.ts" }, (page) => (
			<BrowserAccessProvider snapshot={{ version: "1.0.0", config: { projectName: "Export", statuses: ["To Do"], labels: [], dateFormat: "yyyy-mm-dd" } }}>
				{page}
			</BrowserAccessProvider>
		));
		expect(viewer(exported)).toBeNull();
		expect(panel(exported, "Modified files").querySelector("a")).toBeNull();
		expect(exported.querySelector('button[aria-label$="in your editor"]')).toBeNull();
		expect(readPaths).toEqual([]);
	});
});
