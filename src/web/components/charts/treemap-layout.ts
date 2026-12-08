export interface TreemapDatum {
	id: string;
	value: number;
}

export interface TreemapRect<T extends TreemapDatum = TreemapDatum> {
	item: T;
	x: number;
	y: number;
	width: number;
	height: number;
	share: number;
}

interface LayoutBox {
	x: number;
	y: number;
	w: number;
	h: number;
}

function worstAspectRatio(areas: readonly number[], sideLength: number): number {
	if (areas.length === 0 || sideLength <= 0) return Number.POSITIVE_INFINITY;
	let sum = 0;
	let minArea = Number.POSITIVE_INFINITY;
	let maxArea = 0;
	for (const a of areas) {
		sum += a;
		if (a < minArea) minArea = a;
		if (a > maxArea) maxArea = a;
	}
	if (sum <= 0 || minArea <= 0) return Number.POSITIVE_INFINITY;
	const s2 = sum * sum;
	const w2 = sideLength * sideLength;
	return Math.max((w2 * maxArea) / s2, s2 / (w2 * minArea));
}

export function computeTreemapLayout<T extends TreemapDatum>(
	items: readonly T[],
	width: number,
	height: number,
	gap = 3,
): Array<TreemapRect<T>> {
	if (width <= 0 || height <= 0 || items.length === 0) return [];
	const valid = items
		.map((item) => ({ item, weight: Math.max(0.5, Number.isFinite(item.value) ? item.value : 0.5) }))
		.sort((a, b) => b.weight - a.weight);

	const totalWeight = valid.reduce((sum, entry) => sum + entry.weight, 0);
	const totalValue = items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
	const totalArea = width * height;
	const scaled = valid.map((entry) => ({
		item: entry.item,
		area: (entry.weight / totalWeight) * totalArea,
	}));

	const rects: Array<TreemapRect<T>> = [];
	let box: LayoutBox = { x: 0, y: 0, w: width, h: height };
	let row: Array<{ item: T; area: number }> = [];

	const commitRow = (entries: Array<{ item: T; area: number }>) => {
		if (entries.length === 0) return;
		const rowArea = entries.reduce((s, e) => s + e.area, 0);
		const horizontal = box.w >= box.h;
		const thickness = horizontal ? rowArea / Math.max(1, box.h) : rowArea / Math.max(1, box.w);
		let offset = 0;

		for (const entry of entries) {
			const span = thickness > 0 ? entry.area / thickness : 0;
			const rawX = horizontal ? box.x : box.x + offset;
			const rawY = horizontal ? box.y + offset : box.y;
			const rawW = horizontal ? thickness : span;
			const rawH = horizontal ? span : thickness;
			offset += span;

			const inset = gap / 2;
			rects.push({
				item: entry.item,
				x: Number((rawX + inset).toFixed(2)),
				y: Number((rawY + inset).toFixed(2)),
				width: Number(Math.max(2, rawW - gap).toFixed(2)),
				height: Number(Math.max(2, rawH - gap).toFixed(2)),
				share: totalValue > 0 ? Math.max(0, entry.item.value) / totalValue : 1 / valid.length,
			});
		}

		if (horizontal) {
			box = { x: box.x + thickness, y: box.y, w: Math.max(0, box.w - thickness), h: box.h };
		} else {
			box = { x: box.x, y: box.y + thickness, w: box.w, h: Math.max(0, box.h - thickness) };
		}
	};

	for (const candidate of scaled) {
		if (row.length === 0) {
			row.push(candidate);
			continue;
		}
		const shortSide = Math.min(box.w, box.h);
		const currentWorst = worstAspectRatio(
			row.map((r) => r.area),
			shortSide,
		);
		const nextWorst = worstAspectRatio([...row.map((r) => r.area), candidate.area], shortSide);
		if (nextWorst <= currentWorst) {
			row.push(candidate);
		} else {
			commitRow(row);
			row = [candidate];
		}
	}
	commitRow(row);

	return rects;
}
