// File-backed level store. Levels live in level_definitions/<id>.json.
// On first boot, the seed level (courtyard) is written to disk if missing.

import { readdir, readFile, writeFile, unlink, mkdir, access } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { LevelDefinition } from "../src/types.js";
import { COURTYARD_SEED } from "../src/seedLevels/courtyard.js";
import basketballSeed from "../src/seedLevels/basketball_seed.json" with { type: "json" };

const __dirname = dirname(fileURLToPath(import.meta.url));
const LEVELS_DIR = join(__dirname, "..", "level_definitions");

// Levels that ship with the app. These get seeded if the JSON file is missing.
const SEEDS: LevelDefinition[] = [basketballSeed as LevelDefinition, COURTYARD_SEED];

async function ensureDir(): Promise<void> {
  try {
    await access(LEVELS_DIR);
  } catch {
    await mkdir(LEVELS_DIR, { recursive: true });
  }
}

export async function seedIfMissing(): Promise<void> {
  await ensureDir();
  for (const level of SEEDS) {
    const path = pathFor(level.id);
    try {
      await access(path);
    } catch {
      await writeFile(path, JSON.stringify(level, null, 2), "utf-8");
      console.log(`server: seeded ${level.id}.json`);
    }
  }
}

function pathFor(id: string): string {
  if (!/^[a-z0-9_-]+$/i.test(id)) {
    throw new Error(`invalid level id: ${id}`);
  }
  return join(LEVELS_DIR, `${id}.json`);
}

export async function listLevelIds(): Promise<string[]> {
  await ensureDir();
  const entries = await readdir(LEVELS_DIR);
  return entries
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
}

export async function listLevels(): Promise<LevelDefinition[]> {
  const ids = await listLevelIds();
  const levels: LevelDefinition[] = [];
  for (const id of ids) {
    try {
      const level = await getLevel(id);
      if (level) levels.push(level);
    } catch (err) {
      console.warn(`server: failed to load level ${id}:`, err);
    }
  }
  return levels;
}

export async function getLevel(id: string): Promise<LevelDefinition | null> {
  try {
    const text = await readFile(pathFor(id), "utf-8");
    return JSON.parse(text) as LevelDefinition;
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === "ENOENT") return null;
    throw err;
  }
}

export async function saveLevel(level: LevelDefinition): Promise<void> {
  validate(level);
  await ensureDir();
  await writeFile(pathFor(level.id), JSON.stringify(level, null, 2), "utf-8");
}

export async function deleteLevel(id: string): Promise<void> {
  try {
    await unlink(pathFor(id));
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code !== "ENOENT") throw err;
  }
}

// ---- validation ----

function validate(level: LevelDefinition): void {
  if (!level || typeof level !== "object") throw new Error("level must be an object");
  if (!level.id || typeof level.id !== "string") throw new Error("level.id required");
  if (!/^[a-z0-9_-]+$/.test(level.id)) {
    throw new Error("level.id must be lowercase alphanumeric, _ or -");
  }
  if (!Array.isArray(level.tiles) || level.tiles.length === 0) {
    throw new Error("level.tiles must be a non-empty 2D array");
  }
  const w = level.tiles[0].length;
  for (const row of level.tiles) {
    if (!Array.isArray(row) || row.length !== w) {
      throw new Error("level.tiles rows must all be the same width");
    }
  }
  if (!level.spawn || typeof level.spawn.x !== "number" || typeof level.spawn.y !== "number") {
    throw new Error("level.spawn{x,y} required");
  }
  if (!Array.isArray(level.npcs)) throw new Error("level.npcs must be an array");
  if (!Array.isArray(level.facts)) throw new Error("level.facts must be an array");
  if (!level.grading) throw new Error("level.grading required");

  const factIds = new Set(level.facts.map((f) => f.id));
  for (const npc of level.npcs) {
    for (const id of npc.knows) {
      if (!factIds.has(id)) {
        throw new Error(`NPC ${npc.id} knows unknown fact ${id}`);
      }
    }
    for (const id of npc.expects) {
      if (!factIds.has(id)) {
        throw new Error(`NPC ${npc.id} expects unknown fact ${id}`);
      }
    }
  }

  if (level.grading.type === "fact_delivered") {
    const g = level.grading;
    if (!factIds.has(g.factId)) {
      throw new Error(`grading targets unknown fact ${g.factId}`);
    }
    if (!level.npcs.some((n) => n.id === g.npcId)) {
      throw new Error(`grading targets unknown NPC ${g.npcId}`);
    }
  }
}
