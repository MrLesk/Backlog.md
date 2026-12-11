import { box, visibleWidth } from "neo-neo-bblessed";
import { getTuiTheme, tuiFg, tuiPill } from "../theme.ts";
import type { BoxInterface, ElementInterface, MouseEventData, ScreenInterface } from "../tui.ts";

export type TuiTabId =
	| "overview"
	| "kanban"
	| "tasks"
	| "milestones"
	| "drafts"
	| "docs"
	| "decisions"
	| "statistics"
	| "settings";

export interface TuiTabSpec {
	readonly id: TuiTabId;
	readonly label: string;
	readonly shortLabel: string;
}

export const TUI_TABS: readonly TuiTabSpec[] = [
	{ id: "overview", label: "Overview", shortLabel: "Overview" },
	{ id: "kanban", label: "Kanban", shortLabel: "Kanban" },
	{ id: "tasks", label: "Tasks", shortLabel: "Tasks" },
	{ id: "milestones", label: "Milestones", shortLabel: "Miles" },
	{ id: "drafts", label: "Drafts", shortLabel: "Drafts" },
	{ id: "docs", label: "Docs", shortLabel: "Docs" },
	{ id: "decisions", label: "Decisions", shortLabel: "ADRs" },
	{ id: "statistics", label: "Statistics", shortLabel: "Stats" },
	{ id: "settings", label: "Settings", shortLabel: "Settings" },
] as const;

export type TopNavBadges = Partial<Record<TuiTabId, number | string>>;

export interface TopNavOptions {
	parent: ScreenInterface | ElementInterface;
	activeTab: TuiTabId;
	projectLabel: string;
	hasProjectSwitcher?: boolean;
	badges?: TopNavBadges;
	isInteractionBlocked?: () => boolean;
	onSelectTab: (tab: TuiTabId) => void;
	onOpenProjectSwitcher?: () => void;
	onOpenCommandPalette?: () => void;
	onOpenHelp?: () => void;
}

type HitTarget =
	| { kind: "tab"; tab: TuiTabId }
	| { kind: "project" }
	| { kind: "palette" }
	| { kind: "help" }
	| { kind: "scroll"; delta: -1 | 1 };

interface HitZone {
	startCol: number;
	endCol: number;
	target: HitTarget;
}

export function nextTuiTab(current: TuiTabId, step: 1 | -1): TuiTabId {
	const index = TUI_TABS.findIndex((tab) => tab.id === current);
	const base = index === -1 ? 0 : index;
	const nextIndex = (base + step + TUI_TABS.length) % TUI_TABS.length;
	return TUI_TABS[nextIndex]?.id ?? "overview";
}

export class TopNav {
	private readonly bar: BoxInterface;
	private readonly options: TopNavOptions;
	private activeTab: TuiTabId;
	private projectLabel: string;
	private hasProjectSwitcher: boolean;
	private badges: TopNavBadges;
	private hoveredTab: TuiTabId | null = null;
	private windowStart = 0;
	private hitZones: HitZone[] = [];

	constructor(options: TopNavOptions) {
		this.options = options;
		this.activeTab = options.activeTab;
		this.projectLabel = options.projectLabel;
		this.hasProjectSwitcher = Boolean(options.hasProjectSwitcher);
		this.badges = options.badges ?? {};

		this.bar = box({
			parent: options.parent,
			top: 0,
			left: 0,
			width: "100%",
			height: 1,
			tags: true,
			mouse: true,
			autoFocus: false,
			wrap: false,
			style: { bg: "default", fg: "default" },
		}) as BoxInterface;

		this.bindMouse();
		this.render();
	}

	getHeight(): number {
		return 1;
	}

	getContainer(): BoxInterface {
		return this.bar;
	}

	getActiveTab(): TuiTabId {
		return this.activeTab;
	}

	setActiveTab(tab: TuiTabId): void {
		if (this.activeTab === tab) return;
		this.activeTab = tab;
		this.render();
	}

	update(next: {
		activeTab?: TuiTabId;
		projectLabel?: string;
		hasProjectSwitcher?: boolean;
		badges?: TopNavBadges;
	}): void {
		if (next.activeTab !== undefined) this.activeTab = next.activeTab;
		if (next.projectLabel !== undefined) this.projectLabel = next.projectLabel;
		if (next.hasProjectSwitcher !== undefined) this.hasProjectSwitcher = next.hasProjectSwitcher;
		if (next.badges !== undefined) this.badges = next.badges;
		this.render();
	}

