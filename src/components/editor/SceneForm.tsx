import {
  DIFFICULTIES,
  LANGUAGES,
  languageByCode,
  type Difficulty,
  type SceneDefinition,
  type SceneLanguage,
} from "../../types";
import { dirOf } from "../../i18n";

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

  const setLanguageByCode = (code: string) => {
    const preset = languageByCode(code);
    onChange({ language: preset });
  };

  const updateLanguageField = (patch: Partial<SceneLanguage>) =>
    onChange({ language: { ...scene.language, ...patch } });

  const dir = dirOf(scene);

  return (
    <div className="scene-form">
      <div className="scene-form-row">
        <label className="field">
          <span className="field-label">Language (what the student speaks)</span>
          <select
            value={scene.language?.code ?? "he"}
            onChange={(e) => setLanguageByCode(e.target.value)}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.code})
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Model label (how the prompt names the language)</span>
          <input
            type="text"
            value={scene.language?.label ?? ""}
            onChange={(e) => updateLanguageField({ label: e.target.value })}
            placeholder="e.g. Modern Hebrew, Biblical Hebrew, Rioplatense Spanish"
          />
          <p className="field-hint">
            Separate from the UI name so you can target e.g. "Biblical Hebrew" without changing the student-facing "Hebrew" label.
          </p>
        </label>
      </div>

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
        <span className="field-label">{scene.language?.name ?? "Native"} objective</span>
        <input
          type="text"
          dir={dir}
          value={scene.objective_local}
          onChange={(e) => onChange({ objective_local: e.target.value })}
          placeholder="The player's mission, in the target language"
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
            placeholder="Casual, modern. Slang okay."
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
