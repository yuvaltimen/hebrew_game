# CLAUDE.md

A reference for Claude (and any future agent) picking up work on this repo. Captures the current architecture, conventions, and gotchas — read this first.

---

## What this app is

A browser-based **Hebrew language learning game** for teachers and students. The teacher authors a "scene" — a small 2D top-down world with NPCs, objects, and a goal. The student walks around with WASD, presses SPACE to talk to NPCs in Hebrew, and presses E to pick up objects. The session is exported as JSON + Markdown for the teacher to grade.

The app **does not grade**. Every answer is a free-form Hebrew conversation; the LLM tracks structured signals (concepts conveyed, concepts revealed, triggers fired) but the teacher reads the export and decides.

---

## Stack

- **Frontend**: Vite + React 18 + TypeScript, canvas-based 2D top-down rendering.
- **Backend**: Express + tsx, calls Claude (`@anthropic-ai/sdk`) with structured outputs (JSON schema) and prompt caching on the system prompt.
- **Database**: Supabase Postgres, single table `levels` with `(id text PK, data jsonb, updated_at timestamptz)`. The server uses the **service role key** (bypasses RLS); never expose to the browser.
- **Model**: `claude-opus-4-7` (set in `server/chat.ts`). Swap to `claude-sonnet-4-6` there if Opus latency is an issue.
- **Deployment**: Render. Filesystem is ephemeral, which is why levels live in Supabase, not local files.

### Required env vars

