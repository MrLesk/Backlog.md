import { type ReactNode, useState } from "react";
import { describeDonutArc, formatChartNumber } from "./scales";

export interface DonutSliceItem {
	key: string;
	label: string;
	value: number;
	color: string;
	mark?: ReactNode;
	onClick?: () => void;
}

export interface DonutChartProps {
	slices: readonly DonutSliceItem[];
	centerValue?: string | number;
	centerLabel?: string;
	emptyLabel: string;
	size?: number;
}

export function DonutChart({
	slices,
	centerValue,
	centerLabel,
	emptyLabel,
	size = 152,
}: DonutChartProps) {
	const [hoveredKey, setHoveredKey] = useState<string | null>(null);
	const total = slices.reduce((sum, s) => sum + (Number.isFinite(s.value) && s.value > 0 ? s.value : 0), 0);
	const nonZero = slices.filter((s) => s.value > 0);

	if (total <= 0 || nonZero.length === 0) {
		return <p className="py-6 text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const cx = size / 2;
	const cy = size / 2;
	const outerR = size / 2 - 6;
	const innerR = outerR * 0.62;
	const gapDeg = nonZero.length > 1 ? 1.8 : 0;

	let cursorDeg = 0;
	const arcs = nonZero.map((slice) => {
		const rawSweep = (slice.value / total) * 360;
		const start = cursorDeg + gapDeg / 2;
		const end = cursorDeg + Math.max(gapDeg + 0.5, rawSweep) - gapDeg / 2;
		cursorDeg += rawSweep;
		const isHovered = hoveredKey === slice.key;
		return {
			slice,
			path: describeDonutArc(cx, cy, isHovered ? outerR + 3 : outerR, innerR, start, end),
		};
	});

	const activeSlice = hoveredKey ? nonZero.find((s) => s.key === hoveredKey) : undefined;
	const shownCenterVal = activeSlice
		? formatChartNumber(activeSlice.value)
		: centerValue !== undefined
			? String(centerValue)
			: formatChartNumber(total);
	const shownCenterLbl = activeSlice
		? `${Math.round((activeSlice.value / total) * 100)}%`
		: centerLabel;

	return (
		<div className="flex flex-col gap-5 sm:flex-row sm:items-center">
			<div className="relative mx-auto shrink-0 sm:mx-0" style={{ width: size, height: size }}>
				<svg
					width={size}
					height={size}
					viewBox={`0 0 ${size} ${size}`}
					role="img"
					aria-label={nonZero.map((s) => `${s.label}: ${s.value}`).join(", ")}
				>
					{arcs.map(({ slice, path }) => (
						<path
							key={slice.key}
							d={path}
							fill={slice.color}
							tabIndex={slice.onClick ? 0 : undefined}
							role={slice.onClick ? "button" : undefined}
							aria-label={`${slice.label}: ${slice.value}`}
							className={
								slice.onClick
									? "cursor-pointer transition-all duration-150 focus:outline-none"
									: "transition-all duration-150"
							}
							onMouseEnter={() => setHoveredKey(slice.key)}
							onMouseLeave={() => setHoveredKey(null)}
							onFocus={() => setHoveredKey(slice.key)}
							onBlur={() => setHoveredKey(null)}
							onClick={slice.onClick}
							onKeyDown={(event) => {
								if (slice.onClick && (event.key === "Enter" || event.key === " ")) {
									event.preventDefault();
									slice.onClick();
								}
							}}
						>
							<title>{`${slice.label}: ${slice.value} (${Math.round((slice.value / total) * 100)}%)`}</title>
						</path>
					))}
				</svg>
				<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
					<span className="font-mono text-lg font-semibold leading-tight text-ink">{shownCenterVal}</span>
					{shownCenterLbl && (
						<span className="max-w-[78px] truncate text-[11px] text-ink-3">{shownCenterLbl}</span>
					)}
				</div>
			</div>

			<ul role="list" className="min-w-0 flex-1 divide-y divide-line-soft">
				{nonZero.map((slice) => {
					const pct = Math.round((slice.value / total) * 100);
					const isHovered = hoveredKey === slice.key;
					const content = (
						<>
							{slice.mark ?? (
								<span
									aria-hidden="true"
									className="size-2.5 shrink-0 rounded-circle"
									style={{ backgroundColor: slice.color }}
								/>
							)}
							<span className="min-w-0 flex-1 truncate text-ink" title={slice.label}>
								{slice.label}
							</span>
							<span className="font-mono text-ink">{slice.value}</span>
							<span className="w-10 text-right font-mono text-xs text-ink-3">{pct}%</span>
						</>
					);
					return (
						<li
							key={slice.key}
							onMouseEnter={() => setHoveredKey(slice.key)}
							onMouseLeave={() => setHoveredKey(null)}
							className={`text-[13px] transition-colors ${isHovered ? "bg-hover" : ""}`}
						>
							{slice.onClick ? (
								<button
									type="button"
									onClick={slice.onClick}
									className="flex w-full cursor-pointer items-center gap-2.5 px-2 py-1.5 text-left focus-ring"
								>
									{content}
								</button>
							) : (
								<div className="flex items-center gap-2.5 px-2 py-1.5">{content}</div>
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}
