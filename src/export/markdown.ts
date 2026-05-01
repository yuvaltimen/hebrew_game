import type {
  NPCEntity,
  SceneDefinition,
  SceneRuntimeState,
  SessionEvent,
} from "../types";
import type { SessionExport } from "./json";

// Renders the session export as readable markdown. The teacher pastes this
// into Google Docs / Notion / email, annotates inline, and grades.
export function renderMarkdown(exp: SessionExport): string {
  const { scene, session } = exp;
  const lines: string[] = [];

  lines.push(`# Session: ${scene.title_en} — ${session.player_name || "(no name)"}`);
  lines.push("");
  lines.push(`**Date:** ${formatDate(session.started_at)}`);
  lines.push(`**Duration:** ${formatDuration(session.duration_seconds)}`);
  lines.push(`**Objective:** ${scene.objective_en}`);
  if (session.used_mock_mode) {
    lines.push("");
    lines.push(
      `> ⚠️ **Mock mode was active during this session.** Some or all NPC replies came from canned curator-authored data, not the LLM.`,
    );
  }

  if (scene.success_criteria.length > 0) {
    lines.push("");
    lines.push("## Success criteria");
    for (const c of scene.success_criteria) lines.push(`- [ ] ${c}`);
  }

  if (session.triggers_fired.length > 0) {
    lines.push("");
    lines.push("## Bookmarks fired");
    for (const tid of session.triggers_fired) {
      const t = scene.triggers.find((tt) => tt.id === tid);
      lines.push(`- **${tid}** — ${t?.description ?? ""}`);
    }
  }

  // Conversations grouped by NPC. Each message is rendered as its own
  // blockquote (separated by a blank line) so the back-and-forth reads
  // cleanly. No translations, no trust scores, no concept annotations —
  // teachers asked for the raw transcript as it happened.
  const npcs = scene.entities.filter(
    (e): e is NPCEntity => e.kind === "npc",
  );
  for (const npc of npcs) {
    const messages = session.chats[npc.id] ?? [];
    if (messages.length === 0) continue;
    lines.push("");
    lines.push(
      `## Conversation with ${npc.name_en} / ${npc.name_he} (${countTurns(messages)} turns)`,
    );
    for (const msg of messages) {
      const speaker =
        msg.role === "player"
          ? session.player_name || "Player"
          : npc.name_en;
      lines.push("");
      lines.push(`> **${speaker}:** ${msg.text}`);
    }
  }

  if (session.vocabulary_used.length > 0) {
    lines.push("");
    lines.push("## Vocabulary used by player");
    lines.push(session.vocabulary_used.join(" · "));
  }

  // Action log (only player actions, not every NPC reply).
  const actionEvents = session.events.filter(
    (e) =>
      e.kind === "object_picked_up" ||
      e.kind === "object_given" ||
      e.kind === "trigger_fired" ||
      e.kind === "session_ended" ||
      e.kind === "session_started",
  );
  if (actionEvents.length > 0) {
    lines.push("");
    lines.push("## Event log");
    for (const e of actionEvents) {
      lines.push(`- \`${formatTime(e.at)}\` — ${describeEvent(e, scene)}`);
    }
  }

  lines.push("");
  lines.push("## Teacher notes");
  lines.push("");
  lines.push("_(Write feedback here.)_");
  lines.push("");

  return lines.join("\n");
}

function countTurns(messages: SceneRuntimeState["chats"][string]): number {
  return messages.filter((m) => m.role === "player").length;
}

function describeEvent(e: SessionEvent, scene: SceneDefinition): string {
  switch (e.kind) {
    case "session_started":
      return `Session started.`;
    case "session_ended":
      return `Session ended.`;
    case "object_picked_up":
      return `Player picked up **${labelEntity(scene, e.data.object as string)}**.`;
    case "object_given":
      return `Player gave **${labelEntity(scene, e.data.object as string)}** to **${labelEntity(scene, e.data.to as string)}**.`;
    case "trigger_fired":
      return `Trigger fired: **${e.data.trigger_id}** — ${e.data.description ?? ""}.`;
    default:
      return `${e.kind}: ${JSON.stringify(e.data)}`;
  }
}

function labelEntity(scene: SceneDefinition, id: string): string {
  const e = scene.entities.find((ee) => ee.id === id);
  if (!e) return id;
  return e.name_en || e.name_he || e.id;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().slice(0, 16).replace("T", " ");
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().slice(11, 19);
}

function formatDuration(seconds: number): string {
  const mm = Math.floor(seconds / 60);
  const ss = String(Math.floor(seconds % 60)).padStart(2, "0");
  return `${mm}:${ss}`;
}
