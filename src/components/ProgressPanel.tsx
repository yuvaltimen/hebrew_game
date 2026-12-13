import type { SceneDefinition, SceneRuntimeState } from "../types";
import { entityById, npcs as listNPCs } from "../engine/GameEngine";
import { dirOf, t } from "../i18n";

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

  const dir = dirOf(level);

  return (
    <aside className="progress-panel">
      <section className="progress-objective">
        <span className="progress-eyebrow">{t(level, "objective")}</span>
        <h2 dir={dir}>{level.objective_local}</h2>
        <p className="progress-objective-en">{level.objective_en}</p>
      </section>

      {state.player_name && (
        <section className="progress-section">
          <span className="progress-eyebrow">{t(level, "player")}</span>
          <p className="progress-line">{state.player_name}</p>
        </section>
      )}

      <section className="progress-section">
        <span className="progress-eyebrow">{t(level, "people")}</span>
        <ul className="progress-list">
          {npcs.map((npc) => {
            const met = state.npcs_met.includes(npc.id);
            return (
              <li key={npc.id} className={met ? "met" : "unmet"}>
                <span className="dot" style={{ background: npc.theme.primary }} />
                <span dir={dir}>{npc.name_local}</span>
                <span className="muted">
                  {met ? t(level, "spoken") : t(level, "not_yet")}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {state.player_inventory.length > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">{t(level, "holding")}</span>
          <ul className="progress-list">
            {state.player_inventory.map((id) => {
              const obj = entityById(level, id);
              return (
                <li key={id}>
                  <span dir={dir}>{obj?.name_local ?? id}</span>
                  <span className="muted">{obj?.name_en ?? ""}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {state.learned_concepts.length > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">{t(level, "learned")}</span>
          <ul className="progress-list">
            {state.learned_concepts.map((id) => {
              const c = conceptsMap.get(id);
              const text = c?.display_local ?? c?.description ?? id;
              return (
                <li key={id} className="met">
                  <span dir={dir}>★ {text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {conveyedConcepts.size > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">{t(level, "conveyed")}</span>
          <ul className="progress-list">
            {[...conveyedConcepts].map((id) => {
              const c = conceptsMap.get(id);
              const text = c?.display_local ?? c?.description ?? id;
              return (
                <li key={id} className="met">
                  <span dir={dir}>✓ {text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {state.fired_triggers.length > 0 && (
        <section className="progress-section">
          <span className="progress-eyebrow">{t(level, "bookmarks")}</span>
          <ul className="progress-list">
            {state.fired_triggers.map((id) => {
              const trig = level.triggers.find((tt) => tt.id === id);
              const text = trig?.description_local ?? trig?.description ?? id;
              return (
                <li key={id} className="met">
                  <span dir={dir}>★ {text}</span>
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
