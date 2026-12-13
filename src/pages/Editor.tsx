import { useCallback, useEffect, useRef, useState } from "react";
import { MapEditor, type EditorTool } from "../components/editor/MapEditor";
import { EntityList } from "../components/editor/EntityList";
import { ConceptList } from "../components/editor/ConceptList";
import { TriggerList } from "../components/editor/TriggerList";
import { SceneForm } from "../components/editor/SceneForm";
import { createLevel, getLevel, updateLevel } from "../api/levels";
import {
  DEFAULT_LANGUAGE,
  TILE_TYPES,
  type Concept,
  type Entity,
  type SceneDefinition,
  type TileType,
  type Trigger,
} from "../types";
import { dirOf } from "../i18n";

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
  const [zoom, setZoom] = useState(1);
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

  const handleResize = useCallback((newW: number, newH: number) => {
    setDraft((d) => {
      if (!d) return d;
      const w = d.tiles[0]?.length ?? 0;
      const h = d.tiles.length;
      if (w === newW && h === newH) return d;
      const tiles: TileType[][] = Array.from({ length: newH }, (_, y) =>
        Array.from({ length: newW }, (_, x) => {
          // Preserve existing tile if in the previous bounds.
          if (y < h && x < (d.tiles[y]?.length ?? 0)) return d.tiles[y][x];
          // New cells become wall on the perimeter, stone interior.
          return x === 0 || y === 0 || x === newW - 1 || y === newH - 1
            ? "wall"
            : "stone";
        }),
      );
      // Pin the original perimeter so old "edges" don't become floor when growing.
      // (Only enforced when growing — shrinking trims them away anyway.)
      if (newW > w || newH > h) {
        for (let y = 0; y < newH; y++) {
          for (let x = 0; x < newW; x++) {
            if (x === 0 || y === 0 || x === newW - 1 || y === newH - 1) {
              tiles[y][x] = "wall";
            }
          }
        }
      }
      const clampX = (n: number) => Math.max(1, Math.min(newW - 2, n));
      const clampY = (n: number) => Math.max(1, Math.min(newH - 2, n));
      const spawn = { x: clampX(d.spawn.x), y: clampY(d.spawn.y) };
      const entities = d.entities.map((e) => {
        if (e.kind === "npc") {
          return {
            ...e,
            position: { x: clampX(e.position.x), y: clampY(e.position.y) },
          };
        }
        if (e.kind === "object" && e.initial_location.kind === "tile") {
          return {
            ...e,
            initial_location: {
              kind: "tile" as const,
              pos: {
                x: clampX(e.initial_location.pos.x),
                y: clampY(e.initial_location.pos.y),
              },
            },
          };
        }
        return e;
      });
      return { ...d, tiles, spawn, entities };
    });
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
            dir={dirOf(draft)}
            className="editor-title-local"
            value={draft.title_local}
            onChange={(e) => update({ title_local: e.target.value })}
            placeholder={`Title in ${draft.language?.name ?? "target language"}`}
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
          <ZoomControl zoom={zoom} onZoom={setZoom} />
          <MapEditor
            scene={draft}
            tool={tool}
            zoom={zoom}
            onTileChange={handleTileChange}
            onSpawnChange={handleSpawnChange}
            onEntityPlace={handleEntityPlace}
            onToolChange={setTool}
          />
        </div>

        <aside className="editor-panel">
          <Section title="Tools">
            <div className="brush-row">
              {TILE_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`brush ${
                    tool.kind === "paint" && tool.tile === t ? "active" : ""
                  } brush-${t}`}
                  onClick={() => setTool({ kind: "paint", tile: t })}
                  title={t}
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
            <MapSizeControls
              width={draft.tiles[0]?.length ?? 0}
              height={draft.tiles.length}
              onResize={handleResize}
            />
          </Section>

          <Section title="Scene">
            <SceneForm scene={draft} onChange={update} />
          </Section>

          <Section title={`Entities (${draft.entities.length})`}>
            <EntityList
              entities={draft.entities}
              concepts={draft.concepts}
              language={draft.language}
              onChange={handleEntitiesChange}
              onPlace={(id) => setTool({ kind: "place_entity", entityId: id })}
              activePlacementId={
                tool.kind === "place_entity" ? tool.entityId : null
              }
            />
          </Section>

          <Section title={`Concepts (${draft.concepts.length})`}>
            <ConceptList
              concepts={draft.concepts}
              language={draft.language}
              onChange={handleConceptsChange}
            />
          </Section>

          <Section title={`Triggers (${draft.triggers.length})`}>
            <TriggerList
              triggers={draft.triggers}
              entities={draft.entities}
              concepts={draft.concepts}
              language={draft.language}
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

const MIN_DIM = 6;
const MAX_DIM = 50;
const ZOOM_STOPS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function ZoomControl({
  zoom,
  onZoom,
}: {
  zoom: number;
  onZoom: (z: number) => void;
}) {
  const step = (dir: 1 | -1) => {
    const i = ZOOM_STOPS.findIndex((s) => Math.abs(s - zoom) < 0.01);
    const cur = i === -1 ? ZOOM_STOPS.indexOf(1) : i;
    const next = Math.max(0, Math.min(ZOOM_STOPS.length - 1, cur + dir));
    onZoom(ZOOM_STOPS[next]);
  };
  return (
    <div className="editor-zoom" role="group" aria-label="Zoom">
      <button
        type="button"
        onClick={() => step(-1)}
        disabled={zoom <= ZOOM_STOPS[0] + 0.01}
        title="Zoom out"
        aria-label="Zoom out"
      >
        −
      </button>
      <button
        type="button"
        className="editor-zoom-label"
        onClick={() => onZoom(1)}
        title="Reset zoom to 100%"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        onClick={() => step(1)}
        disabled={zoom >= ZOOM_STOPS[ZOOM_STOPS.length - 1] - 0.01}
        title="Zoom in"
        aria-label="Zoom in"
      >
        +
      </button>
    </div>
  );
}

function MapSizeControls({
  width,
  height,
  onResize,
}: {
  width: number;
  height: number;
  onResize: (w: number, h: number) => void;
}) {
  const [w, setW] = useState(String(width));
  const [h, setH] = useState(String(height));

  // If a resize happens elsewhere (or initial load), sync local drafts.
  useEffect(() => setW(String(width)), [width]);
  useEffect(() => setH(String(height)), [height]);

  const commit = () => {
    const nw = clamp(parseInt(w, 10), MIN_DIM, MAX_DIM);
    const nh = clamp(parseInt(h, 10), MIN_DIM, MAX_DIM);
    setW(String(nw));
    setH(String(nh));
    if (nw !== width || nh !== height) onResize(nw, nh);
  };

  const bump = (axis: "w" | "h", delta: number) => {
    const nw = axis === "w" ? clamp(width + delta, MIN_DIM, MAX_DIM) : width;
    const nh = axis === "h" ? clamp(height + delta, MIN_DIM, MAX_DIM) : height;
    if (nw !== width || nh !== height) onResize(nw, nh);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      (e.target as HTMLInputElement).blur();
    }
  };

  return (
    <div className="map-size-row">
      <span className="field-label">Map size</span>
      <div className="map-size-inputs">
        <div className="map-size-stepper">
          <button
            type="button"
            onClick={() => bump("w", -1)}
            disabled={width <= MIN_DIM}
            aria-label="Decrease width"
            title="Decrease width"
          >
            −
          </button>
          <input
            type="number"
            min={MIN_DIM}
            max={MAX_DIM}
            value={w}
            onChange={(e) => setW(e.target.value)}
            onBlur={commit}
            onKeyDown={onKeyDown}
            aria-label="Width"
          />
          <button
            type="button"
            onClick={() => bump("w", 1)}
            disabled={width >= MAX_DIM}
            aria-label="Increase width"
            title="Increase width"
          >
            +
          </button>
        </div>
        <span className="map-size-x">×</span>
        <div className="map-size-stepper">
          <button
            type="button"
            onClick={() => bump("h", -1)}
            disabled={height <= MIN_DIM}
            aria-label="Decrease height"
            title="Decrease height"
          >
            −
          </button>
          <input
            type="number"
            min={MIN_DIM}
            max={MAX_DIM}
            value={h}
            onChange={(e) => setH(e.target.value)}
            onBlur={commit}
            onKeyDown={onKeyDown}
            aria-label="Height"
          />
          <button
            type="button"
            onClick={() => bump("h", 1)}
            disabled={height >= MAX_DIM}
            aria-label="Increase height"
            title="Increase height"
          >
            +
          </button>
        </div>
        <span className="map-size-unit">tiles</span>
      </div>
      <p className="field-hint">
        Use ± to grow/shrink one row or column. New edges fill with walls;
        shrinking clamps spawn and entity positions back inside.
      </p>
    </div>
  );
}

function clamp(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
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
    language: { ...DEFAULT_LANGUAGE },
    title_local: "",
    title_en: "Untitled scene",
    objective_local: "",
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
