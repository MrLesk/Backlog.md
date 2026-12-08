import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { BacklogConfig, Task } from "../types/index.ts";
import InitializationScreen from "../web/components/InitializationScreen.tsx";
import Settings from "../web/components/Settings.tsx";
import SideNavigation from "../web/components/SideNavigation.tsx";
import TasksPage from "../web/components/TasksPage.tsx";
import { BrowserAccessProvider } from "../web/contexts/BrowserAccessContext.tsx";
import { I18nProvider } from "../web/contexts/I18nContext.tsx";
import { ThemeProvider } from "../web/contexts/ThemeContext.tsx";
import {
	DICTIONARIES,
	LOCALSTORAGE_LOCALE_KEY,
	resolveBrowserLocale,
	SUPPORTED_LOCALES,
	type TranslationKey,
} from "../web/i18n/index.ts";
import { formatStoredDateForCompactDisplay } from "../web/utils/date-display.ts";

const originalFetch = globalThis.fetch;
const globals = [
	"window",
	"document",
	"navigator",
	"localStorage",
	"Node",
	"Element",
	"HTMLElement",
	"HTMLSelectElement",
	"Event",
	"CustomEvent",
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
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
	globalThis.localStorage = dom.window.localStorage;
	globalThis.Node = dom.window.Node;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLSelectElement = dom.window.HTMLSelectElement;
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	if (!dom.window.matchMedia) {
		dom.window.matchMedia = (() => ({
			matches: false,
			media: "",
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		})) as unknown as typeof window.matchMedia;
	}
	const prototype = dom.window.HTMLElement.prototype as unknown as {
		attachEvent: () => void;
		detachEvent: () => void;
	};
	prototype.attachEvent = () => {};
	prototype.detachEvent = () => {};
});