	clearHover(): void {
		if (this.hoveredTab === null) return;
		this.hoveredTab = null;
		this.render();
	}

	destroy(): void {
		this.bar.destroy();
	}

	private getAvailableWidth(): number {
		const parentWidth = this.options.parent.width;
		if (typeof parentWidth === "number" && parentWidth > 0) return parentWidth;
		return process.stdout.columns || 120;
	}

	private formatTabSegment(spec: TuiTabSpec, index: number, compact: boolean): string {
		const theme = getTuiTheme();
		const keyTag = `[${index + 1}]`;
		const baseName = compact ? spec.shortLabel : spec.label;
		const badgeVal = this.badges[spec.id];
		const badgeText = badgeVal !== undefined && badgeVal !== 0 && badgeVal !== "" ? ` ${badgeVal}` : "";
		const active = spec.id === this.activeTab;
		if (active) {
			return tuiPill(` ${keyTag} ${baseName}${badgeText} `, true, theme);
		}
		if (spec.id === this.hoveredTab) {
			return ` ${tuiFg(`${keyTag} ${baseName}${badgeText}`, theme.accentText, { underline: true, bold: true })} `;
		}
		if (spec.id === "overview" && badgeText) {
			return ` ${tuiFg(keyTag, theme.accentText)} ${tuiFg(baseName, theme.muted)} ${tuiFg(String(badgeVal), theme.waiting, { bold: true })} `;
		}
		return ` ${tuiFg(keyTag, theme.accentText)} ${tuiFg(`${baseName}${badgeText}`, theme.muted)} `;
	}

	render(): void {
		const theme = getTuiTheme();
		const totalCols = Math.max(40, this.getAvailableWidth());
		this.hitZones = [];

		const cleanName = this.projectLabel.trim() || "Backlog";
		const maxBrandChars = totalCols < 95 ? 14 : 22;
		const truncatedBrand = cleanName.length > maxBrandChars ? `${cleanName.slice(0, maxBrandChars - 1)}…` : cleanName;
		const switcherArrow = this.hasProjectSwitcher ? " ▾" : "";
		const brandSegment = ` ${tuiFg("◈", theme.accent, { bold: true })} ${tuiFg(truncatedBrand + switcherArrow, theme.ink, { bold: true })} `;
		const brandWidth = visibleWidth(brandSegment);
		this.hitZones.push({
			startCol: 0,
			endCol: brandWidth,
			target: this.hasProjectSwitcher ? { kind: "project" } : { kind: "tab", tab: "overview" },
		});

		const rightControls =
			totalCols >= 132 ? ` ${tuiFg("[Ctrl+P]", theme.accentText)} ${tuiFg("[?]", theme.accentText)} ` : "";
		const rightWidth = visibleWidth(rightControls);

		const budget = Math.max(20, totalCols - brandWidth - rightWidth - 1);
		const fullRendered = TUI_TABS.map((spec, idx) => ({ spec, text: this.formatTabSegment(spec, idx, false) }));
		const fullWidth = fullRendered.reduce((sum, item) => sum + visibleWidth(item.text), 0);

		let items = fullRendered;
		if (fullWidth > budget) {
			items = TUI_TABS.map((spec, idx) => ({ spec, text: this.formatTabSegment(spec, idx, true) }));
		}

		const itemsWidth = items.reduce((sum, item) => sum + visibleWidth(item.text), 0);
		let cursor = brandWidth;
		let tabStrip = "";

		if (itemsWidth <= budget) {
			this.windowStart = 0;
			for (const item of items) {
				const w = visibleWidth(item.text);
				this.hitZones.push({ startCol: cursor, endCol: cursor + w, target: { kind: "tab", tab: item.spec.id } });
				tabStrip += item.text;
				cursor += w;
			}
		} else {
			tabStrip = this.renderWindowedTabs(items, budget, cursor);
			cursor = brandWidth + visibleWidth(tabStrip);
		}

		const gap = Math.max(0, totalCols - cursor - rightWidth);
		const filler = gap > 0 ? " ".repeat(gap) : "";
		if (rightWidth > 0) {
			const rightStart = cursor + gap;
			const paletteWidth = visibleWidth(` ${tuiFg("[Ctrl+P]", theme.accentText)}`);
			this.hitZones.push({
				startCol: rightStart,
				endCol: rightStart + paletteWidth + 1,
				target: { kind: "palette" },
			});
			this.hitZones.push({
				startCol: rightStart + paletteWidth + 1,
				endCol: rightStart + rightWidth,
				target: { kind: "help" },
			});
		}

		this.bar.setContent(`${brandSegment}${tabStrip}${filler}${rightControls}`);
	}

