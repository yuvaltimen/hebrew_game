import { useCallback, useEffect, useRef, useState } from "react";
import { GameView } from "../components/GameView";
import { ChatPanel } from "../components/ChatPanel";
import { ProgressPanel } from "../components/ProgressPanel";
import { WinScreen } from "../components/WinScreen";
import { ZoomControl } from "../components/ZoomControl";
import { ExportScreen } from "./ExportScreen";
import { getLevel } from "../api/levels";
import {
  appendPlayerMessage,
  applyNPCResponse,
  closeChat,
  endSession,
  giveObject,
  initialState,
  npcs as listNPCs,
  openChat,
  pickUpObject,
  setMockMode,
} from "../engine/GameEngine";
import {
  moveStep,
  nearestGroundObject,
  nearestInteractable,
  type MoveInput,
} from "../engine/movement";
import { postChat } from "../api/chat";
import type { SceneDefinition, SceneRuntimeState } from "../types";
import { t } from "../i18n";

interface Props {
  sceneId: string;
  playerName: string;
  onExit: () => void;
}

export function PlayScreen({ sceneId, playerName, onExit }: Props) {
  const [scene, setScene] = useState<SceneDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getLevel(sceneId)
      .then((s) => {
        if (!cancelled) setScene(s);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [sceneId]);

  if (error) {
    return (
      <div className="app-loading">
        <p className="app-error">Couldn't load scene: {error}</p>
        <button type="button" onClick={onExit}>
          Back
        </button>
      </div>
    );
  }
  if (!scene) {
    return (
      <div className="app-loading">
        <p>Loading scene…</p>
      </div>
    );
  }

  return <PlayInner scene={scene} playerName={playerName} onExit={onExit} />;
}

function PlayInner({
  scene,
  playerName,
  onExit,
}: {
  scene: SceneDefinition;
  playerName: string;
  onExit: () => void;
}) {
  const [state, setState] = useState<SceneRuntimeState>(() =>
    initialState(scene, playerName),
  );
  const [highlightedNpc, setHighlightedNpc] = useState<string | null>(null);
  const [highlightedObject, setHighlightedObject] = useState<string | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [zoom, setZoom] = useState(2);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const setClampedZoom = useCallback((z: number | ((prev: number) => number)) => {
    setZoom((prev) => {
      const next = typeof z === "function" ? z(prev) : z;
      return Math.max(GAME_MIN_ZOOM, Math.min(GAME_MAX_ZOOM, next));
    });
  }, []);

  const stateRef = useRef(state);
  stateRef.current = state;

  const inputRef = useRef<MoveInput>({
    up: false,
    down: false,
    left: false,
    right: false,
  });

  // Game loop — pauses while chat is open or session has ended.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const cur = stateRef.current;
      if (cur.activeChat || cur.status === "ended") {
        raf = requestAnimationFrame(tick);
        return;
      }
      const next = moveStep(cur, scene, inputRef.current, dt);
      if (next !== cur) {
        setState(next);
        setHighlightedNpc(nearestInteractable(next, scene));
        setHighlightedObject(nearestGroundObject(next, scene));
      } else {
        const npc = nearestInteractable(cur, scene);
        const obj = nearestGroundObject(cur, scene);
        setHighlightedNpc((curr) => (curr === npc ? curr : npc));
        setHighlightedObject((curr) => (curr === obj ? curr : obj));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scene]);

  // Auto-show export screen once session ends (e.g. via end_scene trigger).
  useEffect(() => {
    if (state.status === "ended" && !showExport) {
      // give the trigger animation a moment to settle, then surface export
      const t = setTimeout(() => setShowExport(true), 600);
      return () => clearTimeout(t);
    }
  }, [state.status, showExport]);

  // Keyboard.
  useEffect(() => {
    const isEditableTarget = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t) return false;
      const tag = t.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        t.isContentEditable
      );
    };

    const setKey = (e: KeyboardEvent, down: boolean) => {
      if (isEditableTarget(e)) return;
      const c = e.code;
      if (c === "KeyW" || c === "ArrowUp") inputRef.current.up = down;
      else if (c === "KeyS" || c === "ArrowDown") inputRef.current.down = down;
      else if (c === "KeyA" || c === "ArrowLeft") inputRef.current.left = down;
      else if (c === "KeyD" || c === "ArrowRight") inputRef.current.right = down;
      else return;
      e.preventDefault();
    };

    const onDown = (e: KeyboardEvent) => {
      const cur = stateRef.current;

      if (e.code === "Space" && !cur.activeChat && !isEditableTarget(e)) {
        const id = nearestInteractable(cur, scene);
        if (id) {
          setState(openChat(cur, scene, id));
          inputRef.current = { up: false, down: false, left: false, right: false };
          e.preventDefault();
          return;
        }
      }

      // E — examine / pick up nearby object.
      if (e.code === "KeyE" && !cur.activeChat && !isEditableTarget(e)) {
        const oid = nearestGroundObject(cur, scene);
        if (oid) {
          setState(pickUpObject(cur, scene, oid));
          e.preventDefault();
          return;
        }
      }

      // Zoom shortcuts. Only when not in chat and not typing in a field.
      if (!cur.activeChat && !isEditableTarget(e)) {
        if (e.code === "Equal" || e.code === "NumpadAdd") {
          setClampedZoom(stepZoom(zoomRef.current, 1));
          e.preventDefault();
          return;
        }
        if (e.code === "Minus" || e.code === "NumpadSubtract") {
          setClampedZoom(stepZoom(zoomRef.current, -1));
          e.preventDefault();
          return;
        }
        if (e.code === "Digit0" || e.code === "Numpad0") {
          setClampedZoom(1);
          e.preventDefault();
          return;
        }
      }

      if (e.code === "Escape") {
        if (cur.activeChat) {
          setState(closeChat(cur));
          inputRef.current = { up: false, down: false, left: false, right: false };
        } else if (!showExport) {
          // ESC outside chat ends the session and surfaces the export.
          setState(endSession(cur));
          setShowExport(true);
        }
        e.preventDefault();
        return;
      }
      setKey(e, true);
    };
    const onUp = (e: KeyboardEvent) => setKey(e, false);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [scene, showExport, setClampedZoom]);

  const handleSend = useCallback(
    async (message: string) => {
      const cur = stateRef.current;
      const npcId = cur.activeChat;
      if (!npcId) return;
      const withPlayer = appendPlayerMessage(cur, npcId, message);
      setState(withPlayer);
      setChatLoading(true);
      try {
        const action = await postChat({
          sceneId: scene.id,
          npcId,
          message,
          history: withPlayer.chats[npcId],
          npcState: withPlayer.npcs[npcId],
          player_inventory: withPlayer.player_inventory,
          object_locations: withPlayer.object_locations,
          npcs_met: withPlayer.npcs_met,
          fired_triggers: withPlayer.fired_triggers,
          player_name: withPlayer.player_name,
          mock: withPlayer.mock_mode_active,
        });
        setState((s) => applyNPCResponse(s, scene, npcId, action));
      } catch (err) {
        console.error(err);
        setState((s) => ({
          ...s,
          chats: {
            ...s.chats,
            [npcId]: [
              ...s.chats[npcId],
              {
                role: "npc",
                text: t(scene, "server_error"),
                translation: `[Server error: ${err instanceof Error ? err.message : String(err)}]`,
                mood: "annoyed",
              },
            ],
          },
        }));
      } finally {
        setChatLoading(false);
      }
    },
    [scene],
  );

  const handleClose = useCallback(() => setState((s) => closeChat(s)), []);

  const handleReset = useCallback(() => {
    setShowExport(false);
    setState(initialState(scene, playerName));
  }, [scene, playerName]);

  const handleToggleMock = useCallback(() => {
    const cur = stateRef.current;
    if (cur.mock_mode_active) {
      // Going from mock → LLM. Confirm — this costs tokens and is slower.
      const ok = confirm(
        "Enable real LLM mode?\n\n" +
          "NPC replies will come from Claude (real API calls). This uses tokens, takes 2–10 seconds per reply, and the export will show that the LLM was used.\n\n" +
          "Mock mode (the default) uses curator-authored canned replies — instant, free, and clearly flagged for the teacher.\n\n" +
          "Continue with the LLM?",
      );
      if (!ok) return;
    }
    setState((s) => setMockMode(s, !s.mock_mode_active));
  }, []);

  const handleEndSession = useCallback(() => {
    setState((s) => endSession(s));
    setShowExport(true);
  }, []);

  const handleGiveCurrent = useCallback(() => {
    const cur = stateRef.current;
    if (!cur.activeChat) return;
    if (cur.player_inventory.length === 0) return;
    const objectId = cur.player_inventory[0];
    setState(giveObject(cur, scene, objectId, cur.activeChat));
  }, [scene]);

  if (showExport) {
    return (
      <ExportScreen
        scene={scene}
        state={state}
        onPlayAgain={handleReset}
        onExit={onExit}
      />
    );
  }

  const npcsList = listNPCs(scene);
  const activeNpc = state.activeChat
    ? npcsList.find((n) => n.id === state.activeChat) ?? null
    : null;
  const canGive =
    !!activeNpc && state.player_inventory.length > 0 && !chatLoading;

  return (
    <div className="app play-app">
      <div className="play-stage">
        <div className="play-toolbar">
          <button className="btn-ghost" type="button" onClick={onExit}>
            ← Scenes
          </button>
          <button
            type="button"
            className={`mock-toggle ${state.mock_mode_active ? "is-mock" : "is-llm"}`}
            onClick={handleToggleMock}
            title={
              state.mock_mode_active
                ? "Mock mode — canned curator replies, no API calls. Click to enable the real LLM."
                : "LLM mode — real model calls (costs tokens, slower). Click to switch back to mock."
            }
          >
            {state.mock_mode_active ? "🧪 Mock mode" : "🤖 LLM mode"}
          </button>
          <ZoomControl
            zoom={zoom}
            onZoom={setClampedZoom}
            stops={GAME_ZOOM_STOPS}
            className="play-zoom"
          />
          <button type="button" className="btn-ghost" onClick={handleEndSession}>
            End & Export
          </button>
        </div>

        <div className="play-canvas">
          <GameView
            level={scene}
            state={state}
            highlightedNpc={highlightedNpc}
            highlightedObject={highlightedObject}
            zoom={zoom}
            minZoom={GAME_MIN_ZOOM}
            maxZoom={GAME_MAX_ZOOM}
            onZoomChange={setClampedZoom}
          />
        </div>
      </div>

      <ProgressPanel level={scene} state={state} />

      {state.activeChat && (
        <ChatPanel
          level={scene}
          state={state}
          npcId={state.activeChat}
          loading={chatLoading}
          onSend={handleSend}
          onClose={handleClose}
          mockMode={state.mock_mode_active}
        />
      )}

      {state.activeChat && canGive && (
        <button
          type="button"
          className="give-button"
          onClick={handleGiveCurrent}
          title="Give the object you're holding to this NPC"
        >
          ↪ Give {state.player_inventory[0]}
        </button>
      )}

      {state.status === "ended" && !showExport && (
        <WinScreen
          level={scene}
          onReset={handleReset}
          onExport={() => setShowExport(true)}
        />
      )}
    </div>
  );
}

const GAME_ZOOM_STOPS = [0.5, 0.75, 1, 1.5, 2];
const GAME_MIN_ZOOM = GAME_ZOOM_STOPS[0];
const GAME_MAX_ZOOM = GAME_ZOOM_STOPS[GAME_ZOOM_STOPS.length - 1];

function stepZoom(current: number, dir: 1 | -1): number {
  // Snap to the nearest stop, then step to the next.
  let near = 0;
  let bestDist = Infinity;
  for (let i = 0; i < GAME_ZOOM_STOPS.length; i++) {
    const d = Math.abs(GAME_ZOOM_STOPS[i] - current);
    if (d < bestDist) {
      bestDist = d;
      near = i;
    }
  }
  const next = Math.max(
    0,
    Math.min(GAME_ZOOM_STOPS.length - 1, near + dir),
  );
  return GAME_ZOOM_STOPS[next];
}
