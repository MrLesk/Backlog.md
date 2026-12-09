import { type ReactNode, useState } from "react";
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
	const [showTable, setShowTable] = useState(false);

	if (rows.length === 0) {
		return <p className="py-6 text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const maxTotal = Math.max(1, ...rows.map((r) => r.total));

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
				<div className="flex flex-wrap items-center gap-4">
					{legend?.map((item) => (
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
				<button
					type="button"
					aria-expanded={showTable}
					onClick={() => setShowTable((prev) => !prev)}
					className="cursor-pointer rounded-chip border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-ink-2 hover:bg-hover hover:text-ink focus-ring"
				>
					{showTable ? "Hide data" : "Show data"}
				</button>
			</div>

			<ul role="list" className="divide-y divide-line-soft">
				{rows.map((row) => {
					const widthPct = row.total > 0 ? Number(((row.total / maxTotal) * 100).toFixed(2)) : 0;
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
						<li
							key={row.key}
							className="grid grid-cols-[minmax(110px,180px)_minmax(0,1fr)_auto] items-center gap-3 py-2 text-[13px]"
						>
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
								{row.total > 0 ? (
									<div style={{ width: `${widthPct}%`, minWidth: 4 }}>
										<StackedBar segments={row.segments} heightClass="h-2.5" />
									</div>
								) : (
									<div className="h-2.5 w-0" />
								)}
							</div>

							<span className="font-mono text-xs text-ink-2">{row.total}</span>
						</li>
					);
				})}
			</ul>

			{showTable && (
				<div className="overflow-auto rounded-control border border-line">
					<table className="w-full text-left font-mono text-xs">
						<thead className="border-b border-line bg-surface-2 text-ink-2">
							<tr>
								<th className="px-2.5 py-1.5 font-medium">Group</th>
								{legend?.map((item) => (
									<th key={item.key} className="px-2.5 py-1.5 font-medium">
										{item.label}
									</th>
								))}
								<th className="px-2.5 py-1.5 font-medium">Total</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-line-soft">
							{rows.map((row) => (
								<tr key={row.key}>
									<td className="px-2.5 py-1 text-ink">{row.label}</td>
									{legend?.map((item) => {
										const seg = row.segments.find((s) => s.key === item.key);
										return (
											<td key={item.key} className="px-2.5 py-1 text-ink-2">
												{seg?.value ?? 0}
											</td>
										);
									})}
									<td className="px-2.5 py-1 text-ink">{row.total}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
