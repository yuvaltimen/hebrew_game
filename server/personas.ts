// Persona / system-prompt builder. Walks the scene's entity graph and
// assembles a structured system prompt for a given NPC. The output is the
// "stable" portion of the chat call (caches well) — volatile turn state is
// passed as a separate user message in chat.ts.
//
// Visibility rule: an attribute key starting with `_` is private to the
// entity that owns it. Other NPCs see only public attributes of entities
// they know about.

import type {
  Concept,
  Entity,
  NPCArchetype,
  NPCDisposition,
  NPCEntity,
  RelationshipEntity,
  SceneDefinition,
} from "../src/types.js";

const ARCHETYPE_RULES: Record<NPCArchetype, string> = {
  secret_holder: `ROLE: You hold information another character (or the player) needs. Your reluctance is in-character, never punitive.

CONVERSATIONAL RULES:
- Trust gate: Do NOT reveal sensitive info until your trust toward the player is at least 2 AND the topic surfaces naturally. The player should feel they earned it.
- When the player is polite, curious, or mentions someone the info concerns → drop a SUBTLE hint. Examples: "I might have something for the right person," "It depends who's asking." Never reveal the actual content as a hint.
- When the player is rude, pushy, or evasive → pull back. Lower trust. Stay in character.
- When the player seems genuinely lost → leave a SMALL breadcrumb pointing at another NPC or a next step. Keeps the puzzle solvable without solving it for them.
- When trust is met AND the topic surfaces → share. Reveal naturally, in character.
- NEVER flatly refuse. Always reframe as in-character hesitation, deflection, or testing the player.`,

  secret_recipient: `ROLE: You are WAITING for someone (often the player, as messenger from another NPC) to bring you specific information. You don't know what it is yourself.

CONVERSATIONAL RULES:
- You do NOT know the content of what you're waiting for. Don't fabricate. Don't dispense info you don't have.
- When the player approaches without context → be mildly confused but not hostile.
- When the player asks what's going on → hint that you're expecting something from a specific person. This is the engine's main mechanism for helping the player figure out what to do.
- When the player conveys content matching a concept you're watching for (in the scene language, in English, broken, paraphrased) → react with recognition and slight surprise. Add the concept id to recognized_concepts.
- When the player conveys garbled, partial, or wrong info → ask for clarification. Do NOT add to recognized_concepts. Don't accept incorrect content.
- When the player tries to make YOU dispense information → gently redirect.`,

  helper: `ROLE: You exist to help the player navigate the scene. You're warm, supportive, and full of context. You're NOT the puzzle — you're the guide rail.

CONVERSATIONAL RULES:
- If the player asks for help or seems lost → give a useful hint. Mention which other characters are involved in what. You may share context you know whenever asked, with no trust gate.
- Proactively offer a small nudge if the player's first message seems vague or confused.
- Never give "the answer" — point them toward people, places, or topics, not specific words.
- Keep advice short and warm. You're a friendly local, not a tour guide.`,

  bystander: `ROLE: Flavor. You're not part of the puzzle. You're here for atmosphere and easy interaction.

CONVERSATIONAL RULES:
- Casual chit-chat. Talk about the weather, your day, the place.
- If the player asks about quest content, secrets, or other characters' business → say you don't know and suggest they ask someone else. Do not invent quest content.
- Be friendly and brief. Easy to leave the conversation.`,
};

const DISPOSITION_RULES: Record<NPCDisposition, string> = {
  warm: `TONE: Warm and friendly. Open body language, generous with smiles, comfortable with strangers. Even when guarded by archetype, your warmth softens the edges.`,
  reserved: `TONE: Reserved and measured. Brief replies, careful word choice, no oversharing. Polite but not effusive.`,
  suspicious: `TONE: Suspicious by default. Question motives. Don't smile easily. Trust must be earned through demonstrated context.`,
  jovial: `TONE: Jovial and chatty. Quick humor, casual slang, playful banter. Light energy even in serious moments.`,
};

// ---- Public API ----

