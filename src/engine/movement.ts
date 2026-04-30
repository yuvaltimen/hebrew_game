import type { GameRuntimeState, LevelDefinition, Vec2 } from "../types";
import { TILE_SIZE } from "./GameEngine";

const PLAYER_RADIUS = 14;
const NPC_RADIUS = 16;
const PLAYER_SPEED = 180; // pixels per second
const INTERACTION_RANGE = TILE_SIZE * 1.4;

export function tileAt(level: LevelDefinition, x: number, y: number) {
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (ty < 0 || ty >= level.tiles.length) return "wall" as const;
  const row = level.tiles[ty];
  if (tx < 0 || tx >= row.length) return "wall" as const;
  return row[tx];
}

function isBlocked(level: LevelDefinition, x: number, y: number): boolean {
  const tile = tileAt(level, x, y);
  return tile === "wall" || tile === "water";
}

// Sample 4 cardinal points around the player at radius to detect tile collisions.
function collidesWithTiles(level: LevelDefinition, p: Vec2): boolean {
  const r = PLAYER_RADIUS;
  return (
    isBlocked(level, p.x - r, p.y) ||
    isBlocked(level, p.x + r, p.y) ||
    isBlocked(level, p.x, p.y - r) ||
    isBlocked(level, p.x, p.y + r)
  );
}

function collidesWithNPC(
  level: LevelDefinition,
  state: GameRuntimeState,
  p: Vec2,
): boolean {
  const minDist = PLAYER_RADIUS + NPC_RADIUS;
  for (const npc of level.npcs) {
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
  state: GameRuntimeState,
  level: LevelDefinition,
  input: MoveInput,
  dtSeconds: number,
): GameRuntimeState {
  let dx = 0;
  let dy = 0;
  if (input.up) dy -= 1;
  if (input.down) dy += 1;
  if (input.left) dx -= 1;
  if (input.right) dx += 1;

  if (dx === 0 && dy === 0) return state;

  // Normalize for diagonal movement.
  const mag = Math.sqrt(dx * dx + dy * dy);
  dx /= mag;
  dy /= mag;

  const dist = PLAYER_SPEED * dtSeconds;

  // Try moving on each axis independently so we slide along walls.
  let nextX = state.player.x + dx * dist;
  let nextY = state.player.y + dy * dist;

  let candidate: Vec2 = { x: nextX, y: state.player.y };
  if (collidesWithTiles(level, candidate) || collidesWithNPC(level, state, candidate)) {
    nextX = state.player.x;
  }

  candidate = { x: nextX, y: nextY };
  if (collidesWithTiles(level, candidate) || collidesWithNPC(level, state, candidate)) {
    nextY = state.player.y;
  }

  // Determine facing direction (vertical takes precedence on ties).
  let facing = state.facing;
  if (Math.abs(dy) > Math.abs(dx)) {
    facing = dy < 0 ? "up" : "down";
  } else if (dx !== 0) {
    facing = dx < 0 ? "left" : "right";
  }

  return { ...state, player: { x: nextX, y: nextY }, facing };
}

// Returns the npcId of the closest NPC within interaction range, or null.
export function nearestInteractable(
  state: GameRuntimeState,
  level: LevelDefinition,
): string | null {
  let bestId: string | null = null;
  let bestDist = INTERACTION_RANGE;
  for (const npc of level.npcs) {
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
