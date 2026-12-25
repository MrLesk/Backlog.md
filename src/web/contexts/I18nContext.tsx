import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
	isLocalePreference,
	LOCALSTORAGE_LOCALE_KEY,
	type LocaleCode,
	type LocalePreference,
	resolveLocalePreference,
	type TranslationKey,
	type TranslationParams,
	translate,
	translatePlural,
} from "../i18n";

export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;
export type TranslatePluralFn = (
	count: number,
	oneKey: TranslationKey,
	otherKey: TranslationKey,
	params?: TranslationParams,
) => string;

export interface I18nContextType {
	/** Effective resolved locale code (`en`, `es`, `ja`, etc.). */
	locale: LocaleCode;
	/** Stored user preference (`auto` or an explicit `LocaleCode`). */
	preference: LocalePreference;
	setPreference: (preference: LocalePreference) => void;
	t: TranslateFn;
	tPlural: TranslatePluralFn;
}

function readStoredPreference(): LocalePreference {
	if (typeof window === "undefined") return "auto";
	try {
		const saved = window.localStorage.getItem(LOCALSTORAGE_LOCALE_KEY);
		if (isLocalePreference(saved)) return saved;
	} catch {
		// Ignore storage access errors in restricted environments.
	}
	return "auto";
}

const defaultTranslate: TranslateFn = (key, params) => translate("en", key, params);
const defaultTranslatePlural: TranslatePluralFn = (count, oneKey, otherKey, params) =>
	translatePlural("en", count, oneKey, otherKey, params);

/**
 * Default English context so standalone component unit tests work without requiring an `<I18nProvider>` wrapper.
 */
const DEFAULT_I18N_CONTEXT: I18nContextType = {
	locale: "en",
	preference: "auto",
	setPreference: () => {},
	t: defaultTranslate,
	tPlural: defaultTranslatePlural,
};

const I18nContext = createContext<I18nContextType>(DEFAULT_I18N_CONTEXT);

export function I18nProvider({
	children,
	initialPreference,
}: {
	children: React.ReactNode;
	initialPreference?: LocalePreference;
}) {
	const [preference, setPreferenceState] = useState<LocalePreference>(() => initialPreference ?? readStoredPreference());
	const [browserTick, setBrowserTick] = useState(0);

	const locale = useMemo(() => {
		void browserTick;
		return resolveLocalePreference(preference);
	}, [preference, browserTick]);

	const setPreference = useCallback((next: LocalePreference) => {
		setPreferenceState(next);
		if (typeof window !== "undefined") {
			try {
				window.localStorage.setItem(LOCALSTORAGE_LOCALE_KEY, next);
			} catch {
				// Ignore storage quota or sandbox errors.
			}
		}
	}, []);

	useEffect(() => {
		if (typeof document !== "undefined") {
			document.documentElement.lang = locale;
		}
	}, [locale]);

	useEffect(() => {
		if (typeof window === "undefined") return;
		const onLanguageChange = () => setBrowserTick((n) => n + 1);
		const onStorage = (event: StorageEvent) => {
			if (event.key === LOCALSTORAGE_LOCALE_KEY && isLocalePreference(event.newValue)) {
				setPreferenceState(event.newValue);
			}
		};
		window.addEventListener("languagechange", onLanguageChange);
		window.addEventListener("storage", onStorage);
		return () => {
			window.removeEventListener("languagechange", onLanguageChange);
			window.removeEventListener("storage", onStorage);
		};
	}, []);

	const t = useCallback<TranslateFn>((key, params) => translate(locale, key, params), [locale]);
	const tPlural = useCallback<TranslatePluralFn>(
		(count, oneKey, otherKey, params) => translatePlural(locale, count, oneKey, otherKey, params),
		[locale],
	);

	const value = useMemo<I18nContextType>(
		() => ({ locale, preference, setPreference, t, tPlural }),
		[locale, preference, setPreference, t, tPlural],
	);

	return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextType {
	return useContext(I18nContext);
}