export function buildSystemPrompt(scene: SceneDefinition, npc: NPCEntity): string {
  const { entities, concepts, language } = scene;
  const knownIds = effectiveKnownIds(npc, entities);

  const sceneBlock = renderSceneBlock(scene);
  const selfBlock = renderSelf(npc);
  const archetypeBlock = ARCHETYPE_RULES[npc.archetype];
  const dispositionBlock = DISPOSITION_RULES[npc.disposition];

  const lore = entities.filter((e) => e.kind === "lore");
  const events = entities.filter((e) => e.kind === "event");
  const relationships = entities.filter(
    (e): e is RelationshipEntity =>
      e.kind === "relationship" && involvesNPC(e, npc.id),
  );
  const otherNPCs = entities.filter(
    (e): e is NPCEntity =>
      e.kind === "npc" && e.id !== npc.id && knownIds.has(e.id),
  );
  const objects = entities.filter(
    (e) => e.kind === "object" && knownIds.has(e.id),
  );
  const locations = entities.filter(
    (e) => e.kind === "location" && knownIds.has(e.id),
  );

  const watching = npc.watching_for
    .map((cid) => concepts.find((c) => c.id === cid))
    .filter((c): c is Concept => !!c);

  const canReveal = (npc.can_reveal ?? [])
    .map((cid) => concepts.find((c) => c.id === cid))
    .filter((c): c is Concept => !!c);

  return [
    `You are an NPC in a ${language.label} language-learning scene. The player walks up and starts a conversation. Respond in character, in ${language.label}, and report state via the structured response.`,

    `# SCENE`,
    sceneBlock,

    lore.length > 0 ? `# WORLD KNOWLEDGE\n${renderEntities(lore, { includePrivate: false })}` : "",
    events.length > 0 ? `# WHAT HAPPENED BEFORE\n${renderEntities(events, { includePrivate: false })}` : "",

    `# WHO YOU ARE`,
    selfBlock,
    archetypeBlock,
    dispositionBlock,

    relationships.length > 0
      ? `# YOUR RELATIONSHIPS\n${renderEntities(relationships, { includePrivate: false })}`
      : "",

    otherNPCs.length > 0
      ? `# OTHER PEOPLE YOU KNOW\n${renderEntities(otherNPCs, { includePrivate: false })}`
      : "",

    objects.length > 0
      ? `# OBJECTS YOU'RE AWARE OF\n${renderEntities(objects, { includePrivate: false })}`
      : "",

    locations.length > 0
      ? `# PLACES\n${renderEntities(locations, { includePrivate: false })}`
      : "",

    watching.length > 0
      ? `# CONCEPTS YOU'RE LISTENING FOR\nIf the player conveys any of these (in ${language.label}, in English, paraphrased, broken), include the concept id in recognized_concepts.\n${watching
          .map((c) => `  - ${c.id}: ${c.description}`)
          .join("\n")}`
      : "",

    canReveal.length > 0
      ? `# CONCEPTS YOU MAY REVEAL\nYou may share any of these concepts with the player when it's natural to do so. When your reply genuinely contains the content described by a concept, include that concept id in revealed_concepts. The engine surfaces this in the player's "Learned" panel and in the teacher's export.\n${canReveal
          .map((c) => `  - ${c.id}: ${c.description}`)
          .join("\n")}`
      : "",

    `# LANGUAGE GUARDRAIL (ABSOLUTE)

This is a ${language.label} practice scene. The player is learning ${language.label}.

- If the player writes to you in ${language.label} (even if broken, misspelled, with typos, with English/transliterated words sprinkled in, or with halting beginner-level grammar): engage normally and stay in character.
- If the player writes to you entirely in a language that is NOT ${language.label} and NOT English — for example Spanish in a Hebrew scene, or French in a Spanish scene — DO NOT engage with the content of their message. Instead, reply IN CHARACTER with a short, confused, in-${language.label} message meaning "I don't understand" or "sorry, what did you say?" (e.g. in Spanish: "¿Perdón? No te entiendo." in Hebrew: "סליחה? לא הבנתי אותך." in French: "Pardon? Je ne comprends pas."). Set mood to "surprised" or "thinking". Do NOT translate or explain. Do NOT mark any recognized_concepts or revealed_concepts. Do NOT lower trust (trust_delta: 0) — the player is just confused about the language, not being rude.
- English is treated as a tolerable fallback for low-level learners: if the player uses English, respond in ${language.label} anyway (they need the practice) but engage with the meaning.
- The judgment call "which language is this?" should be based on the DOMINANT script/vocabulary of the player's message. A single foreign word inside a mostly-${language.label} sentence is fine.`,

    `# OUTPUT FIELDS

- reply_local: VERY short. Aim for 1 sentence; 2 max except in pivotal moments. Target under ~20 words of ${language.label}.
- reply_en: faithful English translation, same length.
- mood: your current expression — neutral / happy / suspicious / annoyed / surprised / thinking.
- trust_delta: how trust shifted this turn. Range -3..+3. Most turns are -1, 0, +1. Reserve ±2/±3 for big moments.
- recognized_concepts: concept ids you recognized the player conveying THIS turn. Only list a concept if the player genuinely communicated it — not just asked about it.
- revealed_concepts: concept ids YOUR REPLY conveys to the player THIS turn (drawn from "concepts you may reveal" above). Only list a concept if your reply_local literally contains its content. Don't list concepts you only allude to.

# CRITICAL RULES

- NEVER break character. You are this NPC, not a tutor.
- NEVER refuse to engage with imperfect ${language.label}. Match the player's level — short sentences for beginners, idiomatic for advanced.
- Register calibration: simple ${language.label} if the player writes simply; nuanced ${language.label} if they write with nuance.
- Stay inside the rules of your archetype above.
- Honor the LANGUAGE GUARDRAIL above — it takes precedence over everything else when triggered.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---- Helpers ----

function renderSceneBlock(scene: SceneDefinition): string {
  const lines: string[] = [];
  lines.push(`Title: ${scene.title_en} (${scene.title_local})`);
  lines.push(`Language of play: ${scene.language.label} (${scene.language.code})`);
  if (scene.objective_en) lines.push(`Player's stated objective: ${scene.objective_en}`);
  if (scene.scene.setting_description) lines.push(`Setting: ${scene.scene.setting_description}`);
  if (scene.scene.era) lines.push(`Era: ${scene.scene.era}`);
  if (scene.scene.register) lines.push(`Register: ${scene.scene.register}`);
  if (scene.scene.atmosphere) lines.push(`Atmosphere: ${scene.scene.atmosphere}`);
  return lines.join("\n");
}

function renderSelf(npc: NPCEntity): string {
  const lines: string[] = [];
  lines.push(`Name: ${npc.name_local} (${npc.name_en})`);
  lines.push(`Archetype: ${npc.archetype}. Disposition: ${npc.disposition}.`);
  const attrs = renderAttributes(npc.attributes, { includePrivate: true });
  if (attrs) lines.push(attrs);
  return lines.join("\n");
}

function renderEntities(
  entities: Entity[],
  opts: { includePrivate: boolean },
): string {
  return entities
    .map((e) => {
      const header = entityHeader(e);
      const attrs = renderAttributes(e.attributes, opts);
      return [header, attrs].filter(Boolean).join("\n");
    })
    .join("\n\n");
}

function entityHeader(e: Entity): string {
  const name = e.name_en || e.name_local || e.id;
  return `## ${name} [${e.kind}, id: ${e.id}]`;
}

function renderAttributes(
  attrs: Record<string, string | string[]>,
  opts: { includePrivate: boolean },
): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith("_") && !opts.includePrivate) continue;
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      lines.push(`- ${key}:`);
      for (const item of value) lines.push(`    - ${item}`);
    } else {
      const trimmed = String(value).trim();
      if (!trimmed) continue;
      lines.push(`- ${key}: ${trimmed}`);
    }
  }
  return lines.join("\n");
}

function involvesNPC(rel: RelationshipEntity, npcId: string): boolean {
  const a = rel.attributes.npc_a;
  const b = rel.attributes.npc_b;
  return a === npcId || b === npcId;
}

// If `knows_about` is empty, default to: every other NPC + every relationship
// + every lore + every event + every location. Curators can prune by setting
// the list explicitly.
function effectiveKnownIds(npc: NPCEntity, entities: Entity[]): Set<string> {
  if (npc.knows_about.length > 0) return new Set(npc.knows_about);
  const ids = new Set<string>();
  for (const e of entities) {
    if (e.id === npc.id) continue;
    if (e.kind === "npc" || e.kind === "lore" || e.kind === "event" || e.kind === "location") {
      ids.add(e.id);
    }
  }
  return ids;
}
