import type {
  GameRuntimeState,
  LevelDefinition,
  NPCActionResponse,
  NPCRuntimeState,
  ChatMessage,
} from "../types";

export const TILE_SIZE = 40; // pixels per tile

export function initialState(level: LevelDefinition): GameRuntimeState {
  const npcs: Record<string, NPCRuntimeState> = {};
  const chats: Record<string, ChatMessage[]> = {};
  for (const npc of level.npcs) {
    npcs[npc.id] = {
      trust: npc.initialTrust,
      mood: npc.initialMood,
      shared: [],
      received: [],
    };
    chats[npc.id] = [];
  }

  return {
    levelId: level.id,
    player: {
      x: level.spawn.x * TILE_SIZE + TILE_SIZE / 2,
      y: level.spawn.y * TILE_SIZE + TILE_SIZE / 2,
    },
    facing: "down",
    knownFacts: [],
    npcs,
    chats,
    status: "playing",
    activeChat: null,
  };
}

// Apply an NPC's structured response to runtime state. Returns updated state.
// Pure function — does not mutate input.
export function applyNPCResponse(
  state: GameRuntimeState,
  level: LevelDefinition,
  npcId: string,
  action: NPCActionResponse,
): GameRuntimeState {
  const npcState = state.npcs[npcId];
  if (!npcState) return state;

  // Clamp trust to [0, 5].
  const newTrust = Math.max(0, Math.min(5, npcState.trust + action.trust_delta));

  // Append newly shared facts to NPC's record AND to player's known facts.
  const newShared = [...new Set([...npcState.shared, ...action.shared_facts])];
  const newKnown = [...new Set([...state.knownFacts, ...action.shared_facts])];

  // Append received facts to NPC's record.
  const newReceived = [...new Set([...npcState.received, ...action.received_facts])];

  const updatedNpc: NPCRuntimeState = {
    trust: newTrust,
    mood: action.mood,
    shared: newShared,
    received: newReceived,
  };

  const updatedChats = {
    ...state.chats,
    [npcId]: [
      ...state.chats[npcId],
      {
        role: "npc" as const,
        text: action.reply_he,
        translation: action.reply_en,
        mood: action.mood,
      },
    ],
  };

  const updated: GameRuntimeState = {
    ...state,
    knownFacts: newKnown,
    npcs: { ...state.npcs, [npcId]: updatedNpc },
    chats: updatedChats,
  };

  return { ...updated, status: checkWin(updated, level) };
}

export function appendPlayerMessage(
  state: GameRuntimeState,
  npcId: string,
  text: string,
): GameRuntimeState {
  return {
    ...state,
    chats: {
      ...state.chats,
      [npcId]: [...state.chats[npcId], { role: "player", text }],
    },
  };
}

export function checkWin(
  state: GameRuntimeState,
  level: LevelDefinition,
): "playing" | "won" {
  // Win condition is derived from the grading metric. Only fact_delivered has
  // an autodetectable win at runtime today; vocabulary_used and free_play don't
  // auto-win during play (a future grader pass would handle vocabulary scoring).
  switch (level.grading.type) {
    case "fact_delivered": {
      const npc = state.npcs[level.grading.npcId];
      if (!npc) return state.status;
      return npc.received.includes(level.grading.factId)
        ? "won"
        : state.status;
    }
    case "vocabulary_used":
    case "free_play":
      return state.status;
  }
}

export function openChat(state: GameRuntimeState, npcId: string): GameRuntimeState {
  return { ...state, activeChat: npcId };
}

export function closeChat(state: GameRuntimeState): GameRuntimeState {
  return { ...state, activeChat: null };
}
