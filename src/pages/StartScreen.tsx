import { useEffect, useState, type ChangeEvent } from "react";
import type { SceneDefinition } from "../types";
import { createLevel, deleteLevel, updateLevel } from "../api/levels";
import { validateScene } from "../scene/validate";
import { dirOf } from "../i18n";

const PLAYER_NAME_KEY = "playerName";

export function loadPlayerName(): string {
  try {
    return localStorage.getItem(PLAYER_NAME_KEY) ?? "PLAYER_1";
  } catch {
    return "PLAYER_1";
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
  const [importOpen, setImportOpen] = useState(false);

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
        <h1>The Language Game</h1>
        <p className="start-tagline">
          Practice a new language in real world scenarios — online!
        </p>

        <div className="player-name-row">
          <label className="field">
            <span className="field-label">Your name (shown to your teacher in the export)</span>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Your name here..."
            />
          </label>
        </div>
      </header>

      <section className="level-list">
        <div className="level-list-header">
          <h2>Scenes</h2>
          <div className="level-list-header-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setImportOpen(true)}
            >
              Import JSON
            </button>
            <button type="button" className="btn-primary" onClick={onNew}>
              + New scene
            </button>
          </div>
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
            const dir = dirOf(level);
            return (
              <article key={level.id} className="level-card">
                <div className="level-card-difficulty-row">
                  <span
                    className={`level-card-chip difficulty-chip difficulty-${level.difficulty ?? "intermediate"}`}
                  >
                    {level.difficulty ?? "intermediate"}
                  </span>
                  <span className="level-card-chip level-card-chip-lang">
                    {level.language?.name ?? "—"}
                  </span>
                </div>
                <header className="level-card-header">
                  <h3 dir={dir}>{level.title_local}</h3>
                  <span className="level-card-en">{level.title_en}</span>
                </header>
                <p className="level-card-objective" dir={dir}>
                  {level.objective_local}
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

      {importOpen && (
        <ImportModal
          existingIds={new Set(levels.map((l) => l.id))}
          onClose={() => setImportOpen(false)}
          onImported={async () => {
            await onRefresh();
            setImportOpen(false);
          }}
        />
      )}
    </div>
  );
}

// ---- Import modal ----

interface ImportModalProps {
  existingIds: Set<string>;
  onClose: () => void;
  onImported: () => Promise<void>;
}

function ImportModal({ existingIds, onClose, onImported }: ImportModalProps) {
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [conflictId, setConflictId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file
      .text()
      .then((t) => {
        setText(t);
        setParseError(null);
        setErrors([]);
        setWarnings([]);
        setServerError(null);
        setConflictId(null);
      })
      .catch((err) => {
        setParseError(err instanceof Error ? err.message : String(err));
      });
  };

  // Parse + validate the current text. Returns null if invalid (errors set);
  // otherwise returns the parsed scene.
  const parseAndValidate = (): SceneDefinition | null => {
    setParseError(null);
    setErrors([]);
    setWarnings([]);
    setServerError(null);

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : String(err));
      return null;
    }
    const result = validateScene(parsed);
    setErrors(result.errors);
    setWarnings(result.warnings);
    if (!result.valid) return null;
    return parsed as SceneDefinition;
  };

  const handleImport = async (replace: boolean) => {
    const scene = parseAndValidate();
    if (!scene) return;

    if (!replace && existingIds.has(scene.id)) {
      setConflictId(scene.id);
      return;
    }

    setImporting(true);
    try {
      if (replace || existingIds.has(scene.id)) {
        await updateLevel(scene);
      } else {
        await createLevel(scene);
      }
      await onImported();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  // Live preview of validation when the user has typed/dropped JSON.
  // Cheap (string parse + linear scan), runs on every change.
  const livePreview =
    text.trim().length > 0
      ? (() => {
        try {
          const parsed = JSON.parse(text);
          return validateScene(parsed);
        } catch (err) {
          return {
            valid: false,
            errors: [`Not valid JSON: ${err instanceof Error ? err.message : String(err)}`],
            warnings: [],
          };
        }
      })()
      : null;

  return (
    <div className="import-overlay" onClick={onClose}>
      <div className="import-card" onClick={(e) => e.stopPropagation()}>
        <header className="import-header">
          <h2>Import scene from JSON</h2>
          <button
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </header>

        <p className="field-hint">
          Paste a SceneDefinition v2 JSON (e.g. output from the scene-builder skill)
          or upload a <code>.json</code> file. The scene is validated client-side
          before being saved to the database.
        </p>

        <label className="field">
          <span className="field-label">From file</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
          />
        </label>

        <label className="field">
          <span className="field-label">Or paste JSON</span>
          <textarea
            rows={10}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='{"id":"my_scene","version":2,...}'
          />
        </label>

        {/* Live validation preview */}
        {livePreview && (
          <div className="import-validation">
            {livePreview.errors.length > 0 ? (
              <div className="import-errors">
                <strong>{livePreview.errors.length} error{livePreview.errors.length === 1 ? "" : "s"} — fix before importing:</strong>
                <ul>
                  {livePreview.errors.slice(0, 30).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                  {livePreview.errors.length > 30 && (
                    <li><em>...and {livePreview.errors.length - 30} more</em></li>
                  )}
                </ul>
              </div>
            ) : (
              <div className="import-ok">
                ✓ Validates clean. Ready to import.
              </div>
            )}
            {livePreview.warnings.length > 0 && (
              <div className="import-warnings">
                <strong>Warnings (won't block import):</strong>
                <ul>
                  {livePreview.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {parseError && <div className="import-errors">{parseError}</div>}

        {/* Errors from the validation that ran on Submit (in case user submits without live preview) */}
        {errors.length > 0 && !livePreview && (
          <div className="import-errors">
            <ul>
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}

        {serverError && (
          <div className="import-errors">
            <strong>Server rejected the import:</strong> {serverError}
          </div>
        )}

        {conflictId && (
          <div className="import-conflict">
            <p>
              A scene with id <code>{conflictId}</code> already exists. Replace it
              with the imported version?
            </p>
            <div className="import-conflict-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleImport(true)}
                disabled={importing}
              >
                {importing ? "Replacing..." : "Replace existing"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setConflictId(null)}
                disabled={importing}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!conflictId && (
          <div className="import-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => handleImport(false)}
              disabled={
                importing ||
                !text.trim() ||
                (livePreview !== null && !livePreview.valid)
              }
            >
              {importing ? "Importing..." : "Import"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={onClose}
              disabled={importing}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
