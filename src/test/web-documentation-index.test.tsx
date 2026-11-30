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
		createdDate: "2026-01-02T01:00:00Z",
		rawContent: "",
	},
	{ id: "doc-1", title: "Start here", type: "guide", path: "start.md", createdDate: "2026-01-01", rawContent: "" },
	{
		id: "doc-4",
		title: "Upgrade",
		type: "guide",
		path: "guides/setup/upgrade.md",
		createdDate: "2025-12-31",
		updatedDate: "2026-01-02T00:15:00-02:00",
		rawContent: "",
	},
	{ id: "doc-5", title: "Welcome", type: "readme", path: "welcome.md", createdDate: "2026-01-03", rawContent: "" },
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

	function render(query = "", docs = documents) {
		window.history.replaceState(null, "", `/documentation${query}`);
		act(() =>
			root.render(
				<BrowserRouter>
					<DocumentationIndex docs={docs} isLoading={false} onRetry={() => {}} />
				</BrowserRouter>,
			),
		);
	}

	const links = () => Array.from(document.querySelectorAll("li a"), (link) => link.getAttribute("href"));

	it("lists top-level records first, sorts each folder by latest update and toggles only the chosen group", () => {
		render();
		const folders = Array.from(document.querySelectorAll<HTMLButtonElement>("h3 button"));
		expect(folders.map((folder) => folder.textContent)).toEqual(["Top level2", "guides/setup2", "specs1"]);
		expect(links()).toEqual([
			"/documentation/5/welcome",
			"/documentation/1/start-here",
			"/documentation/4/upgrade",
			"/documentation/2/install",
			"/documentation/3/networking",
		]);
		const nested = folders[1]!;
		act(() => nested.click());
		const list = document.getElementById(nested.getAttribute("aria-controls")!);
		expect(list?.hidden).toBe(true);
		expect(document.querySelector("ul")?.hidden).toBe(false);
		act(() => nested.click());
		expect(list?.hidden).toBe(false);
	});

	it("gives equal filenames distinct routes and finds them by the full Docs-relative path", () => {
		const paths = ["guides/README.md", "guides/sub & dir/README.md"];
		const docs = paths.map(
			(path): Document => ({
				id: "",
				kind: "file",
				path,
				title: "Setup",
				type: "guide",
				createdDate: "",
				rawContent: "",
			}),
		);
		render("", docs);
		expect(links()).toEqual(paths.map((path) => `/documentation/file?${new URLSearchParams({ path })}`));
		act(() => {
			window.history.pushState(null, "", "?search=sub+%26+dir");
			window.dispatchEvent(new window.PopStateEvent("popstate"));
		});
		expect(links()).toEqual(["/documentation/file?path=guides%2Fsub+%26+dir%2FREADME.md"]);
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
