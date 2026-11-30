import { afterEach, beforeEach, expect, it, spyOn } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ManagedDocument } from "../types";
import DocumentationDetail from "../web/components/DocumentationDetail";
import { ThemeProvider } from "../web/contexts/ThemeContext";
import { apiClient, ApiError } from "../web/lib/api";

const initial: ManagedDocument = {
	id: "doc-1",
	title: "Service guide",
	type: "guide",
	createdDate: "2026-01-01",
	rawContent: "Read this.",
	tags: ["service"],
	path: "guides/doc-1.md",
};

let dom: JSDOM;
let root: Root;
let main: HTMLElement;
let record: ManagedDocument;
const globals = [
	"window",
	"document",
	"localStorage",
	"requestAnimationFrame",
	"cancelAnimationFrame",
	"IS_REACT_ACT_ENVIRONMENT",
] as const;
let previous: (PropertyDescriptor | undefined)[];

beforeEach(() => {
	dom = new JSDOM("<main></main>", { url: "http://localhost", pretendToBeVisual: true });
	previous = globals.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
	for (const key of globals) {
		const value = key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key as keyof Window];
		Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
	}
	main = dom.window.document.querySelector("main")!;
	root = createRoot(main);
	record = { ...initial };
});
afterEach(() => {
	act(() => root.unmount());
	dom.window.close();
	globals.forEach((key, index) => {
		if (previous[index]) Object.defineProperty(globalThis, key, previous[index]!);
		else Reflect.deleteProperty(globalThis, key);
	});
});

async function render(refreshVersion = 0) {
	await act(async () =>
		root.render(
			<ThemeProvider>
				<MemoryRouter initialEntries={["/documentation/1"]}>
					<Routes>
						<Route
							path="/documentation/:id"
							element={<DocumentationDetail refreshVersion={refreshVersion} onRefreshData={async () => {}} />}
						/>
					</Routes>
				</MemoryRouter>
			</ThemeProvider>,
		),
	);
}

it("saves only the chosen property and leaves the document text intact", async () => {
	const read = spyOn(apiClient, "fetchDoc").mockImplementation(async () => record);
	const write = spyOn(apiClient, "updateDoc").mockImplementation(async (_id, changes) => {
		record = { ...record, ...changes, path: record.path };
		return record;
	});
	try {
		await render();
		const type = main.querySelector<HTMLSelectElement>('select[aria-label="Type"]')!;
		await act(async () => {
			type.dispatchEvent(new window.Event("change", { bubbles: true }));
		});
		expect(write).not.toHaveBeenCalled();
		await act(async () => {
			type.value = "specification";
			type.dispatchEvent(new window.Event("change", { bubbles: true }));
		});
		expect(write).toHaveBeenNthCalledWith(1, "doc-1", { type: "specification" }, "managed");
		await act(async () => main.querySelector<HTMLButtonElement>('button[aria-label="Remove service"]')!.click());
		expect(write).toHaveBeenNthCalledWith(2, "doc-1", { tags: [] }, "managed");
		expect(main.querySelector("[data-record-prose]")?.textContent).toContain("Read this.");
		expect(type.value).toBe("specification");
	} finally {
		read.mockRestore();
		write.mockRestore();
	}
});

it("keeps the stored type visible and reports a refused property change", async () => {
	const read = spyOn(apiClient, "fetchDoc").mockResolvedValue(record);
	const write = spyOn(apiClient, "updateDoc").mockRejectedValue(new Error("Could not write document"));
	try {
		await render();
		const type = main.querySelector<HTMLSelectElement>('select[aria-label="Type"]')!;
		await act(async () => {
			type.value = "specification";
			type.dispatchEvent(new window.Event("change", { bubbles: true }));
		});
		expect(type.value).toBe("guide");
		expect(main.querySelector('[role="alert"]')?.textContent).toBe("Could not write document");
	} finally {
		read.mockRestore();
		write.mockRestore();
	}
});

it("removes editing controls when a live update makes the open document ID ambiguous", async () => {
	const read = spyOn(apiClient, "fetchDoc")
		.mockResolvedValueOnce(record)
		.mockRejectedValueOnce(new ApiError("doc-1 and doc-01 both claim this ID.", 409));
	try {
		await render();
		expect(main.querySelector('select[aria-label="Type"]')).not.toBeNull();
		await render(1);
		expect(main.querySelector('[role="alert"]')?.textContent).toContain("doc-01");
		expect(main.querySelector('select[aria-label="Type"]')).toBeNull();
		expect(main.querySelector("[data-record-prose]")).toBeNull();
	} finally {
		read.mockRestore();
	}
});

it("keeps the outline attached to the visible headings when the preview is rebuilt", async () => {
	const source = "# Service guide\n\n## Starting the service\n\nRead the steps.";
	record = { ...initial, rawContent: source };
	const read = spyOn(apiClient, "fetchDoc").mockImplementation(async () => record);
	try {
		await render();
		// An external title edit makes the previously repeated leading heading part of the reading text.
		record = { ...record, title: "Updated guide" };
		await render(1);
		const outline = main.querySelector('nav[aria-label="On this page"]')!;
		const buttons = Array.from(outline.querySelectorAll("button"));
		expect(buttons.map((button) => button.textContent)).toEqual(["Service guide", "Starting the service"]);
		await act(async () => buttons[0]!.click());
		expect(dom.window.document.activeElement).toBe(main.querySelector("[data-record-prose] h1")!);
	} finally {
		read.mockRestore();
	}
});
