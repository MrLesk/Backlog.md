import { box, visibleWidth } from "neo-neo-bblessed";
import { type FooterHitZone, formatFooterContent, parseFooterHitZones } from "../footer-content.ts";
import { getTuiTheme, tuiFg, tuiPill } from "../theme.ts";
import type { BoxInterface, ElementInterface, MouseEventData, ScreenInterface } from "../tui.ts";

export interface NormalizedShortcutKey {
	name: string;
	full: string;
	ch: string;
	shift: boolean;
}

const SPECIAL_KEY_TOKENS: Record<string, NormalizedShortcutKey> = {
	tab: { name: "tab", full: "tab", ch: "\t", shift: false },
	"s-tab": { name: "tab", full: "S-tab", ch: "", shift: true },
	"shift+tab": { name: "tab", full: "S-tab", ch: "", shift: true },
	enter: { name: "enter", full: "enter", ch: "\r", shift: false },
	space: { name: "space", full: "space", ch: " ", shift: false },
	esc: { name: "escape", full: "escape", ch: "\x1b", shift: false },
	escape: { name: "escape", full: "escape", ch: "\x1b", shift: false },
	bksp: { name: "backspace", full: "backspace", ch: "\x7f", shift: false },
	backspace: { name: "backspace", full: "backspace", ch: "\x7f", shift: false },
	del: { name: "delete", full: "delete", ch: "", shift: false },
	delete: { name: "delete", full: "delete", ch: "", shift: false },
	"shift+m": { name: "m", full: "S-m", ch: "M", shift: true },
};

export function normalizeFooterKeyToken(rawToken: string): NormalizedShortcutKey | null {
	const token = rawToken.trim();
	if (!token) return null;
	if (token === "/" || token === "?") return { name: token, full: token, ch: token, shift: false };
	if (token === "S-m") return SPECIAL_KEY_TOKENS["shift+m"] ?? null;
	if (token === "H") return { name: "h", full: "S-h", ch: "H", shift: true };
	const mapped = SPECIAL_KEY_TOKENS[token.toLowerCase()];
	if (mapped) return mapped;
	if (/^[a-zA-Z0-9]$/.test(token)) {
		const ch = token.toLowerCase();
		return { name: ch, full: ch, ch, shift: false };
	}
	return null;
}

export function dispatchShortcutToScreen(screen: ScreenInterface, token: string): boolean {
	const parsed = normalizeFooterKeyToken(token);
	if (!parsed) return false;
	const keyPayload = {
		name: parsed.name,
		full: parsed.full,
		shift: parsed.shift,
		ctrl: false,
		meta: false,
	};
	const target = screen.focused ?? (screen as unknown as ElementInterface);
	if (target && typeof target.emit === "function") {
		(target as unknown as { emit(ev: string, ...args: unknown[]): void }).emit("keypress", parsed.ch, keyPayload);
		(target as unknown as { emit(ev: string, ...args: unknown[]): void }).emit(
			`key ${parsed.full}`,
			parsed.ch,
			keyPayload,
		);
	}
	screen.emit("keypress", parsed.ch, keyPayload);
	screen.emit(`key ${parsed.full}`, parsed.ch, keyPayload);
	return true;
}

/** Attach coordinate hit-tested mouse click dispatch to any footer BoxInterface. */
export function bindClickableFooterBox(
	footerBox: BoxInterface,
	screen: ScreenInterface,
	getZones: () => readonly FooterHitZone[],
	onTriggerToken?: (token: string) => boolean | undefined,
): void {
	footerBox.options.autoFocus = false;
	footerBox.on("click", (mouse: MouseEventData) => {
		const leftOrigin = footerBox.lpos?.xi ?? footerBox.aleft ?? 0;
		const topOrigin = footerBox.lpos?.yi ?? footerBox.atop ?? 0;
		const relX = mouse.x - leftOrigin;
		const relY = mouse.y - topOrigin;
		for (const zone of getZones()) {
			if (zone.row === relY && relX >= zone.startCol && relX < zone.endCol) {
				const handled = onTriggerToken?.(zone.keyToken);
				if (handled !== true) {
					dispatchShortcutToScreen(screen, zone.keyToken);
				}
				return;
			}
		}
	});
}

export interface ActionBarOptions {
	parent: ScreenInterface | ElementInterface;
	screen: ScreenInterface;
	bottom?: number;
	onLayoutChange?: (height: 1 | 2) => void;
	onTriggerToken?: (token: string) => boolean | undefined;
}

export class ActionBar {
	private readonly box: BoxInterface;
	private readonly screen: ScreenInterface;
	private readonly onLayoutChange?: (height: 1 | 2) => void;
	private baseContent = "";
	private transientContent: string | null = null;
	private timer: ReturnType<typeof setTimeout> | null = null;
	private hitZones: FooterHitZone[] = [];
	private currentHeight: 1 | 2 = 1;

	constructor(options: ActionBarOptions) {
		this.screen = options.screen;
		this.onLayoutChange = options.onLayoutChange;
		this.box = box({
			parent: options.parent,
			bottom: options.bottom ?? 0,
			left: 0,
			width: "100%",
			height: 1,
			tags: true,
			wrap: true,
			mouse: true,
			autoFocus: false,
			content: "",
			style: { bg: "default", fg: "default" },
		}) as BoxInterface;

		bindClickableFooterBox(this.box, this.screen, () => this.hitZones, options.onTriggerToken);
	}

	getBox(): BoxInterface {
		return this.box;
	}

