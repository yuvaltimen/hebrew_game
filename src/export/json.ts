import type { SceneDefinition, SceneRuntimeState } from "../types";

export interface SessionExport {
  schema_version: 2;
  scene: SceneDefinition;
  session: {
    player_name: string;
    started_at: string;
    ended_at: string;
    duration_seconds: number;
    used_mock_mode: boolean;
    npcs_met: string[];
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

  return {
    schema_version: 2,
    scene,
    session: {
      player_name: state.player_name,
      started_at: state.startedAt,
      ended_at: endedAt,
      duration_seconds: Math.round(duration),
      used_mock_mode: state.used_mock_mode,
      npcs_met: state.npcs_met,
      triggers_fired: state.fired_triggers,
      objectives_completed: state.fired_triggers, // simple alias for now
      vocabulary_used: extractVocab(state),
      events: state.events,
      chats: state.chats,
    },
  };
}

// Extract a deduplicated word list from the player's Hebrew messages. Crude
// but useful for the teacher's grading. We split on Hebrew/whitespace
// boundaries and lowercase only the latin parts (Hebrew has no case).
function extractVocab(state: SceneRuntimeState): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const messages of Object.values(state.chats)) {
    for (const msg of messages) {
      if (msg.role !== "player") continue;
      for (const tok of msg.text.split(/[\s.,!?:;()"־׃-]+/)) {
        if (!tok) continue;
        const norm = /[a-z]/i.test(tok) ? tok.toLowerCase() : tok;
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
