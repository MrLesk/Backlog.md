import { type ReactNode, type Ref, useId, useLayoutEffect, useRef } from "react";
import { COMPLETED_GROUP_KEY, type ShownLane } from "../../core/milestone-lanes";
import { useI18n } from "../contexts/I18nContext";
import type { useMilestoneLanes } from "../lib/use-milestone-lanes";
import MilestoneProgress from "./MilestoneProgress";
import { ProjectName } from "./ProjectMark";
import { ChevronRightIcon } from "./ui/icons";

interface MilestoneLanesProps {
	lanes: ReturnType<typeof useMilestoneLanes>;
	/** Whether the search or a filter hides tasks. A lane then counts its matches. */
	isFiltering: boolean;
	/** The project of a lane's milestone, for a board that shows the milestones of several projects. */
	projectOf?: (lane: ShownLane) => { id: string; name: string } | undefined;
	/**
	 * Draws the columns of an open lane. On a phone, a search result or a completed card can otherwise be several empty
	 * columns off screen, so there the columns are stacked.
	 */
	renderColumns: (lane: ShownLane, stackOnMobile: boolean) => ReactNode;
}

/** The milestone lanes of a board from top to bottom, with the completed ones in a group below the others. */
export default function MilestoneLanes({ lanes, isFiltering, projectOf, renderColumns }: MilestoneLanesProps) {
	const { t, tPlural } = useI18n();
	const { active, completed, isCompletedGroupOpen, setOpen } = lanes;

	// A reopened lane moves out of the completed group. Transfer focus only if its header
	// was focused and is replaced in the same render. Never take focus from the search field.
	const movingHeader = useRef<string | null>(null);
	useLayoutEffect(() => {
		movingHeader.current = null;
	});
	const laneHeaderRef = (key: string) => (button: HTMLButtonElement | null) => {
		if (!button) return;
		if (movingHeader.current === key && document.activeElement === document.body) button.focus();
		return () => {
			if (button === document.activeElement) movingHeader.current = key;
		};
	};

	const renderLane = (lane: ShownLane, isInCompletedGroup: boolean) => (
		<LaneSection
			key={lane.key}
			headerRef={laneHeaderRef(lane.key)}
			label={lane.milestone?.title ?? t("board.noMilestoneLane")}
			project={projectOf?.(lane)}
			count={isFiltering ? tPlural(lane.visibleCount, "milestones.matchOne", "milestones.matchOther") : lane.visibleCount}
			progress={lane.progress}
			nested={isInCompletedGroup}
			isOpen={lane.isOpen}
			onToggle={() => setOpen(lane.key, !lane.isOpen)}
		>
			{lane.isOpen && <div className="p-2 pb-4">{renderColumns(lane, isInCompletedGroup || isFiltering)}</div>}
		</LaneSection>
	);

	return (
		<div className="space-y-4 pb-4">
			{active.map((lane) => renderLane(lane, false))}
			{completed.length > 0 && (
				<LaneSection
					label={t("milestones.completedMilestones")}
					count={completed.length}
					isOpen={isCompletedGroupOpen}
					onToggle={() => setOpen(COMPLETED_GROUP_KEY, !isCompletedGroupOpen)}
				>
					{isCompletedGroupOpen && completed.map((lane) => renderLane(lane, true))}
				</LaneSection>
			)}
		</div>
	);
}

interface LaneSectionProps {
	label: string;
	project?: { id: string; name: string };
	headerRef?: Ref<HTMLButtonElement>;
	count: number | string;
	progress?: number;
	nested?: boolean;
	isOpen: boolean;
	onToggle: () => void;
	children: ReactNode;
}

/** One disclosure for a lane or the group of completed lanes. Closed sections do not mount their cards. */
function LaneSection({
	label,
	project,
	headerRef,
	count,
	progress,
	nested,
	isOpen,
	onToggle,
	children,
}: LaneSectionProps) {
	const contentId = useId();
	const Heading = nested ? "h3" : "h2";
	const sectionStyle = nested ? "border-b border-line last:border-b-0" : "overflow-hidden rounded-panel border border-line";
	const headerStyle = nested ? "pl-7 font-medium" : "bg-surface-2 pl-3 font-semibold";
	return (
		<div data-motion-slide role="group" aria-label={project ? `${label}, ${project.name}` : label} className={sectionStyle}>
			<Heading>
				<button
					ref={headerRef}
					type="button"
					onClick={onToggle}
					aria-expanded={isOpen}
					aria-controls={contentId}
					className={`flex w-full items-center gap-2 py-2.5 pr-3 text-left text-sm text-ink
						transition-colors duration-200 hover:bg-hover focus-ring focus-visible:-outline-offset-2
						${headerStyle} ${isOpen ? "border-b border-line" : ""}`}
				>
					<ChevronRightIcon className={`size-3.5 shrink-0 text-ink-3 transition-transform ${isOpen ? "rotate-90" : ""}`} />
					<span className="flex min-w-0 flex-wrap items-center gap-x-2">
						<span className="min-w-0 wrap-anywhere">{label}</span>
						{project && <ProjectName project={project} />}
					</span>
					<span className="mr-auto shrink-0 font-mono text-[11.5px] font-medium text-ink-3">{count}</span>
					{progress !== undefined && <MilestoneProgress progress={progress} />}
				</button>
			</Heading>
			<div id={contentId} hidden={!isOpen}>{children}</div>
		</div>
	);
}
