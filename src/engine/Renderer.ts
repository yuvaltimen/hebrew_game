import type { GameRuntimeState, LevelDefinition, NPCDefinition } from "../types";
import { TILE_SIZE } from "./GameEngine";

const TILE_COLORS = {
  stone: "#3a3530",
  grass: "#3d5a3d",
  wall: "#1a1612",
  path: "#5a5048",
  water: "#2a4458",
};

const TILE_HIGHLIGHTS = {
  stone: "#4a443e",
  grass: "#4d6a4d",
  wall: "#0e0a08",
  path: "#6a6058",
  water: "#3a5468",
};

export function render(
  ctx: CanvasRenderingContext2D,
  level: LevelDefinition,
  state: GameRuntimeState,
  highlightedNpcId: string | null,
  time: number,
) {
  const w = level.tiles[0].length * TILE_SIZE;
  const h = level.tiles.length * TILE_SIZE;
  ctx.clearRect(0, 0, w, h);

  // Tiles with subtle shading per cell so it doesn't look flat.
  for (let y = 0; y < level.tiles.length; y++) {
    for (let x = 0; x < level.tiles[y].length; x++) {
      const t = level.tiles[y][x];
      // Two-tone checker for stone/grass, solid for walls/water.
      const useHighlight =
        (t === "stone" || t === "grass") && (x + y) % 2 === 0;
      ctx.fillStyle = useHighlight ? TILE_HIGHLIGHTS[t] : TILE_COLORS[t];
      ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);

      if (t === "water") {
        // Animated ripple highlight.
        const phase = (time * 0.002 + (x + y) * 0.5) % (Math.PI * 2);
        const alpha = 0.25 + Math.sin(phase) * 0.15;
        ctx.fillStyle = `rgba(120, 180, 220, ${alpha})`;
        ctx.fillRect(
          x * TILE_SIZE + 6,
          y * TILE_SIZE + 6,
          TILE_SIZE - 12,
          TILE_SIZE - 12,
        );
      }
    }
  }

  // NPCs
  for (const npc of level.npcs) {
    drawNPC(ctx, npc, state, npc.id === highlightedNpcId, time);
  }

  // Player
  drawPlayer(ctx, state, time);

  // Interaction prompt above highlighted NPC.
  if (highlightedNpcId && !state.activeChat) {
    const npc = level.npcs.find((n) => n.id === highlightedNpcId);
    if (npc) {
      const nx = npc.position.x * TILE_SIZE + TILE_SIZE / 2;
      const ny = npc.position.y * TILE_SIZE + TILE_SIZE / 2;
      drawPrompt(ctx, nx, ny - 36, "[SPACE] לדבר");
    }
  }
}

function drawNPC(
  ctx: CanvasRenderingContext2D,
  npc: NPCDefinition,
  state: GameRuntimeState,
  highlighted: boolean,
  time: number,
) {
  const cx = npc.position.x * TILE_SIZE + TILE_SIZE / 2;
  const cy = npc.position.y * TILE_SIZE + TILE_SIZE / 2;
  const r = 16;

  // Soft shadow.
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r - 2, r, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glow ring when highlighted.
  if (highlighted) {
    const pulse = 0.5 + Math.sin(time * 0.005) * 0.25;
    ctx.strokeStyle = `rgba(255, 220, 130, ${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Body (shirt color).
  ctx.fillStyle = npc.theme.primary;
  ctx.beginPath();
  ctx.arc(cx, cy + 4, r, 0, Math.PI * 2);
  ctx.fill();

  // Head.
  ctx.fillStyle = npc.theme.skin;
  ctx.beginPath();
  ctx.arc(cx, cy - 6, r * 0.7, 0, Math.PI * 2);
  ctx.fill();

  // Hair (top accent).
  ctx.fillStyle = npc.theme.accent;
  ctx.beginPath();
  ctx.arc(cx, cy - 8, r * 0.7, Math.PI, Math.PI * 2);
  ctx.fill();

  // Tiny mood indicator dot above head.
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

  // Name label.
  ctx.fillStyle = "#f0e8d8";
  ctx.font = "bold 13px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(npc.name_he, cx, cy + r + 14);
}

function drawPlayer(ctx: CanvasRenderingContext2D, state: GameRuntimeState, time: number) {
  const r = 14;
  const cx = state.player.x;
  const cy = state.player.y;

  // Shadow.
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r - 2, r, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body.
  ctx.fillStyle = "#4a8aa0";
  ctx.beginPath();
  ctx.arc(cx, cy + 4, r, 0, Math.PI * 2);
  ctx.fill();

  // Head.
  ctx.fillStyle = "#e8c39e";
  ctx.beginPath();
  ctx.arc(cx, cy - 5, r * 0.7, 0, Math.PI * 2);
  ctx.fill();

  // Hair.
  ctx.fillStyle = "#2d2218";
  ctx.beginPath();
  ctx.arc(cx, cy - 7, r * 0.7, Math.PI, Math.PI * 2);
  ctx.fill();

  // Facing indicator (small triangle).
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
  const padY = 5;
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
