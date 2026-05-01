import type { Fact, MockResponse, Mood, NPCDefinition } from "../../types";

const MOODS: Mood[] = [
  "neutral",
  "happy",
  "suspicious",
  "annoyed",
  "surprised",
  "thinking",
];

interface Props {
  npc: NPCDefinition;
  facts: Fact[];
  onChange: (mocks: MockResponse[]) => void;
}

// The level designer's keyword → canned-response editor. Only mounted when the
// curator is authenticated as designer (NPCList does the gating). Each entry
// describes what the player would say (when[]) and what the NPC fakes back.
//
// Matching at runtime: server walks this array in order, returns the first
// entry whose `when` keywords appear (case-insensitive substring) in the
// player message. An empty `when` is a catch-all — put it last.
export function MockResponseList({ npc, facts, onChange }: Props) {
  const mocks = npc.mockResponses ?? [];

  const add = () => {
    onChange([
      ...mocks,
      {
        when: [],
        reply_he: "",
        reply_en: "",
        mood: "neutral",
        trust_delta: 0,
        shared_facts: [],
        received_facts: [],
      },
    ]);
  };

  const updateAt = (i: number, patch: Partial<MockResponse>) => {
    onChange(mocks.map((m, idx) => (idx === i ? { ...m, ...patch } : m)));
  };

  const removeAt = (i: number) => {
    onChange(mocks.filter((_, idx) => idx !== i));
  };

  const moveUp = (i: number) => {
    if (i === 0) return;
    const next = [...mocks];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(next);
  };

  return (
    <div className="mock-list">
      {mocks.length === 0 && (
        <p className="field-hint mock-empty">
          No mock responses yet. Add one to test what happens when the player says specific keywords.
        </p>
      )}

      {mocks.map((m, i) => (
        <MockRow
          key={i}
          mock={m}
          index={i}
          npcKnows={npc.knows}
          npcExpects={npc.expects}
          facts={facts}
          canMoveUp={i > 0}
          onUpdate={(patch) => updateAt(i, patch)}
          onRemove={() => removeAt(i)}
          onMoveUp={() => moveUp(i)}
        />
      ))}

      <button type="button" className="btn-add" onClick={add}>
        + Add mock response
      </button>
    </div>
  );
}

function MockRow({
  mock,
  index,
  npcKnows,
  npcExpects,
  facts,
  canMoveUp,
  onUpdate,
  onRemove,
  onMoveUp,
}: {
  mock: MockResponse;
  index: number;
  npcKnows: string[];
  npcExpects: string[];
  facts: Fact[];
  canMoveUp: boolean;
  onUpdate: (patch: Partial<MockResponse>) => void;
  onRemove: () => void;
  onMoveUp: () => void;
}) {
  const isCatchAll = mock.when.length === 0;
  const factLabel = (id: string) => {
    const fact = facts.find((f) => f.id === id);
    return fact ? `${id} (${fact.label_en})` : id;
  };

  return (
    <div className={`mock-row ${isCatchAll ? "is-catchall" : ""}`}>
      <header className="mock-row-header">
        <span className="mock-row-index">#{index + 1}</span>
        <span className="mock-row-summary">
          {isCatchAll
            ? "catch-all"
            : `match: ${mock.when.filter(Boolean).join(", ") || "(empty)"}`}
        </span>
        <div className="mock-row-actions-inline">
          {canMoveUp && (
            <button
              type="button"
              className="btn-tiny"
              onClick={onMoveUp}
              title="Move up (matched earlier)"
            >
              ↑
            </button>
          )}
          <button
            type="button"
            className="btn-tiny btn-tiny-danger"
            onClick={onRemove}
            title="Remove"
          >
            ✕
          </button>
        </div>
      </header>

      <label className="field">
        <span className="field-label">Trigger keywords (comma-separated, leave empty for catch-all)</span>
        <input
          type="text"
          value={mock.when.join(", ")}
          onChange={(e) =>
            onUpdate({
              when: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
          placeholder="לדוגמה: מפתח, סוד, hello"
        />
        <p className="field-hint">
          The NPC's mock response fires when any of these strings appears (case-insensitive) in the player's message. Order matters: earlier rows win.
        </p>
      </label>

      <label className="field">
        <span className="field-label">Hebrew reply</span>
        <textarea
          rows={2}
          dir="rtl"
          value={mock.reply_he}
          onChange={(e) => onUpdate({ reply_he: e.target.value })}
          placeholder="מה ה-NPC אומר"
        />
      </label>

      <label className="field">
        <span className="field-label">English reply (optional)</span>
        <input
          type="text"
          value={mock.reply_en ?? ""}
          onChange={(e) => onUpdate({ reply_en: e.target.value })}
          placeholder="What the NPC says, in English"
        />
      </label>

      <div className="mock-row-grid">
        <label className="field">
          <span className="field-label">Mood</span>
          <select
            value={mock.mood ?? "neutral"}
            onChange={(e) => onUpdate({ mood: e.target.value as Mood })}
          >
            {MOODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="field-label">Trust delta (-3..+3)</span>
          <input
            type="number"
            min={-3}
            max={3}
            value={mock.trust_delta ?? 0}
            onChange={(e) =>
              onUpdate({
                trust_delta: clampInt(parseInt(e.target.value, 10) || 0, -3, 3),
              })
            }
          />
        </label>
      </div>

      {npcKnows.length > 0 && (
        <Field
          label="Shared facts (NPC reveals these)"
          hint="Pick the fact IDs this canned reply 'reveals'. The card animates onto the player's progress panel."
        >
          <CheckboxList
            options={npcKnows}
            optionLabel={factLabel}
            selected={mock.shared_facts ?? []}
            onChange={(shared_facts) => onUpdate({ shared_facts })}
          />
        </Field>
      )}

      {npcExpects.length > 0 && (
        <Field
          label="Received facts (NPC accepts as delivered)"
          hint={
            "Pick the fact IDs this canned reply 'recognizes' the player as having delivered. " +
            "Triggers the win condition on grading.factId."
          }
        >
          <CheckboxList
            options={npcExpects}
            optionLabel={factLabel}
            selected={mock.received_facts ?? []}
            onChange={(received_facts) => onUpdate({ received_facts })}
          />
        </Field>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

function CheckboxList({
  options,
  optionLabel,
  selected,
  onChange,
}: {
  options: string[];
  optionLabel: (opt: string) => string;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (opt: string) => {
    onChange(
      selected.includes(opt)
        ? selected.filter((s) => s !== opt)
        : [...selected, opt],
    );
  };
  return (
    <div className="fact-checkboxes">
      {options.map((opt) => (
        <label key={opt} className="fact-checkbox">
          <input
            type="checkbox"
            checked={selected.includes(opt)}
            onChange={() => toggle(opt)}
          />
          <span>{optionLabel(opt)}</span>
        </label>
      ))}
    </div>
  );
}

function clampInt(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(min, Math.min(max, Math.round(n)));
}
