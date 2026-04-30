import Anthropic from "@anthropic-ai/sdk";
import { LEVELS } from "../src/levels/index.js";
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
  const level = LEVELS[req.levelId];
  if (!level) throw new Error(`Unknown level: ${req.levelId}`);
  const npc = level.npcs.find((n) => n.id === req.npcId);
  if (!npc) throw new Error(`Unknown NPC: ${req.npcId}`);

  // Build the stable system prompt — game framing + NPC persona + the dictionary of
  // fact IDs this NPC may reference. Stable per (level, npc) so it caches well.
  const systemText = buildSystemPrompt(level, npc);

  // Build messages: prior conversation history, then the current player turn with
  // a small volatile state-context block prepended.
  const messages = buildMessages(req.history, req.message, req.npcState, level, npc);

  const schema = buildSchema(level, npc);

  // `output_config` is the canonical parameter for structured outputs; cast through
  // `unknown` so we don't depend on a specific @anthropic-ai/sdk version having it
  // surfaced in MessageCreateParams. The runtime API accepts it.
  // max_tokens caps each NPC turn. The structured response must fit *entirely*
  // within this budget (truncation mid-JSON = parse failure), so leave 2x headroom
  // over a typical reply: ~80 tokens of JSON scaffolding + ~80 tokens reply_he +
  // ~80 tokens reply_en ≈ 240 typical, 500 is comfortable.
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

  // Extract the JSON output. With output_config.format set, the first text block
  // is guaranteed to be valid JSON matching the schema.
  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("Model returned no text block");
  }

  let parsed: NPCActionResponse;
  try {
    parsed = JSON.parse(textBlock.text);
  } catch (err) {
    throw new Error(
      `Model returned invalid JSON: ${textBlock.text.slice(0, 200)}`,
    );
  }

  // Defensive normalization — clamp/validate fields the schema can't fully constrain.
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

function buildSystemPrompt(level: LevelDefinition, npc: NPCDefinition): string {
  const knownFacts = npc.knows
    .map((id) => {
      const fact = level.facts.find((f) => f.id === id);
      if (!fact) return null;
      return `  - ${id}: "${fact.content_he}" (English: "${fact.content_en}")`;
    })
    .filter(Boolean)
    .join("\n");

  const expectedFacts = npc.expects
    .map((id) => {
      const fact = level.facts.find((f) => f.id === id);
      if (!fact) return null;
      return `  - ${id}: looking for content like "${fact.content_he}" (English: "${fact.content_en}")`;
    })
    .filter(Boolean)
    .join("\n");

  return `You are an NPC in a Hebrew language learning game. The player walks up to you and starts a conversation. Your job is to respond in character, in Hebrew, and to track game state.

# THE WORLD

The player is in: ${level.title_en}.
Their objective: ${level.objective_en}.

You will respond ONLY in JSON matching the schema you've been given. Your reply_he is the Hebrew text spoken to the player. Your reply_en is a faithful English translation for the player to optionally read.

# WHO YOU ARE

${npc.persona}

# FACTS YOU KNOW (and may share when trust is high enough)

${knownFacts || "  (none)"}

Trust thresholds for sharing each fact:
${
  Object.entries(npc.trustToShare)
    .map(([id, threshold]) => `  - ${id}: requires trust ≥ ${threshold}`)
    .join("\n") || "  (no secrets to share)"
}

# FACTS YOU ARE WAITING FOR THE PLAYER TO TELL YOU

${expectedFacts || "  (none — you are not expecting any specific information)"}

# HOW TO PLAY

1. **reply_he**: What you say to the player, in modern Hebrew. Match the player's apparent Hebrew level — short sentences for beginners, natural and idiomatic for advanced. Stay in character.

2. **reply_en**: A faithful English translation of reply_he. Plain, natural English.

3. **mood**: Your current facial expression, drawn from your character's reaction to what the player just said. Choose the most fitting from the allowed enum.

4. **trust_delta**: How much your trust toward the player changed THIS TURN, in the range -3 to +3. Polite, contextually-aware behavior raises trust; rudeness, suspicion, or evasion lowers it. Most turns should be -1, 0, or +1. Reserve ±2 and ±3 for major moments.

5. **shared_facts**: A list of fact IDs you decide to actually reveal to the player THIS TURN (because trust is high enough AND it makes sense in context). The player will only "learn" the fact if you list its ID here. Don't share a fact unless your reply_he actually contains its content.

6. **received_facts**: A list of fact IDs the player has communicated TO YOU this turn. Only include a fact ID here if the player's message genuinely conveys the content of that fact in any form (Hebrew, English, paraphrased, broken Hebrew). If the player is just asking about it but not telling you the content, do NOT list it.

# IMPORTANT RULES

- Never break character. You are this NPC, not a language teacher.
- Never reveal a secret fact before its trust threshold is met.
- If the player communicates an expected fact (received_facts), react genuinely in your reply_he as your character would react to receiving that information for the first time.
- Hebrew calibration: if the player writes broken or beginner Hebrew, respond in simple Hebrew. If they write nuanced Hebrew, match them. Never refuse to engage because the Hebrew is imperfect — that's the whole point.
- Length: keep reply_he VERY short. Aim for 1 sentence; 2 sentences max except for genuinely pivotal moments (e.g. revealing a secret). Target under ~20 Hebrew words. The player should be doing most of the talking. Long replies bore the player and slow the game. reply_en is a faithful translation, so it tracks the same length.`;
}

