import type { SceneDefinition } from "../types";
import { dirOf, t } from "../i18n";

interface Props {
  level: SceneDefinition;
  onReset: () => void;
  onExport: () => void;
}

export function WinScreen({ level, onReset, onExport }: Props) {
  const dir = dirOf(level);
  return (
    <div className="win-overlay">
      <div className="win-card">
        <div className="win-eyebrow" dir={dir}>{t(level, "mission_complete")}</div>
        <h1>Mission complete</h1>
        <p className="win-objective" dir={dir}>
          {level.objective_local}
        </p>
        <p className="win-objective-en">{level.objective_en}</p>
        <div className="win-actions">
          <button type="button" className="btn-primary" onClick={onExport}>
            Export session
          </button>
          <button type="button" className="btn-secondary" onClick={onReset}>
            Play again
          </button>
        </div>
      </div>
    </div>
  );
}
