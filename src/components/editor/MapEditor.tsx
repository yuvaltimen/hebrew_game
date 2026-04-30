import { useEffect, useRef, useState } from "react";
import type { LevelDefinition, TileType } from "../../types";

const TILE = 32;

const TILE_COLOR: Record<TileType, string> = {
  stone: "#3a3530",
  grass: "#3d5a3d",
  wall: "#1a1612",
  path: "#5a5048",
  water: "#2a4458",
};

const TILE_HIGHLIGHT: Record<TileType, string> = {
  stone: "#4a443e",
  grass: "#4d6a4d",
  wall: "#0e0a08",
  path: "#6a6058",
  water: "#3a5468",
};

export type EditorTool =
  | { kind: "paint"; tile: TileType }
  | { kind: "spawn" }
  | { kind: "place_npc"; npcId: string };

interface Props {
  level: LevelDefinition;
  tool: EditorTool;
  onTileChange: (x: number, y: number, tile: TileType) => void;
  onSpawnChange: (x: number, y: number) => void;
  onNPCPositionChange: (npcId: string, x: number, y: number) => void;
  // Called when an NPC is placed, to switch back to paint mode.
  onToolChange: (tool: EditorTool) => void;
}

export function MapEditor({
  level,
  tool,
  onTileChange,
  onSpawnChange,
  onNPCPositionChange,
  onToolChange,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const draggingRef = useRef(false);

  const w = level.tiles[0]?.length ?? 0;
  const h = level.tiles.length;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    draw(ctx, level, hover, tool);
  }, [level, hover, tool]);

  const tileFromEvent = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) / TILE);
    const y = Math.floor((e.clientY - rect.top) / TILE);
    if (x < 0 || x >= w || y < 0 || y >= h) return null;
    return { x, y };
  };

  const apply = (x: number, y: number) => {
    if (tool.kind === "paint") {
      onTileChange(x, y, tool.tile);
    } else if (tool.kind === "spawn") {
      // Don't allow spawning on walls/water.
      const t = level.tiles[y][x];
      if (t === "wall" || t === "water") return;
      onSpawnChange(x, y);
    } else if (tool.kind === "place_npc") {
      const t = level.tiles[y][x];
      if (t === "wall" || t === "water") return;
      onNPCPositionChange(tool.npcId, x, y);
      // Switch back to paint mode after placement.
      onToolChange({ kind: "paint", tile: "stone" });
    }
  };

  return (
    <canvas
      ref={canvasRef}
      width={w * TILE}
      height={h * TILE}
      style={{ width: w * TILE, height: h * TILE, cursor: cursorFor(tool) }}
      onMouseDown={(e) => {
        const t = tileFromEvent(e);
        if (!t) return;
        draggingRef.current = tool.kind === "paint";
        apply(t.x, t.y);
      }}
      onMouseUp={() => {
        draggingRef.current = false;
      }}
      onMouseLeave={() => {
        draggingRef.current = false;
        setHover(null);
      }}
      onMouseMove={(e) => {
        const t = tileFromEvent(e);
        setHover(t);
        if (t && draggingRef.current) {
          apply(t.x, t.y);
        }
      }}
    />
  );
}

function cursorFor(tool: EditorTool): string {
  if (tool.kind === "paint") return "crosshair";
  return "pointer";
}

function draw(
  ctx: CanvasRenderingContext2D,
  level: LevelDefinition,
  hover: { x: number; y: number } | null,
  tool: EditorTool,
) {
  const w = level.tiles[0].length;
  const h = level.tiles.length;
  ctx.clearRect(0, 0, w * TILE, h * TILE);

  // Tiles.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = level.tiles[y][x];
      const useHighlight = (t === "stone" || t === "grass") && (x + y) % 2 === 0;
      ctx.fillStyle = useHighlight ? TILE_HIGHLIGHT[t] : TILE_COLOR[t];
      ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
    }
  }

  // Grid lines (subtle).
  ctx.strokeStyle = "rgba(0, 0, 0, 0.25)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x++) {
    ctx.beginPath();
    ctx.moveTo(x * TILE + 0.5, 0);
    ctx.lineTo(x * TILE + 0.5, h * TILE);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * TILE + 0.5);
    ctx.lineTo(w * TILE, y * TILE + 0.5);
    ctx.stroke();
  }

  // Spawn marker.
  drawSpawn(ctx, level.spawn.x, level.spawn.y);

  // NPCs.
  for (const npc of level.npcs) {
    drawNPC(ctx, npc.position.x, npc.position.y, npc.theme.primary, npc.name_he);
  }

  // Hover highlight.
  if (hover) {
    ctx.strokeStyle = hoverColor(tool);
    ctx.lineWidth = 2;
    ctx.strokeRect(hover.x * TILE + 1, hover.y * TILE + 1, TILE - 2, TILE - 2);
  }
}

function hoverColor(tool: EditorTool): string {
  if (tool.kind === "spawn") return "rgba(255, 220, 130, 0.95)";
  if (tool.kind === "place_npc") return "rgba(120, 220, 180, 0.95)";
  return "rgba(255, 255, 255, 0.6)";
}

function drawSpawn(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const cx = x * TILE + TILE / 2;
  const cy = y * TILE + TILE / 2;
  ctx.fillStyle = "rgba(255, 220, 130, 0.85)";
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#ffe0a0";
  ctx.font = "bold 9px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("SPAWN", cx, cy + 8);
}

function drawNPC(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  label: string,
) {
  const cx = x * TILE + TILE / 2;
  const cy = y * TILE + TILE / 2;
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 9, 11, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#f0e8d8";
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label || "?", cx, cy + 18);
}
