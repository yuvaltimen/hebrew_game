import { useState } from "react";
import type { Fact } from "../../types";

interface Props {
  facts: Fact[];
  onChange: (next: Fact[]) => void;
}

export function FactList({ facts, onChange }: Props) {
  // Track expansion by index, not id. The id is editable in the form, so using
  // it as state would collapse the row the moment the user retyped the id
  // (the React key would change, the row would unmount, and the stored
  // expandedId would no longer match anything).
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const addFact = () => {
    const existingIds = new Set(facts.map((f) => f.id));
    let id = "fact";
    let n = 2;
    while (existingIds.has(id)) {
      id = `fact${n++}`;
    }
    const fresh: Fact = {
      id,
      label_he: "",
      label_en: "New fact",
      content_he: "",
      content_en: "",
    };
    onChange([...facts, fresh]);
    setExpandedIndex(facts.length); // newly appended row's index
  };

  const updateFact = (index: number, patch: Partial<Fact>) => {
    onChange(facts.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  };

  const deleteFact = (index: number) => {
    const fact = facts[index];
    if (!fact) return;
    if (!confirm(`Delete fact "${fact.id}"? Any NPC that references it will lose the link.`)) return;
    onChange(facts.filter((_, i) => i !== index));
    setExpandedIndex((curr) => {
      if (curr === null) return null;
      if (curr === index) return null;
      return curr > index ? curr - 1 : curr;
    });
  };

  return (
    <div className="fact-list">
      {facts.map((fact, i) => (
        <FactRow
          key={i}
          fact={fact}
          expanded={expandedIndex === i}
          onToggle={() =>
            setExpandedIndex((curr) => (curr === i ? null : i))
          }
          onDelete={() => deleteFact(i)}
          onUpdate={(patch) => updateFact(i, patch)}
        />
      ))}
      <button type="button" className="btn-add" onClick={addFact}>
        + Add fact
      </button>
    </div>
  );
}

function FactRow({
  fact,
  expanded,
  onToggle,
  onDelete,
  onUpdate,
}: {
  fact: Fact;
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
  onUpdate: (patch: Partial<Fact>) => void;
}) {
  return (
    <div className={`fact-row ${expanded ? "expanded" : ""}`}>
      <header className="fact-row-header" onClick={onToggle}>
        <code className="fact-id">{fact.id}</code>
        <span className="fact-label" dir="rtl">
          {fact.label_he || "—"}
        </span>
        <span className="fact-row-toggle">{expanded ? "▾" : "▸"}</span>
      </header>

      {expanded && (
        <div className="fact-row-body">
          <label className="field">
            <span className="field-label">id</span>
            <input
              type="text"
              value={fact.id}
              onChange={(e) =>
                onUpdate({ id: e.target.value.replace(/[^a-z0-9_]+/gi, "_") })
              }
            />
            <p className="field-hint">
              The fact's machine ID. Lowercase, alphanumeric, underscores. Changing this won't auto-update NPC references.
            </p>
          </label>
          <label className="field">
            <span className="field-label">Hebrew label (chip)</span>
            <input
              type="text"
              dir="rtl"
              value={fact.label_he}
              onChange={(e) => onUpdate({ label_he: e.target.value })}
              placeholder="לדוגמה: הסוד של יעל"
            />
          </label>
          <label className="field">
            <span className="field-label">English label (chip)</span>
            <input
              type="text"
              value={fact.label_en}
              onChange={(e) => onUpdate({ label_en: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">Hebrew content</span>
            <textarea
              rows={2}
              dir="rtl"
              value={fact.content_he}
              onChange={(e) => onUpdate({ content_he: e.target.value })}
              placeholder="The actual text of the fact in Hebrew."
            />
          </label>
          <label className="field">
            <span className="field-label">English content</span>
            <textarea
              rows={2}
              value={fact.content_en}
              onChange={(e) => onUpdate({ content_en: e.target.value })}
              placeholder="Faithful English translation."
            />
          </label>
          <div className="fact-row-actions">
            <button type="button" className="btn-ghost" onClick={onDelete}>
              Delete fact
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
