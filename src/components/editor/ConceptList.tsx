import type { Concept } from "../../types";

interface Props {
  concepts: Concept[];
  onChange: (next: Concept[]) => void;
}

// Curator-defined concepts the engine asks NPCs to recognize. Each concept
// is { id, description } — the id is referenced by triggers and NPC
// `watching_for` lists; the description is shown to the model.
export function ConceptList({ concepts, onChange }: Props) {
  const add = () => {
    let id = "concept";
    let i = 2;
    while (concepts.some((c) => c.id === id)) id = `concept_${i++}`;
    onChange([...concepts, { id, description: "" }]);
  };

  const update = (idx: number, patch: Partial<Concept>) => {
    onChange(concepts.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const remove = (idx: number) => {
    if (!confirm(`Delete concept "${concepts[idx]?.id}"?`)) return;
    onChange(concepts.filter((_, i) => i !== idx));
  };

  return (
    <div className="concept-list">
      {concepts.length === 0 && (
        <p className="field-hint">
          No concepts yet. A concept is a curator-described intent the model watches for ("the player conveys an apology from Erez").
        </p>
      )}
      {concepts.map((c, i) => (
        <div key={i} className="concept-row">
          <div className="concept-row-head">
            <input
              type="text"
              className="concept-id"
              value={c.id}
              onChange={(e) =>
                update(i, { id: e.target.value.replace(/[^a-z0-9_]+/gi, "_").toLowerCase() })
              }
              placeholder="concept_id"
            />
            <button
              type="button"
              className="btn-tiny btn-tiny-danger"
              onClick={() => remove(i)}
            >
              ✕
            </button>
          </div>
          <label className="field">
            <span className="field-label">Description (model + teacher export)</span>
            <textarea
              rows={2}
              value={c.description}
              onChange={(e) => update(i, { description: e.target.value })}
              placeholder="What the player needs to convey/learn for this concept to fire. Shown to the model verbatim — write what counts and what doesn't."
            />
          </label>
          <label className="field">
            <span className="field-label">Hebrew display (shown to student in their progress panel)</span>
            <input
              type="text"
              dir="rtl"
              value={c.display_he ?? ""}
              onChange={(e) => update(i, { display_he: e.target.value })}
              placeholder="לדוגמה: תדר 142.8 מגה-הרץ, או: אמיר השתכנע שזה לא חבלה"
            />
            <p className="field-hint">
              Short Hebrew rendition shown in the student's "Learned" / "Conveyed" panel. Should be the actual content (e.g. the secret, the frequency) — not a pedagogical description. If empty, students see the English description.
            </p>
          </label>
        </div>
      ))}
      <button type="button" className="btn-add" onClick={add}>
        + Add concept
      </button>
    </div>
  );
}
