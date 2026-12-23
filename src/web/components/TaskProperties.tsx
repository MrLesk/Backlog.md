import React, { useId, useMemo } from "react";
import { taskReadiness } from "../../core/task-detail";
import { isWorkingCopyTask, type Milestone, type Task } from "../../types";
import { type TranslateFn, type TranslatePluralFn, useI18n } from "../contexts/I18nContext";
import type { TaskPresentation } from "../lib/task-links";
import TaskLink from "./TaskLink";
import { TaskSection } from "./TaskPageLayout";
import PropertySelect from "./PropertySelect";
import ChipInput from "./ChipInput";
import DependencyInput from "./DependencyInput";
import PriorityBars from "./PriorityBars";
import StatusMark from "./StatusMark";
import StoredDate from "./StoredDate";
import {
  ActivityIcon,
  BranchIcon,
  CalendarIcon,
  DependenciesIcon,
  FlagIcon,
  MilestoneIcon,
  ParentTaskIcon,
  ShapesIcon,
  TagIcon,
  UserIcon,
} from "./ui/icons";
import { DEFAULT_STATUSES } from "../../constants/index.ts";
import { formatPriorityLabel, getPriorityOptions } from "../../utils/priority-config";
import { getTaskTypeValues, resolveTaskTypeValue } from "../../utils/task-type-config";
import { buildTaskIdIndex, resolveTaskReference } from "../utils/task-id-links";
import type { TaskDetail } from "../../core/task-detail";

export interface TaskPropertyOptions {
  availableLabels?: string[];
  availablePriorities?: string[];
  availableTypes?: string[];
  milestoneEntities?: Milestone[];
  archivedMilestoneEntities?: Milestone[];
  dateFormat?: string;
}

export interface TaskPropertyValues {
  status: string;
  assignee: string[];
  labels: string[];
  priority: string;
  taskType: string;
  dependencies: string[];
  milestone: string;
  dueDate: string;
}

export type TaskPropertyUpdate = Omit<Partial<Task>, "milestone"> & { milestone?: string | null };

interface Props extends TaskPropertyOptions {
  task?: Task | TaskDetail;
  parentTask?: Task | null;
  values: TaskPropertyValues;
  availableStatuses: string[];
  availableTasks: Task[];
  presentation: TaskPresentation;
  canChangeProperties: boolean;
  isOpenDraft: boolean;
  isEditing: boolean;
  demoting: boolean;
  onChange: (changes: TaskPropertyUpdate) => void;
  onDueDateChange: (date: string) => void;
  onTypeChange: (type: string) => void;
  typeUpdateError: string | null;
  isTypeUpdating: boolean;
}

