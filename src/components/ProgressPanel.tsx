import type { SceneDefinition, SceneRuntimeState } from "../types";
import { entityById, npcs as listNPCs } from "../engine/GameEngine";

interface Props {
  level: SceneDefinition;
  state: SceneRuntimeState;
}

// Always-visible right sidebar during gameplay. Shows the objective, NPCs met,
// concepts the player has conveyed, current inventory, and triggers fired.
// No win/secret card theater — that was tied to the old fact_delivered shape.
export function ProgressPanel({ level, state }: Props) {
  const npcs = listNPCs(level);
  const conceptsMap = new Map(level.concepts.map((c) => [c.id, c]));

  // Aggregate concepts the player has conveyed across all NPCs.
  const conveyedConcepts = new Set<string>();
  for (const npcState of Object.values(state.npcs)) {
    for (const c of npcState.recognized) conveyedConcepts.add(c);
  }

  return (
    <aside className="progress-panel">
      <section className="progress-objective">
        <span className="progress-eyebrow">Objective</span>
        <h2 dir="rtl">{level.objective_he}</h2>
        <p className="progress-objective-en">{level.objective_en}</p>
      </section>

      {state.player_name && (
        <section className="progress-section">
          <span className="progress-eyebrow">Player</span>
          <p className="progress-line">{state.player_name}</p>
        </section>
      )}

      <section className="progress-section">
        <span className="progress-eyebrow">People</span>
        <ul className="progress-list">
          {npcs.map((npc) => {
            const met = state.npcs_met.includes(npc.id);
            return (
              <li key={npc.id} className={met ? "met" : "unmet"}>
                <span className="dot" style={{ background: npc.theme.primary }} />
                <span dir="rtl">{npc.name_he}</span>
                <span className="muted">{met ? "spoken" : "not yet"}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {state.player_inventory.length > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">Holding</span>
          <ul className="progress-list">
            {state.player_inventory.map((id) => {
              const obj = entityById(level, id);
              return (
                <li key={id}>
                  <span dir="rtl">{obj?.name_he ?? id}</span>
                  <span className="muted">{obj?.name_en ?? ""}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {state.learned_concepts.length > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">Learned</span>
          <ul className="progress-list">
            {state.learned_concepts.map((id) => {
              const c = conceptsMap.get(id);
              const text = c?.display_he ?? c?.description ?? id;
              return (
                <li key={id} className="met">
                  <span dir="rtl">★ {text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {conveyedConcepts.size > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">Conveyed</span>
          <ul className="progress-list">
            {[...conveyedConcepts].map((id) => {
              const c = conceptsMap.get(id);
              const text = c?.display_he ?? c?.description ?? id;
              return (
                <li key={id} className="met">
                  <span dir="rtl">✓ {text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {state.fired_triggers.length > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">Bookmarks</span>
          <ul className="progress-list">
            {state.fired_triggers.map((id) => {
              const t = level.triggers.find((tt) => tt.id === id);
              const text = t?.description_he ?? t?.description ?? id;
              return (
                <li key={id} className="met">
                  <span dir="rtl">★ {text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="progress-footer">
        <p>WASD move &middot; SPACE talk &middot; E pick up &middot; ESC leave</p>
      </footer>
    </aside>
  );
}
