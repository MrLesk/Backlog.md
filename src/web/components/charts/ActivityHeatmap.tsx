import { useState } from "react";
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
	const [hovered, setHovered] = useState<DailyActivityPoint | null>(null);
	const maxTotal = Math.max(0, ...days.map((d) => d.total));
	const totalEvents = days.reduce((sum, d) => sum + d.total, 0);

	// Group consecutive days into Monday..Sunday columns
	const columns: Array<Array<DailyActivityPoint | null>> = [];
	if (days.length > 0) {
		const firstOffset = isoWeekdayMondayZero(days[0]!.date);
		let currentCol: Array<DailyActivityPoint | null> = Array.from({ length: firstOffset }, () => null);
		for (const day of days) {
			currentCol.push(day);
			if (currentCol.length === 7) {
				columns.push(currentCol);
				currentCol = [];
			}
		}
		if (currentCol.length > 0) {
			while (currentCol.length < 7) currentCol.push(null);
			columns.push(currentCol);
		}
	}

	const monthHeaders = columns.map((col, idx) => {
		const firstDay = col.find((d): d is DailyActivityPoint => d !== null);
		if (!firstDay) return "";
		const month = firstDay.date.slice(0, 7);
		if (idx === 0) return firstDay.date.slice(5, 7);
		const prevDay = columns[idx - 1]?.find((d): d is DailyActivityPoint => d !== null);
		return prevDay && prevDay.date.slice(0, 7) !== month ? firstDay.date.slice(5, 7) : "";
	});

	const cell = 13;
	const gap = 3;
	const leftPad = 28;
	const topPad = 16;
	const minColumns = 16;
	const vbW = leftPad + Math.max(minColumns, columns.length) * (cell + gap);
	const vbH = topPad + 7 * (cell + gap);

	const inspected = hovered ?? days[days.length - 1] ?? null;

	return (
		<div className="space-y-2.5">
			<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
				<span className="font-mono">
					{inspected
						? `${inspected.date} · +${inspected.created} / ✓${inspected.completed} / ↻${inspected.updated}`
						: `${totalEvents}`}
				</span>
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
			</div>

			<div className="overflow-x-auto pb-1">
				<svg
					viewBox={`0 0 ${Math.max(120, vbW)} ${vbH}`}
					className="h-auto min-w-[360px] w-full max-w-[560px]"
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
									<text
										x={x}
										y={10}
										fill="var(--color-ink-3)"
										fontSize="9.5"
										fontFamily="var(--font-mono)"
									>
										M{mLabel}
									</text>
								)}
								{col.map((day, rIdx) => {
									if (!day) return null;
									const y = topPad + rIdx * (cell + gap);
									const style = intensityFill(day.total, maxTotal);
									const isHovered = hovered?.date === day.date;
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
											onMouseEnter={() => setHovered(day)}
											onMouseLeave={() => setHovered(null)}
										>
											<title>{`${day.date}: ${day.total} (${day.completed} completed, ${day.created} created, ${day.updated} updated)`}</title>
										</rect>
									);
								})}
							</g>
						);
					})}
				</svg>
			</div>
		</div>
	);
}
