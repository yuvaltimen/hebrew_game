// Supabase-backed level store. Levels live as rows in the `levels` table:
//   id          text primary key
//   data        jsonb  (the full LevelDefinition)
//   updated_at  timestamptz
//
// On first boot, anything in SEEDS is inserted only if no row with that id
// already exists. That preserves curator edits to a seeded level across
// redeploys: once it's in the table, the seed never overwrites it.

import type { LevelDefinition } from "../src/types.js";
import { COURTYARD_SEED } from "../src/seedLevels/courtyard.js";
import basketballSeed from "../src/seedLevels/basketball_seed.json" with { type: "json" };
import { getSupabase, isSupabaseConfigured } from "./supabase.js";

const TABLE = "levels";

// Levels that ship with the app. Inserted on first boot if absent.
const SEEDS: LevelDefinition[] = [
  basketballSeed as LevelDefinition,
  COURTYARD_SEED,
];

export async function seedIfMissing(): Promise<void> {
  if (!isSupabaseConfigured()) {
    console.warn(
      "server: Supabase is not configured — skipping seed. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to enable level persistence.",
    );
    return;
  }
  const supabase = getSupabase();
  for (const level of SEEDS) {
    const { data: existing, error: selectErr } = await supabase
      .from(TABLE)
      .select("id")
      .eq("id", level.id)
      .maybeSingle();
    if (selectErr) {
      console.warn(`server: failed to check seed ${level.id}: ${selectErr.message}`);
      continue;
    }
    if (existing) continue;
    const { error: insertErr } = await supabase
      .from(TABLE)
      .insert({ id: level.id, data: level });
    if (insertErr) {
      console.warn(`server: failed to insert seed ${level.id}: ${insertErr.message}`);
    } else {
      console.log(`server: seeded ${level.id}`);
    }
  }
}

export async function listLevels(): Promise<LevelDefinition[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data")
    .order("id", { ascending: true });
  if (error) throw new Error(`Supabase listLevels failed: ${error.message}`);
  return (data ?? []).map((row) => row.data as LevelDefinition);
}

export async function getLevel(id: string): Promise<LevelDefinition | null> {
  if (!isValidId(id)) throw new Error(`invalid level id: ${id}`);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Supabase getLevel failed: ${error.message}`);
  return data ? (data.data as LevelDefinition) : null;
}

export async function saveLevel(level: LevelDefinition): Promise<void> {
  validate(level);
  const supabase = getSupabase();
  const { error } = await supabase
    .from(TABLE)
    .upsert({
      id: level.id,
      data: level,
      updated_at: new Date().toISOString(),
    });
  if (error) throw new Error(`Supabase saveLevel failed: ${error.message}`);
}

export async function deleteLevel(id: string): Promise<void> {
  if (!isValidId(id)) throw new Error(`invalid level id: ${id}`);
  const supabase = getSupabase();
  const { error } = await supabase.from(TABLE).delete().eq("id", id);
  if (error) throw new Error(`Supabase deleteLevel failed: ${error.message}`);
}

// ---- validation ----

function isValidId(id: string): boolean {
  return /^[a-z0-9_-]+$/i.test(id);
}

function validate(level: LevelDefinition): void {
  if (!level || typeof level !== "object") throw new Error("level must be an object");
  if (!level.id || typeof level.id !== "string") throw new Error("level.id required");
  if (!isValidId(level.id)) {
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
