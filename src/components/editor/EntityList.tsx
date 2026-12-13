import { useState } from "react";
import {
  ARCHETYPES,
  DISPOSITIONS,
  ENTITY_KINDS,
  SUGGESTED_ATTRIBUTES,
  THEME_PRESETS,
  type Concept,
  type Entity,
  type EntityKind,
  type LocationEntity,
  type LoreEntity,
  type EventEntity,
  type Mood,
  type NPCArchetype,
  type NPCDisposition,
  type NPCEntity,
  type ObjectEntity,
  type RelationshipEntity,
  type SceneLanguage,
} from "../../types";
import { dirOf } from "../../i18n";
import { AttributeEditor } from "./AttributeEditor";
import { MockResponseList } from "./MockResponseList";

interface Props {
  entities: Entity[];
  concepts: Concept[];
  language: SceneLanguage;
  onChange: (next: Entity[]) => void;
  onPlace: (entityId: string) => void;
  activePlacementId: string | null;
}

const KIND_LABELS: Record<EntityKind, string> = {
  npc: "NPC",
  object: "Object",
  location: "Location",
  relationship: "Relationship",
  event: "Event",
  lore: "Lore",
};

export function EntityList({
  entities,
  concepts,
  language,
  onChange,
  onPlace,
  activePlacementId,
}: Props) {
  const [filterKind, setFilterKind] = useState<EntityKind | "all">("all");
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const visible = filterKind === "all"
    ? entities
    : entities.filter((e) => e.kind === filterKind);

  const add = (kind: EntityKind) => {
    let id: string = kind;
    let i = 2;
    while (entities.some((e) => e.id === id)) id = `${kind}_${i++}`;
    const fresh = blankEntity(kind, id, entities);
    onChange([...entities, fresh]);
    // Expand by index in the unfiltered list
    setExpandedIndex(entities.length);
    setFilterKind("all");
  };

  const updateAt = (absoluteIdx: number, patch: Partial<Entity>) => {
    onChange(
      entities.map((e, i) =>
        i === absoluteIdx ? ({ ...e, ...patch } as Entity) : e,
      ),
    );
  };

  const deleteAt = (absoluteIdx: number) => {
    const e = entities[absoluteIdx];
    if (!e) return;
    if (!confirm(`Delete ${e.kind} "${e.id}"?`)) return;
    onChange(entities.filter((_, i) => i !== absoluteIdx));
    setExpandedIndex((curr) =>
      curr === null ? null : curr === absoluteIdx ? null : curr > absoluteIdx ? curr - 1 : curr,
    );
  };

  return (
    <div className="entity-list">
      <div className="entity-list-toolbar">
        <label className="entity-filter">
          <span>Filter:</span>
          <select
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value as EntityKind | "all")}
          >
            <option value="all">All ({entities.length})</option>
            {ENTITY_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]} ({entities.filter((e) => e.kind === k).length})
              </option>
            ))}
          </select>
        </label>
      </div>

      {visible.length === 0 && (
        <p className="field-hint">No entities of this kind yet.</p>
      )}

      {visible.map((e) => {
        const absoluteIdx = entities.indexOf(e);
        return (
          <EntityRow
            key={absoluteIdx}
            entity={e}
            entities={entities}
            concepts={concepts}
            language={language}
            expanded={expandedIndex === absoluteIdx}
            placing={activePlacementId === e.id}
            onToggle={() =>
              setExpandedIndex((c) => (c === absoluteIdx ? null : absoluteIdx))
            }
            onPlace={() => onPlace(e.id)}
            onUpdate={(patch) => updateAt(absoluteIdx, patch)}
            onDelete={() => deleteAt(absoluteIdx)}
          />
        );
      })}

      <div className="entity-add-row">
        {ENTITY_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            className="btn-add"
            onClick={() => add(k)}
          >
            + {KIND_LABELS[k]}
          </button>
        ))}
      </div>
    </div>
  );
}

