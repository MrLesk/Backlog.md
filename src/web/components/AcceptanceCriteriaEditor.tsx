import React, { useEffect, useRef, useState } from "react";
import { type AcceptanceCriterion } from "../../types";
import { normalizeAcceptanceCriterionText } from "../../utils/acceptance-criteria.ts";
import { useI18n } from "../contexts/I18nContext";
import { Button, INPUT_FIELD } from "./ui";

const ITEM_FIELD = `${INPUT_FIELD} min-h-8 min-w-0 flex-1 resize-none overflow-hidden py-1 leading-5`;

interface Props {
  criteria: AcceptanceCriterion[];
  onChange: (criteria: AcceptanceCriterion[]) => void;
  label?: string;
  preserveIndices?: boolean;
  disableToggle?: boolean;
  singleLine?: boolean;
}

const AcceptanceCriteriaEditor: React.FC<Props> = ({
  criteria: initial,
  onChange,
  label,
  preserveIndices = false,
  disableToggle = false,
  singleLine = true,
}) => {
  const { t } = useI18n();
  const resolvedLabel = label ?? t("taskDetails.acceptanceCriteriaTitle");
  const [criteria, setCriteria] = useState<AcceptanceCriterion[]>(initial || []);
  const [newCriterion, setNewCriterion] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Refs to auto-resize textareas
  const itemRefs = useRef<Record<number, HTMLTextAreaElement | null>>({});
  const newRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setCriteria(initial || []);
  }, [initial]);

  // Auto-resize helper
  const autoResize = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };

  // Resize when criteria change (e.g., initial load or edits)
  useEffect(() => {
    Object.values(itemRefs.current).forEach((el) => autoResize(el));
  }, [criteria]);

  // Resize new criterion textarea when text changes
  useEffect(() => {
    autoResize(newRef.current);
  }, [newCriterion]);

  const handleToggle = (index: number, checked: boolean) => {
    if (disableToggle) return;
    const updated = criteria.map((c) => (c.index === index ? { ...c, checked } : c));
    setCriteria(updated);
    onChange(updated);
  };

  const validateText = (text: string) => {
    try {
      if (singleLine) normalizeAcceptanceCriterionText(text);
      setError(null);
      return true;
    } catch (error) {
      setError((error as Error).message);
      return false;
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!validateText(event.clipboardData.getData("text"))) event.preventDefault();
  };

  const handleTextChange = (index: number, text: string) => {
    if (!validateText(text)) return;
    const updated = criteria.map((c) => (c.index === index ? { ...c, text } : c));
    setCriteria(updated);
    onChange(updated);
  };

  const handleRemove = (index: number) => {
    setError(null);
    const filtered = criteria.filter((c) => c.index !== index);
    const updated = preserveIndices ? filtered : filtered.map((c, i) => ({ ...c, index: i + 1 }));
    setCriteria(updated);
    onChange(updated);
  };

  const handleAdd = () => {
    if (!validateText(newCriterion)) return;
    const text = newCriterion.trim();
    if (!text) return;
    const nextIndex = preserveIndices
      ? Math.max(0, ...criteria.map((item) => item.index)) + 1
      : criteria.length + 1;
    const updated = [...criteria, { checked: false, text, index: nextIndex }];
    setCriteria(updated);
    setNewCriterion("");
    onChange(updated);
  };

  // True for Enter in a one-line list, the acceptance criteria, where Enter never types a line break: the handlers
  // below give it another meaning. False for an Enter that confirms an input method composition, which belongs to the
  // input method, and for any Enter in the Definition of Done list (singleLine false), where it types a line break.
  const isEnterInOneLineList = (event: React.KeyboardEvent<HTMLTextAreaElement>) =>
    singleLine && event.key === "Enter" && !event.nativeEvent.isComposing;

  // Enter in an existing criterion would split it, so it shows the one-line rule's message instead.
  const showOneLineMessageOnEnter = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isEnterInOneLineList(event)) return;
    event.preventDefault();
    validateText(event.currentTarget.value + "\n");
  };

  // Enter in the new criterion field adds it like the Add button; an empty field adds nothing.
  const addCriterionOnEnter = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isEnterInOneLineList(event)) return;
    event.preventDefault();
    handleAdd();
  };

  return (
    // The section around the editor shows its name; `label` names each field for screen readers.
    <div className="space-y-2">
      <ul className="space-y-2">
        {criteria.map((c) => (
          <li key={c.index} className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={t("taskDetails.checklistItemDone", { label: resolvedLabel, index: c.index })}
              className="shrink-0 checkbox focus-ring"
              checked={c.checked}
              onChange={(e) => handleToggle(c.index, e.target.checked)}
              disabled={disableToggle}
            />
            <textarea
              ref={(el) => { itemRefs.current[c.index] = el; }}
              rows={1}
              aria-label={t("taskDetails.checklistItem", { label: resolvedLabel, index: c.index })}
              value={c.text}
              onChange={(e) => handleTextChange(c.index, e.target.value)}
              onKeyDown={showOneLineMessageOnEnter}
              onPaste={handlePaste}
              onInput={(e) => autoResize(e.currentTarget)}
              className={ITEM_FIELD}
            />
            <button
              type="button"
              onClick={() => handleRemove(c.index)}
              className="shrink-0 rounded-control px-2 py-1 text-sm text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-blocked focus-ring"
            >
              {t("common.remove")}
            </button>
          </li>
        ))}
        <li className="flex items-start gap-2">
          <textarea
            ref={newRef}
            rows={1}
            aria-label={t("taskDetails.newChecklistItem", { label: resolvedLabel })}
            value={newCriterion}
            data-pending-entry
            onChange={(e) => {
              if (validateText(e.target.value)) setNewCriterion(e.target.value);
            }}
            onKeyDown={addCriterionOnEnter}
            onPaste={handlePaste}
            onInput={(e) => autoResize(e.currentTarget)}
            placeholder={t("taskDetails.newCriterion")}
            className={ITEM_FIELD}
          />
          <Button onClick={handleAdd}>{t("common.add")}</Button>
        </li>
      </ul>
      {error && <p role="alert" className="text-sm text-blocked">{error}</p>}
    </div>
  );
};

export default AcceptanceCriteriaEditor;
