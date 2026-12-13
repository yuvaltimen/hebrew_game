import type {
  NPCEntity,
  ObjectEntity,
  SceneDefinition,
  SceneRuntimeState,
  TileType,
} from "../types";
import { TILE_SIZE, npcs, objects } from "./GameEngine";

// ===== Palette ===========================================================

const TILE_COLORS: Record<TileType, string> = {
  stone: "#3c3630",
  grass: "#3f6540",
  wall: "#1a1612",
  path: "#5c5248",
  water: "#2a4a60",
  sand: "#cdb270",
  sidewalk: "#6a6a68",
  street: "#2e2e30",
  table: "#6e4e30",
  chair: "#855a35",
  desk: "#4a3520",
};

const TILE_HIGHLIGHTS: Record<TileType, string> = {
  stone: "#4a443e",
  grass: "#51794f",
  wall: "#0e0a08",
  path: "#6c6258",
  water: "#386a86",
  sand: "#dec082",
  sidewalk: "#7a7a78",
  street: "#3a3a3c",
  table: "#7e5e3e",
  chair: "#956a45",
  desk: "#5a4530",
};

const CHECKERED: Set<TileType> = new Set(["stone", "grass", "path", "sand", "sidewalk"]);

// ===== Camera + API =======================================================

export interface Camera {
  x: number;
  y: number;
  w: number;
  h: number;
  zoom: number;
}

export type InputSource = "keyboard" | "gamepad";

// ===== Per-session animation state (module-local) =========================

// Walk animation — tracked by comparing the player's position frame-over-frame.
// Lives outside React state so the renderer can advance it at the frame rate
// without triggering re-renders.
let lastPlayerX = 0;
let lastPlayerY = 0;
let playerTracked = false;
let walkPhase = 0; // radians
let walkIntensity = 0; // 0..1 — how "mid-stride" the character is
let lastFrameTime = 0;

interface DustPuff {
  x: number;
  y: number;
  born: number;
  seed: number;
}
let dustPuffs: DustPuff[] = [];
let lastDustEmit = 0;

// ===== Render entry point ================================================

