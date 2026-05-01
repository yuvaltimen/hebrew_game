import { useCallback, useEffect, useRef, useState } from "react";
import { MapEditor, type EditorTool } from "../components/editor/MapEditor";
import { NPCList } from "../components/editor/NPCList";
import { FactList } from "../components/editor/FactList";
import { ObjectiveForm } from "../components/editor/ObjectiveForm";
import { createLevel, getLevel, updateLevel } from "../api/levels";
import { THEME_PRESETS } from "../types";
import type { LevelDefinition, NPCDefinition, Fact, TileType } from "../types";

interface Props {
  // Null when creating a new level.
  levelId: string | null;
  existingIds: string[];
  onSaved: (id: string) => void;
  onExit: () => Promise<void> | void;
  onPlayTest: (id: string) => void;
}

export function Editor({ levelId, existingIds, onSaved, onExit, onPlayTest }: Props) {
  const [draft, setDraft] = useState<LevelDefinition | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tool, setTool] = useState<EditorTool>({ kind: "paint", tile: "stone" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  // existingIds is only consulted at initial-load time (to pick a unique slug
  // for a brand-new draft). If we put it in the effect's dep array, the parent
  // re-creating the array on every render would re-fire the load — which on a
  // saved level would re-fetch and clobber any in-flight edits.
  const existingIdsRef = useRef(existingIds);
  existingIdsRef.current = existingIds;

  // Load existing or seed a fresh draft.
  useEffect(() => {
    if (levelId === null) {
      setDraft(blankLevel(existingIdsRef.current));
      setDirty(true); // brand-new, never saved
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

  const update = useCallback(<K extends keyof LevelDefinition>(
    patch: Partial<LevelDefinition>,
  ) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
  }, []);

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

  const handleNPCPositionChange = useCallback(
    (npcId: string, x: number, y: number) => {
      setDraft((d) => {
        if (!d) return d;
        return {
          ...d,
          npcs: d.npcs.map((n) =>
            n.id === npcId ? { ...n, position: { x, y } } : n,
          ),
        };
      });
      setDirty(true);
    },
    [],
  );

  const handleNPCsChange = useCallback((next: NPCDefinition[]) => {
    setDraft((d) => (d ? { ...d, npcs: next } : d));
    setDirty(true);
  }, []);

  const handleFactsChange = useCallback((next: Fact[]) => {
    setDraft((d) => (d ? { ...d, facts: next } : d));
    setDirty(true);
  }, []);

  const handleSave = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    setSaveError(null);
    try {
      const isNew = levelId === null;
      if (isNew) {
        await createLevel(draft);
      } else {
        await updateLevel(draft);
      }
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
      // Save before testing — playing an unsaved draft would diverge from disk.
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
        <p className="app-error">Couldn't load level: {loadError}</p>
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
              onChange={(e) =>
                update({ id: slugify(e.target.value) })
              }
              disabled={levelId !== null}
              title={
                levelId !== null
                  ? "Cannot rename existing levels"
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
            disabled={saving || draft.npcs.length === 0}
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
            level={draft}
            tool={tool}
            onTileChange={handleTileChange}
            onSpawnChange={handleSpawnChange}
            onNPCPositionChange={handleNPCPositionChange}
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
                  title={`Paint ${t}`}
                >
                  {t}
                </button>
              ))}
              <button
                type="button"
                className={`brush ${tool.kind === "spawn" ? "active" : ""} brush-spawn`}
                onClick={() => setTool({ kind: "spawn" })}
                title="Set player spawn"
              >
                ⚐ spawn
              </button>
            </div>
            <p className="hint-text">
              {tool.kind === "paint" &&
                "Click or drag the map to paint tiles."}
              {tool.kind === "spawn" && "Click the map to set the player's spawn point."}
              {tool.kind === "place_npc" &&
                `Click the map to position ${tool.npcId}, or click a brush to cancel.`}
            </p>
          </Section>

          <Section title="Objective">
            <ObjectiveForm
              level={draft}
              onChange={(patch) => update(patch)}
            />
          </Section>

          <Section title={`NPCs (${draft.npcs.length})`}>
            <NPCList
              npcs={draft.npcs}
              facts={draft.facts}
              onChange={handleNPCsChange}
              onPlace={(id) => setTool({ kind: "place_npc", npcId: id })}
              activePlacementId={
                tool.kind === "place_npc" ? tool.npcId : null
              }
            />
          </Section>

          <Section title={`Facts (${draft.facts.length})`}>
            <FactList facts={draft.facts} onChange={handleFactsChange} />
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

function blankLevel(existingIds: string[]): LevelDefinition {
  let id = "new_level";
  let n = 2;
  while (existingIds.includes(id)) {
    id = `new_level_${n++}`;
  }
  // Default 20×12 stone map with wall border.
  const W = 20;
  const H = 12;
  const tiles = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) =>
      x === 0 || y === 0 || x === W - 1 || y === H - 1 ? "wall" as const : "stone" as const,
    ),
  );
  return {
    id,
    title_he: "",
    title_en: "Untitled level",
    objective_he: "",
    objective_en: "",
    tiles,
    spawn: { x: Math.floor(W / 2), y: Math.floor(H / 2) },
    npcs: [],
    facts: [],
    grading: { type: "free_play" },
  };
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64) || "untitled";
}

// Re-export THEME_PRESETS so editor sub-components can import from here without
// reaching back into types. (Optional sugar; safe to remove.)
export { THEME_PRESETS };
