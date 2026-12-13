import { useEffect, useRef, useState } from "react";
import {
  isBlockingTile,
  type NPCEntity,
  type ObjectEntity,
  type SceneDefinition,
  type TileType,
} from "../../types";

const TILE = 32;

const TILE_COLOR: Record<TileType, string> = {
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

const TILE_HIGHLIGHT: Record<TileType, string> = {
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

const CHECKERED: Set<TileType> = new Set(["stone", "grass", "path", "sand", "sidewalk"]);

export type EditorTool =
  | { kind: "paint"; tile: TileType }
  | { kind: "spawn" }
  | { kind: "place_entity"; entityId: string };

interface Props {
  scene: SceneDefinition;
  tool: EditorTool;
  zoom?: number;
  onTileChange: (x: number, y: number, tile: TileType) => void;
  onSpawnChange: (x: number, y: number) => void;
  onEntityPlace: (entityId: string, x: number, y: number) => void;
  onToolChange: (tool: EditorTool) => void;
}

export function MapEditor({
  scene,
  tool,
  zoom = 1,
  onTileChange,
  onSpawnChange,
  onEntityPlace,
  onToolChange,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const draggingRef = useRef(false);

  const w = scene.tiles[0]?.length ?? 0;
  const h = scene.tiles.length;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    draw(ctx, scene, hover, tool);
  }, [scene, hover, tool]);

  // Use the rendered rect (not the fixed TILE constant) so this stays accurate
  // when the canvas is CSS-scaled by zoom.
  const tileFromEvent = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * w);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * h);
    if (x < 0 || x >= w || y < 0 || y >= h) return null;
    return { x, y };
  };

  const apply = (x: number, y: number) => {
    if (tool.kind === "paint") {
      onTileChange(x, y, tool.tile);
    } else if (tool.kind === "spawn") {
      if (isBlockingTile(scene.tiles[y][x])) return;
      onSpawnChange(x, y);
    } else if (tool.kind === "place_entity") {
      if (isBlockingTile(scene.tiles[y][x])) return;
      onEntityPlace(tool.entityId, x, y);
      onToolChange({ kind: "paint", tile: "stone" });
    }
  };

  return (
    <canvas
      ref={canvasRef}
      width={w * TILE}
      height={h * TILE}
      style={{
        width: w * TILE * zoom,
        height: h * TILE * zoom,
        cursor: cursorFor(tool),
      }}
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
  scene: SceneDefinition,
  hover: { x: number; y: number } | null,
  tool: EditorTool,
) {
  const w = scene.tiles[0].length;
  const h = scene.tiles.length;
  ctx.clearRect(0, 0, w * TILE, h * TILE);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = scene.tiles[y][x];
      const useHighlight = CHECKERED.has(t) && (x + y) % 2 === 0;
      ctx.fillStyle = useHighlight ? TILE_HIGHLIGHT[t] : TILE_COLOR[t];
      ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      if (t === "table" || t === "desk" || t === "chair") {
        ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
      }
    }
  }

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

  drawSpawn(ctx, scene.spawn.x, scene.spawn.y);

  // Objects on the map (initial location).
  for (const e of scene.entities) {
    if (e.kind !== "object") continue;
    const obj = e as ObjectEntity;
    if (!obj.visible_to_player) continue;
    if (obj.initial_location.kind !== "tile") continue;
    drawObject(ctx, obj.initial_location.pos.x, obj.initial_location.pos.y, obj.name_local);
  }

  // NPCs.
  for (const e of scene.entities) {
    if (e.kind !== "npc") continue;
    const npc = e as NPCEntity;
    drawNPC(ctx, npc.position.x, npc.position.y, npc.theme.primary, npc.name_local);
  }

  if (hover) {
    ctx.strokeStyle = hoverColor(tool);
    ctx.lineWidth = 2;
    ctx.strokeRect(hover.x * TILE + 1, hover.y * TILE + 1, TILE - 2, TILE - 2);
  }
}

function hoverColor(tool: EditorTool): string {
  if (tool.kind === "spawn") return "rgba(255, 220, 130, 0.95)";
  if (tool.kind === "place_entity") return "rgba(120, 220, 180, 0.95)";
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

function drawObject(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
) {
  const cx = x * TILE + TILE / 2;
  const cy = y * TILE + TILE / 2;
  ctx.fillStyle = "#d4b54a";
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#f0e8d8";
  ctx.font = "10px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(label || "obj", cx, cy + 8);
}