export function render(
  ctx: CanvasRenderingContext2D,
  scene: SceneDefinition,
  state: SceneRuntimeState,
  highlightedNpcId: string | null,
  highlightedObjectId: string | null,
  time: number,
  camera: Camera,
  inputSource: InputSource = "keyboard",
) {
  ctx.clearRect(0, 0, camera.w, camera.h);

  // Smoothstep walk tracking. Dt in seconds.
  const dt = lastFrameTime === 0 ? 0 : Math.min(0.05, (time - lastFrameTime) / 1000);
  lastFrameTime = time;

  const px = state.player.x;
  const py = state.player.y;
  if (!playerTracked) {
    lastPlayerX = px;
    lastPlayerY = py;
    playerTracked = true;
  }
  const mdx = px - lastPlayerX;
  const mdy = py - lastPlayerY;
  const rawMag = Math.hypot(mdx, mdy);
  // Teleport guard: scene swaps / resets show a huge jump that shouldn't
  // register as "walked a mile this frame" and snap the walk cycle to a
  // random phase.
  const moveMag = rawMag > 25 ? 0 : rawMag;
  lastPlayerX = px;
  lastPlayerY = py;

  // Walk phase advances proportional to actual travelled distance — so the
  // step cycle matches foot-to-ground regardless of frame rate.
  walkPhase += moveMag * 0.22;
  if (walkPhase > Math.PI * 2000) walkPhase -= Math.PI * 2000;

  // Intensity lerps up quickly when moving, down smoothly when idle.
  const movingNow = moveMag > 0.3;
  const target = movingNow ? 1 : 0;
  const k = movingNow ? 20 : 8;
  const alpha = 1 - Math.exp(-k * Math.max(dt, 0.001));
  walkIntensity += (target - walkIntensity) * alpha;

  // Emit dust puffs when actively moving.
  if (movingNow && time - lastDustEmit > 160) {
    lastDustEmit = time;
    const sideways =
      state.facing === "left" || state.facing === "right" ? 0 : 3;
    const back =
      state.facing === "up" ? 10 : state.facing === "down" ? -4 : 2;
    dustPuffs.push({
      x: px + (Math.random() - 0.5) * 4 + sideways,
      y: py + 10 + back + (Math.random() - 0.5) * 2,
      born: time,
      seed: Math.random(),
    });
  }
  // Cull expired puffs.
  dustPuffs = dustPuffs.filter((p) => time - p.born < 520);

  const z = camera.zoom;
  ctx.save();
  ctx.scale(z, z);
  ctx.translate(-camera.x, -camera.y);

  // Culling bounds.
  const cols = scene.tiles[0].length;
  const rows = scene.tiles.length;
  const worldViewW = camera.w / z;
  const worldViewH = camera.h / z;
  const startX = Math.max(0, Math.floor(camera.x / TILE_SIZE));
  const startY = Math.max(0, Math.floor(camera.y / TILE_SIZE));
  const endX = Math.min(cols, Math.ceil((camera.x + worldViewW) / TILE_SIZE) + 1);
  const endY = Math.min(rows, Math.ceil((camera.y + worldViewH) / TILE_SIZE) + 1);

  // Draw tiles (base + decoration in a single pass per cell for cache locality).
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      drawTile(ctx, scene.tiles[y][x], x, y, time);
    }
  }

  // Dust puffs live on top of tiles but under everything else.
  for (const p of dustPuffs) drawDustPuff(ctx, p, time);

  // Build draw-order list for depth sorting (y-sort so things overlap cleanly).
  interface Drawable {
    y: number;
    draw: () => void;
  }
  const drawables: Drawable[] = [];

  for (const obj of objects(scene)) {
    if (!obj.visible_to_player) continue;
    const loc = state.object_locations[obj.id];
    if (!loc || loc.kind !== "tile") continue;
    const oy = loc.pos.y * TILE_SIZE + TILE_SIZE / 2 + 10;
    drawables.push({
      y: oy,
      draw: () =>
        drawObject(ctx, obj, loc.pos.x, loc.pos.y, obj.id === highlightedObjectId, time),
    });
  }

  for (const npc of npcs(scene)) {
    const ny = npc.position.y * TILE_SIZE + TILE_SIZE / 2 + 14;
    drawables.push({
      y: ny,
      draw: () => drawNPC(ctx, npc, state, npc.id === highlightedNpcId, time),
    });
  }

  drawables.push({
    y: state.player.y + 14,
    draw: () => drawPlayer(ctx, state, time),
  });

  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  // Interaction prompts — above everything, with a gentle bob. Button hint
  // reflects the user's most recent input device.
  const talkHint = inputSource === "gamepad" ? "A" : "SPACE";
  const pickHint = inputSource === "gamepad" ? "Y" : "E";
  if (highlightedNpcId && !state.activeChat) {
    const npc = npcs(scene).find((n) => n.id === highlightedNpcId);
    if (npc) {
      const nx = npc.position.x * TILE_SIZE + TILE_SIZE / 2;
      const ny = npc.position.y * TILE_SIZE + TILE_SIZE / 2;
      drawPrompt(ctx, nx, ny - 40, `[${talkHint}] talk`, time);
    }
  }
  if (highlightedObjectId && !state.activeChat) {
    const obj = objects(scene).find((o) => o.id === highlightedObjectId);
    const loc = obj && state.object_locations[obj.id];
    if (obj && loc && loc.kind === "tile") {
      const ox = loc.pos.x * TILE_SIZE + TILE_SIZE / 2;
      const oy = loc.pos.y * TILE_SIZE + TILE_SIZE / 2;
      drawPrompt(ctx, ox, oy - 32, `[${pickHint}] ${obj.name_en}`, time);
    }
  }

  ctx.restore();
}

// ===== Tile drawing ======================================================

function drawTile(
  ctx: CanvasRenderingContext2D,
  t: TileType,
  x: number,
  y: number,
  time: number,
) {
  const useHi = CHECKERED.has(t) && (x + y) % 2 === 0;
  ctx.fillStyle = useHi ? TILE_HIGHLIGHTS[t] : TILE_COLORS[t];
  ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);

  const tx = x * TILE_SIZE;
  const ty = y * TILE_SIZE;

  if (t === "grass") {
    drawGrassTile(ctx, tx, ty, x, y, time);
  } else if (t === "stone") {
    drawStoneTile(ctx, tx, ty, x, y);
  } else if (t === "sand") {
    drawSandTile(ctx, tx, ty, x, y);
  } else if (t === "path") {
    drawPathTile(ctx, tx, ty, x, y);
  } else if (t === "water") {
    drawWaterTile(ctx, tx, ty, x, y, time);
  } else if (t === "sidewalk") {
    drawSidewalkTile(ctx, tx, ty, x, y);
  } else if (t === "street") {
    drawStreetTile(ctx, tx, ty);
  } else if (t === "wall") {
    drawWallTile(ctx, tx, ty, x, y);
  } else if (t === "table" || t === "desk" || t === "chair") {
    drawFurnitureTile(ctx, tx, ty);
  }
}

function drawGrassTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  gx: number,
  gy: number,
  time: number,
) {
  // 2-4 deterministic tufts per tile that sway subtly.
  const n = 2 + Math.floor(hash(gx, gy, 7) * 3);
  for (let i = 0; i < n; i++) {
    const h1 = hash(gx, gy, i * 11 + 3);
    const h2 = hash(gx, gy, i * 11 + 5);
    const bx = tx + 4 + h1 * (TILE_SIZE - 8);
    const by = ty + 10 + h2 * (TILE_SIZE - 14);
    const sway = Math.sin(time * 0.002 + h1 * 6 + h2 * 3) * 0.8;

    // A tuft = 3 tiny blades.
    ctx.fillStyle = "#6a9a5c";
    rect(ctx, bx - 2 + sway, by, 1.5, 3);
    ctx.fillStyle = "#89b56e";
    rect(ctx, bx + sway, by - 1, 1.5, 4);
    ctx.fillStyle = "#6a9a5c";
    rect(ctx, bx + 2 + sway, by, 1.5, 3);
  }
  // Occasional small flower.
  if (hash(gx, gy, 31) > 0.86) {
    const fx = tx + 6 + hash(gx, gy, 41) * (TILE_SIZE - 12);
    const fy = ty + 8 + hash(gx, gy, 43) * (TILE_SIZE - 16);
    const petalColor = hash(gx, gy, 47) > 0.5 ? "#f5d16a" : "#e89bc1";
    ctx.fillStyle = petalColor;
    rect(ctx, fx - 1, fy, 3, 1);
    rect(ctx, fx, fy - 1, 1, 3);
    ctx.fillStyle = "#4a3a1a";
    rect(ctx, fx, fy, 1, 1);
  }
}

function drawStoneTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  gx: number,
  gy: number,
) {
  // A few lighter speckles for weathered-stone texture.
  for (let i = 0; i < 3; i++) {
    const h1 = hash(gx, gy, i * 13 + 2);
    const h2 = hash(gx, gy, i * 13 + 4);
    if (h1 < 0.3) continue;
    const sx = tx + 2 + h1 * (TILE_SIZE - 4);
    const sy = ty + 2 + h2 * (TILE_SIZE - 4);
    ctx.fillStyle = "rgba(255, 240, 220, 0.08)";
    rect(ctx, sx, sy, 1 + h1, 1 + h2 * 0.5);
  }
  // Occasional small crack.
  if (hash(gx, gy, 71) > 0.82) {
    ctx.strokeStyle = "rgba(0, 0, 0, 0.3)";
    ctx.lineWidth = 0.6;
    const sx = tx + 6 + hash(gx, gy, 73) * (TILE_SIZE - 12);
    const sy = ty + 6 + hash(gx, gy, 77) * (TILE_SIZE - 12);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 6, sy + 4);
    ctx.lineTo(sx + 10, sy + 2);
    ctx.stroke();
  }
}

function drawSandTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  gx: number,
  gy: number,
) {
  // Tiny grain specks.
  for (let i = 0; i < 6; i++) {
    const h1 = hash(gx, gy, i * 17 + 2);
    const h2 = hash(gx, gy, i * 17 + 4);
    const sx = tx + 2 + h1 * (TILE_SIZE - 4);
    const sy = ty + 2 + h2 * (TILE_SIZE - 4);
    ctx.fillStyle = h1 > 0.5 ? "rgba(255, 245, 210, 0.3)" : "rgba(130, 100, 55, 0.2)";
    rect(ctx, sx, sy, 1, 1);
  }
  // Rare pebble.
  if (hash(gx, gy, 29) > 0.9) {
    const sx = tx + 10 + hash(gx, gy, 31) * (TILE_SIZE - 20);
    const sy = ty + 10 + hash(gx, gy, 37) * (TILE_SIZE - 20);
    ctx.fillStyle = "#8c7858";
    circle(ctx, sx, sy, 1.8);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    rect(ctx, sx - 0.5, sy + 0.5, 2, 0.8);
  }
}

function drawPathTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  gx: number,
  gy: number,
) {
  // Darker pebble flecks.
  for (let i = 0; i < 3; i++) {
    const h1 = hash(gx, gy, i * 19 + 2);
    const h2 = hash(gx, gy, i * 19 + 4);
    const sx = tx + 3 + h1 * (TILE_SIZE - 6);
    const sy = ty + 3 + h2 * (TILE_SIZE - 6);
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    rect(ctx, sx, sy, 1.5, 1.5);
  }
}

function drawWaterTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  gx: number,
  gy: number,
  time: number,
) {
  // Two overlaid wave bands for depth; offsets by tile coord so neighbors
  // don't look like mirrored copies.
  const t = time * 0.001;
  const band1 = Math.sin(t * 1.4 + (gx + gy) * 0.6) * 0.5 + 0.5;
  const band2 = Math.sin(t * 1.0 + (gx * 0.7 - gy * 0.4) + 1.3) * 0.5 + 0.5;

  // Wave stripes — thin, horizontal, slightly offset.
  ctx.fillStyle = `rgba(140, 200, 230, ${0.14 + band1 * 0.10})`;
  rect(ctx, tx + 4, ty + 10 + band2 * 2, TILE_SIZE - 8, 1.5);
  ctx.fillStyle = `rgba(170, 220, 240, ${0.10 + band2 * 0.10})`;
  rect(ctx, tx + 6, ty + 22 + band1 * 2, TILE_SIZE - 12, 1.2);
  ctx.fillStyle = `rgba(100, 150, 180, ${0.22})`;
  rect(ctx, tx + 3, ty + 32 + band2 * 1.5, TILE_SIZE - 6, 1);

  // Sparkle: a few randomly-placed highlights that twinkle.
  const sparkle = Math.sin(t * 2 + hash(gx, gy, 3) * 10);
  if (sparkle > 0.55) {
    const sx = tx + 6 + hash(gx, gy, 5) * (TILE_SIZE - 12);
    const sy = ty + 6 + hash(gx, gy, 7) * (TILE_SIZE - 12);
    ctx.fillStyle = `rgba(230, 245, 255, ${(sparkle - 0.55) * 1.6})`;
    rect(ctx, sx, sy, 1.5, 1.5);
  }
}

function drawSidewalkTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  gx: number,
  gy: number,
) {
  // Seam lines at tile edges — only every other row/col so we don't get
  // a dense grid.
  ctx.strokeStyle = "rgba(0, 0, 0, 0.18)";
  ctx.lineWidth = 0.7;
  if ((gx + gy) % 2 === 0) {
    ctx.beginPath();
    ctx.moveTo(tx, ty + TILE_SIZE);
    ctx.lineTo(tx + TILE_SIZE, ty + TILE_SIZE);
    ctx.stroke();
  }
  if (gx % 2 === 0) {
    ctx.beginPath();
    ctx.moveTo(tx + TILE_SIZE, ty);
    ctx.lineTo(tx + TILE_SIZE, ty + TILE_SIZE);
    ctx.stroke();
  }
}

function drawStreetTile(ctx: CanvasRenderingContext2D, tx: number, ty: number) {
  ctx.strokeStyle = "rgba(255, 220, 130, 0.55)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(tx + TILE_SIZE / 2, ty);
  ctx.lineTo(tx + TILE_SIZE / 2, ty + TILE_SIZE);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWallTile(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  gx: number,
  gy: number,
) {
  // Subtle brick-ish seam alternation. Bricks offset per row.
  const rowOffset = gy % 2 === 0 ? 0 : TILE_SIZE / 2;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.5)";
  ctx.lineWidth = 0.6;

  // Top seam.
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + TILE_SIZE, ty);
  ctx.stroke();

  // Vertical seam mid-tile, offset for brick stagger.
  const seamX = tx + rowOffset;
  if (seamX > tx && seamX < tx + TILE_SIZE) {
    ctx.beginPath();
    ctx.moveTo(seamX, ty);
    ctx.lineTo(seamX, ty + TILE_SIZE);
    ctx.stroke();
  }

  // A faint highlight lip.
  ctx.fillStyle = "rgba(255, 240, 220, 0.04)";
  rect(ctx, tx, ty, TILE_SIZE, 2);

  // Rare moss patch for texture.
  if (hash(gx, gy, 51) > 0.9) {
    ctx.fillStyle = "rgba(90, 130, 70, 0.35)";
    rect(ctx, tx + 2 + hash(gx, gy, 53) * 20, ty + TILE_SIZE - 6, 8, 3);
  }
}