	private renderWindowedTabs(
		items: ReadonlyArray<{ spec: TuiTabSpec; text: string }>,
		budget: number,
		startCol: number,
	): string {
		const theme = getTuiTheme();
		const activeIdx = Math.max(
			0,
			items.findIndex((item) => item.spec.id === this.activeTab),
		);
		if (activeIdx < this.windowStart) {
			this.windowStart = activeIdx;
		}
		const arrowWidth = 3;
		const innerBudget = Math.max(12, budget - arrowWidth * 2);

		while (this.windowStart < activeIdx) {
			let span = 0;
			for (let idx = this.windowStart; idx <= activeIdx; idx += 1) {
				span += visibleWidth(items[idx]?.text ?? "");
			}
			if (span <= innerBudget) break;
			this.windowStart += 1;
		}

		let cursor = startCol;
		let out = "";
		if (this.windowStart > 0) {
			const leftArrow = tuiFg(" ‹ ", theme.accentText, { bold: true });
			this.hitZones.push({ startCol: cursor, endCol: cursor + 3, target: { kind: "scroll", delta: -1 } });
			out += leftArrow;
			cursor += 3;
		}

		let endIdx = this.windowStart;
		let used = 0;
		while (endIdx < items.length) {
			const item = items[endIdx];
			if (!item) break;
			const w = visibleWidth(item.text);
			if (used + w > innerBudget && endIdx > this.windowStart) break;
			this.hitZones.push({ startCol: cursor, endCol: cursor + w, target: { kind: "tab", tab: item.spec.id } });
			out += item.text;
			cursor += w;
			used += w;
			endIdx += 1;
		}

		if (endIdx < items.length) {
			const rightArrow = tuiFg(" › ", theme.accentText, { bold: true });
			this.hitZones.push({ startCol: cursor, endCol: cursor + 3, target: { kind: "scroll", delta: 1 } });
			out += rightArrow;
		}
		return out;
	}

	private findHitTarget(mouse: MouseEventData): HitTarget | null {
		const leftOrigin = this.bar.lpos?.xi ?? this.bar.aleft ?? 0;
		const relX = mouse.x - leftOrigin;
		for (const zone of this.hitZones) {
			if (relX >= zone.startCol && relX < zone.endCol) {
				return zone.target;
			}
		}
		return null;
	}

	private bindMouse(): void {
		this.bar.on("click", (mouse: MouseEventData) => {
			if (this.options.isInteractionBlocked?.()) return;
			const hit = this.findHitTarget(mouse);
			if (!hit) return;
			this.hoveredTab = null;
			if (hit.kind === "tab") {
				this.options.onSelectTab(hit.tab);
			} else if (hit.kind === "project") {
				this.options.onOpenProjectSwitcher?.();
			} else if (hit.kind === "palette") {
				this.options.onOpenCommandPalette?.();
			} else if (hit.kind === "help") {
				this.options.onOpenHelp?.();
			} else if (hit.kind === "scroll") {
				this.options.onSelectTab(nextTuiTab(this.activeTab, hit.delta));
			}
		});

		this.bar.on("mousemove", (mouse: MouseEventData) => {
			if (this.options.isInteractionBlocked?.()) {
				if (this.hoveredTab !== null) {
					this.hoveredTab = null;
					this.render();
					this.bar.screen?.render();
				}
				return;
			}
			const hit = this.findHitTarget(mouse);
			const nextHover = hit?.kind === "tab" ? hit.tab : null;
			if (nextHover !== this.hoveredTab) {
				this.hoveredTab = nextHover;
				this.render();
				this.bar.screen?.render();
			}
		});

		this.bar.on("mouseout", () => {
			if (this.hoveredTab !== null) {
				this.hoveredTab = null;
				this.render();
				this.bar.screen?.render();
			}
		});

		this.bar.on("wheelup", () => {
			if (this.options.isInteractionBlocked?.()) return;
			this.options.onSelectTab(nextTuiTab(this.activeTab, -1));
		});
		this.bar.on("wheeldown", () => {
			if (this.options.isInteractionBlocked?.()) return;
			this.options.onSelectTab(nextTuiTab(this.activeTab, 1));
		});
	}
}