- `ANTHROPIC_API_KEY` — for `/api/chat`.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` — for level persistence.
- `PORT` — Render sets this.
- `DESIGNER_TOKEN` was removed (mock mode is now public; see "Mock mode" below).

---

## The schema (v2) — `src/types.ts` is the source of truth

A scene is a graph of typed entities. Every entity has open-ended `attributes` the curator fills in.

### Top-level

```ts
SceneDefinition {
  id, version: 2, difficulty?
  title_he, title_en, objective_he, objective_en, success_criteria[]
  scene: { setting_description, era, register, atmosphere }
  tiles: TileType[][]               // rectangular, walled perimeter
  spawn: { x, y }
  entities: Entity[]
  concepts: Concept[]
  triggers: Trigger[]
}
```

### Entities

Six kinds, all sharing `{ id, kind, attributes }`:
- **`npc`** — has `name_he/en`, `position`, `theme`, `archetype`, `disposition`, `initial_mood`, `initial_trust`, `knows_about[]`, `watching_for[]`, **`can_reveal[]?`** (concepts the NPC may share), and optional `mock_responses[]`.
- **`object`** — has `name_he/en`, `initial_location` (`{ kind: "tile", pos } | { kind: "held_by", entity_id }`), `visible_to_player`.
- **`location`** — named region with optional bounds.
- **`relationship`** — link between two NPCs (`npc_a`, `npc_b` keys go in `attributes`).
- **`event`** — something that happened *before* the scene (`when`, `who_was_involved`, `consequence` in attributes).
- **`lore`** — free-form scene context, always injected into every NPC's prompt.

**Convention:** attribute keys starting with `_` are **private** to that entity. They appear only in that entity's own system prompt. Non-`_` keys are visible to other entities that `knows_about` this one.

### Concepts (the conversational unit)

```ts
Concept {
  id
  description       // English — fed to the model verbatim. Pedagogical nuance ("be generous in beginner scenes", "high bar for advanced").
  display_he?       // Hebrew — shown to the STUDENT in the in-game progress panel. The actual content (e.g. "תדר 142.8 מגה-הרץ"), not a meta description.
}
```

A concept can be referenced two ways on an NPC:
- **`watching_for: [conceptId]`** — the NPC's structured response is enum-constrained to recognize these (player → NPC info flow).
- **`can_reveal: [conceptId]`** — the NPC may include these in `revealed_concepts` when their reply contains the content (NPC → player info flow).

The same concept can appear in one NPC's `can_reveal` and another NPC's `watching_for` — that's the messenger / info-broker pattern.

### Triggers

```ts
Trigger {
  id
  description        // Teacher-facing English (export header).
  description_he?    // Student-facing Hebrew (in-game bookmarks panel).
  condition: { kind: "concept_recognized" | "concept_revealed" | "object_picked_up" | "object_given" | "npc_met"; ... }
  on_fire: ("bookmark" | "end_scene")[]
}
```

### Mock responses (always-include)

Every NPC ships with `mock_responses[]`. Each entry: keyword `when[]`, `reply_he`, optional `reply_en`, `mood`, `trust_delta`, `recognized_concepts[]`, `revealed_concepts[]`. Empty `when` = catch-all (put last). The matcher walks the array in order and returns the first match.

Mock mode is **the default** at session start. Players opt into the LLM with a confirm prompt (see "Mock mode" below).

---

## Repo layout

```
education_ai/
├── CLAUDE.md                       this file
├── UPGRADE_PLAN.md                 v1→v2 design doc; mostly implemented, kept for context
├── GAME.md, GUIDE.md, RESEARCH.md  PRE-V2 docs. Stale — read with caution. Many concepts (facts, grading metrics) no longer exist.
├── README.md                       short, mostly accurate
│
├── server/
│   ├── index.ts                    Express + routes
│   ├── chat.ts                     LLM call with structured output schema, prompt caching
│   ├── personas.ts                 ★ system-prompt builder from entity graph (the "brain")
│   ├── mocks.ts                    keyword-matched canned-response builder
│   ├── levels.ts                   Supabase CRUD + validation (server-side defense in depth)
│   └── supabase.ts                 lazy client init
│
├── src/
│   ├── types.ts                    ★ schema source of truth (SceneDefinition v2)
│   ├── App.tsx                     view router (start / play / edit)
│   ├── main.tsx
│   ├── styles.css                  all CSS lives here, ~1700 lines, organized in sections
│   │
│   ├── pages/
│   │   ├── StartScreen.tsx         level list, player-name capture, Import JSON modal
│   │   ├── PlayScreen.tsx          game loop + chat + mock toggle + safety prompt
│   │   ├── Editor.tsx              level builder — tabs: Tools / Scene / Entities / Concepts / Triggers
│   │   └── ExportScreen.tsx        post-session screen, downloads JSON + Markdown
│   │
│   ├── components/
│   │   ├── ChatPanel.tsx           conversation overlay, mode banner (mock/LLM)
│   │   ├── ProgressPanel.tsx       in-game right sidebar (objective, People, Holding, Learned, Conveyed, Bookmarks)
│   │   ├── GameView.tsx            <canvas> render loop wrapper
│   │   ├── NPCPortrait.tsx         SVG-based mood-driven portrait
│   │   ├── WinScreen.tsx           legacy end-of-session screen (ExportScreen is preferred)
│   │   └── editor/
│   │       ├── MapEditor.tsx       tile painter + spawn/entity placement
│   │       ├── EntityList.tsx      typed entity list with kind-specific forms
│   │       ├── AttributeEditor.tsx open key-value editor with private (`_prefix`) detection
│   │       ├── SceneForm.tsx       scene-level fields (objective, era, register, atmosphere, difficulty)
│   │       ├── ConceptList.tsx     concept editor with description + display_he
│   │       ├── TriggerList.tsx     trigger editor with condition kinds + description_he
│   │       └── MockResponseList.tsx per-NPC mock authoring
│   │
│   ├── engine/
│   │   ├── GameEngine.ts           pure functions: initialState, applyNPCResponse, openChat/closeChat, pickUpObject, giveObject, setMockMode, endSession, fireTriggers
│   │   ├── movement.ts             WASD + collision (uses isBlockingTile from types)
│   │   └── Renderer.ts             canvas renderer (tiles, NPCs, objects, prompts)
│   │
│   ├── api/
│   │   ├── levels.ts               fetch wrappers + readErr() that surfaces server errors
│   │   └── chat.ts                 single postChat() — designer header is gone
│   │
│   ├── scene/
│   │   └── validate.ts             ★ shared client-side validator, returns { valid, errors[], warnings[] }
│   │
│   ├── export/
│   │   ├── json.ts                 buildExport, strips translations, derives used_real_llm from events
│   │   └── markdown.ts             chronological transcript (interleaved, not per-NPC)
│   │
│   └── seedLevels/
│       ├── hello_world.json        beginner — give-key tutorial
│       ├── bakery.json             beginner — multi-entity errand scene with lore + relationship + event
│       └── shabbat_dinner.json     advanced — 4-NPC political debate
│
├── snippets/
│   ├── desert_level_definition.json   user's working scene (info-broker pattern; demonstrates can_reveal)
│   └── desert_run_export_05012026.md  past playthrough export
│
├── .claude/
│   └── skills/
│       └── scene-builder/SKILL.md  ★ self-contained skill that turns "build me a scene about X" into valid SceneDefinition JSON
│
└── level_definitions/              vestigial — no longer read at runtime (Supabase replaced it)
```

★ = high-leverage edit point. If you want to change game *feel*, start with `personas.ts`. If you want to change what curators specify, start with `types.ts`.

---

## Runtime behaviors

### Mock mode is the default

`initialState` in `GameEngine.ts` sets `mock_mode_active: true`. Sessions begin with mock-only canned replies (instant, free, no LLM call). The toolbar shows a green **🧪 Mock mode** button. Clicking it triggers a `confirm()` dialog explaining the cost; if accepted, the toolbar flips to amber **🤖 LLM mode** and the chat banner switches Hebrew text to "מצב שיחה אמיתי". Going back to mock is unguarded.

The chat banner is always visible at the top of the chat panel — green for mock, amber for LLM, both `dir="rtl"`.

### Per-turn mock tracking

Each `npc_reply` event in `state.events` carries `data.mock: boolean`. The export derives `used_mock_mode` and `used_real_llm` from these (not from the runtime flag) so a mid-session toggle is accurately reflected. The Markdown export header reads:
- "All replies were canned (mock mode — no LLM call)"
- "Mixed — some replies were canned (mock), others from the LLM"
- "All replies came from the LLM"

### Hebrew-first student UI

The progress panel ("Learned", "Conveyed", "Bookmarks") uses `concept.display_he` and `trigger.description_he`. Falls back to the English `description` if missing — the validator emits a **warning** (non-blocking) for missing Hebrew displays.

The editor itself keeps side-by-side Hebrew + English inputs (curator workflow). The `description` (English) is what the model reads in its system prompt and what the teacher reads in the export.

### Concept recognition (player → NPC)

NPC's structured response includes `recognized_concepts: string[]`, enum-constrained to `npc.watching_for`. When the model marks a concept, the engine fires any `concept_recognized` trigger watching that pair, adds the concept to `state.npcs[npcId].recognized`, and adds it to `state.knownFacts`-equivalent (the "Conveyed" set is computed from `npcs[*].recognized`).

### Concept reveal (NPC → player)

Symmetric: `revealed_concepts: string[]`, enum-constrained to `npc.can_reveal`. New reveals add to `state.learned_concepts` and emit a `concept_revealed` event. The "Learned" panel and the markdown transcript both show these. Triggers can fire on `concept_revealed`.

This was added specifically to fix the desert scene problem: previously, when Lina shared "תדר 142.8 מגה-הרץ" the engine had no record. Now the curator adds the concept to her `can_reveal`, the model marks it, and the player sees "★ תדר 142.8 מגה-הרץ" in their Learned panel.

### Tiles

11 types: `stone`, `grass`, `wall`, `path`, `water`, `sand`, `sidewalk`, `street`, `table`, `chair`, `desk`. Blocking tiles (in `BLOCKING_TILES`): `wall`, `water`, `table`, `desk`. `chair` is walkable on purpose (you walk past chairs; tables are obstacles you go around).

`isBlockingTile(t)` is the single source of truth — used by movement, validator, and editor placement.

### Player position / collision

NPCs have a 30px circular collision radius (~75% of a 40px tile). Player can walk past NPCs that are 2+ tiles apart but not into them.

### Objects on the map

Objects with `visible_to_player: true` and `initial_location.kind === "tile"` render on the map and get a "[E] <name>" prompt when the player is near. **E** picks them up. When holding an object and chatting with an NPC, a "↪ Give" button appears. `object_given` triggers fire on give; `object_picked_up` triggers fire on pick up.

### Triggers

Always run on the engine after the relevant event. Multiple `end_scene` triggers can coexist (multiple win paths) — the first to fire ends the session. Triggers don't chain (decided in §9 of UPGRADE_PLAN.md).

### Action menu / object recognition

The action menu UI exists (E to pick up, Give button when chatting). NL action parsing ("I pick up the ball") is **not** implemented — it's on the long-term roadmap.

---

## Editor specifics

- **Tools tab** has the brush row (all 11 tile types, wraps via flex), spawn marker, and the **Map size** controls (width × height inputs, 6–50, applies on Enter/blur, clamps existing entities).
- **Scene tab** has Difficulty dropdown, objectives (Hebrew + English), success criteria (one per line), and the scene framing block (setting, era, register, atmosphere).
- **Entities tab** has a kind filter and per-row expand-to-edit. Each entity has the open `AttributeEditor` (key-value rows; keys starting with `_` get a private badge). NPCs additionally have archetype/disposition/theme/position/`watching_for`/`can_reveal`/`mock_responses`. Objects additionally have `visible_to_player` and a "Move" button to set the tile location.
- **Concepts tab** — id + English description (model + teacher) + `display_he` (student).
- **Triggers tab** — id + English description + `description_he` + condition kind + condition fields + `on_fire` checkboxes. The condition-kind dropdown includes both `concept_recognized` and `concept_revealed`.

The editor right panel uses `padding: 24px 24px 32px` and `gap: 28px` between sections — earlier complaints about cramped fields are fixed.

---

## Validator (`src/scene/validate.ts`)

Shared between client (Import JSON modal, runtime checks) and conceptually mirrored on the server (`server/levels.ts` `validate()` is a separate strict throwing version). Returns `{ valid, errors[], warnings[] }`.

Errors block the import. Warnings include:
- Concept missing `display_he`
- Trigger missing `description_he`
- No `end_scene` trigger anywhere ("scene has no automatic end")

The validator catches the **most useful pedagogical error**: a `concept_recognized` trigger where the NPC isn't `watching_for` that concept, or a `concept_revealed` trigger where the NPC's `can_reveal` doesn't list it. The schema enum constrains the model, so these would never fire.

---

## Scene-builder skill

`.claude/skills/scene-builder/SKILL.md` is a **self-contained** spec — anyone can paste the body of that file into any agent's system prompt and get a SceneDefinition out from a natural-language description.

What the skill enforces:
- Triangle pattern (helper + holder + recipient) for intermediate scenes; info-broker pattern with `can_reveal` for messenger-style; persuasion for advanced.
- 1–2 NPCs (beginner) / 3 NPCs (intermediate) / 4–5 NPCs (advanced).
- Map size 12×8 / 16×10 / 18×12 by difficulty.
- Walled perimeter, NPCs on walkable tiles, NPCs ≥4 tiles apart.
- **Mock responses for every NPC** (4+ entries: critical-path / help / greeting / catch-all).
- **Hebrew `display_he` for every concept and `description_he` for every trigger** — non-empty, no English words.
- Private `_prefix` attributes for vulnerabilities/secrets.
- One concept per major NPC; high-bar descriptions for advanced; generous descriptions for beginner.

Invoke in Claude Code with `/scene-builder` followed by a description. From other agents, paste the body of the SKILL.md file as the system prompt.

---

## Common workflows

### Run locally

```sh
cp .env.example .env
# fill in ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
npm install
npm run dev
# → http://localhost:5173 (Vite proxies /api/* to :3001)
```

`npm run dev` runs `server` (tsx watch) and `client` (vite) concurrently. `npm run build` builds the frontend; `npm run start` runs the production server (which serves `dist/` for non-`/api/*` routes).

### Add a new scene

Three paths:
1. **Editor** — `+ New scene` from start screen, fill out the tabs, Save.
2. **Skill** — `/scene-builder a small flower shop, the owner has to be persuaded the gesture is genuine` → paste output into Import JSON.
3. **Direct API** — `curl -X POST <url>/api/levels -d @scene.json -H 'Content-Type: application/json'`.

The Import JSON modal validates client-side before posting; if a row already exists it offers Replace.

### Add a seed scene (ships in the binary)

1. Drop a JSON file in `src/seedLevels/`.
2. Import it in `server/levels.ts` and add to `SEEDS[]`.
3. Restart the server. `seedIfMissing()` inserts the row if absent (it never overwrites).

To force re-seeding after a content change, `delete from public.levels where id = '<id>'` in Supabase, then restart.

### Update an existing seed

The seed-on-boot **never overwrites**. Either delete the Supabase row first, or use the Import JSON modal's Replace flow.

### Test a scene without API tokens

Just play it. Mock mode is the default. The seed scenes all have full mock coverage. Switch to LLM only when you want to evaluate authentic Hebrew interaction.

### Migrate v1 levels in Supabase

`listLevels()` filters out non-v2 rows with a `console.warn`. To clean: `delete from public.levels where (data->>'version') is null` in Supabase.

---

## Conventions and preferences

These came up across multiple sessions; encode them.

- **Hebrew-first for students.** Every player-facing string is Hebrew. English is allowed in tiny indicators ("Learned", "Conveyed") but never in body content.
- **No grading.** The app does not score language production. The teacher reads the export and grades. If you find yourself writing a "score" trigger or a vocabulary auto-grader, stop.
- **Mock mode is the default.** LLM is opt-in with a confirm prompt. Default scenes ship with full mocks so students can play without burning tokens.
- **Open attributes, not fixed schemas.** When a curator wants to add detail to an NPC (or any entity), they add an attribute key. Don't extend the schema — extend the prompt-injection logic if needed.
- **`_prefix` attributes are private.** `_what_could_change_my_mind`, `_secret`, etc. — only the owning entity sees them. Public attributes appear in any other entity's prompt that `knows_about` this one.
- **English `description` for the model, Hebrew `display_he` for the student.** Same for `description_he`. Don't mix languages.
- **Anthropic prompt caching is on the system prompt** with `cache_control: ephemeral`. Volatile state (turn-by-turn trust, recognized so far, inventory) goes in the user message. Don't make the system prompt depend on game state — you'll lose the cache.
- **Don't add features for hypothetical future use.** Three near-duplicates is better than a premature abstraction.
- **`server/personas.ts` is where game feel lives.** Edit the archetype/disposition rules to change conversational craft. Don't push behavior into individual scene files.

---

## Gotchas

- **Supabase is the only persistence.** The `level_definitions/` directory is vestigial — `server/levels.ts` no longer reads from it.
- **Render's filesystem is ephemeral.** Don't write anything to disk expecting it to survive a restart.
- **Seed-on-boot doesn't overwrite.** A new seed's content changes won't propagate to existing rows. Drop the row to re-seed.
- **`can_reveal`, `display_he`, `description_he`, `difficulty` are optional** for backward compatibility. Older Supabase rows might lack them. The UI handles fallbacks; the validator emits warnings.
- **`watching_for` and `can_reveal` are required arrays** on NPCs (can be empty `[]`). The schema enum binds the model — if you reference a concept in a trigger but the NPC doesn't list it in the relevant array, the trigger will never fire.
- **NPCs block movement, chairs don't.** Putting an NPC on a wall/water/table tile makes them unreachable. Validator catches this.
- **Designer Mode and `DESIGNER_TOKEN` were removed.** Mock mode is now public. Old setting-up-the-token instructions in `GUIDE.md` are stale.
- **Some scenes in the wild may be v1.** `listLevels()` filters them out and warns; the editor would error if it tried to load one. If a curator complains a scene "disappeared", it's likely a v1 row.
- **GAME.md / GUIDE.md / RESEARCH.md are stale.** They predate the v2 refactor. Trust `types.ts` and the `SKILL.md` over those docs.
- **Two validators exist.** Server-side throws on first error (`server/levels.ts validate()`); client-side returns the full list (`src/scene/validate.ts validateScene()`). The client one is more permissive (only warns on missing Hebrew displays) — keep them in agreement on the **error** surface, just not the warnings.

---

## Where to look first

| You want to... | Open... |
|---|---|
| Change the schema | `src/types.ts` |
| Change how NPCs feel | `server/personas.ts` |
| Change concept-recognition rules | `server/chat.ts` `buildSchema` |
| Tune the editor UX | `src/pages/Editor.tsx` + `src/components/editor/*` |
| Fix a renderer bug | `src/engine/Renderer.ts` |
| Add a new tile type | `src/types.ts` (TileType + BLOCKING_TILES + TILE_TYPES) → renderer + map editor + brush styles in `styles.css` |
| Add a new trigger condition kind | `src/types.ts` → `engine/GameEngine.ts fireTriggers*` → `editor/TriggerList.tsx` → `scene/validate.ts` → `server/levels.ts` |
| Change the export format | `src/export/markdown.ts` and `src/export/json.ts` |
| Update what the skill produces | `.claude/skills/scene-builder/SKILL.md` |
| See a working scene with the latest features | `snippets/desert_level_definition.json` (info-broker pattern with `can_reveal`) |

---

## Recent feature timeline (most recent first)

These are recent additions worth knowing about — useful when an old comment or behavior surprises you.

1. **Mock-as-default with safety prompt** — sessions start in mock mode; LLM requires `confirm()`. Export distinguishes mock-only / mixed / LLM-only.
2. **Hebrew-first student UI** — `Concept.display_he`, `Trigger.description_he`. Student-facing UI is Hebrew-only; English `description` reserved for model + teacher export.
3. **`revealed_concepts` / `can_reveal`** — symmetric to `recognized_concepts` / `watching_for`. Tracks NPC → player info flow. Adds "Learned" panel and `concept_revealed` triggers.
4. **6 new tile types** — sand, sidewalk, street, table, chair, desk. Centralized `isBlockingTile()` helper.
5. **Difficulty chips** — beginner/intermediate/advanced, color-coded on level cards.
6. **Map size editable** in the editor (6–50 tiles each dim, clamps positions on shrink).
7. **Import JSON modal** with full client-side validation (`src/scene/validate.ts`), file picker + paste textarea, conflict-replace flow.
8. **Player-name capture** on start screen (persisted in localStorage), shown in export header and filename.
9. **Layout-independent keyboard input** — uses `e.code` instead of `e.key`, so AZERTY/QWERTZ/Hebrew layouts all work.
10. **Chronological export transcript** — single timeline with player/NPC alternation + interleaved object/trigger events, replacing per-NPC sections.
11. **Translations stripped from exports** — JSON and Markdown are Hebrew-only for the conversation; English metadata stays.

---

## Open questions / future directions

The big-ticket items from `UPGRADE_PLAN.md` that are NOT yet implemented:

- Per-fact / per-concept trust thresholds (curator override of archetype default).
- Auto-test harness (simulate a "test player" agent, verify win triggers fire).
- NL action parsing — the player typing "I pick up the ball" routes to `pickUpObject`.
- Voice (STT + TTS) — the chat panel UI is shaped for it; no implementation yet.
- Multi-room scenes.
- Branching narratives (multiple `end_scene` triggers exist, but no post-win recap that's branch-aware).
- Conversation memory across scenes (player profile + scene history).

The skill tracks the same pattern set; updating either should usually update both.