export default function TaskProperties({
  task, parentTask, values, availableLabels = [], availableStatuses, availableTasks,
  availablePriorities, availableTypes, milestoneEntities = [], dateFormat,
  presentation, canChangeProperties, isOpenDraft, isEditing, demoting, onChange,
  onDueDateChange, onTypeChange, typeUpdateError, isTypeUpdating,
}: Props) {
  const { t, tPlural } = useI18n();
  const typeErrorId = useId();
  const { status, assignee, labels, priority, taskType, dependencies, milestone, dueDate } = values;
  const priorityOptions = useMemo(() => getPriorityOptions(availablePriorities), [availablePriorities]);
  const typeOptions = useMemo(() => getTaskTypeValues(availableTypes), [availableTypes]);
  const canonicalTypeSelection = resolveTaskTypeValue(taskType, typeOptions);
  const typeSelectionValue = canonicalTypeSelection ?? taskType;
  const savedMilestone = task && "resolvedMilestone" in task ? task.resolvedMilestone : undefined;
  const selectedMilestone = milestone === task?.milestone
    ? savedMilestone
    : milestoneEntities.find(item => item.id === milestone);
  const milestoneSelectionValue = selectedMilestone?.id ?? milestone;
  const milestoneLabel = selectedMilestone?.title ?? milestone;
  const hasMilestoneSelection = milestoneEntities.some((milestoneEntity) => milestoneEntity.id === milestoneSelectionValue);

  const readiness = taskReadiness(task);
  // The verdict answers for the status and the dependencies it was read with, and it belongs to the
  // Dependencies card, so it is shown only while all of that still describes what is on screen. An
  // optimistic edit that has not come back yet - including one whose save failed and left the shown
  // status ahead of the record - shows no badge rather than a claim about what it replaced.
  const shownReadiness =
    readiness &&
    (readiness.isReady || readiness.isBlocked) &&
    dependencies.length > 0 &&
    dependencies.join(",") === (task?.dependencies ?? []).join(",") &&
    status === (task?.status ?? "")
      ? readiness
      : null;

  // Dependency validation stays local-only (see BACK-623), so the picker must only suggest what a
  // save can accept: a cross-branch task is rejected, and so is a canonically ambiguous ID that more
  // than one local file claims. The index drops those collisions already, so a task survives only
  // when it is the one its own canonical ID resolves to.
  const localAvailableTasks = useMemo(() => {
    const local = availableTasks.filter(isWorkingCopyTask);
    const index = buildTaskIdIndex(local);
    return local.filter((candidate) => resolveTaskReference(index, candidate.id) === candidate);
  }, [availableTasks]);

  const statusValues: readonly string[] = availableStatuses.length ? availableStatuses : DEFAULT_STATUSES;
  const statusChoices = statusValues.map((value) => ({ value, label: value }));
  if (status && !statusValues.includes(status)) statusChoices.unshift({ value: status, label: status });
  const typeChoices = [
    { value: "", label: t("taskDetails.noType") },
    // A value the configuration no longer lists is still shown as it is.
    ...(!canonicalTypeSelection && taskType.trim() ? [{ value: taskType, label: t("common.notConfigured", { value: taskType }) }] : []),
    ...typeOptions.map((value) => ({ value, label: value })),
  ];
  const milestoneChoices = [
    { value: "", label: t("tasks.noMilestone") },
    ...(!hasMilestoneSelection && milestoneSelectionValue
      ? [{ value: milestoneSelectionValue, label: milestoneLabel }]
      : []),
    ...milestoneEntities.map((milestoneEntity) => ({ value: milestoneEntity.id, label: milestoneEntity.title })),
  ];
  const priorityLabel = formatPriorityLabel(priority, availablePriorities);

  const statusValue = (
    <>
      <StatusMark status={status} statuses={availableStatuses} decorative />
      <span className="min-w-0 wrap-anywhere">{status}</span>
    </>
  );
  const priorityValue = (
    <>
      <PriorityBars priority={priority || undefined} priorities={availablePriorities} />
      <PropertyText value={priority ? priorityLabel : ""} />
    </>
  );
  const labelValues = labels.length
    ? labels.map((label) => <span key={label} className={LABEL_CHIP}>{label}</span>)
    : <PropertyText value="" />;

  const assigneeRow = (
    <PropertyRow field="assignee">
      {canChangeProperties ? (
        <ChipInput
          name="assignee"
          label={t("common.assignee")}
          value={assignee}
          onChange={(value) => onChange({ assignee: value })}
          placeholder={t("taskDetails.addAssigneePlaceholder")}
        />
      ) : (
        <PropertyText value={assignee.join(", ")} mono />
      )}
    </PropertyRow>
  );

  const labelsRow = (
    <PropertyRow field="labels">
      {canChangeProperties ? (
        <ChipInput
          name="labels"
          label={t("common.labels")}
          suggestions={availableLabels}
          value={labels}
          onChange={(value) => onChange({ labels: value })}
          placeholder={t("taskDetails.addLabelPlaceholder")}
        />
      ) : labelValues}
    </PropertyRow>
  );

  const typeRow = (
    <PropertyRow field="type">
      {canChangeProperties ? (
        <PropertySelect
          label={t("taskDetails.taskType")}
          framed
          value={typeSelectionValue}
          choices={typeChoices}
          onChange={(value) => onTypeChange(value)}
          saving={isTypeUpdating}
          disabled={isTypeUpdating}
          describedBy={typeUpdateError ? typeErrorId : undefined}
          invalid={Boolean(typeUpdateError)}
        >
          <PropertyText value={typeSelectionValue} />
        </PropertySelect>
      ) : typeSelectionValue ? (
        <span className={TYPE_CHIP}>{typeSelectionValue}</span>
      ) : (
        <PropertyText value="" />
      )}
      {typeUpdateError ? (
        <p id={typeErrorId} role="alert" className="basis-full text-xs font-normal text-blocked">
          {typeUpdateError}
        </p>
      ) : null}
    </PropertyRow>
  );

  const milestoneRow = (
    <PropertyRow field="milestone">
      {canChangeProperties ? (
        <PropertySelect
          label={t("taskDetails.taskMilestone")}
          framed
          value={milestoneSelectionValue}
          choices={milestoneChoices}
          onChange={(value) => onChange({ milestone: value.trim() ? value : null })}
        >
          <PropertyText value={milestoneLabel} />
        </PropertySelect>
      ) : (
        <PropertyText value={milestoneLabel} />
      )}
    </PropertyRow>
  );

  const parentRow = task?.parentTaskId ? (
    <PropertyRow field="parent">
      {parentTask ? (
        <TaskLink
          task={parentTask}
          title={t("tasks.parentTaskLabel", { id: parentTask.id, title: parentTask.title })}
          aria-label={t("tasks.parentTaskLabel", { id: parentTask.id, title: parentTask.title })}
          className="flex min-w-0 items-baseline gap-1.5 rounded-[4px] hover:text-ink focus-ring"
        >
          <span className="shrink-0 font-mono text-xs text-ink-3">{parentTask.id}</span>
          <span className="truncate hover:underline">{parentTask.title}</span>
        </TaskLink>
      ) : (
        <PropertyText value={task.parentTaskId ?? ""} mono />
      )}
    </PropertyRow>
  ) : null;

  const dependenciesRow = (
    <PropertyRow field="dependencies" fullWidth={dependencies.length > 0}>
      <div className="flex w-full min-w-0 flex-col gap-1.5">
        <DependencyInput
          value={dependencies}
          onChange={canChangeProperties ? (value) => onChange({ dependencies: value }) : undefined}
          availableTasks={availableTasks}
          suggestableTasks={localAvailableTasks}
          currentTaskId={task?.id}
          label=""
        />
        {shownReadiness && (
          <p className={`flex items-start gap-1.5 text-xs font-medium ${shownReadiness.isReady ? "text-accent-text" : "text-blocked"}`}>
            <ReadinessMark isReady={shownReadiness.isReady} />
            <span>{shownReadiness.isReady ? t("taskDetails.readyToStart") : formatLocalizedReadinessBlockers(shownReadiness, t, tPlural)}</span>
          </p>
        )}
      </div>
    </PropertyRow>
  );

  return (
    <TaskSection title={t("common.properties")} hideTitle={presentation === "panel"}>
      <fieldset disabled={demoting} className="contents" aria-busy={demoting}>
        <dl className="task-properties @container grid min-w-0 items-start gap-x-6 gap-y-2">
          <PropertyRow field="status">
            {canChangeProperties && !isOpenDraft ? (
              <PropertySelect
                label={t("taskDetails.taskStatus")}
                framed
                value={status}
                choices={statusChoices}
                onChange={(value) => onChange({ status: value })}
              >
                {statusValue}
              </PropertySelect>
            ) : statusValue}
          </PropertyRow>

          <PropertyRow field="priority">
            {canChangeProperties ? (
              <PropertySelect
                label={t("taskDetails.taskPriority")}
                framed
                value={priority}
                choices={[{ value: "", label: t("tasks.noPriority") }, ...priorityOptions]}
                onChange={(value) => onChange({ priority: value as Task["priority"] })}
              >
                {priorityValue}
              </PropertySelect>
            ) : priorityValue}
          </PropertyRow>

          {assigneeRow}
          {typeRow}
          {labelsRow}
          {milestoneRow}

          {isEditing ? (
            <PropertyRow field="due">
              <input
                type="date"
                aria-label={t("taskDetails.dueDate")}
                value={dueDate}
                onChange={(event) => onDueDateChange(event.target.value)}
                className="property-field text-ink"
              />
            </PropertyRow>
          ) : (
            task?.dueDate && (
              <PropertyRow field="due">
                <StoredDate value={task.dueDate} dateFormat={dateFormat} className="font-mono text-xs font-normal text-ink-2" />
              </PropertyRow>
            )
          )}

          {parentRow}
          {dependenciesRow}

          {task?.branch && (
            <PropertyRow field="branch">
              <span className="truncate font-mono text-xs font-normal text-ink-2" title={t("tasks.readOnlyBranch", { branch: task.branch })}>
                {task.branch}
              </span>
            </PropertyRow>
          )}
        </dl>
        {task && (
          <p className="mt-2 font-mono text-[11px] text-ink-3">
            {t("common.created")} <StoredDate value={task.createdDate} dateFormat={dateFormat} compact />
            {task.updatedDate && (
              <>
                {" · "}{t("common.updated")} <StoredDate value={task.updatedDate} dateFormat={dateFormat} compact />
              </>
            )}
          </p>
        )}
      </fieldset>
    </TaskSection>
  );
}

