# Upgrade Plan — From Social Puzzle to AI-Native Scene Engine

This document is a working plan to evolve the current Hebrew language game from a small social-puzzle MVP into a richer **scene authoring + transcript-export tool for Hebrew teachers**. It captures the critique of the current state, a new mental model, the schema and architecture changes that follow, and a phased implementation path.

It is intentionally opinionated and concrete. You should be able to read it and start cutting issues.

---

## 1. Why upgrade

### What the MVP got right

- The level data is **pure JSON, level-engine-agnostic**. Every consumer (engine, renderer, chat server) reads from `LevelDefinition`. This boundary is worth preserving.
- The **archetype × disposition** design *as a starting kit* is sound. Curators don't have to write prose to get a coherent character.
- The chat protocol is **structured**: `reply_he / reply_en / mood / trust_delta / shared_facts / received_facts` is the right shape — a free-text response would have made everything downstream harder.
- Mock mode + Designer Mode is a pragmatic curator workflow.

### What's shallow

1. **Personalities are over-prescribed and under-specified.** `archetype` × `disposition` produces 16 cells, but in practice every character feels archetype-shaped. There's nowhere to write *who this person actually is*: their history, mannerisms, what they want, what they fear, who they care about. `flavor` exists but the GUIDE actively discourages using it.

2. **Facts are doing too much.** A `Fact` is simultaneously: knowledge an NPC has, the win-condition trigger, and a dialogue artifact. The same word ("fact") covers "Yael's grandmother's recipe is in Erez's coat" *and* "Dana avoids Erez". These are different categories of information and should be modeled as such.

3. **No notion of objects, locations, relationships, or events.** A scene is *just* characters + facts + a tile grid. There's no way for the curator to say:
   - The basketball is on the courtyard bench.
   - Dana and Erez were close friends ten years ago.
   - The café closes at 6pm and Maya is anxious about it.
   - Earlier today, the player saw Yael crying.

4. **No scene-level context.** The system prompt currently injects `Setting: ${level.title_en}` — that's the entire setting description sent to the model. There's no atmosphere, no era, no cultural register, no "this is a 1950s kibbutz" or "this is a modern Tel Aviv café." The model has to invent everything.

5. **Win conditions are too narrow.** Today only `fact_delivered` actually triggers a win. `vocabulary_used` exists but doesn't grade. `free_play` is a stub. This forces every level into the messenger-puzzle shape.

6. **The app is doing grading work that should belong to the teacher.** The vocabulary grader is unimplemented for a reason — automatic grading of language production is hard, and any rubric the app picks will conflict with the teacher's. The grading metric concept should be retired entirely. Teachers grade; the app's job is to give them everything they need.

7. **There's no session export.** The teacher can't see what the student did, which words they used, where they got stuck, what was funny, what was wrong. Without this, the app isn't useful as a teaching tool — just a toy.

### The new direction in one sentence

> Scenes are **graphs of typed entities with curator-defined attributes**. The teacher builds the world. The student plays through it. The full session — every message, every state change, every entity touched — is **exportable for the teacher to review**.

---

## 2. Mental model

### Entities are the unit of authoring

Replace `facts` and the implicit-only `npcs` array with a single, typed list of **entities**. Every entity has:

- `id` — stable slug, machine-readable
- `kind` — discriminator (`npc | object | location | relationship | event | lore`)
- `name_he / name_en` — display names (optional for non-rendered kinds like `relationship`)
- `attributes` — an open key-value map the curator fills in. **This is the AI-native part.** The curator can attach any descriptive attributes they want, and the engine injects them as structured context into the relevant NPC's system prompt.

Entity kinds:

