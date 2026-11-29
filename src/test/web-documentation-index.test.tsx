import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import type { Document } from "../types";
import DocumentationIndex from "../web/components/DocumentationIndex";

const documents: Document[] = [
	{
		id: "doc-3",
		title: "Networking",
		type: "specification",
		path: "specs/network.md",
		createdDate: "2026-01-03",
		rawContent: "",
	},
	{
		id: "doc-2",
		title: "Install",
		type: "guide",
		path: "guides/setup/install.md",
		createdDate: "2026-01-02",
		rawContent: "",
	},
	{ id: "doc-1", title: "Start here", type: "guide", path: "start.md", createdDate: "2026-01-01", rawContent: "" },
];

describe("Docs index", () => {
	let dom: JSDOM;
	let root: Root;
	const globals = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"] as const;
	let previous: (PropertyDescriptor | undefined)[];

	beforeEach(() => {
		previous = globals.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
		dom = new JSDOM("<main></main>", { url: "http://localhost/documentation" });
		Object.defineProperties(globalThis, {
			window: { configurable: true, value: dom.window },
			document: { configurable: true, value: dom.window.document },
			IS_REACT_ACT_ENVIRONMENT: { configurable: true, writable: true, value: true },
		});
		root = createRoot(dom.window.document.querySelector("main")!);
	});

	afterEach(() => {
		act(() => root.unmount());
		dom.window.close();
		for (const [index, key] of globals.entries()) {
			const descriptor = previous[index];
			if (descriptor) Object.defineProperty(globalThis, key, descriptor);
			else Reflect.deleteProperty(globalThis, key);
		}
	});

	function render(query = "") {
		window.history.replaceState(null, "", `/documentation${query}`);
		act(() =>
			root.render(
				<BrowserRouter>
					<DocumentationIndex docs={documents} isLoading={false} onRetry={() => {}} />
				</BrowserRouter>,
			),
		);
	}

	const links = () => Array.from(document.querySelectorAll("li a"), (link) => link.getAttribute("href"));

	it("groups by folder with top-level records first, and toggles only the chosen group", () => {
		render();
		const folders = Array.from(document.querySelectorAll<HTMLButtonElement>("h3 button"));
		expect(folders.map((folder) => folder.textContent)).toEqual(["Top level1", "guides/setup1", "specs1"]);
		expect(links()).toEqual(["/documentation/1/start-here", "/documentation/2/install", "/documentation/3/networking"]);
		const nested = folders[1]!;
		act(() => nested.click());
		const list = document.getElementById(nested.getAttribute("aria-controls")!);
		expect(list?.hidden).toBe(true);
		expect(document.querySelector("ul")?.hidden).toBe(false);
		act(() => nested.click());
		expect(list?.hidden).toBe(false);
	});

	it("combines a type from the URL with case-insensitive ID search and updates the URL from a filter button", () => {
		render("?type=specification&search=DOC-2");
		expect(document.querySelector("main")?.textContent).toContain("No documents match");
		const guides = Array.from(document.querySelectorAll("button")).find((button) => button.textContent === "Guides")!;
		act(() => guides.click());
		expect(links()).toEqual(["/documentation/2/install"]);
		expect(new URLSearchParams(window.location.search).get("type")).toBe("guide");
		expect(guides.getAttribute("aria-pressed")).toBe("true");
	});
});
