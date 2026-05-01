import type { SceneDefinition, SceneRuntimeState, Vec2 } from "../types";
import { TILE_SIZE, npcs, objects } from "./GameEngine";

const PLAYER_RADIUS = 14;
const NPC_RADIUS = 16;
const PLAYER_SPEED = 180;
const INTERACTION_RANGE = TILE_SIZE * 1.4;

export function tileAt(scene: SceneDefinition, x: number, y: number) {
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (ty < 0 || ty >= scene.tiles.length) return "wall" as const;
  const row = scene.tiles[ty];
  if (tx < 0 || tx >= row.length) return "wall" as const;
  return row[tx];
}

function isBlocked(scene: SceneDefinition, x: number, y: number): boolean {
  const tile = tileAt(scene, x, y);
  return tile === "wall" || tile === "water";
}

function collidesWithTiles(scene: SceneDefinition, p: Vec2): boolean {
  const r = PLAYER_RADIUS;
  return (
    isBlocked(scene, p.x - r, p.y) ||
    isBlocked(scene, p.x + r, p.y) ||
    isBlocked(scene, p.x, p.y - r) ||
    isBlocked(scene, p.x, p.y + r)
  );
}

function collidesWithNPC(scene: SceneDefinition, p: Vec2): boolean {
  const minDist = PLAYER_RADIUS + NPC_RADIUS;
  for (const npc of npcs(scene)) {
    const nx = npc.position.x * TILE_SIZE + TILE_SIZE / 2;
    const ny = npc.position.y * TILE_SIZE + TILE_SIZE / 2;
    const dx = p.x - nx;
    const dy = p.y - ny;
    if (dx * dx + dy * dy < minDist * minDist) return true;
  }
  return false;
}

export interface MoveInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export function moveStep(
  state: SceneRuntimeState,
  scene: SceneDefinition,
  input: MoveInput,
  dtSeconds: number,
): SceneRuntimeState {
  let dx = 0;
  let dy = 0;
  if (input.up) dy -= 1;
  if (input.down) dy += 1;
  if (input.left) dx -= 1;
  if (input.right) dx += 1;

  if (dx === 0 && dy === 0) return state;

  const mag = Math.sqrt(dx * dx + dy * dy);
  dx /= mag;
  dy /= mag;

  const dist = PLAYER_SPEED * dtSeconds;

  let nextX = state.player.x + dx * dist;
  let nextY = state.player.y + dy * dist;

  let candidate: Vec2 = { x: nextX, y: state.player.y };
  if (collidesWithTiles(scene, candidate) || collidesWithNPC(scene, candidate)) {
    nextX = state.player.x;
  }

  candidate = { x: nextX, y: nextY };
  if (collidesWithTiles(scene, candidate) || collidesWithNPC(scene, candidate)) {
    nextY = state.player.y;
  }

  let facing = state.facing;
  if (Math.abs(dy) > Math.abs(dx)) {
    facing = dy < 0 ? "up" : "down";
  } else if (dx !== 0) {
    facing = dx < 0 ? "left" : "right";
  }

  return { ...state, player: { x: nextX, y: nextY }, facing };
}

export function nearestInteractable(
  state: SceneRuntimeState,
  scene: SceneDefinition,
): string | null {
  let bestId: string | null = null;
  let bestDist = INTERACTION_RANGE;
  for (const npc of npcs(scene)) {
    const nx = npc.position.x * TILE_SIZE + TILE_SIZE / 2;
    const ny = npc.position.y * TILE_SIZE + TILE_SIZE / 2;
    const dx = state.player.x - nx;
    const dy = state.player.y - ny;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestDist) {
      bestDist = d;
      bestId = npc.id;
    }
  }
  return bestId;
}

// Find an object on the ground within interaction range. Used for the
// "[P] pick up" affordance.
export function nearestGroundObject(
  state: SceneRuntimeState,
  scene: SceneDefinition,
): string | null {
  let bestId: string | null = null;
  let bestDist = INTERACTION_RANGE;
  for (const obj of objects(scene)) {
    if (!obj.visible_to_player) continue;
    const loc = state.object_locations[obj.id];
    if (!loc || loc.kind !== "tile") continue;
    const ox = loc.pos.x * TILE_SIZE + TILE_SIZE / 2;
    const oy = loc.pos.y * TILE_SIZE + TILE_SIZE / 2;
    const dx = state.player.x - ox;
    const dy = state.player.y - oy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestDist) {
      bestDist = d;
      bestId = obj.id;
    }
  }
  return bestId;
}
