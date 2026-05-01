// Mock-mode response matcher. Used by the chat endpoint when the curator has
// authenticated as designer and toggled mock mode on. Lets a level designer
// verify game flow (does the win condition trigger? Does shared_facts route
// correctly?) without spending tokens or waiting for the LLM.
//
// Matching algorithm: walks NPC.mockResponses in order, returns the first
// whose `when` keywords appear (case-insensitive) in the player message.
// An empty `when` array is a catch-all — useful as a final fallback.

import type {
  Mood,
  NPCActionResponse,
  NPCDefinition,
} from "../src/types.js";

const FALLBACK_REPLY: NPCActionResponse = {
  reply_he: "[mock] לא הוגדרה תגובה למילים האלה",
  reply_en: "[mock] no canned response defined for that input",
  mood: "thinking",
  trust_delta: 0,
  shared_facts: [],
  received_facts: [],
};

export function buildMockResponse(
  npc: NPCDefinition,
  playerMessage: string,
): NPCActionResponse {
  const responses = npc.mockResponses ?? [];
  const lower = playerMessage.toLowerCase();

  for (const m of responses) {
    if (m.when.length === 0) {
      // Catch-all entry. Match unconditionally.
      return materialize(m);
    }
    for (const trigger of m.when) {
      if (!trigger) continue;
      if (lower.includes(trigger.toLowerCase())) {
        return materialize(m);
      }
    }
  }

  return FALLBACK_REPLY;
}

function materialize(m: NonNullable<NPCDefinition["mockResponses"]>[number]): NPCActionResponse {
  const mood: Mood = m.mood ?? "neutral";
  return {
    reply_he: m.reply_he,
    reply_en: m.reply_en ?? "",
    mood,
    trust_delta: typeof m.trust_delta === "number" ? m.trust_delta : 0,
    shared_facts: Array.isArray(m.shared_facts) ? m.shared_facts.slice() : [],
    received_facts: Array.isArray(m.received_facts) ? m.received_facts.slice() : [],
  };
}