function formatLocalizedReadinessBlockers(
  readiness: NonNullable<ReturnType<typeof taskReadiness>>,
  t: TranslateFn,
  tPlural: TranslatePluralFn,
): string {
  const reasons: string[] = [];
  if (readiness.blockingDependencies.length > 0) {
    reasons.push(t("taskDetails.blockedBy", { ids: readiness.blockingDependencies.join(", ") }));
  }
  if (readiness.missingDependencies.length > 0) {
    reasons.push(
      tPlural(
        readiness.missingDependencies.length,
        "taskDetails.unknownDependencyOne",
        "taskDetails.unknownDependencyOther",
        { ids: readiness.missingDependencies.join(", ") },
      ),
    );
  }
  return reasons.join("; ");
}

/** The quiet type chip and the label chips of the Tasks page's rows. */
const TYPE_CHIP = "rounded-chip px-1.5 py-0.5 text-[11.5px] font-medium text-ink-2 ring-1 ring-line ring-inset";
const LABEL_CHIP = "rounded-chip bg-surface-2 px-1.5 py-0.5 text-[11.5px] font-medium text-ink-2";

const propertyIcons = {
  status: ActivityIcon,
  priority: FlagIcon,
  assignee: UserIcon,
  type: ShapesIcon,
  labels: TagIcon,
  milestone: MilestoneIcon,
  due: CalendarIcon,
  parent: ParentTaskIcon,
  dependencies: DependenciesIcon,
  branch: BranchIcon,
};

