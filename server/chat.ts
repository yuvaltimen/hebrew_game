import Anthropic from "@anthropic-ai/sdk";
import { getLevel } from "./levels.js";
import { buildSystemPrompt } from "./personas.js";
import { buildMockResponse } from "./mocks.js";
import type {
  ChatMessage,
  ChatRequest,
  LevelDefinition,
  Mood,
  NPCActionResponse,
  NPCDefinition,
  NPCRuntimeState,
} from "../src/types.js";

const MOODS: Mood[] = [
  "neutral",
  "happy",
  "suspicious",
  "annoyed",
  "surprised",
  "thinking",
];

const client = new Anthropic();

export async function handleChat(req: ChatRequest): Promise<NPCActionResponse> {
  const level = await getLevel(req.levelId);
  if (!level) throw new Error(`Unknown level: ${req.levelId}`);
  const npc = level.npcs.find((n) => n.id === req.npcId);
  if (!npc) throw new Error(`Unknown NPC: ${req.npcId}`);

  // Mock-mode shortcut for level designers — no LLM call. The /api/chat
  // route enforces that mock=true is only honored when accompanied by a
  // valid designer token, so students cannot reach this branch.
  if (req.mock) {
    return buildMockResponse(npc, req.message);
  }

  // System prompt is fully derived from archetype/disposition/facts (see
  // server/personas.ts). Stable per (level, npc) — caches well.
  const systemText = buildSystemPrompt(level, npc);

  const messages = buildMessages(req.history, req.message, req.npcState, level, npc);
  const schema = buildSchema(npc);

  // max_tokens caps each NPC turn. Structured response must fit *entirely*
  // within this budget (truncation mid-JSON = parse failure). 500 is roughly
  // 2x a typical reply.
  const response = await client.messages.create({
    model: "claude-opus-4-7",
    max_tokens: 500,
    system: [
      {
        type: "text",
        text: systemText,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages,
    output_config: {
      format: {
        type: "json_schema",
        schema,
      },
    },
  } as unknown as Anthropic.MessageCreateParamsNonStreaming);

  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("Model returned no text block");
  }

  let parsed: NPCActionResponse;
  try {
    parsed = JSON.parse(textBlock.text);
  } catch {
    throw new Error(
      `Model returned invalid JSON: ${textBlock.text.slice(0, 200)}`,
    );
  }

  return {
    reply_he: String(parsed.reply_he ?? ""),
    reply_en: String(parsed.reply_en ?? ""),
    mood: MOODS.includes(parsed.mood as Mood)
      ? (parsed.mood as Mood)
      : "neutral",
    trust_delta: clampInt(parsed.trust_delta ?? 0, -3, 3),
    shared_facts: Array.isArray(parsed.shared_facts)
      ? parsed.shared_facts.filter((f: unknown) => typeof f === "string")
      : [],
    received_facts: Array.isArray(parsed.received_facts)
      ? parsed.received_facts.filter((f: unknown) => typeof f === "string")
      : [],
  };
}

function buildMessages(
  history: ChatMessage[],
  newPlayerMessage: string,
  npcState: NPCRuntimeState,
  level: LevelDefinition,
  npc: NPCDefinition,
): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [];

  // History sent by client always ends with the just-sent player message — we
  // strip it and pair it with volatile state context as the final user turn.
  const prior = history.slice(0, -1);
  for (const msg of prior) {
    messages.push({
      role: msg.role === "player" ? "user" : "assistant",
      content:
        msg.role === "npc"
          ? JSON.stringify({
              reply_he: msg.text,
              reply_en: msg.translation ?? "",
              mood: msg.mood ?? "neutral",
              trust_delta: 0,
              shared_facts: [],
              received_facts: [],
            })
          : msg.text,
    });
  }

  const stateContext = buildStateContext(npcState);
  messages.push({
    role: "user",
    content: `${stateContext}\n\n--- The player just said to you: ---\n${newPlayerMessage}`,
  });

  return messages;
}

function buildStateContext(npcState: NPCRuntimeState): string {
  const lines = [
    "[GAME STATE — internal context, do not mention to player]",
    `Your current trust toward the player: ${npcState.trust} / 5`,
    `Your current mood: ${npcState.mood}`,
  ];
  if (npcState.shared.length > 0) {
    lines.push(
      `Facts you've already shared with this player: ${npcState.shared.join(", ")}`,
    );
  }
  if (npcState.received.length > 0) {
    lines.push(
      `Facts the player has already told you: ${npcState.received.join(", ")}`,
    );
  }
  return lines.join("\n");
}

function buildSchema(npc: NPCDefinition) {
  const sharableIds = npc.knows;
  const receivableIds = npc.expects;

  return {
    type: "object",
    properties: {
      reply_he: {
        type: "string",
        description: "Your response to the player, in modern Hebrew.",
      },
      reply_en: {
        type: "string",
        description: "Faithful English translation of reply_he.",
      },
      mood: {
        type: "string",
        enum: MOODS,
        description: "Your current facial expression.",
      },
      trust_delta: {
        type: "integer",
        description: "Change in trust this turn, -3 to +3.",
      },
      shared_facts: {
        type: "array",
        items:
          sharableIds.length > 0
            ? { type: "string", enum: sharableIds }
            : { type: "string" },
        description:
          "Fact IDs you decide to reveal to the player this turn. Empty array if none.",
      },
      received_facts: {
        type: "array",
        items:
          receivableIds.length > 0
            ? { type: "string", enum: receivableIds }
            : { type: "string" },
        description:
          "Fact IDs the player communicated to you this turn. Empty array if none.",
      },
    },
    required: [
      "reply_he",
      "reply_en",
      "mood",
      "trust_delta",
      "shared_facts",
      "received_facts",
    ],
    additionalProperties: false,
  };
}

function clampInt(n: number, min: number, max: number): number {
  const v = Math.round(n);
  if (Number.isNaN(v)) return 0;
  return Math.max(min, Math.min(max, v));
}
