import type {
  NPCEntity,
  ObjectEntity,
  SceneDefinition,
  SceneRuntimeState,
  TileType,
} from "../types";
import { TILE_SIZE, npcs, objects } from "./GameEngine";

// Base + alternating-checker color per tile. The checker is only applied to
// natural-ground tiles (stone, grass, path, sand, sidewalk) so they don't
// look flat. Furniture / walls / streets render solid.
const TILE_COLORS: Record<TileType, string> = {
  stone: "#3a3530",
  grass: "#3d5a3d",
  wall: "#1a1612",
  path: "#5a5048",
  water: "#2a4458",
  sand: "#c2a96a",
  sidewalk: "#6a6a68",
  street: "#2e2e30",
  table: "#6e4e30",
  chair: "#855a35",
  desk: "#4a3520",
};

const TILE_HIGHLIGHTS: Record<TileType, string> = {
  stone: "#4a443e",
  grass: "#4d6a4d",
  wall: "#0e0a08",
  path: "#6a6058",
  water: "#3a5468",
  sand: "#d2b97a",
  sidewalk: "#7a7a78",
  street: "#3a3a3c",
  table: "#7e5e3e",
  chair: "#956a45",
  desk: "#5a4530",
};

// Tiles that get the alternating checkerboard treatment. Solid tiles (walls,
// water, street, furniture) just use the base color.
const CHECKERED: Set<TileType> = new Set(["stone", "grass", "path", "sand", "sidewalk"]);

export interface Camera {
  // World-pixel coordinates of the top-left corner of the visible world rect.
  x: number;
  y: number;
  // Canvas (viewport) size in CSS pixels.
  w: number;
  h: number;
  // World→screen magnification. 1 = one world pixel is one canvas pixel.
  zoom: number;
}

export function render(
  ctx: CanvasRenderingContext2D,
  scene: SceneDefinition,
  state: SceneRuntimeState,
  highlightedNpcId: string | null,
  highlightedObjectId: string | null,
  time: number,
  camera: Camera,
) {
  ctx.clearRect(0, 0, camera.w, camera.h);

  const z = camera.zoom;

  ctx.save();
  // Apply zoom first so the translate (in world units) scales with it.
  ctx.scale(z, z);
  ctx.translate(-camera.x, -camera.y);

  // Cull tiles outside the visible world rect. At zoom != 1 the viewport
  // covers fewer / more world units than the canvas is wide.
  const cols = scene.tiles[0].length;
  const rows = scene.tiles.length;
  const worldViewW = camera.w / z;
  const worldViewH = camera.h / z;
  const startX = Math.max(0, Math.floor(camera.x / TILE_SIZE));
  const startY = Math.max(0, Math.floor(camera.y / TILE_SIZE));
  const endX = Math.min(
    cols,
    Math.ceil((camera.x + worldViewW) / TILE_SIZE) + 1,
  );
  const endY = Math.min(
    rows,
    Math.ceil((camera.y + worldViewH) / TILE_SIZE) + 1,
  );

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const t = scene.tiles[y][x];
      const useHighlight = CHECKERED.has(t) && (x + y) % 2 === 0;
      ctx.fillStyle = useHighlight ? TILE_HIGHLIGHTS[t] : TILE_COLORS[t];
      ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);

      if (t === "water") {
        const phase = (time * 0.002 + (x + y) * 0.5) % (Math.PI * 2);
        const alpha = 0.25 + Math.sin(phase) * 0.15;
        ctx.fillStyle = `rgba(120, 180, 220, ${alpha})`;
        ctx.fillRect(
          x * TILE_SIZE + 6,
          y * TILE_SIZE + 6,
          TILE_SIZE - 12,
          TILE_SIZE - 12,
        );
      } else if (t === "table" || t === "desk" || t === "chair") {
        // Inset rim so furniture reads as a discrete object, not just a
        // recolored floor cell.
        ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(
          x * TILE_SIZE + 2,
          y * TILE_SIZE + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4,
        );
      } else if (t === "street") {
        // Single dashed lane line in the middle of the tile.
        ctx.strokeStyle = "rgba(255, 220, 130, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE);
        ctx.lineTo(x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE + TILE_SIZE);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // Objects on the ground
  for (const obj of objects(scene)) {
    if (!obj.visible_to_player) continue;
    const loc = state.object_locations[obj.id];
    if (!loc || loc.kind !== "tile") continue;
    drawObject(ctx, obj, loc.pos.x, loc.pos.y, obj.id === highlightedObjectId, time);
  }

  // NPCs
  for (const npc of npcs(scene)) {
    drawNPC(ctx, npc, state, npc.id === highlightedNpcId, time);
  }

  // Player
  drawPlayer(ctx, state, time);

  // Interaction prompt
  if (highlightedNpcId && !state.activeChat) {
    const npc = npcs(scene).find((n) => n.id === highlightedNpcId);
    if (npc) {
      const nx = npc.position.x * TILE_SIZE + TILE_SIZE / 2;
      const ny = npc.position.y * TILE_SIZE + TILE_SIZE / 2;
      drawPrompt(ctx, nx, ny - 36, "[SPACE] talk");
    }
  }
  if (highlightedObjectId && !state.activeChat) {
    const obj = objects(scene).find((o) => o.id === highlightedObjectId);
    const loc = obj && state.object_locations[obj.id];
    if (obj && loc && loc.kind === "tile") {
      const ox = loc.pos.x * TILE_SIZE + TILE_SIZE / 2;
      const oy = loc.pos.y * TILE_SIZE + TILE_SIZE / 2;
      drawPrompt(ctx, ox, oy - 28, `[E] ${obj.name_en}`);
    }
  }

  ctx.restore();
}

