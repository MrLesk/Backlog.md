/** Flowcharts and sequence diagrams use the page colors over Mermaid's light or dark theme. */
const MERMAID_VARIABLES_BY_TOKEN: Record<string, readonly string[]> = {
	// The page under a diagram, and what lies flat on it: subgraphs, edge labels and notes.
	"--color-surface": ["background", "clusterBkg", "edgeLabelBackground", "noteBkgColor"],
	// Boxes: flowchart nodes, sequence participants, activation bars and the label of a loop or alt frame.
	"--color-surface-2": ["mainBkg", "actorBkg", "activationBkgColor", "labelBoxBkgColor"],
	// Hairlines: the outlines of subgraphs and notes, and the lifelines.
	"--color-line": ["clusterBorder", "noteBorderColor", "actorLineColor"],
	// The outlines of boxes and of loop or alt frames, and the edges and messages with their arrowheads and number
	// circles.
	"--color-ink-3": [
		"nodeBorder",
		"actorBorder",
		"activationBorderColor",
		"labelBoxBorderColor",
		"lineColor",
		"arrowheadColor",
		"signalColor",
	],
	// Text.
	"--color-ink": [
		"textColor",
		"nodeTextColor",
		"titleColor",
		"actorTextColor",
		"signalTextColor",
		"loopTextColor",
		"noteTextColor",
	],
	// The number on the circle of an autonumbered message.
	"--color-on-ink": ["sequenceNumberColor"],
};

/** Mermaid's theme variables, each in the value its token has in the theme on the page. */
function themeVariablesFromTokens(rootStyle: CSSStyleDeclaration): Record<string, string> {
	return Object.fromEntries(
		Object.entries(MERMAID_VARIABLES_BY_TOKEN).flatMap(([token, variables]) => {
			const color = rootStyle.getPropertyValue(token).trim();
			return variables.map((variable) => [variable, color]);
		}),
	);
}

let initializedTheme: "light" | "dark" | undefined;

export async function renderMermaidIn(element: HTMLElement, theme: "light" | "dark" = "light"): Promise<void> {
	const codeBlocks = element.querySelectorAll("pre > code.language-mermaid");
	if (codeBlocks.length === 0) return;

	try {
		// Bundle the diagram modules into the CLI. The CDN entry fetches each one at runtime.
		const { default: mermaid } = await import("mermaid");
		if (initializedTheme !== theme) {
			const rootStyle = window.getComputedStyle(document.documentElement);
			mermaid.initialize({
				startOnLoad: false,
				securityLevel: "strict",
				theme: theme === "dark" ? "dark" : "default",
				themeVariables: {
					...themeVariablesFromTokens(rootStyle),
					// Mermaid 13 otherwise cycles through a palette instead of using the actor colors.
					borderColorArray: [],
					bkgColorArray: [],
				},
				fontFamily: rootStyle.getPropertyValue("--font-sans").trim(),
				layout: "dagre",
				look: "classic",
			});
			initializedTheme = theme;
		}

		const nodes: HTMLElement[] = [];
		for (const code of codeBlocks) {
			const pre = code.parentElement;
			if (!pre || !element.contains(pre)) continue;
			const wrapper = document.createElement("div");
			wrapper.className = "mermaid";
			// Keep tags in Markdown labels as text when Mermaid reads the wrapper's HTML.
			wrapper.textContent = (code.textContent ?? "").replace(/<(?=\/?[A-Za-z])/g, "&lt;");
			pre.replaceWith(wrapper);
			nodes.push(wrapper);
		}
		await mermaid.run({ nodes });
	} catch (error) {
		console.warn("Mermaid rendering failed", error);
	}
}
