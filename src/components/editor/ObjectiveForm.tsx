import type { GradingMetric, LevelDefinition } from "../../types";

interface Props {
  level: LevelDefinition;
  onChange: (patch: Partial<LevelDefinition>) => void;
}

export function ObjectiveForm({ level, onChange }: Props) {
  const setGrading = (g: GradingMetric) => onChange({ grading: g });

  return (
    <div className="objective-form">
      <label className="field">
        <span className="field-label">Hebrew objective</span>
        <input
          type="text"
          dir="rtl"
          value={level.objective_he}
          onChange={(e) => onChange({ objective_he: e.target.value })}
          placeholder="המשימה של השחקן"
        />
      </label>
      <label className="field">
        <span className="field-label">English objective</span>
        <input
          type="text"
          value={level.objective_en}
          onChange={(e) => onChange({ objective_en: e.target.value })}
          placeholder="The player's goal"
        />
      </label>

      <label className="field">
        <span className="field-label">Grading metric</span>
        <select
          value={level.grading.type}
          onChange={(e) => {
            const type = e.target.value as GradingMetric["type"];
            if (type === "fact_delivered") {
              const firstNpc = level.npcs[0]?.id ?? "";
              const firstFact = level.facts[0]?.id ?? "";
              setGrading({
                type: "fact_delivered",
                npcId: firstNpc,
                factId: firstFact,
              });
            } else if (type === "vocabulary_used") {
              setGrading({ type: "vocabulary_used", targetWords: [] });
            } else {
              setGrading({ type: "free_play" });
            }
          }}
        >
          <option value="fact_delivered">
            Fact delivered (social puzzle, auto-win)
          </option>
          <option value="vocabulary_used">
            Vocabulary used (target words — wired but not yet auto-graded)
          </option>
          <option value="free_play">Free play (no win condition)</option>
        </select>
        <p className="field-hint">{gradingHint(level.grading.type)}</p>
      </label>

      {level.grading.type === "fact_delivered" && (
        <>
          <label className="field">
            <span className="field-label">Deliver to NPC</span>
            <select
              value={level.grading.npcId}
              onChange={(e) =>
                setGrading({ ...level.grading, npcId: e.target.value } as GradingMetric)
              }
              disabled={level.npcs.length === 0}
            >
              {level.npcs.length === 0 && (
                <option value="">— add NPCs first —</option>
              )}
              {level.npcs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.id} ({n.name_he || n.name_en})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Which fact</span>
            <select
              value={level.grading.factId}
              onChange={(e) =>
                setGrading({ ...level.grading, factId: e.target.value } as GradingMetric)
              }
              disabled={level.facts.length === 0}
            >
              {level.facts.length === 0 && (
                <option value="">— add facts first —</option>
              )}
              {level.facts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.id}
                </option>
              ))}
            </select>
            <p className="field-hint">
              For the win to trigger, the chosen NPC must have <code>expects</code> include this fact ID.
            </p>
          </label>
        </>
      )}

      {level.grading.type === "vocabulary_used" && (
        <label className="field">
          <span className="field-label">Target words (Hebrew, comma-separated)</span>
          <input
            type="text"
            dir="rtl"
            value={level.grading.targetWords.join(", ")}
            onChange={(e) =>
              setGrading({
                type: "vocabulary_used",
                targetWords: e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
                minCount: level.grading.type === "vocabulary_used"
                  ? level.grading.minCount
                  : undefined,
              })
            }
            placeholder="לדוגמה: שלום, תודה, בבקשה"
          />
        </label>
      )}
    </div>
  );
}

function gradingHint(type: GradingMetric["type"]): string {
  switch (type) {
    case "fact_delivered":
      return "Player wins when the target NPC receives the target fact. Use this for messenger / social-puzzle levels.";
    case "vocabulary_used":
      return "For vocabulary practice. Target words are saved with the level; the runtime grader for this isn't implemented yet — currently behaves like free play.";
    case "free_play":
      return "No automatic win. Player can leave whenever. Good for open-ended practice levels.";
  }
}
