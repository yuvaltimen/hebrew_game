import type { SceneDefinition, TileType } from "../types";

const LEGEND: Record<string, TileType> = {
  ".": "stone",
  ",": "grass",
  W: "wall",
  "~": "water",
};

const MAP = [
  "WWWWWWWWWWWWWWWWWWWW",
  "W..,,,........,,,..W",
  "W..,,,........,,,..W",
  "W..................W",
  "W........~~........W",
  "W........~~........W",
  "W..................W",
  "W..................W",
  "W..,,,........,,,..W",
  "W..,,,........,,,..W",
  "W..................W",
  "WWWWWWWWWWWWWWWWWWWW",
];

const tiles: TileType[][] = MAP.map((row) =>
  row.split("").map((c) => LEGEND[c] ?? "stone"),
);

// Built-in v2 reference scene. Demonstrates: NPCs with archetype scaffolding
// + curator-defined attributes, a relationship entity, an event, lore, an
// object placed on the map, concepts, and a trigger that ends the scene.
//
// Server inserts this into Supabase's `levels` table on first boot if absent.
export const COURTYARD_SEED: SceneDefinition = {
  id: "courtyard",
  version: 2,

  title_he: "החצר",
  title_en: "The Courtyard",
  objective_he: "העבר את הסוד של יעל לנורית.",
  objective_en: "Deliver Yael's secret to Nurit.",
  success_criteria: [
    "The student gets Yael to share the location of the red key.",
    "The student conveys the location to Nurit.",
    "Nurit acknowledges the message.",
  ],

  scene: {
    setting_description:
      "A small stone courtyard in an old Jerusalem neighborhood. Worn flagstones, two patches of grass, and a small fountain in the middle. Quiet weekday afternoon — three women are here for their own reasons.",
    era: "Present day. Mid-afternoon.",
    register:
      "Modern Hebrew, conversational. Older speakers may use a few formal words. Slang acceptable but not heavy.",
    atmosphere:
      "Calm, slightly hot. The kind of place where people lower their voices instinctively.",
  },

  tiles,
  spawn: { x: 10, y: 10 },

  entities: [
    // ---- NPCs ----
    {
      kind: "npc",
      id: "yael",
      name_he: "יעל",
      name_en: "Yael",
      position: { x: 4, y: 2 },
      theme: { primary: "#c44545", accent: "#3a1e1e", skin: "#e8c39e" },
      archetype: "secret_holder",
      disposition: "reserved",
      initial_mood: "neutral",
      initial_trust: 0,
      knows_about: ["nurit", "tamar", "yael_nurit_friendship", "red_key", "courtyard_lore"],
      watching_for: [],
      attributes: {
        personality:
          "Quiet, observant, dry sense of humor when she finally relaxes. Doesn't waste words.",
        appearance: "Mid-thirties, short dark hair, reading on a bench in the shade.",
        current_state:
          "Reading a book she isn't really reading. Worried about Nurit and waiting for her to come find her, though Nurit doesn't know that.",
        goals: "Get a message to Nurit safely. Doesn't trust just anyone to carry it.",
        _secret_message:
          "The red key is under the flowerpot. It's the key to her grandmother's house, which she's leaving for Nurit.",
        _why_she_won_t_just_say:
          "She doesn't want it written down or overheard, and her relationship with Nurit is full of unspoken history.",
      },
    },
    {
      kind: "npc",
      id: "nurit",
      name_he: "נורית",
      name_en: "Nurit",
      position: { x: 15, y: 9 },
      theme: { primary: "#3a6b9c", accent: "#1f2d3d", skin: "#e8c39e" },
      archetype: "secret_recipient",
      disposition: "reserved",
      initial_mood: "thinking",
      initial_trust: 0,
      knows_about: ["yael", "tamar", "yael_nurit_friendship", "courtyard_lore"],
      watching_for: ["yaels_secret"],
      attributes: {
        personality: "Polite, careful, slow to warm. Prefers small talk before substance.",
        appearance: "Late twenties, pulled-back hair, a coffee cup she's been nursing.",
        current_state:
          "Sitting at a small table. Senses Yael wants to tell her something but won't ask directly.",
      },
    },
    {
      kind: "npc",
      id: "tamar",
      name_he: "תמר",
      name_en: "Tamar",
      position: { x: 4, y: 9 },
      theme: { primary: "#5e8a3a", accent: "#2d3d1e", skin: "#e8c39e" },
      archetype: "helper",
      disposition: "warm",
      initial_mood: "happy",
      initial_trust: 2,
      knows_about: ["yael", "nurit", "yael_nurit_friendship", "courtyard_lore"],
      watching_for: [],
      attributes: {
        personality:
          "Outgoing fruit-seller. Knows everyone in the courtyard. Happy to gossip without being malicious.",
        appearance: "Wide smile, apron with stains, calls everyone חמוד.",
        current_state:
          "Selling apricots and oranges from a small stand. Always available for a chat.",
        what_she_knows:
          "Yael and Nurit grew up together but don't talk often anymore. Tamar is Nurit's cousin and is fond of both of them.",
      },
    },

    // ---- Object on the map (visible, can be picked up) ----
    {
      kind: "object",
      id: "red_key",
      name_he: "מפתח אדום",
      name_en: "Red key",
      initial_location: { kind: "tile", pos: { x: 11, y: 2 } },
      visible_to_player: true,
      attributes: {
        appearance: "A small red-painted iron key, sitting half-hidden under a clay flowerpot.",
        significance: "Opens Yael's grandmother's house. Yael wants Nurit to have it.",
      },
    },

    // ---- Relationship ----
    {
      kind: "relationship",
      id: "yael_nurit_friendship",
      attributes: {
        npc_a: "yael",
        npc_b: "nurit",
        type: "old friends, slightly distant",
        history:
          "Childhood neighbors. Drifted apart in their twenties when Yael moved away for a few years. Not estranged — just out of practice.",
        current_temperature:
          "Mutual fondness, mutual reserve. Neither will reach out first without a reason.",
      },
    },

    // ---- Event (recent past, shapes the scene) ----
    {
      kind: "event",
      id: "grandmothers_passing",
      attributes: {
        when: "Two months ago.",
        who_was_involved: "Yael's grandmother passed away. She was also dear to Nurit.",
        consequence:
          "Yael inherited the grandmother's house. Yael wants to give Nurit something tangible from it — a key, an heirloom, a memory.",
      },
    },

    // ---- Lore (always in every NPC's prompt) ----
    {
      kind: "lore",
      id: "courtyard_lore",
      attributes: {
        description:
          "This courtyard has been a meeting place for three generations of the same neighborhood. The fountain in the middle was added in the 1970s. Older residents come for shade, quiet, and each other.",
      },
    },
  ],

  concepts: [
    {
      id: "yaels_secret",
      description:
        "The player has conveyed to Nurit that the red key is under the flowerpot (or has otherwise communicated where to find it). Accept paraphrases, broken Hebrew, or English mentions of the key being under the flowerpot.",
    },
  ],

  triggers: [
    {
      id: "secret_delivered",
      description: "Nurit acknowledges receiving the location of the red key.",
      condition: { kind: "concept_recognized", npc: "nurit", concept: "yaels_secret" },
      on_fire: ["bookmark", "end_scene"],
    },
  ],
};
