import type { CSSProperties } from "react";
import { computeTreemapLayout, type TreemapDatum } from "./treemap-layout";

export interface TreemapTileItem extends TreemapDatum {
	title: string;
	valueLabel: string;
	subtitle: string;
	status: string;
	color: string;
	description: string;
	href: string;
}

export interface TreemapChartProps {
	items: readonly TreemapTileItem[];
	label: string;
	emptyLabel: string;
}

export function TreemapChart({ items, label, emptyLabel }: TreemapChartProps) {
	if (items.length === 0) {
		return <p className="py-8 text-center text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	// Lay out a landscape chart. CSS swaps the axes on narrow screens and keeps the gutters in pixels.
	const width = 200;
	const height = 100;
	const rects = computeTreemapLayout(items, width, height, 0);

	return (
		<ul className="treemap" role="list" aria-label={label}>
			{rects.map(({ item, x, y, width: tileWidth, height: tileHeight }) => (
				<li
					key={item.id}
					style={{
						"--tile-x": `${(x / width) * 100}%`,
						"--tile-y": `${(y / height) * 100}%`,
						"--tile-width": `${(tileWidth / width) * 100}%`,
						"--tile-height": `${(tileHeight / height) * 100}%`,
						"--tile-color": item.color,
					} as CSSProperties}
				>
					<a
						href={item.href}
						title={item.description}
						aria-label={item.description}
						className="treemap-tile focus-ring"
					>
						<span className="flex items-center justify-between gap-2">
							<span className="truncate font-semibold">{item.title}</span>
							<span className="treemap-status">
								<span className="size-1.5 shrink-0 rounded-[50%] bg-current" />
								<span>{item.status}</span>
							</span>
						</span>
						<span className="treemap-counts">
							<span><strong>{item.value}</strong> {item.valueLabel}</span>
							<span>· {item.subtitle}</span>
						</span>
					</a>
				</li>
			))}
		</ul>
	);
}
