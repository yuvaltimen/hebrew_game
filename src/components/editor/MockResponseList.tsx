import type { Concept, MockResponse, Mood, NPCEntity, SceneLanguage } from "../../types";
import { dirOf } from "../../i18n";

const MOODS: Mood[] = [
  "neutral",
  "happy",
  "suspicious",
  "annoyed",
  "surprised",
  "thinking",
];

interface Props {
  npc: NPCEntity;
  concepts: Concept[];
  language: SceneLanguage;
  onChange: (mocks: MockResponse[]) => void;
}

// Each mock entry is keyword-matched against the player's message; the first
// matching `when` returns its canned reply. v2: mocks set
// `recognized_concepts` instead of fact ids.
export function MockResponseList({ npc, concepts, language, onChange }: Props) {
  const mocks = npc.mock_responses ?? [];
  const dir = dirOf(language);

  const add = () =>
    onChange([
      ...mocks,
      {
        when: [],
        reply_local: "",
        reply_en: "",
        mood: "neutral",
        trust_delta: 0,
        recognized_concepts: [],
        revealed_concepts: [],
      },
    ]);

  const updateAt = (i: number, patch: Partial<MockResponse>) =>
    onChange(mocks.map((m, idx) => (idx === i ? { ...m, ...patch } : m)));

  const removeAt = (i: number) => onChange(mocks.filter((_, idx) => idx !== i));

  const moveUp = (i: number) => {
    if (i === 0) return;
    const next = [...mocks];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(next);
  };

  const watchedConcepts = concepts.filter((c) => npc.watching_for.includes(c.id));
  const revealableConcepts = concepts.filter((c) =>
    (npc.can_reveal ?? []).includes(c.id),
  );

  return (
    <div className="mock-list">
      {mocks.length === 0 && (
        <p className="field-hint mock-empty">
          No mock responses yet. Add one to test what happens when the player says specific keywords.
        </p>
      )}
      {mocks.map((m, i) => {
        const isCatchAll = m.when.length === 0;
        return (
          <div key={i} className={`mock-row ${isCatchAll ? "is-catchall" : ""}`}>
            <header className="mock-row-header">
              <span className="mock-row-index">#{i + 1}</span>
              <span className="mock-row-summary">
                {isCatchAll
                  ? "catch-all"
                  : `match: ${m.when.filter(Boolean).join(", ")}`}
              </span>
              <div className="mock-row-actions-inline">
                {i > 0 && (
                  <button
                    type="button"
                    className="btn-tiny"
                    onClick={() => moveUp(i)}
                    title="Move up"
                  >
                    ↑
                  </button>
                )}
                <button
                  type="button"
                  className="btn-tiny btn-tiny-danger"
                  onClick={() => removeAt(i)}
                >
                  ✕
                </button>
              </div>
            </header>

            <label className="field">
              <span className="field-label">Trigger keywords (comma-separated, leave empty for catch-all)</span>
              <input
                type="text"
                value={m.when.join(", ")}
                onChange={(e) =>
                  updateAt(i, {
                    when: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="e.g. key, secret, hello"
              />
            </label>

            <label className="field">
              <span className="field-label">{language.name} reply</span>
              <textarea
                rows={2}
                dir={dir}
                value={m.reply_local}
                onChange={(e) => updateAt(i, { reply_local: e.target.value })}
              />
            </label>

            <label className="field">
              <span className="field-label">English reply (optional)</span>
              <input
                type="text"
                value={m.reply_en ?? ""}
                onChange={(e) => updateAt(i, { reply_en: e.target.value })}
              />
            </label>

            <div className="mock-row-grid">
              <label className="field">
                <span className="field-label">Mood</span>
                <select
                  value={m.mood ?? "neutral"}
                  onChange={(e) => updateAt(i, { mood: e.target.value as Mood })}
                >
                  {MOODS.map((mm) => (
                    <option key={mm} value={mm}>
                      {mm}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Trust delta</span>
                <input
                  type="number"
                  min={-3}
                  max={3}
                  value={m.trust_delta ?? 0}
                  onChange={(e) =>
                    updateAt(i, {
                      trust_delta: clampInt(parseInt(e.target.value, 10) || 0, -3, 3),
                    })
                  }
                />
              </label>
            </div>

            {watchedConcepts.length > 0 && (
              <div className="field">
                <span className="field-label">Recognized concepts (this canned reply pretends the player conveyed these)</span>
                <div className="fact-checkboxes">
                  {watchedConcepts.map((c) => {
                    const checked = (m.recognized_concepts ?? []).includes(c.id);
                    return (
                      <label key={c.id} className="fact-checkbox">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const cur = m.recognized_concepts ?? [];
                            const next = checked
                              ? cur.filter((x) => x !== c.id)
                              : [...cur, c.id];
                            updateAt(i, { recognized_concepts: next });
                          }}
                        />
                        <span>{c.id}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {revealableConcepts.length > 0 && (
              <div className="field">
                <span className="field-label">Revealed concepts (this canned reply pretends to share these with the player)</span>
                <div className="fact-checkboxes">
                  {revealableConcepts.map((c) => {
                    const checked = (m.revealed_concepts ?? []).includes(c.id);
                    return (
                      <label key={c.id} className="fact-checkbox">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const cur = m.revealed_concepts ?? [];
                            const next = checked
                              ? cur.filter((x) => x !== c.id)
                              : [...cur, c.id];
                            updateAt(i, { revealed_concepts: next });
                          }}
                        />
                        <span>{c.id}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="btn-add" onClick={add}>
        + Add mock response
      </button>
    </div>
  );
}

function clampInt(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(min, Math.min(max, Math.round(n)));
}
