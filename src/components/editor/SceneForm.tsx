import { DIFFICULTIES, type Difficulty, type SceneDefinition } from "../../types";

interface Props {
  scene: SceneDefinition;
  onChange: (patch: Partial<SceneDefinition>) => void;
}

export function SceneForm({ scene, onChange }: Props) {
  const setSceneField = (key: keyof SceneDefinition["scene"], value: string) =>
    onChange({ scene: { ...scene.scene, [key]: value } });

  const setCriteria = (raw: string) =>
    onChange({
      success_criteria: raw
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean),
    });

  return (
    <div className="scene-form">
      <label className="field">
        <span className="field-label">Difficulty (shown to students)</span>
        <select
          value={scene.difficulty ?? "intermediate"}
          onChange={(e) =>
            onChange({ difficulty: e.target.value as Difficulty })
          }
        >
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span className="field-label">Hebrew objective</span>
        <input
          type="text"
          dir="rtl"
          value={scene.objective_he}
          onChange={(e) => onChange({ objective_he: e.target.value })}
          placeholder="המשימה של השחקן"
        />
      </label>
      <label className="field">
        <span className="field-label">English objective</span>
        <input
          type="text"
          value={scene.objective_en}
          onChange={(e) => onChange({ objective_en: e.target.value })}
          placeholder="The player's goal"
        />
      </label>

      <label className="field">
        <span className="field-label">Success criteria (one per line, shown to teacher in export)</span>
        <textarea
          rows={3}
          value={scene.success_criteria.join("\n")}
          onChange={(e) => setCriteria(e.target.value)}
          placeholder={"Got Erez to acknowledge the recipe history\nConveyed the apology to Dana"}
        />
      </label>

      <label className="field">
        <span className="field-label">Setting</span>
        <textarea
          rows={3}
          value={scene.scene.setting_description}
          onChange={(e) => setSceneField("setting_description", e.target.value)}
          placeholder="A small Tel Aviv café on a side street near the shuk. Mid-afternoon..."
        />
      </label>

      <div className="scene-form-row">
        <label className="field">
          <span className="field-label">Era</span>
          <input
            type="text"
            value={scene.scene.era}
            onChange={(e) => setSceneField("era", e.target.value)}
            placeholder="Present day. Mid-afternoon."
          />
        </label>
        <label className="field">
          <span className="field-label">Register</span>
          <input
            type="text"
            value={scene.scene.register}
            onChange={(e) => setSceneField("register", e.target.value)}
            placeholder="Casual modern Hebrew. Slang okay."
          />
        </label>
      </div>

      <label className="field">
        <span className="field-label">Atmosphere</span>
        <input
          type="text"
          value={scene.scene.atmosphere}
          onChange={(e) => setSceneField("atmosphere", e.target.value)}
          placeholder="Warm, slightly worn-down, intimate."
        />
      </label>
    </div>
  );
}