function drawNPC(
  ctx: CanvasRenderingContext2D,
  npc: NPCEntity,
  state: SceneRuntimeState,
  highlighted: boolean,
  time: number,
) {
  const cx = npc.position.x * TILE_SIZE + TILE_SIZE / 2;
  const cy = npc.position.y * TILE_SIZE + TILE_SIZE / 2;
  const r = 16;

  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r - 2, r, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (highlighted) {
    const pulse = 0.5 + Math.sin(time * 0.005) * 0.25;
    ctx.strokeStyle = `rgba(255, 220, 130, ${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = npc.theme.primary;
  ctx.beginPath();
  ctx.arc(cx, cy + 4, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = npc.theme.skin;
  ctx.beginPath();
  ctx.arc(cx, cy - 6, r * 0.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = npc.theme.accent;
  ctx.beginPath();
  ctx.arc(cx, cy - 8, r * 0.7, Math.PI, Math.PI * 2);
  ctx.fill();

  const moodColor: Record<string, string> = {
    neutral: "#9ca0a6",
    happy: "#7fc87f",
    suspicious: "#d4b54a",
    annoyed: "#d47a4a",
    surprised: "#79b6e0",
    thinking: "#a085c4",
  };
  const npcState = state.npcs[npc.id];
  if (npcState) {
    ctx.fillStyle = moodColor[npcState.mood] ?? "#9ca0a6";
    ctx.beginPath();
    ctx.arc(cx + r - 4, cy - r + 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "#f0e8d8";
  ctx.font = "bold 13px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(npc.name_local, cx, cy + r + 14);
}

function drawObject(
  ctx: CanvasRenderingContext2D,
  obj: ObjectEntity,
  tileX: number,
  tileY: number,
  highlighted: boolean,
  time: number,
) {
  const cx = tileX * TILE_SIZE + TILE_SIZE / 2;
  const cy = tileY * TILE_SIZE + TILE_SIZE / 2;

  if (highlighted) {
    const pulse = 0.4 + Math.sin(time * 0.006) * 0.3;
    ctx.strokeStyle = `rgba(180, 240, 200, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 6, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#d4b54a";
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#f0e8d8";
  ctx.font = "10px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(obj.name_local || obj.name_en, cx, cy + 18);
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  state: SceneRuntimeState,
  _time: number,
) {
  const r = 14;
  const cx = state.player.x;
  const cy = state.player.y;

  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r - 2, r, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#4a8aa0";
  ctx.beginPath();
  ctx.arc(cx, cy + 4, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#e8c39e";
  ctx.beginPath();
  ctx.arc(cx, cy - 5, r * 0.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#2d2218";
  ctx.beginPath();
  ctx.arc(cx, cy - 7, r * 0.7, Math.PI, Math.PI * 2);
  ctx.fill();

  const fx = state.facing === "left" ? -1 : state.facing === "right" ? 1 : 0;
  const fy = state.facing === "up" ? -1 : state.facing === "down" ? 1 : 0;
  ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
  ctx.beginPath();
  ctx.arc(cx + fx * 6, cy - 5 + fy * 4, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

function drawPrompt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
) {
  ctx.font = "bold 12px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const metrics = ctx.measureText(text);
  const padX = 8;
  const w = metrics.width + padX * 2;
  const h = 22;

  ctx.fillStyle = "rgba(20, 16, 12, 0.92)";
  roundRect(ctx, x - w / 2, y - h / 2, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 220, 130, 0.6)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#ffe0a0";
  ctx.fillText(text, x, y);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
