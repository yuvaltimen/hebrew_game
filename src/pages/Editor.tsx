import { useCallback, useEffect, useRef, useState } from "react";
import { MapEditor, type EditorTool } from "../components/editor/MapEditor";
import { EntityList } from "../components/editor/EntityList";
import { ConceptList } from "../components/editor/ConceptList";
import { TriggerList } from "../components/editor/TriggerList";
import { SceneForm } from "../components/editor/SceneForm";
import { createLevel, getLevel, updateLevel } from "../api/levels";
import type {
  Concept,
  Entity,
  SceneDefinition,
  TileType,
  Trigger,
} from "../types";

interface Props {
  levelId: string | null;
  existingIds: string[];
  onSaved: (id: string) => void;
  onExit: () => Promise<void> | void;
  onPlayTest: (id: string) => void;
}

export function Editor({ levelId, existingIds, onSaved, onExit, onPlayTest }: Props) {
  const [draft, setDraft] = useState<SceneDefinition | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tool, setTool] = useState<EditorTool>({ kind: "paint", tile: "stone" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const existingIdsRef = useRef(existingIds);
  existingIdsRef.current = existingIds;

  useEffect(() => {
    if (levelId === null) {
      setDraft(blankScene(existingIdsRef.current));
      setDirty(true);
      return;
    }
    let cancelled = false;
    getLevel(levelId)
      .then((l) => {
        if (!cancelled) setDraft(l);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [levelId]);

  const update = useCallback(
    (patch: Partial<SceneDefinition>) => {
      setDraft((d) => (d ? { ...d, ...patch } : d));
      setDirty(true);
    },
    [],
  );

  const handleTileChange = useCallback((x: number, y: number, tile: TileType) => {
    setDraft((d) => {
      if (!d) return d;
      if (d.tiles[y]?.[x] === tile) return d;
      const tiles = d.tiles.map((row, ry) =>
        ry === y ? row.map((c, rx) => (rx === x ? tile : c)) : row,
      );
      return { ...d, tiles };
    });
    setDirty(true);
  }, []);

  const handleSpawnChange = useCallback((x: number, y: number) => {
    setDraft((d) => (d ? { ...d, spawn: { x, y } } : d));
    setDirty(true);
  }, []);

  const handleEntityPlace = useCallback(
    (entityId: string, x: number, y: number) => {
      setDraft((d) => {
        if (!d) return d;
        return {
          ...d,
          entities: d.entities.map((e) => {
            if (e.id !== entityId) return e;
            if (e.kind === "npc") return { ...e, position: { x, y } };
            if (e.kind === "object")
              return { ...e, initial_location: { kind: "tile" as const, pos: { x, y } } };
            return e;
          }),
        };
      });
      setDirty(true);
    },
    [],
  );

  const handleEntitiesChange = useCallback((next: Entity[]) => {
    setDraft((d) => (d ? { ...d, entities: next } : d));
    setDirty(true);
  }, []);

  const handleConceptsChange = useCallback((next: Concept[]) => {
    setDraft((d) => (d ? { ...d, concepts: next } : d));
    setDirty(true);
  }, []);

  const handleTriggersChange = useCallback((next: Trigger[]) => {
    setDraft((d) => (d ? { ...d, triggers: next } : d));
    setDirty(true);
  }, []);

  const handleSave = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    setSaveError(null);
    try {
      const isNew = levelId === null;
      if (isNew) await createLevel(draft);
      else await updateLevel(draft);
      setDirty(false);
      onSaved(draft.id);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }, [draft, levelId, onSaved]);

  const handleTestPlay = useCallback(async () => {
    if (!draft) return;
    if (dirty) {
      try {
        await handleSave();
      } catch {
        return;
      }
    }
    onPlayTest(draft.id);
  }, [draft, dirty, handleSave, onPlayTest]);

  if (loadError) {
    return (
      <div className="app-loading">
        <p className="app-error">Couldn't load scene: {loadError}</p>
        <button type="button" onClick={onExit}>
          Back
        </button>
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="app-loading">
        <p>Loading…</p>
      </div>
    );
  }

  const npcCount = draft.entities.filter((e) => e.kind === "npc").length;

  return (
    <div className="editor">
      <header className="editor-header">
        <button className="btn-ghost" type="button" onClick={onExit}>
          ← Back
        </button>
        <div className="editor-titles">
          <input
            type="text"
            dir="rtl"
            className="editor-title-he"
            value={draft.title_he}
            onChange={(e) => update({ title_he: e.target.value })}
            placeholder="כותרת"
          />
          <input
            type="text"
            className="editor-title-en"
            value={draft.title_en}
            onChange={(e) => update({ title_en: e.target.value })}
            placeholder="English title"
          />
        </div>
        <div className="editor-id">
          <label>
            id:
            <input
              type="text"
              value={draft.id}
              onChange={(e) => update({ id: slugify(e.target.value) })}
              disabled={levelId !== null}
              title={
                levelId !== null
                  ? "Cannot rename existing scenes"
                  : "Lowercase, alphanumeric, dashes/underscores"
              }
            />
          </label>
        </div>
        <div className="editor-actions">
          {saveError && <span className="editor-error">{saveError}</span>}
          {dirty && !saving && <span className="editor-dirty">unsaved</span>}
          <button
            type="button"
            className="btn-secondary"
            onClick={handleTestPlay}
            disabled={saving || npcCount === 0}
          >
            Save & Test
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSave}
            disabled={saving || !dirty}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </header>

      <div className="editor-body">
        <div className="editor-map-wrap">
          <MapEditor
            scene={draft}
            tool={tool}
            onTileChange={handleTileChange}
            onSpawnChange={handleSpawnChange}
            onEntityPlace={handleEntityPlace}
            onToolChange={setTool}
          />
        </div>

        <aside className="editor-panel">
          <Section title="Tools">
            <div className="brush-row">
              {(["stone", "grass", "wall", "water"] as TileType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`brush ${
                    tool.kind === "paint" && tool.tile === t ? "active" : ""
                  } brush-${t}`}
                  onClick={() => setTool({ kind: "paint", tile: t })}
                >
                  {t}
                </button>
              ))}
              <button
                type="button"
                className={`brush ${tool.kind === "spawn" ? "active" : ""} brush-spawn`}
                onClick={() => setTool({ kind: "spawn" })}
              >
                ⚐ spawn
              </button>
            </div>
            <p className="hint-text">
              {tool.kind === "paint" && "Click or drag the map to paint tiles."}
              {tool.kind === "spawn" && "Click the map to set the player's spawn."}
              {tool.kind === "place_entity" &&
                `Click the map to position ${tool.entityId}, or click a brush to cancel.`}
            </p>
          </Section>

          <Section title="Scene">
            <SceneForm scene={draft} onChange={update} />
          </Section>

          <Section title={`Entities (${draft.entities.length})`}>
            <EntityList
              entities={draft.entities}
              concepts={draft.concepts}
              onChange={handleEntitiesChange}
              onPlace={(id) => setTool({ kind: "place_entity", entityId: id })}
              activePlacementId={
                tool.kind === "place_entity" ? tool.entityId : null
              }
            />
          </Section>

          <Section title={`Concepts (${draft.concepts.length})`}>
            <ConceptList concepts={draft.concepts} onChange={handleConceptsChange} />
          </Section>

          <Section title={`Triggers (${draft.triggers.length})`}>
            <TriggerList
              triggers={draft.triggers}
              entities={draft.entities}
              concepts={draft.concepts}
              onChange={handleTriggersChange}
            />
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="editor-section">
      <h3>{title}</h3>
      <div className="editor-section-body">{children}</div>
    </section>
  );
}

function blankScene(existingIds: string[]): SceneDefinition {
  let id = "new_scene";
  let n = 2;
  while (existingIds.includes(id)) id = `new_scene_${n++}`;
  const W = 20;
  const H = 12;
  const tiles = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) =>
      x === 0 || y === 0 || x === W - 1 || y === H - 1
        ? ("wall" as const)
        : ("stone" as const),
    ),
  );
  return {
    id,
    version: 2,
    title_he: "",
    title_en: "Untitled scene",
    objective_he: "",
    objective_en: "",
    success_criteria: [],
    scene: {
      setting_description: "",
      era: "",
      register: "",
      atmosphere: "",
    },
    tiles,
    spawn: { x: Math.floor(W / 2), y: Math.floor(H / 2) },
    entities: [],
    concepts: [],
    triggers: [],
  };
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64) || "untitled"
  );
}
