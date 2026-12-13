// Scene-as-graph schema (v2). The curator authors a scene by populating an
// entity graph: NPCs, objects, locations, relationships, events, lore. Every
// entity has open-ended `attributes` the curator fills in with prose. The
// engine injects the relevant slice of the graph into each NPC's system
// prompt at conversation time.
//
// Convention: an attribute key starting with `_` is private — only the entity
// itself sees it in its own system prompt. Other NPCs do not.

// ---- Primitives ----

export type Mood =
  | "neutral"
  | "happy"
  | "suspicious"
  | "annoyed"
  | "surprised"
  | "thinking";

export type TileType =
  | "stone"
  | "grass"
  | "wall"
  | "path"
  | "water"
  | "sand"
  | "sidewalk"
  | "street"
  | "table"
  | "chair"
  | "desk";

// Tiles that block player and NPC movement. The renderer + movement engine +
// editor validation all consult this single source of truth so a curator who
// later adds a new blocking tile only updates one list.
export const BLOCKING_TILES = new Set<TileType>([
  "wall",
  "water",
  "table",
  "desk",
]);

export function isBlockingTile(t: TileType): boolean {
  return BLOCKING_TILES.has(t);
}

export interface Vec2 {
  x: number;
  y: number;
}

// Soft cap for attribute values. The editor warns above this; the engine
// doesn't enforce. Models cope better with shorter prose anyway.
export const ATTRIBUTE_VALUE_SOFT_CAP = 500;

// ---- Language ----
// Every scene declares the language the student will converse in. `code` is
// an ISO-639-ish tag used for locale-aware casing + i18n lookups; `name` is
// the UI-facing name ("Hebrew", "Spanish"); `label` is the model-facing name
// which may add register nuance ("Modern Hebrew", "Rioplatense Spanish",
// "Mandarin Chinese (simplified)"); `direction` drives RTL vs LTR rendering.
// Kept separate so e.g. a Biblical Hebrew scene can share the "Hebrew" UI
// name while giving the model a different label.

export interface SceneLanguage {
  code: string;
  name: string;
  label: string;
  direction: "ltr" | "rtl";
}

export const LANGUAGES: SceneLanguage[] = [
  { code: "he", name: "Hebrew", label: "Modern Hebrew", direction: "rtl" },
  { code: "ar", name: "Arabic", label: "Modern Standard Arabic", direction: "rtl" },
  { code: "es", name: "Spanish", label: "Latin American Spanish", direction: "ltr" },
  { code: "fr", name: "French", label: "Modern French", direction: "ltr" },
  { code: "de", name: "German", label: "Modern German", direction: "ltr" },
  { code: "it", name: "Italian", label: "Modern Italian", direction: "ltr" },
  { code: "pt", name: "Portuguese", label: "Brazilian Portuguese", direction: "ltr" },
  { code: "zh", name: "Mandarin", label: "Mandarin Chinese (simplified)", direction: "ltr" },
  { code: "ja", name: "Japanese", label: "Modern Japanese", direction: "ltr" },
  { code: "ko", name: "Korean", label: "Modern Korean", direction: "ltr" },
  { code: "ru", name: "Russian", label: "Modern Russian", direction: "ltr" },
  { code: "en", name: "English", label: "Conversational English", direction: "ltr" },
];

export const DEFAULT_LANGUAGE: SceneLanguage = LANGUAGES[0];

export function languageByCode(code: string): SceneLanguage {
  return LANGUAGES.find((l) => l.code === code) ?? DEFAULT_LANGUAGE;
}

// ---- NPC scaffolding (kept as starter shapes; curators may override via attributes) ----

export type NPCArchetype =
  | "secret_holder"
  | "secret_recipient"
  | "helper"
  | "bystander";

export type NPCDisposition = "warm" | "reserved" | "suspicious" | "jovial";

export interface NPCTheme {
  primary: string;
  accent: string;
  skin: string;
}

// ---- Concepts ----
// A "concept" is a curator-defined intent the engine asks NPCs to recognize.
// Triggers reference concepts by id. Each NPC's structured response includes
// `recognized_concepts: string[]` constrained to the concepts that NPC is
// `watching_for`.

export interface Concept {
  id: string;
  description: string; // shown to the MODEL (any language; English is common for nuance) + the teacher's export
  // Native-language rendition shown to the STUDENT when this concept appears
  // in their progress panel ("Learned" / "Conveyed"). Should be a short,
  // content-focused phrase in the scene's target language — not a pedagogical
  // description. e.g. for a concept describing "the player conveyed the radio
  // frequency 142.8 MHz", display_local might be "תדר 142.8 מגה-הרץ".
  // Falls back to `description` if not set (legacy scenes).
  display_local?: string;
}

// ---- Mock responses (designer testing, no LLM call) ----
// Mock mode is now a globally available toggle; the export records whether
// the player used it so the teacher can see.

export interface MockResponse {
  when: string[]; // keyword triggers (case-insensitive substring); empty = catch-all
  reply_local: string;
  reply_en?: string;
  mood?: Mood;
  trust_delta?: number;
  recognized_concepts?: string[]; // concept ids this canned reply "recognizes"
  revealed_concepts?: string[]; // concept ids this canned reply "reveals" to the player
}

