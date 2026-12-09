import { Link } from "react-router-dom";
import { computeTreemapLayout, type TreemapDatum } from "./treemap-layout";

export interface TreemapTileItem extends TreemapDatum {
	title: string;
	subtitle?: string;
	badge?: string;
	fill: string;
	borderColor?: string;
	href?: string;
	onClick?: () => void;
}

export interface TreemapChartProps {
	items: readonly TreemapTileItem[];
	emptyLabel: string;
	height?: number;
}

export function TreemapChart({ items, emptyLabel, height = 224 }: TreemapChartProps) {
	if (items.length === 0) {
		return <p className="py-8 text-center text-[13px] text-ink-3">{emptyLabel}</p>;
	}

	const rects = computeTreemapLayout(items, 100, 100, 0.8);

	return (
		<div
			className="relative w-full overflow-hidden rounded-control border border-line bg-surface-2"
			style={{ height }}
			role="list"
		>
			{rects.map((rect) => {
				const { item } = rect;
				const compact = rect.width < 16 || rect.height < 22;
				const tiny = rect.width < 9 || rect.height < 13;
				const style = {
					left: `${rect.x}%`,
					top: `${rect.y}%`,
					width: `${rect.width}%`,
					height: `${rect.height}%`,
					backgroundColor: item.fill,
					borderColor: item.borderColor ?? "var(--color-line)",
				};
				const tooltip = [item.title, item.subtitle, item.badge].filter(Boolean).join(" · ");

				const inner = (
					<div className="flex h-full w-full flex-col justify-between overflow-hidden p-2">
						{!tiny && (
							<div className="min-w-0">
								<p className="truncate text-xs font-semibold leading-tight text-ink">{item.title}</p>
								{!compact && item.subtitle && (
									<p className="mt-0.5 truncate font-mono text-[11px] text-ink-2">{item.subtitle}</p>
								)}
							</div>
						)}
						{!compact && item.badge && (
							<span className="w-fit truncate rounded-chip bg-surface/85 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-ink">
								{item.badge}
							</span>
						)}
					</div>
				);

				if (item.href) {
					return (
						<Link
							key={item.id}
							to={item.href}
							role="listitem"
							title={tooltip}
							style={style}
							className="absolute overflow-hidden rounded-[6px] border transition-transform duration-150 hover:z-10 hover:ring-2 hover:ring-accent-strong focus-ring"
						>
							{inner}
						</Link>
					);
				}

				if (item.onClick) {
					return (
						<button
							key={item.id}
							type="button"
							role="listitem"
							title={tooltip}
							onClick={item.onClick}
							style={style}
							className="absolute cursor-pointer overflow-hidden rounded-[6px] border text-left hover:z-10 hover:ring-2 hover:ring-accent-strong focus-ring"
						>
							{inner}
						</button>
					);
				}

				return (
					<div
						key={item.id}
						role="listitem"
						title={tooltip}
						style={style}
						className="absolute overflow-hidden rounded-[6px] border"
					>
						{inner}
					</div>
				);
			})}
		</div>
	);
}
