import { useMemo } from "react";
import { useI18n } from "../contexts/I18nContext";
import {
	getLocaleNativeName,
	getLocaleShortLabel,
	isLocalePreference,
	SUPPORTED_LOCALES,
} from "../i18n";
import SelectPopover, { type SelectChoice } from "./ui/SelectPopover";

interface LanguageSwitcherProps {
	/**
	 * - `sidebar`: compact icon + short code button in the sidebar footer beside ThemeToggle
	 * - `field`: property-field control for Settings
	 * - `pill`: compact header control for the top bar of InitializationScreen
	 */
	variant?: "sidebar" | "field" | "pill";
	collapsed?: boolean;
	id?: string;
}

function GlobeIcon({ className = "size-4 shrink-0" }: { className?: string }) {
	return (
		<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
			<circle cx="8" cy="8" r="5.75" />
			<path d="M2.5 8h11M8 2.25c1.6 1.55 2.45 3.55 2.45 5.75S9.6 12.2 8 13.75C6.4 12.2 5.55 10.2 5.55 8S6.4 3.8 8 2.25Z" />
		</svg>
	);
}

export function LanguageSwitcher({ variant = "sidebar", collapsed = false, id }: LanguageSwitcherProps) {
	const { locale, preference, setPreference, t } = useI18n();
	const accessibleLabel = t("language.switchLabel");

	const choices = useMemo<SelectChoice[]>(
		() => [
			{
				value: "auto",
				label: `${t("language.auto")} (${getLocaleNativeName(locale)})`,
				badge: getLocaleShortLabel(locale),
				dividerAfter: true,
			},
			...SUPPORTED_LOCALES.map((entry) => ({
				value: entry.code,
				label: entry.nativeName,
				badge: entry.shortLabel,
			})),
		],
		[locale, t],
	);

	const handleChange = (next: string) => {
		if (isLocalePreference(next)) {
			setPreference(next);
		}
	};

	const activeDisplay =
		preference === "auto"
			? `${t("language.auto")} (${getLocaleNativeName(locale)})`
			: getLocaleNativeName(locale);

	if (variant === "field") {
		return (
			<SelectPopover
				id={id}
				label={accessibleLabel}
				value={preference}
				choices={choices}
				onChange={handleChange}
				showCaret
				menuClassName="min-w-56 max-w-80 max-h-72"
				triggerClassName="inline-flex property-field min-w-0 items-center gap-2 text-left hover:bg-hover focus-ring"
			>
				<span className="flex min-w-0 items-center gap-[7px]">
					<GlobeIcon className="size-3.5 shrink-0 text-ink-3" />
					<span className="truncate font-medium text-ink">{activeDisplay}</span>
				</span>
			</SelectPopover>
		);
	}

	if (variant === "pill") {
		return (
			<SelectPopover
				id={id}
				label={accessibleLabel}
				title={accessibleLabel}
				value={preference}
				choices={choices}
				onChange={handleChange}
				align="end"
				showCaret
				menuClassName="min-w-56 max-w-80 max-h-72"
				triggerClassName="inline-flex compact-control items-center gap-1.5 rounded-control border border-line bg-surface px-2.5 text-xs font-medium text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring"
			>
				<span className="flex items-center gap-1.5">
					<GlobeIcon className="size-3.5 shrink-0 text-ink-3" />
					<span>{getLocaleNativeName(locale)}</span>
				</span>
			</SelectPopover>
		);
	}

	const title = `${t("language.label")}: ${getLocaleNativeName(locale)}`;
	return (
		<SelectPopover
			id={id}
			label={accessibleLabel}
			title={title}
			value={preference}
			choices={choices}
			onChange={handleChange}
			side="top"
			align="start"
			menuClassName="min-w-56 max-w-80 max-h-72"
			triggerClassName={`inline-flex items-center justify-center rounded-control text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring ${
				collapsed ? "size-11 lg:size-8" : "h-11 gap-1 px-2 text-xs font-medium lg:h-[30px]"
			}`}
		>
			<GlobeIcon className="size-4 shrink-0" />
			{!collapsed && <span className="font-mono text-[11px]">{getLocaleShortLabel(locale)}</span>}
		</SelectPopover>
	);
}

export default LanguageSwitcher;
