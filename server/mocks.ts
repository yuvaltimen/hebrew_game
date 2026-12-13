// Mock-mode response matcher. Used by the chat endpoint when the player has
// toggled mock mode on. Lets anyone (curators testing, students offline)
// run scenes without spending tokens or waiting for the LLM.
//
// Matching algorithm: walks NPC.mock_responses in order, returns the first
// whose `when` keywords appear (locale-aware case-insensitive substring) in
// the player message. Empty `when` array is a catch-all — useful as a final
// fallback.

import type {
  Mood,
  MockResponse,
  NPCActionResponse,
  NPCEntity,
  SceneDefinition,
} from "../src/types.js";

// Per-language "I don't understand" fallback used both as the final no-match
// reply and (if needed by the engine someday) as an off-language guardrail
// response in mock mode. Keeping these minimal and recognizable.
const FALLBACKS: Record<string, { reply_local: string; reply_en: string }> = {
  he: {
    reply_local: "[מוק] לא הוגדרה תגובה למילים האלה",
    reply_en: "[mock] no canned response defined for that input",
  },
  es: {
    reply_local: "[simulado] no hay respuesta para esa entrada",
    reply_en: "[mock] no canned response defined for that input",
  },
  ar: {
    reply_local: "[محاكاة] لا يوجد رد مُعدّ لهذا الإدخال",
    reply_en: "[mock] no canned response defined for that input",
  },
  fr: {
    reply_local: "[simulé] aucune réponse prévue pour cette entrée",
    reply_en: "[mock] no canned response defined for that input",
  },
  en: {
    reply_local: "[mock] no canned response for that input",
    reply_en: "[mock] no canned response for that input",
  },
};

function fallbackReply(scene: SceneDefinition): NPCActionResponse {
  const fb = FALLBACKS[scene.language.code] ?? FALLBACKS.en;
  return {
    reply_local: fb.reply_local,
    reply_en: fb.reply_en,
    mood: "thinking",
    trust_delta: 0,
    recognized_concepts: [],
    revealed_concepts: [],
  };
}

function localeLower(s: string, code: string): string {
  try {
    return s.toLocaleLowerCase(code);
  } catch {
    return s.toLowerCase();
  }
}

export function buildMockResponse(
  npc: NPCEntity,
  playerMessage: string,
  scene: SceneDefinition,
): NPCActionResponse {
  const responses = npc.mock_responses ?? [];
  const lower = localeLower(playerMessage, scene.language.code);

  for (const m of responses) {
    if (m.when.length === 0) {
      return materialize(m);
    }
    for (const trigger of m.when) {
      if (!trigger) continue;
      if (lower.includes(localeLower(trigger, scene.language.code))) {
        return materialize(m);
      }
    }
  }

  return fallbackReply(scene);
}

function materialize(m: MockResponse): NPCActionResponse {
  const mood: Mood = m.mood ?? "neutral";
  return {
    reply_local: m.reply_local,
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
