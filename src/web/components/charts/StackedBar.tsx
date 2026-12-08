export interface StackedSegment {
	key: string;
	label: string;
	value: number;
	color: string;
	onClick?: () => void;
}

export interface StackedBarProps {
	segments: readonly StackedSegment[];
	heightClass?: string;
	showLegend?: boolean;
	className?: string;
}

export function StackedBar({
	segments,
	heightClass = "h-2.5",
	showLegend = false,
	className = "",
}: StackedBarProps) {
	const total = segments.reduce((sum, s) => sum + (Number.isFinite(s.value) && s.value > 0 ? s.value : 0), 0);
	const nonZero = segments.filter((s) => s.value > 0);

	return (
		<div className={className}>
			<div
				className={`flex w-full gap-0.5 overflow-hidden rounded-[4px] bg-surface-2 ${heightClass}`}
				role="img"
				aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(", ")}
			>
				{total > 0 &&
					nonZero.map((seg) => {
						const pct = Math.round((seg.value / total) * 100);
						const title = `${seg.label}: ${seg.value} (${pct}%)`;
						if (seg.onClick) {
							return (
								<button
									key={seg.key}
									type="button"
									onClick={seg.onClick}
									title={title}
									aria-label={title}
									style={{ flexGrow: seg.value, minWidth: 4, backgroundColor: seg.color }}
									className="h-full cursor-pointer transition-opacity hover:opacity-80 focus-ring"
								/>
							);
						}
						return (
							<span
								key={seg.key}
								title={title}
								style={{ flexGrow: seg.value, minWidth: 4, backgroundColor: seg.color }}
								className="block h-full"
							/>
						);
					})}
			</div>
			{showLegend && (
				<div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
					{segments.map((seg) => {
						const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
						const inner = (
							<>
								<span
									aria-hidden="true"
									className="size-2 shrink-0 rounded-[2px]"
									style={{ backgroundColor: seg.color }}
								/>
								<span>{seg.label}</span>
								<span className="font-mono font-medium text-ink">{seg.value}</span>
								{total > 0 && <span className="font-mono text-[11px] text-ink-3">{pct}%</span>}
							</>
						);
						return seg.onClick ? (
							<button
								key={seg.key}
								type="button"
								onClick={seg.onClick}
								className="inline-flex cursor-pointer items-center gap-1.5 rounded-chip px-1 py-0.5 hover:bg-hover focus-ring"
							>
								{inner}
							</button>
						) : (
							<span key={seg.key} className="inline-flex items-center gap-1.5">
								{inner}
							</span>
						);
					})}
				</div>
			)}
		</div>
	);
}
