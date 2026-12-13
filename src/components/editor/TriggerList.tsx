import type {
  Concept,
  Entity,
  NPCEntity,
  ObjectEntity,
  SceneLanguage,
  Trigger,
  TriggerCondition,
  TriggerEffect,
} from "../../types";
import { dirOf } from "../../i18n";

interface Props {
  triggers: Trigger[];
  entities: Entity[];
  concepts: Concept[];
  language: SceneLanguage;
  onChange: (next: Trigger[]) => void;
}

const KIND_LABELS: Record<TriggerCondition["kind"], string> = {
  concept_recognized: "An NPC recognizes a concept (player → NPC)",
  concept_revealed: "An NPC reveals a concept (NPC → player)",
  object_picked_up: "Player picks up an object",
  object_given: "Player gives an object to an NPC",
  npc_met: "Player meets an NPC for the first time",
};

export function TriggerList({ triggers, entities, concepts, language, onChange }: Props) {
  const dir = dirOf(language);
  const npcs = entities.filter((e): e is NPCEntity => e.kind === "npc");
  const objects = entities.filter(
    (e): e is ObjectEntity => e.kind === "object",
  );

  const add = () => {
    let id = "trigger";
    let i = 2;
    while (triggers.some((t) => t.id === id)) id = `trigger_${i++}`;
    const fresh: Trigger = {
      id,
      description: "",
      condition: {
        kind: "concept_recognized",
        npc: npcs[0]?.id ?? "",
        concept: concepts[0]?.id ?? "",
      },
      on_fire: ["bookmark"],
    };
    onChange([...triggers, fresh]);
  };

  const update = (idx: number, patch: Partial<Trigger>) => {
    onChange(triggers.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
  };

  const remove = (idx: number) => {
    if (!confirm(`Delete trigger "${triggers[idx]?.id}"?`)) return;
    onChange(triggers.filter((_, i) => i !== idx));
  };

  const setKind = (idx: number, kind: TriggerCondition["kind"]) => {
    let cond: TriggerCondition;
    switch (kind) {
      case "concept_recognized":
      case "concept_revealed":
        cond = {
          kind,
          npc: npcs[0]?.id ?? "",
          concept: concepts[0]?.id ?? "",
        };
        break;
      case "object_picked_up":
        cond = { kind, object: objects[0]?.id ?? "" };
        break;
      case "object_given":
        cond = {
          kind,
          object: objects[0]?.id ?? "",
          to_npc: npcs[0]?.id ?? "",
        };
        break;
      case "npc_met":
        cond = { kind, npc: npcs[0]?.id ?? "" };
        break;
    }
    update(idx, { condition: cond });
  };

  const toggleEffect = (idx: number, effect: TriggerEffect) => {
    const t = triggers[idx];
    const has = t.on_fire.includes(effect);
    const next = has ? t.on_fire.filter((e) => e !== effect) : [...t.on_fire, effect];
    update(idx, { on_fire: next.length > 0 ? next : ["bookmark"] });
  };

  return (
    <div className="trigger-list">
      {triggers.length === 0 && (
        <p className="field-hint">
          No triggers yet. Triggers create bookmarks in the export when curator-defined events fire (and optionally end the scene).
        </p>
      )}

      {triggers.map((t, idx) => (
        <div key={idx} className="trigger-row">
          <div className="trigger-row-head">
            <input
              type="text"
              className="trigger-id"
              value={t.id}
              onChange={(e) =>
                update(idx, {
                  id: e.target.value.replace(/[^a-z0-9_]+/gi, "_").toLowerCase(),
                })
              }
            />
            <button
              type="button"
              className="btn-tiny btn-tiny-danger"
              onClick={() => remove(idx)}
            >
              ✕
            </button>
          </div>

          <label className="field">
            <span className="field-label">Description (teacher's export)</span>
            <input
              type="text"
              value={t.description}
              onChange={(e) => update(idx, { description: e.target.value })}
              placeholder="e.g. Nurit acknowledges receiving Yael's secret"
            />
          </label>
          <label className="field">
            <span className="field-label">{language.name} bookmark text (shown to student)</span>
            <input
              type="text"
              dir={dir}
              value={t.description_local ?? ""}
              onChange={(e) => update(idx, { description_local: e.target.value })}
              placeholder="Short in-character note in the target language"
            />
            <p className="field-hint">
              Short {language.name} text shown in the student's "Bookmarks" panel when this trigger fires. If empty, students see the English description.
            </p>
          </label>

          <label className="field">
            <span className="field-label">When</span>
            <select
              value={t.condition.kind}
              onChange={(e) => setKind(idx, e.target.value as TriggerCondition["kind"])}
            >
              {Object.entries(KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          {(t.condition.kind === "concept_recognized" ||
            t.condition.kind === "concept_revealed") && (
            <div className="scene-form-row">
              <label className="field">
                <span className="field-label">NPC</span>
                <select
                  value={t.condition.npc}
                  onChange={(e) =>
                    update(idx, {
                      condition: { ...t.condition, npc: e.target.value } as TriggerCondition,
                    })
                  }
                >
                  {npcs.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id} ({n.name_local || n.name_en})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Concept</span>
                <select
                  value={t.condition.concept}
                  onChange={(e) =>
                    update(idx, {
                      condition: {
                        ...t.condition,
                        concept: e.target.value,
                      } as TriggerCondition,
                    })
                  }
                >
                  {concepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {t.condition.kind === "object_picked_up" && (
            <label className="field">
              <span className="field-label">Object</span>
              <select
                value={t.condition.object}
                onChange={(e) =>
                  update(idx, {
                    condition: { ...t.condition, object: e.target.value } as TriggerCondition,
                  })
                }
              >
                {objects.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.id} ({o.name_local || o.name_en})
                  </option>
                ))}
              </select>
            </label>
          )}

          {t.condition.kind === "object_given" && (
            <div className="scene-form-row">
              <label className="field">
                <span className="field-label">Object</span>
                <select
                  value={t.condition.object}
                  onChange={(e) =>
                    update(idx, {
                      condition: {
                        ...t.condition,
                        object: e.target.value,
                      } as TriggerCondition,
                    })
                  }
                >
                  {objects.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">To NPC</span>
                <select
                  value={t.condition.to_npc}
                  onChange={(e) =>
                    update(idx, {
                      condition: {
                        ...t.condition,
                        to_npc: e.target.value,
                      } as TriggerCondition,
                    })
                  }
                >
                  {npcs.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {t.condition.kind === "npc_met" && (
            <label className="field">
              <span className="field-label">NPC</span>
              <select
                value={t.condition.npc}
                onChange={(e) =>
                  update(idx, {
                    condition: { ...t.condition, npc: e.target.value } as TriggerCondition,
                  })
                }
              >
                {npcs.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.id}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="trigger-effects">
            <label>
              <input
                type="checkbox"
                checked={t.on_fire.includes("bookmark")}
                onChange={() => toggleEffect(idx, "bookmark")}
              />{" "}
              bookmark in export
            </label>
            <label>
              <input
                type="checkbox"
                checked={t.on_fire.includes("end_scene")}
                onChange={() => toggleEffect(idx, "end_scene")}
              />{" "}
              end the scene
            </label>
          </div>
        </div>
      ))}

      <button type="button" className="btn-add" onClick={add}>
        + Add trigger
      </button>
    </div>
  );
}
