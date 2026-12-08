import type { ReactNode } from "react";
import { StackedBar, type StackedSegment } from "./StackedBar";

export interface StackedMatrixRow {
	key: string;
	label: string;
	mark?: ReactNode;
	badge?: ReactNode;
	total: number;
	segments: StackedSegment[];
	onClick?: () => void;
}

export interface StackedMatrixChartProps {
	rows: readonly StackedMatrixRow[];
	legend?: ReadonlyArray<{ key: string; label: string; color: string }>;
	emptyLabel: string;
}

export function StackedMatrixChart({ rows, legend, emptyLabel }: StackedMatrixChartProps) {
	if (rows.length === 0) {
		return <p className="py-6 text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const maxTotal = Math.max(1, ...rows.map((r) => r.total));

	return (
		<div className="space-y-3">
			{legend && legend.length > 0 && (
				<div className="flex flex-wrap items-center gap-4 text-xs text-ink-2">
					{legend.map((item) => (
						<span key={item.key} className="inline-flex items-center gap-1.5">
							<i
								aria-hidden="true"
								className="size-2.5 rounded-[2px]"
								style={{ backgroundColor: item.color }}
							/>
							<span>{item.label}</span>
						</span>
					))}
				</div>
			)}

			<ul role="list" className="divide-y divide-line-soft">
				{rows.map((row) => {
					const widthPct = row.total > 0 ? Math.max(8, Math.round((row.total / maxTotal) * 100)) : 0;
					const labelBody = (
						<span className="flex min-w-0 items-center gap-2">
							{row.mark}
							<span className="truncate font-medium text-ink" title={row.label}>
								{row.label}
							</span>
							{row.badge}
						</span>
					);

					return (
						<li key={row.key} className="grid grid-cols-[minmax(110px,180px)_minmax(0,1fr)_auto] items-center gap-3 py-2 text-[13px]">
							{row.onClick ? (
								<button
									type="button"
									onClick={row.onClick}
									className="min-w-0 cursor-pointer rounded-control text-left hover:underline focus-ring"
								>
									{labelBody}
								</button>
							) : (
								<div className="min-w-0">{labelBody}</div>
							)}

							<div className="min-w-0">
								<div style={{ width: `${widthPct}%` }}>
									<StackedBar segments={row.segments} heightClass="h-2.5" />
								</div>
							</div>

							<span className="font-mono text-xs text-ink-2">{row.total}</span>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
