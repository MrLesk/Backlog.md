// Type definitions for Mermaid API
interface MermaidAPI {
	initialize: (config: MermaidConfig) => void;
	run?: (options?: MermaidRunOptions) => Promise<void>;
	render: (id: string, text: string) => Promise<MermaidRenderResult>;
}

interface MermaidConfig {
	startOnLoad?: boolean;
	securityLevel?: "strict" | "loose" | "antiscript" | "sandbox";
	theme?: "base" | "default" | "dark" | "forest" | "neutral" | "null";
	logLevel?: number;
	[key: string]: unknown;
}

interface MermaidRunOptions {
	nodes?: HTMLElement[];
	querySelector?: string;
	suppressErrors?: boolean;
}

interface MermaidRenderResult {
	svg: string;
	bindFunctions?: (element: HTMLElement) => void;
}

interface MermaidModule {
	default: MermaidAPI;
}

type MermaidGlobal = typeof globalThis & {
	__MERMAID_MOCK__?: MermaidModule;
};

let mermaidModule: MermaidModule | null = null;
let initializedApi: MermaidAPI | undefined;
let initializedTheme: "default" | "dark" | undefined;

export async function ensureMermaid(): Promise<MermaidModule> {
	const mock = (globalThis as MermaidGlobal).__MERMAID_MOCK__;
	if (mock) return mock;

	if (mermaidModule) return mermaidModule;

	// Import Mermaid's prebuilt browser bundle so the single-file CLI build
	// keeps Mermaid embedded without traversing the parser dependency graph.
	mermaidModule = (await import("mermaid/dist/mermaid.esm.mjs")) as unknown as MermaidModule;
	return mermaidModule;
}

function initializeMermaid(mermaid: MermaidAPI, theme: "default" | "dark"): void {
	if (initializedApi === mermaid && initializedTheme === theme) return;
	mermaid.initialize({
		startOnLoad: false,
		securityLevel: "strict",
		theme,
		layout: "dagre",
		look: "classic",
	});
	initializedApi = mermaid;
	initializedTheme = theme;
}

export async function renderMermaidIn(element: HTMLElement, theme: "light" | "dark" = "light"): Promise<void> {
	// Check for mermaid blocks before touching the heavy library so plain markdown stays fast.
	const codeBlocks = Array.from(element.querySelectorAll("pre > code.language-mermaid")) as HTMLElement[];
	if (codeBlocks.length === 0) {
		return;
	}

	try {
		const m = await ensureMermaid();
		initializeMermaid(m.default, theme === "dark" ? "dark" : "default");

		// Find mermaid code blocks and render each into a generated div
		for (const codeEl of codeBlocks) {
			const parent = codeEl.parentElement as HTMLElement;
			if (!parent || !element.contains(parent)) continue;
			// Mermaid renders HTML it finds in diagram text, so tag starts are handed over as `&lt;`:
			// labels show text such as `<id>` as written, and HTML from Markdown files never becomes
			// elements. The cost is that Mermaid syntax with a letter right after `<`, such as
			// `<<interface>>`, does not reach Mermaid intact.
			const diagramText = (codeEl.textContent || "").replace(/<(?=[A-Za-z])/g, "&lt;");

			// Create container for mermaid
			const wrapper = document.createElement("div");
			wrapper.className = "mermaid";
			wrapper.textContent = diagramText;

			// Replace the code block's parent (pre) with our wrapper so it's in the DOM
			parent.replaceWith(wrapper);

			try {
				if (m?.default?.run) {
					try {
						await m.default.run({ nodes: [wrapper] });
						continue;
					} catch {
						// Continue to render fallback if run fails
					}
				}

				if (m?.default?.render) {
					const id = `mermaid-${Math.random().toString(36).slice(2, 9)}`;
					try {
						const result = await m.default.render(id, diagramText);
						wrapper.innerHTML = result.svg;

						// Bind interactive functions if available (for click events, etc.)
						if (result.bindFunctions) {
							result.bindFunctions(wrapper);
						}
						continue;
					} catch {
						// Continue to next fallback if render fails
					}
				}

				// If none of the above worked, log warning
				console.warn("mermaid: no compatible render method found, leaving raw code block");
			} catch (err) {
				console.warn("mermaid render failed", err);
			}
		}
	} catch (err) {
		console.warn("Failed to load mermaid", err);
	}
}
