import type { LevelDefinition, TileType } from "../types";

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

// The seed of the built-in level. Server copies this into level_definitions/courtyard.json
// on first boot if the file doesn't exist. Edits in the editor go to the JSON file —
// this TS seed isn't read after that.
export const COURTYARD_SEED: LevelDefinition = {
  id: "courtyard",
  title_he: "החצר",
  title_en: "The Courtyard",
  objective_he: "העבר את הסוד של יעל לנורית",
  objective_en: "Deliver Yael's secret to Nurit",

  tiles,
  spawn: { x: 10, y: 10 },

  facts: [
    {
      id: "secret_message",
      label_he: "הסוד של יעל",
      label_en: "Yael's secret",
      content_he: "המפתח האדום נמצא מתחת לעציץ",
      content_en: "The red key is under the flowerpot",
    },
    {
      id: "tamar_is_nurit_cousin",
      label_he: "תמר היא בת דודה של נורית",
      label_en: "Tamar is Nurit's cousin",
      content_he: "תמר היא בת הדודה של נורית",
      content_en: "Tamar is Nurit's cousin",
    },
  ],

  npcs: [
    {
      id: "yael",
      name_he: "יעל",
      name_en: "Yael",
      position: { x: 4, y: 2 },
      theme: { primary: "#c44545", accent: "#3a1e1e", skin: "#e8c39e" },
      archetype: "secret_holder",
      disposition: "reserved",
      flavor:
        "Sitting on a bench reading. Has a particular fondness for Nurit. Dry sense of humor when she does open up.",
      initialTrust: 0,
      knows: ["secret_message", "tamar_is_nurit_cousin"],
      expects: [],
      initialMood: "neutral",
    },
    {
      id: "nurit",
      name_he: "נורית",
      name_en: "Nurit",
      position: { x: 15, y: 9 },
      theme: { primary: "#3a6b9c", accent: "#1f2d3d", skin: "#e8c39e" },
      archetype: "secret_recipient",
      disposition: "reserved",
      flavor:
        "Drinking coffee at a small table. Knows something is coming from Yael but doesn't know what.",
      initialTrust: 0,
      knows: [],
      expects: ["secret_message"],
      initialMood: "neutral",
    },
    {
      id: "tamar",
      name_he: "תמר",
      name_en: "Tamar",
      position: { x: 4, y: 9 },
      theme: { primary: "#5e8a3a", accent: "#2d3d1e", skin: "#e8c39e" },
      archetype: "helper",
      disposition: "warm",
      flavor:
        "Selling fruit in the courtyard. Nurit's cousin — happy to share that fact when asked about Nurit.",
      initialTrust: 2,
      knows: ["tamar_is_nurit_cousin"],
      expects: [],
      initialMood: "happy",
    },
  ],

  grading: {
    type: "fact_delivered",
    npcId: "nurit",
    factId: "secret_message",
  },
};
