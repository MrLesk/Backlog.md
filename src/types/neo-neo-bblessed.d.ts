declare module "neo-neo-bblessed" {
	/** Render literal braces in a widget with Blessed tag parsing enabled. */
	export const helpers: { escape(text: string): string };
	export interface ProgramInterface {
		destroy(): void;
		/** True while the terminal is reporting mouse events to the program. */
		mouseEnabled?: boolean;
		disableMouse(): void;
		enableMouse(): void;
		hideCursor(): void;
		showCursor(): void;
		input: NodeJS.EventEmitter;
		/** True when the process is running inside tmux, so writes need DCS passthrough. */
		tmux: boolean;
		/** Writes straight to the output stream, unbuffered. */
		write(text: string): boolean;
		pause?: () => (() => void) | undefined;
		flush?: () => void;
		put?: {
			keypad_local?: () => void;
			keypad_xmit?: () => void;
		};
	}

	export interface ScreenOptions {
		smartCSR?: boolean;
		program?: ProgramInterface;
		title?: string;
		[key: string]: unknown;
	}

	export interface ScreenInterface {
		program: ProgramInterface;
		/** The widget that receives key presses, if any widget has focus. */
		focused?: ElementInterface;
		key(keys: string | string[], callback: (...args: unknown[]) => void): void;
		unkey(keys: string | string[], callback: (...args: unknown[]) => void): void;
		on(event: string, callback: (...args: unknown[]) => void): void;
		append(el: ElementInterface): void;
		render(): void;
		destroy(): void;
		clearRegion(x1: number, x2: number, y1: number, y2: number): void;
		width: number;
		height: number;
		emit(event: string): void;
		title?: string;
		leave(): void;
		enter(): void;
	}

	export interface ElementInterface {
		setContent(content: string): void;
		focus(): void;
		key(keys: string | string[], callback: (...args: unknown[]) => void): void;
		unkey(keys: string | string[], callback: (...args: unknown[]) => void): void;
		on(
			event: string,
			callback:
				| ((ch: string, key: { name: string; ctrl?: boolean; meta?: boolean }) => void)
				| ((...args: unknown[]) => void),
		): void;
		destroy(): void;
		setFront?: () => void;
		setScrollPerc?: (value: number) => void;
		getLines: () => string[];
		width?: number | string;
		height?: number | string;
		top?: number | string;
		left?: number | string;
		bottom?: number | string;
		right?: number | string;
		options: { wrap?: boolean };
		style?: unknown;
		[key: string]: unknown;
	}

	export interface BoxInterface extends ElementInterface {
		setLabel?(label: string): void;
	}
	export interface LineInterface extends ElementInterface {}
	export interface ListInterface extends ElementInterface {
		setItems(items: string[]): void;
		select(i: number): void;
		selected?: number;
		items: Array<unknown>;
		style: { selected?: { bg?: string } } & Record<string, unknown>;
	}
	export interface ScrollableTextInterface extends ElementInterface {}
	export interface ScrollableBoxInterface extends BoxInterface {
		getScroll(): number;
		scrollTo(index: number): void;
	}
	export interface LogInterface extends ElementInterface {
		log(message: string): void;
	}
	export interface TextboxInterface extends ElementInterface {
		value?: string;
		getValue(): string;
		setValue(value: string): void;
		clearValue(): void;
		submit(): void;
		cancel(): void;
		readInput(callback?: (error?: Error, value?: string) => void): void;
	}
	export interface TextareaInterface extends TextboxInterface {}

	export interface BrailleCanvas {
		readonly cellWidth: number;
		readonly cellHeight: number;
		readonly pixelWidth: number;
		readonly pixelHeight: number;
		clear(): void;
		setPixel(px: number, py: number, color?: string): void;
		unsetPixel(px: number, py: number): void;
		hasPixel(px: number, py: number): boolean;
		drawLine(x0: number, y0: number, x1: number, y1: number, color?: string): void;
		fillBelowLine(
			x0: number,
			y0: number,
			x1: number,
			y1: number,
			bottomPy: number,
			color?: string,
			step?: number,
		): void;
		drawRect(x: number, y: number, width: number, height: number, color?: string): void;
		drawCircle(cx: number, cy: number, radius: number, color?: string): void;
		drawRingSlice(
			cx: number,
			cy: number,
			outerRadius: number,
			innerRadius: number,
			startAngleRad: number,
			endAngleRad: number,
			color?: string,
		): void;
		drawText(cellX: number, cellY: number, text: string, color?: string): void;
		toLines(): string[];
		toString(): string;
	}

	export const BrailleCanvas: new (cellWidth: number, cellHeight: number) => BrailleCanvas;

	export interface SparklineSeries {
		label?: string;
		data: number[];
		color?: string;
		highColor?: string;
		highThreshold?: number;
	}

	export interface SparklineOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		data?: number[];
		series?: SparklineSeries[];
		color?: string;
		highColor?: string;
		highThreshold?: number;
		min?: number;
		max?: number;
		showStats?: boolean;
		emptyText?: string;
	}

	export interface SparklineInterface extends ScrollableBoxInterface {
		content: string;
		setData(data: number[] | SparklineSeries[]): this;
	}

	export interface BarChartItem {
		label: string;
		value: number;
		color?: string;
		suffix?: string;
	}

	export interface BarChartOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		data?: BarChartItem[];
		orientation?: "horizontal" | "vertical";
		barColor?: string;
		trackChar?: string;
		maxValue?: number;
		showPercentage?: boolean;
		totalValue?: number;
		barWidth?: number;
		emptyText?: string;
	}

	export interface BarChartInterface extends ScrollableBoxInterface {
		content: string;
		setData(items: BarChartItem[], options?: { maxValue?: number; totalValue?: number }): this;
	}

	export interface StackedBarSegment {
		label: string;
		value: number;
		color?: string;
	}

	export interface StackedBarRow {
		label: string;
		segments: StackedBarSegment[];
		suffix?: string;
	}

	export interface StackedBarOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		segments?: StackedBarSegment[];
		rows?: StackedBarRow[];
		showLegend?: boolean;
		showCounts?: boolean;
		emptyText?: string;
	}

	export interface StackedBarInterface extends ScrollableBoxInterface {
		content: string;
		setSegments(segments: StackedBarSegment[]): this;
		setRows(rows: StackedBarRow[]): this;
	}

	export interface LineChartSeries {
		label: string;
		data: number[];
		color?: string;
		fillArea?: boolean;
	}

	export interface LineChartOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		series?: LineChartSeries[];
		labels?: string[];
		minY?: number;
		maxY?: number;
		showLegend?: boolean;
		showGrid?: boolean;
		emptyText?: string;
	}

	export interface LineChartInterface extends ScrollableBoxInterface {
		content: string;
		setData(series: LineChartSeries[], labels?: string[]): this;
	}

	export interface GaugeThreshold {
		upTo: number;
		color: string;
	}

	export interface GaugeOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		percent?: number;
		variant?: "bar" | "arc";
		label?: string;
		valueText?: string;
		color?: string;
		trackColor?: string;
		thresholds?: GaugeThreshold[];
	}

	export interface GaugeInterface extends ScrollableBoxInterface {
		content: string;
		setPercent(percent: number, valueText?: string): this;
		setData(data: { percent: number; label?: string; valueText?: string }): this;
	}

	export interface DonutSlice {
		label: string;
		value: number;
		color?: string;
	}

	export interface DonutOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		slices?: DonutSlice[];
		centerText?: string;
		showLegend?: boolean;
		emptyText?: string;
	}

	export interface DonutInterface extends ScrollableBoxInterface {
		content: string;
		setData(slices: DonutSlice[], centerText?: string): this;
	}

	export interface HeatmapOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		matrix?: number[][];
		rowLabels?: string[];
		columnLabels?: string[];
		colors?: string[];
		glyphs?: string[];
		cellWidth?: number;
		showLegend?: boolean;
		emptyText?: string;
	}

	export interface HeatmapInterface extends ScrollableBoxInterface {
		content: string;
		setData(matrix: number[][], labels?: { rowLabels?: string[]; columnLabels?: string[] }): this;
	}

	export interface DataGridColumn {
		key: string;
		header: string;
		align?: "left" | "right" | "center";
		width?: number;
		minWidth?: number;
		maxWidth?: number;
		flex?: number;
	}

	export type DataGridRow = Record<string, string | number | undefined>;

	export interface DataGridOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		columns?: DataGridColumn[];
		rows?: DataGridRow[];
		selectedIndex?: number;
		interactive?: boolean;
		headerColor?: string;
		columnGap?: number;
		emptyText?: string;
	}

	export interface DataGridInterface extends ScrollableBoxInterface {
		content: string;
		readonly selected: number;
		select(index: number): this;
		setData(rows: DataGridRow[], columns?: DataGridColumn[]): this;
	}

	export interface BrailleCanvasOptions extends Record<string, unknown> {
		parent?: ElementInterface | ScreenInterface;
		onDraw?: (canvas: BrailleCanvas, cellWidth: number, cellHeight: number) => void;
	}

	export interface BrailleCanvasInterface extends ScrollableBoxInterface {
		content: string;
		canvas: BrailleCanvas;
		setDrawCallback(callback?: (canvas: BrailleCanvas, cellWidth: number, cellHeight: number) => void): this;
		clearCanvas(): this;
		flushCanvas(): this;
	}

	export function screen(options?: ScreenOptions): ScreenInterface;
	export function program(options?: Record<string, unknown>): ProgramInterface;
	export function box(options?: Record<string, unknown>): BoxInterface;
	export function line(options?: Record<string, unknown>): LineInterface;
	export function list(options?: Record<string, unknown>): ListInterface;
	export function scrollablebox(options?: Record<string, unknown>): ScrollableBoxInterface;
	export function scrollabletext(options?: Record<string, unknown>): ScrollableTextInterface;
	export function log(options?: Record<string, unknown>): LogInterface;
	export function textbox(options?: Record<string, unknown>): TextboxInterface;
	export function textarea(options?: Record<string, unknown>): TextareaInterface;
	export function braillecanvas(options?: BrailleCanvasOptions): BrailleCanvasInterface;
	export function sparkline(options?: SparklineOptions): SparklineInterface;
	export function barchart(options?: BarChartOptions): BarChartInterface;
	export function stackedbar(options?: StackedBarOptions): StackedBarInterface;
	export function linechart(options?: LineChartOptions): LineChartInterface;
	export function gauge(options?: GaugeOptions): GaugeInterface;
	export function donut(options?: DonutOptions): DonutInterface;
	export function heatmap(options?: HeatmapOptions): HeatmapInterface;
	export function datagrid(options?: DataGridOptions): DataGridInterface;
	export function renderHorizontalSmoothBar(
		ratio: number,
		width: number,
		options?: { color?: string; trackColor?: string; trackChar?: string },
	): string;
	export function renderSparklineRow(
		values: readonly number[],
		width: number,
		options?: {
			min?: number;
			max?: number;
			color?: string;
			highColor?: string;
			highThreshold?: number;
			emptyChar?: string;
		},
	): string;
	export function stripBlessedTags(text: string): string;
	export function visibleWidth(text: string): number;
	export function padTaggedText(text: string, targetCols: number, align?: "left" | "right" | "center"): string;
	export function wrapColorTag(text: string, color?: string, bold?: boolean): string;
}
