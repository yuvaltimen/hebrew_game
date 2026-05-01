// Mock-mode response matcher. Used by the chat endpoint when the player has
// toggled mock mode on. Lets anyone (curators testing, students offline)
// run scenes without spending tokens or waiting for the LLM.
//
// Matching algorithm: walks NPC.mock_responses in order, returns the first
// whose `when` keywords appear (case-insensitive substring) in the player
// message. Empty `when` array is a catch-all — useful as a final fallback.

import type {
  Mood,
  MockResponse,
  NPCActionResponse,
  NPCEntity,
} from "../src/types.js";

const FALLBACK_REPLY: NPCActionResponse = {
  reply_he: "[mock] לא הוגדרה תגובה למילים האלה",
  reply_en: "[mock] no canned response defined for that input",
  mood: "thinking",
  trust_delta: 0,
  recognized_concepts: [],
  revealed_concepts: [],
};

export function buildMockResponse(
  npc: NPCEntity,
  playerMessage: string,
): NPCActionResponse {
  const responses = npc.mock_responses ?? [];
  const lower = playerMessage.toLowerCase();

  for (const m of responses) {
    if (m.when.length === 0) {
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

function materialize(m: MockResponse): NPCActionResponse {
  const mood: Mood = m.mood ?? "neutral";
  return {
    reply_he: m.reply_he,
    reply_en: m.reply_en ?? "",
    mood,
    trust_delta: typeof m.trust_delta === "number" ? m.trust_delta : 0,
    recognized_concepts: Array.isArray(m.recognized_concepts)
      ? m.recognized_concepts.slice()
      : [],
    revealed_concepts: Array.isArray(m.revealed_concepts)
      ? m.revealed_concepts.slice()
      : [],
  };
}
