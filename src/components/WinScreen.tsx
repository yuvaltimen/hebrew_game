import type { SceneDefinition } from "../types";

interface Props {
  level: SceneDefinition;
  onReset: () => void;
  onExport: () => void;
}

export function WinScreen({ level, onReset, onExport }: Props) {
  return (
    <div className="win-overlay">
      <div className="win-card">
        <div className="win-eyebrow">המשימה הושלמה</div>
        <h1>Mission complete</h1>
        <p className="win-objective" dir="rtl">
          {level.objective_he}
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
