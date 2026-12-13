import { type RefObject, useId } from "react";
import type { AcceptanceCriterion, TaskComment } from "../../types";
import { useI18n } from "../contexts/I18nContext";
import { useTheme } from "../contexts/ThemeContext";
import AcceptanceCriteriaEditor from "./AcceptanceCriteriaEditor";
import { ProgressRing } from "./AcceptanceCriteriaProgress";
import MarkdownEditor from "./MarkdownEditor";
import MermaidMarkdown from "./MermaidMarkdown";
import StoredDate from "./StoredDate";
import { SECONDARY_BUTTON, TaskSection } from "./TaskPageLayout";

export function TaskChecklistSection({
  definition = false, items, isEditing, canToggle, disableToggle, onChange, onToggle,
}: {
  definition?: boolean;
  items: AcceptanceCriterion[];
  isEditing: boolean;
  canToggle: boolean;
  disableToggle?: boolean;
  onChange: (items: AcceptanceCriterion[]) => void;
  onToggle: (index: number, checked: boolean) => void;
}) {
  const { t } = useI18n();
  const checked = items.filter((item) => item.checked).length;
  const title = t(definition ? "taskDetails.definitionOfDone" : "taskDetails.acceptanceCriteria");
  return (
    <TaskSection
      title={title}
      detail={items.length > 0 && (
        <ProgressRing
          done={checked}
          total={items.length}
          label={t(definition ? "taskDetails.dodProgressLabel" : "taskDetails.acProgressLabel")}
          title={t(definition ? "taskDetails.dodProgressChecked" : "taskDetails.acProgressChecked", { checked, total: items.length })}
          density="list"
        />
      )}
    >
      {isEditing ? (
        <AcceptanceCriteriaEditor
          criteria={items}
          onChange={onChange}
          label={definition ? title : undefined}
          singleLine={definition ? false : undefined}
          preserveIndices={definition}
          disableToggle={disableToggle}
        />
      ) : (
        <Checklist
          items={items}
          emptyText={t(definition ? "taskDetails.noDefinitionOfDone" : "taskDetails.noAcceptanceCriteria")}
          canToggle={canToggle}
          onToggle={onToggle}
        />
      )}
    </TaskSection>
  );
}

function Checklist({
  items,
  emptyText,
  canToggle,
  onToggle,
}: {
  items: AcceptanceCriterion[];
  emptyText: string;
  canToggle: boolean;
  onToggle: (index: number, checked: boolean) => void;
}) {
  if (items.length === 0) return <p className="text-sm text-ink-3">{emptyText}</p>;
  return (
    <ul role="list" className="flex flex-col">
      {items.map((item) => (
        <li key={item.index}>
          <label className="grid max-w-[72ch] grid-cols-[16px_minmax(0,1fr)] items-start gap-x-2.5 py-1 text-sm leading-normal text-ink">
            <input
              type="checkbox"
              checked={item.checked}
              disabled={!canToggle}
              onChange={(event) => onToggle(item.index, event.target.checked)}
              className="mt-[3px] checkbox focus-ring"
            />
            <span>
              <span className="mr-1.5 font-mono text-xs font-medium text-ink-3">#{item.index}</span>
              {item.text}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** Markdown as the page shows it, in the reading column's type and the shared colors. */
function MarkdownText({ source, theme }: { source: string; theme: "light" | "dark" }) {
  return (
    <div className="task-markdown" data-color-mode={theme}>
      <MermaidMarkdown source={source} theme={theme} />
    </div>
  );
}

/** An optional section starts collapsed only when opening an editor with an empty value. */
export function TaskTextSection({ title, value, onChange, isEditing, emptyText, placeholder }: {
  title: string;
  value: string;
  onChange: (value: string) => void;
  isEditing: boolean;
  emptyText?: string;
  placeholder?: string;
}) {
  const { theme } = useTheme();
  const optional = emptyText === undefined;
  if (!isEditing && optional && !value.trim()) return null;
  return (
    <TaskSection title={title} collapsible={optional && isEditing} initiallyExpanded={Boolean(value.trim())}>
      {isEditing ? (
        <MarkdownEditor
          value={value}
          onChange={onChange}
          label={title}
          compact
          defaultMode="write"
          height={optional ? 144 : 180}
          placeholder={placeholder}
        />
      ) : value ? <MarkdownText source={value} theme={theme} /> : <p className="text-sm text-ink-3">{emptyText}</p>}
    </TaskSection>
  );
}

const TEXT_FIELD =
  "w-full rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus-ring";

export function TaskComments({
  comments, dateFormat, isEditing, readOnly, busy, canSubmit, commentSaving, author, body,
  error, fieldRef, onAuthorChange, onBodyChange, onAdd,
}: {
  comments: TaskComment[];
  dateFormat?: string;
  isEditing: boolean;
  readOnly: boolean;
  busy: boolean;
  canSubmit: boolean;
  commentSaving: boolean;
  author: string;
  body: string;
  error: string | null;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  onAuthorChange: (value: string) => void;
  onBodyChange: (value: string) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const errorId = useId();
  const hasCommentDraft = Boolean(body.trim() || author.trim());
  return (
    <TaskSection
      title={t("taskDetails.comments")}
      detail={comments.length > 0 && <span className="font-mono text-[11.5px] font-medium text-ink-3">{comments.length}</span>}
    >
      {comments.length > 0 ? (
        <div className="flex flex-col gap-4">
          {comments.map((comment) => (
            <article key={`${comment.index}-${comment.createdDate}`} className="border-l-2 border-line pl-3">
              <div className="mb-1.5 flex flex-wrap items-center gap-2 font-mono text-xs text-ink-3">
                <span className="font-medium text-ink-2">#{comment.index}</span>
                {comment.author ? <span>{comment.author}</span> : null}
                {comment.createdDate ? <StoredDate value={comment.createdDate} dateFormat={dateFormat} /> : null}
              </div>
              <MarkdownText source={comment.body} theme={theme} />
            </article>
          ))}
        </div>
      ) : readOnly ? (
        <p className="text-sm text-ink-3">{t("taskDetails.noComments")}</p>
      ) : null}
      {!readOnly && (
        <div className="mt-1.5 flex flex-col gap-2">
          {(isEditing || hasCommentDraft) && (
            <input
              type="text"
              value={author}
              disabled={busy}
              onChange={(e) => onAuthorChange(e.target.value)}
              placeholder={t("taskDetails.commentAuthorPlaceholder")}
              aria-label={t("taskDetails.commentAuthorLabel")}
              className={TEXT_FIELD}
            />
          )}
          <textarea
            ref={fieldRef}
            value={body}
            disabled={busy}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => onBodyChange(e.target.value)}
            rows={isEditing || body.trim().length > 0 ? 3 : 2}
            placeholder={t("taskDetails.commentPlaceholder")}
            aria-label={t("taskDetails.commentLabel")}
            className={TEXT_FIELD}
          />
          {error && <p id={errorId} role="alert" className="text-sm text-blocked">{error}</p>}
          {(isEditing || hasCommentDraft) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void onAdd()}
                disabled={busy || !canSubmit}
                className={SECONDARY_BUTTON}
              >
                {commentSaving ? t("taskDetails.addingComment") : t("taskDetails.addComment")}
              </button>
            </div>
          )}
        </div>
      )}
    </TaskSection>
  );
}
