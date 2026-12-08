import { afterEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import InitializationScreen from "../web/components/InitializationScreen.tsx";
import { apiClient } from "../web/lib/api.ts";
import { setNativeInputValue } from "./react-dom-input.ts";

const originalCheckStatus = apiClient.checkStatus.bind(apiClient);
const originalInitializeProject = apiClient.initializeProject.bind(apiClient);
let activeRoot: Root | null = null;

function setupDom(): HTMLElement {
	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost",
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as Document;
	globalThis.navigator = dom.window.navigator as Navigator;
	globalThis.localStorage = dom.window.localStorage;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLInputElement = dom.window.HTMLInputElement;

	const htmlElementPrototype = window.HTMLElement.prototype as unknown as {
		attachEvent?: () => void;
		detachEvent?: () => void;
	};
	htmlElementPrototype.attachEvent ??= () => {};
	htmlElementPrototype.detachEvent ??= () => {};

	apiClient.checkStatus = async () => ({ initialized: false, projectPath: "/tmp/cursor-web-init" });

	const container = document.getElementById("root");
	expect(container).toBeTruthy();
	return container as HTMLElement;
}

async function click(element: Element): Promise<void> {
	await act(async () => {
		element.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
		await Promise.resolve();
	});
}

async function setInputValue(input: HTMLInputElement, value: string): Promise<void> {
	await act(async () => {
		setNativeInputValue(input, value);
		await Promise.resolve();
	});
}

function button(container: HTMLElement, label: string): HTMLButtonElement {
	const match = Array.from(container.querySelectorAll("button")).find(
		(candidate) => candidate.textContent?.trim() === label,
	);
	expect(match).toBeTruthy();
	return match as HTMLButtonElement;
}

afterEach(() => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	apiClient.checkStatus = originalCheckStatus;
	apiClient.initializeProject = originalInitializeProject;
});

describe("Web initialization screen", () => {
	it("prefills project name and initializes in one step without AI integration prompts", async () => {
		const container = setupDom();
		let submitted: Parameters<typeof apiClient.initializeProject>[0] | undefined;
		let initialized = false;
		apiClient.initializeProject = async (options) => {
			submitted = options;
			return { success: true, projectName: options.projectName };
		};

		activeRoot = createRoot(container);
		await act(async () => {
			activeRoot?.render(<InitializationScreen onInitialized={() => (initialized = true)} />);
			await Promise.resolve();
		});

		const projectName = container.querySelector("input[placeholder='My Awesome Project']") as HTMLInputElement;
		expect(projectName.value).toBe("cursor-web-init");
		await setInputValue(projectName, "Zero Prompt Web Init");

		expect(container.querySelector("input[name='integrationMode']")).toBeNull();

		await click(button(container, "Initialize Project"));

		expect(submitted?.projectName).toBe("Zero Prompt Web Init");
		expect(initialized).toBe(true);
	});
});
