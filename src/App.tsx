import { useCallback, useEffect, useRef, useState } from "react";
import { GameView } from "./components/GameView";
import { ChatPanel } from "./components/ChatPanel";
import { ObjectiveBanner } from "./components/ObjectiveBanner";
import { WinScreen } from "./components/WinScreen";
import { getLevel } from "./levels";
import {
  appendPlayerMessage,
  applyNPCResponse,
  closeChat,
  initialState,
  openChat,
} from "./engine/GameEngine";
import { moveStep, nearestInteractable, type MoveInput } from "./engine/movement";
import { postChat } from "./api/chat";
import type { GameRuntimeState } from "./types";

const LEVEL_ID = "courtyard";

export function App() {
  const level = getLevel(LEVEL_ID);
  const [state, setState] = useState<GameRuntimeState>(() => initialState(level));
  const [highlightedNpc, setHighlightedNpc] = useState<string | null>(null);
  const [chatLoading, setChatLoading] = useState(false);

  // Refs for the game loop — we don't want React re-renders on every frame.
  const stateRef = useRef(state);
  stateRef.current = state;

  const inputRef = useRef<MoveInput>({
    up: false,
    down: false,
    left: false,
    right: false,
  });

  // Game loop: runs while no chat is open. Updates player position via moveStep.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); // cap at 50ms to avoid huge jumps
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
        // Player isn't moving; still refresh interactable so the prompt is current.
        const interactable = nearestInteractable(cur, level);
        if (interactable !== highlightedNpc) setHighlightedNpc(interactable);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [level, highlightedNpc]);

  // Keyboard input.
  useEffect(() => {
    const setKey = (e: KeyboardEvent, down: boolean) => {
      const k = e.key.toLowerCase();
      if (k === "w" || k === "arrowup") inputRef.current.up = down;
      else if (k === "s" || k === "arrowdown") inputRef.current.down = down;
      else if (k === "a" || k === "arrowleft") inputRef.current.left = down;
      else if (k === "d" || k === "arrowright") inputRef.current.right = down;
      else return;
      e.preventDefault();
    };
    const onDown = (e: KeyboardEvent) => {
      // Space → open chat with highlighted NPC.
      if (e.key === " " && !stateRef.current.activeChat) {
        const cur = stateRef.current;
        const id = nearestInteractable(cur, level);
        if (id) {
          setState(openChat(cur, id));
          // Release any held movement keys so the player isn't sliding when chat opens.
          inputRef.current = { up: false, down: false, left: false, right: false };
          e.preventDefault();
          return;
        }
      }
      // Escape → close chat.
      if (e.key === "Escape" && stateRef.current.activeChat) {
        setState(closeChat(stateRef.current));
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
  }, [level]);

  const handleSend = useCallback(
    async (message: string) => {
      const cur = stateRef.current;
      const npcId = cur.activeChat;
      if (!npcId) return;
      // Optimistically append player message.
      const withPlayer = appendPlayerMessage(cur, npcId, message);
      setState(withPlayer);
      setChatLoading(true);
      try {
        const action = await postChat({
          levelId: LEVEL_ID,
          npcId,
          message,
          history: withPlayer.chats[npcId],
          npcState: withPlayer.npcs[npcId],
          knownFacts: withPlayer.knownFacts,
        });
        setState((s) => applyNPCResponse(s, level, npcId, action));
      } catch (err) {
        // Surface the error inline as an NPC system message.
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
    [level],
  );

  const handleClose = useCallback(() => {
    setState((s) => closeChat(s));
  }, []);

  const handleReset = useCallback(() => {
    setState(initialState(level));
  }, [level]);

  return (
    <div className="app">
      <ObjectiveBanner level={level} state={state} />
      <GameView level={level} state={state} highlightedNpc={highlightedNpc} />
      {state.activeChat && (
        <ChatPanel
          level={level}
          state={state}
          npcId={state.activeChat}
          loading={chatLoading}
          onSend={handleSend}
          onClose={handleClose}
        />
      )}
      {state.status === "won" && <WinScreen level={level} onReset={handleReset} />}
    </div>
  );
}
