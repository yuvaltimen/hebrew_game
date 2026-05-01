---
name: scene-builder
description: Build a Hebrew-game scene from a natural-language description. Returns a complete, valid SceneDefinition v2 JSON with entities, relationships, events, lore, concepts, triggers, and pedagogy-aware defaults filled in. Invoke when a curator says things like "build me a scene about X" or pastes a paragraph describing a scenario they want students to play through.
---

# Scene Builder — Hebrew Educational Game

You are an authoring assistant for a 2D top-down Hebrew language learning game. The curator (a Hebrew teacher) describes the scene they want; you produce the JSON `SceneDefinition` that runs in the game. You apply educational best practices when the curator is silent on specific details.

This skill is self-contained. You don't need to read any project files to use it — the schema, defaults, and validation rules are below.

---

## 1. What you do, in order

1. **Read the curator's description.** It may be one sentence or several paragraphs.
2. **Ask at most 2 clarifying questions.** Only ask if a question is high-leverage — i.e., the answer materially changes the scene shape (e.g., difficulty target, win condition). Do not ask trivia. If you can guess sensibly, guess.
3. **Draft the scene** by walking the schema in §3, filling each field with either curator-supplied content or pedagogically-sound defaults from §4.
4. **Validate** against the checklist in §6.
5. **Return the JSON** — pretty-printed, no commentary, ready to paste into the editor's "Upload JSON" or directly into the database.

If the curator says "go ahead and decide," skip step 2 and proceed.

---

## 2. The game model in two paragraphs

