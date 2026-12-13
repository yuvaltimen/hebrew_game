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

  // Which device the user most recently used, so the on-approach prompts
  // can show the right button label (e.g. "[A] talk" vs "[SPACE] talk").
  const [inputSource, setInputSource] = useState<"keyboard" | "gamepad">(
    "keyboard",
  );
  const inputSourceRef = useRef(inputSource);
  inputSourceRef.current = inputSource;
  const markInput = useCallback((src: "keyboard" | "gamepad") => {
    if (inputSourceRef.current !== src) {
      inputSourceRef.current = src;
      setInputSource(src);
    }
  }, []);

  // Gamepad button profile. "standard" follows the Web spec (index 0 = south,
  // 1 = east, 2 = west, 3 = north → on Switch, east=A so A=index 1). Some
  // drivers report Switch pads with Nintendo-direct indexing (0=A, 1=B, 2=X,
  // 3=Y), in which case the player needs to flip this to "nintendo".
  const [gamepadProfile, setGamepadProfile] = useState<
    "standard" | "nintendo"
  >(() => {
    if (typeof window === "undefined") return "standard";
    const stored = window.localStorage.getItem("gamepadProfile");
    return stored === "nintendo" ? "nintendo" : "standard";
  });
  const gamepadProfileRef = useRef(gamepadProfile);
  gamepadProfileRef.current = gamepadProfile;
  const toggleGamepadProfile = useCallback(() => {
    setGamepadProfile((p) => {
      const next = p === "standard" ? "nintendo" : "standard";
      try {
        window.localStorage.setItem("gamepadProfile", next);
      } catch {
        // localStorage unavailable (private mode etc.) — silently skip.
      }
      return next;
    });
  }, []);

  // Two-step safety for cancel-to-end-scene (B on the pad, Esc on keyboard).
  // First press primes a confirm window; a second press inside the window
  // actually ends. The `endConfirmUntil` state drives the inline toast so the
  // first press doesn't feel like a dropped input.
  const END_CONFIRM_MS = 1800;
  const endPendingRef = useRef<number | null>(null);
  const [endConfirmUntil, setEndConfirmUntil] = useState<number | null>(null);
  const requestEndScene = useCallback(() => {
    const now = Date.now();
    const pending = endPendingRef.current;
    if (pending !== null && now - pending < END_CONFIRM_MS) {
      endPendingRef.current = null;
      setEndConfirmUntil(null);
      setState((s) => endSession(s));
      setShowExport(true);
    } else {
      endPendingRef.current = now;
      setEndConfirmUntil(now + END_CONFIRM_MS);
    }
  }, []);

  // Auto-clear the confirm indicator when its window elapses.
  useEffect(() => {
    if (endConfirmUntil === null) return;
    const remaining = endConfirmUntil - Date.now();
    if (remaining <= 0) {
      endPendingRef.current = null;
      setEndConfirmUntil(null);
      return;
    }
    const t = setTimeout(() => {
      endPendingRef.current = null;
      setEndConfirmUntil(null);
    }, remaining);
    return () => clearTimeout(t);
  }, [endConfirmUntil]);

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
  // Separate ref so keyboard and gamepad don't stomp on each other; the tick
  // loop OR-merges them into the final movement input.
  const padInputRef = useRef<MoveInput>({
    up: false,
    down: false,
    left: false,
    right: false,
  });
  // Previous frame's pressed-state per button for edge detection (fire on
  // press, not every frame the button is held).
  const prevPadButtonsRef = useRef<boolean[]>([]);

  // Game loop — pauses movement while chat is open or session has ended, but
  // still polls the gamepad so B-to-close-chat works.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const cur = stateRef.current;

      pollGamepad(
        cur,
        scene,
        padInputRef,
        prevPadButtonsRef,
        gamepadProfileRef.current,
        {
          setState,
          setClampedZoom,
          requestEndScene,
          onActive: () => markInput("gamepad"),
        },
      );

      if (cur.activeChat || cur.status === "ended") {
        raf = requestAnimationFrame(tick);
        return;
      }
      const merged: MoveInput = {
        up: inputRef.current.up || padInputRef.current.up,
        down: inputRef.current.down || padInputRef.current.down,
        left: inputRef.current.left || padInputRef.current.left,
        right: inputRef.current.right || padInputRef.current.right,
      };
      const next = moveStep(cur, scene, merged, dt);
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
  }, [scene, setClampedZoom, markInput]);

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

    // Any keyboard code that controls the game. Matches the action keys
     // handled below plus movement keys handled by setKey.
    const GAME_KEYS = new Set([
      "KeyW", "KeyA", "KeyS", "KeyD",
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      "Space", "KeyE",
      "Equal", "NumpadAdd", "Minus", "NumpadSubtract",
      "Digit0", "Numpad0", "Escape",
    ]);

    const onDown = (e: KeyboardEvent) => {
      const cur = stateRef.current;

      if (GAME_KEYS.has(e.code) && !isEditableTarget(e)) {
        markInput("keyboard");
      }

      // Both SPACE and E resolve their target inside the setState updater so
      // we see the freshest committed state — not `cur`, which is one frame
      // behind the player's actual position. Pressing on the exact frame you
      // cross into range otherwise silently drops the input.
      if (e.code === "Space" && !isEditableTarget(e)) {
        setState((s) => {
          if (s.activeChat || s.status === "ended") return s;
          const id = nearestInteractable(s, scene);
          if (!id) return s;
          // Clearing the movement ref inside the updater is safe (refs aren't
          // React state) and prevents the player from drifting after chat opens
          // while an input is focused and keyup is swallowed.
          inputRef.current = { up: false, down: false, left: false, right: false };
          return openChat(s, scene, id);
        });
        e.preventDefault();
        return;
      }

      if (e.code === "KeyE" && !isEditableTarget(e)) {
        setState((s) => {
          if (s.activeChat || s.status === "ended") return s;
          const oid = nearestGroundObject(s, scene);
          if (!oid) return s;
          return pickUpObject(s, scene, oid);
        });
        e.preventDefault();
        return;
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
          // Two-step safety: first Esc primes, second confirms.
          requestEndScene();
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
  }, [scene, showExport, setClampedZoom, markInput, requestEndScene]);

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
          {inputSource === "gamepad" && (
            <button
              type="button"
              className="pad-profile-toggle"
              onClick={toggleGamepadProfile}
              title={
                gamepadProfile === "nintendo"
                  ? "Controller button layout: Nintendo (A/B reported as 0/1). Click to switch to Standard mapping if A and B feel swapped."
                  : "Controller button layout: Standard (A on east/right, B on south/bottom). Click to switch to Nintendo mapping if A and B feel swapped."
              }
              aria-label="Toggle gamepad button layout"
            >
              <span className="pad-profile-icon" aria-hidden>
                🎮
              </span>
              <span className="pad-profile-label">
                {gamepadProfile === "nintendo" ? "Nintendo" : "Standard"}
              </span>
            </button>
          )}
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
            inputSource={inputSource}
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

      {endConfirmUntil !== null && !state.activeChat && state.status !== "ended" && (
        <div className="end-confirm-toast" role="status">
          Press {inputSource === "gamepad" ? "B" : "Esc"} again to end the scene
        </div>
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
const GAMEPAD_DEADZONE = 0.22;

// Standard-mapping gamepad polling (Switch Pro, Xbox, PS, etc.). The Gamepad
// API doesn't fire events for button state — you have to poll, so this runs
// once per animation frame from the game loop.
//
// Button indices are the Web spec "standard" layout. On a Switch Pro the
// physical labels line up: button 0 = B (bottom = cancel), 1 = A (right =
// confirm), 2 = Y (left), 3 = X (top).
// Map semantic action buttons to raw Gamepad API indices for each profile.
// Labels ("A", "B", "X", "Y") always refer to the physical Switch letters the
// player sees; only the index they're reported at changes.
function buttonMap(
  profile: "standard" | "nintendo",
): { A: number; B: number; X: number; Y: number } {
  if (profile === "nintendo") {
    return { A: 0, B: 1, X: 2, Y: 3 };
  }
  // Web spec "standard" mapping: 0=south, 1=east, 2=west, 3=north.
  // On a Switch Pro the east button is A and the bottom is B.
  return { A: 1, B: 0, X: 3, Y: 2 };
}

function pollGamepad(
  cur: SceneRuntimeState,
  scene: SceneDefinition,
  padInputRef: React.MutableRefObject<MoveInput>,
  prevButtonsRef: React.MutableRefObject<boolean[]>,
  profile: "standard" | "nintendo",
  actions: {
    setState: React.Dispatch<React.SetStateAction<SceneRuntimeState>>;
    setClampedZoom: (z: number | ((prev: number) => number)) => void;
    requestEndScene: () => void;
    onActive: () => void;
  },
): void {
  const getPads = navigator.getGamepads?.bind(navigator);
  if (!getPads) return;
  const pads = getPads();
  let pad: Gamepad | null = null;
  for (const p of pads) {
    if (p && p.connected) {
      pad = p;
      break;
    }
  }
  if (!pad) {
    padInputRef.current = { up: false, down: false, left: false, right: false };
    prevButtonsRef.current = [];
    return;
  }

  const lx = Math.abs(pad.axes[0] ?? 0) > GAMEPAD_DEADZONE ? pad.axes[0] : 0;
  const ly = Math.abs(pad.axes[1] ?? 0) > GAMEPAD_DEADZONE ? pad.axes[1] : 0;
  const dUp = !!pad.buttons[12]?.pressed;
  const dDown = !!pad.buttons[13]?.pressed;
  const dLeft = !!pad.buttons[14]?.pressed;
  const dRight = !!pad.buttons[15]?.pressed;

  // Movement: disabled during chat so the stick doesn't keep walking the
  // player off-screen while the user is typing.
  if (cur.activeChat || cur.status === "ended") {
    padInputRef.current = { up: false, down: false, left: false, right: false };
  } else {
    padInputRef.current = {
      up: ly < 0 || dUp,
      down: ly > 0 || dDown,
      left: lx < 0 || dLeft,
      right: lx > 0 || dRight,
    };
  }

  // Edge-detected discrete actions.
  const btns = pad.buttons.map((b) => b.pressed);
  const prev = prevButtonsRef.current;
  const edge = (i: number) => !!btns[i] && !prev[i];

  // Mark the gamepad as the active input whenever the user actually does
  // something with it — stick past deadzone, d-pad, or any button.
  const padActive =
    lx !== 0 || ly !== 0 || dUp || dDown || dLeft || dRight ||
    btns.some((b) => b);
  if (padActive) actions.onActive();

  const m = buttonMap(profile);

  // IMPORTANT: Action handlers that depend on the player's position (talk,
  // pick up) resolve their target INSIDE the setState updater, not out here
  // against `cur`. `cur` is one render behind the player's latest position —
  // if you press A/Y on the exact frame you cross into range, `cur` still
  // shows the old position and the first press is silently dropped. Using
  // the updater guarantees we see the freshest committed state.

  // B: cancel. Close chat if open; outside chat, prime/confirm scene end.
  if (edge(m.B)) {
    actions.setState((s) => (s.activeChat ? closeChat(s) : s));
    if (!cur.activeChat && cur.status !== "ended") {
      actions.requestEndScene();
    }
  }

  // A: confirm. Talk to nearest NPC when not in chat.
  if (edge(m.A)) {
    actions.setState((s) => {
      if (s.activeChat || s.status === "ended") return s;
      const id = nearestInteractable(s, scene);
      if (!id) return s;
      return openChat(s, scene, id);
    });
  }

  // Y: pick up nearest ground object.
  if (edge(m.Y)) {
    actions.setState((s) => {
      if (s.activeChat || s.status === "ended") return s;
      const oid = nearestGroundObject(s, scene);
      if (!oid) return s;
      return pickUpObject(s, scene, oid);
    });
  }

  // X: reset zoom to 100%.
  if (edge(m.X)) {
    actions.setClampedZoom(1);
  }

  // Shoulders — positional on both profiles. L / ZL zoom out, R / ZR zoom in.
  if (edge(4) || edge(6)) {
    actions.setClampedZoom((z) => stepZoom(z, -1));
  }
  if (edge(5) || edge(7)) {
    actions.setClampedZoom((z) => stepZoom(z, 1));
  }

  prevButtonsRef.current = btns;
}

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
