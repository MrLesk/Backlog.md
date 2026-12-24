import React, { useEffect, useMemo, useRef, useState } from 'react';
import { needsCompletionOverride } from '../../core/task-completion';
import { type Milestone, type Task } from '../../types';
import { type ReorderTaskPayload } from '../lib/api';
import {
  buildLanes,
  createLaneMilestoneResolver,
  DEFAULT_LANE_KEY,
  groupTasksByLaneAndStatus,
  type LaneMode,
  sortTasksForStatus,
} from '../lib/lanes';
import { collectArchivedMilestoneKeys } from '../utils/milestones';
import { createStatusResolver, getTerminalStatus } from '../../utils/terminal-status';
import { resolveTaskById } from '../../utils/task-id';
import { useBrowserAccess } from '../contexts/BrowserAccessContext';
import { useI18n } from '../contexts/I18nContext';
import { type TaskNesting, useSubtaskLevels } from '../lib/task-nesting';
import { useMilestoneLanes } from '../lib/use-milestone-lanes';
import { ChevronRightIcon } from './ui/icons';
import MilestoneProgress from './MilestoneProgress';
import TaskColumn from './TaskColumn';
import { BoardColumnGrid } from './BoardColumn';
import { BoardLoadingSkeleton } from './BoardLoadingSkeleton';
import SelectPopover from './ui/SelectPopover';

interface BoardProps {
  /** Every task of the page. Lanes are built from all of them, and moves look tasks up here. */
  tasks: Task[];
  /** The tasks the filters of the page keep. Columns and lane counts show these. */
  visibleTasks: Task[];
  /** Which tasks are subtasks of which, for the parent links and the subtask bars of the cards. */
  nesting: TaskNesting;
  onOpenTask: (task: Task) => void;
  onRefreshData?: () => Promise<void>;
  onTasksUpdated?: (tasks: Task[], requestTask: Task) => void;
  statuses: string[];
  isLoading: boolean;
  milestoneEntities: Milestone[];
  archivedMilestones: Milestone[];
  laneMode: LaneMode;
  /** Empty for the normal board. Each new query temporarily reveals all matching cards. */
  filterKey?: string;
  /** An explicit milestone filter opens that lane directly, even when it is complete. */
  focusMilestone?: boolean;
  availablePriorities?: string[];
  hideEmptyColumns?: boolean;
  /** Each column scrolls on its own inside the height of the page, instead of all columns together. */
  scrollColumns?: boolean;
  dateFormat?: string;
  /** Opens the cleanup dialog from the final column; absent without write access. */
  onCleanup?: () => void;
}

const SELECTION_CONTROL_CLASS =
  'h-8 rounded-control border border-line bg-surface px-2.5 text-sm text-ink transition-colors duration-200 hover:bg-hover focus-ring disabled:cursor-not-allowed disabled:opacity-50';

/**
 * The Board layout of the Tasks page: one column per configured status, optionally in milestone lanes, with drag
 * and drop of one card or a selection. The page filters the tasks; the board only shows and moves them.
 */