function drawFurnitureTile(ctx: CanvasRenderingContext2D, tx: number, ty: number) {
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4);
  ctx.strokeStyle = "rgba(255, 220, 180, 0.08)";
  ctx.lineWidth = 1;
  ctx.strokeRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8);
}

// ===== Dust puffs =========================================================

function drawDustPuff(ctx: CanvasRenderingContext2D, p: DustPuff, time: number) {
  const age = (time - p.born) / 520;
  if (age < 0 || age > 1) return;
  const r = 2 + age * 5;
  const alpha = (1 - age) * 0.35;
  ctx.fillStyle = `rgba(240, 220, 190, ${alpha})`;
  const jitter = p.seed * 2;
  circle(ctx, p.x + jitter - 1, p.y - age * 3, r);
}

// ===== Character sprites ================================================
// Pokémon Emerald–style top-down characters: shadow, legs, body, arms, head,
// hair. Walk cycle alternates leg heights with a subtle body bob. Facing
// controls hair shape and eye position.

interface SpriteColors {
  shirt: string; // body primary
  shirtDark: string; // shadow
  shirtLight: string; // highlight
  skin: string;
  skinDark: string;
  hair: string;
  hairDark: string;
  pants: string;
  pantsDark: string;
}

function buildColors(
  skin: string,
  primary: string,
  accent: string,
  pantsOverride?: string,
): SpriteColors {
  return {
    shirt: primary,
    shirtDark: shade(primary, -0.3),
    shirtLight: shade(primary, 0.2),
    skin,
    skinDark: shade(skin, -0.2),
    hair: accent,
    hairDark: shade(accent, -0.4),
    pants: pantsOverride ?? shade(primary, -0.5),
    pantsDark: shade(pantsOverride ?? shade(primary, -0.5), -0.3),
  };
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  state: SceneRuntimeState,
  time: number,
) {
  const colors = buildColors("#f0ccaa", "#4a8aa0", "#2d2218", "#2b2a35");
  const cx = state.player.x;
  const cy = state.player.y;
  const facing = state.facing;

  // Walk cycle + idle breathing.
  const stepPhase = walkPhase;
  const idle = Math.sin(time * 0.003) * 0.6;
  const walkBob = Math.abs(Math.sin(stepPhase)) * 1.2 * walkIntensity;
  const bodyY = cy - walkBob + idle * (1 - walkIntensity);
  const legPhase = Math.sin(stepPhase) * walkIntensity;

  drawCharacter(ctx, cx, bodyY, facing, colors, legPhase, {
    hairStyle: "swoop",
    time,
  });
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
  const colors = buildColors(
    npc.theme.skin,
    npc.theme.primary,
    npc.theme.accent,
  );

  // NPCs idle-breathe with a per-NPC phase offset.
  const phaseOffset = hashString(npc.id) * Math.PI * 2;
  const idle = Math.sin(time * 0.0025 + phaseOffset) * 0.8;

  // Face the player if they're within interaction range — Pokemon Emerald
  // NPCs do this and it helps the player read what's interactable.
  const dx = state.player.x - cx;
  const dy = state.player.y - cy;
  const dist = Math.hypot(dx, dy);
  let facing: "up" | "down" | "left" | "right" = "down";
  if (highlighted || dist < TILE_SIZE * 2.2) {
    facing = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? "up" : "down") : dx < 0 ? "left" : "right";
  }

  // Highlight ring under the sprite — softer than before.
  if (highlighted) {
    const pulse = 0.4 + Math.sin(time * 0.005) * 0.25;
    ctx.strokeStyle = `rgba(255, 220, 130, ${pulse})`;
    ctx.lineWidth = 2;
    circleStroke(ctx, cx, cy + 14, 15);
    ctx.strokeStyle = `rgba(255, 220, 130, ${pulse * 0.45})`;
    ctx.lineWidth = 2;
    circleStroke(ctx, cx, cy + 14, 19);
  }

  drawCharacter(ctx, cx, cy + idle, facing, colors, 0, {
    hairStyle: hairStyleFor(npc.id),
    time,
  });

  // Mood dot — top-right of the head.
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
    circle(ctx, cx + 9, cy - 11, 2.5);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.5)";
    ctx.lineWidth = 0.8;
    circleStroke(ctx, cx + 9, cy - 11, 2.5);
  }

  // Name label — kept but repositioned below the sprite.
  ctx.fillStyle = "#f0e8d8";
  ctx.font = "bold 12px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
  ctx.lineWidth = 3;
  ctx.strokeText(npc.name_local, cx, cy + 26);
  ctx.fillText(npc.name_local, cx, cy + 26);
}

