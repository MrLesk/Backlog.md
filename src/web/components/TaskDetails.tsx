import { needsCompletionOverride } from "../../core/task-completion";
import { useLinkExitGuard } from "../hooks/useLinkExitGuard";
import TaskProperties, { type TaskPropertyOptions, type TaskPropertyUpdate, type TaskPropertyValues } from "./TaskProperties";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AcceptanceCriterion,
  type LinkedDecisionSummary,
  type Task,
  type TaskComment,
  type TaskDecisionNotice,
} from "../../types";
import { evaluateTaskGoverningDecisions } from "../../core/record-links";
import { type TaskDetail, taskDependencyGraph } from "../../core/task-detail";
import type { TaskMarkdownCheckboxField } from "../../markdown/task-list";
import { getTaskCapabilities, isDraftTaskRecord } from "../../core/task-lifecycle";
import { commentInputError } from "../../utils/task-comment";
import { isExpandedCombobox } from "./Modal";
import { ApiError, type BrowserTaskDetail, isCompletionConflict, isRecordChangedError, type TaskUpdateRequest, NetworkError, readDemotionFailureCause, readMovedFailureState } from "../lib/api";
import type { ReportDependencyCleanup } from "../hooks/useDependencyCleanupNotice";
import { useTheme } from "../contexts/ThemeContext";
import { useI18n } from "../contexts/I18nContext";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useRecordLinkIndices } from "../contexts/TaskIdIndexContext";
import { TaskChecklistSection, TaskComments, TaskTextSection } from "./TaskSections";
import { ProgressRing } from "./AcceptanceCriteriaProgress";
import NewerVersionNotice from "./NewerVersionNotice";
import type { MenuAction } from "./ActionsMenu";
import { ReplacementDecisionLink } from "./DecisionStatus";
import OpenQuestionsMark from "./OpenQuestionsMark";
import { BranchIcon } from "./ui/icons";
import { ArchivedRecordActions } from "./RecordArchive";
import { DependencyGraphSection } from "./DependencyGraphSection";
import TaskQuestions from "./TaskQuestions";
import TaskReferences from "./TaskReferences";
import TaskFileViewer from "./TaskFileViewer";
import { useOpenTask } from "./TaskLink";
import TaskPageLayout, { TaskSection } from "./TaskPageLayout";
import { Button, EditPencilIcon } from "./ui";
import { needsFeedback } from "../../utils/task-questions.ts";
import { summarizeSubtaskProgress } from "../../utils/task-subtasks.ts";
import { createUnfilteredNesting, useSubtaskLevels } from "../lib/task-nesting.ts";
import { type TaskPresentation, taskTextTarget, viewedFileOf } from "../lib/task-links.ts";
import { useAddressBarLocation } from "../contexts/AddressBarLocationContext.tsx";
import { useNavigate } from "react-router-dom";
import { describeSubtasks } from "./SubtaskControls";
import SubtaskTree from "./SubtaskTree";

interface Props extends TaskPropertyOptions {
  definitionOfDoneDefaults?: string[];
  defaultAssignee?: string[];
  presentation?: TaskPresentation;
  onTogglePresentation?: () => void;
  sourceTaskId?: string;
  active?: boolean;
  task?: BrowserTaskDetail; // Absent while creating a task or a draft
  onClose: () => void;
  onSaved?: () => Promise<void> | void; // refresh callback
  onTaskUpdated?: (task: BrowserTaskDetail) => void; // Acknowledges a write before older parent reads can arrive
  onSubmit?: (taskData: Partial<Task>) => Promise<void>; // For creating new tasks
  onArchive?: () => Promise<void> | void; // For archiving tasks
  onDependencyCleanup?: ReportDependencyCleanup; // Reports changed and skipped links
  availableStatuses?: string[]; // The configured statuses in order, for the Status choices, status marks and subtask progress
  availableTasks?: Task[]; // Shared task corpus for dependency selection
  isDraftMode?: boolean; // Whether creating a draft
}

type Mode = "preview" | "edit";

type TaskUpdatePayload = TaskUpdateRequest & {
  definitionOfDoneAdd?: string[];
  definitionOfDoneRemove?: number[];
  definitionOfDoneCheck?: number[];
  definitionOfDoneUncheck?: number[];
  disableDefinitionOfDoneDefaults?: boolean;
};

type TaskDetailsFormState = TaskPropertyValues & {
  title: string;
  description: string;
  plan: string;
  notes: string;
  displayComments: TaskComment[];
  finalSummary: string;
  criteria: AcceptanceCriterion[];
  definitionOfDone: AcceptanceCriterion[];
  references: string[];
  decisions: string[];
  modifiedFiles: string[];
};

// Shared empty defaults. A `= []` default parameter allocates a fresh array on every render, so
// every memo and effect keyed on it re-runs each time; combined with a state update in that chain
// the page spins until React aborts with "Maximum update depth exceeded".
const EMPTY_STATUSES: string[] = [];
const EMPTY_TASKS: Task[] = [];

const areJsonEqual = (first: unknown, second: unknown): boolean => JSON.stringify(first) === JSON.stringify(second);

const isEditableKeyboardTarget = (target: EventTarget | null): boolean =>
  ((target as Element | null)?.closest?.('input, textarea, select, [role="combobox"], [role="listbox"], [contenteditable]:not([contenteditable="false"])') ?? null) !== null;

const preserveDirtyRefreshValue = <T,>(
  current: T,
  previous: T,
  next: T,
  isEqual: (first: T, second: T) => boolean = Object.is,
): T => (isEqual(current, previous) ? next : current);

const buildTaskDetailsFormState = ({
  task,
  isCreateMode,
  isDraftMode,
  availableStatuses,
  defaultDefinitionOfDone,
  createModeAssignee,
}: {
  task?: Task | TaskDetail;
  isCreateMode: boolean;
  isDraftMode?: boolean;
  availableStatuses?: string[];
  defaultDefinitionOfDone: AcceptanceCriterion[];
  createModeAssignee: string[];
}): TaskDetailsFormState => ({
  title: task?.title || "",
  description: task?.description || "",
  plan: task?.implementationPlan || "",
  notes: task?.implementationNotes || "",
  displayComments: task?.comments ?? [],
  finalSummary: task?.finalSummary || "",
  criteria: task?.acceptanceCriteriaItems || [],
  definitionOfDone: task?.definitionOfDoneItems || (isCreateMode ? defaultDefinitionOfDone : []),
  status: isDraftMode ? "Draft" : (task?.status || (availableStatuses?.[0] || "To Do")),
  assignee: task?.assignee || createModeAssignee,
  labels: task?.labels || [],
  priority: task?.priority || "",
  taskType: task?.type || "",
  dependencies: task?.dependencies || [],
  references: task?.references || [],
  decisions: task?.decisions || [],
  modifiedFiles: task?.modifiedFiles || [],
  milestone: task?.milestone || "",
  dueDate: task?.dueDate || "",
});