function blankEntity(kind: EntityKind, id: string, entities: Entity[]): Entity {
  const baseAttrs: Record<string, string> = {};
  for (const k of SUGGESTED_ATTRIBUTES[kind] ?? []) baseAttrs[k] = "";

  switch (kind) {
    case "npc":
      return {
        kind: "npc",
        id,
        name_local: "",
        name_en: "New NPC",
        position: { x: 5, y: 5 },
        theme: THEME_PRESETS[entities.filter((e) => e.kind === "npc").length % THEME_PRESETS.length].theme,
        archetype: "bystander",
        disposition: "warm",
        initial_mood: "neutral",
        initial_trust: 0,
        knows_about: [],
        watching_for: [],
        opener_local: "",
        attributes: baseAttrs,
      };
    case "object":
      return {
        kind: "object",
        id,
        name_local: "",
        name_en: "New object",
        initial_location: { kind: "tile", pos: { x: 5, y: 5 } },
        visible_to_player: true,
        attributes: baseAttrs,
      };
    case "location":
      return {
        kind: "location",
        id,
        name_local: "",
        name_en: "New location",
        attributes: baseAttrs,
      };
    case "relationship":
      return { kind: "relationship", id, attributes: baseAttrs };
    case "event":
      return { kind: "event", id, attributes: baseAttrs };
    case "lore":
      return { kind: "lore", id, attributes: baseAttrs };
  }
}