const Board: React.FC<BoardProps> = ({
  tasks,
  visibleTasks,
  nesting,
  onOpenTask,
  onRefreshData,
  onTasksUpdated,
  statuses,
  isLoading,
  milestoneEntities,
  archivedMilestones,
  laneMode,
  filterKey = '',
  focusMilestone = false,
  availablePriorities,
  hideEmptyColumns = false,
  scrollColumns = false,
  dateFormat,
  onCleanup,
}) => {
  const { apiClient, canWrite } = useBrowserAccess();
  const [updateError, setUpdateError] = useState<string | null>(null);
  const { t, tPlural } = useI18n();
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  // True while a drag that moves the whole selection is in flight, so every selected card can
  // carry the same dragging treatment as the grabbed one.
  const [isSelectionDragging, setIsSelectionDragging] = useState(false);
  const [batchMoveStatus, setBatchMoveStatus] = useState<string>('');
  const [dragSourceStatus, setDragSourceStatus] = useState<string | null>(null);
  const [dragSourceLane, setDragSourceLane] = useState<string | null>(null);
  // Set one task after dragstart, never inside it: see handleColumnDragStart.
  const [hiddenColumnsRevealed, setHiddenColumnsRevealed] = useState(false);
  const revealHiddenColumnsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The subtask levels opened on the cards, kept here so filters and lanes do not reset them.
  const subtaskLevels = useSubtaskLevels();
  const terminalStatus = getTerminalStatus(statuses);
  const resolveStatus = useMemo(() => createStatusResolver(statuses), [statuses]);
  const laneMilestone = useMemo(
    () => createLaneMilestoneResolver(milestoneEntities, archivedMilestones),
    [milestoneEntities, archivedMilestones]
  );
  const archivedMilestoneIds = useMemo(
    () => collectArchivedMilestoneKeys(archivedMilestones, milestoneEntities),
    [archivedMilestones, milestoneEntities]
  );

  const clearSelection = React.useCallback(() => {
    setSelectedTaskIds([]);
    setSelectionAnchorId(null);
    // A completed batch drop can unmount the grabbed card before its dragend fires, so the
    // selection-drag state resets here rather than trusting that event.
    setIsSelectionDragging(false);
  }, []);

  const toggleTaskSelection = React.useCallback((taskId: string) => {
    setSelectedTaskIds((previous) =>
      previous.includes(taskId) ? previous.filter((id) => id !== taskId) : [...previous, taskId]
    );
    setSelectionAnchorId(taskId);
  }, []);

  // A range only adds to the selection, so leaving the anchor on the first clicked card reaches the
  // same union a moved anchor would. The anchor moves on ctrl-click, where it does change the range.
  const selectTaskRange = React.useCallback((taskIds: string[]) => {
    setSelectedTaskIds((previous) => {
      const next = [...previous];
      for (const taskId of taskIds) {
        if (!next.includes(taskId)) next.push(taskId);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (selectedTaskIds.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clearSelection();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedTaskIds.length, clearSelection]);


  // targetMilestone is only supplied by a drop into a milestone lane; the toolbar moves the
  // selection between columns and leaves every task's milestone alone.
  const handleBatchMove = async (targetStatus: string, targetMilestone?: string | null) => {
    if (selectedTaskIds.length === 0 || !targetStatus) return;
    const resolutions = selectedTaskIds.map((taskId) => {
      const resolution = resolveTaskById(tasks, taskId);
      return { taskId, task: resolution.status === 'found' ? resolution.task : undefined };
    });
    const selectedTasks = resolutions
      .map((resolution) => resolution.task)
      .filter((task): task is Task => task !== undefined);

    // The batch lands in the target column in the order it reads on the board, not in the order
    // the cards happened to be clicked. Unresolvable IDs stay in the request so the server can
    // report them per task.
    const orderedTasks = statuses.flatMap((status) =>
      sortTasksForStatus(selectedTasks.filter((task) => resolveStatus(task.status) === status), status, statuses)
    );
    const orderedIds = new Set(orderedTasks.map((task) => task.id));
    const taskIds = [
      ...orderedTasks.map((task) => task.id),
      ...resolutions.filter(({ task }) => !task || !orderedIds.has(task.id)).map(({ taskId }) => taskId),
    ];

    // Dropping the selection back where it already sits changes nothing, so it stays a pure no-op:
    // no request, no refresh, and the selection survives so the drag can be retried.
    const landsWhereItAlreadyIs =
      selectedTasks.length === taskIds.length &&
      selectedTasks.every(
        (task) =>
          resolveStatus(task.status) === targetStatus &&
          (targetMilestone === undefined ||
            laneMilestone(task.milestone) === laneMilestone(targetMilestone))
      );
    if (landsWhereItAlreadyIs) return;

    const force = selectedTasks.some((task) => needsCompletionOverride(task, targetStatus, statuses, task.status));
    if (force && !window.confirm(t('taskDetails.confirmIncomplete'))) return;
    const requestTask = selectedTasks[0];
    clearSelection();
    setBatchMoveStatus('');
    try {
      const result = await apiClient.moveTasks({
        taskIds,
        targetStatus,
        ...(force && { force }),
        ...(targetMilestone !== undefined ? { targetMilestone } : {}),
      });
      setUpdateError(
        result.failures.length > 0
          ? `Could not move ${result.failures.length} of ${taskIds.length} tasks. ${result.failures
              .map((failure) => `${failure.taskId}: ${failure.reason}`)
              .join(' ')}`
          : null
      );
      // Feed the moved tasks back through the board's own store update, exactly as a single-card
      // reorder does. Reloading every board resource instead remounts the whole view.
      const movedTasks = result.changedTasks ?? result.tasks;
      if (requestTask && onTasksUpdated && movedTasks.length > 0) {
        onTasksUpdated(movedTasks, requestTask);
      } else if (onRefreshData) await onRefreshData();
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : t('board.failedToMove'));
    }
  };

  const handleTaskReorder = async (payload: ReorderTaskPayload) => {
    try {
      const requestResolution = resolveTaskById(tasks, payload.taskId);
      const requestTask = requestResolution.status === 'found' ? requestResolution.task : undefined;
      const force = requestTask && needsCompletionOverride(requestTask, payload.targetStatus, statuses, requestTask.status);
      if (force && !window.confirm(t('taskDetails.confirmIncomplete'))) return;
      const result = await apiClient.reorderTask(force ? { ...payload, force } : payload);
      if (requestTask && onTasksUpdated) {
        onTasksUpdated(result.changedTasks ?? [result.task], requestTask);
      } else if (onRefreshData) await onRefreshData();
      setUpdateError(null);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : t('board.failedToReorder'));
    }
  };

  // Lane order and progress come from the full board, independently of the visible columns.
  const lanes = useMemo(
    () => buildLanes(laneMode, tasks, milestoneEntities.map((milestone) => milestone.id), milestoneEntities, {
      archivedMilestoneIds,
      archivedMilestones,
    }),
    [laneMode, tasks, milestoneEntities, archivedMilestoneIds, archivedMilestones]
  );

  // Only cards that match the filters can be selected or moved.
  const visibleTasksByLane = useMemo(
    () =>
      groupTasksByLaneAndStatus(laneMode, lanes, statuses, visibleTasks, {
        archivedMilestoneIds,
        milestoneEntities,
        archivedMilestones,
      }),
    [laneMode, lanes, statuses, visibleTasks, archivedMilestoneIds, milestoneEntities, archivedMilestones]
  );

  const getTasksForLane = (laneKey: string, status: string): Task[] => {
    const statusMap = visibleTasksByLane.get(laneKey);
    if (!statusMap) {
      return [];
    }
    return statusMap.get(status) ?? [];
  };

  const { active, completed, history, hiddenKeys } = useMilestoneLanes(
    lanes, statuses, visibleTasksByLane, filterKey, focusMilestone
  );

  // A reopened lane moves out of the completed group. Transfer focus only if its header
  // was focused and is replaced in the same render. Never take focus from the search field.
  const movingHeader = useRef<string | null>(null);
  React.useLayoutEffect(() => {
    movingHeader.current = null;
  });
  const laneHeaderRef = (key: string) => (button: HTMLButtonElement | null) => {
    if (!button) return;
    if (movingHeader.current === key && document.activeElement === document.body) button.focus();
    return () => {
      if (button === document.activeElement) movingHeader.current = key;
    };
  };

  const visibleStatuses = useMemo(() => {
    // Empty columns are still drop targets while dragging.
    if (!hideEmptyColumns || hiddenColumnsRevealed) return statuses;
    const groups = Array.from(visibleTasksByLane.values());
    return statuses.filter((status) => groups.some((group) => group.get(status)?.length));
  }, [hideEmptyColumns, hiddenColumnsRevealed, statuses, visibleTasksByLane]);

  const cancelHiddenColumnsReveal = () => {
    if (revealHiddenColumnsTimer.current !== null) clearTimeout(revealHiddenColumnsTimer.current);
    revealHiddenColumnsTimer.current = null;
  };

  const handleColumnDragStart = ({ status, laneId }: { status: string; laneId?: string | null }) => {
    setDragSourceStatus(status);
    setDragSourceLane(laneId ?? null);
    if (!hideEmptyColumns) return;
    // Adding the hidden columns changes the board layout, and Chromium aborts a native drag whose
    // dragstart handler does that: the card never becomes draggable. React commits this state
    // update synchronously inside the event, so the reveal has to wait for the next task, by which
    // time the browser has committed the drag.
    cancelHiddenColumnsReveal();
    revealHiddenColumnsTimer.current = setTimeout(() => {
      revealHiddenColumnsTimer.current = null;
      setHiddenColumnsRevealed(true);
    }, 0);
  };

  const handleColumnDragEnd = () => {
    cancelHiddenColumnsReveal();
    setDragSourceStatus(null);
    setDragSourceLane(null);
    setHiddenColumnsRevealed(false);
  };

  useEffect(() => cancelHiddenColumnsReveal, []);

  // A card hidden by a filter or a closed group must not ride along in the next batch move.
  const hasSelection = selectedTaskIds.length > 0 || selectionAnchorId !== null;
  useEffect(() => {
    if (!canWrite || !hasSelection) return;
    const visibleIds = new Set<string>();
    for (const [key, columns] of visibleTasksByLane) {
      if (hiddenKeys.has(key)) continue;
      for (const cards of columns.values()) {
        for (const card of cards) visibleIds.add(card.id);
      }
    }
    setSelectedTaskIds((previous) => {
      const next = previous.filter((taskId) => visibleIds.has(taskId));
      return next.length === previous.length ? previous : next;
    });
    setSelectionAnchorId((previous) => (previous && visibleIds.has(previous) ? previous : null));
  }, [canWrite, visibleTasksByLane, hiddenKeys, hasSelection]);

  const handleQuickCreateTask = async (status: string, title: string, targetMilestone?: string | null) => {
    setUpdateError(null);
    try {
      await apiClient.createTask({
        title,
        status,
        assignee: [],
        labels: [],
        dependencies: [],
        ...(targetMilestone ? { milestone: targetMilestone } : {}),
      });
      await onRefreshData?.();
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : t('tasks.failedToLoad'));
      throw err;
    }
  };

  const columnActions = canWrite ? {
    onTaskReorder: handleTaskReorder,
    dragSourceStatus,
    dragSourceLane,
    onDragStart: handleColumnDragStart,
    onDragEnd: handleColumnDragEnd,
    selectedTaskIds,
    selectionAnchorId,
    onToggleTaskSelection: toggleTaskSelection,
    onSelectTaskRange: selectTaskRange,
    onBatchMove: handleBatchMove,
    isSelectionDragging,
    onSelectionDragChange: setIsSelectionDragging,
    onQuickCreateTask: handleQuickCreateTask,
  } : undefined;

  // On a phone, a search result or a completed card can otherwise be several empty columns off screen.
  const renderColumns = (laneKey: string, targetMilestone?: string | null, stackOnMobile = false) => (
    <BoardColumnGrid stackOnMobile={stackOnMobile} scrollColumns={scrollColumns}>
      {visibleStatuses.map((status) => (
        <TaskColumn
          key={status}
          title={status}
          statuses={statuses}
          tasks={getTasksForLane(laneKey, status)}
          onOpenTask={onOpenTask}
          nesting={nesting}
          subtaskLevels={subtaskLevels}
          laneId={laneKey}
          targetMilestone={targetMilestone}
          compactEmptyOnMobile={stackOnMobile}
          scrollCards={scrollColumns}
          priorityOrder={availablePriorities}
          dateFormat={dateFormat}
          onCleanup={status === terminalStatus ? onCleanup : undefined}
          {...columnActions}
        />
      ))}
    </BoardColumnGrid>
  );

  const renderLane = (lane: (typeof active)[number]) => (
    <LaneSection
      key={lane.key}
      headerRef={laneHeaderRef(lane.key)}
      label={lane.isNoMilestone ? t('board.noMilestoneLane') : lane.label}
      count={filterKey ? tPlural(lane.count, 'milestones.matchOne', 'milestones.matchOther') : lane.count}
      progress={lane.progress}
      nested={lane.inHistory}
      isOpen={lane.isOpen}
      onToggle={lane.onToggle}
    >
      {lane.isOpen && (
        <div className="p-2 pb-4">
          {renderColumns(lane.key, lane.milestone ?? null, lane.inHistory || Boolean(filterKey))}
        </div>
      )}
    </LaneSection>
  );

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already clears the selection for keyboard users.
    <div
      className={`flex w-full grow flex-col panel-gutter pt-2 ${scrollColumns ? 'md:min-h-0' : ''}`}
      onClick={(event) => {
        if (selectedTaskIds.length > 0 && event.target === event.currentTarget) clearSelection();
      }}
    >
      {updateError && (
        <div className="mb-4 rounded-control bg-blocked-bg px-4 py-3 text-sm text-blocked transition-colors duration-200">
          {updateError}
        </div>
      )}
      {selectedTaskIds.length > 0 && (
        <div
          className="mb-3 flex flex-wrap items-center gap-3 rounded-control border border-line bg-surface-2 px-3 py-2"
          role="toolbar"
          aria-label={t('board.taskSelection')}
        >
          <span className="text-sm font-medium text-ink">
            {t('board.selectedCount', { count: selectedTaskIds.length })}
          </span>
          <SelectPopover
            id="batch-move-status"
            label={t('board.moveSelectedTo')}
            value={batchMoveStatus}
            choices={[
              { value: '', label: t('board.moveTo'), dividerAfter: true },
              ...statuses.map((status) => ({ value: status, label: status })),
            ]}
            onChange={setBatchMoveStatus}
            showCaret
            triggerClassName={`inline-flex items-center gap-2 ${SELECTION_CONTROL_CLASS}`}
          />
          <button
            type="button"
            className={SELECTION_CONTROL_CLASS}
            disabled={!batchMoveStatus}
            onClick={() => handleBatchMove(batchMoveStatus)}
          >
            {t('board.move')}
          </button>
          <button type="button" className={SELECTION_CONTROL_CLASS} onClick={clearSelection}>
            {t('board.clearSelection')}
          </button>
        </div>
      )}

      {isLoading ? (
        <BoardLoadingSkeleton columnCount={statuses.length} />
      ) : laneMode === 'milestone' ? (
        <div className="space-y-4 pb-4">
          {active.map(renderLane)}
          {completed.length > 0 && (
            <LaneSection label={t('milestones.completedMilestones')} count={completed.length} {...history}>
              {history.isOpen && completed.map(renderLane)}
            </LaneSection>
          )}
        </div>
      ) : renderColumns(DEFAULT_LANE_KEY)}
    </div>
  );
};

