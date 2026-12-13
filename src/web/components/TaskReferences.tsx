import React, { useId, useMemo } from "react";
import { Link } from "react-router-dom";
import { normalizeDecisionReferenceInput } from "../../core/record-links";
import type { LinkedDecisionSummary, Task } from "../../types";
import { decisionIdKey } from "../../utils/decision-id";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { useI18n } from "../contexts/I18nContext";
import { useRecordLinkIndices } from "../contexts/TaskIdIndexContext";
import type { BrowserTaskDetail } from "../lib/api";
import { createRecordUrlPath } from "../utils/urlHelpers";
import { DecisionStatusMark } from "./DecisionStatus";
import TaskFileList from "./TaskFileList";
import { TaskPanel } from "./TaskPageLayout";

export default function TaskReferences({
  task, references, modifiedFiles, decisions, resolved, fileViewer, onChange,
}: {
  task?: Task | BrowserTaskDetail;
  references: string[];
  modifiedFiles: string[];
  decisions: string[];
  resolved: readonly LinkedDecisionSummary[];
  fileViewer?: { viewedFile: string | null };
  onChange?: (changes: Pick<Task, "references" | "modifiedFiles" | "decisions">) => void;
}) {
  // References use the same property controls when creating, editing or reading a writable task.
  // Only references can name architecture elements. Modified files always use the file viewer.
  const { t } = useI18n();
  const documentation = task?.documentation ?? [];
  function addDecision(rawValue: string) {
    const normalized = normalizeDecisionReferenceInput(rawValue);
    if (!normalized) return;
    const key = decisionIdKey(normalized) ?? normalized.toLowerCase();
    if (decisions.some((existing) => (decisionIdKey(existing) ?? existing.toLowerCase()) === key)) return;
    onChange?.({ decisions: [...decisions, normalized] });
  }

  return (
    <>
      {(onChange || references.length > 0) && (
        <TaskFileList
          title={t("taskDetails.references")}
          items={references}
          gromaReferences={task && "gromaReferences" in task ? task.gromaReferences : undefined}
          emptyText={onChange ? "" : t("taskDetails.noReferences")}
          entryName={t("taskDetails.entryReference")}
          onRemove={onChange ? (index) => onChange({ references: references.filter((_, i) => i !== index) }) : undefined}
          onAdd={onChange ? (value) => onChange({ references: [...references, value] }) : undefined}
          addPlaceholder={t("taskDetails.referencePlaceholder")}
          fileViewer={fileViewer}
        />
      )}
      {(onChange || modifiedFiles.length > 0) && (
        <TaskFileList
          title={t("taskDetails.modifiedFiles")}
          items={modifiedFiles}
          emptyText={onChange ? "" : t("taskDetails.noModifiedFiles")}
          entryName={t("taskDetails.entryModifiedFile")}
          onRemove={onChange ? (index) => onChange({ modifiedFiles: modifiedFiles.filter((_, i) => i !== index) }) : undefined}
          onAdd={onChange ? (value) => onChange({ modifiedFiles: [...modifiedFiles, value] }) : undefined}
          addPlaceholder={t("taskDetails.modifiedFilePlaceholder")}
          scrolls
          fileViewer={fileViewer}
        />
      )}
      {(onChange || decisions.length > 0) && (
        <TaskDecisionsPanel
          items={decisions}
          resolved={resolved}
          onRemove={
            onChange
              ? (index) => onChange({ decisions: decisions.filter((_, i) => i !== index) })
              : undefined
          }
          onAdd={onChange ? addDecision : undefined}
        />
      )}
      {documentation.length > 0 && (
        <TaskFileList title={t("taskDetails.documentation")} items={documentation} emptyText="" entryName={t("taskDetails.entryDocument")} />
      )}
    </>
  );
}

function TaskDecisionsPanel({
  items,
  resolved,
  onRemove,
  onAdd,
}: {
  items: string[];
  resolved: readonly LinkedDecisionSummary[];
  onRemove?: (index: number) => void;
  onAdd?: (value: string) => void;
}) {
  const { t } = useI18n();
  const { sections } = useBrowserAccess();
  const recordLinkIndices = useRecordLinkIndices();
  const inputId = useId();
  const resolvedByKey = useMemo(() => {
    const map = new Map<string, LinkedDecisionSummary>();
    for (const item of resolved) {
      const key = decisionIdKey(item.id);
      if (key) map.set(key, item);
    }
    return map;
  }, [resolved]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("decisionEntry") as HTMLInputElement;
    const raw = input.value.trim();
    if (!raw) return;
    onAdd?.(raw);
    input.value = "";
  };

  function renderDecision(item: string, index: number) {
    const key = decisionIdKey(item);
    const summary = key ? resolvedByKey.get(key) ?? recordLinkIndices.decisions.get(key) : undefined;
    const targetPath = createRecordUrlPath("/decisions", summary ?? { id: key ?? item, title: "" });
    return (
      <li
        key={`${index}-${item}`}
        className="group flex min-h-[30px] items-center gap-1 rounded-[7px] pr-0.5 pl-1.5 hover:bg-hover"
      >
        {sections.decisions ? (
          <Link
            to={targetPath}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[4px] py-[5px] text-[12px] text-ink-2 hover:text-ink hover:underline focus-ring"
          >
            {summary && <DecisionStatusMark status={summary.status} />}
            <span className="shrink-0 font-mono text-[11.5px] text-ink-3">{summary?.id ?? item}</span>
            {summary?.title && <span className="min-w-0 truncate">{summary.title}</span>}
          </Link>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 py-[5px] font-mono text-[11.5px] text-ink-2">
            {summary?.id ?? item}
          </span>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={t("taskDetails.removeEntryItem", { entry: t("taskDetails.entryDecision"), item })}
            title={t("taskDetails.removeEntry", { entry: t("taskDetails.entryDecision") })}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ink-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:bg-surface-2 hover:text-blocked focus-visible:opacity-100 focus-ring"
          >
            <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
              <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </li>
    );
  }

  return (
    <TaskPanel title={t("taskDetails.decisions")} count={items.length}>
      {items.length > 0 && (
        <ul role="list" className="-mx-1.5 flex flex-col gap-px">
          {items.map(renderDecision)}
        </ul>
      )}
      {onAdd && (
        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <label htmlFor={inputId} className="sr-only">
            {t("taskDetails.addEntry", { entry: t("taskDetails.entryDecision") })}
          </label>
          <input
            id={inputId}
            name="decisionEntry"
            data-pending-entry
            type="text"
            placeholder={t("taskDetails.decisionPlaceholder")}
            className="h-8 min-w-0 flex-1 rounded-control border border-line bg-surface px-2.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-3 focus-ring"
          />
          <button
            type="submit"
            className="h-8 shrink-0 rounded-control border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors duration-200 hover:bg-hover focus-ring"
          >
            {t("common.add")}
          </button>
        </form>
      )}
    </TaskPanel>
  );
}
