// Supabase-backed level store. Levels live as rows in the `levels` table:
//   id          text primary key
//   data        jsonb  (the full SceneDefinition)
//   updated_at  timestamptz
//
// On first boot, anything in SEEDS is inserted only if no row with that id
// already exists. That preserves curator edits to a seeded level across
// redeploys: once it's in the table, the seed never overwrites it.

import type {
  Entity,
  NPCEntity,
  SceneDefinition,
  SceneLanguage,
  Concept,
  Trigger,
} from "../src/types.js";
import { DEFAULT_LANGUAGE } from "../src/types.js";
import hebrewKeySeed from "../src/seedLevels/hello_world.json" with { type: "json" };
import frenchBakerySeed from "../src/seedLevels/bakery.json" with { type: "json" };
import italianIntroSeed from "../src/seedLevels/italian_intro.json" with { type: "json" };
import englishGameSeed from "../src/seedLevels/english_game.json" with { type: "json" };
import { getSupabase, isSupabaseConfigured } from "./supabase.js";

const TABLE = "levels";

// Scenes that ship with the app. Inserted on first boot if absent.
// Order chosen so the start screen lists them by difficulty: tutorial first,
// beginner next, advanced political scene third, courtyard reference fourth.
const SEEDS: SceneDefinition[] = [
  hebrewKeySeed as unknown as SceneDefinition,
  frenchBakerySeed as unknown as SceneDefinition,
  italianIntroSeed as unknown as SceneDefinition,
  englishGameSeed as unknown as SceneDefinition,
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
  const raw = (data ?? []).map((row) => row.data as unknown);
  const upgraded = raw.map((r) => upgradeLegacyScene(r)).filter(Boolean) as SceneDefinition[];
  const skipped = raw.length - upgraded.length;
  if (skipped > 0) {
    console.warn(`server: skipped ${skipped} non-v2 row(s) in levels table.`);
  }
  return upgraded;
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
  if (!data) return null;
  return upgradeLegacyScene(data.data);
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

// ---- legacy row upgrade ----
// Rows in Supabase may predate the language block and the _he → _local
// rename. We migrate on read so old data keeps working with the new engine
// without a destructive data migration. Returns null if the row isn't v2.

function upgradeLegacyScene(raw: unknown): SceneDefinition | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 2) return null;

  // Default language: Hebrew (every existing row predates the field).
  if (!r.language || typeof r.language !== "object") {
    r.language = { ...DEFAULT_LANGUAGE } as SceneLanguage;
  }

  // Top-level _he → _local
  renameKey(r, "title_he", "title_local");
  renameKey(r, "objective_he", "objective_local");

  // Entities
  if (Array.isArray(r.entities)) {
    for (const e of r.entities as Record<string, unknown>[]) {
      renameKey(e, "name_he", "name_local");
      // Mock responses on NPCs
      if (Array.isArray(e.mock_responses)) {
        for (const m of e.mock_responses as Record<string, unknown>[]) {
          renameKey(m, "reply_he", "reply_local");
        }
      }
      // Pre-opener rows: back-fill an empty opener_local so the row loads.
      // The engine skips the opener when it's empty (legacy behavior:
      // chat opens silently). The validator still enforces non-empty on
      // save, so re-saving the scene from the editor will prompt a fix.
      if (e.kind === "npc" && e.opener_local === undefined) {
        e.opener_local = "";
      }
    }
  }

  // Concepts
  if (Array.isArray(r.concepts)) {
    for (const c of r.concepts as Record<string, unknown>[]) {
      renameKey(c, "display_he", "display_local");
    }
  }

  // Triggers
  if (Array.isArray(r.triggers)) {
    for (const t of r.triggers as Record<string, unknown>[]) {
      renameKey(t, "description_he", "description_local");
    }
  }

  return r as unknown as SceneDefinition;
}

function renameKey(obj: Record<string, unknown>, from: string, to: string): void {
  if (from in obj && !(to in obj)) {
    obj[to] = obj[from];
  }
  if (from in obj) {
    delete obj[from];
  }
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

  // Language
  if (!scene.language || typeof scene.language !== "object") {
    throw new Error("scene.language required (code, name, label, direction)");
  }
  for (const k of ["code", "name", "label"] as const) {
    if (typeof scene.language[k] !== "string" || !scene.language[k]) {
      throw new Error(`scene.language.${k} must be a non-empty string`);
    }
  }
  if (scene.language.direction !== "ltr" && scene.language.direction !== "rtl") {
    throw new Error(`scene.language.direction must be "ltr" or "rtl"`);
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

  const conceptIds = new Set<string>(scene.concepts.map((c: Concept) => c.id));
  const npcIds = new Set<string>(
    scene.entities.filter((e: Entity) => e.kind === "npc").map((e: Entity) => e.id),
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
      const opener = (npc as unknown as { opener_local?: unknown }).opener_local;
      if (typeof opener !== "string" || !opener.trim()) {
        throw new Error(
          `NPC ${npc.id} missing opener_local (every NPC must greet the player on first contact)`,
        );
      }
      if (npc.opener_reveals) {
        const canReveal = new Set(npc.can_reveal ?? []);
        for (const cid of npc.opener_reveals) {
          if (!canReveal.has(cid)) {
            throw new Error(
              `NPC ${npc.id} opener_reveals ${cid} but ${cid} is not in ${npc.id}.can_reveal`,
            );
          }
        }
      }
    }
  }

  for (const t of scene.triggers as Trigger[]) {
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
