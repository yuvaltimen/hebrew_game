import type { LevelDefinition } from "../types";

interface Props {
  level: LevelDefinition;
  onReset: () => void;
}

export function WinScreen({ level, onReset }: Props) {
  return (
    <div className="win-overlay">
      <div className="win-card">
        <div className="win-eyebrow">המשימה הושלמה</div>
        <h1>Mission complete</h1>
        <p className="win-objective" dir="rtl">
          {level.objective_he}
        </p>
        <p className="win-objective-en">{level.objective_en}</p>
        <button type="button" onClick={onReset}>
          Play again
        </button>
      </div>
    </div>
  );
}
