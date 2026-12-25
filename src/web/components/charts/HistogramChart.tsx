import { useState } from "react";
import { type AgeDistribution, formatDurationHoursOrDays } from "../../../core/statistics";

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
	const [showTable, setShowTable] = useState(false);

	if (distribution.count === 0) {
		return <p className="py-6 text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const maxBucket = Math.max(1, ...distribution.buckets.map((b) => b.count));
	const medianDisplay = formatDurationHoursOrDays(
		distribution.medianHours ?? distribution.medianDays * 24,
		distribution.medianDays,
	);
	const p85Display = formatDurationHoursOrDays(
		distribution.p85Hours ?? distribution.p85Days * 24,
		distribution.p85Days,
	);
	const maxDisplay = formatDurationHoursOrDays(
		distribution.maxHours ?? distribution.maxDays * 24,
		distribution.maxDays,
	);

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
				<div className="flex flex-wrap items-center gap-2.5">
					<span className="rounded-chip bg-surface-2 px-2 py-0.5 text-ink">
						{medianLabel}: <strong>{medianDisplay}</strong>
					</span>
					<span className="rounded-chip bg-surface-2 px-2 py-0.5 text-ink-2">
						{p85Label}: <strong>{p85Display}</strong>
					</span>
					<span className="text-ink-3">max {maxDisplay}</span>
				</div>
				<button
					type="button"
					aria-expanded={showTable}
					onClick={() => setShowTable((prev) => !prev)}
					className="cursor-pointer rounded-chip border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-2 hover:bg-hover hover:text-ink focus-ring"
				>
					{showTable ? "Hide data" : "Show data"}
				</button>
			</div>

			<div className="grid grid-cols-6 items-end gap-2 pt-2" style={{ height: 116 }}>
				{distribution.buckets.map((bucket, idx) => {
					const ratio = bucket.count / maxBucket;
					const barHeightPct = bucket.count > 0 ? Number((ratio * 100).toFixed(2)) : 0;
					const barColor =
						idx >= warnFromBucketIndex + 1
							? "var(--color-blocked)"
							: idx >= warnFromBucketIndex
								? "var(--color-you)"
								: accentColor;
					return (
						<div key={bucket.label} className="flex h-full flex-col items-center justify-end gap-1">
							<span className="font-mono text-[11px] text-ink-2">{bucket.count > 0 ? bucket.count : ""}</span>
							<div className="flex w-full flex-1 items-end border-b border-line-soft">
								{bucket.count > 0 && (
									<div
										tabIndex={0}
										role="img"
										aria-label={`${bucket.label}: ${bucket.count}`}
										title={`${bucket.label}: ${bucket.count}`}
										className="w-full rounded-t-[4px] transition-all duration-200 focus-ring"
										style={{
											height: `${barHeightPct}%`,
											minHeight: 2,
											backgroundColor: barColor,
										}}
									/>
								)}
							</div>
							<span className="font-mono text-[10.5px] text-ink-3">{bucket.label}</span>
						</div>
					);
				})}
			</div>

			{showTable && (
				<div className="overflow-auto rounded-control border border-line">
					<table className="w-full text-left font-mono text-xs">
						<thead className="border-b border-line bg-surface-2 text-ink-2">
							<tr>
								<th className="px-2.5 py-1.5 font-medium">Age bucket</th>
								<th className="px-2.5 py-1.5 font-medium">Tasks</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-line-soft">
							{distribution.buckets.map((bucket) => (
								<tr key={bucket.label}>
									<td className="px-2.5 py-1 text-ink">{bucket.label}</td>
									<td className="px-2.5 py-1 text-ink-2">{bucket.count}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
