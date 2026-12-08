import { useId, useState } from "react";
import { buildSmoothAreaPath, buildSmoothLinePath, type ChartPoint, formatChartNumber, niceAxisTicks } from "./scales";

export interface TrendComboPoint {
	key: string;
	label: string;
	created: number;
	completed: number;
	cumulativeOpen: number;
}

export interface TrendComboChartProps {
	points: readonly TrendComboPoint[];
	createdLabel: string;
	completedLabel: string;
	openScopeLabel: string;
	emptyLabel: string;
}

export function TrendComboChart({
	points,
	createdLabel,
	completedLabel,
	openScopeLabel,
	emptyLabel,
}: TrendComboChartProps) {
	const areaGradId = useId();
	const [activeIndex, setActiveIndex] = useState<number | null>(null);

	if (points.length === 0) {
		return <p className="py-8 text-center text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const vbW = 680;
	const vbH = 228;
	const padL = 36;
	const padR = 40;
	const padT = 16;
	const padB = 30;
	const plotW = vbW - padL - padR;
	const plotH = vbH - padT - padB;
	const baselineY = padT + plotH;

	const maxBars = Math.max(1, ...points.flatMap((p) => [p.created, p.completed]));
	const barTicks = niceAxisTicks(0, maxBars, 4);
	const barTop = Math.max(1, barTicks[barTicks.length - 1] ?? maxBars);

	const maxOpen = Math.max(1, ...points.map((p) => p.cumulativeOpen));
	const openTicks = niceAxisTicks(0, maxOpen, 4);
	const openTop = Math.max(1, openTicks[openTicks.length - 1] ?? maxOpen);

	const stepX = plotW / Math.max(1, points.length);
	const barPairW = Math.min(26, stepX * 0.64);
	const singleBarW = Math.max(3, (barPairW - 2) / 2);

	const openCurvePoints: ChartPoint[] = points.map((pt, idx) => ({
		x: padL + stepX * (idx + 0.5),
		y: baselineY - (Math.max(0, pt.cumulativeOpen) / openTop) * plotH,
	}));

	const openLinePath = buildSmoothLinePath(openCurvePoints);
	const openAreaPath = buildSmoothAreaPath(openCurvePoints, baselineY);
	const focused = activeIndex !== null ? points[activeIndex] : points[points.length - 1];

	return (
		<div className="space-y-2.5">
			<div className="flex flex-wrap items-center justify-between gap-2 text-xs">
				<div className="flex flex-wrap items-center gap-4 text-ink-2">
					<span className="inline-flex items-center gap-1.5">
						<i aria-hidden="true" className="size-2.5 rounded-[2px] bg-you/75" />
						<span>{createdLabel}</span>
					</span>
					<span className="inline-flex items-center gap-1.5">
						<i aria-hidden="true" className="size-2.5 rounded-[2px] bg-accent-strong" />
						<span>{completedLabel}</span>
					</span>
					<span className="inline-flex items-center gap-1.5">
						<i aria-hidden="true" className="h-0.5 w-3.5 rounded-[1px] bg-ink" />
						<span>{openScopeLabel}</span>
					</span>
				</div>
				{focused && (
					<div className="font-mono text-xs text-ink-2">
						<span className="font-medium text-ink">{focused.key}</span>
						{" · "}
						<span>
							+{focused.created} / -{focused.completed}
						</span>
						{" · "}
						<span>
							{openScopeLabel}: {focused.cumulativeOpen}
						</span>
					</div>
				)}
			</div>

			<svg
				viewBox={`0 0 ${vbW} ${vbH}`}
				className="h-auto w-full select-none overflow-visible"
				role="img"
				aria-label={`${createdLabel}, ${completedLabel}, ${openScopeLabel}`}
			>
				<defs>
					<linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0%" stopColor="var(--color-ink)" stopOpacity="0.12" />
						<stop offset="100%" stopColor="var(--color-ink)" stopOpacity="0.0" />
					</linearGradient>
				</defs>

				{barTicks.map((tick) => {
					const y = baselineY - (tick / barTop) * plotH;
					return (
						<g key={`grid-${tick}`}>
							<line
								x1={padL}
								x2={padL + plotW}
								y1={y}
								y2={y}
								stroke="var(--color-line-soft)"
								strokeWidth="1"
								strokeDasharray={tick === 0 ? undefined : "3 3"}
							/>
							<text
								x={padL - 6}
								y={y + 3.5}
								textAnchor="end"
								fill="var(--color-ink-3)"
								fontSize="10"
								fontFamily="var(--font-mono)"
							>
								{formatChartNumber(tick)}
							</text>
						</g>
					);
				})}

				{[openTicks[0] ?? 0, openTicks[openTicks.length - 1] ?? openTop].map((tick, idx) => {
					const y = baselineY - (tick / openTop) * plotH;
					return (
						<text
							key={`open-tick-${idx}`}
							x={padL + plotW + 6}
							y={y + 3.5}
							textAnchor="start"
							fill="var(--color-ink-3)"
							fontSize="10"
							fontFamily="var(--font-mono)"
						>
							{formatChartNumber(tick)}
						</text>
					);
				})}

				{openAreaPath && <path d={openAreaPath} fill={`url(#${areaGradId})`} />}

				{points.map((pt, idx) => {
					const cx = padL + stepX * (idx + 0.5);
					const createdH = (Math.max(0, pt.created) / barTop) * plotH;
					const completedH = (Math.max(0, pt.completed) / barTop) * plotH;
					const isHovered = activeIndex === idx;
					const showTick =
						points.length <= 14 || idx === 0 || idx === points.length - 1 || idx % Math.ceil(points.length / 8) === 0;

					return (
						<g key={pt.key}>
							{isHovered && (
								<rect
									x={padL + stepX * idx + 1}
									y={padT}
									width={Math.max(2, stepX - 2)}
									height={plotH}
									rx="4"
									fill="var(--color-hover)"
								/>
							)}
							{createdH > 0 && (
								<rect
									x={cx - singleBarW - 1}
									y={baselineY - createdH}
									width={singleBarW}
									height={Math.max(1.5, createdH)}
									rx="2"
									fill="var(--color-you)"
									fillOpacity={isHovered ? "0.95" : "0.72"}
								/>
							)}
							{completedH > 0 && (
								<rect
									x={cx + 1}
									y={baselineY - completedH}
									width={singleBarW}
									height={Math.max(1.5, completedH)}
									rx="2"
									fill="var(--color-accent-strong)"
									fillOpacity={isHovered ? "1" : "0.86"}
								/>
							)}
							{showTick && (
								<text
									x={cx}
									y={baselineY + 17}
									textAnchor="middle"
									fill={isHovered ? "var(--color-ink)" : "var(--color-ink-3)"}
									fontSize="10"
									fontFamily="var(--font-mono)"
								>
									{pt.label}
								</text>
							)}
							<rect
								x={padL + stepX * idx}
								y={padT}
								width={stepX}
								height={plotH + padB}
								fill="transparent"
								className="cursor-pointer"
								onMouseEnter={() => setActiveIndex(idx)}
								onMouseLeave={() => setActiveIndex(null)}
							/>
						</g>
					);
				})}

				{openLinePath && (
					<path
						d={openLinePath}
						fill="none"
						stroke="var(--color-ink)"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
						className="pointer-events-none"
					/>
				)}

				{openCurvePoints.map((pt, idx) => (
					<circle
						key={points[idx]?.key ?? idx}
						cx={pt.x}
						cy={pt.y}
						r={activeIndex === idx ? "3.6" : "2.2"}
						fill={activeIndex === idx ? "var(--color-surface)" : "var(--color-ink)"}
						stroke="var(--color-ink)"
						strokeWidth={activeIndex === idx ? "2" : "0"}
						className="pointer-events-none"
					/>
				))}
			</svg>
		</div>
	);
}
