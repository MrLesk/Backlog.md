/**
 * The pages of the browser app with the names people see for them. The sidebar names its entries from this list and
 * the breadcrumb of a task page names the page beneath the task from it, so a page is called the same everywhere.
 */

import type { TranslateFn } from "../contexts/I18nContext";
import type { TranslationKey } from "../i18n";
import { taskLayoutOfPath } from "./task-view.ts";

export const APP_PAGES = {
	overview: { path: "/", label: "Overview", labelKey: "nav.overview" as TranslationKey },
	// The Tasks page is at /tasks in the List layout and at /board in the Board layout (task-view.ts).
	tasks: { path: "/tasks", label: "Tasks", labelKey: "nav.tasks" as TranslationKey },
	architecture: { path: "/architecture", label: "Architecture", labelKey: "nav.architecture" as TranslationKey },
	milestones: { path: "/milestones", label: "Milestones", labelKey: "nav.milestones" as TranslationKey },
	drafts: { path: "/drafts", label: "Drafts", labelKey: "nav.drafts" as TranslationKey },
	statistics: { path: "/statistics", label: "Statistics", labelKey: "nav.statistics" as TranslationKey },
	documents: { path: "/documentation", label: "Docs", labelKey: "nav.docs" as TranslationKey },
	decisions: { path: "/decisions", label: "Decisions", labelKey: "nav.decisions" as TranslationKey },
	settings: { path: "/settings", label: "Settings", labelKey: "nav.settings" as TranslationKey },
} as const;

export type AppPageKey = keyof typeof APP_PAGES;
export type AppPageEntry = (typeof APP_PAGES)[AppPageKey];

export function localizedAppPage(page: AppPageKey | AppPageEntry, t: TranslateFn): { path: string; label: string } {
	const entry = typeof page === "string" ? APP_PAGES[page] : page;
	return { path: entry.path, label: t(entry.labelKey) };
}

/** The name of the page at `pathname`, or of the page a record at it belongs to, such as a document. */
export function pageLabelOf(pathname: string, t?: TranslateFn): string | undefined {
	if (taskLayoutOfPath(pathname)) return t ? t(APP_PAGES.tasks.labelKey) : APP_PAGES.tasks.label;
	const match = Object.values(APP_PAGES).find(({ path }) =>
		path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`),
	);
	if (!match) return undefined;
	return t ? t(match.labelKey) : match.label;
}
