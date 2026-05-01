import { useEffect, useState } from "react";
import type { SceneDefinition } from "../types";
import { deleteLevel } from "../api/levels";

const PLAYER_NAME_KEY = "playerName";

export function loadPlayerName(): string {
  try {
    return localStorage.getItem(PLAYER_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function savePlayerName(name: string): void {
  try {
    if (name) localStorage.setItem(PLAYER_NAME_KEY, name);
    else localStorage.removeItem(PLAYER_NAME_KEY);
  } catch {
    /* ignore */
  }
}

interface Props {
  levels: SceneDefinition[];
  onPlay: (id: string, playerName: string) => void;
  onEdit: (id: string) => void;
  onNew: () => void;
  onRefresh: () => void;
}

export function StartScreen({ levels, onPlay, onEdit, onNew, onRefresh }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());

  useEffect(() => {
    savePlayerName(playerName.trim());
  }, [playerName]);

  const handleDelete = async (id: string) => {
    if (!confirm(`Delete scene "${id}"? This cannot be undone.`)) return;
    setBusyId(id);
    try {
      await deleteLevel(id);
      await onRefresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const trimmedName = playerName.trim();
  const canPlay = trimmedName.length > 0;

  return (
    <div className="start-screen">
      <header className="start-header">
        <h1>‏השכונה</h1>
        <p className="start-tagline">
          Practice your ‏עברית in real world scenarios - online!
        </p>

        <div className="player-name-row">
          <label className="field">
            <span className="field-label">Your name (shown to your teacher in the export)</span>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="e.g. Yuval, מאיה, Class 7B - Avi"
            />
          </label>
        </div>
      </header>

      <section className="level-list">
        <div className="level-list-header">
          <h2>Scenes</h2>
          <button type="button" className="btn-primary" onClick={onNew}>
            + New scene
          </button>
        </div>

        {levels.length === 0 && (
          <div className="empty-state">
            No scenes yet. Create one to get started.
          </div>
        )}

        <div className="level-grid">
          {levels.map((level) => {
            const npcCount = level.entities.filter((e) => e.kind === "npc").length;
            const entityCount = level.entities.length;
            return (
              <article key={level.id} className="level-card">
                <div className="level-card-difficulty-row">
                  <span
                    className={`level-card-chip difficulty-chip difficulty-${level.difficulty ?? "intermediate"}`}
                  >
                    {level.difficulty ?? "intermediate"}
                  </span>
                </div>
                <header className="level-card-header">
                  <h3 dir="rtl">{level.title_he}</h3>
                  <span className="level-card-en">{level.title_en}</span>
                </header>
                <p className="level-card-objective" dir="rtl">
                  {level.objective_he}
                </p>
                <p className="level-card-objective-en">{level.objective_en}</p>
                <div className="level-card-meta">
                  <span className="level-card-chip">
                    {npcCount} NPC{npcCount === 1 ? "" : "s"}
                  </span>
                  <span className="level-card-chip">
                    {entityCount} entit{entityCount === 1 ? "y" : "ies"}
                  </span>
                  <span className="level-card-chip">
                    {level.triggers.length} trigger{level.triggers.length === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="level-card-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onPlay(level.id, trimmedName)}
                    disabled={!canPlay}
                    title={canPlay ? "" : "Enter your name above to play"}
                  >
                    Play
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onEdit(level.id)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={busyId === level.id}
                    onClick={() => handleDelete(level.id)}
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
