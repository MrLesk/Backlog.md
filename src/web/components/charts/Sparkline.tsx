import { useId } from "react";
import { buildSmoothAreaPath, buildSmoothLinePath, type ChartPoint } from "./scales";

export interface SparklineProps {
	values: readonly number[];
	width?: number;
	height?: number;
	color?: string;
	fillArea?: boolean;
	showEndDot?: boolean;
	className?: string;
	ariaLabel?: string;
}

export function Sparkline({
	values,
	width = 88,
	height = 24,
	color = "var(--color-accent-strong)",
	fillArea = true,
	showEndDot = true,
	className = "",
	ariaLabel,
}: SparklineProps) {
	const gradId = useId();
	const clean = values.length > 0 ? values.map((v) => (Number.isFinite(v) ? v : 0)) : [0, 0];
	const min = Math.min(0, ...clean);
	const max = Math.max(...clean);
	const span = max - min;
	const padX = 3;
	const padY = 3;
	const plotW = Math.max(4, width - padX * 2);
	const plotH = Math.max(4, height - padY * 2);

	const points: ChartPoint[] = clean.map((val, idx) => {
		const x = clean.length <= 1 ? padX + plotW / 2 : padX + (idx / (clean.length - 1)) * plotW;
		const norm = span <= 0 ? (val > 0 ? 0.5 : 0) : (val - min) / span;
		const y = padY + plotH - norm * plotH;
		return { x, y };
	});

	const linePath = buildSmoothLinePath(points);
	const areaPath = fillArea ? buildSmoothAreaPath(points, padY + plotH) : "";
	const lastPt = points[points.length - 1];

	return (
		<svg
			viewBox={`0 0 ${width} ${height}`}
			width={width}
			height={height}
			role={ariaLabel ? "img" : undefined}
			aria-label={ariaLabel}
			aria-hidden={ariaLabel ? undefined : "true"}
			className={`shrink-0 overflow-visible ${className}`}
		>
			{fillArea && (
				<defs>
					<linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0%" stopColor={color} stopOpacity="0.24" />
						<stop offset="100%" stopColor={color} stopOpacity="0.0" />
					</linearGradient>
				</defs>
			)}
			{fillArea && areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
			{linePath && (
				<path
					d={linePath}
					fill="none"
					stroke={color}
					strokeWidth="1.6"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			)}
			{showEndDot && lastPt && <circle cx={lastPt.x} cy={lastPt.y} r="2.2" fill={color} />}
		</svg>
	);
}
