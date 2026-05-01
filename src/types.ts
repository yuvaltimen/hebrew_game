// Shared types used by both the client engine and server.
// The Level shape here is the contract the Level Designer produces.
//
// DESIGN PRINCIPLE: keep what the curator must specify minimal. Conversational
// craft (when to drop hints, how to gate secrets, how to recover from confused
// players) is encoded in the engine via NPC archetypes — NOT in level data.

export type Mood =
  | "neutral"
  | "happy"
  | "suspicious"
  | "annoyed"
  | "surprised"
  | "thinking";

export type TileType = "stone" | "grass" | "wall" | "path" | "water";

export interface Vec2 {
  x: number;
  y: number;
}

export interface Fact {
  id: string;
  // Short label shown to the player when they "learn" the fact (e.g., a chip in the UI).
  label_he: string;
  label_en: string;
  // The actual content the model shares with the player or recognizes from them.
  content_he: string;
  content_en: string;
}

// ---- NPC: archetype-driven, not free-text ----

// The role this NPC plays in the level's social puzzle. Drives the bulk of
// conversational behavior — when to share, when to gate, when to hint.
export type NPCArchetype =
  | "secret_holder" // Has info the player needs. Reluctant to share. Drops subtle
  //   hints when player is on the right track. Never flat refusal.
  | "secret_recipient" // Waiting for specific info. Won't dispense; recognizes
  //   when delivered. Gently nudges player toward what they're waiting for.
  | "helper" // Knows context/hints about the level. Warm, supportive. Useful when
  //   the player feels stuck.
  | "bystander"; // Off-quest flavor. Casual. May know nothing relevant.

// Tone/temperament. Orthogonal to archetype — a secret_holder can be warm OR
// suspicious; both produce playable, coherent characters.
export type NPCDisposition = "warm" | "reserved" | "suspicious" | "jovial";

// A canned response used in Mock mode — testing flow without LLM calls.
// The matcher walks the array in order, returning the first whose `when`
// keywords appear (case-insensitive) in the player's message.
export interface MockResponse {
  // Trigger keywords (any one matching wins). Hebrew or English.
  // Empty array = catch-all fallback (use as the last entry).
  when: string[];
  reply_he: string;
  reply_en?: string;
  mood?: Mood;
  trust_delta?: number;
  shared_facts?: string[];
  received_facts?: string[];
}

export interface NPCDefinition {
  id: string;
  name_he: string;
  name_en: string;
  // Tile coordinates.
  position: Vec2;
  // Visual identity — drives both top-down sprite color and chat portrait theme.
  theme: {
    primary: string; // shirt / main body color
    accent: string; // hair / accent color
    skin: string;
  };
  // The two structured fields that drive most conversational behavior.
  archetype: NPCArchetype;
  disposition: NPCDisposition;
  // OPTIONAL extra flavor — a sentence or two of additional character notes.
  // Most NPCs work great with archetype + disposition alone.
  flavor?: string;
  // Initial trust level (0–5). The persona generator picks a sensible default
  // per archetype if you set 0; non-zero overrides.
  initialTrust: number;
  // Fact IDs this NPC knows (and may share when appropriate to archetype).
  knows: string[];
  // Fact IDs this NPC is hoping to receive from the player.
  expects: string[];
  // Initial mood at session start.
  initialMood: Mood;
  // Curator-defined canned responses for Mock mode — never visible to students.
  mockResponses?: MockResponse[];
}

// ---- Grading metric: what the level is *trying* to teach/test ----

export type GradingMetric =
  | {
      // Default for social puzzles. Win = the right fact reaches the right NPC.
      type: "fact_delivered";
      npcId: string;
      factId: string;
    }
  | {
      // For vocabulary-focused levels. Player wins/grades by using target words
      // during conversation. (Wired in editor; runtime falls back to free_play
      // until the grader is implemented.)
      type: "vocabulary_used";
      targetWords: string[]; // Hebrew words/lemmas to score against
      // Minimum count required; if undefined, all targets must appear.
      minCount?: number;
    }
  | {
      // Open-ended: no win condition, no auto-grading. Useful for free practice.
      type: "free_play";
    };

export interface LevelDefinition {
  id: string; // slug; unique
  title_he: string;
  title_en: string;
  objective_he: string;
  objective_en: string;
  // Tile grid (rows top-to-bottom, columns left-to-right).
  tiles: TileType[][];
  // Where the player starts (tile coordinates).
  spawn: Vec2;
  npcs: NPCDefinition[];
  facts: Fact[];
  // What the level is trying to test/grade. Drives win condition for fact_delivered;
  // shapes feedback for vocabulary_used; no-op for free_play.
  grading: GradingMetric;
}

// ---- Runtime state ----

export interface NPCRuntimeState {
  trust: number;
  mood: Mood;
  shared: string[];
  received: string[];
}

export interface ChatMessage {
  role: "player" | "npc";
  text: string;
  translation?: string;
  mood?: Mood;
}

export interface GameRuntimeState {
  levelId: string;
  player: Vec2;
  facing: "up" | "down" | "left" | "right";
  knownFacts: string[];
  npcs: Record<string, NPCRuntimeState>;
  chats: Record<string, ChatMessage[]>;
  status: "playing" | "won";
  activeChat: string | null;
}

// ---- API contract ----

export interface ChatRequest {
  levelId: string;
  npcId: string;
  message: string;
  history: ChatMessage[];
  npcState: NPCRuntimeState;
  knownFacts: string[];
  // When true AND the request carries a valid X-Designer-Token, the server
  // replies from the NPC's mockResponses instead of calling the LLM.
  // Server rejects (403) if mock=true without a valid token.
  mock?: boolean;
}

export interface NPCActionResponse {
  reply_he: string;
  reply_en: string;
  mood: Mood;
  trust_delta: number;
  shared_facts: string[];
  received_facts: string[];
}

// ---- Editor-facing constants (re-exported for forms) ----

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

export const TILE_TYPES: TileType[] = ["stone", "grass", "wall", "path", "water"];

// Pre-baked theme palettes (matched to the NPCPortrait hair shapes via NPC id).
// Editor uses these as visual swatches.
export const THEME_PRESETS: Array<{
  name: string;
  theme: NPCDefinition["theme"];
}> = [
  {
    name: "Crimson",
    theme: { primary: "#c44545", accent: "#3a1e1e", skin: "#e8c39e" },
  },
  {
    name: "Slate",
    theme: { primary: "#3a6b9c", accent: "#1f2d3d", skin: "#e8c39e" },
  },
  {
    name: "Olive",
    theme: { primary: "#5e8a3a", accent: "#2d3d1e", skin: "#e8c39e" },
  },
  {
    name: "Mustard",
    theme: { primary: "#c79545", accent: "#4a3618", skin: "#e8c39e" },
  },
  {
    name: "Plum",
    theme: { primary: "#7a4a8c", accent: "#2e1a35", skin: "#e8c39e" },
  },
  {
    name: "Teal",
    theme: { primary: "#3a8a8a", accent: "#1a3535", skin: "#e8c39e" },
  },
];