// ---- Entities ----

export type EntityKind =
  | "npc"
  | "object"
  | "location"
  | "relationship"
  | "event"
  | "lore";

interface EntityBase {
  id: string;
  kind: EntityKind;
  name_local?: string;
  name_en?: string;
  // Open key-value map. Keys with `_` prefix are private to the owning entity.
  // Values are strings (one-paragraph prose) or string arrays (one item per line).
  attributes: Record<string, string | string[]>;
}

export interface NPCEntity extends EntityBase {
  kind: "npc";
  name_local: string;
  name_en: string;
  position: Vec2;
  theme: NPCTheme;
  archetype: NPCArchetype;
  disposition: NPCDisposition;
  initial_mood: Mood;
  initial_trust: number; // 0–5
  // Curator-filtered list of entity ids this NPC is aware of. Drives which
  // entity attributes appear in this NPC's system prompt. Defaults to "all
  // other NPCs + relationships involving this NPC + lore + events" when empty.
  knows_about: string[];
  // Concept ids this NPC is "listening for" — recognized_concepts in the
  // structured response is enum-constrained to this list.
  watching_for: string[];
  // Concept ids this NPC may reveal to the player. The structured response's
  // revealed_concepts is enum-constrained to this list. Reveal a concept
  // when the NPC's reply genuinely conveys the content described by it.
  // Optional for backward compatibility; defaults to empty.
  can_reveal?: string[];
  mock_responses?: MockResponse[];

  // What this NPC says the first time the player opens a chat with them.
  // Fired by openChat() as a synthetic NPC message — no LLM call, no mock
  // match. Required because a blank input box with no prompt is the biggest
  // friction point in the game: the opener carries the directional hook
  // (what this NPC wants, hints at, or is waiting for).
  opener_local: string;
  opener_en?: string;
  opener_mood?: Mood;
  // Rare: concept ids the opener itself reveals to the player. Must be a
  // subset of can_reveal. Used for NPCs whose very first line delivers
  // information (e.g. a recipient telegraphing what they're waiting for).
  opener_reveals?: string[];
}

export interface ObjectEntity extends EntityBase {
  kind: "object";
  name_local: string;
  name_en: string;
  initial_location:
    | { kind: "tile"; pos: Vec2 }
    | { kind: "held_by"; entity_id: string };
  // If true, the object is rendered on the map at its current tile location
  // when no NPC is holding it. If false, it's only visible via dialogue.
  visible_to_player: boolean;
}

export interface LocationEntity extends EntityBase {
  kind: "location";
  name_local: string;
  name_en: string;
  bounds?: { x: number; y: number; w: number; h: number };
}

export interface RelationshipEntity extends EntityBase {
  kind: "relationship";
  // Conventional attribute keys used by the persona builder:
  //   npc_a, npc_b, type, history, current_temperature
}

export interface EventEntity extends EntityBase {
  kind: "event";
  // Conventional attribute keys: when, who_was_involved, consequence
}

export interface LoreEntity extends EntityBase {
  kind: "lore";
  // Free-form scene context. Conventional attribute key: description.
}

export type Entity =
  | NPCEntity
  | ObjectEntity
  | LocationEntity
  | RelationshipEntity
  | EventEntity
  | LoreEntity;

// ---- Triggers ----

export type TriggerCondition =
  | { kind: "concept_recognized"; npc: string; concept: string }
  | { kind: "concept_revealed"; npc: string; concept: string }
  | { kind: "object_picked_up"; object: string }
  | { kind: "object_given"; object: string; to_npc: string }
  | { kind: "npc_met"; npc: string };

export type TriggerEffect = "bookmark" | "end_scene";

export interface Trigger {
  id: string;
  description: string; // teacher-facing, shown in the export
  // Native-language text shown to the STUDENT in the in-game "Bookmarks"
  // panel when this trigger fires. Short, in-character. Falls back to
  // `description`.
  description_local?: string;
  condition: TriggerCondition;
  on_fire: TriggerEffect[];
}

// ---- Scene definition ----

export type Difficulty = "beginner" | "intermediate" | "advanced";
export const DIFFICULTIES: Difficulty[] = ["beginner", "intermediate", "advanced"];

export interface SceneDefinition {
  id: string;
  version: 2;
  // The language the student converses in. Drives the NPC system prompts,
  // the off-language guardrail, and the direction of all native-language UI.
  language: SceneLanguage;
  // Curator-set difficulty label, surfaced as a chip on the start screen.
  // Optional for backwards-compatibility with rows that predate this field;
  // the UI defaults to "intermediate" when absent.
  difficulty?: Difficulty;

  title_local: string;
  title_en: string;
  objective_local: string;
  objective_en: string;
  success_criteria: string[];

  // Setting prose injected into every NPC's system prompt. Stable across the
  // scene's lifetime — caches well.
  scene: {
    setting_description: string;
    era: string;
    register: string;
    atmosphere: string;
  };