function EntityRow({
  entity,
  entities,
  concepts,
  language,
  expanded,
  placing,
  onToggle,
  onPlace,
  onUpdate,
  onDelete,
}: {
  entity: Entity;
  entities: Entity[];
  concepts: Concept[];
  language: SceneLanguage;
  expanded: boolean;
  placing: boolean;
  onToggle: () => void;
  onPlace: () => void;
  onUpdate: (patch: Partial<Entity>) => void;
  onDelete: () => void;
}) {
  const headerLabel =
    entity.name_local || entity.name_en || entity.id;
  const dir = dirOf(language);

  return (
    <div className={`entity-row entity-${entity.kind} ${expanded ? "expanded" : ""}`}>
      <header className="entity-row-header" onClick={onToggle}>
        <span className={`entity-kind-badge kind-${entity.kind}`}>
          {KIND_LABELS[entity.kind]}
        </span>
        <span className="entity-name" dir={dir}>
          {headerLabel}
        </span>
        <code className="entity-id">{entity.id}</code>
        <span className="entity-toggle">{expanded ? "▾" : "▸"}</span>
      </header>

      {expanded && (
        <div className="entity-row-body">
          <label className="field">
            <span className="field-label">id</span>
            <input
              type="text"
              value={entity.id}
              onChange={(e) =>
                onUpdate({
                  id: e.target.value.replace(/[^a-z0-9_-]+/gi, "_").toLowerCase(),
                })
              }
            />
          </label>

          {(entity.kind === "npc" ||
            entity.kind === "object" ||
            entity.kind === "location") && (
            <div className="scene-form-row">
              <label className="field">
                <span className="field-label">{language.name} name</span>
                <input
                  type="text"
                  dir={dir}
                  value={entity.name_local ?? ""}
                  onChange={(e) => onUpdate({ name_local: e.target.value } as Partial<Entity>)}
                />
              </label>
              <label className="field">
                <span className="field-label">English name</span>
                <input
                  type="text"
                  value={entity.name_en ?? ""}
                  onChange={(e) => onUpdate({ name_en: e.target.value } as Partial<Entity>)}
                />
              </label>
            </div>
          )}

          {entity.kind === "npc" && (
            <NPCFields
              npc={entity}
              entities={entities}
              concepts={concepts}
              language={language}
              onUpdate={onUpdate}
              onPlace={onPlace}
              placing={placing}
            />
          )}

          {entity.kind === "object" && (
            <ObjectFields object={entity} onUpdate={onUpdate} onPlace={onPlace} placing={placing} />
          )}

          <div className="entity-attributes-section">
            <h4>Attributes</h4>
            <p className="field-hint">
              Curator-defined key-value pairs. Prefix a key with <code>_</code>{" "}
              to make it private (only this entity sees it in its own prompt).
            </p>
            <AttributeEditor
              attributes={entity.attributes}
              onChange={(attrs) => onUpdate({ attributes: attrs } as Partial<Entity>)}
              suggested={SUGGESTED_ATTRIBUTES[entity.kind]}
            />
          </div>

          <div className="entity-row-actions">
            <button type="button" className="btn-ghost" onClick={onDelete}>
              Delete entity
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function NPCFields({
  npc,
  entities,
  concepts,
  language,
  onUpdate,
  onPlace,
  placing,
}: {
  npc: NPCEntity;
  entities: Entity[];
  concepts: Concept[];
  language: SceneLanguage;
  onUpdate: (patch: Partial<Entity>) => void;
  onPlace: () => void;
  placing: boolean;
}) {
  const otherEntityIds = entities
    .filter((e) => e.id !== npc.id)
    .map((e) => e.id);

  return (
    <>
      <div className="scene-form-row">
        <label className="field">
          <span className="field-label">Archetype</span>
          <select
            value={npc.archetype}
            onChange={(e) =>
              onUpdate({ archetype: e.target.value as NPCArchetype } as Partial<Entity>)
            }
          >
            {ARCHETYPES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Disposition</span>
          <select
            value={npc.disposition}
            onChange={(e) =>
              onUpdate({ disposition: e.target.value as NPCDisposition } as Partial<Entity>)
            }
          >
            {DISPOSITIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="field">
        <span className="field-label">Theme</span>
        <div className="theme-swatches">
          {THEME_PRESETS.map((p) => {
            const active = p.theme.primary === npc.theme.primary;
            return (
              <button
                key={p.name}
                type="button"
                className={`theme-swatch ${active ? "active" : ""}`}
                style={{ background: p.theme.primary }}
                onClick={() => onUpdate({ theme: p.theme } as Partial<Entity>)}
                title={p.name}
              />
            );
          })}
        </div>
      </label>

      <label className="field">
        <span className="field-label">Position on map</span>
        <button
          type="button"
          className={`btn-secondary ${placing ? "active" : ""}`}
          onClick={onPlace}
        >
          {placing
            ? "Click the map…"
            : `Move (currently ${npc.position.x}, ${npc.position.y})`}
        </button>
      </label>

      <label className="field">
        <span className="field-label">Watching for (concept ids — space-separated)</span>
        <input
          type="text"
          value={npc.watching_for.join(" ")}
          onChange={(e) =>
            onUpdate({
              watching_for: e.target.value.split(/\s+/).filter(Boolean),
            } as Partial<Entity>)
          }
          placeholder="e.g. yaels_secret"
          list={`watch-list-${npc.id}`}
        />
        <datalist id={`watch-list-${npc.id}`}>
          {concepts.map((c) => (
            <option key={c.id} value={c.id} />
          ))}
        </datalist>
        <p className="field-hint">
          Concepts this NPC listens for in the player's messages. The model can only mark recognized_concepts from this list.
        </p>
      </label>

      <label className="field">
        <span className="field-label">Can reveal (concept ids — space-separated)</span>
        <input
          type="text"
          value={(npc.can_reveal ?? []).join(" ")}
          onChange={(e) =>
            onUpdate({
              can_reveal: e.target.value.split(/\s+/).filter(Boolean),
            } as Partial<Entity>)
          }
          placeholder="e.g. frequency_142_8"
          list={`reveal-list-${npc.id}`}
        />
        <datalist id={`reveal-list-${npc.id}`}>
          {concepts.map((c) => (
            <option key={c.id} value={c.id} />
          ))}
        </datalist>
        <p className="field-hint">
          Concepts this NPC may share with the player in their replies. When the model marks one as revealed, it appears in the player's "Learned" panel and the export.
        </p>
      </label>

      <OpenerFields npc={npc} language={language} onUpdate={onUpdate} />

      <label className="field">
        <span className="field-label">Knows about (entity ids — space-separated, leave empty for "everyone except itself")</span>
        <input
          type="text"
          value={npc.knows_about.join(" ")}
          onChange={(e) =>
            onUpdate({
              knows_about: e.target.value.split(/\s+/).filter(Boolean),
            } as Partial<Entity>)
          }
          placeholder=""
          list={`entities-list-${npc.id}`}
        />
        <datalist id={`entities-list-${npc.id}`}>
          {otherEntityIds.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        <p className="field-hint">
          Entity ids whose public attributes get injected into this NPC's prompt.
        </p>
      </label>

      <details className="mocks-section">
        <summary>🧪 Mock responses ({npc.mock_responses?.length ?? 0})</summary>
        <p className="field-hint">
          Optional canned responses for testing. The play screen has a globally available "Mock mode" toggle that uses these instead of the LLM. Whether the player used mock mode is captured in the export.
        </p>
        <MockResponseList
          npc={npc}
          concepts={concepts}
          language={language}
          onChange={(mock_responses) =>
            onUpdate({ mock_responses } as Partial<Entity>)
          }
        />
      </details>
    </>
  );
}

const MOODS: Mood[] = [
  "neutral",
  "happy",
  "suspicious",
  "annoyed",
  "surprised",
  "thinking",
];

function OpenerFields({
  npc,
  language,
  onUpdate,
}: {
  npc: NPCEntity;
  language: SceneLanguage;
  onUpdate: (patch: Partial<Entity>) => void;
}) {
  const dir = dirOf(language);
  const canReveal = npc.can_reveal ?? [];

  const toggleReveal = (cid: string) => {
    const curr = new Set(npc.opener_reveals ?? []);
    if (curr.has(cid)) curr.delete(cid);
    else curr.add(cid);
    onUpdate({ opener_reveals: [...curr] } as Partial<Entity>);
  };

  return (
    <div className="opener-section">
      <div className="scene-form-row">
        <label className="field">
          <span className="field-label">Opener ({language.name}) — required</span>
          <textarea
            dir={dir}
            rows={2}
            value={npc.opener_local ?? ""}
            onChange={(e) =>
              onUpdate({ opener_local: e.target.value } as Partial<Entity>)
            }
            placeholder="What this NPC says the first time the player opens a chat with them. Carry the directional hook."
          />
        </label>
        <label className="field">
          <span className="field-label">Opener (English) — optional gloss</span>
          <textarea
            rows={2}
            value={npc.opener_en ?? ""}
            onChange={(e) =>
              onUpdate({ opener_en: e.target.value } as Partial<Entity>)
            }
            placeholder="Translation for the teacher's export + show-translation button."
          />
        </label>
      </div>
      <p className="field-hint">
        Fires once per NPC on the first SPACE press. No LLM call — it's static scene data. Short (1–2 sentences), in-character, telegraphs what this NPC wants/notices/is waiting for.
      </p>

      <div className="scene-form-row">
        <label className="field">
          <span className="field-label">Opener mood (defaults to initial_mood)</span>
          <select
            value={npc.opener_mood ?? ""}
            onChange={(e) =>
              onUpdate({
                opener_mood: (e.target.value || undefined) as Mood | undefined,
              } as Partial<Entity>)
            }
          >
            <option value="">(use initial_mood: {npc.initial_mood})</option>
            {MOODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>

      {canReveal.length > 0 && (
        <label className="field">
          <span className="field-label">Opener reveals (subset of can_reveal) — rare</span>
          <div className="opener-reveals-checks">
            {canReveal.map((cid) => (
              <label key={cid} className="checkbox-row">
                <input
                  type="checkbox"
                  checked={(npc.opener_reveals ?? []).includes(cid)}
                  onChange={() => toggleReveal(cid)}
                />
                <code>{cid}</code>
              </label>
            ))}
          </div>
          <p className="field-hint">
            Use only when the NPC's opener itself delivers content — e.g. a recipient telegraphing exactly what they're waiting on. Normally leave empty.
          </p>
        </label>
      )}
    </div>
  );
}

function ObjectFields({
  object,
  onUpdate,
  onPlace,
  placing,
}: {
  object: ObjectEntity;
  onUpdate: (patch: Partial<Entity>) => void;
  onPlace: () => void;
  placing: boolean;
}) {
  const isOnTile = object.initial_location.kind === "tile";

  return (
    <>
      <label className="field">
        <span className="field-label">Visible on map</span>
        <input
          type="checkbox"
          checked={object.visible_to_player}
          onChange={(e) =>
            onUpdate({ visible_to_player: e.target.checked } as Partial<Entity>)
          }
        />
      </label>

      {isOnTile && (
        <label className="field">
          <span className="field-label">Starts at</span>
          <button
            type="button"
            className={`btn-secondary ${placing ? "active" : ""}`}
            onClick={onPlace}
          >
            {placing
              ? "Click the map…"
              : object.initial_location.kind === "tile"
                ? `Move (tile ${object.initial_location.pos.x}, ${object.initial_location.pos.y})`
                : "Move"}
          </button>
        </label>
      )}
    </>
  );
}

// Re-export for convenience.
export type { LocationEntity, LoreEntity, EventEntity, RelationshipEntity };
