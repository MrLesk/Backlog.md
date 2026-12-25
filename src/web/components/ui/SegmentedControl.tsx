import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import { Link, type To } from "react-router-dom";
import type { ControlSize } from "./controls";

export interface SegmentedOption<T extends string = string> {
	value: T;
	label: ReactNode;
	icon?: ReactNode;
	badge?: number;
	disabled?: boolean;
}

interface ThumbGeometry {
	x: number;
	y: number;
	width: number;
	height: number;
	animate: boolean;
}

interface CachedNavThumb {
	key: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

// Preserves the last pill position across route-level SegmentedNav remounts (such as /tasks <-> /board)
// so route-switching segmented bars glide smoothly from the previous tab to the new one.
const NAV_THUMB_MEMORY = new Map<string, CachedNavThumb>();

const TRACK_CLASS: Record<ControlSize, string> = {
	md: "relative inline-flex flex-wrap items-center gap-0.5 rounded-control bg-surface-2 p-0.5",
	sm: "relative inline-flex flex-wrap items-center gap-0.5 rounded-[7px] bg-surface-2 p-0.5",
};

const THUMB_RADIUS: Record<ControlSize, string> = {
	md: "rounded-[6px]",
	sm: "rounded-[5px]",
};

const ITEM_BASE: Record<ControlSize, string> = {
	md: "relative z-10 inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] px-2.5 text-[13px] font-medium transition-colors duration-150 focus-ring disabled:pointer-events-none disabled:opacity-50",
	sm: "relative z-10 inline-flex h-[22px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[5px] px-2 text-xs font-medium transition-colors duration-150 focus-ring disabled:pointer-events-none disabled:opacity-50",
};

function segmentedItemClass(size: ControlSize, active: boolean, hasThumb: boolean, extra?: string): string {
	const tone = active
		? hasThumb
			? "text-ink"
			: "bg-surface text-ink ring-1 ring-inset ring-line"
		: "text-ink-2 hover:text-ink";
	return [ITEM_BASE[size], tone, extra].filter(Boolean).join(" ");
}

function readNodeGeometry(node: HTMLElement | undefined): Omit<ThumbGeometry, "animate"> | null {
	if (!node || node.offsetWidth <= 0 || node.offsetHeight <= 0) return null;
	return {
		x: node.offsetLeft,
		y: node.offsetTop,
		width: node.offsetWidth,
		height: node.offsetHeight,
	};
}

function useSegmentedThumb(activeKey: string | undefined, persistSlot?: string) {
	const trackRef = useRef<HTMLElement | null>(null);
	const itemRefs = useRef(new Map<string, HTMLElement>());
	const activeKeyRef = useRef(activeKey);
	activeKeyRef.current = activeKey;
	const measuredOnceRef = useRef(false);
	const lastKeyRef = useRef(activeKey);
	const [thumb, setThumb] = useState<ThumbGeometry | null>(null);

	const syncThumb = useCallback(
		(key: string | undefined, shouldAnimate: boolean) => {
			const next = key !== undefined ? readNodeGeometry(itemRefs.current.get(key)) : null;
			if (!next) {
				setThumb(null);
				return;
			}
			measuredOnceRef.current = true;
			if (persistSlot && key !== undefined) {
				NAV_THUMB_MEMORY.set(persistSlot, { key, ...next });
			}
			setThumb({ ...next, animate: shouldAnimate });
		},
		[persistSlot],
	);

	useLayoutEffect(() => {
		const target = activeKey !== undefined ? readNodeGeometry(itemRefs.current.get(activeKey)) : null;
		if (!target) {
			lastKeyRef.current = activeKey;
			setThumb(null);
			return;
		}

		// Cross-route SegmentedNav handoff: paint one frame at the previous route's pill coordinates, then glide.
		const remembered = !measuredOnceRef.current && persistSlot ? NAV_THUMB_MEMORY.get(persistSlot) : undefined;
		if (remembered && activeKey !== undefined && remembered.key !== activeKey && typeof requestAnimationFrame === "function") {
			measuredOnceRef.current = true;
			lastKeyRef.current = activeKey;
			NAV_THUMB_MEMORY.set(persistSlot!, { key: activeKey, ...target });
			setThumb({
				x: remembered.x,
				y: remembered.y,
				width: remembered.width,
				height: remembered.height,
				animate: false,
			});
			const frame = requestAnimationFrame(() => {
				setThumb({ ...target, animate: true });
			});
			return () => cancelAnimationFrame(frame);
		}

		const keyChanged = lastKeyRef.current !== activeKey;
		lastKeyRef.current = activeKey;
		syncThumb(activeKey, measuredOnceRef.current && keyChanged);
	}, [activeKey, persistSlot, syncThumb]);

	useLayoutEffect(() => {
		const track = trackRef.current;
		if (!track || typeof ResizeObserver === "undefined") return;
		let prevWidth = track.clientWidth;
		let prevHeight = track.clientHeight;
		const observer = new ResizeObserver(() => {
			const nextWidth = track.clientWidth;
			const nextHeight = track.clientHeight;
			if (nextWidth === prevWidth && nextHeight === prevHeight) return;
			prevWidth = nextWidth;
			prevHeight = nextHeight;
			syncThumb(activeKeyRef.current, false);
		});
		observer.observe(track);
		return () => observer.disconnect();
	}, [syncThumb]);

	const registerItem = useCallback((key: string, node: HTMLElement | null) => {
		if (node) itemRefs.current.set(key, node);
		else itemRefs.current.delete(key);
	}, []);

	return { trackRef, thumb, registerItem };
}

function SegmentedThumb({ size, thumb }: { size: ControlSize; thumb: ThumbGeometry | null }) {
	if (!thumb) return null;
	return (
		<span
			aria-hidden="true"
			data-segmented-thumb="true"
			data-animate={thumb.animate ? "true" : "false"}
			className={`ui-segmented-thumb pointer-events-none absolute top-0 left-0 bg-surface ring-1 ring-inset ring-line shadow-2xs ${THUMB_RADIUS[size]}`}
			style={{
				width: `${thumb.width}px`,
				height: `${thumb.height}px`,
				transform: `translate3d(${thumb.x}px, ${thumb.y}px, 0)`,
			}}
		/>
	);
}

export interface SegmentedControlProps<T extends string = string> {
	label?: string;
	options: ReadonlyArray<SegmentedOption<T>>;
	value: T;
	onChange: (value: T) => void;
	size?: ControlSize;
	role?: "group" | "tablist";
	mono?: boolean;
	className?: string;
}

export function SegmentedControl<T extends string = string>({
	label,
	options,
	value,
	onChange,
	size = "md",
	role = "group",
	mono = false,
	className,
}: SegmentedControlProps<T>) {
	const isTabList = role === "tablist";
	const { trackRef, thumb, registerItem } = useSegmentedThumb(value);
	const hasThumb = thumb !== null;
	return (
		<div
			ref={(node) => {
				trackRef.current = node;
			}}
			role={role}
			aria-label={label}
			className={[TRACK_CLASS[size], className].filter(Boolean).join(" ")}
		>
			<SegmentedThumb size={size} thumb={thumb} />
			{options.map((option) => {
				const selected = value === option.value;
				return (
					<button
						key={option.value}
						ref={(node) => registerItem(option.value, node)}
						type="button"
						role={isTabList ? "tab" : undefined}
						aria-selected={isTabList ? selected : undefined}
						aria-pressed={isTabList ? undefined : selected}
						disabled={option.disabled}
						onClick={() => onChange(option.value)}
						className={segmentedItemClass(size, selected, hasThumb, mono ? "font-mono" : undefined)}
					>
						{option.icon}
						<span>{option.label}</span>
						{option.badge !== undefined && option.badge > 0 && (
							<span className="rounded-chip bg-surface-2 px-1.5 py-px font-mono text-[11px] text-ink-3">
								{option.badge}
							</span>
						)}
					</button>
				);
			})}
		</div>
	);
}

export interface SegmentedNavItem {
	key: string;
	to: To;
	label: ReactNode;
	icon?: ReactNode;
	current: boolean;
}

export function SegmentedNav({
	label,
	items,
	size = "md",
	className,
}: {
	label: string;
	items: ReadonlyArray<SegmentedNavItem>;
	size?: ControlSize;
	className?: string;
}) {
	const activeKey = items.find((item) => item.current)?.key;
	const persistSlot = `${label}:${items.map((item) => item.key).join("|")}`;
	const { trackRef, thumb, registerItem } = useSegmentedThumb(activeKey, persistSlot);
	const hasThumb = thumb !== null;
	return (
		<nav
			ref={(node) => {
				trackRef.current = node;
			}}
			aria-label={label}
			className={[TRACK_CLASS[size], className].filter(Boolean).join(" ")}
		>
			<SegmentedThumb size={size} thumb={thumb} />
			{items.map((item) => (
				<Link
					key={item.key}
					ref={(node) => registerItem(item.key, node)}
					to={item.to}
					aria-current={item.current ? "page" : undefined}
					className={segmentedItemClass(size, item.current, hasThumb)}
				>
					{item.icon}
					<span>{item.label}</span>
				</Link>
			))}
		</nav>
	);
}

export default SegmentedControl;
