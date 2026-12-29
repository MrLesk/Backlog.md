import { de } from "./locales/de";
import { en, type TranslationDictionary, type TranslationKey } from "./locales/en";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { it } from "./locales/it";
import { ja } from "./locales/ja";
import { ko } from "./locales/ko";
import { ptBR } from "./locales/pt-BR";
import { tr } from "./locales/tr";
import { zhCN } from "./locales/zh-CN";

export type { TranslationDictionary, TranslationKey };

export const LOCALSTORAGE_LOCALE_KEY = "backlog-locale";

export const SUPPORTED_LOCALES = [
	{ code: "en", nativeName: "English", shortLabel: "EN" },
	{ code: "es", nativeName: "Español", shortLabel: "ES" },
	{ code: "fr", nativeName: "Français", shortLabel: "FR" },
	{ code: "de", nativeName: "Deutsch", shortLabel: "DE" },
	{ code: "pt-BR", nativeName: "Português (Brasil)", shortLabel: "PT" },
	{ code: "it", nativeName: "Italiano", shortLabel: "IT" },
	{ code: "ja", nativeName: "日本語", shortLabel: "日本語" },
	{ code: "zh-CN", nativeName: "简体中文", shortLabel: "中文" },
	{ code: "ko", nativeName: "한국어", shortLabel: "한국어" },
	{ code: "tr", nativeName: "Türkçe", shortLabel: "TR" },
] as const;

export type LocaleCode = (typeof SUPPORTED_LOCALES)[number]["code"];
export type LocalePreference = "auto" | LocaleCode;

export type TranslationParams = Record<string, string | number>;

export const DICTIONARIES: Record<LocaleCode, TranslationDictionary> = {
	en,
	es,
	fr,
	de,
	"pt-BR": ptBR,
	it,
	ja,
	"zh-CN": zhCN,
	ko,
	tr,
};

const SUPPORTED_CODE_MAP = new Map<string, LocaleCode>(
	SUPPORTED_LOCALES.map((entry) => [entry.code.toLowerCase(), entry.code]),
);

const BASE_LANGUAGE_FALLBACKS: Record<string, LocaleCode> = {
	en: "en",
	es: "es",
	fr: "fr",
	de: "de",
	pt: "pt-BR",
	it: "it",
	ja: "ja",
	zh: "zh-CN",
	ko: "ko",
	tr: "tr",
};

const pluralRulesCache = new Map<LocaleCode, Intl.PluralRules>();

function pluralRulesFor(locale: LocaleCode): Intl.PluralRules {
	const cached = pluralRulesCache.get(locale);
	if (cached) return cached;
	const created = new Intl.PluralRules(locale);
	pluralRulesCache.set(locale, created);
	return created;
}

export function isSupportedLocaleCode(value: string | null | undefined): value is LocaleCode {
	if (!value) return false;
	return SUPPORTED_LOCALES.some((entry) => entry.code === value);
}

export function isLocalePreference(value: string | null | undefined): value is LocalePreference {
	return value === "auto" || isSupportedLocaleCode(value);
}

/** Matches an arbitrary BCP-47 tag (such as `es-MX`, `pt-PT`, `zh-Hans-CN`) to a supported locale, or null. */
export function matchSupportedLocale(tag: string | null | undefined): LocaleCode | null {
	if (!tag) return null;
	const normalized = tag.trim().replace(/_/g, "-").toLowerCase();
	if (!normalized) return null;

	const exact = SUPPORTED_CODE_MAP.get(normalized);
	if (exact) return exact;

	const base = normalized.split("-")[0] ?? "";
	return BASE_LANGUAGE_FALLBACKS[base] ?? null;
}

/** Resolves the best supported locale from a browser language list, defaulting to English (`en`). */
export function resolveBrowserLocale(browserLanguages?: readonly string[]): LocaleCode {
	const candidates =
		browserLanguages ??
		(typeof navigator !== "undefined"
			? navigator.languages?.length
				? navigator.languages
				: navigator.language
					? [navigator.language]
					: []
			: []);

	for (const candidate of candidates) {
		const matched = matchSupportedLocale(candidate);
		if (matched) return matched;
	}
	return "en";
}

export function resolveLocalePreference(
	preference: LocalePreference,
	browserLanguages?: readonly string[],
): LocaleCode {
	if (preference === "auto") {
		return resolveBrowserLocale(browserLanguages);
	}
	return isSupportedLocaleCode(preference) ? preference : "en";
}

export function getLocaleNativeName(locale: LocaleCode): string {
	return SUPPORTED_LOCALES.find((entry) => entry.code === locale)?.nativeName ?? locale;
}

export function getLocaleShortLabel(locale: LocaleCode): string {
	return SUPPORTED_LOCALES.find((entry) => entry.code === locale)?.shortLabel ?? locale.toUpperCase();
}

export function translate(locale: LocaleCode, key: TranslationKey, params?: TranslationParams): string {
	const dictionary = DICTIONARIES[locale] ?? en;
	const template = dictionary[key] ?? en[key];
	if (!params) return template;

	return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, token: string) => {
		if (Object.hasOwn(params, token)) {
			const value = params[token];
			return value === undefined ? full : String(value);
		}
		return full;
	});
}

export function translatePlural(
	locale: LocaleCode,
	count: number,
	oneKey: TranslationKey,
	otherKey: TranslationKey,
	params?: TranslationParams,
): string {
	const category = pluralRulesFor(locale).select(count);
	const key = category === "one" ? oneKey : otherKey;
	return translate(locale, key, { count, ...params });
}
