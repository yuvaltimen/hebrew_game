import { useState } from "react";
import type { LevelDefinition } from "../types";
import { deleteLevel } from "../api/levels";

interface Props {
  levels: LevelDefinition[];
  onPlay: (id: string) => void;
  onEdit: (id: string) => void;
  onNew: () => void;
  onRefresh: () => void;
}

export function StartScreen({ levels, onPlay, onEdit, onNew, onRefresh }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    if (!confirm(`Delete level "${id}"? This cannot be undone.`)) return;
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

  return (
    <div className="start-screen">
      <header className="start-header">
        <h1>Hebrew Game</h1>
        <p className="start-tagline">
          Walk up to people. Talk in Hebrew. Get things done.
        </p>
      </header>

      <section className="level-list">
        <div className="level-list-header">
          <h2>Levels</h2>
          <button type="button" className="btn-primary" onClick={onNew}>
            + New level
          </button>
        </div>

        {levels.length === 0 && (
          <div className="empty-state">
            No levels yet. Create one to get started.
          </div>
        )}

        <div className="level-grid">
          {levels.map((level) => (
            <article key={level.id} className="level-card">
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
                  {level.npcs.length} NPC{level.npcs.length === 1 ? "" : "s"}
                </span>
                <span className="level-card-chip">
                  {gradingLabel(level)}
                </span>
              </div>
              <div className="level-card-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => onPlay(level.id)}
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
          ))}
        </div>
      </section>
    </div>
  );
}

function gradingLabel(level: LevelDefinition): string {
  switch (level.grading.type) {
    case "fact_delivered":
      return "Social puzzle";
    case "vocabulary_used":
      return "Vocabulary";
    case "free_play":
      return "Free play";
  }
}
