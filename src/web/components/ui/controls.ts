/**
 * Shared Backlog 2.0 Web UI control primitives.
 *
 * Every button, text input, choice card, and popover menu across pages, dialogs, and wizards uses
 * these token classes from source.css so controls share one height, radius, border, and focus ring.
 */

export const PRIMARY_BUTTON =
	"inline-flex compact-control items-center justify-center gap-1.5 bg-ink px-2.5 text-xs font-medium text-on-ink transition-opacity duration-200 hover:opacity-90 focus-ring disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-50";

export const SECONDARY_BUTTON =
	"inline-flex compact-control items-center justify-center gap-1.5 border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors duration-200 hover:bg-hover focus-ring disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-50";

export const DESTRUCTIVE_BUTTON =
	"inline-flex compact-control items-center justify-center gap-1.5 bg-blocked px-2.5 text-xs font-medium text-on-ink transition-opacity duration-200 hover:opacity-90 focus-ring disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-50";

export const QUIET_CONTROL =
	"inline-flex compact-control items-center gap-1 px-1.5 text-xs font-medium text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink focus-ring disabled:cursor-not-allowed disabled:opacity-50";

export const INPUT_FIELD =
	"h-8 w-full rounded-control border border-line bg-surface px-2.5 text-[13px] text-ink placeholder:text-ink-3 transition-colors duration-200 hover:border-ink-3 focus-ring disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-blocked";

export const POPOVER_MENU =
	"z-50 overflow-y-auto overscroll-contain rounded-control border border-line bg-surface p-1 shadow-lg";

export const POPOVER_ITEM =
	"flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-[13px] leading-5 text-ink transition-colors duration-150 hover:bg-hover";

export function choiceCardClass(selected: boolean): string {
	return `flex cursor-pointer items-start gap-2.5 rounded-control border px-3 py-2.5 text-left transition-colors duration-150 ${
		selected ? "border-accent-strong bg-surface-2" : "border-line bg-surface hover:bg-hover"
	}`;
}
