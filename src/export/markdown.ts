import type {
  Concept,
  Entity,
  NPCEntity,
  SessionEvent,
} from "../types";
import type { SessionExport } from "./json";

// Renders the session export as readable markdown. The teacher pastes this
// into Google Docs / Notion / email, annotates inline, and grades.
export function renderMarkdown(exp: SessionExport): string {
  const { scene, session } = exp;
  const lines: string[] = [];
  const langName = scene.language?.name ?? "target-language";

  lines.push(
    `# Session: ${scene.title_en} — ${session.player_name || "(no name)"}`,
  );
  lines.push("");
  lines.push(`**Date:** ${formatDate(session.started_at)}`);
  lines.push(`**Duration:** ${formatDuration(session.duration_seconds)}`);
  lines.push(`**Language:** ${langName}${scene.language?.label ? ` (${scene.language.label})` : ""}`);
  lines.push(`**Objective:** ${scene.objective_en}`);
  lines.push(`**Reply source:** ${describeReplySource(session)}`);
  if (session.used_mock_mode && !session.used_real_llm) {
    lines.push("");
    lines.push(
      `> ⚠️ **Every reply in this session came from canned curator-authored data, not the LLM.** Treat the conversation as a flow check, not an authentic ${langName} interaction.`,
    );
  } else if (session.used_mock_mode && session.used_real_llm) {
    lines.push("");
    lines.push(
      `> ℹ️ **This session is a mix.** Some NPC replies came from mock data; others came from the LLM. Per-turn mock status is in the JSON export under \`session.events[].data.mock\`.`,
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

  if (session.learned_concepts.length > 0) {
    lines.push("");
    lines.push("## Concepts learned by player");
    for (const cid of session.learned_concepts) {
      const c = scene.concepts.find((cc) => cc.id === cid);
      lines.push(`- **${cid}** — ${c?.description ?? ""}`);
    }
  }

  // ---- Single chronological transcript ----
  // Walk the event log in order so the teacher sees how the student moved
  // between NPCs. Conversation, pickups, gives, triggers, first-meets all
  // appear interleaved exactly as they happened during play.
  const npcLookup = new Map<string, NPCEntity>();
  const entityLookup = new Map<string, Entity>();
  for (const e of scene.entities) {
    entityLookup.set(e.id, e);
    if (e.kind === "npc") npcLookup.set(e.id, e);
  }
  const conceptLookup = new Map<string, Concept>();
  for (const c of scene.concepts) conceptLookup.set(c.id, c);

  const transcriptLines = session.events
    .map((ev) =>
      renderEvent(ev, npcLookup, entityLookup, conceptLookup, session.player_name),
    )
    .filter((s): s is string => s !== null);

  if (transcriptLines.length > 0) {
    lines.push("");
    lines.push("## Transcript");
    for (const line of transcriptLines) {
      lines.push("");
      lines.push(line);
    }
  }

  if (session.vocabulary_used.length > 0) {
    lines.push("");
    lines.push("## Vocabulary used by player");
    lines.push(session.vocabulary_used.join(" · "));
  }

  lines.push("");
  lines.push("## Teacher notes");
  lines.push("");
  lines.push("_(Write feedback here.)_");
  lines.push("");

  return lines.join("\n");
}

// Render one event as a single transcript line, or null to skip it (metadata
// like session_started/ended doesn't belong in the transcript itself).
function renderEvent(
  ev: SessionEvent,
  npcs: Map<string, NPCEntity>,
  entities: Map<string, Entity>,
  concepts: Map<string, Concept>,
  playerName: string,
): string | null {
  const player = playerName || "Player";

  switch (ev.kind) {
    case "player_message": {
      const npcId = String(ev.data.to ?? "");
      const npcLabel = npcs.get(npcId)?.name_en ?? npcId;
      const text = String(ev.data.text_local ?? ev.data.text_he ?? "");
      return `> **${player} → ${npcLabel}:** ${text}`;
    }
    case "npc_reply": {
      const npcId = String(ev.data.from ?? "");
      const npcLabel = npcs.get(npcId)?.name_en ?? npcId;
      const text = String(ev.data.reply_local ?? ev.data.reply_he ?? "");
      const opener = ev.data.opener === true ? " _(opener)_" : "";
      return `> **${npcLabel}${opener}:** ${text}`;
    }
    case "concept_revealed": {
      const npcId = String(ev.data.from ?? "");
      const npcLabel = npcs.get(npcId)?.name_en ?? npcId;
      const conceptId = String(ev.data.concept ?? "");
      const concept = concepts.get(conceptId);
      const desc = concept?.description ?? conceptId;
      return `*— ${npcLabel} revealed **${conceptId}** — ${desc}*`;
    }
    case "npc_met": {
      const npcId = String(ev.data.npc ?? "");
      const npc = npcs.get(npcId);
      const label = npc ? `${npc.name_en} / ${npc.name_local}` : npcId;
      return `*— ${player} approaches **${label}** for the first time.*`;
    }
    case "object_picked_up": {
      const id = String(ev.data.object ?? "");
      return `*— ${player} picked up **${labelEntity(entities.get(id), id)}**.*`;
    }
    case "object_given": {
      const objId = String(ev.data.object ?? "");
      const toId = String(ev.data.to ?? "");
      const toLabel = npcs.get(toId)?.name_en ?? toId;
      return `*— ${player} gave **${labelEntity(entities.get(objId), objId)}** to **${toLabel}**.*`;
    }
    case "trigger_fired": {
      const id = String(ev.data.trigger_id ?? "");
      const desc = ev.data.description ? String(ev.data.description) : "";
      return desc
        ? `*— Bookmark fired: **${id}** — ${desc}*`
        : `*— Bookmark fired: **${id}**.*`;
    }
    case "session_started":
    case "session_ended":
    case "player_action":
      return null;
  }
}

function labelEntity(e: Entity | undefined, fallback: string): string {
  if (!e) return fallback;
  if ("name_en" in e && e.name_en) return e.name_en;
  if ("name_local" in e && e.name_local) return e.name_local;
  return fallback;
}

function describeReplySource(session: SessionExport["session"]): string {
  if (session.used_real_llm && session.used_mock_mode) {
    return "Mixed — some replies were canned (mock), others from the LLM";
  }
  if (session.used_real_llm) {
    return "All replies came from the LLM";
  }
  return "All replies were canned (mock mode — no LLM call)";
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().slice(0, 16).replace("T", " ");
}

function formatDuration(seconds: number): string {
  const mm = Math.floor(seconds / 60);
  const ss = String(Math.floor(seconds % 60)).padStart(2, "0");
  return `${mm}:${ss}`;
}
