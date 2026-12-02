interface MilestoneProgressProps {
	/** The share of the milestone's tasks in the final status, from 0 to 100. */
	progress: number;
}

/**
 * How far a milestone is: a short bar and the percentage. The header of a milestone lane on the Board and the header of a
 * milestone on the Milestones page both show it, so a milestone's progress looks the same on both pages.
 */
export default function MilestoneProgress({ progress }: MilestoneProgressProps) {
	return (
		<div className="flex shrink-0 items-center gap-2">
			<div className="h-1.5 w-20 overflow-hidden rounded-circle bg-line">
				<div className="h-full bg-ink transition-all duration-300" style={{ width: `${progress}%` }} />
			</div>
			<span className="w-9 text-right font-mono text-[11.5px] font-medium text-ink-3">{progress}%</span>
		</div>
	);
}
