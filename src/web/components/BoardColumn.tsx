import { type ComponentProps, Fragment, type ReactNode, useId } from "react";
import StatusMark from "./StatusMark";

/**
 * How a board looks, without what it does: the row of columns, the frame of one column and the text of an empty one.
 * The project board (Board, TaskColumn) and the workspace board (WorkspaceBoard) are both built from these.
 */

/** The row of columns. It scrolls sideways when the columns do not fit. */
export function BoardColumnGrid({
	stackOnMobile = false,
	scrollColumns = false,
	children,
}: {
	/** Puts the columns under each other on a phone. */
	stackOnMobile?: boolean;
	/**
	 * From md up, keeps every column within the height of the row so its cards can scroll on their own. A window too low
	 * for the minimum height scrolls the page instead.
	 */
	scrollColumns?: boolean;
	children: ReactNode;
}) {
	return (
		<div
			className={`grid grow items-start gap-3 overflow-x-auto pb-3
				auto-cols-[minmax(13rem,1fr)] sm:auto-cols-[minmax(15rem,1fr)] lg:auto-cols-[minmax(16.5rem,1fr)]
				${stackOnMobile ? "grid-cols-1 sm:grid-cols-none sm:grid-flow-col" : "grid-flow-col"}
				${scrollColumns ? "md:min-h-64 md:grid-rows-[minmax(0,1fr)] md:*:max-h-full" : ""}`}
		>
			{children}
		</div>
	);
}

interface BoardColumnFrameProps {
	title: string;
	/** The titles of all columns in order: the position of `title` among them decides its status mark. */
	columnTitles: readonly string[];
	/** How many tasks the column shows. */
	count: number;
	/** The buttons at the end of the header. */
	actions?: ReactNode;
	dropEvents?: Pick<ComponentProps<"div">, "onDrop" | "onDragOver" | "onDragEnter" | "onDragLeave">;
	/** Highlights the column that a dragged card would move to. */
	isDropTarget?: boolean;
	isDimmed?: boolean;
	/** Makes the frame as low as its header on a phone, for an empty column that hides its content there. */
	headerOnlyOnMobile?: boolean;
	children: ReactNode;
}

/** One column: the frame and the header with the status mark, the title and the count. */
export function BoardColumnFrame({
	title,
	columnTitles,
	count,
	actions,
	dropEvents,
	isDropTarget = false,
	isDimmed = false,
	headerOnlyOnMobile = false,
	children,
}: BoardColumnFrameProps) {
	const headingId = useId();
	return (
		<div
			data-motion-group={title}
			role="group"
			aria-labelledby={headingId}
			className={`flex min-h-24 min-w-0 flex-col gap-2 rounded-panel border p-2 transition-colors duration-200 ${headerOnlyOnMobile ? "max-sm:min-h-0 max-sm:py-1" : ""} ${
				isDropTarget ? "border-accent-strong bg-hover" : "border-line-soft bg-surface-2/70"
			} ${isDimmed ? "opacity-40" : ""}`}
			{...dropEvents}
		>
			{/* At least as high as its buttons. A title that needs several lines makes it higher, and a long column shrinks
			    only its cards, never the header. */}
			<div className="relative flex min-h-8 shrink-0 items-center gap-1.5 px-1">
				<StatusMark status={title} statuses={columnTitles} decorative />
				<h3 id={headingId} className="min-w-0 text-[13px] font-semibold text-ink wrap-anywhere">
					{breakAfterSlashes(title)}
				</h3>
				<span className="rounded-chip border border-line-soft bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-ink-3">
					{count}
				</span>
				{actions && <span className="ml-auto flex items-center gap-0.5">{actions}</span>}
			</div>
			{children}
		</div>
	);
}

/** Lets a joined title such as Done/Completed wrap between its names. Browsers do not break a line at a slash. */
function breakAfterSlashes(title: string): ReactNode {
	return title.split("/").map((name, position) => (
		<Fragment key={position}>
			{position > 0 && <>/<wbr /></>}
			{name}
		</Fragment>
	));
}

/** What an empty column says instead of showing cards. */
export function EmptyColumnText({ children }: { children: ReactNode }) {
	return <div className="py-2 text-center text-xs text-ink-3 transition-colors duration-200">{children}</div>;
}
