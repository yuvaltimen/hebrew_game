import type { ChatMessage, SceneDefinition, SceneRuntimeState } from "../types";

export interface SessionExport {
  schema_version: 2;
  scene: SceneDefinition;
  session: {
    player_name: string;
    started_at: string;
    ended_at: string;
    duration_seconds: number;
    // Whether ANY reply was canned (mock). With mock-as-default this is
    // almost always true, but explicit so the teacher can see at a glance.
    used_mock_mode: boolean;
    // Whether ANY reply came from the real LLM. False = entire session was
    // mock-only (no API calls were made).
    used_real_llm: boolean;
    npcs_met: string[];
    learned_concepts: string[];
    triggers_fired: string[];
    objectives_completed: string[];
    vocabulary_used: string[];
    events: SceneRuntimeState["events"];
    chats: SceneRuntimeState["chats"];
  };
}

export function buildExport(
  scene: SceneDefinition,
  state: SceneRuntimeState,
): SessionExport {
  const endedAt =
    state.events.find((e) => e.kind === "session_ended")?.at ??
    new Date().toISOString();
  const duration =
    (new Date(endedAt).getTime() - new Date(state.startedAt).getTime()) / 1000;

  // Derive real per-reply usage from the event log — ground truth, not the
  // transient runtime flag. Each `npc_reply` event records whether that
  // specific turn was mocked or LLM-driven. Openers are synthetic scene data
  // (neither mock nor LLM) and are excluded from this determination.
  const replyEvents = state.events.filter(
    (e) => e.kind === "npc_reply" && e.data.opener !== true,
  );
  const usedMock = replyEvents.some((e) => e.data.mock === true);
  const usedLLM = replyEvents.some((e) => e.data.mock === false);

  return {
    schema_version: 2,
    scene,
    session: {
      player_name: state.player_name,
      started_at: state.startedAt,
      ended_at: endedAt,
      duration_seconds: Math.round(duration),
      used_mock_mode: usedMock || state.used_mock_mode,
      used_real_llm: usedLLM,
      npcs_met: state.npcs_met,
      learned_concepts: state.learned_concepts,
      triggers_fired: state.fired_triggers,
      objectives_completed: state.fired_triggers, // simple alias for now
      vocabulary_used: extractVocab(state, scene),
      events: stripTranslationsFromEvents(state.events),
      chats: stripTranslationsFromChats(state.chats),
    },
  };
}

// Translations are kept in runtime state so the player can toggle them in the
// chat panel mid-session, but the export should be the raw transcript as it
// happened — target-language only. We strip the translation fields here.

function stripTranslationsFromChats(
  chats: SceneRuntimeState["chats"],
): SceneRuntimeState["chats"] {
  const out: SceneRuntimeState["chats"] = {};
  for (const [npcId, msgs] of Object.entries(chats)) {
    out[npcId] = msgs.map(stripMessage);
  }
  return out;
}

function stripMessage(m: ChatMessage): ChatMessage {
  const { translation: _t, ...rest } = m;
  return rest;
}

function stripTranslationsFromEvents(
  events: SceneRuntimeState["events"],
): SceneRuntimeState["events"] {
  return events.map((e) => {
    if (e.kind !== "npc_reply") return e;
    const { reply_en: _e, ...rest } = e.data as Record<string, unknown>;
    return { ...e, data: rest };
  });
}

// Extract a deduplicated word list from the player's messages in the target
// language. Crude but useful for the teacher's grading. Uses Unicode property
// classes so splitting works across scripts (Latin, Hebrew, Arabic, CJK, …).
// Locale-aware lowercase so e.g. Turkish `İ` folds correctly.
function extractVocab(state: SceneRuntimeState, scene: SceneDefinition): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const code = scene.language?.code ?? "en";
  for (const messages of Object.values(state.chats)) {
    for (const msg of messages) {
      if (msg.role !== "player") continue;
      for (const tok of msg.text.split(/[\p{P}\p{Z}]+/u)) {
        if (!tok) continue;
        let norm: string;
        try {
          norm = tok.toLocaleLowerCase(code);
        } catch {
          norm = tok.toLowerCase();
        }
        if (seen.has(norm)) continue;
        seen.add(norm);
        result.push(tok);
      }
    }
  }
  return result;
}

export function downloadJSON(filename: string, payload: SessionExport): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  triggerDownload(blob, filename);
}

export function downloadMarkdown(filename: string, body: string): void {
  const blob = new Blob([body], { type: "text/markdown; charset=utf-8" });
  triggerDownload(blob, filename);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
