import { useCallback, useEffect, useRef, useState } from "react";
import { GameView } from "../components/GameView";
import { ChatPanel } from "../components/ChatPanel";
import { ProgressPanel } from "../components/ProgressPanel";
import { WinScreen } from "../components/WinScreen";
import { getLevel } from "../api/levels";
import { isDesigner } from "../api/designer";
import {
  appendPlayerMessage,
  applyNPCResponse,
  closeChat,
  initialState,
  openChat,
} from "../engine/GameEngine";
import {
  moveStep,
  nearestInteractable,
  type MoveInput,
} from "../engine/movement";
import { postChat } from "../api/chat";
import type { GameRuntimeState, LevelDefinition } from "../types";

interface Props {
  levelId: string;
  onExit: () => void;
}

export function PlayScreen({ levelId, onExit }: Props) {
  const [level, setLevel] = useState<LevelDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getLevel(levelId)
      .then((l) => {
        if (!cancelled) setLevel(l);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [levelId]);

  if (error) {
    return (
      <div className="app-loading">
        <p className="app-error">Couldn't load level: {error}</p>
        <button type="button" onClick={onExit}>
          Back
        </button>
      </div>
    );
  }

  if (!level) {
    return (
      <div className="app-loading">
        <p>Loading level…</p>
      </div>
    );
  }

  return <PlayInner level={level} onExit={onExit} />;
}

const MOCK_MODE_KEY = "mockModeEnabled";

function readStoredMockMode(): boolean {
  try {
    return localStorage.getItem(MOCK_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

function PlayInner({
  level,
  onExit,
}: {
  level: LevelDefinition;
  onExit: () => void;
}) {
  const [state, setState] = useState<GameRuntimeState>(() => initialState(level));
  const [highlightedNpc, setHighlightedNpc] = useState<string | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  // Mock mode is gated on the curator being authenticated as designer. Even
  // if a student flipped this flag, the server rejects mock requests without
  // a valid X-Designer-Token. Initial value: persisted setting AND auth check.
  const designer = isDesigner();
  const [mockMode, setMockMode] = useState<boolean>(
    () => designer && readStoredMockMode(),
  );

  const toggleMock = useCallback(() => {
    setMockMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MOCK_MODE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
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

  // Game loop — pauses while chat is open or game is won.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const cur = stateRef.current;
      if (cur.activeChat || cur.status === "won") {
        raf = requestAnimationFrame(tick);
        return;
      }
      const next = moveStep(cur, level, inputRef.current, dt);
      if (next !== cur) {
        const interactable = nearestInteractable(next, level);
        setState(next);
        setHighlightedNpc(interactable);
      } else {
        const interactable = nearestInteractable(cur, level);
        setHighlightedNpc((curr) => (curr === interactable ? curr : interactable));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [level]);

  // Keyboard.
  useEffect(() => {
    // Movement and SPACE-to-talk must not fire when the user is typing in the
    // chat input (or any other editable field). Without this guard, typing 'd'
    // in the chat would set the move-right flag — and because the chat textarea
    // pauses the game loop, the player would start moving right the moment the
    // chat closes. preventDefault on the same keys would also swallow the
    // letters before they reached the input.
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
      // Match by physical key position (e.code), not produced character (e.key).
      // e.key depends on the user's keyboard layout — AZERTY users see 'z' at
      // the W position, Hebrew-layout users see 'ש' at A, Dvorak users see
      // entirely different letters. e.code is layout-independent.
      const c = e.code;
      if (c === "KeyW" || c === "ArrowUp") inputRef.current.up = down;
      else if (c === "KeyS" || c === "ArrowDown") inputRef.current.down = down;
      else if (c === "KeyA" || c === "ArrowLeft") inputRef.current.left = down;
      else if (c === "KeyD" || c === "ArrowRight") inputRef.current.right = down;
      else return;
      e.preventDefault();
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !stateRef.current.activeChat && !isEditableTarget(e)) {
        const cur = stateRef.current;
        const id = nearestInteractable(cur, level);
        if (id) {
          setState(openChat(cur, id));
          inputRef.current = { up: false, down: false, left: false, right: false };
          e.preventDefault();
          return;
        }
      }
      if (e.key === "Escape") {
        if (stateRef.current.activeChat) {
          setState(closeChat(stateRef.current));
          // Clear movement input — a key may have been physically held when
          // the chat opened (we reset on open), but a stale keydown that
          // landed on the chat input would otherwise be missed by the guard.
          inputRef.current = { up: false, down: false, left: false, right: false };
        } else {
          onExit();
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
  }, [level, onExit]);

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
          levelId: level.id,
          npcId,
          message,
          history: withPlayer.chats[npcId],
          npcState: withPlayer.npcs[npcId],
          knownFacts: withPlayer.knownFacts,
          mock: mockMode,
        });
        setState((s) => applyNPCResponse(s, level, npcId, action));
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
                text: "[שגיאה בחיבור לשרת]",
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
    [level, mockMode],
  );

  const handleClose = useCallback(() => {
    setState((s) => closeChat(s));
  }, []);

  const handleReset = useCallback(() => {
    setState(initialState(level));
  }, [level]);

  return (
    <div className="app play-app">
      <button className="exit-btn" type="button" onClick={onExit}>
        ← Levels
      </button>
      {designer && (
        <button
          type="button"
          className={`mock-toggle ${mockMode ? "active" : ""}`}
          onClick={toggleMock}
          title={
            mockMode
              ? "Mock responses ON — chat replies come from level data, no LLM call"
              : "Mock responses OFF — using real Claude"
          }
        >
          🧪 Mock {mockMode ? "ON" : "OFF"}
        </button>
      )}
      <div className="play-stage">
        <GameView level={level} state={state} highlightedNpc={highlightedNpc} />
      </div>
      <ProgressPanel level={level} state={state} />
      {state.activeChat && (
        <ChatPanel
          level={level}
          state={state}
          npcId={state.activeChat}
          loading={chatLoading}
          onSend={handleSend}
          onClose={handleClose}
          mockMode={mockMode}
        />
      )}
      {state.status === "won" && <WinScreen level={level} onReset={handleReset} />}
    </div>
  );
}