  tiles: TileType[][];
  spawn: Vec2;

  entities: Entity[];
  concepts: Concept[];
  triggers: Trigger[];
}

// ---- Runtime state ----

export type ObjectLocation =
  | { kind: "tile"; pos: Vec2 }
  | { kind: "held_by"; entity_id: string };

export interface ChatMessage {
  role: "player" | "npc";
  text: string;
  translation?: string;
  mood?: Mood;
  recognized_concepts?: string[];
  revealed_concepts?: string[];
  trust_after?: number;
}

export interface NPCRuntimeState {
  trust: number;
  mood: Mood;
  recognized: string[]; // concept ids this NPC has recognized so far
  revealed: string[]; // concept ids this NPC has revealed so far
}

export interface SessionEvent {
  turn: number;
  at: string; // ISO timestamp
  kind:
    | "session_started"
    | "npc_met"
    | "player_message"
    | "npc_reply"
    | "player_action"
    | "concept_revealed"
    | "trigger_fired"
    | "object_picked_up"
    | "object_given"
    | "session_ended";
  data: Record<string, unknown>;
}

export interface SceneRuntimeState {
  sceneId: string;
  startedAt: string;
  player: Vec2;
  facing: "up" | "down" | "left" | "right";
  player_name: string;
  player_inventory: string[]; // object entity ids
  object_locations: Record<string, ObjectLocation>;
  npcs: Record<string, NPCRuntimeState>;
  chats: Record<string, ChatMessage[]>;
  npcs_met: string[]; // ids of NPCs the player has spoken with at least once
  // Deduplicated concept ids the player has learned across all NPCs. Each
  // entry was revealed by some NPC and is shown in the "Learned" section
  // of the progress panel + the export.
  learned_concepts: string[];
  fired_triggers: string[];
  events: SessionEvent[];
  status: "playing" | "ended";
  activeChat: string | null;
  // True if the player ever toggled mock mode on during the session.
  // Surfaced in the export so the teacher can see whether the LLM was used.
  used_mock_mode: boolean;
  // True for the current turn only — drives the chat banner and request flag.
  mock_mode_active: boolean;
  turn: number;
}

// ---- API ----

export interface ChatRequest {
  sceneId: string;
  npcId: string;
  message: string;
  history: ChatMessage[];
  npcState: NPCRuntimeState;
  // Compact volatile-state block. The server uses these to render the
  // per-turn user message (uncached portion of the prompt).
  player_inventory: string[];
  object_locations: Record<string, ObjectLocation>;
  npcs_met: string[];
  fired_triggers: string[];
  player_name: string;
  mock?: boolean;
}

export interface NPCActionResponse {
  reply_local: string;
  reply_en: string;
  mood: Mood;
  trust_delta: number;
  recognized_concepts: string[];
  // Concept ids this NPC's reply conveyed to the player THIS turn. Subset of
  // the NPC's `can_reveal`. Empty if the reply didn't share anything new.
  revealed_concepts: string[];
}

// ---- Editor-facing constants ----

export const ARCHETYPES: NPCArchetype[] = [
  "secret_holder",
  "secret_recipient",
  "helper",
  "bystander",
];

export const DISPOSITIONS: NPCDisposition[] = [
  "warm",
  "reserved",
  "suspicious",
  "jovial",
];

export const TILE_TYPES: TileType[] = [
  "stone",
  "grass",
  "path",
  "water",
  "sand",
  "sidewalk",
  "street",
  "wall",
  "table",
  "chair",
  "desk",
];

export const ENTITY_KINDS: EntityKind[] = [
  "npc",
  "object",
  "location",
  "relationship",
  "event",
  "lore",
];

export const THEME_PRESETS: Array<{ name: string; theme: NPCTheme }> = [
  { name: "Crimson", theme: { primary: "#c44545", accent: "#3a1e1e", skin: "#e8c39e" } },
  { name: "Slate", theme: { primary: "#3a6b9c", accent: "#1f2d3d", skin: "#e8c39e" } },
  { name: "Olive", theme: { primary: "#5e8a3a", accent: "#2d3d1e", skin: "#e8c39e" } },
  { name: "Mustard", theme: { primary: "#c79545", accent: "#4a3618", skin: "#e8c39e" } },
  { name: "Plum", theme: { primary: "#7a4a8c", accent: "#2e1a35", skin: "#e8c39e" } },
  { name: "Teal", theme: { primary: "#3a8a8a", accent: "#1a3535", skin: "#e8c39e" } },
];

// Suggested starter attribute keys per entity kind. Editor pre-populates an
// empty entry for each so the curator sees the "shape" of a typical entity
// without locking them into it.
export const SUGGESTED_ATTRIBUTES: Record<EntityKind, string[]> = {
  npc: ["personality", "appearance", "goals", "fears", "current_state"],
  object: ["appearance", "significance", "state"],
  location: ["description", "mood", "notable_features"],
  relationship: ["npc_a", "npc_b", "type", "history", "current_temperature"],
  event: ["when", "who_was_involved", "consequence"],
  lore: ["description"],
};
