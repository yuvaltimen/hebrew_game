// Supabase-backed level store. Levels live as rows in the `levels` table:
//   id          text primary key
//   data        jsonb  (the full SceneDefinition)
//   updated_at  timestamptz
//
// On first boot, anything in SEEDS is inserted only if no row with that id
// already exists. That preserves curator edits to a seeded level across
// redeploys: once it's in the table, the seed never overwrites it.

import type { Entity, NPCEntity, SceneDefinition } from "../src/types.js";
import helloWorldSeed from "../src/seedLevels/hello_world.json" with { type: "json" };
import bakerySeed from "../src/seedLevels/bakery.json" with { type: "json" };
import shabbatDinnerSeed from "../src/seedLevels/shabbat_dinner.json" with { type: "json" };
import { getSupabase, isSupabaseConfigured } from "./supabase.js";

const TABLE = "levels";

// Scenes that ship with the app. Inserted on first boot if absent.
// Order chosen so the start screen lists them by difficulty: tutorial first,
// beginner next, advanced political scene third, courtyard reference fourth.
const SEEDS: SceneDefinition[] = [
  helloWorldSeed as unknown as SceneDefinition,
  bakerySeed as unknown as SceneDefinition,
  shabbatDinnerSeed as unknown as SceneDefinition,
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

export async function listLevels(): Promise<SceneDefinition[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data")
    .order("id", { ascending: true });
  if (error) throw new Error(`Supabase listLevels failed: ${error.message}`);
  // Filter out any pre-v2 rows that might be left over from before the
  // migration. They would crash the start screen otherwise. Curators should
  // delete or re-author them.
  const rows = (data ?? []).map((row) => row.data as SceneDefinition);
  const skipped = rows.filter((s) => s?.version !== 2);
  if (skipped.length > 0) {
    console.warn(
      `server: skipping ${skipped.length} non-v2 row(s) in levels table: ${skipped.map((s) => s?.id).join(", ")}`,
    );
  }
  return rows.filter((s) => s?.version === 2);
}

export async function getLevel(id: string): Promise<SceneDefinition | null> {
  if (!isValidId(id)) throw new Error(`invalid level id: ${id}`);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from(TABLE)
    .select("data")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Supabase getLevel failed: ${error.message}`);
  return data ? (data.data as SceneDefinition) : null;
}

export async function saveLevel(level: SceneDefinition): Promise<void> {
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

function validate(scene: SceneDefinition): void {
  if (!scene || typeof scene !== "object") throw new Error("scene must be an object");
  if (!scene.id || typeof scene.id !== "string") throw new Error("scene.id required");
  if (!isValidId(scene.id)) {
    throw new Error("scene.id must be lowercase alphanumeric, _ or -");
  }
  if (scene.version !== 2) {
    throw new Error("scene.version must be 2");
  }
  if (!Array.isArray(scene.tiles) || scene.tiles.length === 0) {
    throw new Error("scene.tiles must be a non-empty 2D array");
  }
  const w = scene.tiles[0].length;
  for (const row of scene.tiles) {
    if (!Array.isArray(row) || row.length !== w) {
      throw new Error("scene.tiles rows must all be the same width");
    }
  }
  if (!scene.spawn || typeof scene.spawn.x !== "number" || typeof scene.spawn.y !== "number") {
    throw new Error("scene.spawn{x,y} required");
  }
  if (!scene.scene) throw new Error("scene.scene required");
  if (!Array.isArray(scene.entities)) throw new Error("scene.entities must be an array");
  if (!Array.isArray(scene.concepts)) throw new Error("scene.concepts must be an array");
  if (!Array.isArray(scene.triggers)) throw new Error("scene.triggers must be an array");

  const ids = new Set<string>();
  for (const e of scene.entities) {
    if (!e.id || !isValidId(e.id)) throw new Error(`entity has invalid id: ${e.id}`);
    if (ids.has(e.id)) throw new Error(`duplicate entity id: ${e.id}`);
    ids.add(e.id);
    if (!e.attributes || typeof e.attributes !== "object") {
      throw new Error(`entity ${e.id} missing attributes`);
    }
  }

  const conceptIds = new Set(scene.concepts.map((c) => c.id));
  const npcIds = new Set(
    scene.entities.filter((e: Entity) => e.kind === "npc").map((e) => e.id),
  );

  for (const e of scene.entities) {
    if (e.kind === "npc") {
      const npc = e as NPCEntity;
      for (const cid of npc.watching_for) {
        if (!conceptIds.has(cid)) {
          throw new Error(`NPC ${npc.id} watches unknown concept ${cid}`);
        }
      }
      for (const cid of npc.can_reveal ?? []) {
        if (!conceptIds.has(cid)) {
          throw new Error(`NPC ${npc.id} can_reveal unknown concept ${cid}`);
        }
      }
      for (const oid of npc.knows_about) {
        if (!ids.has(oid)) {
          throw new Error(`NPC ${npc.id} knows_about unknown entity ${oid}`);
        }
      }
    }
  }

  for (const t of scene.triggers) {
    if (!t.id || !isValidId(t.id)) throw new Error(`trigger has invalid id: ${t.id}`);
    if (!t.condition) throw new Error(`trigger ${t.id} missing condition`);
    if (
      t.condition.kind === "concept_recognized" ||
      t.condition.kind === "concept_revealed"
    ) {
      if (!npcIds.has(t.condition.npc)) {
        throw new Error(`trigger ${t.id} references unknown npc ${t.condition.npc}`);
      }
      if (!conceptIds.has(t.condition.concept)) {
        throw new Error(`trigger ${t.id} references unknown concept ${t.condition.concept}`);
      }
    }
  }
}
