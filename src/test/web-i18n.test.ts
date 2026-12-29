import { describe, expect, it } from "bun:test";
import { getEditorToolbarLabels } from "../web/components/markdown-editor/labels.ts";
import { DICTIONARIES, matchSupportedLocale, resolveBrowserLocale, SUPPORTED_LOCALES } from "../web/i18n/index.ts";
import { en } from "../web/i18n/locales/en.ts";

function placeholders(template: string): string[] {
	return [...template.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((match) => match[1] ?? "").sort();
}

describe("web i18n", () => {
	const enKeys = Object.keys(en).sort();

	it("keeps exact key and placeholder parity across every supported locale", () => {
		for (const { code } of SUPPORTED_LOCALES) {
			const dictionary = DICTIONARIES[code];
			expect(Object.keys(dictionary).sort()).toEqual(enKeys);
			for (const key of enKeys) {
				const typedKey = key as keyof typeof en;
				expect(dictionary[typedKey].length).toBeGreaterThan(0);
				expect(placeholders(dictionary[typedKey])).toEqual(placeholders(en[typedKey]));
			}
		}
	});

	it("maps Turkish BCP-47 tags to the tr locale", () => {
		expect(matchSupportedLocale("tr")).toBe("tr");
		expect(matchSupportedLocale("tr-TR")).toBe("tr");
		expect(matchSupportedLocale("tr_TR")).toBe("tr");
		expect(resolveBrowserLocale(["tr-TR", "en-US"])).toBe("tr");
	});

	it("provides localized editor toolbar labels for Turkish", () => {
		const labels = getEditorToolbarLabels("tr");
		expect(labels.undo).toBe("Geri al");
		expect(labels.styles.p).toBe("Normal metin");
		expect(labels.tableSize(3, 4)).toBe("3 × 4 tablo");
		expect(labels.backTo("Görev")).toBe("Geri dön: Görev");
	});
});
