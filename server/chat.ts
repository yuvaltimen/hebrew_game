import Anthropic from "@anthropic-ai/sdk";
import { getLevel } from "./levels.js";
import { buildSystemPrompt } from "./personas.js";
import { buildMockResponse } from "./mocks.js";
import type {
  ChatMessage,
  ChatRequest,
  Mood,
  NPCActionResponse,
  NPCEntity,
  ObjectLocation,
  SceneDefinition,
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
  const scene = await getLevel(req.sceneId);
  if (!scene) throw new Error(`Unknown scene: ${req.sceneId}`);
  const npc = scene.entities.find(
    (e): e is NPCEntity => e.kind === "npc" && e.id === req.npcId,
  );
  if (!npc) throw new Error(`Unknown NPC: ${req.npcId}`);

  if (req.mock) {
    return buildMockResponse(npc, req.message, scene);
  }

  const systemText = buildSystemPrompt(scene, npc);
  const messages = buildMessages(req, scene, npc);
  const schema = buildSchema(npc, scene);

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
    reply_local: String(parsed.reply_local ?? ""),
    reply_en: String(parsed.reply_en ?? ""),
    mood: MOODS.includes(parsed.mood as Mood)
      ? (parsed.mood as Mood)
      : "neutral",
    trust_delta: clampInt(parsed.trust_delta ?? 0, -3, 3),
    recognized_concepts: Array.isArray(parsed.recognized_concepts)
      ? parsed.recognized_concepts.filter((c: unknown) => typeof c === "string")
      : [],
    revealed_concepts: Array.isArray(parsed.revealed_concepts)
      ? parsed.revealed_concepts.filter((c: unknown) => typeof c === "string")
      : [],
  };
}

function buildMessages(
  req: ChatRequest,
  scene: SceneDefinition,
  npc: NPCEntity,
): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [];

  // History sent by client always ends with the just-sent player message — strip
  // it and pair it with volatile state context as the final user turn.
  const prior = req.history.slice(0, -1);
  for (const msg of prior) {
    messages.push({
      role: msg.role === "player" ? "user" : "assistant",
      content:
        msg.role === "npc"
          ? JSON.stringify({
              reply_local: msg.text,
              reply_en: msg.translation ?? "",
              mood: msg.mood ?? "neutral",
              trust_delta: 0,
              recognized_concepts: msg.recognized_concepts ?? [],
              revealed_concepts: msg.revealed_concepts ?? [],
            })
          : msg.text,
    });
  }

  const stateContext = buildVolatileState(req, scene, npc);
  messages.push({
    role: "user",
    content: `${stateContext}\n\n--- The player just said to you: ---\n${req.message}`,
  });

  return messages;
}

function buildVolatileState(
  req: ChatRequest,
  scene: SceneDefinition,
  _npc: NPCEntity,
): string {
  const lines: string[] = [
    "[GAME STATE — internal context, do not mention to player]",
    `Player's name: ${req.player_name || "(not given)"}`,
    `Your current trust toward the player: ${req.npcState.trust} / 5`,
    `Your current mood: ${req.npcState.mood}`,
  ];
  if (req.npcState.recognized.length > 0) {
    lines.push(
      `Concepts you've already recognized this conversation: ${req.npcState.recognized.join(", ")}`,
    );
  }
  if (req.npcState.revealed.length > 0) {
    lines.push(
      `Concepts you've already revealed to the player this conversation: ${req.npcState.revealed.join(", ")}. Don't repeat these unless asked.`,
    );
  }
  if (req.npcs_met.length > 0) {
    lines.push(`NPCs the player has spoken with: ${req.npcs_met.join(", ")}`);
  }
  if (req.player_inventory.length > 0) {
    const items = req.player_inventory
      .map((id) => labelObject(scene, id))
      .join(", ");
    lines.push(`Player is currently holding: ${items}`);
  }
  const visibleObjects = describeVisibleObjects(scene, req.object_locations);
  if (visibleObjects) lines.push(`Object locations: ${visibleObjects}`);
  if (req.fired_triggers.length > 0) {
    lines.push(`Triggers already fired: ${req.fired_triggers.join(", ")}`);
  }
  return lines.join("\n");
}

function labelObject(scene: SceneDefinition, id: string): string {
  const obj = scene.entities.find((e) => e.id === id);
  if (!obj) return id;
  return obj.name_en ? `${obj.name_en} (${id})` : id;
}

function describeVisibleObjects(
  scene: SceneDefinition,
  locations: Record<string, ObjectLocation>,
): string {
  const parts: string[] = [];
  for (const [id, loc] of Object.entries(locations)) {
    const label = labelObject(scene, id);
    if (loc.kind === "tile") {
      parts.push(`${label} at tile (${loc.pos.x},${loc.pos.y})`);
    } else if (loc.kind === "held_by") {
      parts.push(`${label} held by ${loc.entity_id}`);
    }
  }
  return parts.join("; ");
}

function buildSchema(npc: NPCEntity, scene: SceneDefinition) {
  const watching = npc.watching_for;
  const canReveal = npc.can_reveal ?? [];

  return {
    type: "object",
    properties: {
      reply_local: {
        type: "string",
        description: `Your response to the player, in ${scene.language.label}.`,
      },
      reply_en: {
        type: "string",
        description: "Faithful English translation of reply_local.",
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
      recognized_concepts: {
        type: "array",
        items:
          watching.length > 0
            ? { type: "string", enum: watching }
            : { type: "string" },
        description:
          "Concept ids the player communicated to you this turn. Empty array if none.",
      },
      revealed_concepts: {
        type: "array",
        items:
          canReveal.length > 0
            ? { type: "string", enum: canReveal }
            : { type: "string" },
        description:
          "Concept ids YOUR REPLY conveyed to the player this turn. Only list a concept if your reply_local genuinely contains the content described by it. Empty array if your reply didn't reveal anything from your `can_reveal` list.",
      },
    },
    required: [
      "reply_local",
      "reply_en",
      "mood",
      "trust_delta",
      "recognized_concepts",
      "revealed_concepts",
    ],
    additionalProperties: false,
  };
}

function clampInt(n: number, min: number, max: number): number {
  const v = Math.round(n);
  if (Number.isNaN(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

// Re-export for type clarity at consumer sites.
export type { ChatMessage };
