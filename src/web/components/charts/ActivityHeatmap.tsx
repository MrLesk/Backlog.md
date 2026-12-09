import { type KeyboardEvent, useState } from "react";
import type { DailyActivityPoint } from "../../../core/statistics";

export interface ActivityHeatmapProps {
	days: readonly DailyActivityPoint[];
	lessLabel?: string;
	moreLabel?: string;
}

const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"] as const;

function intensityFill(value: number, maxValue: number): { fill: string; opacity?: number } {
	if (value <= 0 || maxValue <= 0) return { fill: "var(--color-surface-2)" };
	const ratio = value / maxValue;
	if (ratio <= 0.25) return { fill: "var(--color-accent-strong)", opacity: 0.28 };
	if (ratio <= 0.5) return { fill: "var(--color-accent-strong)", opacity: 0.52 };
	if (ratio <= 0.78) return { fill: "var(--color-accent-strong)", opacity: 0.78 };
	return { fill: "var(--color-accent-strong)", opacity: 1 };
}

function isoWeekdayMondayZero(dateKey: string): number {
	const d = new Date(`${dateKey}T00:00:00Z`);
	const dow = d.getUTCDay();
	return dow === 0 ? 6 : dow - 1;
}

export function ActivityHeatmap({ days, lessLabel = "Less", moreLabel = "More" }: ActivityHeatmapProps) {
	const [activeIndex, setActiveIndex] = useState<number | null>(null);
	const [showTable, setShowTable] = useState(false);
	const maxTotal = Math.max(0, ...days.map((d) => d.total));
	const totalEvents = days.reduce((sum, d) => sum + d.total, 0);

	// Group consecutive days into Monday..Sunday columns
	const columns: Array<Array<{ day: DailyActivityPoint; index: number } | null>> = [];
	if (days.length > 0) {
		const firstOffset = isoWeekdayMondayZero(days[0]!.date);
		let currentCol: Array<{ day: DailyActivityPoint; index: number } | null> = Array.from(
			{ length: firstOffset },
			() => null,
		);
		days.forEach((day, index) => {
			currentCol.push({ day, index });
			if (currentCol.length === 7) {
				columns.push(currentCol);
				currentCol = [];
			}
		});
		if (currentCol.length > 0) {
			while (currentCol.length < 7) currentCol.push(null);
			columns.push(currentCol);
		}
	}

	const monthHeaders = columns.map((col, idx) => {
		const firstEntry = col.find((entry): entry is { day: DailyActivityPoint; index: number } => entry !== null);
		if (!firstEntry) return "";
		const month = firstEntry.day.date.slice(0, 7);
		if (idx === 0) return firstEntry.day.date.slice(5, 7);
		const prevEntry = columns[idx - 1]?.find(
			(entry): entry is { day: DailyActivityPoint; index: number } => entry !== null,
		);
		return prevEntry && prevEntry.day.date.slice(0, 7) !== month ? firstEntry.day.date.slice(5, 7) : "";
	});

	const cell = 13;
	const gap = 3;
	const leftPad = 28;
	const topPad = 16;
	const minColumns = 16;
	const vbW = leftPad + Math.max(minColumns, columns.length) * (cell + gap);
	const vbH = topPad + 7 * (cell + gap);

	const inspected = (activeIndex !== null ? days[activeIndex] : days[days.length - 1]) ?? null;

	const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
		if (days.length === 0) return;
		const current = activeIndex ?? days.length - 1;
		if (event.key === "ArrowLeft") {
			event.preventDefault();
			setActiveIndex(Math.max(0, current - 1));
		} else if (event.key === "ArrowRight") {
			event.preventDefault();
			setActiveIndex(Math.min(days.length - 1, current + 1));
		}
	};

	const activeDays = days.filter((d) => d.total > 0);

	return (
		<div className="space-y-2.5">
			<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
				<span className="font-mono">
					{inspected
						? `${inspected.date} · +${inspected.created} / ✓${inspected.completed} / ↻${inspected.updated}${inspected.decisions > 0 ? ` / ★${inspected.decisions} decisions` : ""}`
						: `${totalEvents}`}
				</span>
				<div className="flex items-center gap-2.5">
					<span className="inline-flex items-center gap-1 text-[11px] text-ink-3">
						<span>{lessLabel}</span>
						{[0, 0.25, 0.5, 0.78, 1].map((r) => {
							const style = intensityFill(r * 10, 10);
							return (
								<i
									key={r}
									aria-hidden="true"
									className="size-2.5 rounded-[2px]"
									style={{ backgroundColor: style.fill, opacity: style.opacity }}
								/>
							);
						})}
						<span>{moreLabel}</span>
					</span>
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

			<div className="overflow-x-auto pb-1">
				<svg
					viewBox={`0 0 ${Math.max(120, vbW)} ${vbH}`}
					tabIndex={0}
					onFocus={() => {
						if (activeIndex === null && days.length > 0) setActiveIndex(days.length - 1);
					}}
					onBlur={() => setActiveIndex(null)}
					onKeyDown={handleKeyDown}
					className="h-auto min-w-[360px] w-full max-w-[560px] rounded-control focus-ring"
					role="img"
					aria-label={`Activity heatmap (${totalEvents} events)`}
				>
					{WEEKDAY_LABELS.map((lbl, rIdx) =>
						lbl ? (
							<text
								key={lbl}
								x={0}
								y={topPad + rIdx * (cell + gap) + 10}
								fill="var(--color-ink-3)"
								fontSize="9.5"
								fontFamily="var(--font-mono)"
							>
								{lbl}
							</text>
						) : null,
					)}

					{columns.map((col, cIdx) => {
						const x = leftPad + cIdx * (cell + gap);
						const mLabel = monthHeaders[cIdx];
						return (
							<g key={`col-${cIdx}`}>
								{mLabel && (
									<text x={x} y={10} fill="var(--color-ink-3)" fontSize="9.5" fontFamily="var(--font-mono)">
										M{mLabel}
									</text>
								)}
								{col.map((entry, rIdx) => {
									if (!entry) return null;
									const { day, index } = entry;
									const y = topPad + rIdx * (cell + gap);
									const style = intensityFill(day.total, maxTotal);
									const isHovered = activeIndex === index;
									return (
										<rect
											key={day.date}
											x={x}
											y={y}
											width={cell}
											height={cell}
											rx="2.5"
											fill={style.fill}
											fillOpacity={style.opacity}
											stroke={isHovered ? "var(--color-ink)" : "transparent"}
											strokeWidth="1.2"
											className="cursor-pointer transition-opacity"
											onMouseEnter={() => setActiveIndex(index)}
											onMouseLeave={() => setActiveIndex(null)}
										>
											<title>{`${day.date}: ${day.total} (${day.completed} completed, ${day.created} created, ${day.updated} updated, ${day.decisions} decisions)`}</title>
										</rect>
									);
								})}
							</g>
						);
					})}
				</svg>
			</div>

			{showTable && (
				<div className="max-h-52 overflow-auto rounded-control border border-line">
					<table className="w-full text-left font-mono text-xs">
						<thead className="border-b border-line bg-surface-2 text-ink-2">
							<tr>
								<th className="px-2.5 py-1.5 font-medium">Date</th>
								<th className="px-2.5 py-1.5 font-medium">Created</th>
								<th className="px-2.5 py-1.5 font-medium">Completed</th>
								<th className="px-2.5 py-1.5 font-medium">Updated</th>
								<th className="px-2.5 py-1.5 font-medium">Decisions</th>
								<th className="px-2.5 py-1.5 font-medium">Total</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-line-soft">
							{(activeDays.length > 0 ? activeDays : days.slice(-14)).map((day) => (
								<tr key={day.date}>
									<td className="px-2.5 py-1 text-ink">{day.date}</td>
									<td className="px-2.5 py-1 text-ink-2">{day.created}</td>
									<td className="px-2.5 py-1 text-ink-2">{day.completed}</td>
									<td className="px-2.5 py-1 text-ink-2">{day.updated}</td>
									<td className="px-2.5 py-1 text-ink-2">{day.decisions}</td>
									<td className="px-2.5 py-1 text-ink">{day.total}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
