import { useState } from "react";
import type { Fact } from "../../types";

interface Props {
  facts: Fact[];
  onChange: (next: Fact[]) => void;
}

export function FactList({ facts, onChange }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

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
    setExpandedId(id);
  };

  const updateFact = (id: string, patch: Partial<Fact>) => {
    onChange(facts.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const deleteFact = (id: string) => {
    if (!confirm(`Delete fact "${id}"? Any NPC that references it will lose the link.`)) return;
    onChange(facts.filter((f) => f.id !== id));
    if (expandedId === id) setExpandedId(null);
  };

  return (
    <div className="fact-list">
      {facts.map((fact) => (
        <FactRow
          key={fact.id}
          fact={fact}
          expanded={expandedId === fact.id}
          onToggle={() =>
            setExpandedId((curr) => (curr === fact.id ? null : fact.id))
          }
          onDelete={() => deleteFact(fact.id)}
          onUpdate={(patch) => updateFact(fact.id, patch)}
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
