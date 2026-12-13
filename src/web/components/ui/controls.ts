/**
 * Shared Backlog 2.0 Web UI control tokens and class builders.
 *
 * Two explicit scales cover the entire Web UI:
 * - `md` (default, 32px / h-8, rounded-control 8px, 13px font): page headers, toolbars, inputs, and dialog actions.
 * - `sm` (26px compact-control / 24px size-6 icon button, 12px font): dense panel subheaders, cards, and inline bars.
 */

export type ButtonVariant = "primary" | "secondary" | "quiet" | "destructive";
export type ControlSize = "md" | "sm";

const BUTTON_BASE =
	"inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap border leading-none font-medium focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

const BUTTON_SIZE: Record<ControlSize, Record<"default" | "quiet", string>> = {
	md: {
		default: "h-8 gap-1.5 rounded-control px-3 text-[13px]",
		quiet: "h-8 gap-1.5 rounded-control px-2.5 text-[13px]",
	},
	sm: {
		default: "compact-control gap-1.5 px-2.5 text-xs",
		quiet: "compact-control gap-1 px-2 text-xs",
	},
};

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
	primary:
		"border-ink bg-ink text-on-ink transition-opacity duration-200 hover:opacity-90 dark:border-ink/35 dark:bg-clip-padding",
	secondary:
		"border-ink/20 bg-surface text-ink transition-colors duration-200 hover:border-ink/30 hover:bg-hover dark:border-ink/30 dark:bg-surface-2 dark:hover:border-ink/45 dark:hover:bg-hover",
	quiet: "border-transparent text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink",
	destructive:
		"border-blocked bg-blocked text-on-ink transition-opacity duration-200 hover:opacity-90 dark:border-blocked/45 dark:bg-clip-padding",
};

const BUTTON_ACTIVE_TONE: Partial<Record<ButtonVariant, string>> = {
	secondary: "border-accent-strong bg-surface-2 text-ink",
	quiet: "border-line bg-surface-2 text-ink",
};

export function buttonClass({
	variant = "secondary",
	size = "md",
	active = false,
	className,
}: {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	className?: string;
} = {}): string {
	const sizeTokens = BUTTON_SIZE[size][variant === "quiet" ? "quiet" : "default"];
	const variantTokens = active && BUTTON_ACTIVE_TONE[variant] ? BUTTON_ACTIVE_TONE[variant] : BUTTON_VARIANT[variant];
	return [BUTTON_BASE, sizeTokens, variantTokens, className].filter(Boolean).join(" ");
}

const ICON_BUTTON_SIZE: Record<ControlSize, string> = {
	md: "size-8 rounded-control",
	sm: "size-6 rounded-[6px]",
};

export function iconButtonClass({
	variant = "quiet",
	size = "md",
	active = false,
	touchTarget = false,
	className,
}: {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	/** Extends the mobile tap area to ~44px via an invisible hit region without enlarging the visible button box. */
	touchTarget?: boolean;
	className?: string;
} = {}): string {
	const variantTokens = active && BUTTON_ACTIVE_TONE[variant] ? BUTTON_ACTIVE_TONE[variant] : BUTTON_VARIANT[variant];
	const hitSlop = touchTarget ? "relative after:absolute after:-inset-1.5 after:content-[''] lg:after:hidden" : "";
	return [BUTTON_BASE, ICON_BUTTON_SIZE[size], variantTokens, hitSlop, className].filter(Boolean).join(" ");
}

export const PRIMARY_BUTTON = buttonClass({ variant: "primary", size: "md" });
export const SECONDARY_BUTTON = buttonClass({ variant: "secondary", size: "md" });
export const DESTRUCTIVE_BUTTON = buttonClass({ variant: "destructive", size: "md" });
export const QUIET_BUTTON = buttonClass({ variant: "quiet", size: "md" });

export const COMPACT_PRIMARY_BUTTON = buttonClass({ variant: "primary", size: "sm" });
export const COMPACT_SECONDARY_BUTTON = buttonClass({ variant: "secondary", size: "sm" });
export const COMPACT_DESTRUCTIVE_BUTTON = buttonClass({ variant: "destructive", size: "sm" });
export const QUIET_CONTROL = buttonClass({ variant: "quiet", size: "sm" });

export const SELECT_TRIGGER =
	"inline-flex min-h-8 min-w-0 items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-1 text-left text-[13px] font-normal text-ink transition-colors duration-200 hover:bg-hover focus-ring disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:opacity-60";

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
