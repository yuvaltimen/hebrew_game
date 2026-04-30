import type { LevelDefinition } from "../types";
import { COURTYARD } from "./courtyard";

// Levels are keyed by ID. The future Level Designer will add to this map
// (or write to a backing store consumed here).
export const LEVELS: Record<string, LevelDefinition> = {
  [COURTYARD.id]: COURTYARD,
};

export function getLevel(id: string): LevelDefinition {
  const level = LEVELS[id];
  if (!level) throw new Error(`Unknown level: ${id}`);
  return level;
}
