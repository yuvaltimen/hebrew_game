// Client-side scene validation. Mirrors (and extends) the server's
// validate() so the editor / import flow can give detailed feedback before a
// round-trip. Returns a list of human-readable errors; an empty list means
// the scene is valid.
//
// The server still validates on save as defense-in-depth — never trust the
// client. But surfacing the same errors client-side is a much better UX than
// "create failed: 400 invalid level.spawn.x".

import {
  isBlockingTile,
  TILE_TYPES,
  type Entity,
  type NPCEntity,
  type ObjectEntity,
  type SceneDefinition,
  type TileType,
  type Trigger,
} from "../types";

const VALID_ID = /^[a-z0-9_-]+$/i;
const VALID_TILES: TileType[] = TILE_TYPES;
const VALID_ARCHETYPES = ["secret_holder", "secret_recipient", "helper", "bystander"];
const VALID_DISPOSITIONS = ["warm", "reserved", "suspicious", "jovial"];
const VALID_MOODS = ["neutral", "happy", "suspicious", "annoyed", "surprised", "thinking"];
const VALID_DIFFICULTIES = ["beginner", "intermediate", "advanced"];
const VALID_DIRECTIONS = ["ltr", "rtl"];
const VALID_ENTITY_KINDS = ["npc", "object", "location", "relationship", "event", "lore"];
const VALID_CONDITION_KINDS = [
  "concept_recognized",
  "concept_revealed",
  "object_picked_up",
  "object_given",
  "npc_met",
];
const VALID_TRIGGER_EFFECTS = ["bookmark", "end_scene"];

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateScene(scene: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!scene || typeof scene !== "object" || Array.isArray(scene)) {
    return { valid: false, errors: ["Scene must be a JSON object."], warnings };
  }
  const s = scene as Partial<SceneDefinition> & Record<string, unknown>;

  // ---- top-level fields ----
  if (typeof s.id !== "string" || !s.id) {
    errors.push("Missing or invalid `id`.");
  } else if (!VALID_ID.test(s.id)) {
    errors.push(`\`id\` must be lowercase alphanumeric with _ or - (got "${s.id}").`);
  }

  if (s.version !== 2) {
    errors.push(`\`version\` must be the number 2 (got ${JSON.stringify(s.version)}).`);
  }

  if (s.difficulty !== undefined && !VALID_DIFFICULTIES.includes(s.difficulty as string)) {
    errors.push(
      `\`difficulty\` must be one of: ${VALID_DIFFICULTIES.join(", ")} (got "${s.difficulty}").`,
    );
  }

  // ---- language ----
  if (!s.language || typeof s.language !== "object" || Array.isArray(s.language)) {
    errors.push("Missing `language` object (with code, name, label, direction).");
  } else {
    const lang = s.language as unknown as Record<string, unknown>;
    for (const k of ["code", "name", "label"] as const) {
      if (typeof lang[k] !== "string" || !(lang[k] as string).trim()) {
        errors.push(`\`language.${k}\` must be a non-empty string.`);
      }
    }
    if (typeof lang.direction !== "string" || !VALID_DIRECTIONS.includes(lang.direction)) {
      errors.push(
        `\`language.direction\` must be one of: ${VALID_DIRECTIONS.join(", ")} (got "${lang.direction}").`,
      );
    }
  }

  for (const k of ["title_local", "title_en", "objective_local", "objective_en"] as const) {
    if (typeof s[k] !== "string") errors.push(`Missing or non-string \`${k}\`.`);
  }

  if (!Array.isArray(s.success_criteria)) {
    errors.push("`success_criteria` must be an array of strings.");
  }

  if (!s.scene || typeof s.scene !== "object") {
    errors.push("Missing `scene` object (with setting_description, era, register, atmosphere).");
  }

  // ---- tiles ----
  let w = 0;
  let h = 0;
  if (!Array.isArray(s.tiles) || s.tiles.length === 0) {
    errors.push("`tiles` must be a non-empty 2D array.");
  } else {
    h = s.tiles.length;
    const first = s.tiles[0];
    w = Array.isArray(first) ? first.length : 0;
    if (w === 0) {
      errors.push("`tiles[0]` must be a non-empty row.");
    } else {
      for (let y = 0; y < h; y++) {
        const row = s.tiles[y];
        if (!Array.isArray(row)) {
          errors.push(`tiles[${y}] is not an array.`);
          continue;
        }
        if (row.length !== w) {
          errors.push(`tiles[${y}] has length ${row.length}, expected ${w} (rows must be uniform).`);
        }
        for (let x = 0; x < row.length; x++) {
          if (!VALID_TILES.includes(row[x] as TileType)) {
            errors.push(
              `tiles[${y}][${x}] is "${row[x]}", expected one of: ${VALID_TILES.join(", ")}.`,
            );
          }
        }
      }
    }
  }

  // ---- spawn ----
  if (!s.spawn || typeof s.spawn !== "object") {
    errors.push("Missing `spawn` object.");
  } else {
    const sp = s.spawn as { x: unknown; y: unknown };
    if (typeof sp.x !== "number" || typeof sp.y !== "number") {
      errors.push("`spawn.x` and `spawn.y` must be numbers.");
    } else if (w > 0 && h > 0) {
      if (sp.x < 0 || sp.x >= w || sp.y < 0 || sp.y >= h) {
        errors.push(`spawn (${sp.x},${sp.y}) is outside the ${w}×${h} map.`);
      } else {
        const tile = (s.tiles as TileType[][])[sp.y]?.[sp.x];
        if (tile && isBlockingTile(tile)) {
          errors.push(`spawn at (${sp.x},${sp.y}) is on a ${tile} tile — the player would be stuck.`);
        }
      }
    }
  }

  // ---- entities ----
  if (!Array.isArray(s.entities)) {
    errors.push("`entities` must be an array.");
    return { valid: errors.length === 0, errors, warnings };
  }

  const entityIds = new Set<string>();
  const npcIds = new Set<string>();
  const objectIds = new Set<string>();

  for (const e of s.entities) {
    if (!e || typeof e !== "object") {
      errors.push("`entities` contains a non-object item.");
      continue;
    }
    const ent = e as Partial<Entity> & Record<string, unknown>;
    if (typeof ent.id !== "string" || !ent.id || !VALID_ID.test(ent.id)) {
      errors.push(`Entity has invalid \`id\`: ${JSON.stringify(ent.id)}.`);
      continue;
    }
    if (entityIds.has(ent.id)) {
      errors.push(`Duplicate entity id: \`${ent.id}\`.`);
    }
    entityIds.add(ent.id);

    if (!ent.kind || !VALID_ENTITY_KINDS.includes(ent.kind as string)) {
      errors.push(
        `Entity ${ent.id} has invalid \`kind\`: "${ent.kind}". Must be one of: ${VALID_ENTITY_KINDS.join(", ")}.`,
      );
      continue;
    }

    if (!ent.attributes || typeof ent.attributes !== "object" || Array.isArray(ent.attributes)) {
      errors.push(`Entity ${ent.id} must have an \`attributes\` object (may be empty {}).`);
    }

    if (ent.kind === "npc") {
      validateNPC(ent as NPCEntity, w, h, s.tiles as TileType[][] | undefined, errors);
      npcIds.add(ent.id);
    } else if (ent.kind === "object") {
      validateObject(ent as ObjectEntity, w, h, s.tiles as TileType[][] | undefined, errors);
      objectIds.add(ent.id);
    }
  }

  const langName =
    (s.language && typeof s.language === "object" && (s.language as { name?: string }).name) ||
    "target-language";

  // ---- concepts ----
  const conceptIds = new Set<string>();
  if (!Array.isArray(s.concepts)) {
    errors.push("`concepts` must be an array.");
  } else {
    for (const c of s.concepts) {
      if (!c || typeof c !== "object") {
        errors.push("`concepts` contains a non-object item.");
        continue;
      }
      const con = c as { id?: unknown; description?: unknown; display_local?: unknown };
      if (typeof con.id !== "string" || !con.id || !VALID_ID.test(con.id)) {
        errors.push(`Concept has invalid \`id\`: ${JSON.stringify(con.id)}.`);
        continue;
      }
      if (conceptIds.has(con.id)) {
        errors.push(`Duplicate concept id: \`${con.id}\`.`);
      }
      conceptIds.add(con.id);
      if (typeof con.description !== "string" || !con.description.trim()) {
        errors.push(`Concept ${con.id} is missing a description.`);
      }
      // display_local is optional but strongly recommended — without it, the
      // student sees the English description in their progress panel.
      if (con.display_local !== undefined && typeof con.display_local !== "string") {
        errors.push(`Concept ${con.id}: display_local must be a string.`);
      }
      if (
        typeof con.display_local !== "string" ||
        !(con.display_local as string).trim()
      ) {
        warnings.push(
          `Concept ${con.id} has no display_local. Students will see the English description in their progress panel; add a short ${langName} rendition (e.g. the actual content the player learned/conveyed).`,
        );
      }
    }
  }

  // ---- cross-references on NPCs (now that we know all ids) ----
  for (const e of s.entities) {
    if (!e || (e as Entity).kind !== "npc") continue;
    const npc = e as NPCEntity;
    if (Array.isArray(npc.watching_for)) {
      for (const cid of npc.watching_for) {
        if (!conceptIds.has(cid)) {
          errors.push(`NPC ${npc.id} watches unknown concept: \`${cid}\`.`);
        }
      }
    }
    if (npc.can_reveal !== undefined) {
      if (!Array.isArray(npc.can_reveal)) {
        errors.push(`NPC ${npc.id} \`can_reveal\` must be an array.`);
      } else {
        for (const cid of npc.can_reveal) {
          if (!conceptIds.has(cid)) {
            errors.push(`NPC ${npc.id} can_reveal unknown concept: \`${cid}\`.`);
          }
        }
      }
    }
    if (Array.isArray(npc.knows_about)) {
      for (const eid of npc.knows_about) {
        if (!entityIds.has(eid)) {
          errors.push(`NPC ${npc.id} knows_about unknown entity: \`${eid}\`.`);
        }
      }
    }
    // Relationships: if this NPC's relationship attribute references unknown ids,
    // call it out (relationship entities reference npcs by attribute, not field).
  }

  // Object initial_location.held_by must reference a real entity.
  for (const e of s.entities) {
    if (!e || (e as Entity).kind !== "object") continue;
    const obj = e as ObjectEntity;
    if (obj.initial_location?.kind === "held_by") {
      const target = obj.initial_location.entity_id;
      if (!entityIds.has(target)) {
        errors.push(
          `Object ${obj.id} starts held_by unknown entity \`${target}\`.`,
        );
      }
    }
  }

  // ---- triggers ----
  if (!Array.isArray(s.triggers)) {
    errors.push("`triggers` must be an array.");
  } else {
    const triggerIds = new Set<string>();
    let hasEndScene = false;

    for (const t of s.triggers) {
      if (!t || typeof t !== "object") {
        errors.push("`triggers` contains a non-object item.");
        continue;
      }
      const tt = t as Partial<Trigger> & Record<string, unknown>;
      if (typeof tt.id !== "string" || !tt.id || !VALID_ID.test(tt.id)) {
        errors.push(`Trigger has invalid \`id\`: ${JSON.stringify(tt.id)}.`);
        continue;
      }
      if (triggerIds.has(tt.id)) {
        errors.push(`Duplicate trigger id: \`${tt.id}\`.`);
      }
      triggerIds.add(tt.id);

      if (tt.description_local !== undefined && typeof tt.description_local !== "string") {
        errors.push(`Trigger ${tt.id}: description_local must be a string.`);
      }
      if (
        typeof tt.description_local !== "string" ||
        !(tt.description_local as string).trim()
      ) {
        warnings.push(
          `Trigger ${tt.id} has no description_local. Students will see the English description in their bookmarks panel; add a short ${langName} rendition.`,
        );
      }

      if (!Array.isArray(tt.on_fire) || tt.on_fire.length === 0) {
        errors.push(`Trigger ${tt.id} must have a non-empty \`on_fire\` array.`);
      } else {
        for (const eff of tt.on_fire) {
          if (!VALID_TRIGGER_EFFECTS.includes(eff as string)) {
            errors.push(
              `Trigger ${tt.id} has invalid effect "${eff}". Must be one of: ${VALID_TRIGGER_EFFECTS.join(", ")}.`,
            );
          }
        }
        if (tt.on_fire.includes("end_scene")) hasEndScene = true;
      }

      if (!tt.condition || typeof tt.condition !== "object") {
        errors.push(`Trigger ${tt.id} missing \`condition\`.`);
        continue;
      }

      const cond = tt.condition as Trigger["condition"];
      if (!VALID_CONDITION_KINDS.includes(cond.kind)) {
        errors.push(`Trigger ${tt.id} has unknown condition.kind: "${(cond as { kind: string }).kind}".`);
        continue;
      }

      switch (cond.kind) {
        case "concept_recognized": {
          if (!npcIds.has(cond.npc)) {
            errors.push(`Trigger ${tt.id} references unknown NPC: \`${cond.npc}\`.`);
          }
          if (!conceptIds.has(cond.concept)) {
            errors.push(`Trigger ${tt.id} references unknown concept: \`${cond.concept}\`.`);
          }
          // Pedagogical sanity check: the NPC needs to be watching for this concept.
          const npc = (s.entities as Entity[]).find((x) => x.id === cond.npc);
          if (npc && npc.kind === "npc") {
            const watching = (npc as NPCEntity).watching_for ?? [];
            if (!watching.includes(cond.concept)) {
              errors.push(
                `Trigger ${tt.id} watches concept \`${cond.concept}\` on NPC \`${cond.npc}\`, but ${cond.npc}.watching_for does not include it. The trigger will never fire — add \`${cond.concept}\` to ${cond.npc}.watching_for.`,
              );
            }
          }
          break;
        }
        case "concept_revealed": {
          if (!npcIds.has(cond.npc)) {
            errors.push(`Trigger ${tt.id} references unknown NPC: \`${cond.npc}\`.`);
          }
          if (!conceptIds.has(cond.concept)) {
            errors.push(`Trigger ${tt.id} references unknown concept: \`${cond.concept}\`.`);
          }
          const npc = (s.entities as Entity[]).find((x) => x.id === cond.npc);
          if (npc && npc.kind === "npc") {
            const canReveal = (npc as NPCEntity).can_reveal ?? [];
            if (!canReveal.includes(cond.concept)) {
              errors.push(
                `Trigger ${tt.id} fires when NPC \`${cond.npc}\` reveals \`${cond.concept}\`, but ${cond.npc}.can_reveal does not include it. The trigger will never fire — add \`${cond.concept}\` to ${cond.npc}.can_reveal.`,
              );
            }
          }
          break;
        }
        case "object_picked_up": {
          if (!objectIds.has(cond.object)) {
            errors.push(`Trigger ${tt.id} references unknown object: \`${cond.object}\`.`);
          }
          break;
        }
        case "object_given": {
          if (!objectIds.has(cond.object)) {
            errors.push(`Trigger ${tt.id} references unknown object: \`${cond.object}\`.`);
          }
          if (!npcIds.has(cond.to_npc)) {
            errors.push(`Trigger ${tt.id} references unknown NPC: \`${cond.to_npc}\`.`);
          }
          break;
        }
        case "npc_met": {
          if (!npcIds.has(cond.npc)) {
            errors.push(`Trigger ${tt.id} references unknown NPC: \`${cond.npc}\`.`);
          }
          break;
        }
      }
    }

    if (!hasEndScene && (s.triggers as Trigger[]).length > 0) {
      warnings.push(
        "No trigger has `on_fire: ['end_scene']`. The scene has no automatic end — players will need to press 'End & Export' manually.",
      );
    } else if ((s.triggers as Trigger[]).length === 0) {
      warnings.push("No triggers defined. Players will need to press 'End & Export' manually.");
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

function validateNPC(
  npc: NPCEntity,
  w: number,
  h: number,
  tiles: TileType[][] | undefined,
  errors: string[],
): void {
  if (typeof npc.name_local !== "string" || !npc.name_local) errors.push(`NPC ${npc.id} missing name_local.`);
  if (typeof npc.name_en !== "string" || !npc.name_en) errors.push(`NPC ${npc.id} missing name_en.`);

  if (!npc.position || typeof npc.position.x !== "number" || typeof npc.position.y !== "number") {
    errors.push(`NPC ${npc.id} missing valid \`position{x,y}\`.`);
  } else if (w > 0 && h > 0) {
    const { x, y } = npc.position;
    if (x < 0 || x >= w || y < 0 || y >= h) {
      errors.push(`NPC ${npc.id} position (${x},${y}) is outside map bounds (${w}×${h}).`);
    } else if (tiles) {
      const t = tiles[y]?.[x];
      if (t && isBlockingTile(t)) {
        errors.push(`NPC ${npc.id} placed on a ${t} tile (${x},${y}) — the player can never reach them.`);
      }
    }
  }

  if (!VALID_ARCHETYPES.includes(npc.archetype)) {
    errors.push(`NPC ${npc.id} has invalid archetype "${npc.archetype}". Must be one of: ${VALID_ARCHETYPES.join(", ")}.`);
  }
  if (!VALID_DISPOSITIONS.includes(npc.disposition)) {
    errors.push(`NPC ${npc.id} has invalid disposition "${npc.disposition}". Must be one of: ${VALID_DISPOSITIONS.join(", ")}.`);
  }
  if (!VALID_MOODS.includes(npc.initial_mood)) {
    errors.push(`NPC ${npc.id} has invalid initial_mood "${npc.initial_mood}". Must be one of: ${VALID_MOODS.join(", ")}.`);
  }
  if (typeof npc.initial_trust !== "number" || npc.initial_trust < 0 || npc.initial_trust > 5) {
    errors.push(`NPC ${npc.id} initial_trust must be a number between 0 and 5 (got ${npc.initial_trust}).`);
  }
  if (!npc.theme || typeof npc.theme.primary !== "string" || typeof npc.theme.accent !== "string" || typeof npc.theme.skin !== "string") {
    errors.push(`NPC ${npc.id} missing \`theme {primary, accent, skin}\` color hex strings.`);
  }
  if (!Array.isArray(npc.knows_about)) {
    errors.push(`NPC ${npc.id} \`knows_about\` must be an array.`);
  }
  if (!Array.isArray(npc.watching_for)) {
    errors.push(`NPC ${npc.id} \`watching_for\` must be an array.`);
  }
  if (typeof npc.opener_local !== "string" || !npc.opener_local.trim()) {
    errors.push(
      `NPC ${npc.id} is missing \`opener_local\`. Every NPC must greet the player with a target-language line the first time they're spoken to — add one even for bystanders.`,
    );
  }
  if (npc.opener_en !== undefined && typeof npc.opener_en !== "string") {
    errors.push(`NPC ${npc.id} \`opener_en\` must be a string.`);
  }
  if (npc.opener_mood !== undefined && !VALID_MOODS.includes(npc.opener_mood)) {
    errors.push(
      `NPC ${npc.id} invalid \`opener_mood\` "${npc.opener_mood}". Must be one of: ${VALID_MOODS.join(", ")}.`,
    );
  }
  if (npc.opener_reveals !== undefined) {
    if (!Array.isArray(npc.opener_reveals)) {
      errors.push(`NPC ${npc.id} \`opener_reveals\` must be an array.`);
    } else {
      const canReveal = new Set(npc.can_reveal ?? []);
      for (const cid of npc.opener_reveals) {
        if (!canReveal.has(cid)) {
          errors.push(
            `NPC ${npc.id} opener_reveals \`${cid}\` which is not in its can_reveal. Add \`${cid}\` to ${npc.id}.can_reveal or drop it from opener_reveals.`,
          );
        }
      }
    }
  }
}

function validateObject(
  obj: ObjectEntity,
  w: number,
  h: number,
  tiles: TileType[][] | undefined,
  errors: string[],
): void {
  if (typeof obj.name_local !== "string" || !obj.name_local) errors.push(`Object ${obj.id} missing name_local.`);
  if (typeof obj.name_en !== "string" || !obj.name_en) errors.push(`Object ${obj.id} missing name_en.`);
  if (typeof obj.visible_to_player !== "boolean") {
    errors.push(`Object ${obj.id} \`visible_to_player\` must be boolean.`);
  }
  if (!obj.initial_location || typeof obj.initial_location !== "object") {
    errors.push(`Object ${obj.id} missing \`initial_location\`.`);
    return;
  }
  if (obj.initial_location.kind === "tile") {
    const pos = obj.initial_location.pos;
    if (!pos || typeof pos.x !== "number" || typeof pos.y !== "number") {
      errors.push(`Object ${obj.id} initial_location.pos{x,y} must be numbers.`);
    } else if (w > 0 && h > 0) {
      if (pos.x < 0 || pos.x >= w || pos.y < 0 || pos.y >= h) {
        errors.push(`Object ${obj.id} placed at (${pos.x},${pos.y}) which is outside the ${w}×${h} map.`);
      } else if (tiles) {
        const t = tiles[pos.y]?.[pos.x];
        if (t && isBlockingTile(t)) {
          errors.push(`Object ${obj.id} placed on a ${t} tile (${pos.x},${pos.y}) — unreachable.`);
        }
      }
    }
  } else if (obj.initial_location.kind === "held_by") {
    if (typeof obj.initial_location.entity_id !== "string") {
      errors.push(`Object ${obj.id} initial_location.entity_id must be a string.`);
    }
  } else {
    errors.push(`Object ${obj.id} initial_location.kind must be "tile" or "held_by".`);
  }
}