interface CharacterOpts {
  hairStyle: HairStyle;
  time: number;
}

function drawCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  facing: "up" | "down" | "left" | "right",
  c: SpriteColors,
  legPhase: number, // -1..1
  opts: CharacterOpts,
) {
  // Shadow.
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 14, 10, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs.
  const legY = Math.round(cy + 5);
  const lDown = legPhase > 0 ? 2 : 0;
  const rDown = legPhase < 0 ? 2 : 0;
  // Pants
  ctx.fillStyle = c.pants;
  rect(ctx, cx - 5, legY, 4, 8 - lDown);
  rect(ctx, cx + 1, legY, 4, 8 - rDown);
  // Pants shading (left side slightly darker)
  ctx.fillStyle = c.pantsDark;
  rect(ctx, cx - 5, legY, 1, 8 - lDown);
  rect(ctx, cx + 1, legY, 1, 8 - rDown);
  // Shoes
  ctx.fillStyle = "#1a140c";
  rect(ctx, cx - 5, legY + 8 - lDown - 2, 4, 2);
  rect(ctx, cx + 1, legY + 8 - rDown - 2, 4, 2);

  // Body (rounded rect via overlapping rects for pixel feel).
  const bodyTop = cy - 3;
  const bodyH = 10;
  // Main shirt
  ctx.fillStyle = c.shirt;
  rect(ctx, cx - 7, bodyTop, 14, bodyH);
  rect(ctx, cx - 8, bodyTop + 1, 16, bodyH - 2);
  // Shirt side-shade on the player's left (right in image).
  ctx.fillStyle = c.shirtDark;
  rect(ctx, cx + 6, bodyTop + 1, 2, bodyH - 2);
  rect(ctx, cx - 8, bodyTop + 1, 1, bodyH - 2);
  // Shirt highlight stripe
  ctx.fillStyle = c.shirtLight;
  rect(ctx, cx - 6, bodyTop + 1, 2, 1);

  // Arms — small squares at the body sides; subtle swing opposite to legs.
  const armSwing = -legPhase * 1.2;
  ctx.fillStyle = c.shirt;
  rect(ctx, cx - 9, bodyTop + 2 + armSwing, 2, 5);
  rect(ctx, cx + 7, bodyTop + 2 - armSwing, 2, 5);
  // Hands
  ctx.fillStyle = c.skin;
  rect(ctx, cx - 9, bodyTop + 7 + armSwing, 2, 2);
  rect(ctx, cx + 7, bodyTop + 7 - armSwing, 2, 2);

  // Head + hair + face per-facing.
  drawHead(ctx, cx, cy, facing, c, opts);
}

type HairStyle = "swoop" | "bob" | "cap" | "bun" | "long" | "short";

function drawHead(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  facing: "up" | "down" | "left" | "right",
  c: SpriteColors,
  opts: CharacterOpts,
) {
  const headY = cy - 10;
  const headR = 7;

  // Head shape — round.
  ctx.fillStyle = c.skin;
  circle(ctx, cx, headY, headR);
  // Chin shadow
  ctx.fillStyle = c.skinDark;
  ctx.beginPath();
  ctx.ellipse(cx, headY + 3, headR * 0.9, 2.5, 0, 0, Math.PI);
  ctx.fill();

  drawHair(ctx, cx, headY, facing, c, opts.hairStyle);
  drawFace(ctx, cx, headY, facing, c);
}

