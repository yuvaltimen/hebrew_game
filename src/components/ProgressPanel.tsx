import type { Fact, GameRuntimeState, LevelDefinition, NPCDefinition } from "../types";

interface Props {
  level: LevelDefinition;
  state: GameRuntimeState;
}

// Right-side panel that's always visible during gameplay. Shows the objective
// and a stack of fact cards the player has unlocked. The win-condition fact
// (the "secret") gets distinct treatment: gold border, glow, and a delivery
// hint pointing at the recipient NPC.
export function ProgressPanel({ level, state }: Props) {
  // Determine the secret fact + recipient — only meaningful for fact_delivered grading.
  const secretFactId =
    level.grading.type === "fact_delivered" ? level.grading.factId : null;
  const recipientNpcId =
    level.grading.type === "fact_delivered" ? level.grading.npcId : null;
  const recipient = recipientNpcId
    ? level.npcs.find((n) => n.id === recipientNpcId) ?? null
    : null;

  // Has the secret been delivered?
  const delivered =
    !!secretFactId &&
    !!recipientNpcId &&
    !!state.npcs[recipientNpcId]?.received.includes(secretFactId);

  // Build display list. Secret first (most important), then other facts in
  // the order they were learned.
  const learned: Array<{ fact: Fact; isSecret: boolean }> = [];
  for (const id of state.knownFacts) {
    const fact = level.facts.find((f) => f.id === id);
    if (!fact) continue;
    learned.push({ fact, isSecret: id === secretFactId });
  }
  learned.sort((a, b) => Number(b.isSecret) - Number(a.isSecret));

  return (
    <aside className="progress-panel">
      <section className="progress-objective">
        <span className="progress-eyebrow">Objective</span>
        <h2 dir="rtl">{level.objective_he}</h2>
        <p className="progress-objective-en">{level.objective_en}</p>
      </section>

      <section className="progress-learned">
        <header className="progress-section-header">
          <span className="progress-eyebrow">Learned</span>
          <span className="progress-count">{state.knownFacts.length}</span>
        </header>

        {learned.length === 0 ? (
          <div className="progress-empty">
            <p dir="rtl">דבר עם אנשים. למד דברים.</p>
            <p className="progress-empty-en">Talk to people. Learn things.</p>
          </div>
        ) : (
          <div className="fact-cards">
            {learned.map(({ fact, isSecret }) => (
              <FactCard
                key={fact.id}
                fact={fact}
                isSecret={isSecret}
                recipient={isSecret ? recipient : null}
                delivered={isSecret && delivered}
              />
            ))}
          </div>
        )}
      </section>

      <footer className="progress-footer">
        <p>WASD to move &middot; SPACE to talk &middot; ESC to leave</p>
      </footer>
    </aside>
  );
}

interface FactCardProps {
  fact: Fact;
  isSecret: boolean;
  recipient: NPCDefinition | null;
  delivered: boolean;
}

function FactCard({ fact, isSecret, recipient, delivered }: FactCardProps) {
  const className = [
    "fact-card",
    isSecret && "fact-card-secret",
    delivered && "fact-card-delivered",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article className={className}>
      <header className="fact-card-header">
        {isSecret && (
          <span className="fact-card-marker" aria-hidden="true">
            {delivered ? "✓" : "◆"}
          </span>
        )}
        <h3 dir="rtl">{fact.label_he}</h3>
        <span className="fact-card-label-en">{fact.label_en}</span>
      </header>

      <blockquote className="fact-card-content" dir="rtl">
        “{fact.content_he}”
      </blockquote>
      <p className="fact-card-content-en">"{fact.content_en}"</p>

      {isSecret && recipient && !delivered && (
        <div className="fact-card-deliver">
          <span className="fact-card-deliver-arrow">↪</span>
          <span className="fact-card-deliver-label">Deliver to</span>
          <span dir="rtl" className="fact-card-deliver-name">
            {recipient.name_he}
          </span>
        </div>
      )}

      {isSecret && delivered && (
        <div className="fact-card-deliver fact-card-deliver-done">
          <span className="fact-card-deliver-arrow">✓</span>
          <span className="fact-card-deliver-label">Delivered</span>
        </div>
      )}
    </article>
  );
}