/** The same fields, permissions and write queue serve the panel and page. New records have no task yet. */
export default function TaskDetails({
  presentation = "page",
  onTogglePresentation,
  sourceTaskId,
  active = true,
  task,
  onClose,
  onSaved,
  onTaskUpdated,
  onSubmit,
  onArchive,
  onDependencyCleanup,
  availableStatuses = EMPTY_STATUSES,
  availableTasks = EMPTY_TASKS,
  isDraftMode,
  definitionOfDoneDefaults,
  defaultAssignee,
  ...propertyOptions
}: Props) {
  const { theme } = useTheme();
  const { t, tPlural } = useI18n();
  const { apiClient, canWrite } = useBrowserAccess();
  const recordLinkIndices = useRecordLinkIndices();
  const isCreateMode = !task;
  const capabilities = useMemo(
    () => (task ? getTaskCapabilities(task, { readOnly: !canWrite, isDraft: isDraftMode }) : undefined),
    [task, canWrite, isDraftMode],
  );
  const readOnlyReason = capabilities?.readOnlyReason;
  const isReadOnlyRecord = readOnlyReason === "archived" || readOnlyReason === "cross-branch";
  const isCompletedRecord = task && "recordState" in task && task.recordState === "completed";
  const isReadOnly = isCreateMode ? !canWrite : Boolean(readOnlyReason) || !canWrite;
  // Promoting a draft replaces it with a new task ID, which the Drafts page does through its own
  // Promote action, so the page shows the draft status without turning the field into a second one.
  const isOpenDraft = task ? isDraftTaskRecord(task, isDraftMode) : Boolean(isDraftMode);
  const recordIdentity = [task?.id, task?.source, task?.branch, isOpenDraft ? "draft" : "task"].join("\0");
  const recordIdentityRef = useRef(recordIdentity);
  recordIdentityRef.current = recordIdentity;
  const [interactiveMode, setMode] = useState<Mode>(isCreateMode ? "edit" : "preview");
  const mode = canWrite ? interactiveMode : "preview";
  const canEditPreview = mode === "preview" && Boolean(capabilities?.canEdit);
  // The files of a task open in the viewer while the task is being read on a live server (canWrite is false only in a
  // static export, which has no server to read files from). The viewed file is the address's #file= fragment, read from
  // the address bar, because inside the routes the location is the page beneath the task.
  const addressBarLocation = useAddressBarLocation();
  const navigate = useNavigate();
  const questionSection = useRef<HTMLDivElement>(null);
  const questionHash = active && /^#q[1-9]\d*$/.test(addressBarLocation.hash) ? addressBarLocation.hash : "";
  const fromFeedback = active && new URLSearchParams(addressBarLocation.search).get("needsFeedback") === "true";
  useEffect(() => {
    const target = questionHash || (fromFeedback ? "[data-open-question]" : "");
    const question = target && questionSection.current?.querySelector<HTMLElement>(target);
    if (question) {
      question.focus({ preventScroll: true });
      question.scrollIntoView?.({ block: "nearest" });
    }
  }, [task?.id, questionHash, fromFeedback]);
  const canOpenFiles = canWrite && !isCreateMode && mode === "preview";
  const viewedFile = active && canOpenFiles ? viewedFileOf(addressBarLocation) : null;
  const showTaskText = () => {
    const taskText = taskTextTarget(addressBarLocation);
    navigate(taskText.to, { state: taskText.state, replace: taskText.replace });
  };
  const modeRef = useRef(mode);
  const formBaselineRef = useRef<TaskDetailsFormState | null>(null);
  const formRevisionRef = useRef(task?.revision);
  const lastIncomingVersionRef = useRef<string | undefined>(undefined);
  const editSessionRef = useRef(0);
  const updateQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveInFlightRef = useRef(false);
  const [newVersionAvailable, setNewVersionAvailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingUpdates, setPendingUpdates] = useState({ identity: recordIdentity, count: 0 });
  const pendingOwner = `${recordIdentity}\0${editSessionRef.current}`;
  const hasPendingUpdates = pendingUpdates.identity === pendingOwner && pendingUpdates.count > 0;
  const activeDemotionRequest = useRef<{ identity: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [demoting, setDemoting] = useState(false);
  const [lifecycleMutating, setLifecycleMutating] = useState(false);
  const saveBlocked = isReadOnly || demoting || lifecycleMutating || newVersionAvailable || refreshing || hasPendingUpdates;
  const [error, setError] = useState<string | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(task?.title || "");

  // Editable fields (edit mode)
  const [description, setDescription] = useState(task?.description || "");
  const [plan, setPlan] = useState(task?.implementationPlan || "");
  const [notes, setNotes] = useState(task?.implementationNotes || "");
  const [displayComments, setDisplayComments] = useState<TaskComment[]>(task?.comments ?? []);
  const [commentBody, setCommentBody] = useState("");
  const [commentAuthor, setCommentAuthor] = useState("");
  const [commentError, setCommentError] = useState<string | null>(null);
  const commentField = useRef<HTMLTextAreaElement>(null);
  const [commentSaving, setCommentSaving] = useState(false);
  const [commentsChanged, setCommentsChanged] = useState(false);
  const [finalSummary, setFinalSummary] = useState(task?.finalSummary || "");
  const [criteria, setCriteria] = useState<AcceptanceCriterion[]>(task?.acceptanceCriteriaItems || []);
  const defaultDefinitionOfDone = useMemo(
    () => (definitionOfDoneDefaults ?? []).map((text, index) => ({ index: index + 1, text, checked: false })),
    [definitionOfDoneDefaults],
  );
  // Create mode starts with the configured defaultAssignee already in the field, as ordinary
  // removable chips, so emptying it says "unassigned" instead of "no opinion".
  const createModeAssignee = useMemo(
    () => (isCreateMode ? (defaultAssignee ?? []) : []),
    [isCreateMode, defaultAssignee],
  );
  const initialDefinitionOfDone = task?.definitionOfDoneItems ?? (isCreateMode ? defaultDefinitionOfDone : []);
  const [definitionOfDone, setDefinitionOfDone] = useState<AcceptanceCriterion[]>(initialDefinitionOfDone);
  // Sidebar metadata (inline edit)
  const [status, setStatus] = useState(isDraftMode ? "Draft" : (task?.status || (availableStatuses?.[0] || "To Do")));
  const [assignee, setAssignee] = useState<string[]>(task?.assignee || createModeAssignee);
  const [labels, setLabels] = useState<string[]>(task?.labels || []);
  const [priority, setPriority] = useState<string>(task?.priority || "");
  const [taskType, setTaskType] = useState<string>(task?.type || "");
  const [typeUpdateError, setTypeUpdateError] = useState<string | null>(null);
  const [isTypeUpdating, setIsTypeUpdating] = useState(false);
  const typeUpdateInFlightRef = useRef(false);
  const [dependencies, setDependencies] = useState<string[]>(task?.dependencies || []);
  const [references, setReferences] = useState<string[]>(task?.references || []);
  const [decisions, setDecisions] = useState<string[]>(task?.decisions || []);
  const [modifiedFiles, setModifiedFiles] = useState<string[]>(task?.modifiedFiles || []);
  const [milestone, setMilestone] = useState<string>(task?.milestone || "");
  const [dueDate, setDueDate] = useState<string>(task?.dueDate || "");
  const dependencyGraph = taskDependencyGraph(task);
  // Hierarchy is derived from the shared corpus rather than the task payload: the single-task
  // API does not carry parent/subtask fields, while the list the page already receives does.
  // The task page has no filters, so its Subtasks tree lists every subtask in that list.
  const nesting = useMemo(() => createUnfilteredNesting(availableTasks), [availableTasks]);
  const parentTask = task ? nesting.all.parentOf(task) : null;
  const subtaskProgress = task ? summarizeSubtaskProgress(nesting.all.subtasksOf(task), availableStatuses) : null;
  // The subtask levels opened here. Their paths start with the task's ID, so each task keeps its own.
  const subtaskLevels = useSubtaskLevels();

  const resetForm = useCallback((next: TaskDetailsFormState, revision?: string) => {
    setTitle(next.title);
    setDescription(next.description);
    setPlan(next.plan);
    setNotes(next.notes);
    setDisplayComments(next.displayComments);
    setCommentError(null);
    setCommentsChanged(false);
    setFinalSummary(next.finalSummary);
    setCriteria(next.criteria);
    setDefinitionOfDone(next.definitionOfDone);
    setStatus(next.status);
    setAssignee(next.assignee);
    setLabels(next.labels);
    setPriority(next.priority);
    setTaskType(next.taskType);
    setDependencies(next.dependencies);
    setReferences(next.references);
    setDecisions(next.decisions);
    setModifiedFiles(next.modifiedFiles);
    setMilestone(next.milestone);
    setDueDate(next.dueDate);
    formBaselineRef.current = next;
    formRevisionRef.current = revision;
    setNewVersionAvailable(false);
    setError(null);
  }, []);

  const persistTaskUpdates = async (updates: TaskUpdatePayload): Promise<BrowserTaskDetail> => {
    if (!task) throw new Error("No task is open for editing.");
    const identity = recordIdentityRef.current;
    const session = editSessionRef.current;
    const owner = `${identity}\0${session}`;
    setPendingUpdates(current => ({ identity: owner, count: current.identity === owner ? current.count + 1 : 1 }));
    // Read the revision only after earlier writes have acknowledged their version.
    const result = updateQueueRef.current.then(async () => {
      if (recordIdentityRef.current !== identity || editSessionRef.current !== session) {
        throw new Error("The task editing session ended before this change could be saved.");
      }
      const request = { ...updates, expectedRevision: formRevisionRef.current };
      let updated: BrowserTaskDetail;
      try {
        updated = await apiClient.updateTask(task.id, request);
      } catch (error) {
        if (recordIdentityRef.current !== identity || editSessionRef.current !== session) throw error;
        if (isCompletionConflict(error)) {
          if (!window.confirm(t("taskDetails.confirmIncomplete"))) throw new DOMException("", "AbortError");
          updated = await apiClient.updateTask(task.id, { ...request, force: true });
        } else {
          if (!(error instanceof ApiError) || error.status !== 409) throw error;
          const { data } = error;
          if (!data || typeof data !== "object" || !("code" in data) || data.code !== "TASK_ASSIGNED") throw error;
          if (!("revision" in data) || typeof data.revision !== "string") throw error;
          if (!window.confirm(error.message)) throw new DOMException("", "AbortError");
          updated = await apiClient.updateTask(task.id, { ...request, takeOver: data.revision });
        }
      }
      if (recordIdentityRef.current === identity && editSessionRef.current === session) {
        if (updated.linkChanges) onDependencyCleanup?.(task.id, updated.linkChanges);
        formRevisionRef.current = updated.revision;
        formBaselineRef.current = buildTaskDetailsFormState({
          task: updated, isCreateMode: false, isDraftMode, availableStatuses,
          defaultDefinitionOfDone, createModeAssignee,
        });
        onTaskUpdated?.(updated);
      }
      return updated;
    });
    updateQueueRef.current = result.then(() => {}, () => {});
    try {
      return await result;
    } catch (error) {
      if (recordIdentityRef.current === identity && editSessionRef.current === session && isRecordChangedError(error)) setNewVersionAvailable(true);
      throw error;
    } finally {
      setPendingUpdates(current => current.identity === owner ? { identity: owner, count: current.count - 1 } : current);
    }
  };

  const handleToggleMarkdownCheckbox = (field: TaskMarkdownCheckboxField, index: number, checked: boolean) => {
    if (!task || demoting || isReadOnly || !canEditPreview || refreshing || newVersionAvailable) return;
    const identity = recordIdentityRef.current;
    const session = editSessionRef.current;
    const owner = `${identity}\0${session}`;
    setPendingUpdates(current => ({ identity: owner, count: current.identity === owner ? current.count + 1 : 1 }));
    const result = updateQueueRef.current.then(async () => {
      if (recordIdentityRef.current !== identity || editSessionRef.current !== session) {
        throw new Error("The task editing session ended before this change could be saved.");
      }
      const updated = await apiClient.toggleTaskCheckbox(task.id, {
        field,
        index,
        checked,
        expectedRevision: formRevisionRef.current,
      });
      if (recordIdentityRef.current === identity && editSessionRef.current === session) {
        formRevisionRef.current = updated.revision;
        formBaselineRef.current = buildTaskDetailsFormState({
          task: updated, isCreateMode: false, isDraftMode, availableStatuses,
          defaultDefinitionOfDone, createModeAssignee,
        });
        if (modeRef.current !== "edit") {
          if (field === "description") setDescription(updated.description ?? "");
          else if (field === "implementationPlan") setPlan(updated.implementationPlan ?? "");
          else if (field === "implementationNotes") setNotes(updated.implementationNotes ?? "");
          else setFinalSummary(updated.finalSummary ?? "");
        }
        onTaskUpdated?.(updated);
      }
      return updated;
    });
    updateQueueRef.current = result.then(() => {}, () => {});
    result
      .then(async () => {
        if (onSaved) await onSaved();
      })
      .catch((error) => {
        if (recordIdentityRef.current !== identity || editSessionRef.current !== session) return;
        if (isRecordChangedError(error)) setNewVersionAvailable(true);
        else setError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        setPendingUpdates(current => current.identity === owner ? { identity: owner, count: current.count - 1 } : current);
      });
  };

  const toggleMarkdownFor = (field: TaskMarkdownCheckboxField) =>
    canEditPreview && !isEditing && !demoting && !isReadOnly
      ? (index: number, checked: boolean) => handleToggleMarkdownCheckbox(field, index, checked)
      : undefined;

  const baseline = formBaselineRef.current;

  const isDirty = useMemo(() => {
    if (!baseline) return false;
    return (
      title !== baseline.title ||
      description !== baseline.description ||
      plan !== baseline.plan ||
      notes !== baseline.notes ||
      finalSummary !== baseline.finalSummary ||
      dueDate !== baseline.dueDate ||
      JSON.stringify(criteria) !== JSON.stringify(baseline.criteria) ||
      JSON.stringify(definitionOfDone) !== JSON.stringify(baseline.definitionOfDone)
    );
  }, [title, description, plan, notes, finalSummary, dueDate, criteria, definitionOfDone, baseline]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(
    () => () => {
      activeDemotionRequest.current = null;
      editSessionRef.current += 1;
    },
    [],
  );

  useEffect(() => {
    editSessionRef.current += 1;
    activeDemotionRequest.current = null;
    saveInFlightRef.current = false;
    setSaving(false);
    setDemoting(false);
    setRefreshing(false);
    setNewVersionAvailable(false);
  }, [recordIdentity]);

  // The task page's keys, which act only while focus is in the page: E starts editing, Cmd/Ctrl+S saves, and Escape
  // cancels the edit (outside edit mode the page layout closes the page on Escape). They run before the controls of the
  // page see the key, so Escape in an open list closes the list first.
  const handlePageKeyDownCapture = (e: React.KeyboardEvent) => {
    if (isReadOnly) return;
    if (mode === "edit" && e.key === "Escape" && !isExpandedCombobox(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      handleCancelEdit();
      return;
    }
    if (mode === "edit" && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      e.stopPropagation();
      void handleSave();
      return;
    }
    // While a file is open the page has no Edit button, so E does not edit either.
    if (mode !== "preview" || viewedFile || hasPendingUpdates || refreshing || isEditableKeyboardTarget(e.target)) {
      return;
    }
    if (e.key.toLowerCase() === "e" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      setMode("edit");
    }
  };

  useEffect(() => {
    if (isCreateMode || mode !== "edit" || saving || hasPendingUpdates) return;
    const incoming = task?.revision;
    if (lastIncomingVersionRef.current === incoming) return;
    lastIncomingVersionRef.current = incoming;
    if (incoming !== formRevisionRef.current) setNewVersionAvailable(true);
  }, [task, mode, isCreateMode, saving, hasPendingUpdates]);

  // The first record sets the form up. Every later one is the same task read again, by a live update or after a write
  // of this view, which the form follows; while creating, it is the empty form with refreshed defaults. App gives every
  // task its own TaskDetails, so the task never changes here.
  useEffect(() => {
    const nextFormState = buildTaskDetailsFormState({
      task,
      isCreateMode,
      isDraftMode,
      availableStatuses,
      defaultDefinitionOfDone,
      createModeAssignee,
    });
    const previousFormState = formBaselineRef.current;
    if (!isCreateMode && previousFormState && modeRef.current === "edit") return;

    if (previousFormState) {
      setTitle((current) => preserveDirtyRefreshValue(current, previousFormState.title, nextFormState.title));
      setDescription((current) =>
        preserveDirtyRefreshValue(current, previousFormState.description, nextFormState.description),
      );
      setPlan((current) => preserveDirtyRefreshValue(current, previousFormState.plan, nextFormState.plan));
      setNotes((current) => preserveDirtyRefreshValue(current, previousFormState.notes, nextFormState.notes));
      setDisplayComments(nextFormState.displayComments);
      setCommentsChanged(false);
      setFinalSummary((current) =>
        preserveDirtyRefreshValue(current, previousFormState.finalSummary, nextFormState.finalSummary),
      );
      setCriteria((current) =>
        preserveDirtyRefreshValue(current, previousFormState.criteria, nextFormState.criteria, areJsonEqual),
      );
      setDefinitionOfDone((current) =>
        preserveDirtyRefreshValue(
          current,
          previousFormState.definitionOfDone,
          nextFormState.definitionOfDone,
          areJsonEqual,
        ),
      );
      setStatus((current) => preserveDirtyRefreshValue(current, previousFormState.status, nextFormState.status));
      setAssignee((current) =>
        preserveDirtyRefreshValue(current, previousFormState.assignee, nextFormState.assignee, areJsonEqual),
      );
      setLabels((current) =>
        preserveDirtyRefreshValue(current, previousFormState.labels, nextFormState.labels, areJsonEqual),
      );
      setPriority((current) => preserveDirtyRefreshValue(current, previousFormState.priority, nextFormState.priority));
      setTaskType((current) => preserveDirtyRefreshValue(current, previousFormState.taskType, nextFormState.taskType));
      setDependencies((current) =>
        preserveDirtyRefreshValue(current, previousFormState.dependencies, nextFormState.dependencies, areJsonEqual),
      );
      setReferences((current) =>
        preserveDirtyRefreshValue(current, previousFormState.references, nextFormState.references, areJsonEqual),
      );
      setDecisions((current) =>
        preserveDirtyRefreshValue(current, previousFormState.decisions, nextFormState.decisions, areJsonEqual),
      );
      setModifiedFiles((current) =>
        preserveDirtyRefreshValue(
          current,
          previousFormState.modifiedFiles,
          nextFormState.modifiedFiles,
          areJsonEqual,
        ),
      );
      setMilestone((current) =>
        preserveDirtyRefreshValue(current, previousFormState.milestone, nextFormState.milestone),
      );
      setDueDate((current) => preserveDirtyRefreshValue(current, previousFormState.dueDate, nextFormState.dueDate));
      formBaselineRef.current = nextFormState;
      formRevisionRef.current = task?.revision;
      setNewVersionAvailable(false);
      setError(null);
      return;
    }

    resetForm(nextFormState, task?.revision);
    lastIncomingVersionRef.current = task?.revision;
    setCommentBody("");
    setCommentAuthor("");
    setMode(isCreateMode ? "edit" : "preview");
  }, [task, isCreateMode, isDraftMode, availableStatuses, defaultDefinitionOfDone, createModeAssignee]);

  const refreshAfterCommentChange = useCallback(() => {
    if (!commentsChanged) return;
    setCommentsChanged(false);
    if (onSaved) void onSaved();
  }, [commentsChanged, onSaved]);

  const comment = { body: commentBody.trim(), author: commentAuthor.trim() };
  const hasCommentDraft = Boolean(comment.body || comment.author);
  const commentUpdate = {
    commentsAppend: [comment.body],
    ...(comment.author && { author: comment.author }),
  };

  const showCommentError = (message: string) => {
    setCommentError(message);
    requestAnimationFrame(() => {
      commentField.current?.focus();
      commentField.current?.scrollIntoView?.({ block: "center" });
    });
  };

  const validateComment = () => {
    const problem = commentInputError(comment);
    if (problem) showCommentError(problem);
    return !problem;
  };

  useEffect(() => {
    if (!hasCommentDraft) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [hasCommentDraft]);
  // Nothing is persisted while creating, so any entered field is unsaved work.
  const hasCreateModeEntries =
    isCreateMode &&
    ((baseline !== null && status !== baseline.status) ||
      taskType.trim() !== "" ||
      priority.trim() !== "" ||
      milestone.trim() !== "" ||
      // The prefilled default is not the user's work, but removing or replacing it is.
      !areJsonEqual(assignee, createModeAssignee) ||
      labels.length > 0 ||
      dependencies.length > 0 ||
      references.length > 0 ||
      decisions.length > 0 ||
      modifiedFiles.length > 0);
  const hasUnsavedEdits =
    hasCommentDraft || (mode === "edit" && (isDirty || hasCreateModeEntries));

  const leaveWithUnsavedEditsMessage = t("taskDetails.discardUnsavedLeave");
  // Every way out of this task asks this before it leaves unsaved edits behind: closing it, a subtask row, and any
  // link in the window (the guard below).
  const mayLeaveEdits = useCallback(() => {
    // Add and Enter fields keep their text locally until it becomes part of the task.
    const pending = contentRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-pending-entry]");
    const hasPendingText = pending && Array.from(pending).some(field => field.value.trim() !== "");
    if (!hasUnsavedEdits && !hasPendingText) return true;
    return window.confirm(leaveWithUnsavedEditsMessage);
  }, [hasUnsavedEdits, leaveWithUnsavedEditsMessage]);

  // A click on a subtask row outside its title link opens that subtask.
  const openTask = useOpenTask();
  const openRelatedTask = (relatedTask: Task) => {
    if (mayLeaveEdits()) openTask(relatedTask, contentRef.current?.scrollTop);
  };

  useLinkExitGuard(mayLeaveEdits, contentRef);

  // The close button: back to where the task was opened from, after the same question.
  const closeTask = () => {
    if (demoting || commentSaving || saveInFlightRef.current || !mayLeaveEdits()) return;
    editSessionRef.current += 1;
    refreshAfterCommentChange();
    onClose();
  };

  const handleCancelEdit = () => {
    if (isCreateMode) return closeTask();
    if (demoting || commentSaving || saveInFlightRef.current) return;
    if (hasUnsavedEdits) {
      const confirmDiscard = window.confirm(t("taskDetails.discardUnsaved"));
      if (!confirmDiscard) return;
    }
    editSessionRef.current += 1;
    setRefreshing(false);
    saveInFlightRef.current = false;
    setSaving(false);
    // Props may still precede an acknowledged own write. Cancel discards local edits,
    // while retaining that saved baseline unless a newer incoming version was reported.
    const next = newVersionAvailable || !formBaselineRef.current
      ? buildTaskDetailsFormState({ task, isCreateMode, isDraftMode, availableStatuses,
        defaultDefinitionOfDone, createModeAssignee })
      : formBaselineRef.current;
    resetForm(next, newVersionAvailable ? task?.revision : formRevisionRef.current);
    lastIncomingVersionRef.current = task?.revision;
    setCommentBody("");
    setCommentAuthor("");
    modeRef.current = "preview";
    setMode("preview");
    refreshAfterCommentChange();
  };

  const normalizeChecklistItems = (items: AcceptanceCriterion[]): AcceptanceCriterion[] => {
    return items
      .map((item) => ({ ...item, text: item.text.trim() }))
      .filter((item) => item.text.length > 0);
  };

  const buildDefinitionOfDoneCreatePayload = (): TaskUpdatePayload => {
    const cleanedCurrent = normalizeChecklistItems(definitionOfDone);
    const defaults = (definitionOfDoneDefaults ?? []).map((item) => item.trim()).filter((item) => item.length > 0);
    const defaultItems = defaults.map((text, index) => ({ index: index + 1, text, checked: false }));
    const defaultsMatch =
      cleanedCurrent.length >= defaultItems.length &&
      defaultItems.every(
        (item, index) =>
          cleanedCurrent[index]?.text === item.text && cleanedCurrent[index]?.checked === false,
      );

    const disableDefaults = !defaultsMatch;
    const definitionOfDoneAdd = disableDefaults
      ? cleanedCurrent.map((item) => item.text)
      : cleanedCurrent.slice(defaultItems.length).map((item) => item.text);

    const payload: TaskUpdatePayload = {};
    if (definitionOfDoneAdd.length > 0) {
      payload.definitionOfDoneAdd = definitionOfDoneAdd;
    }
    if (disableDefaults) {
      payload.disableDefinitionOfDoneDefaults = true;
    }
    return payload;
  };

  const buildDefinitionOfDoneEditPayload = (): TaskUpdatePayload => {
    const original = formBaselineRef.current?.definitionOfDone ?? [];
    const cleanedCurrent = normalizeChecklistItems(definitionOfDone);
    const originalByIndex = new Map(original.map((item) => [item.index, item]));
    const currentByIndex = new Map(cleanedCurrent.map((item) => [item.index, item]));
    const removals = new Set<number>();
    const additions: string[] = [];
    const checks: number[] = [];
    const unchecks: number[] = [];

    let nextIndex = original.reduce((max, item) => Math.max(max, item.index), 0);

    for (const item of cleanedCurrent) {
      const originalItem = originalByIndex.get(item.index);
      if (!originalItem) {
        additions.push(item.text);
        nextIndex += 1;
        if (item.checked) {
          checks.push(nextIndex);
        }
        continue;
      }
      if (originalItem.text !== item.text) {
        removals.add(item.index);
        additions.push(item.text);
        nextIndex += 1;
        if (item.checked) {
          checks.push(nextIndex);
        }
        continue;
      }
      if (originalItem.checked !== item.checked) {
        if (item.checked) {
          checks.push(item.index);
        } else {
          unchecks.push(item.index);
        }
      }
    }

    for (const originalItem of original) {
      if (!currentByIndex.has(originalItem.index)) {
        removals.add(originalItem.index);
      }
    }

    const payload: TaskUpdatePayload = {};
    if (additions.length > 0) {
      payload.definitionOfDoneAdd = additions;
    }
    if (removals.size > 0) {
      payload.definitionOfDoneRemove = Array.from(removals);
    }
    if (checks.length > 0) {
      payload.definitionOfDoneCheck = checks;
    }
    if (unchecks.length > 0) {
      payload.definitionOfDoneUncheck = unchecks;
    }
    return payload;
  };

  const handleRefreshTask = async () => {
    if (!task || refreshing) return;
    const identity = recordIdentityRef.current;
    const session = editSessionRef.current;
    const isCurrent = () => recordIdentityRef.current === identity && editSessionRef.current === session;
    const incomingAtStart = lastIncomingVersionRef.current;
    const wasEditing = modeRef.current === "edit";
    setRefreshing(true);
    setError(null);
    try {
      const latest = await apiClient.fetchTask(task.id);
      if (!isCurrent()) return;
      const next = buildTaskDetailsFormState({
        task: latest, isCreateMode: false, isDraftMode, availableStatuses,
        defaultDefinitionOfDone, createModeAssignee,
      });
      if (lastIncomingVersionRef.current !== incomingAtStart && lastIncomingVersionRef.current !== latest.revision) {
        setNewVersionAvailable(true);
        return;
      }
      resetForm(next, latest.revision);
      if (wasEditing) {
        modeRef.current = "edit";
        setMode("edit");
      }
      if (onSaved) await onSaved();
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (isCurrent()) setRefreshing(false);
    }
  };

  const handleSave = async () => {
    if (saveBlocked || commentSaving || saveInFlightRef.current) return;
    if (hasCommentDraft && !validateComment()) return;
    // Nothing was edited: leave edit mode without a request, because the file already holds every field. Properties
    // and comments changed in edit mode were written when they changed.
    if (!isCreateMode && !isDirty && !hasCommentDraft) {
      modeRef.current = "preview";
      setMode("preview");
      refreshAfterCommentChange();
      return;
    }
    const identity = recordIdentityRef.current;
    const session = editSessionRef.current;
    const isCurrent = () => recordIdentityRef.current === identity && editSessionRef.current === session;
    saveInFlightRef.current = true;
    setSaving(true);
    setError(null);

    // Validation for create mode
    if (isCreateMode && !title.trim()) {
      setError(t("taskDetails.titleRequired"));
      setSaving(false);
      saveInFlightRef.current = false;
      return;
    }

    try {
      const taskData: TaskUpdatePayload = {
        title: title.trim(),
        description,
        implementationPlan: plan,
        implementationNotes: notes,
        finalSummary,
        acceptanceCriteriaItems: criteria,
        status,
        // Create starts with the configured defaultAssignee in the field, so what the field
        // holds is what the user meant: empty is an explicit "unassigned". Only a project
        // without a default has nothing to remove, so there a blank field still omits the
        // field. On edit an explicit empty list clears the assignees.
        ...(isCreateMode && assignee.length === 0 && createModeAssignee.length === 0 ? {} : { assignee }),
        labels,
        priority: priority === "" ? undefined : priority,
        dependencies,
        milestone: milestone.trim().length > 0 ? milestone.trim() : undefined,
        dueDate: dueDate.trim().length > 0 ? dueDate.trim() : isCreateMode ? undefined : null,
      };

      // Like type, project is only sent from the create form. On edit the sidebar select
      // persists immediately through handleInlineMetaUpdate, so including it here would
      // re-send a value the form never showed -- clearing a stale project when none are
      // configured, or failing the whole save when the stored value is no longer valid.
      if (isCreateMode) {
        taskData.type = taskType;
        if (decisions.length > 0) taskData.decisions = decisions;
        if (references.length > 0) taskData.references = references;
        if (modifiedFiles.length > 0) taskData.modifiedFiles = modifiedFiles;
      }

      if (isCreateMode && onSubmit) {
        const checklists = { acceptanceCriteriaItems: criteria, definitionOfDoneItems: definitionOfDone };
        if (!isDraftMode && needsCompletionOverride(checklists, status, availableStatuses)) {
          if (!window.confirm(t("taskDetails.confirmIncomplete"))) return;
          taskData.force = true;
        }
        Object.assign(taskData, buildDefinitionOfDoneCreatePayload());
        // Create new task
        await onSubmit({ ...taskData, dueDate: taskData.dueDate ?? undefined } as Partial<Task>);
        if (isCurrent()) onClose();
      } else if (task) {
        Object.assign(taskData, buildDefinitionOfDoneEditPayload());
        // The sidebar saves its own changes. Sending these displayed fields again
        // could replace an assignment or reopen a task while editing the body.
        delete taskData.status;
        delete taskData.labels;
        delete taskData.assignee;
        delete taskData.dependencies;
        delete taskData.priority;
        delete taskData.milestone;
        // Send the pending comment and edited fields in a single revision-checked write.
        const updated = await persistTaskUpdates({
          ...(isDirty && taskData),
          ...(hasCommentDraft && commentUpdate),
        });
        if (!isCurrent()) return;
        setCommentBody("");
        setCommentAuthor("");
        resetForm(buildTaskDetailsFormState({
          task: updated, isCreateMode: false, isDraftMode, availableStatuses,
          defaultDefinitionOfDone, createModeAssignee,
        }), updated.revision);
        modeRef.current = "preview";
        setMode("preview");
        if (onSaved) await onSaved();
        setCommentsChanged(false);
      }
    } catch (err) {
      if (!isCurrent()) return;
      if (isRecordChangedError(err)) {
        setNewVersionAvailable(true);
        return;
      }
      // Extract and display the error message from API response
      let errorMessage = 'Failed to save task';

      if (err instanceof Error) {
        errorMessage = err.message;
      } else if (typeof err === 'object' && err !== null && 'error' in err) {
        errorMessage = String((err as any).error);
      } else if (typeof err === 'string') {
        errorMessage = err;
      }

      if (hasCommentDraft) showCommentError(errorMessage);
      else setError(errorMessage);
    } finally {
      if (isCurrent()) {
        saveInFlightRef.current = false;
        setSaving(false);
      }
    }
  };

  const handleToggleCriterion = async (index: number, checked: boolean) => {
    if (demoting) return;
    if (!task) return; // Can't toggle in create mode
    if (isReadOnly) return; // Can't toggle on a read-only task
    // Optimistic update
    const next = (criteria || []).map((c) => (c.index === index ? { ...c, checked } : c));
    setCriteria(next);
    try {
      await persistTaskUpdates({ acceptanceCriteriaItems: next });
      if (onSaved) await onSaved();
    } catch (err) {
      // rollback
      setCriteria(criteria);
      console.error("Failed to update criterion", err);
    }
  };

  const handleToggleDefinitionOfDone = async (index: number, checked: boolean) => {
    if (demoting) return;
    if (!task) return; // Can't toggle in create mode
    if (isReadOnly) return; // Can't toggle on a read-only task
    const next = (definitionOfDone || []).map((c) => (c.index === index ? { ...c, checked } : c));
    setDefinitionOfDone(next);
    try {
      const updates: TaskUpdatePayload = checked
        ? { definitionOfDoneCheck: [index] }
        : { definitionOfDoneUncheck: [index] };
      await persistTaskUpdates(updates);
      if (onSaved) await onSaved();
    } catch (err) {
      setDefinitionOfDone(definitionOfDone);
      console.error("Failed to update Definition of Done item", err);
    }
  };

  const handleInlineMetaUpdate = async (updates: TaskPropertyUpdate) => {
    if (demoting) return;
    // Don't allow updates on a read-only task
    if (isReadOnly) return;

    setError(null);

    // Optimistic UI
    if (updates.status !== undefined) setStatus(String(updates.status));
    if (updates.assignee !== undefined) setAssignee(updates.assignee as string[]);
    if (updates.labels !== undefined) setLabels(updates.labels as string[]);
    if (updates.priority !== undefined) setPriority(String(updates.priority));
    if (updates.type !== undefined) setTaskType(String(updates.type));
    if (updates.dependencies !== undefined) setDependencies(updates.dependencies as string[]);
    if (updates.references !== undefined) setReferences(updates.references as string[]);
    if (updates.decisions !== undefined) setDecisions(updates.decisions as string[]);
    if (updates.modifiedFiles !== undefined) setModifiedFiles(updates.modifiedFiles as string[]);
    if (updates.milestone !== undefined) setMilestone((updates.milestone ?? "") as string);

    // Only update server if editing existing task
    if (task) {
      try {
        await persistTaskUpdates(updates);
        if (onSaved) await onSaved();
      } catch (err) {
        if (updates.status !== undefined) setStatus(formBaselineRef.current?.status ?? task.status);
        if (updates.assignee !== undefined) setAssignee(formBaselineRef.current?.assignee ?? task.assignee);
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Failed to update task metadata", err);
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleTaskTypeChange = async (nextType: string) => {
    if (demoting) return;
    if (isReadOnly) return;
    if (!task) {
      setTaskType(nextType);
      setTypeUpdateError(null);
      return;
    }
    if (typeUpdateInFlightRef.current) return;

    const previousType = taskType;
    typeUpdateInFlightRef.current = true;
    setIsTypeUpdating(true);
    setTypeUpdateError(null);
    setTaskType(nextType);

    try {
      const updatedTask = await persistTaskUpdates({ type: nextType });
      setTaskType(updatedTask.type ?? "");
      if (onSaved) {
        try {
          await onSaved();
        } catch (refreshError) {
          console.error("Task type was saved, but refreshing task data failed", refreshError);
        }
      }
    } catch (updateError) {
      setTaskType(previousType);
      setTypeUpdateError(updateError instanceof Error ? updateError.message : String(updateError));
    } finally {
      typeUpdateInFlightRef.current = false;
      setIsTypeUpdating(false);
    }
  };

  const handleAddComment = async () => {
    if (!task || saveBlocked || commentSaving || saveInFlightRef.current || !validateComment()) return;
    setCommentSaving(true);
    setCommentError(null);
    try {
      const updatedTask = await persistTaskUpdates(commentUpdate);
      setDisplayComments(updatedTask.comments ?? []);
      setCommentsChanged(true);
      setCommentBody("");
      setCommentAuthor("");
    } catch (err) {
      showCommentError(err instanceof Error ? err.message : String(err));
    } finally {
      setCommentSaving(false);
    }
  };

  // labels handled via ChipInput; no textarea parsing

	const handleDemote = async () => {
		if (!task || !canDemote || activeDemotionRequest.current !== null) return;
		if (!mayLeaveEdits() || !window.confirm(t("taskDetails.confirmDemote", { title: task.title }))) return;

		const request = { identity: recordIdentity };
		activeDemotionRequest.current = request;
		const isCurrentRequest = () =>
			activeDemotionRequest.current === request && recordIdentityRef.current === request.identity;
		const finishWithRefreshWarning = async (message: string) => {
			window.dispatchEvent(new window.Event("drafts-updated"));
			try {
				if (onSaved) await onSaved();
			} catch (refreshError) {
				console.error("Task was demoted, but refreshing the Web UI failed", refreshError);
			}
			if (!isCurrentRequest()) return;
			try {
				window.alert(message);
			} catch {
				setError(message);
			}
			onClose();
		};
		setDemoting(true);
		setError(null);
		try {
			const report = await apiClient.demoteTask(task.id);
			if (!isCurrentRequest()) return;
			onDependencyCleanup?.(task.id, report);
			try {
				window.dispatchEvent(new window.Event("drafts-updated"));
				if (onSaved) await onSaved();
			} catch {
				await finishWithRefreshWarning(
					"The task was moved to drafts, but refreshing the view failed. Verify the draft before retrying.",
				);
				return;
			}
			if (!isCurrentRequest()) return;
			onClose();
		} catch (err) {
			if (!isCurrentRequest()) return;
			const demotionFailureState = readMovedFailureState(err, "demotionState");
			if (demotionFailureState) {
				const demotionFailureCause = readDemotionFailureCause(err);
				if (demotionFailureState === "partial") {
					await finishWithRefreshWarning("The demotion may have left both a task and a draft. Check both records before retrying.");
				} else if (demotionFailureCause === "cleanup") {
					await finishWithRefreshWarning("The task moved to drafts, but some dependent tasks may still reference its old ID. Check their links in the refreshed view.");
				} else if (demotionFailureCause === "commit") {
					await finishWithRefreshWarning("The task moved to drafts, but the Git commit failed. Check the draft before retrying.");
				} else {
					await finishWithRefreshWarning("The task moved to drafts, but a later step failed. Check the draft and its dependent tasks before retrying.");
				}
				return;
			}
			if (err instanceof NetworkError) {
				await finishWithRefreshWarning(
					"The demotion request may have succeeded, but its response was lost. Check the task and drafts views before retrying.",
				);
				return;
			}
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			if (isCurrentRequest()) {
				activeDemotionRequest.current = null;
				setDemoting(false);
			}
		}
	};

  const handleArchive = async () => {
    if (!capabilities?.canArchive || demoting || lifecycleMutating || !task || !onArchive) return;
    if (!mayLeaveEdits() || !window.confirm(t("taskDetails.confirmArchive", { title: task.title }))) return;
    setError(null);
    try {
      await onArchive();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestore = async () => {
    if (!capabilities?.canRestore || lifecycleMutating || !task) return;
    if (!window.confirm(t("recordArchive.confirmRestore", { title: task.title }))) return;
    setLifecycleMutating(true);
    setError(null);
    try {
      try {
        if (isOpenDraft) {
          await apiClient.restoreDraft(task.id);
        } else {
          await apiClient.restoreTask(task.id);
        }
      } catch (err) {
        if (!readMovedFailureState(err, "restoreState")) {
          setError(err instanceof Error ? err.message : String(err));
          return;
        }
        try {
          window.alert(t("recordArchive.commitFailedRestoreTask"));
        } catch {
          // Ignore blocked dialog after record moved on disk.
        }
      }
      await onSaved?.();
    } finally {
      setLifecycleMutating(false);
    }
  };

  const handleDelete = async () => {
    if (!capabilities?.canDelete || lifecycleMutating || !task) return;
    const confirmPrompt = isCompletedRecord
      ? t("taskDetails.confirmDeleteCompleted", { title: task.title })
      : t("recordArchive.confirmDelete", { title: task.title });
    if (!window.confirm(confirmPrompt)) return;
    setLifecycleMutating(true);
    setError(null);
    try {
      try {
        const report = isOpenDraft
          ? await apiClient.deleteDraft(task.id)
          : await apiClient.deleteTask(task.id, isCompletedRecord ? { force: true } : undefined);
        onDependencyCleanup?.(task.id, report);
      } catch (err) {
        if (!readMovedFailureState(err, "deleteState")) {
          setError(err instanceof Error ? err.message : String(err));
          return;
        }
        try {
          window.alert(t("recordArchive.commitFailedDeleteTask"));
        } catch {
          // Ignore blocked dialog after record was deleted on disk.
        }
      }
      await onSaved?.();
      onClose();
    } finally {
      setLifecycleMutating(false);
    }
  };

  const canDemote = mode === "preview" && Boolean(capabilities?.canDemote);
  const canArchive = mode === "preview" && Boolean(onArchive && capabilities?.canArchive);
  const canRestore = mode === "preview" && Boolean(capabilities?.canRestore);
  const canDelete = mode === "preview" && Boolean(capabilities?.canDelete);
  const isEditing = mode === "edit";
  const hasOpenQuestions = task && needsFeedback(task);
  // Properties are controls while the task can be changed and plain values otherwise.
  const canChangeProperties = isCreateMode ? canWrite : Boolean(capabilities?.canChangeProperties);

  const editActions = (
    <>
      <Button variant="secondary" onClick={handleCancelEdit} disabled={demoting || saving || commentSaving}>
        {t("common.cancel")}
      </Button>
      <Button
        variant="primary"
        loading={saving}
        disabled={saveBlocked || (isCreateMode && !title.trim())}
        onClick={() => void handleSave()}
      >
        {saving ? t("common.savingEllipsis") : isCreateMode ? t("common.create") : t("common.save")}
      </Button>
    </>
  );

  // The title field has the heading's type. On the page its border and padding (1px and 7px, 8px in all) sit outside the
  // heading's box, in the negative margins, so the title stays where it was and nothing below it moves when Edit turns
  // it into the field. 8px also fits the page's narrowest side gutter, so the field never sticks out of the page.
  const titleField = (
    <input
      ref={titleRef}
      type="text"
      aria-label={t("common.title")}
      value={title}
      onChange={(event) => setTitle(event.target.value)}
      placeholder={t("taskDetails.enterTitle")}
      required
      className="-mx-2 -my-[7px] w-[calc(100%+1rem)] rounded-control border border-line bg-surface px-[7px] py-1.5 text-2xl font-semibold leading-tight tracking-tight text-ink placeholder:font-normal placeholder:text-ink-3 focus-ring"
    />
  );

  const questionsBlock = task && !isOpenDraft && (!isReadOnly || Boolean(task.questions?.length)) ? (
    <div ref={questionSection} tabIndex={-1} className="min-w-0 focus-ring">
      <TaskQuestions
        task={task}
        canWrite={!isReadOnly}
        onPromoted={() => {
          void onSaved?.();
        }}
        dateFormat={propertyOptions.dateFormat}
        theme={theme}
        onSave={async (change) => {
          await persistTaskUpdates(change);
          try {
            await onSaved?.();
          } catch {
            setError("Your change was saved, but the task list could not be refreshed.");
          }
        }}
      />
    </div>
  ) : null;

  const sections = (
    <fieldset disabled={demoting} className="contents" aria-busy={demoting}>
      <TaskTextSection
        field="description"
        value={description}
        onChange={setDescription}
        isEditing={isEditing}
        onToggleCheckbox={toggleMarkdownFor("description")}
      />

      {hasOpenQuestions && questionsBlock}

      {subtaskProgress && task && (
        <TaskSection
          title={t("taskDetails.subtasks")}
          detail={
            <div className="flex items-center gap-2">
              <span className="flex h-1.5 w-16 overflow-hidden rounded-[3px] bg-line">
                <i
                  className="bg-accent-strong"
                  style={{ width: `${Math.round((subtaskProgress.completed / Math.max(1, subtaskProgress.total)) * 100)}%` }}
                />
              </span>
              <ProgressRing
                done={subtaskProgress.completed}
                total={subtaskProgress.total}
                label={describeSubtasks(subtaskProgress, t, tPlural)}
                title={describeSubtasks(subtaskProgress, t, tPlural)}
                density="list"
              />
            </div>
          }
        >
          <SubtaskTree
            parent={task}
            path={task.id}
            nesting={nesting}
            statuses={availableStatuses}
            levels={subtaskLevels}
            onOpenTask={openRelatedTask}
            variant="page"
          />
        </TaskSection>
      )}

      <TaskChecklistSection
        items={criteria}
        isEditing={isEditing}
        canToggle={canEditPreview}
        onChange={setCriteria}
        onToggle={handleToggleCriterion}
      />

      {!hasOpenQuestions && questionsBlock}

      {(isEditing || definitionOfDone.length > 0) && (
        <TaskChecklistSection
          definition
          items={definitionOfDone}
          isEditing={isEditing}
          canToggle={canEditPreview}
          disableToggle={isCreateMode}
          onChange={setDefinitionOfDone}
          onToggle={handleToggleDefinitionOfDone}
        />
      )}

      {dependencyGraph && dependencyGraph.nodes.length > 1 && (
        <TaskSection title={t("taskDetails.dependencyGraph")}>
          <DependencyGraphSection graph={dependencyGraph} />
        </TaskSection>
      )}

      <TaskTextSection
        field="implementationPlan"
        value={plan}
        onChange={setPlan}
        isEditing={isEditing}
        onToggleCheckbox={toggleMarkdownFor("implementationPlan")}
      />
      <TaskTextSection
        field="implementationNotes"
        value={notes}
        onChange={setNotes}
        isEditing={isEditing}
        onToggleCheckbox={toggleMarkdownFor("implementationNotes")}
      />

      {task && (
        <TaskComments
          comments={displayComments}
          dateFormat={propertyOptions.dateFormat}
          isEditing={isEditing}
          readOnly={isReadOnly}
          busy={saving || commentSaving}
          canSubmit={!saveBlocked && Boolean(comment.body)}
          commentSaving={commentSaving}
          author={commentAuthor}
          body={commentBody}
          error={commentError}
          fieldRef={commentField}
          onAuthorChange={(value) => { setCommentAuthor(value); setCommentError(null); }}
          onBodyChange={(value) => { setCommentBody(value); setCommentError(null); }}
          onAdd={handleAddComment}
        />
      )}

      <TaskTextSection
        field="finalSummary"
        value={finalSummary}
        onChange={setFinalSummary}
        isEditing={isEditing}
        onToggleCheckbox={toggleMarkdownFor("finalSummary")}
      />
    </fieldset>
  );

  const governingDecisionEvaluation = useMemo(() => {
    const taskDetail = task as Partial<TaskDetail> | undefined;
    if (
      task &&
      areJsonEqual(decisions, task.decisions ?? []) &&
      (taskDetail?.resolvedDecisions !== undefined || taskDetail?.decisionNotices !== undefined)
    ) {
      return {
        resolvedDecisions: taskDetail.resolvedDecisions ?? [],
        decisionNotices: taskDetail.decisionNotices ?? [],
      };
    }
    if (decisions.length === 0 || recordLinkIndices.decisions.size === 0) {
      return { resolvedDecisions: [] as LinkedDecisionSummary[], decisionNotices: [] as TaskDecisionNotice[] };
    }
    const syntheticTask: Task = task
      ? { ...task, decisions }
      : {
          id: "TASK-0",
          title: "",
          status: "To Do",
          assignee: [],
          createdDate: "",
          labels: [],
          dependencies: [],
          decisions,
        };
    return evaluateTaskGoverningDecisions(syntheticTask, [...recordLinkIndices.decisions.values()], []);
  }, [decisions, recordLinkIndices.decisions, task]);

  const moreActions: MenuAction[] = [
    ...(canDemote ? [{ label: t("taskDetails.demoteToDraft"), onSelect: () => void handleDemote() }] : []),
    ...(canArchive ? [{ label: t("common.archive"), onSelect: () => void handleArchive() }] : []),
  ];
  const pageActions = isEditing ? (
    editActions
  ) : canEditPreview ? (
    <Button
      variant="secondary"
      leadingIcon={<EditPencilIcon />}
      disabled={demoting || hasPendingUpdates || refreshing}
      onClick={() => setMode("edit")}
    >
      {t("common.edit")}
    </Button>
  ) : canRestore || canDelete ? (
    <ArchivedRecordActions
      canRestore={canRestore}
      canDelete={canDelete}
      disabled={lifecycleMutating}
      onRestore={() => void handleRestore()}
      onDelete={() => void handleDelete()}
    />
  ) : null;

  const notices = (
    <>
      {error && <p role="alert" className="text-sm text-blocked">{error}</p>}
      {governingDecisionEvaluation.decisionNotices.map((notice) => {
        const successorId = notice.activeSuccessorId ?? notice.supersededBy;
        const message =
          notice.status === "superseded"
            ? t("taskDetails.decisionSupersededWarning", { id: notice.decisionId })
            : notice.status === "rejected"
              ? t("taskDetails.decisionRejectedWarning", { id: notice.decisionId })
              : notice.status === "archived"
                ? t("taskDetails.decisionArchivedWarning", { id: notice.decisionId })
                : t("taskDetails.decisionMissingWarning", { id: notice.decisionId });
        return (
          <div
            key={`${notice.decisionId}:${notice.status}`}
            role="alert"
            className="flex flex-wrap items-center gap-2 rounded-control border border-you/30 bg-you-bg px-3 py-2 text-xs text-you"
          >
            <span>{message}</span>
            {notice.status === "superseded" && successorId && (
              <span className="inline-flex flex-wrap items-center gap-1.5 font-medium text-ink">
                <span>{t("taskDetails.decisionActiveSuccessor")}</span>
                <ReplacementDecisionLink id={successorId} />
                {notice.activeSuccessorTitle && <span>({notice.activeSuccessorTitle})</span>}
              </span>
            )}
          </div>
        );
      })}
      {demoting && <p role="status" className="text-sm text-ink-2">{t("taskDetails.movingToDrafts")}</p>}
      {newVersionAvailable && !isCreateMode && (
        <NewerVersionNotice
          message={t("taskDetails.newerVersion")}
          refreshing={refreshing}
          onRefresh={() => void handleRefreshTask()}
        />
      )}
      {/* One note for every task that cannot be changed; only the reason differs. */}
      {task && isReadOnlyRecord && (
        <p className="flex items-center gap-2 rounded-control bg-surface-2 px-3 py-[9px] text-sm text-ink-2">
          {task.branch && <BranchIcon className="size-4 shrink-0 text-ink-3" />}
          <span>
            {task.branch ? (
              <>
                {t("taskDetails.onBranchReadOnlyPrefix")}<b className="font-semibold text-ink">{task.branch}</b>{t("taskDetails.onBranchReadOnlySuffix")}
              </>
            ) : (
              t(isCompletedRecord ? "taskDetails.completedReadOnly" : "taskDetails.archivedReadOnly")
            )}
          </span>
        </p>
      )}
    </>
  );

  return (
    <TaskPageLayout
      isCreateMode={isCreateMode}
      presentation={presentation}
      onTogglePresentation={onTogglePresentation}
      sourceTaskId={sourceTaskId}
      taskId={task?.id ?? (isDraftMode ? t("taskDetails.createNewDraft") : t("taskDetails.createNewTask"))}
      label={task ? `${task.id}: ${title}` : undefined}
      contentRef={contentRef}
      initialFocusRef={isCreateMode ? titleRef : undefined}
      mayLeave={mayLeaveEdits}
      onClose={closeTask}
      closeDisabled={demoting || saving || commentSaving || lifecycleMutating}
      actions={pageActions}
      moreActions={canEditPreview ? moreActions : undefined}
      notices={notices}
      heading={
        isEditing || !task ? (
          titleField
        ) : (
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-ink wrap-anywhere">{title}</h1>
            {!isOpenDraft && (
              <OpenQuestionsMark
                task={task}
                onClick={() => {
                  const first = questionSection.current?.querySelector<HTMLElement>("[data-open-question]");
                  first?.focus({ preventScroll: true });
                  first?.scrollIntoView?.({ block: "nearest" });
                }}
              />
            )}
          </div>
        )
      }
      main={sections}
      properties={
        <TaskProperties
          {...propertyOptions}
          task={task}
          parentTask={parentTask}
          values={{ status, assignee, labels, priority, taskType, dependencies, milestone, dueDate }}
          availableStatuses={availableStatuses}
          availableTasks={availableTasks}
          presentation={presentation}
          canChangeProperties={canChangeProperties}
          isOpenDraft={isOpenDraft}
          isEditing={isEditing}
          demoting={demoting}
          onChange={handleInlineMetaUpdate}
          onDueDateChange={setDueDate}
          onTypeChange={handleTaskTypeChange}
          typeUpdateError={typeUpdateError}
          isTypeUpdating={isTypeUpdating}
        />
      }
      files={
        <TaskReferences
          task={task}
          references={references}
          modifiedFiles={modifiedFiles}
          decisions={decisions}
          resolved={governingDecisionEvaluation.resolvedDecisions}
          fileViewer={canOpenFiles ? { viewedFile } : undefined}
          onChange={canChangeProperties ? handleInlineMetaUpdate : undefined}
        />
      }
      onKeyDownCapture={handlePageKeyDownCapture}
      file={
        viewedFile
          ? { path: viewedFile, viewer: <TaskFileViewer path={viewedFile} onBack={showTaskText} />, onClose: showTaskText }
          : undefined
      }
    />
  );
}
