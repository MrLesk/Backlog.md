import type { ReactNode } from "react";
import { Link, type To } from "react-router-dom";
import type { ControlSize } from "./controls";

export interface SegmentedOption<T extends string = string> {
	value: T;
	label: ReactNode;
	icon?: ReactNode;
	badge?: number;
	disabled?: boolean;
}

const TRACK_CLASS: Record<ControlSize, string> = {
	md: "inline-flex flex-wrap items-center gap-0.5 rounded-control bg-surface-2 p-0.5",
	sm: "inline-flex flex-wrap items-center gap-0.5 rounded-[7px] bg-surface-2 p-0.5",
};

const ITEM_BASE: Record<ControlSize, string> = {
	md: "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] px-2.5 text-[13px] font-medium transition-colors duration-150 focus-ring disabled:pointer-events-none disabled:opacity-50",
	sm: "inline-flex h-[22px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[5px] px-2 text-xs font-medium transition-colors duration-150 focus-ring disabled:pointer-events-none disabled:opacity-50",
};

function segmentedItemClass(size: ControlSize, active: boolean, extra?: string): string {
	const tone = active ? "bg-surface text-ink ring-1 ring-inset ring-line" : "text-ink-2 hover:text-ink";
	return [ITEM_BASE[size], tone, extra].filter(Boolean).join(" ");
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
	return (
		<div
			role={role}
			aria-label={label}
			className={[TRACK_CLASS[size], className].filter(Boolean).join(" ")}
		>
			{options.map((option) => {
				const selected = value === option.value;
				return (
					<button
						key={option.value}
						type="button"
						role={isTabList ? "tab" : undefined}
						aria-selected={isTabList ? selected : undefined}
						aria-pressed={isTabList ? undefined : selected}
						disabled={option.disabled}
						onClick={() => onChange(option.value)}
						className={segmentedItemClass(size, selected, mono ? "font-mono" : undefined)}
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
	return (
		<nav aria-label={label} className={[TRACK_CLASS[size], className].filter(Boolean).join(" ")}>
			{items.map((item) => (
				<Link
					key={item.key}
					to={item.to}
					aria-current={item.current ? "page" : undefined}
					className={segmentedItemClass(size, item.current)}
				>
					{item.icon}
					<span>{item.label}</span>
				</Link>
			))}
		</nav>
	);
}

export default SegmentedControl;