| Kind | Purpose | Example attributes |
|---|---|---|
| `npc` | Conversational character | `personality`, `appearance`, `current_state`, `goals`, `fears` |
| `object` | A discrete thing in the scene (basketball, letter, key, cake) | `location_id`, `appearance`, `significance`, `state` (`whole/torn/sealed`) |
| `location` | A named sub-area within the scene | `description`, `mood`, `notable_features` |
| `relationship` | A directional or symmetric link between two NPCs | `npc_a`, `npc_b`, `kind` (`friends/estranged/family/colleagues`), `history`, `current_temperature` |
| `event` | Something that happened *before the scene starts* and shapes it | `when`, `who_was_involved`, `consequence` |
| `lore` | Free-form scene context the curator wants present in every NPC's mind | `description` |

This list is **closed** for the engine but the **attributes are open**. A teacher writing a Tel Aviv café scene might give Erez attributes like `coat_pocket_contents`, `last_meal`, `mood_about_dana`. None of these are special — they're just strings injected as structured context.

### Why "open attributes" works for AI

A traditional schema would force you to design every field upfront ("does the model need a `mood` field? a `motivation` field? a `secret` field?"). With open attributes, the curator describes the entity in whatever shape feels natural, and the model — which is good at consuming structured prose — uses it.

The trick is to inject attributes **as labeled key-value blocks**, not paragraphs. Models track `coat_pocket_contents: "the recipe, folded into a napkin"` better than they track *"In his coat pocket, folded into a napkin, is the recipe."* The attribute label acts as an addressable handle.

### Relationships are first-class

Today, the only between-NPC link is "they share a level." That's not enough. A `relationship` entity binds two NPCs with a curator-described history and current state:

```json
{
  "id": "dana_erez_estrangement",
  "kind": "relationship",
  "attributes": {
    "npc_a": "dana",
    "npc_b": "erez",
    "type": "estranged",
    "history": "They were close friends in their twenties. Ten years ago Erez took Dana's grandmother's recipe to copy and never returned it. Dana stopped speaking to him.",
    "current_temperature": "Dana avoids the topic. Erez carries shame and would apologize if given a clean opening."
  }
}
```

Both NPCs' system prompts include this relationship when assembled (see §4). The model can now reason about *both sides* of the social dynamic, not just the side it's currently playing.

### Scenes have lore and setting

A new top-level `scene` block carries the curator's setting description, era, register, and any general lore. This goes into every NPC's system prompt, cached aggressively (it doesn't change between turns).

```json
{
  "scene": {
    "title_he": "הקפה של מאיה",
    "title_en": "Maya's Café",
    "setting_description": "A small Tel Aviv café on a side street near the shuk. Mid-afternoon, weekday — quiet. Wooden tables, peeling paint, an espresso machine that has seen better decades. The air smells of cardamom coffee and bourekas warming in a glass case.",
    "era": "Present day, 2020s.",
    "register": "Casual modern Hebrew. Slang is fine. Some characters use Yiddishisms (Maya).",
    "atmosphere": "Warm, slightly worn-down, intimate. A place where regulars are known by name."
  }
}
```

The curator can also add `lore` entities for anything that doesn't fit (e.g., "the mayor announced today that the city is widening the street, threatening the café's outdoor seating").

### Objectives are described, not graded

Replace `grading: GradingMetric` with `objective: string` (free-form description of what the student is trying to do) and an optional `success_criteria: string[]` array of curator-described, *unscored* signals the teacher will look for in the export.

```json
{
  "objective_he": "תעזור לארז להתפייס עם דנה.",
  "objective_en": "Help Erez reconcile with Dana.",
  "success_criteria": [
    "The student gets Erez to acknowledge the recipe history.",
    "The student conveys an apology from Erez to Dana.",
    "Dana's response indicates she's open to it."
  ]
}
```

The app **does not check** these. They show up in the teacher's export so they can grade against them. (We don't drop the win-trigger entirely; see §3 on `triggers`.)

### Events as first-class things that happen during play

A scene can have curator-defined **triggers** — pattern-matched events that get recorded in the transcript when they fire. Triggers don't end the level (unless the curator explicitly says so); they're *bookmarks for the teacher*.

