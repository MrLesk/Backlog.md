export function niceAxisTicks(min: number, max: number, targetCount = 4): number[] {
	const safeCount = Math.max(2, targetCount);
	if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
	if (max <= min) {
		const top = min <= 0 ? 4 : Math.ceil(min * 1.25);
		return [0, Math.round(top / 2), top];
	}
	const span = max - min;
	const rawStep = span / (safeCount - 1);
	const mag = 10 ** Math.floor(Math.log10(rawStep));
	const norm = rawStep / mag;
	let stepNorm = 10;
	if (norm <= 1) stepNorm = 1;
	else if (norm <= 2) stepNorm = 2;
	else if (norm <= 5) stepNorm = 5;
	const step = stepNorm * mag;
	const niceMin = Math.floor(min / step) * step;
	const niceMax = Math.ceil(max / step) * step;
	const ticks: number[] = [];
	for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
		ticks.push(Number(v.toPrecision(10)));
	}
	return ticks.length >= 2 ? ticks : [niceMin, niceMin + step];
}

export function formatChartNumber(value: number): string {
	if (!Number.isFinite(value)) return "0";
	const abs = Math.abs(value);
	if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
	if (abs >= 10_000) return `${Math.round(value / 1_000)}k`;
	if (abs >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
	if (Number.isInteger(value)) return String(value);
	return value.toFixed(1).replace(/\.0$/, "");
}

export function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number): { x: number; y: number } {
	const rad = ((angleDeg - 90) * Math.PI) / 180;
	return {
		x: Number((cx + radius * Math.cos(rad)).toFixed(3)),
		y: Number((cy + radius * Math.sin(rad)).toFixed(3)),
	};
}

export function describeDonutArc(
	cx: number,
	cy: number,
	outerRadius: number,
	innerRadius: number,
	startAngleDeg: number,
	endAngleDeg: number,
): string {
	const clampedEnd = endAngleDeg - startAngleDeg >= 359.95 ? startAngleDeg + 359.95 : endAngleDeg;
	const sweep = clampedEnd - startAngleDeg;
	if (sweep <= 0.01) return "";
	const largeArc = sweep > 180 ? 1 : 0;
	const outerStart = polarToCartesian(cx, cy, outerRadius, startAngleDeg);
	const outerEnd = polarToCartesian(cx, cy, outerRadius, clampedEnd);
	const innerEnd = polarToCartesian(cx, cy, innerRadius, clampedEnd);
	const innerStart = polarToCartesian(cx, cy, innerRadius, startAngleDeg);

	return [
		`M ${outerStart.x} ${outerStart.y}`,
		`A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
		`L ${innerEnd.x} ${innerEnd.y}`,
		`A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
		"Z",
	].join(" ");
}

export interface ChartPoint {
	x: number;
	y: number;
}

export function buildSmoothLinePath(points: readonly ChartPoint[]): string {
	const first = points[0];
	if (!first) return "";
	if (points.length === 1) {
		return `M ${first.x} ${first.y}`;
	}
	let d = `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
	for (let i = 0; i < points.length - 1; i++) {
		const curr = points[i];
		const next = points[i + 1];
		if (!curr || !next) continue;
		const midX = ((curr.x + next.x) / 2).toFixed(2);
		d += ` C ${midX} ${curr.y.toFixed(2)}, ${midX} ${next.y.toFixed(2)}, ${next.x.toFixed(2)} ${next.y.toFixed(2)}`;
	}
	return d;
}

export function buildSmoothAreaPath(points: readonly ChartPoint[], baselineY: number): string {
	const first = points[0];
	const last = points[points.length - 1];
	if (!first || !last) return "";
	const line = buildSmoothLinePath(points);
	return `${line} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
}