function drawHair(
  ctx: CanvasRenderingContext2D,
  cx: number,
  hy: number,
  facing: "up" | "down" | "left" | "right",
  c: SpriteColors,
  style: HairStyle,
) {
  ctx.fillStyle = c.hair;

  if (style === "long") {
    // Hair past shoulders: cap on top + side curtains.
    ctx.beginPath();
    ctx.ellipse(cx, hy - 2, 8, 6, 0, Math.PI, 0);
    ctx.fill();
    if (facing !== "up") {
      rect(ctx, cx - 8, hy - 2, 2, 11);
      rect(ctx, cx + 6, hy - 2, 2, 11);
    } else {
      // From behind, hair covers the whole head + extends down.
      rect(ctx, cx - 7, hy - 3, 14, 12);
    }
  } else if (style === "bob") {
    ctx.beginPath();
    ctx.ellipse(cx, hy - 1, 8, 6, 0, Math.PI, 0);
    ctx.fill();
    rect(ctx, cx - 8, hy - 1, 2, 5);
    rect(ctx, cx + 6, hy - 1, 2, 5);
    if (facing === "up") {
      rect(ctx, cx - 7, hy - 2, 14, 7);
    }
  } else if (style === "bun") {
    // Cap + small bun on top (visible from behind).
    ctx.beginPath();
    ctx.ellipse(cx, hy - 1, 8, 5, 0, Math.PI, 0);
    ctx.fill();
    circle(ctx, cx, hy - 5, 3);
    ctx.fillStyle = c.hairDark;
    circle(ctx, cx + 1, hy - 5, 1);
    if (facing === "up") {
      ctx.fillStyle = c.hair;
      rect(ctx, cx - 7, hy - 2, 14, 6);
    }
  } else if (style === "cap") {
    // Baseball cap shape.
    ctx.fillStyle = c.hair;
    ctx.beginPath();
    ctx.ellipse(cx, hy - 1, 8, 5, 0, Math.PI, 0);
    ctx.fill();
    // Visor — on whichever side faces forward.
    if (facing === "down") {
      rect(ctx, cx - 6, hy - 1, 12, 2);
      ctx.fillStyle = c.hairDark;
      rect(ctx, cx - 6, hy + 1, 12, 1);
    } else if (facing === "left") {
      rect(ctx, cx - 10, hy - 1, 6, 2);
    } else if (facing === "right") {
      rect(ctx, cx + 4, hy - 1, 6, 2);
    }
  } else if (style === "short") {
    // Flat short hair.
    ctx.beginPath();
    ctx.ellipse(cx, hy - 2, 8, 5, 0, Math.PI, 0);
    ctx.fill();
    // Sideburns
    rect(ctx, cx - 8, hy - 2, 2, 4);
    rect(ctx, cx + 6, hy - 2, 2, 4);
    if (facing === "up") {
      rect(ctx, cx - 7, hy - 2, 14, 5);
    }
  } else {
    // "swoop" — the player style: round cap with a diagonal bang on front.
    ctx.beginPath();
    ctx.ellipse(cx, hy - 2, 8, 6, 0, Math.PI, 0);
    ctx.fill();
    if (facing === "down") {
      // Bang across forehead.
      rect(ctx, cx - 5, hy - 2, 8, 2);
      ctx.fillStyle = c.hairDark;
      rect(ctx, cx - 5, hy, 6, 1);
    } else if (facing === "left") {
      rect(ctx, cx - 8, hy - 2, 4, 3);
    } else if (facing === "right") {
      rect(ctx, cx + 4, hy - 2, 4, 3);
    } else {
      // From behind: fuller back-of-head coverage.
      rect(ctx, cx - 7, hy - 2, 14, 5);
    }
  }
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  cx: number,
  hy: number,
  facing: "up" | "down" | "left" | "right",
  _c: SpriteColors,
) {
  if (facing === "up") return; // back of head, no face.
  ctx.fillStyle = "#1a1612";

  if (facing === "down") {
    // Two eye dots.
    rect(ctx, cx - 3, hy, 1.4, 1.4);
    rect(ctx, cx + 2, hy, 1.4, 1.4);
    // Tiny smile line.
    ctx.strokeStyle = "rgba(60, 30, 20, 0.5)";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(cx - 1, hy + 3);
    ctx.lineTo(cx + 1, hy + 3);
    ctx.stroke();
  } else if (facing === "left") {
    rect(ctx, cx - 4, hy, 1.4, 1.4);
    // Nose tip — single pixel to the left.
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    rect(ctx, cx - 6, hy + 1, 1, 1);
  } else if (facing === "right") {
    rect(ctx, cx + 3, hy, 1.4, 1.4);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    rect(ctx, cx + 5, hy + 1, 1, 1);
  }
}

// Deterministic hair style picker by NPC id.
function hairStyleFor(npcId: string): HairStyle {
  const styles: HairStyle[] = ["long", "bob", "bun", "cap", "short", "swoop"];
  // Named overrides preserve the previous NPCPortrait convention.
  if (npcId === "yael") return "long";
  if (npcId === "nurit") return "bob";
  if (npcId === "tamar") return "bun";
  const idx = Math.floor(hashString(npcId) * styles.length);
  return styles[Math.max(0, Math.min(styles.length - 1, idx))];
}