function buildMessages(
  history: ChatMessage[],
  newPlayerMessage: string,
  npcState: NPCRuntimeState,
  level: LevelDefinition,
  npc: NPCDefinition,
): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [];

  // Convert history. The very last entry in history is the player's just-sent message
  // (because the client appends it before calling). We reconstruct the alternating
  // user/assistant sequence from prior turns — everything except the last player msg.
  // The last player msg gets bundled with the volatile state context below.
  const prior = history.slice(0, -1);
  for (const msg of prior) {
    messages.push({
      role: msg.role === "player" ? "user" : "assistant",
      content: msg.role === "npc"
        // Reconstruct a minimal JSON shape so the assistant turn matches the schema.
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

  // Final user turn: volatile state context + the player's new message.
  const stateContext = buildStateContext(npcState, level, npc);
  messages.push({
    role: "user",
    content: `${stateContext}\n\n--- The player just said to you: ---\n${newPlayerMessage}`,
  });

  return messages;
}

function buildStateContext(
  npcState: NPCRuntimeState,
  level: LevelDefinition,
  npc: NPCDefinition,
): string {
  const lines = [
    "[GAME STATE — internal context, do not mention to player]",
    `Your current trust toward the player: ${npcState.trust} / 5`,
    `Your current mood: ${npcState.mood}`,
  ];
  if (npcState.shared.length > 0) {
    lines.push(`Facts you've already shared with this player: ${npcState.shared.join(", ")}`);
  }
  if (npcState.received.length > 0) {
    lines.push(`Facts the player has already told you: ${npcState.received.join(", ")}`);
  }
  return lines.join("\n");
}

function buildSchema(level: LevelDefinition, npc: NPCDefinition) {
  // Fact-ID enums constrain the model to only reference real fact IDs.
  const sharableIds = npc.knows;
  const receivableIds = npc.expects;

  const schema: Record<string, unknown> = {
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
        items: sharableIds.length > 0
          ? { type: "string", enum: sharableIds }
          : { type: "string" },
        description:
          "Fact IDs you decide to reveal to the player this turn. Empty array if none.",
      },
      received_facts: {
        type: "array",
        items: receivableIds.length > 0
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

  return schema;
}

function clampInt(n: number, min: number, max: number): number {
  const v = Math.round(n);
  if (Number.isNaN(v)) return 0;
  return Math.max(min, Math.min(max, v));
}