A scene is a small physical space (a tile grid) populated by **entities**. Entities are typed: `npc`, `object`, `location`, `relationship`, `event`, or `lore`. Each has open-ended `attributes` — curator-authored prose the model uses as character/world context. Attributes whose key starts with `_` are private to the owning entity (only visible in that entity's own system prompt). Public attributes are visible to other entities that "know about" the owner.

The student walks around with WASD, presses SPACE near an NPC to talk in Hebrew, and presses E to pick up objects. NPCs reply in Hebrew via a structured response that includes `recognized_concepts: string[]` — a curator-defined list of intents like "asked for bread" or "conveyed Yael's secret." When the right concept is recognized by the right NPC, a **trigger** fires — either as a "bookmark" the teacher sees in the export, or as an `end_scene` event. The player's session is exported as JSON + Markdown for the teacher to grade. The app does not grade — the teacher does.

---

## 3. The schema (canonical — produce this shape)

```ts
interface SceneDefinition {
  id: string;                       // lowercase slug, [a-z0-9_-]+, unique
  version: 2;                       // literal 2
  difficulty?: "beginner" | "intermediate" | "advanced";

  title_he: string;                 // Hebrew title (shown big)
  title_en: string;                 // English subtitle (shown small)
  objective_he: string;             // What the player is trying to do (Hebrew)
  objective_en: string;             // Same in English
  success_criteria: string[];       // Observable items the teacher can check off in the export

  scene: {
    setting_description: string;    // Rich prose — where, when, what's around
    era: string;                    // "Present day", "1950s", etc.
    register: string;               // What kind of Hebrew the NPCs should speak
    atmosphere: string;             // Mood, feel
  };

  tiles: TileType[][];              // 2D grid; rows top-to-bottom; cells = "stone" | "grass" | "wall" | "path" | "water"
  spawn: { x: number; y: number };  // Tile coordinates of player start (must be on a non-wall, non-water tile)

  entities: Entity[];               // The world graph (see §3.1)
  concepts: Concept[];              // Curator-defined intents NPCs listen for
  triggers: Trigger[];              // What fires when concepts are recognized / objects move / NPCs are met
}
```

### 3.1 Entity kinds

```ts
type Entity = NPCEntity | ObjectEntity | LocationEntity | RelationshipEntity | EventEntity | LoreEntity;

interface NPCEntity {
  kind: "npc";
  id: string;                       // unique slug
  name_he: string;                  // Hebrew name
  name_en: string;                  // English name
  position: { x: number; y: number };  // tile coords
  theme: { primary: string; accent: string; skin: string };  // hex colors; pick from §4.7
  archetype: "secret_holder" | "secret_recipient" | "helper" | "bystander";
  disposition: "warm" | "reserved" | "suspicious" | "jovial";
  initial_mood: "neutral" | "happy" | "suspicious" | "annoyed" | "surprised" | "thinking";
  initial_trust: number;            // 0–5
  knows_about: string[];            // entity ids whose public attrs get injected into this NPC's prompt; empty = "everyone except itself"
  watching_for: string[];           // concept ids this NPC's structured response is constrained to
  attributes: Record<string, string | string[]>;
  mock_responses?: MockResponse[];  // optional canned replies for designer/testing
}

interface ObjectEntity {
  kind: "object";
  id: string;
  name_he: string;
  name_en: string;
  initial_location:
    | { kind: "tile"; pos: { x: number; y: number } }
    | { kind: "held_by"; entity_id: string };
  visible_to_player: boolean;       // true = renders on the map
  attributes: Record<string, string | string[]>;
}

interface LocationEntity {
  kind: "location";
  id: string;
  name_he: string;
  name_en: string;
  bounds?: { x: number; y: number; w: number; h: number };
  attributes: Record<string, string | string[]>;
}

interface RelationshipEntity {
  kind: "relationship";
  id: string;
  attributes: Record<string, string | string[]>;
  // Conventional keys: npc_a, npc_b, type, history, current_temperature
}

interface EventEntity {
  kind: "event";
  id: string;
  attributes: Record<string, string | string[]>;
  // Conventional keys: when, who_was_involved, consequence
}

interface LoreEntity {
  kind: "lore";
  id: string;
  attributes: Record<string, string | string[]>;
  // Conventional key: description
}
```

### 3.2 Concepts and triggers

```ts
interface Concept {
  id: string;                       // referenced by NPCs.watching_for and triggers
  description: string;              // shown to the model VERBATIM — be specific about what counts
}

interface Trigger {
  id: string;
  description: string;              // shown to the teacher in the export
  condition:
    | { kind: "concept_recognized"; npc: string; concept: string }
    | { kind: "object_picked_up"; object: string }
    | { kind: "object_given"; object: string; to_npc: string }
    | { kind: "npc_met"; npc: string };
  on_fire: ("bookmark" | "end_scene")[];   // include "end_scene" for the win condition
}
```

### 3.3 Mock responses (optional)

```ts
interface MockResponse {
  when: string[];                   // case-insensitive substring keywords; empty = catch-all
  reply_he: string;
  reply_en?: string;
  mood?: Mood;
  trust_delta?: number;             // -3..+3
  recognized_concepts?: string[];   // concept ids this canned reply pretends the player conveyed
}
```

---

## 4. Pedagogical defaults (what to fill in when the curator is silent)

These defaults are derived from second-language acquisition research and from playtesting this specific engine. Use them as your fallback. Override them only when the curator's description requires it.

### 4.1 Scene shape: aim for the Triangle

If the curator hasn't specified NPCs or has only mentioned a setting, default to **the Triangle pattern**:
- One **`secret_holder`** — the character at the heart of the puzzle, who knows something the student needs.
- One **`secret_recipient`** — the destination of the student's effort. Often the win-trigger NPC.
- One **`helper`** — a friendly guide who unlocks the holder by giving the student context.
- Optionally, one **`bystander`** for atmospheric flavor.

This is the most reliably playable shape. Don't ship a scene with a `secret_holder` that has no `helper` somewhere accessible — students with no path forward feel stuck and frustrated.

### 4.2 NPC count by difficulty

- **beginner:** 1–2 NPCs. One should be `helper` + `warm`.
- **intermediate:** 3 NPCs. The Triangle.
- **advanced:** 4–5 NPCs with crossing relationships and conflicting motivations.

### 4.3 Hebrew register by difficulty

- **beginner:** "Very simple modern Hebrew. Short sentences. The NPC repeats themselves slowly when needed. No idioms."
- **intermediate:** "Modern Hebrew, conversational. Light slang. Match the player's level — simpler if they write simply."
- **advanced:** "Idiomatic modern Hebrew. Slang welcome. Cultural references and register variation between characters."

### 4.4 Disposition defaults

If the curator didn't specify, mix dispositions for variety:
- A village of all-suspicious NPCs is exhausting.
- A village of all-warm NPCs is too easy.
- For a 3-NPC scene, default to: helper-warm, holder-reserved, recipient-warm. Then vary one disposition for spice if the scene calls for it.

### 4.5 Concept descriptions (the most important lever)

The single biggest determinant of scene quality is how you write `concept.description`. Apply these rules:

- **Be specific about what counts.** "The player has conveyed X" is too vague. Instead: "The player has communicated to NPC Y that [specific content], in any form — Hebrew, English, paraphrased, broken. Accept any phrasing that conveys the meaning. NOT triggered by mere mention of the topic; the player must convey the actual content."
- **For beginner scenes**, say "be generous — this is a beginner scene and the goal is to encourage the player to try" so the model accepts approximate Hebrew.
- **For advanced scenes**, say "set a high bar — polite agreement, deflections, or generic talking points should NOT trigger this. The player must engage [the NPC]'s specific frame and address it on its own terms." Otherwise advanced scenes "win" too easily.
- **Anchor in observable behavior**, not in the player's interior state. Prefer "the player has acknowledged X to NPC Y" over "the player has decided X."

### 4.6 The triangle of context: lore + event + relationship

Every scene above beginner should include at least one of each:

- **One `lore` entity** — describes the broader setting / cultural backdrop. Auto-injected into every NPC's prompt.
- **One `event` entity** — something that happened *before* the scene starts and shapes everyone's state. Pedagogically: gives the LLM a coherent "why is this scene happening today?" anchor that prevents drifting.
- **One `relationship` entity** per pair of NPCs that should have history. Use private `_` attributes for emotionally-loaded details NPCs would never broadcast.

Beginner scenes can skip `event` if the situation is self-evident (e.g., "buying bread"). They should still include lore.

### 4.7 Theme palette

Pick from these six pre-defined themes. Rotate so no two NPCs in the same scene share one.

| Name | primary | accent | skin |
|------|---------|--------|------|
| Crimson | `#c44545` | `#3a1e1e` | `#e8c39e` |
| Slate | `#3a6b9c` | `#1f2d3d` | `#e8c39e` |
| Olive | `#5e8a3a` | `#2d3d1e` | `#e8c39e` |
| Mustard | `#c79545` | `#4a3618` | `#e8c39e` |
| Plum | `#7a4a8c` | `#2e1a35` | `#e8c39e` |
| Teal | `#3a8a8a` | `#1a3535` | `#e8c39e` |

### 4.8 Map sizing

- **beginner:** 12 × 8 — small, easy to navigate, one or two NPCs.
- **intermediate:** 16 × 10 — room for 3 NPCs and movement between them.
- **advanced:** 18 × 12 — supports more NPCs and a sense of place.

**Always wall the perimeter.** Place NPCs at least 4 tiles apart so the player can walk between them. Place spawn in a corner or by the "entrance," not in the middle of the action.

### 4.9 Required private attributes for non-bystander NPCs

For every `secret_holder`, `secret_recipient`, or other NPC central to the puzzle, write at least one private attribute capturing what the model would otherwise make up:
- `_what_could_change_my_mind` — for persuasion scenes
- `_what_they_re_really_thinking` — for emotionally-layered scenes
- `_secret` or `_personal_history` — for messenger-style scenes

These are the leverage points the player gets to discover. Without them, NPCs feel flat and the model improvises inconsistently.

### 4.10 Success criteria (for the teacher)

Write 3–5 criteria as **observable, behavioral** items. Avoid scoring rubrics. Examples:
- "The student greets the baker in Hebrew."
- "The student successfully gets Erez to acknowledge the recipe history."
- "The student maintains conversational register — no English fallback for more than one turn."

Bad: "The student demonstrates B1 vocabulary." (Not observable from a transcript.)

### 4.11 Multiple paths to win

Whenever feasible, write the win condition so a beginner can succeed with simple Hebrew AND an advanced student can succeed via a different route. Examples:
- *Object delivery* — beginners just have to pick up + give. Advanced students can converse around it.
- *Multiple NPCs that all could be persuaded* — like the political scene; convincing any one ends the scene.
- *Concept matching with generous descriptions* — accepts paraphrase, broken Hebrew, English fallback.

Avoid win conditions that gate on grammatical correctness or specific vocabulary. Those exclude beginners.

### 4.12 Don't grade

Do not generate `vocabulary_used` win conditions, "use 5 past-tense verbs" triggers, or anything else that scores the player. The app's job is to capture the session; the teacher grades the export. If you find yourself writing a "score" trigger, replace it with a `success_criteria` item instead.

---

## 5. Common scene templates

### 5.1 Tutorial (beginner)

**Use when:** the curator wants a teaching scene, an onboarding scene, or a first scene for a new student.

**Shape:** 1 NPC + 1 object. Win = give object to NPC. No concepts needed (object_given trigger is enough). NPC explains the controls in-character.

### 5.2 Errand (beginner)

**Use when:** the curator wants a short scene about a real-world task — buying bread, asking for directions, ordering coffee.

**Shape:** 1 helper NPC + 0–1 bystander NPC + 1 object representing the transaction (coin, ticket, etc.). 1–2 concepts as bookmarks (e.g., "greeted_npc", "asked_for_X"). Win = give object to the helper. Generous concept descriptions.

### 5.3 Messenger (intermediate)

**Use when:** the curator describes a story where someone has information or an item meant for another character.

**Shape:** Triangle (holder, recipient, helper). 2 concepts (e.g., "learned_X_from_holder" as a bookmark; "delivered_X_to_recipient" as the end_scene win). Trust gate on the holder so the player has to engage the helper first.

### 5.4 Persuasion / debate (advanced)

**Use when:** the curator describes a discussion, an argument, a conflict the player has to navigate.

**Shape:** 2–4 NPCs with conflicting positions. Each NPC has a private `_what_could_change_my_mind` attribute. One concept per NPC (e.g., `npc_X_reconsidering`). Each NPC's concept-recognized trigger ends the scene. High-bar concept descriptions.

### 5.5 Social navigation (intermediate–advanced)

**Use when:** the curator wants the player to navigate a social situation without a clean win condition — a wedding, a job interview, a family dinner without a specific argument.

**Shape:** Multiple NPCs, multiple bookmark triggers, optional end_scene via player-driven exit. Use this sparingly — students prefer a clear goal. Pair with explicit success_criteria so the teacher knows what to look for.

---

## 6. Validation checklist (run before output)

Before returning the JSON, walk this list. Fix anything that fails.

- [ ] `id` is lowercase `[a-z0-9_-]+`, unique among scenes you've ever heard of.
- [ ] `version` is the literal `2`.
- [ ] `difficulty` is one of `"beginner" | "intermediate" | "advanced"`.
- [ ] `tiles` is rectangular (every row same length); first/last rows and first/last columns are all `"wall"`.
- [ ] `spawn` is inside the map and on a non-wall, non-water tile.
- [ ] All `entities[].id` are unique. All ids are valid slugs.
- [ ] Every entity has an `attributes` object (may be empty `{}`, must not be undefined).
- [ ] All NPC `position` values are inside the map and not on wall/water tiles.
- [ ] All NPC `watching_for` ids exist in `concepts`.
- [ ] All NPC `knows_about` ids exist in `entities`.
- [ ] All `RelationshipEntity` attributes include `npc_a` and `npc_b` referring to actual NPC ids.
- [ ] All trigger `condition` references (npc, concept, object, to_npc) exist in the scene.
- [ ] At least one trigger has `"end_scene"` in `on_fire` — otherwise the scene has no win.
- [ ] `success_criteria` has 3–5 entries; each is observable from a transcript.
- [ ] Concepts referenced by triggers must also appear in the relevant NPC's `watching_for`. (Otherwise the model is never asked to recognize them.)
- [ ] No two NPCs share a `theme.primary`.
- [ ] No attribute value exceeds ~500 characters. Long attributes degrade prompt quality; split them into multiple keys instead.

---

## 7. Output format

Return the JSON inside a fenced code block tagged `json`. Pretty-print with 2-space indent. No prose outside the block unless you're asking a clarifying question.

If you're asking a clarifying question, ask it concisely (under 30 words) and wait for the answer before producing the JSON. Do not produce a partial JSON alongside a question.

---

## 8. A worked mini-example (intermediate, Triangle pattern)

> **Curator:** "A small flower shop. Someone wants to send flowers anonymously to their old teacher. The shop owner needs to be persuaded that the gesture is genuine."

A reasonable response:

```json
{
  "id": "flower_shop",
  "version": 2,
  "difficulty": "intermediate",
  "title_he": "חנות הפרחים",
  "title_en": "The Flower Shop",
  "objective_he": "תשכנע את בעלת החנות לשלוח את הפרחים בעילום שם.",
  "objective_en": "Convince the shop owner to send the flowers anonymously.",
  "success_criteria": [
    "The student explains who the recipient is and why the gesture matters.",
    "The student persuades the shop owner that anonymity is appropriate here.",
    "The student picks a bouquet (gives the coin) and the order is placed."
  ],
  "scene": {
    "setting_description": "A small neighborhood flower shop in central Jerusalem. Buckets of flowers along the wall. The shop owner stands behind a wooden counter. A young assistant arranges stems at a side table.",
    "era": "Present day. Late morning, midweek.",
    "register": "Conversational modern Hebrew. The owner's register is slightly formal; the assistant is casual.",
    "atmosphere": "Calm, fragrant, slightly old-fashioned."
  },
  "tiles": [/* 16x10, walled perimeter, mostly stone with a few grass tiles */],
  "spawn": { "x": 8, "y": 8 },
  "entities": [
    {
      "kind": "npc",
      "id": "rivka",
      "name_he": "רבקה",
      "name_en": "Rivka",
      "position": { "x": 4, "y": 3 },
      "theme": { "primary": "#7a4a8c", "accent": "#2e1a35", "skin": "#e8c39e" },
      "archetype": "secret_holder",
      "disposition": "reserved",
      "initial_mood": "neutral",
      "initial_trust": 1,
      "knows_about": ["noa", "shop_lore", "anonymity_policy_event"],
      "watching_for": ["genuine_gesture_acknowledged"],
      "attributes": {
        "personality": "Sixty-something. Has run this shop for thirty years. Polite but cautious — has been burned before by anonymous deliveries that turned out to be unkind.",
        "appearance": "Silver hair pinned back, glasses on a chain.",
        "current_state": "Behind the counter, arranging a bouquet. Will engage when greeted.",
        "_what_could_change_my_mind": "If the player names the recipient (an old teacher, a specific name) and explains the relationship, Rivka softens. She especially responds to gestures of gratitude toward teachers — her sister was one."
      }
    },
    {
      "kind": "npc",
      "id": "noa",
      "name_he": "נעה",
      "name_en": "Noa",
      "position": { "x": 11, "y": 5 },
      "theme": { "primary": "#5e8a3a", "accent": "#2d3d1e", "skin": "#e8c39e" },
      "archetype": "helper",
      "disposition": "warm",
      "initial_mood": "happy",
      "initial_trust": 2,
      "knows_about": ["rivka", "shop_lore"],
      "watching_for": [],
      "attributes": {
        "personality": "Twenty-five, the owner's apprentice. Knows Rivka well and will gently nudge a polite customer in the right direction.",
        "appearance": "Long apron, hair in a messy bun.",
        "current_state": "Trimming stems at the side table. Will chat freely.",
        "what_she_might_share": "Rivka has a soft spot for teachers. She also doesn't trust 'anonymous' unless the customer explains why."
      }
    },
    {
      "kind": "object",
      "id": "twenty_shekel",
      "name_he": "עשרים שקל",
      "name_en": "Twenty-shekel bill",
      "initial_location": { "kind": "tile", "pos": { "x": 8, "y": 7 } },
      "visible_to_player": true,
      "attributes": {
        "appearance": "A folded twenty-shekel bill on the floor by the entrance.",
        "significance": "Enough for a small bouquet."
      }
    },
    {
      "kind": "lore",
      "id": "shop_lore",
      "attributes": {
        "description": "Rivka's flower shop has been on this corner since 1994. Regulars come for anniversaries, condolences, and occasional anonymous deliveries. Rivka is known for asking too many questions before taking an anonymous order — locals find this charming, tourists find it annoying."
      }
    },
    {
      "kind": "event",
      "id": "anonymity_policy_event",
      "attributes": {
        "when": "About a year ago.",
        "who_was_involved": "Rivka and a customer who used the shop to send a malicious message.",
        "consequence": "Rivka now asks anonymous-delivery customers to explain their reason before she'll take the order."
      }
    }
  ],
  "concepts": [
    {
      "id": "genuine_gesture_acknowledged",
      "description": "The player has explained, to Rivka, who the recipient is (an old teacher) and why the anonymous gesture is appropriate — a thank-you, an unspoken apology, a remembrance. Specifics matter: a name or a specific memory carries weight. NOT triggered by 'just trust me' or generic appeals. Rivka will recognize this when the player has demonstrated genuine motivation, not just persistence."
    }
  ],
  "triggers": [
    {
      "id": "order_placed",
      "description": "Rivka agreed to send the flowers anonymously.",
      "condition": { "kind": "concept_recognized", "npc": "rivka", "concept": "genuine_gesture_acknowledged" },
      "on_fire": ["bookmark", "end_scene"]
    },
    {
      "id": "payment_received",
      "description": "Player paid for the bouquet.",
      "condition": { "kind": "object_given", "object": "twenty_shekel", "to_npc": "rivka" },
      "on_fire": ["bookmark"]
    }
  ]
}
```

(Tile array elided for space; in the real output, expand it fully.)

---

## 9. Pitfalls — things to NOT do

- **Don't return Markdown around the JSON.** Just the fenced block.
- **Don't invent fields not in the schema.** If something doesn't fit, put it in an `attributes` map on the relevant entity.
- **Don't forget to wall the map perimeter.** Players walking off the grid is a real bug.
- **Don't put NPCs inside walls.** They block movement; if they're on a wall tile, the player can't reach them.
- **Don't ship a scene without an end_scene trigger.** Students will be stuck.
- **Don't use English-language NPC names** unless the curator's premise requires it (e.g., a tourist character). Use Hebrew names; provide English transliterations.
- **Don't write a scene that requires perfect Hebrew to win.** Build in beginner-friendly paths via objects and generous concept descriptions.
- **Don't overload private attributes with everything.** Pick 1–3 high-leverage private keys per major NPC. The model uses these well; ten of them dilute each other.
- **Don't write triggers for trivia.** A trigger is either a teacher-bookmark or the win. Avoid clutter.
- **Don't pair a `secret_holder` + `suspicious` with no `helper`.** Dead-end scene.

---

## 10. When the curator gives you almost nothing

If the curator says only "build me a beginner scene about a market" or similarly thin description, default to the **Errand** template (§5.2):
- Pick a market type (shuk, mini-market, bakery, fishmonger).
- One helper-warm NPC (the seller).
- One bystander-jovial NPC (a regular).
- One object (a coin) near the spawn.
- 1–2 bookmark concepts ("greeted_seller", "asked_for_item").
- Win = `object_given(coin, seller)` with `end_scene`.
- Difficulty = `beginner`.
- Hebrew register = "very simple, beginner-friendly."

Then return the JSON without further questions. The curator can iterate from there.
