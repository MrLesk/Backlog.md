import type { AgeDistribution } from "../../../core/statistics";

export interface HistogramChartProps {
	distribution: AgeDistribution;
	medianLabel: string;
	p85Label: string;
	emptyLabel: string;
	accentColor?: string;
	warnFromBucketIndex?: number;
}

export function HistogramChart({
	distribution,
	medianLabel,
	p85Label,
	emptyLabel,
	accentColor = "var(--color-accent-strong)",
	warnFromBucketIndex = 4,
}: HistogramChartProps) {
	if (distribution.count === 0) {
		return <p className="py-6 text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const maxBucket = Math.max(1, ...distribution.buckets.map((b) => b.count));

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center gap-3 font-mono text-xs">
				<span className="rounded-chip bg-surface-2 px-2 py-0.5 text-ink">
					{medianLabel}: <strong>{distribution.medianDays}d</strong>
				</span>
				<span className="rounded-chip bg-surface-2 px-2 py-0.5 text-ink-2">
					{p85Label}: <strong>{distribution.p85Days}d</strong>
				</span>
				<span className="text-ink-3">max {distribution.maxDays}d</span>
			</div>

			<div className="grid grid-cols-6 items-end gap-2 pt-2" style={{ height: 116 }}>
				{distribution.buckets.map((bucket, idx) => {
					const ratio = bucket.count / maxBucket;
					const barHeightPct = bucket.count > 0 ? Math.max(10, Math.round(ratio * 100)) : 3;
					const barColor =
						bucket.count === 0
							? "var(--color-surface-2)"
							: idx >= warnFromBucketIndex + 1
								? "var(--color-blocked)"
								: idx >= warnFromBucketIndex
									? "var(--color-you)"
									: accentColor;
					return (
						<div key={bucket.label} className="flex h-full flex-col items-center justify-end gap-1">
							<span className="font-mono text-[11px] text-ink-2">{bucket.count > 0 ? bucket.count : ""}</span>
							<div className="flex w-full flex-1 items-end">
								<div
									title={`${bucket.label}: ${bucket.count}`}
									className="w-full rounded-t-[4px] transition-all duration-200"
									style={{ height: `${barHeightPct}%`, backgroundColor: barColor }}
								/>
							</div>
							<span className="font-mono text-[10.5px] text-ink-3">{bucket.label}</span>
						</div>
					);
				})}
			</div>
		</div>
	);
}
