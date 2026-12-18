import React from 'react';
import { type Task } from '../../types';
import { compareTaskIds, sortByPriority } from '../../utils/task-sorting';
import type { ReorderTaskPayload } from '../lib/api';
import type { SubtaskLevels, TaskNesting } from '../lib/task-nesting';
import { parseStoredUtcDate } from '../../utils/utc-timestamp.ts';
import { useI18n } from '../contexts/I18nContext';
import ActionsMenu from './ActionsMenu';
import CleanupButton from './CleanupButton';
import ColumnQuickAdd from './ColumnQuickAdd';
import StatusMark from './StatusMark';
import TaskCard from './TaskCard';

const SORT_BY_PRIORITY_ICON = 'M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12';
const SORT_BY_DUE_DATE_ICON = 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z';
const SORT_BY_OLDEST_ICON =
  'M8 7V3m8 4V3M5 11h14M7 21h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v12a2 2 0 002 2zm5-7v4m0 0l-2-2m2 2l2-2';
const SORT_BY_NEWEST_ICON =
  'M8 7V3m8 4V3M5 11h14M7 21h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v12a2 2 0 002 2zm5 11v-4m0 0l-2 2m2-2l2 2';

const SortIcon = ({ path }: { path: string }) => (
  <svg className="size-4 text-ink-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={path} />
  </svg>
);

interface TaskColumnProps {
  title: string;
  /** The configured statuses in workflow order, for the status mark of the column. */
  statuses: string[];
  tasks: Task[];
  onOpenTask: (task: Task) => void;
  /** Which tasks are subtasks of which, and the subtask levels opened on the board's cards. */
  nesting: TaskNesting;
  subtaskLevels: SubtaskLevels;
  onTaskReorder?: (payload: ReorderTaskPayload) => void;
  dragSourceStatus?: string | null;
  dragSourceLane?: string | null;
  onDragStart?: (context: { status: string; laneId?: string | null }) => void;
  onDragEnd?: () => void;
  onCleanup?: () => void;
  laneId?: string;
  targetMilestone?: string | null;
  /** Stacked milestone results keep empty drop targets and their add button in a single row. */
  compactEmptyOnMobile?: boolean;
  priorityOrder?: string[];
  dateFormat?: string;
  selectedTaskIds?: string[];
  selectionAnchorId?: string | null;
  onToggleTaskSelection?: (taskId: string) => void;
  onSelectTaskRange?: (taskIds: string[]) => void;
  onBatchMove?: (targetStatus: string, targetMilestone?: string | null) => void;
  isSelectionDragging?: boolean;
  onSelectionDragChange?: (active: boolean) => void;
  onQuickCreateTask?: (status: string, title: string, targetMilestone?: string | null) => Promise<void>;
}

type CreatedDateSortDirection = 'asc' | 'desc';

const getCreatedDateTime = (task: Task): number | null => {
  const parsed = parseStoredUtcDate(task.createdDate ?? '');
  return parsed ? parsed.getTime() : null;
};

const sortByCreatedDate = (tasks: Task[], direction: CreatedDateSortDirection): Task[] => {
  return tasks.slice().sort((a, b) => {
    const aTime = getCreatedDateTime(a);
    const bTime = getCreatedDateTime(b);

    if (aTime === null && bTime === null) {
      return compareTaskIds(a.id, b.id);
    }
    if (aTime === null) {
      return 1;
    }
    if (bTime === null) {
      return -1;
    }
    if (aTime !== bTime) {
      return direction === 'asc' ? aTime - bTime : bTime - aTime;
    }
    return compareTaskIds(a.id, b.id);
  });
};

const sortByDueDate = (tasks: Task[]): Task[] => {
  return tasks.slice().sort((a, b) => {
    const aDue = a.dueDate?.trim() || null;
    const bDue = b.dueDate?.trim() || null;
    if (aDue === null && bDue === null) return compareTaskIds(a.id, b.id);
    if (aDue === null) return 1;
    if (bDue === null) return -1;
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    return compareTaskIds(a.id, b.id);
  });
};