// ===== Objects ============================================================

function drawObject(
  ctx: CanvasRenderingContext2D,
  obj: ObjectEntity,
  tileX: number,
  tileY: number,
  highlighted: boolean,
  time: number,
) {
  const cx = tileX * TILE_SIZE + TILE_SIZE / 2;
  const baseY = tileY * TILE_SIZE + TILE_SIZE / 2;
  // Gentle float.
  const float = Math.sin(time * 0.003 + hashString(obj.id) * 6) * 1.5;
  const cy = baseY + float;

  if (highlighted) {
    const pulse = 0.4 + Math.sin(time * 0.006) * 0.3;
    ctx.strokeStyle = `rgba(180, 240, 200, ${pulse})`;
    ctx.lineWidth = 2;
    circleStroke(ctx, cx, baseY + 2, 12);
    ctx.strokeStyle = `rgba(180, 240, 200, ${pulse * 0.4})`;
    circleStroke(ctx, cx, baseY + 2, 16);
  }

  // Shadow stays fixed to the ground (doesn't float with the object).
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 8, 8 - Math.abs(float) * 0.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Simple glowing orb — gold with shine. Scenes rarely have art per object,
  // so a universally pretty icon beats a plain circle.
  ctx.fillStyle = "#b08a30";
  circle(ctx, cx, cy, 7);
  ctx.fillStyle = "#e6c45a";
  circle(ctx, cx, cy, 6);
  ctx.fillStyle = "#f5e28a";
  circle(ctx, cx - 1.5, cy - 1.5, 3.5);
  ctx.fillStyle = "#ffffff";
  rect(ctx, cx - 2.5, cy - 2.5, 1.5, 1.5);
  // Twinkle.
  const tw = Math.sin(time * 0.008 + hashString(obj.id) * 4);
  if (tw > 0.75) {
    ctx.fillStyle = `rgba(255, 255, 220, ${(tw - 0.75) * 3})`;
    rect(ctx, cx + 4, cy - 5, 2, 0.8);
    rect(ctx, cx + 4.5, cy - 5.5, 0.8, 2);
  }

  // Name label — outlined for readability over any tile.
  ctx.font = "10px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
  ctx.lineWidth = 3;
  ctx.strokeText(obj.name_local || obj.name_en, cx, baseY + 20);
  ctx.fillStyle = "#f0e8d8";
  ctx.fillText(obj.name_local || obj.name_en, cx, baseY + 20);
}

// ===== Prompt bubbles =====================================================

function drawPrompt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  time: number,
) {
  const bob = Math.sin(time * 0.004) * 1.5;
  const yy = y + bob;

  ctx.font = "bold 12px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const metrics = ctx.measureText(text);
  const padX = 8;
  const w = metrics.width + padX * 2;
  const h = 22;

  ctx.fillStyle = "rgba(20, 16, 12, 0.92)";
  roundRect(ctx, x - w / 2, yy - h / 2, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 220, 130, 0.6)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Little tail pointing at the target.
  ctx.beginPath();
  ctx.moveTo(x - 4, yy + h / 2);
  ctx.lineTo(x + 4, yy + h / 2);
  ctx.lineTo(x, yy + h / 2 + 5);
  ctx.closePath();
  ctx.fillStyle = "rgba(20, 16, 12, 0.92)";
  ctx.fill();

  ctx.fillStyle = "#ffe0a0";
  ctx.fillText(text, x, yy);
}

// ===== Primitives =========================================================

function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  // Pixel-snap to keep crisp edges at zoom.
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(0.5, w), Math.max(0.5, h));
}

function circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function circleStroke(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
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

// Deterministic fractional hash in [0, 1).
function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(salt | 0, 83492791);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 10000) / 10000;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function shade(hex: string, amount: number): string {
  if (!hex.startsWith("#") || hex.length !== 7) return hex;
  const r = clamp255(parseInt(hex.slice(1, 3), 16) * (1 + amount));
  const g = clamp255(parseInt(hex.slice(3, 5), 16) * (1 + amount));
  const b = clamp255(parseInt(hex.slice(5, 7), 16) * (1 + amount));
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

function clamp255(n: number): number {
  return Math.max(0, Math.min(255, n));
}