	getHeight(): 1 | 2 {
		return this.currentHeight;
	}

	setContent(content: string): void {
		this.baseContent = content;
		if (!this.transientContent) {
			this.applyFormatted(content);
		}
	}

	showNotice(message: string, durationMs = 3000): void {
		this.transientContent = message;
		this.clearTimer();
		this.applyFormatted(message);
		this.screen.render();
		this.timer = setTimeout(() => {
			this.transientContent = null;
			this.timer = null;
			this.applyFormatted(this.baseContent);
			this.screen.render();
		}, durationMs);
	}

	refresh(): void {
		this.applyFormatted(this.transientContent ?? this.baseContent);
	}

	clearTimer(): void {
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}

	destroy(): void {
		this.clearTimer();
		this.box.destroy();
	}

	private applyFormatted(raw: string): void {
		const width = typeof this.screen.width === "number" ? this.screen.width : 80;
		const formatted = formatFooterContent(raw, width);
		const prevHeight = this.currentHeight;
		this.currentHeight = formatted.height;
		this.box.height = formatted.height;
		this.box.setContent(formatted.content);
		this.hitZones = this.transientContent ? [] : parseFooterHitZones(formatted.content);
		if (prevHeight !== this.currentHeight) {
			this.onLayoutChange?.(this.currentHeight);
		}
	}
}

export interface InlineActionPill {
	id: string;
	shortcut?: string;
	label: string;
	active?: boolean;
	tone?: "accent" | "danger" | "waiting" | "success" | "muted";
	onPress: () => void;
}

export interface InlineActionStrip {
	box: BoxInterface;
	update(pills: readonly InlineActionPill[], prefixText?: string): void;
	destroy(): void;
}

function formatPillText(pill: InlineActionPill, theme: ReturnType<typeof getTuiTheme>): string {
	const keyPrefix = pill.shortcut ? `[${pill.shortcut}]` : "";
	if (pill.active) {
		return tuiPill(` ${keyPrefix}${pill.label} `, true, theme);
	}
	const toneColors: Record<NonNullable<InlineActionPill["tone"]>, string> = {
		accent: theme.accentText,
		danger: theme.danger,
		waiting: theme.waiting,
		success: theme.success,
		muted: theme.muted,
	};
	if (pill.shortcut) {
		const keyColor = pill.tone && pill.tone !== "muted" ? toneColors[pill.tone] : theme.accentText;
		const labelColor = pill.tone && pill.tone !== "accent" ? toneColors[pill.tone] : theme.ink;
		return `${tuiFg(`[${pill.shortcut}]`, keyColor, { bold: true })}${tuiFg(pill.label, labelColor)}`;
	}
	const labelColor = pill.tone ? toneColors[pill.tone] : theme.muted;
	return tuiFg(` ${pill.label} `, labelColor);
}
export function createInlineActionStrip(options: {
	parent: ElementInterface | ScreenInterface;
	top?: number | string;
	left?: number | string;
	right?: number | string;
	width?: number | string;
	pills?: readonly InlineActionPill[];
	prefixText?: string;
}): InlineActionStrip {
	const stripBox = box({
		parent: options.parent,
		top: options.top ?? 0,
		left: options.left ?? 0,
		...(options.right !== undefined ? { right: options.right } : {}),
		...(options.width !== undefined ? { width: options.width } : {}),
		height: 1,
		tags: true,
		mouse: true,
		autoFocus: false,
		wrap: false,
		style: { bg: "default", fg: "default" },
	}) as BoxInterface;

	let zones: Array<{ startCol: number; endCol: number; onPress: () => void }> = [];

	let pills = options.pills ?? [];
	let prefixText = options.prefixText ?? "";
	const layout = () => {
		const theme = getTuiTheme();
		zones = [];
		let line = prefixText;
		let cursor = visibleWidth(prefixText);

		const renderedPills = pills.map((pill) => ({
			pill,
			rendered: formatPillText(pill, theme),
		}));
		const boxCols =
			typeof stripBox.width === "number" && stripBox.width > 0
				? stripBox.width
				: typeof options.parent.width === "number" && options.parent.width > 0
					? options.parent.width
					: 120;
		const pillsWidth = renderedPills.reduce((sum, item) => sum + visibleWidth(item.rendered), 0);
		const gapCount = renderedPills.length - (cursor > 0 ? 0 : 1);
		const gap = cursor + pillsWidth + Math.max(0, gapCount) * 2 <= boxCols ? "  " : " ";
		for (const { pill, rendered } of renderedPills) {
			const w = visibleWidth(rendered);
			if (cursor && cursor + gap.length + w > boxCols) break;
			if (cursor > 0) {
				line += gap;
				cursor += gap.length;
			}
			zones.push({ startCol: cursor, endCol: cursor + w, onPress: pill.onPress });
			line += rendered;
			cursor += w;
		}
		stripBox.setContent(line);
	};

	stripBox.on("click", (mouse: MouseEventData) => {
		const leftOrigin = stripBox.lpos?.xi ?? stripBox.aleft ?? 0;
		const relX = mouse.x - leftOrigin;
		for (const zone of zones) {
			if (relX >= zone.startCol && relX < zone.endCol) {
				zone.onPress();
				return;
			}
		}
	});

	stripBox.on("resize", layout);
	layout();

	return {
		box: stripBox,
		update(nextPills, nextPrefix = "") {
			pills = nextPills;
			prefixText = nextPrefix;
			layout();
		},
		destroy: () => stripBox.destroy(),
	};
}
