import type { GameRuntimeState, LevelDefinition } from "../types";

interface Props {
  level: LevelDefinition;
  state: GameRuntimeState;
}

export function ObjectiveBanner({ level, state }: Props) {
  return (
    <div className="objective-banner">
      <div className="objective-row">
        <span className="objective-label">OBJECTIVE</span>
        <span className="objective-text-he" dir="rtl">
          {level.objective_he}
        </span>
        <span className="objective-text-en">{level.objective_en}</span>
      </div>
      {state.knownFacts.length > 0 && (
        <div className="known-facts">
          <span className="facts-label">YOU KNOW:</span>
          {state.knownFacts.map((id) => {
            const fact = level.facts.find((f) => f.id === id);
            if (!fact) return null;
            return (
              <span key={id} className="fact-chip" title={fact.content_en}>
                <span dir="rtl">{fact.label_he}</span>
              </span>
            );
          })}
        </div>
      )}
      <div className="controls-hint">
        WASD to move &middot; SPACE to talk &middot; ESC to leave a conversation
      </div>
    </div>
  );
}