interface LaneSectionProps {
  label: string;
  headerRef?: React.Ref<HTMLButtonElement>;
  count: number | string;
  progress?: number;
  nested?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

/** One disclosure for a lane or the group of completed lanes. Closed sections do not mount their cards. */
function LaneSection({ label, headerRef, count, progress, nested, isOpen, onToggle, children }: LaneSectionProps) {
  const contentId = React.useId();
  const Heading = nested ? 'h3' : 'h2';
  const sectionStyle = nested ? 'border-b border-line last:border-b-0' : 'overflow-hidden rounded-panel border border-line';
  const headerStyle = nested ? 'pl-7 font-medium' : 'bg-surface-2 pl-3 font-semibold';
  return (
    <div role="group" aria-label={label} className={sectionStyle}>
      <Heading>
        <button
          ref={headerRef}
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls={contentId}
          className={`flex w-full items-center gap-2 py-2.5 pr-3 text-left text-sm text-ink
            transition-colors duration-200 hover:bg-hover focus-ring focus-visible:-outline-offset-2
            ${headerStyle} ${isOpen ? 'border-b border-line' : ''}`}
        >
          <ChevronRightIcon className={`size-3.5 shrink-0 text-ink-3 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
          <span className="min-w-0 wrap-anywhere">{label}</span>
          <span className="mr-auto shrink-0 font-mono text-[11.5px] font-medium text-ink-3">{count}</span>
          {progress !== undefined && <MilestoneProgress progress={progress} />}
        </button>
      </Heading>
      <div id={contentId} hidden={!isOpen}>{children}</div>
    </div>
  );
}

export default Board;
