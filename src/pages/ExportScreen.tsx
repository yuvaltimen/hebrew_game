import type { SceneDefinition, SceneRuntimeState } from "../types";
import { buildExport, downloadJSON, downloadMarkdown } from "../export/json";
import { renderMarkdown } from "../export/markdown";
import { dirOf } from "../i18n";

interface Props {
  scene: SceneDefinition;
  state: SceneRuntimeState;
  onPlayAgain: () => void;
  onExit: () => void;
}

export function ExportScreen({ scene, state, onPlayAgain, onExit }: Props) {
  const exp = buildExport(scene, state);
  const md = renderMarkdown(exp);

  const safeName = (state.player_name || "anonymous")
    .replace(/[^a-z0-9_-]+/gi, "_")
    .toLowerCase();
  const date = state.startedAt.slice(0, 10);
  const baseName = `${scene.id}__${safeName}__${date}`;

  const session = exp.session;

  return (
    <div className="export-overlay">
      <div className="export-card">
        <header className="export-header">
          <span className="export-eyebrow">Session complete</span>
          <h1 dir={dirOf(scene)}>{scene.title_local}</h1>
          <p className="export-title-en">{scene.title_en}</p>
          <p className="export-objective" dir={dirOf(scene)}>{scene.objective_local}</p>
          <p className="export-objective-en">{scene.objective_en}</p>
        </header>

        <section className="export-summary">
          <Row label="Player" value={state.player_name || "(no name)"} />
          <Row label="Duration" value={formatDuration(session.duration_seconds)} />
          <Row
            label="People spoken to"
            value={
              session.npcs_met.length === 0
                ? "none"
                : session.npcs_met.join(", ")
            }
          />
          <Row
            label="Bookmarks fired"
            value={
              session.triggers_fired.length === 0
                ? "none"
                : session.triggers_fired.join(", ")
            }
          />
          <Row
            label="Concepts learned"
            value={
              session.learned_concepts.length === 0
                ? "none"
                : `${session.learned_concepts.length} (${session.learned_concepts.join(", ")})`
            }
          />
          <Row
            label="Vocabulary used"
            value={`${session.vocabulary_used.length} unique tokens`}
          />
          <Row
            label="Reply source"
            value={
              session.used_real_llm && session.used_mock_mode
                ? "Mixed (mock + LLM)"
                : session.used_real_llm
                  ? "LLM only"
                  : "Mock only (no LLM call)"
            }
          />
        </section>

        <section className="export-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => downloadMarkdown(`${baseName}.md`, md)}
          >
            Download Markdown
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => downloadJSON(`${baseName}.json`, exp)}
          >
            Download JSON
          </button>
          <button type="button" className="btn-ghost" onClick={onPlayAgain}>
            Play again
          </button>
          <button type="button" className="btn-ghost" onClick={onExit}>
            Back to scenes
          </button>
        </section>

        <details className="export-preview">
          <summary>Preview the markdown export</summary>
          <pre>{md}</pre>
        </details>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="export-row">
      <span className="export-row-label">{label}</span>
      <span className="export-row-value">{value}</span>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const mm = Math.floor(seconds / 60);
  const ss = String(Math.floor(seconds % 60)).padStart(2, "0");
  return `${mm}:${ss}`;
}
