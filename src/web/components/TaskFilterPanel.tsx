import { useI18n } from "../contexts/I18nContext";
import type { Milestone } from "../../types";
import { getPriorityOptions } from "../../utils/priority-config.ts";
import { NO_MILESTONE, type TaskPageFilters, UNASSIGNED } from "../lib/task-filters.ts";
import { getMilestoneLabel } from "../utils/milestones";
import LabelFilterDropdown from "./LabelFilterDropdown";
import { ReadyFilter } from "./TaskToolbar";
import SelectPopover from "./ui/SelectPopover";

interface TaskFilterPanelProps {
	id: string;
	showReady: boolean;
	filters: TaskPageFilters;
	/** Receives only the filters a control changed. */
	onChange: (changes: Partial<TaskPageFilters>) => void;
	statuses: string[];
	assignees: string[];
	labels: string[];
	types: string[];
	priorities?: string[];
	/** Milestone IDs to offer, named through `milestoneEntities`. */
	milestones: string[];
	milestoneEntities: Milestone[];
}

const DROPDOWN_CLASS = "w-full md:w-auto md:min-w-[11rem]";

interface FilterSelectProps {
	/** The name shown on the control, as on the dropdown buttons beside it. */
	name: string;
	/** The accessible name of the select, such as "Filter by assignee". */
	label: string;
	value: string;
	/** The choices after "All", which keeps every task. */
	options: Array<{ value: string; label: string }>;
	onChange: (value: string) => void;
}

/**
 * A filter combobox drawn like the dropdown buttons beside it: the filter's name on the left and its choice on the
 * right, "All" when there is none.
 */
function FilterSelect({ name, label, value, options, onChange }: FilterSelectProps) {
	const { t } = useI18n();
	const current = options.find((option) => option.value === value);
	const choice = value === "" ? t("common.all") : (current?.label ?? value);
	const choices = [
		...(value !== "" && !current ? [{ value, label: value, hidden: true }] : []),
		{ value: "", label: t("common.all") },
		...options,
	];
	return (
		<SelectPopover
			label={label}
			value={value}
			choices={choices}
			onChange={onChange}
			showCaret
			wrapperClassName={`relative ${DROPDOWN_CLASS}`}
			triggerClassName="flex h-8 w-full items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-sm text-ink transition-colors duration-200 hover:bg-hover focus-ring"
			menuClassName="min-w-full max-w-72 max-h-56"
		>
			<span>{name}</span>
			<span className="ml-auto truncate text-xs text-ink-3">{choice}</span>
		</SelectPopover>
	);
}

export function MilestoneFilter({ filters, milestones, milestoneEntities, onChange }:
	Pick<TaskFilterPanelProps, "filters" | "milestones" | "milestoneEntities" | "onChange">) {
	const { t } = useI18n();
	return (
		<FilterSelect
			name={t("common.milestone")}
			label={t("tasks.filterByMilestone")}
			value={filters.milestone}
			options={[
				{ value: NO_MILESTONE, label: t("tasks.noMilestone") },
				...milestones.map((milestone) => ({ value: milestone, label: getMilestoneLabel(milestone, milestoneEntities) })),
			]}
			onChange={(milestone) => onChange({ milestone })}
		/>
	);
}

/** The filters of the Tasks page. Every change goes to the URL through `onChange`, so every layout follows it. */
export default function TaskFilterPanel({
	id,
	showReady,
	filters,
	onChange,
	statuses,
	assignees,
	labels,
	types,
	priorities,
	milestones,
	milestoneEntities,
}: TaskFilterPanelProps) {
	const { t } = useI18n();
	// A link may spell the assignee in another letter case than the option that selects the same tasks.
	const assigneeOption =
		assignees.find((name) => name.toLowerCase() === filters.assignee.toLowerCase()) ?? filters.assignee;
	const valuesAsOptions = (values: string[]) => values.map((value) => ({ value, label: value }));

	return (
		<div id={id} className="grid grid-cols-1 gap-2 pt-3 sm:grid-cols-2 md:flex md:flex-wrap md:items-center">
			{showReady && <ReadyFilter ready={filters.ready} onToggle={() => onChange({ ready: !filters.ready })} />}
			<LabelFilterDropdown
				availableLabels={statuses}
				selectedLabels={filters.statuses}
				onChange={(next) => onChange({ statuses: next })}
				menuId={`${id}-status`}
				label={t("common.status")}
				emptyLabel={t("common.all")}
				noOptionsLabel={t("tasks.noStatuses")}
				clearLabel={t("tasks.clearStatusFilter")}
				className={DROPDOWN_CLASS}
			/>
			<LabelFilterDropdown
				availableLabels={statuses}
				selectedLabels={filters.excludedStatuses}
				onChange={(next) => onChange({ excludedStatuses: next })}
				menuId={`${id}-exclude-status`}
				label={t("tasks.filterExcludeStatus")}
				emptyLabel={t("common.none")}
				noOptionsLabel={t("tasks.noStatuses")}
				clearLabel={t("tasks.clearExcludedStatuses")}
				className={DROPDOWN_CLASS}
			/>
			<FilterSelect
				name={t("common.assignee")}
				label={t("tasks.filterByAssignee")}
				value={assigneeOption}
				options={[{ value: UNASSIGNED, label: t("tasks.unassigned") }, ...valuesAsOptions(assignees)]}
				onChange={(assignee) => onChange({ assignee })}
			/>
			<LabelFilterDropdown
				availableLabels={labels}
				selectedLabels={filters.labels}
				onChange={(next) => onChange({ labels: next })}
				menuId={`${id}-labels`}
				className={DROPDOWN_CLASS}
			/>
			<FilterSelect
				name={t("common.type")}
				label={t("tasks.filterByType")}
				value={filters.type}
				options={valuesAsOptions(types)}
				onChange={(type) => onChange({ type })}
			/>
			<FilterSelect
				name={t("common.priority")}
				label={t("tasks.filterByPriority")}
				value={filters.priority}
				options={getPriorityOptions(priorities)}
				onChange={(priority) => onChange({ priority })}
			/>
			<MilestoneFilter filters={filters} milestones={milestones} milestoneEntities={milestoneEntities} onChange={onChange} />
		</div>
	);
}