```json
{
  "triggers": [
    {
      "id": "apology_delivered",
      "description": "Dana acknowledges the apology",
      "condition": { "kind": "fact_received", "npc": "dana", "concept": "erez_apology" },
      "on_fire": ["bookmark"]
    }
  ]
}
```

`on_fire: ["end_scene"]` would auto-end the scene when the trigger fires (the messenger-puzzle case from the current `fact_delivered` grading). Default is just bookmark.

### Player actions go beyond dialogue

The player can also take **actions** that aren't speech: *examine an object*, *pick up*, *give*, *go to*, *show*. These are recognized either:

- via a small action menu (deterministic) — UI affordance per object/NPC.
- via the chat input parsed by a lightweight **action-recognition LLM call** (open-ended) — see §4.

Actions update scene state (object locations, NPC inventories, who-saw-what) and are recorded in the transcript.

### Export is the product

Every play session produces a **transcript artifact** the teacher can review. JSON for archive, Markdown/HTML for reading. Includes:

- The full `LevelDefinition` (so the export is self-contained — the teacher doesn't need access to the editor).
- Every player message, every NPC response (Hebrew + translation + mood).
- Every action the player took.
- Every trigger that fired and when.
- Total duration, time per NPC, vocabulary used (raw, not graded).
- The student's final state (which entities they touched, which NPCs they met).
- *Optional teacher annotations area* (rendered blank, written into when grading).

---

## 3. Schema changes

This is the proposed new `LevelDefinition`. It is **not backward-compatible** with the current shape. We migrate existing levels (§7).

### `src/types.ts`

```ts
// ---- Top-level scene definition ----

export interface SceneDefinition {
  id: string;
  version: 2;                 // bump from implicit v1

  // Human-readable scene framing.
  title_he: string;
  title_en: string;
  objective_he: string;
  objective_en: string;
  success_criteria: string[]; // curator-described, unscored. Shown to teacher in export.

  // The setting prose injected into every NPC's system prompt.
  scene: {
    setting_description: string;
    era: string;
    register: string;
    atmosphere: string;
  };

  // Map.
  tiles: TileType[][];
  spawn: Vec2;

  // The single typed entity list. Replaces `npcs` and `facts`.
  entities: Entity[];

  // Optional curator-defined triggers.
  triggers: Trigger[];
}

// ---- Entities ----

export type Entity =
  | NPCEntity
  | ObjectEntity
  | LocationEntity
  | RelationshipEntity
  | EventEntity
  | LoreEntity;

interface EntityBase {
  id: string;
  kind: EntityKind;
  name_he?: string;
  name_en?: string;
  attributes: Record<string, string | string[]>;  // curator-defined
}

export type EntityKind =
  | "npc"
  | "object"
  | "location"
  | "relationship"
  | "event"
  | "lore";

export interface NPCEntity extends EntityBase {
  kind: "npc";
  name_he: string;
  name_en: string;
  position: Vec2;
  theme: NPCTheme;
  // Archetype + disposition kept as STARTERS, not as the whole personality.
  // Curator can override any aspect via attributes.
  archetype?: NPCArchetype;
  disposition?: NPCDisposition;
  // Curator-controlled list of entity ids this NPC is aware of. Shapes which
  // entity attributes get injected into this NPC's system prompt.
  knows_about: string[];
  // Curator's opening mood for this NPC.
  initial_mood: Mood;
  // Optional designer-only mock responses (carried forward from current MVP).
  mock_responses?: MockResponse[];
}

export interface ObjectEntity extends EntityBase {
  kind: "object";
  name_he: string;
  name_en: string;
  // Where the object starts. Either a tile coordinate (visible on the map) or
  // an entity id (in someone's pocket / at a location).
  initial_location: { kind: "tile"; pos: Vec2 } | { kind: "held_by"; entity_id: string };
  visible_to_player: boolean;  // true = renders on the map; false = hidden until discovered
}

export interface LocationEntity extends EntityBase {
  kind: "location";
  name_he: string;
  name_en: string;
  // A tile-bounded area that gives a sub-region of the map a name + description.
  // Optional: NPCs can reference locations by id.
  bounds?: { x: number; y: number; w: number; h: number };
}

export interface RelationshipEntity extends EntityBase {
  kind: "relationship";
  // Required attributes: { npc_a, npc_b, type, history, current_temperature }
  // Engine reads these by key when assembling NPC prompts.
}

export interface EventEntity extends EntityBase {
  kind: "event";
  // Required attributes: { when, who_was_involved, consequence }
}

export interface LoreEntity extends EntityBase {
  kind: "lore";
  // Free-form lore. Always injected into every NPC's system prompt.
}

// ---- Triggers ----

export interface Trigger {
  id: string;
  description: string;
  condition: TriggerCondition;
  on_fire: TriggerEffect[];
}

export type TriggerCondition =
  | { kind: "fact_received"; npc: string; concept: string }   // see §4 on concepts
  | { kind: "object_given"; from: string; to: string; object: string }
  | { kind: "object_picked_up"; by: "player"; object: string }
  | { kind: "npc_met"; npc: string }
  | { kind: "custom"; description: string };  // model-recognized; see §4

export type TriggerEffect =
  | "bookmark"
  | "end_scene"
  | { kind: "set_attribute"; entity: string; key: string; value: string }
  | { kind: "spawn_dialogue"; npc: string; line_he: string; line_en: string };
```

A few notes on the shape:

- **Attributes are stringly-typed.** This is deliberate — the curator types prose, not structured data. Models consume prose well. Validation is "is the key a non-empty string."
- **`knows_about: string[]` replaces `knows`/`expects`.** It's the curator's explicit list of which entities (and through them, which attributes) get injected into this NPC's system prompt. Defaults to all `npc` entities + relationships involving this NPC + scene-wide `lore`/`event` entities. The curator can prune.
- **No more `facts`.** What was a fact becomes either: an attribute on an entity (`erez.attributes.coat_pocket_contents`), an `event` entity (`erez_took_recipe`), or a `lore` entity. The curator picks the most natural shape.
- **Concepts replace fact IDs** in trigger conditions. A "concept" is a curator-defined intent the engine asks the model to recognize: "did the player just convey an apology from Erez?" — see §4.
- **Triggers' `on_fire` defaults to `bookmark`.** The teacher sees them in the export, but they don't end the scene. `end_scene` is opt-in for messenger-puzzle levels.

### Runtime state

```ts
export interface SceneRuntimeState {
  sceneId: string;
  startedAt: string;          // ISO timestamp
  player: { position: Vec2; facing: Direction };

  // Per-NPC volatile state.
  npcs: Record<string, {
    trust: number;
    mood: Mood;
    chat_history: ChatMessage[];
    last_seen_turn?: number;
  }>;

  // Object location tracker. Keyed by object id. Value points to where it
  // currently is — different from initial_location, which is static curator data.
  object_locations: Record<string, ObjectLocation>;

  // Player inventory.
  player_inventory: string[];  // entity ids

  // Triggers that have fired this session, in order.
  fired_triggers: Array<{ trigger_id: string; turn: number; at: string }>;

  // Action log: every player action, every NPC reply, every state change.
  // The export is built from this.
  events: SessionEvent[];
}

export type ObjectLocation =
  | { kind: "tile"; pos: Vec2 }
  | { kind: "held_by"; entity_id: string };

export interface SessionEvent {
  turn: number;
  at: string;
  kind:
    | "player_message"
    | "npc_reply"
    | "player_action"
    | "trigger_fired"
    | "state_change";
  data: unknown;  // shape per kind
}
```

---

## 4. Architecture changes

### Context injection: build the NPC's system prompt from the entity graph

Today's `buildSystemPrompt` (`server/personas.ts:91`) takes only `level` and `npc` and constructs the prompt from archetype × disposition × fact list. The new builder takes the full entity graph and assembles the prompt from:

1. **Stable scene block** (cache-friendly, never changes mid-session):
   - Scene framing prose
   - Lore entities (every one)
   - Events
   - This NPC's identity, archetype, disposition, attributes
   - Relationships involving this NPC
   - All other NPCs the curator marked under `knows_about` (with their attributes filtered to what's curator-public; see below)
   - Object entities the NPC `knows_about`, with their initial state
   - Conversational rules (carried forward from current `personas.ts`)

2. **Volatile state block** (uncached, changes every turn):
   - Current trust toward player
   - Current mood
   - Current scene state: where each tracked object is now, which NPCs the player has met, fired triggers
   - Concise summary of recent player actions

The split mirrors the current `system` (cached) / `messages` (uncached) division but pushes more state into `messages` so the system prompt can be cached more aggressively.

#### Anthropic prompt caching strategy

Already in place (`cache_control: ephemeral`). Preserve it. The new shape benefits even more: scene description + entity attributes + relationships are large and stable, so cache hit rate should be high across multi-turn conversations.

For the AI SDK migration (out of scope here), Anthropic-specific caching survives via `providerOptions.anthropic.cacheControl`.

#### Public vs private attributes on entities

A subtle but important rule: not every attribute of NPC A should be visible to NPC B's prompt. Erez's `coat_pocket_contents` is a private attribute he wouldn't broadcast.

Two approaches, in order of preference:

- **Convention-based:** attributes prefixed with `_` are private (only injected into that entity's own prompt). Simple, works, low ceremony.
- **Explicit:** every attribute has a `visibility` field (`self | scene | public`). More flexible but more authoring overhead.

Recommend convention-based (`_coat_pocket_contents`) for the first pass. Trivial to migrate to explicit later.

### Concept recognition replaces hardcoded fact matching

Today, `received_facts` requires the model to return a fact ID from a closed enum. That works because facts are pre-defined.

In the new model, the curator describes a **concept** — "Erez's apology to Dana" — and the engine asks the model: *did the player just convey this concept?*

Two ways to implement:

1. **Inline in the NPC turn.** The NPC's structured response includes `recognized_concepts: string[]` (from a curator-defined enum on the NPC's `knows_about` triggers). This is one extra property on the existing JSON schema.

2. **Separate recognition pass.** After each player message, a small dedicated call asks "of these N curator-defined concepts, which (if any) did the player just convey?" Returns `{ matches: string[] }`. More accurate, more costly.

Recommend (1) for the first pass — same shape as today, no extra LLM call, low risk.

### Action recognition (player actions beyond speech)

Two paths, both supported:

1. **Action menu UI** — when the player is near an object, show a small affordance: `[E] examine`, `[P] pick up`, `[G] give to…`. Deterministic. Easy to ground.
2. **Natural-language action parsing** — if the player types "I pick up the basketball," the chat server first runs a fast, cheap classifier call (`claude-haiku-4-5`) with the current scene state and a list of allowed action shapes. If it confidently classifies, the action runs and we skip the NPC dialogue call. If not, the message is treated as speech (current path).

For the first iteration, ship (1) only. (2) is a research-leaning extension once the rest of the system is settled.

### Scene state mutates and gets fed back into context

When an action fires (player picks up the basketball), the `object_locations` map updates. The next NPC dialogue call gets a fresh volatile-state block: *"The player is currently holding: basketball."* NPCs can react to this without the model needing to remember it across turns — it's re-stated every turn.

### Session event log is append-only

Every meaningful thing — player message, NPC reply, action, trigger — appends to `SceneRuntimeState.events`. The export is built from this log; the runtime state is built from replay of this log if needed. This is the durable artifact.

### What `chat.ts` does on each turn

```text
1. Load scene + state.
2. If the player's input is action-shaped (UI menu): execute action, update state, append events, return.
3. Else (speech): build NPC system prompt from entity graph (cached) + volatile state block.
4. Call model with structured output schema:
   { reply_he, reply_en, mood, trust_delta, recognized_concepts[] }
5. Parse, validate.
6. Apply trust_delta, set mood.
7. For each recognized_concept: check matching triggers, fire if matched.
8. Append events.
9. Return reply to client.
```

Mock mode survives unchanged in shape — it now matches against curator-defined concepts and attributes instead of fact IDs.

---

## 5. UI changes

### Editor: a new shape

The current editor has tabs for **Tools / Objective / NPCs / Facts**. Replace with:

- **Scene** — title, objective, success criteria, setting description, era, register, atmosphere.
- **Map** — same as today.
- **Entities** — a single list, filterable by kind (NPC / Object / Location / Relationship / Event / Lore). Each row has an inline "kind" badge and expands to a kind-specific form.
  - For each entity, an **Attributes** section: a key-value editor where the curator types arbitrary keys (with autocomplete for common ones per kind: `personality`, `appearance`, `goals`, `fears`, `_secret`, `history`, etc.). Each value is a multiline string. Values can be lists too (rendered as one-per-line).
- **Triggers** — list of curator-defined triggers, each with a description, condition (form per kind), and effects.
- **Mocks** — designer-only, unchanged in shape but operates on concepts/attributes instead of fact IDs.

### Curator hints in the UI

The Entities tab should suggest "starter attributes" based on entity kind. For an NPC, prepopulate keys with empty values: `personality`, `appearance`, `goals`, `current_state`. The curator can keep, edit, delete, or add. This gives the cute-indie feel of "fill in the blanks" without locking into a fixed schema.

### Play screen

Mostly unchanged from MVP. Two additions:

- **Action affordance.** When the player is near an object (or holding one and near an NPC), small contextual buttons render at the bottom of the screen: `[E] Examine`, `[P] Pick up`, `[G] Give`. The hotkeys are documented in the existing footer.
- **Scene state sidebar.** The current right panel ("Learned facts") becomes "What you know" — it lists entities the player has encountered and any concepts they've conveyed/received. No fact-card-with-deliver-arrow theater; just a clean list. The "secret" highlight is gone (it was bound to the `fact_delivered` grading).

### Post-play: the export screen (new)

When the scene ends (either via `end_scene` trigger, the player hitting an "I'm done" button, or the timer running out if the curator set one), show an **Export screen**:

- Recap of the session: duration, NPCs spoken to, objectives completed, triggers fired.
- A button: **Download transcript (Markdown)**.
- A button: **Download transcript (JSON)**.
- A button: **Email to teacher** *(optional, future)* — pre-fills mailto: with the markdown body.
- A "Play again" button.

The teacher can paste the markdown into Google Docs and annotate; the JSON archives the full structured record.

### Start screen

Unchanged in shape; the level cards just show different metadata (objective text, entity counts by kind instead of NPC count).

---

## 6. Session export format

### JSON (machine-readable, full fidelity)

```json
{
  "schema_version": 2,
  "scene": { /* full SceneDefinition snapshot */ },
  "session": {
    "started_at": "2026-05-01T14:22:31Z",
    "ended_at": "2026-05-01T14:38:04Z",
    "duration_seconds": 933,
    "player_id": null,
    "events": [
      { "turn": 1, "at": "...", "kind": "npc_met", "data": { "npc": "maya" } },
      { "turn": 1, "at": "...", "kind": "player_message", "data": { "to": "maya", "text_he": "שלום" } },
      { "turn": 1, "at": "...", "kind": "npc_reply", "data": { "from": "maya", "reply_he": "...", "reply_en": "...", "mood": "warm", "trust": 1, "recognized_concepts": [] } },
      ...
    ],
    "triggers_fired": ["apology_delivered"],
    "objectives_completed": ["help_erez_apologize"],
    "vocabulary_used": ["שלום", "מצטער", "מתכון", "חבר"]
  }
}
```

### Markdown (human-readable, teacher-grading friendly)

```markdown
# Session: The Café — Yuval, 2026-05-01

**Duration:** 15:33 — **Objective:** Help Erez reconcile with Dana

## Success criteria
- [x] Got Erez to acknowledge the recipe history
- [x] Conveyed an apology from Erez to Dana
- [ ] Dana indicated openness

## Conversation with Maya (3 turns, 1:42)

> **Yuval:** שלום
> **Maya:** שלום, חמוד! מה תרצה?
>     *(Hello, sweetie! What would you like?)*
>
> **Yuval:** מי האנשים שם?
>     *(Who are those people?)*
> **Maya:** [explains Dana and Erez] *concept conveyed: relationship_history*

...

## Vocabulary used
שלום · מצטער · מתכון · חבר · קפה · ...

## Teacher notes
________________
```

The markdown view is the one the teacher will actually read. Build it carefully.

---

## 7. Migration path

### From v1 levels to v2

A one-time migration script (`scripts/migrate-v1-to-v2.ts`) reads each v1 `LevelDefinition` from Supabase and writes a v2 `SceneDefinition`:

1. `title_*` / `objective_*` carry over.
2. `tiles` / `spawn` carry over.
3. Each v1 NPC becomes a v2 `NPCEntity`. `flavor` text becomes `attributes.personality`. `archetype` and `disposition` are preserved as starter scaffolding. `knows` / `expects` map to `knows_about`: the entity ids the NPC was associated with.
4. Each v1 `fact` is examined:
   - If it's a piece of knowledge attached to an NPC's identity (e.g., "Yael's secret message") → becomes a private attribute on that NPC (`_secret_message: "המפתח האדום מתחת לעציץ"`).
   - If it's a piece of inter-character lore (e.g., "Dana avoids Erez") → becomes a `relationship` entity.
   - If it's an event (e.g., "Erez took the recipe ten years ago") → becomes an `event` entity.
   - If it's pure scene context → becomes a `lore` entity.
   The migration is heuristic (curator review recommended), not perfect.
5. `grading.type === "fact_delivered"` → becomes a `Trigger` with `condition.kind === "fact_received"` (concept = the fact id) and `on_fire: ["bookmark", "end_scene"]`.
6. `grading.type === "vocabulary_used"` → dropped. The export shows vocabulary used regardless.
7. `grading.type === "free_play"` → dropped. All scenes are free-play unless they have an `end_scene` trigger.
8. `mockResponses` carry over with concepts substituted for fact IDs (best-effort, may need curator pass).

The migration should produce a `SceneDefinition` with `version: 2`. The server gates: v1 levels are still readable but flagged as deprecated; v2 is the new default for the editor.

For the courtyard specifically (the one shipped seed), I'd recommend hand-converting it as the v2 reference example rather than running the script — it'll be the documentation.

### Backwards compatibility

Don't bother. The MVP has a small user base and v1 levels are in Supabase, not on customers' machines. Migrate, ship v2, retire v1. The seed level is hand-rebuilt in v2 form.

---

## 8. Phased implementation

These are the suggested PRs. Each is mergeable on its own.

### Phase 1 — Schema + read path

- Add v2 types to `src/types.ts` alongside v1. Don't delete v1 yet.
- Update `server/personas.ts` to expose a new `buildSystemPromptV2` that takes a `SceneDefinition` and renders the prompt from the entity graph. v1 path stays.
- Update `server/chat.ts` to dispatch on `scene.version`: v1 → existing path, v2 → new path.
- Add a `scene.version === 2` test fixture (a hand-written café scene).

**Out of scope:** the editor. The new format is hand-edited JSON in this phase.

### Phase 2 — Editor for v2

- Rewrite `src/pages/Editor.tsx` and `src/components/editor/*` for the new structure. Tabs become: Scene / Map / Entities / Triggers.
- Entity editor with kind-specific forms + open attribute editor.
- Drop FactList, ObjectiveForm (replaced by SceneForm).

**Out of scope:** session export.

### Phase 3 — Session event log + state mutations

- Refactor `src/engine/GameEngine.ts` to emit a `SessionEvent` for every state change.
- Add `object_locations` and `player_inventory` to runtime state.
- Action menu UI for objects (examine / pick up / give).

**Out of scope:** action recognition LLM call (keep on the roadmap).

### Phase 4 — Export

- New `src/pages/ExportScreen.tsx` with download buttons.
- Markdown and JSON exporters under `src/export/`.
- Triggered by scene end (manual button + `end_scene` trigger).

### Phase 5 — Migration

- `scripts/migrate-v1-to-v2.ts`.
- Run against Supabase (dry run first; write to a separate column or table).
- Hand-rebuild the courtyard seed in v2.
- Remove v1 types and code paths.

### Phase 6 — Polish & advanced features

- Concept recognition pass (separate LLM call) as a quality upgrade.
- Natural-language action parsing.
- Teacher annotation flow (export → notes inline → re-export with notes).

---

## 9. Open questions worth deciding before Phase 1

1. **Convention-based vs explicit attribute visibility?** Recommend `_prefix = private`. Cheap to start with, can upgrade.
2. **Should triggers be able to chain?** (Trigger A fires → spawns dialogue → that dialogue mentions thing → which fires Trigger B.) Recommend no for now; flag if needed.
3. **Should we cap entity attribute values to keep prompts bounded?** Recommend a soft cap of 500 chars per value, with a warning in the editor. Curators can override with a `force` checkbox.
4. **How are concepts named — id, prose, or both?** Recommend both: each concept has a stable `id` and a `description`. The id is what triggers reference; the description is what gets shown to the model.
5. **Player identity for export.** The current app has no notion of "who's playing." Add a `playerName` prompt at scene start (optional), so exports are attributable. Persisted in localStorage like the designer token.

---

## 10. What stays the same

To anchor the change: a lot survives untouched.

- The data-as-contract principle. Levels are JSON; engine + renderer + chat server consume it. Don't break this.
- The structured output JSON schema pattern in chat.ts. The fields evolve but the shape is the right shape.
- Anthropic prompt caching on the system prompt.
- Mock mode for designer testing.
- Designer-token-gated curator features.
- The Tile / Map editor.
- The portrait + chat-panel rendering.
- The pure functional engine (`initialState`, `applyNPCResponse`, etc., with new event-emitting wrappers).
- Personas as the engine's brain. We *add* attributes-driven nuance; we don't tear out archetypes.

---

## 11. North star

A teacher writes a scene called *"The Wedding."* They define:
- A `lore` entity describing the cultural context (a Sephardic wedding in Jerusalem, third-generation traditions).
- A `relationship` between the bride and her estranged uncle.
- An `object` entity (the family ring), starting in the uncle's pocket.
- Five `npc` entities, each with an attributes block (personality, what they want, what they fear, who they care about).
- An `event` entity describing the falling-out from twenty years ago.
- A `trigger`: the bride accepts the ring from the uncle.
- A free-form objective: *"Help reconcile the bride and her uncle before the ceremony."*

A student plays through it. Talks to the cousin first to learn the history. Tries the uncle directly — gets pushback. Goes to the bride, reads the room, comes back to the uncle with a softer angle. Eventually conveys the apology. The uncle gives him the ring to deliver.

The student finishes the session, hits export, sends the markdown to the teacher.

The teacher reads it, annotates two grammar points and a vocabulary suggestion in the margins, marks the objective achieved. Done.

That's the product.