const TaskColumn: React.FC<TaskColumnProps> = ({
  title,
  statuses,
  tasks,
  onOpenTask,
  nesting,
  subtaskLevels,
  onTaskReorder,
  dragSourceStatus,
  dragSourceLane,
  onDragStart,
  onDragEnd,
  onCleanup,
  laneId,
  targetMilestone,
  compactEmptyOnMobile,
  priorityOrder,
  dateFormat,
  selectedTaskIds,
  selectionAnchorId,
  onToggleTaskSelection,
  onSelectTaskRange,
  onBatchMove,
  isSelectionDragging,
  onSelectionDragChange,
  onQuickCreateTask,
}) => {
  const [isDragOver, setIsDragOver] = React.useState(false);
  const [isQuickAdding, setIsQuickAdding] = React.useState(false);
  const { t } = useI18n();
  const [draggedTaskId, setDraggedTaskId] = React.useState<string | null>(null);
  const [dropPosition, setDropPosition] = React.useState<{ index: number; position: 'before' | 'after' | 'self' } | null>(null);
  // The space around and between the cards; dragging over it, rather than over a card, clears the insertion point.
  const cardListRef = React.useRef<HTMLDivElement>(null);
  const headingId = React.useId();
  const canDropTask = Boolean(onTaskReorder || onBatchMove);
  const canReorderColumn = Boolean(onTaskReorder) && tasks.length > 1 && tasks.every(task => !task.branch);

  const emitColumnReorder = (orderedTaskIds: string[]) => {
    if (!onTaskReorder || !canReorderColumn) {
      return;
    }

    const currentIds = tasks.map(t => t.id);
    const hasChanged = orderedTaskIds.some((id, index) => id !== currentIds[index]);
    const leadTaskId = orderedTaskIds[0];

    if (hasChanged && leadTaskId) {
      onTaskReorder({
        taskId: leadTaskId,
        targetStatus: title,
        orderedTaskIds,
        ...(targetMilestone !== undefined ? { targetMilestone } : {}),
      });
    }
  };

  const handleSortByPriority = () => {
    emitColumnReorder(sortByPriority(tasks, priorityOrder).map(t => t.id));
  };

  const handleSortByCreatedDate = (direction: CreatedDateSortDirection) => {
    emitColumnReorder(sortByCreatedDate(tasks, direction).map(t => t.id));
  };

  const handleSortByDueDate = () => {
    emitColumnReorder(sortByDueDate(tasks).map(t => t.id));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    setDropPosition(null);
    
    const droppedTaskId = e.dataTransfer.getData('text/plain');
    const sourceStatus = e.dataTransfer.getData('text/status');
    
    if (!droppedTaskId) return;

    // Dragging one card of a selection moves the whole selection, so the drop skips reordering.
    // The lane travels with the column exactly as it does for a single-card drop below, so a batch
    // dropped into a milestone lane lands in that milestone too.
    if (onBatchMove && selectedTaskIds && selectedTaskIds.length > 1 && selectedTaskIds.includes(droppedTaskId)) {
      onBatchMove(title, targetMilestone);
      return;
    }

    if (!onTaskReorder) {
      return;
    }

    const columnWithoutDropped = tasks.filter((task) => task.id !== droppedTaskId);

    let insertIndex = columnWithoutDropped.length;
    if (dropPosition) {
      // 'self' resolves to the card's own spot, so releasing a lifted card in place falls through
      // to the unchanged-order guard below instead of appending it to the end of the column.
      const { index, position } = dropPosition;
      const baseIndex = position === 'after' ? index + 1 : index;
      let count = 0;
      for (let i = 0; i < Math.min(baseIndex, tasks.length); i += 1) {
        if (tasks[i]?.id === droppedTaskId) {
          continue;
        }
        count += 1;
      }
      insertIndex = count;
    }

    const orderedTaskIds = columnWithoutDropped.map((task) => task.id);
    orderedTaskIds.splice(insertIndex, 0, droppedTaskId);

    const isSameColumn = sourceStatus === title;
    const isOrderUnchanged =
      isSameColumn &&
      orderedTaskIds.length === tasks.length &&
      orderedTaskIds.every((taskId, idx) => taskId === tasks[idx]?.id);

    if (isOrderUnchanged) {
      return;
    }

    onTaskReorder({
      taskId: droppedTaskId,
      targetStatus: title,
      orderedTaskIds,
      ...(targetMilestone !== undefined ? { targetMilestone } : {}),
    });
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    // Only set to false if we're leaving the column entirely
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
      setDropPosition(null);
    }
  };
  
  const handleDragOverColumn = (e: React.DragEvent) => {
    e.preventDefault();
    // Clear drop position if dragging in empty space
    const target = e.target as HTMLElement;
    if (target === e.currentTarget || target === cardListRef.current) {
      setDropPosition(null);
    }
  };

  const isEmpty = tasks.length === 0;
  const dropEvents = canDropTask ? {
    onDrop: handleDrop,
    onDragOver: handleDragOverColumn,
    onDragEnter: handleDragEnter,
    onDragLeave: handleDragLeave,
  } : undefined;

  const handleCardDragOver = (event: React.DragEvent, taskId: string, index: number) => {
    if (!draggedTaskId) return;
    // Batch moves ignore the insertion position.
    if (selectedTaskIds && selectedTaskIds.length > 1 && selectedTaskIds.includes(draggedTaskId)) return;

    event.preventDefault();
    if (draggedTaskId === taskId) {
      setDropPosition({ index, position: 'self' });
      return;
    }

    const { top, height } = event.currentTarget.getBoundingClientRect();
    setDropPosition({ index, position: event.clientY - top < height / 2 ? 'before' : 'after' });
  };

  const startTaskDrag = (taskId: string) => {
    setDraggedTaskId(taskId);
    onDragStart?.({ status: title, laneId: laneId ?? null });
  };

  const finishTaskDrag = () => {
    setDraggedTaskId(null);
    setDropPosition(null);
    onDragEnd?.();
  };

  const taskSelectionHandler = (taskId: string, index: number) => {
    if (!onToggleTaskSelection) return undefined;

    return ({ shiftKey }: { shiftKey: boolean }) => {
      const anchorIndex = shiftKey && selectionAnchorId
        ? tasks.findIndex((candidate) => candidate.id === selectionAnchorId)
        : -1;
      if (!onSelectTaskRange || anchorIndex === -1) {
        onToggleTaskSelection(taskId);
        return;
      }

      const from = Math.min(anchorIndex, index);
      const to = Math.max(anchorIndex, index);
      // Skip read-only cross-branch cards, just as a direct click does.
      const taskIds = tasks
        .slice(from, to + 1)
        .filter((candidate) => !candidate.branch)
        .map((candidate) => candidate.id);
      onSelectTaskRange(taskIds);
    };
  };

  const isDropTarget = isDragOver && (dragSourceStatus !== title || (dragSourceLane ?? null) !== (laneId ?? null));
  const headerOnlyOnMobile = compactEmptyOnMobile && isEmpty && !isDragOver && !isQuickAdding;

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className={`flex min-h-24 min-w-0 flex-col gap-2 rounded-panel border p-2 transition-colors duration-200 ${headerOnlyOnMobile ? 'max-sm:min-h-0 max-sm:py-1' : ''} ${
        isDropTarget
          ? 'border-accent-strong bg-hover'
          : 'border-line-soft bg-surface-2/70'
      }`}
      {...dropEvents}
    >
      <div className="relative flex h-8 items-center gap-1.5 px-1">
        <StatusMark status={title} statuses={statuses} decorative />
        <h3 id={headingId} className="min-w-0 text-[13px] font-semibold text-ink wrap-anywhere">{title}</h3>
        <span className="rounded-chip border border-line-soft bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-ink-3">
          {tasks.length}
        </span>

        <span className="ml-auto flex items-center gap-0.5">
          {onQuickCreateTask && (
            <button
              type="button"
              onClick={() => setIsQuickAdding(true)}
              aria-label={t('board.addTaskToColumn', { status: title })}
              title={t('board.addTaskToColumn', { status: title })}
              className="inline-flex size-7 items-center justify-center rounded-control text-ink-3 transition-colors duration-150 hover:bg-hover hover:text-ink focus-ring"
            >
              <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="M8 3.5v9M3.5 8h9" />
              </svg>
            </button>
          )}
          {onCleanup && tasks.length > 0 && <CleanupButton onClick={onCleanup} />}
          {canReorderColumn && (
            <ActionsMenu
              label={t('board.columnActions')}
              // As wide as the column header it opens under, so the board's scroll area never cuts it off.
              menuClassName="absolute inset-x-0 top-full"
              actions={[
                { label: t('board.sortByPriority'), icon: <SortIcon path={SORT_BY_PRIORITY_ICON} />, onSelect: handleSortByPriority },
                { label: t('board.sortByDueDate'), icon: <SortIcon path={SORT_BY_DUE_DATE_ICON} />, onSelect: handleSortByDueDate },
                {
                  label: t('board.sortByCreatedOldest'),
                  icon: <SortIcon path={SORT_BY_OLDEST_ICON} />,
                  onSelect: () => handleSortByCreatedDate('asc'),
                },
                {
                  label: t('board.sortByCreatedNewest'),
                  icon: <SortIcon path={SORT_BY_NEWEST_ICON} />,
                  onSelect: () => handleSortByCreatedDate('desc'),
                },
              ]}
            />
          )}
        </span>
      </div>

      <div ref={cardListRef} className={`space-y-2 ${headerOnlyOnMobile ? 'max-sm:hidden' : ''}`}>
        {tasks.map((task, index) => (
          <div
            key={task.id}
            className="relative"
            onDragOver={onTaskReorder ? (event) => handleCardDragOver(event, task.id, index) : undefined}
          >
            {/* Drop indicator for before this task */}
            {dropPosition?.index === index && dropPosition.position === 'before' && (
              <div data-drop-indicator className="mb-2 h-1 animate-pulse rounded-circle bg-accent-strong" />
            )}

            <TaskCard
              task={task}
              onOpenTask={onOpenTask}
              nesting={nesting}
              statuses={statuses}
              subtaskLevels={subtaskLevels}
              isSelected={selectedTaskIds?.includes(task.id) ?? false}
              selectionCount={selectedTaskIds?.length ?? 0}
              isSelectionDragging={isSelectionDragging}
              onSelectionDragChange={onSelectionDragChange}
              onSelect={taskSelectionHandler(task.id, index)}
              onDragStart={canDropTask ? () => startTaskDrag(task.id) : undefined}
              onDragEnd={canDropTask ? finishTaskDrag : undefined}
              status={title}
              laneId={laneId}
              priorities={priorityOrder}
              dateFormat={dateFormat}
            />

            {/* Drop indicator for after this task */}
            {dropPosition?.index === index && dropPosition.position === 'after' && (
              <div data-drop-indicator className="mt-2 h-1 animate-pulse rounded-circle bg-accent-strong" />
            )}
          </div>
        ))}

        {/* Drop zone indicator - only show in different columns */}
        {isDragOver && dragSourceStatus !== title && (
          <div className="rounded-control border-2 border-dashed border-accent-strong p-4 text-center text-sm font-medium text-accent-text transition-colors duration-200">
            {t('board.dropHereToChangeStatus')}
          </div>
        )}

        {isEmpty && !isDragOver && !isQuickAdding && (
          <div className="py-2 text-center text-xs text-ink-3 transition-colors duration-200">
            {dragSourceStatus && dragSourceStatus !== title
              ? t('board.dropToMove')
              : t('board.emptyColumn')}
          </div>
        )}
      </div>

      {onQuickCreateTask && (
        <div className={headerOnlyOnMobile ? 'hidden sm:contents' : 'contents'}>
          <ColumnQuickAdd
            status={title}
            isOpen={isQuickAdding}
            onOpen={() => setIsQuickAdding(true)}
            onClose={() => setIsQuickAdding(false)}
            onSubmit={(draftTitle) => onQuickCreateTask(title, draftTitle, targetMilestone)}
          />
        </div>
      )}
    </div>
  );
};

export default TaskColumn;
