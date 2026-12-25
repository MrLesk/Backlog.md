import { type KeyboardEvent, useId, useState } from "react";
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

function nextIndexForKey(key: string, current: number, length: number): number | null {
	const handlers: Record<string, number> = {
		ArrowLeft: Math.max(0, current - 1),
		ArrowRight: Math.min(length - 1, current + 1),
		Home: 0,
		End: length - 1,
	};
	return handlers[key] ?? null;
}

function HorizontalGridLines({
	prefix,
	ticks,
	topValue,
	baseY,
	height,
	padL,
	plotW,
}: {
	prefix: string;
	ticks: readonly number[];
	topValue: number;
	baseY: number;
	height: number;
	padL: number;
	plotW: number;
}) {
	return (
		<>
			{ticks.map((tick) => {
				const y = baseY - (tick / topValue) * height;
				return (
					<g key={`${prefix}-${tick}`}>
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
							fontSize="9.5"
							fontFamily="var(--font-mono)"
						>
							{formatChartNumber(tick)}
						</text>
					</g>
				);
			})}
		</>
	);
}

function TrendDataTable({
	points,
	createdLabel,
	completedLabel,
	openScopeLabel,
}: {
	points: readonly TrendComboPoint[];
	createdLabel: string;
	completedLabel: string;
	openScopeLabel: string;
}) {
	return (
		<div className="max-h-52 overflow-auto rounded-control border border-line">
			<table className="w-full text-left font-mono text-xs">
				<thead className="border-b border-line bg-surface-2 text-ink-2">
					<tr>
						<th className="px-2.5 py-1.5 font-medium">Period</th>
						<th className="px-2.5 py-1.5 font-medium">{createdLabel}</th>
						<th className="px-2.5 py-1.5 font-medium">{completedLabel}</th>
						<th className="px-2.5 py-1.5 font-medium">{openScopeLabel}</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-line-soft">
					{points.map((pt) => (
						<tr key={pt.key}>
							<td className="px-2.5 py-1 text-ink">{pt.key}</td>
							<td className="px-2.5 py-1 text-ink-2">{pt.created}</td>
							<td className="px-2.5 py-1 text-ink-2">{pt.completed}</td>
							<td className="px-2.5 py-1 text-ink">{pt.cumulativeOpen}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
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
	const [showTable, setShowTable] = useState(false);

	if (points.length === 0) {
		return <p className="py-8 text-center text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const vbW = 680;
	const padL = 38;
	const padR = 16;
	const plotW = vbW - padL - padR;

	// Panel 1: Discrete Created & Completed bars (single Y-axis)
	const flowTopY = 12;
	const flowH = 104;
	const flowBaseY = flowTopY + flowH;

	// Panel 2: Open Scope inventory line/area (single Y-axis, shared X-axis)
	const openTopY = flowBaseY + 22;
	const openH = 74;
	const openBaseY = openTopY + openH;
	const padB = 28;
	const vbH = openBaseY + padB;

	const maxBars = Math.max(1, ...points.flatMap((p) => [p.created, p.completed]));
	const barTicks = niceAxisTicks(0, maxBars, 3);
	const barTop = Math.max(1, barTicks[barTicks.length - 1] ?? maxBars);

	const maxOpen = Math.max(1, ...points.map((p) => p.cumulativeOpen));
	const openTicks = niceAxisTicks(0, maxOpen, 3);
	const openTop = Math.max(1, openTicks[openTicks.length - 1] ?? maxOpen);

	const stepX = plotW / Math.max(1, points.length);
	const barPairW = Math.min(26, stepX * 0.64);
	const singleBarW = Math.max(3, (barPairW - 2) / 2);

	const openCurvePoints: ChartPoint[] = points.map((pt, idx) => ({
		x: padL + stepX * (idx + 0.5),
		y: openBaseY - (Math.max(0, pt.cumulativeOpen) / openTop) * openH,
	}));

	const openLinePath = buildSmoothLinePath(openCurvePoints);
	const openAreaPath = buildSmoothAreaPath(openCurvePoints, openBaseY);
	const focused = activeIndex !== null ? points[activeIndex] : points[points.length - 1];

	const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
		const nextIdx = nextIndexForKey(event.key, activeIndex ?? points.length - 1, points.length);
		if (nextIdx !== null) {
			event.preventDefault();
			setActiveIndex(nextIdx);
		}
	};

	const renderBucketColumn = (pt: TrendComboPoint, idx: number) => {
		const cx = padL + stepX * (idx + 0.5);
		const createdH = (Math.max(0, pt.created) / barTop) * flowH;
		const completedH = (Math.max(0, pt.completed) / barTop) * flowH;
		const isHovered = activeIndex === idx;
		const showTick =
			points.length <= 14 || idx === 0 || idx === points.length - 1 || idx % Math.ceil(points.length / 8) === 0;
		const colX = padL + stepX * idx + 1;
		const colW = Math.max(2, stepX - 2);

		return (
			<g key={pt.key}>
				{isHovered && <rect x={colX} y={flowTopY} width={colW} height={flowH} rx="3" fill="var(--color-hover)" />}
				{isHovered && <rect x={colX} y={openTopY} width={colW} height={openH} rx="3" fill="var(--color-hover)" />}
				{createdH > 0 && (
					<rect
						x={cx - singleBarW - 1}
						y={flowBaseY - createdH}
						width={singleBarW}
						height={Math.max(1.5, createdH)}
						rx="2"
						fill="var(--color-you)"
						fillOpacity={isHovered ? "0.95" : "0.75"}
					/>
				)}
				{completedH > 0 && (
					<rect
						x={cx + 1}
						y={flowBaseY - completedH}
						width={singleBarW}
						height={Math.max(1.5, completedH)}
						rx="2"
						fill="var(--color-accent-strong)"
						fillOpacity={isHovered ? "1" : "0.88"}
					/>
				)}
				{showTick && (
					<text
						x={cx}
						y={openBaseY + 17}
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
					y={flowTopY}
					width={stepX}
					height={openBaseY - flowTopY + padB}
					fill="transparent"
					className="cursor-pointer"
					onMouseEnter={() => setActiveIndex(idx)}
					onMouseLeave={() => setActiveIndex(null)}
				/>
			</g>
		);
	};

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
				<div className="flex items-center gap-3">
					{focused && (
						<span className="font-mono text-xs text-ink-2">
							<strong className="font-medium text-ink">{focused.key}</strong>
							{` · +${focused.created} / -${focused.completed} · ${openScopeLabel}: ${focused.cumulativeOpen}`}
						</span>
					)}
					<button
						type="button"
						aria-expanded={showTable}
						onClick={() => setShowTable((prev) => !prev)}
						className="cursor-pointer rounded-chip border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-ink-2 hover:bg-hover hover:text-ink focus-ring"
					>
						{showTable ? "Hide data" : "Show data"}
					</button>
				</div>
			</div>

			<svg
				viewBox={`0 0 ${vbW} ${vbH}`}
				tabIndex={0}
				onFocus={() => {
					if (activeIndex === null) setActiveIndex(points.length - 1);
				}}
				onBlur={() => setActiveIndex(null)}
				onKeyDown={handleKeyDown}
				className="h-auto w-full select-none overflow-visible rounded-control focus-ring"
				role="img"
				aria-label={`${createdLabel}, ${completedLabel}, ${openScopeLabel}`}
			>
				<defs>
					<linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0%" stopColor="var(--color-ink)" stopOpacity="0.14" />
						<stop offset="100%" stopColor="var(--color-ink)" stopOpacity="0.0" />
					</linearGradient>
				</defs>
				<HorizontalGridLines
					prefix="flow"
					ticks={barTicks}
					topValue={barTop}
					baseY={flowBaseY}
					height={flowH}
					padL={padL}
					plotW={plotW}
				/>
				<HorizontalGridLines
					prefix="open"
					ticks={openTicks}
					topValue={openTop}
					baseY={openBaseY}
					height={openH}
					padL={padL}
					plotW={plotW}
				/>
				{openAreaPath && <path d={openAreaPath} fill={`url(#${areaGradId})`} />}
				{points.map(renderBucketColumn)}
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

			{showTable && (
				<TrendDataTable
					points={points}
					createdLabel={createdLabel}
					completedLabel={completedLabel}
					openScopeLabel={openScopeLabel}
				/>
			)}
		</div>
	);
}