/** The label column fits the longest single word in any language, the German "Abhängigkeiten". */
function PropertyRow({ field, children, fullWidth }: {
  field: keyof typeof propertyIcons;
  children: React.ReactNode;
  fullWidth?: boolean;
}) {
  const { t } = useI18n();
  const Icon = propertyIcons[field];
  return (
    <div className={`grid min-w-0 grid-cols-1 items-start gap-0.5 @[15.5rem]:grid-cols-[7.25rem_minmax(0,1fr)] @[15.5rem]:gap-2 ${fullWidth ? "col-span-full" : ""}`}>
      <dt className="flex min-h-8 items-center gap-1.5 text-[13px] text-ink-2 wrap-anywhere">
        <Icon className="size-3.5 shrink-0 text-ink-3" />
        {t(`common.${field}`)}
      </dt>
      <dd className="flex min-h-8 min-w-0 flex-wrap items-center gap-1.5 text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

/** The mark before the readiness verdict, in the verdict's color: a check when ready, an hourglass when blocked. */
function ReadinessMark({ isReady }: { isReady: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="mt-px size-3.5 shrink-0" aria-hidden="true">
      <path
        d={isReady ? "m3.5 8.5 3 3 6-7" : "M4.5 2.5h7M4.5 13.5h7M5.5 2.5c0 3.5 5 3.5 5 5.5s-5 2-5 5.5M10.5 2.5c0 3.5-5 3.5-5 5.5s5 2 5 5.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A property's value as text; an empty one reads None. */
function PropertyText({ value, mono = false }: { value: string; mono?: boolean }) {
  const { t } = useI18n();
  if (!value) return <span className="font-normal text-ink-3">{t("common.none")}</span>;
  return <span className={`min-w-0 wrap-anywhere ${mono ? "font-mono text-xs font-normal text-ink-2" : ""}`}>{value}</span>;
}

/** Acceptance criteria or Definition of Done items outside edit mode, each checked in place while the task can change. */
