export interface GaugeRingProps {
	percent: number;
	size?: number;
	strokeWidth?: number;
	color?: string;
	trackColor?: string;
	valueLabel?: string;
	subLabel?: string;
	ariaLabel?: string;
	className?: string;
}

export function GaugeRing({
	percent,
	size = 64,
	strokeWidth = 5.5,
	color = "var(--color-accent-strong)",
	trackColor = "var(--color-surface-2)",
	valueLabel,
	subLabel,
	ariaLabel,
	className = "",
}: GaugeRingProps) {
	const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
	const radius = (size - strokeWidth) / 2;
	const circumference = 2 * Math.PI * radius;
	const dashOffset = circumference - (clamped / 100) * circumference;
	const display = valueLabel ?? `${Math.round(clamped)}%`;

	return (
		<div
			role={ariaLabel ? "img" : undefined}
			aria-label={ariaLabel}
			className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
			style={{ width: size, height: size }}
		>
			<svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke={trackColor}
					strokeWidth={strokeWidth}
				/>
				{clamped > 0 && (
					<circle
						cx={size / 2}
						cy={size / 2}
						r={radius}
						fill="none"
						stroke={color}
						strokeWidth={strokeWidth}
						strokeLinecap="round"
						strokeDasharray={circumference}
						strokeDashoffset={dashOffset}
						className="transition-[stroke-dashoffset] duration-300"
					/>
				)}
			</svg>
			<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
				<span className="font-mono text-xs font-semibold leading-none text-ink">{display}</span>
				{subLabel && <span className="mt-0.5 text-[10px] leading-none text-ink-3">{subLabel}</span>}
			</div>
		</div>
	);
}
