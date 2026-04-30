import { useCallback, useEffect, useState } from "react";
import { StartScreen } from "./pages/StartScreen";
import { PlayScreen } from "./pages/PlayScreen";
import { Editor } from "./pages/Editor";
import { listLevels } from "./api/levels";
import type { LevelDefinition } from "./types";

type View =
  | { kind: "start" }
  | { kind: "play"; levelId: string }
  | { kind: "edit"; levelId: string | null }; // null = creating new

export function App() {
  const [view, setView] = useState<View>({ kind: "start" });
  const [levels, setLevels] = useState<LevelDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await listLevels();
      setLevels(all);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (loading) {
    return (
      <div className="app-loading">
        <p>Loading…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="app-loading">
        <p className="app-error">Couldn't reach the server: {error}</p>
        <p className="app-hint">Is `npm run dev` running both server and client?</p>
        <button type="button" onClick={refresh}>
          Retry
        </button>
      </div>
    );
  }

  if (view.kind === "start") {
    return (
      <StartScreen
        levels={levels}
        onPlay={(id) => setView({ kind: "play", levelId: id })}
        onEdit={(id) => setView({ kind: "edit", levelId: id })}
        onNew={() => setView({ kind: "edit", levelId: null })}
        onRefresh={refresh}
      />
    );
  }

  if (view.kind === "play") {
    return (
      <PlayScreen
        levelId={view.levelId}
        onExit={() => {
          setView({ kind: "start" });
        }}
      />
    );
  }

  return (
    <Editor
      levelId={view.levelId}
      existingIds={levels.map((l) => l.id)}
      onSaved={async (id) => {
        await refresh();
        setView({ kind: "edit", levelId: id });
      }}
      onExit={async () => {
        await refresh();
        setView({ kind: "start" });
      }}
      onPlayTest={(id) => setView({ kind: "play", levelId: id })}
    />
  );
}