afterEach(() => {
	act(() => root?.unmount());
	root = undefined;
	dom?.window.close();
	dom = undefined;
	globalThis.fetch = originalFetch;
	for (const [name, descriptor] of originalGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

import { findCombobox, selectComboboxOption } from "./react-dom-input.ts";

function placeholdersOf(template: string): string[] {
	return Array.from(template.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (match) => match[1] ?? "").sort();
}

function AppTestProviders({ initialPath = "/board", children }: { initialPath?: string; children: ReactNode }) {
	return (
		<I18nProvider>
			<ThemeProvider>
				<BrowserAccessProvider>
					<MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
				</BrowserAccessProvider>
			</ThemeProvider>
		</I18nProvider>
	);
}

describe("Web UI internationalization (i18n)", () => {
	it("maintains full key and placeholder parity across all 9 supported languages", () => {
		expect(SUPPORTED_LOCALES.map((entry) => entry.code)).toEqual([
			"en",
			"es",
			"fr",
			"de",
			"pt-BR",
			"it",
			"ja",
			"zh-CN",
			"ko",
		]);

		const canonicalKeys = Object.keys(DICTIONARIES.en).sort() as TranslationKey[];
		expect(canonicalKeys.length).toBeGreaterThan(200);

		for (const { code } of SUPPORTED_LOCALES) {
			const dictionary = DICTIONARIES[code];
			expect(Object.keys(dictionary).sort()).toEqual(canonicalKeys);

			for (const key of canonicalKeys) {
				const enTemplate = DICTIONARIES.en[key];
				const translatedTemplate = dictionary[key];
				expect(typeof translatedTemplate).toBe("string");
				if (enTemplate.length > 0) {
					expect(translatedTemplate.length).toBeGreaterThan(0);
				}
				expect(placeholdersOf(translatedTemplate)).toEqual(placeholdersOf(enTemplate));
			}
		}
	});

	it("matches regional and script browser language tags with English fallback", () => {
		expect(resolveBrowserLocale(["es-MX", "en-US"])).toBe("es");
		expect(resolveBrowserLocale(["pt-PT"])).toBe("pt-BR");
		expect(resolveBrowserLocale(["zh-Hans-SG"])).toBe("zh-CN");
		expect(resolveBrowserLocale(["de-AT"])).toBe("de");
		expect(resolveBrowserLocale(["fr-CA"])).toBe("fr");
		expect(resolveBrowserLocale(["it-CH"])).toBe("it");
		expect(resolveBrowserLocale(["ja-JP"])).toBe("ja");
		expect(resolveBrowserLocale(["ko-KR"])).toBe("ko");
		expect(resolveBrowserLocale(["sv-SE", "nl-NL"])).toBe("en");
	});

	it("switches language live in the sidebar and tasks view while keeping configured workflow statuses intact", async () => {
		Object.defineProperty(globalThis.navigator, "languages", {
			value: ["es-ES"],
			configurable: true,
		});

		const sampleTasks: Task[] = [
			{
				id: "BACK-1",
				title: "Keep status intact",
				status: "In Progress",
				assignee: [],
				createdDate: "2026-07-01 10:00",
				labels: [],
				dependencies: [],
			},
		];

		const container = document.getElementById("root")!;
		root = createRoot(container);

		await act(async () => {
			root?.render(
				<AppTestProviders>
					<SideNavigation
						taskCount={1}
						feedbackCount={0}
						milestoneCount={0}
						docs={[]}
						decisions={[]}
						statuses={["To Do", "In Progress", "Done"]}
						isLoading={false}
						onRetry={async () => {}}
					/>
					<TasksPage
						layout="board"
						tasks={sampleTasks}
						statuses={["To Do", "In Progress", "Done"]}
						availableLabels={[]}
						milestones={[]}
						milestoneEntities={[]}
						archivedMilestones={[]}
						availableTypes={[]}
						hideEmptyColumns={false}
						onOpenTask={() => {}}
						onTasksUpdated={() => {}}
						onRefreshData={async () => {}}
						onNewTask={() => {}}
						isLoading={false}
					/>
				</AppTestProviders>,
			);
		});

		// Auto-detected Spanish from navigator.languages
		expect(document.documentElement.lang).toBe("es");
		expect(container.textContent).toContain("Tareas");
		expect(container.textContent).toContain("Nueva tarea");
		// Configured repository status names remain untouched
		expect(container.textContent).toContain("To Do");
		expect(container.textContent).toContain("In Progress");
		expect(container.textContent).toContain("Done");

		// Switch via sidebar LanguageSwitcher to Japanese
		const switcher = findCombobox(container, "Idioma de la interfaz");
		expect(switcher).toBeTruthy();

		await selectComboboxOption(switcher, "ja");

		expect(localStorage.getItem(LOCALSTORAGE_LOCALE_KEY)).toBe("ja");
		expect(document.documentElement.lang).toBe("ja");
		expect(container.textContent).toContain("タスク");
		expect(container.textContent).toContain("新規タスク");
		expect(container.textContent).toContain("In Progress");
	});

	it("stores language preference in browser localStorage from Settings without dirtying config.yml", async () => {
		const config: BacklogConfig = {
			projectName: "Browser Locale Only",
			statuses: ["To Do", "Done"],
			labels: [],
			dateFormat: "yyyy-mm-dd",
		};
		const configWrites: Record<string, unknown>[] = [];
		globalThis.fetch = (async (input, init) => {
			const path = String(input);
			if (path.endsWith("/statuses")) return Response.json(config.statuses);
			if (init?.method === "PUT") {
				const body = JSON.parse(String(init.body)) as Record<string, unknown>;
				configWrites.push(body);
				return Response.json({ ...config, ...body });
			}
			return Response.json(config);
		}) as typeof fetch;

		const container = document.getElementById("root")!;
		root = createRoot(container);

		await act(async () => {
			root?.render(
				<I18nProvider>
					<BrowserAccessProvider>
						<Settings />
					</BrowserAccessProvider>
				</I18nProvider>,
			);
		});

		const languageSelect = container.querySelector("#uiLanguage") as HTMLElement;
		expect(languageSelect).toBeTruthy();

		await selectComboboxOption(languageSelect, "fr");

		expect(localStorage.getItem(LOCALSTORAGE_LOCALE_KEY)).toBe("fr");
		expect(document.documentElement.lang).toBe("fr");
		expect(container.textContent).toContain("Interface Web");
		expect(container.textContent).toContain("Enregistrer");

		const saveButton = Array.from(container.querySelectorAll("button")).find((button) =>
			button.textContent?.includes("Enregistrer"),
		);
		expect(saveButton?.disabled).toBe(true);
		expect(configWrites).toHaveLength(0);
	});

	it("lets users switch language during the initialization wizard without sending locale fields to /api/init", async () => {
		const initBodies: Record<string, unknown>[] = [];
		globalThis.fetch = (async (input, init) => {
			const path = String(input);
			if (path.endsWith("/init") && init?.method === "POST") {
				const body = JSON.parse(String(init.body)) as Record<string, unknown>;
				initBodies.push(body);
				return Response.json({ success: true, projectName: body.projectName, mcpResults: {} });
			}
			return Response.json({});
		}) as typeof fetch;

		const container = document.getElementById("root")!;
		root = createRoot(container);

		await act(async () => {
			root?.render(
				<I18nProvider>
					<BrowserAccessProvider>
						<InitializationScreen onInitialized={() => {}} />
					</BrowserAccessProvider>
				</I18nProvider>,
			);
		});

		expect(container.textContent).toContain("Initialize Backlog.md");
		const wizardLanguageSelect = findCombobox(container, "Interface language");
		expect(wizardLanguageSelect).toBeTruthy();

		await selectComboboxOption(wizardLanguageSelect, "de");

		expect(localStorage.getItem(LOCALSTORAGE_LOCALE_KEY)).toBe("de");
		expect(container.textContent).toContain("Backlog.md initialisieren");
		expect(container.textContent).toContain("Projektname");
		expect(initBodies).toHaveLength(0);
	});

	it("formats compact relative dates in the selected locale while keeping exact English tokens", () => {
		const now = new Date("2026-07-10T12:00:00Z");
		expect(formatStoredDateForCompactDisplay("2026-07-10 09:00", { locale: "en", timeZone: "UTC" }, now).text).toBe(
			"today",
		);
		expect(formatStoredDateForCompactDisplay("2026-07-09 09:00", { locale: "en", timeZone: "UTC" }, now).text).toBe(
			"yesterday",
		);
		expect(formatStoredDateForCompactDisplay("2026-07-07 09:00", { locale: "en", timeZone: "UTC" }, now).text).toBe(
			"3d ago",
		);

		const esToday = formatStoredDateForCompactDisplay("2026-07-10 09:00", { locale: "es", timeZone: "UTC" }, now).text;
		const jaYesterday = formatStoredDateForCompactDisplay(
			"2026-07-09 09:00",
			{ locale: "ja", timeZone: "UTC" },
			now,
		).text;
		expect(esToday.toLowerCase()).toContain("hoy");
		expect(jaYesterday).toContain("昨日");
	});
});
