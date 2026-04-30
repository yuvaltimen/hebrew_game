# Hebrew Game — MVP

A browser-based 2D top-down language game where the player walks up to AI-driven NPCs and converses with them in Hebrew to complete social objectives. This MVP ships one statically-defined level (the courtyard) with three NPCs. The level data structure is the foundation a future Level Designer will write into.

## Setup

```sh
npm install
cp .env.example .env
# edit .env and set ANTHROPIC_API_KEY=sk-ant-...
npm run dev
```

This launches both the Express server (port 3001) and the Vite dev server (port 5173). Open http://localhost:5173.

## How to play

- **WASD** or arrow keys to move
- Walk up to an NPC — a glowing ring + "[SPACE] לדבר" prompt appears
- **SPACE** to start a conversation
- Type in Hebrew (or English — the NPC will respond in Hebrew either way)
- **Show translation** button surfaces an English line under each NPC reply
- **ESC** or click outside the panel to leave a conversation

## The level

> **The Courtyard** — *Deliver Yael's secret to Nurit.*

Yael is in the upper-left, Nurit in the lower-right. Tamar (a fruit vendor) is in the lower-left and is optional. To win:

1. Talk to Yael. Earn enough trust (be polite, mention Nurit, don't push). She'll share a secret.
2. Walk to Nurit. Communicate the secret to her. The win triggers when her response acknowledges it.

Yael won't share the secret unless trust is at least 2. The conversation is open-ended — there's no scripted path.

## Architecture

```
src/
  types.ts              Shared types (LevelDefinition, NPC, runtime state, API)
  levels/
    courtyard.ts        Statically-defined level data (the future Designer's output)
    index.ts            Level registry
  engine/
    GameEngine.ts       Pure functions: initialState, applyNPCResponse, checkWin
    Renderer.ts         Canvas top-down renderer (tiles, NPCs, player, prompts)
    movement.ts         WASD movement, collision, proximity detection
  components/
    GameView.tsx        <canvas> + render loop
    ChatPanel.tsx       Conversation overlay
    NPCPortrait.tsx     SVG-based animated face (mood-driven, mouth animates while loading)
    ObjectiveBanner.tsx Top-of-screen objective + known-facts chips
    WinScreen.tsx       End-of-level overlay
  api/chat.ts           Frontend POST /api/chat client
  App.tsx               Top-level wiring + game loop + input handling
  styles.css            Theme, layout, animations

server/
  index.ts              Express + CORS + JSON body parsing
  chat.ts               Builds the per-NPC system prompt, calls Claude with structured outputs,
                        parses the JSON response, returns to client
```

## Designed for the Level Designer

`LevelDefinition` in `src/types.ts` is the contract. A level is pure data: a tile grid, NPC positions, NPC personas as plain text, fact definitions, trust thresholds, and a win condition. A future authoring tool will produce this exact shape (or write to a JSON file that gets imported here). The engine, renderer, and chat server all consume the same definition — no level-specific code anywhere.

## Notes & next directions

- **Model:** uses `claude-opus-4-7` with structured outputs (JSON schema). Swap to `claude-sonnet-4-6` in `server/chat.ts` for ~3× faster responses if Opus latency feels slow during play.
- **Prompt caching:** the per-NPC system prompt has `cache_control: ephemeral` so multi-turn conversations only pay cache-read cost on the persona block.
- **No persistence:** game state is in-memory React state. Refresh = restart.
- **Voice:** not yet — text only for MVP. The chat panel UX is shaped to accept push-to-talk later (the portrait already animates a "speaking" mouth while the response loads).
- **Designer UI:** not yet — levels are hand-coded TypeScript today. Adding a UI that produces a `LevelDefinition` JSON is the natural next step.
