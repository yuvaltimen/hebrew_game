// Shared types used by both the client engine and server.
// The Level shape here is the contract a future Level Designer will produce.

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
  // Short label shown to the player when they "learn" the fact.
  label_he: string;
  label_en: string;
  // The actual content the model uses when sharing or recognizing the fact.
  // For "secret" facts, this is what the player must communicate.
  content_he: string;
  content_en: string;
}

export interface NPCDefinition {
  id: string;
  name_he: string;
  name_en: string;
  // Tile coordinates (multiplied by tile size at render time).
  position: Vec2;
  // Visual identity — drives both top-down sprite color and chat portrait theme.
  theme: {
    primary: string; // shirt / main body color
    accent: string; // hair / accent color
    skin: string;
  };
  // Free-form persona text — the heart of the NPC's voice.
  persona: string;
  // Initial trust level (0–5).
  initialTrust: number;
  // Trust threshold required to share each secret fact.
  trustToShare: Record<string, number>;
  // Fact IDs this NPC knows (and may share when trust is high enough).
  knows: string[];
  // Fact IDs this NPC is hoping to receive from the player.
  // When the player communicates this fact, the NPC's response will set
  // received_facts: [factId], which the engine uses for win conditions.
  expects: string[];
  // Initial mood at session start.
  initialMood: Mood;
}

export type WinCondition =
  | {
      type: "fact_delivered";
      npcId: string;
      factId: string;
    }
  | {
      type: "all_npcs_happy";
    };

export interface LevelDefinition {
  id: string;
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
  win: WinCondition;
}

// ---- Runtime state ----

export interface NPCRuntimeState {
  trust: number;
  mood: Mood;
  // Facts this NPC has shared with the player so far.
  shared: string[];
  // Facts this NPC has received from the player so far.
  received: string[];
}

export interface ChatMessage {
  role: "player" | "npc";
  // Text shown in the panel (Hebrew).
  text: string;
  // Optional English translation, shown when player toggles translate.
  translation?: string;
  // Mood the NPC was expressing on this line (only set on npc role).
  mood?: Mood;
}

export interface GameRuntimeState {
  levelId: string;
  player: Vec2; // pixel-precise position
  facing: "up" | "down" | "left" | "right";
  knownFacts: string[]; // facts the player has learned
  npcs: Record<string, NPCRuntimeState>;
  chats: Record<string, ChatMessage[]>; // per-NPC conversation history
  status: "playing" | "won";
  activeChat: string | null; // npcId currently being talked to, or null
}

// ---- API contract ----

export interface ChatRequest {
  levelId: string;
  npcId: string;
  message: string;
  history: ChatMessage[];
  npcState: NPCRuntimeState;
  knownFacts: string[];
}

export interface NPCActionResponse {
  reply_he: string;
  reply_en: string;
  mood: Mood;
  trust_delta: number;
  shared_facts: string[];
  received_facts: string[];
}
