export type BrowserLoadingState =
	| { type: "loading"; message: string | null }
	| { type: "loaded" }
	| { type: "error"; message: string };

export function parseBrowserLoadingState(value: unknown): BrowserLoadingState | null {
	try {
		if (typeof value === "string" && !value.startsWith("{")) return null;
		const state: unknown = typeof value === "string" ? JSON.parse(value) : value;
		if (typeof state !== "object" || !state || !("type" in state)) return null;
		if (state.type === "loaded") return { type: "loaded" };
		if (!("message" in state)) return null;
		if (state.type === "loading" && (typeof state.message === "string" || state.message === null)) {
			return { type: "loading", message: state.message };
		}
		if (state.type === "error" && typeof state.message === "string") {
			return { type: "error", message: state.message };
		}
	} catch {}

	return null;
}
