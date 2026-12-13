import { useEffect, useRef, useState } from "react";
import type { SceneDefinition, SceneRuntimeState } from "../types";
import { TILE_SIZE } from "../engine/GameEngine";
import { render } from "../engine/Renderer";

interface Props {
  level: SceneDefinition;
  state: SceneRuntimeState;
  highlightedNpc: string | null;
  highlightedObject: string | null;
}

export function GameView({ level, state, highlightedNpc, highlightedObject }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  const highlightRef = useRef(highlightedNpc);
  const objectHighlightRef = useRef(highlightedObject);
  const cameraRef = useRef<{ x: number; y: number; initialized: boolean }>({
    x: 0,
    y: 0,
    initialized: false,
  });
  stateRef.current = state;
  highlightRef.current = highlightedNpc;
  objectHighlightRef.current = highlightedObject;

  const worldWidth = level.tiles[0].length * TILE_SIZE;
  const worldHeight = level.tiles.length * TILE_SIZE;

  // Viewport = canvas size. Starts optimistically from window dims minus the
  // 340px progress panel, then gets corrected by ResizeObserver on the parent
  // once mounted. Clamped to the world so we never oversize the canvas.
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => {
    if (typeof window === "undefined") {
      return { w: worldWidth, h: worldHeight };
    }
    const availW = Math.max(300, window.innerWidth - 340 - 16);
    const availH = Math.max(300, window.innerHeight - 16);
    return {
      w: Math.min(worldWidth, availW),
      h: Math.min(worldHeight, availH),
    };
  });

  // Reset camera when the scene changes so we don't lerp from the previous
  // scene's final position.
  useEffect(() => {
    cameraRef.current = { x: 0, y: 0, initialized: false };
  }, [level]);

  // Measure the play-stage (the parent) so we don't create a feedback loop
  // with the canvas's own size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const parent = el.parentElement;
    if (!parent) return;

    const measure = () => {
      const rect = parent.getBoundingClientRect();
      // Small padding so the canvas doesn't butt against the border radius.
      const pad = 12;
      const availW = Math.max(200, Math.floor(rect.width) - pad);
      const availH = Math.max(200, Math.floor(rect.height) - pad);
      setViewport((prev) => {
        const next = {
          w: Math.min(worldWidth, availW),
          h: Math.min(worldHeight, availH),
        };
        if (next.w === prev.w && next.h === prev.h) return prev;
        return next;
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [worldWidth, worldHeight]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;

      const vw = canvas.width;
      const vh = canvas.height;
      const player = stateRef.current.player;

      // Target camera top-left in world pixels. If the world is smaller than
      // the viewport on an axis, center it (negative camera value pushes the
      // world right/down). Otherwise, follow the player and clamp to bounds.
      const targetX =
        worldWidth <= vw
          ? -(vw - worldWidth) / 2
          : clamp(player.x - vw / 2, 0, worldWidth - vw);
      const targetY =
        worldHeight <= vh
          ? -(vh - worldHeight) / 2
          : clamp(player.y - vh / 2, 0, worldHeight - vh);

      if (!cameraRef.current.initialized) {
        cameraRef.current = { x: targetX, y: targetY, initialized: true };
      } else {
        // Frame-rate independent exponential smoothing. Higher k = snappier.
        const k = 10;
        const alpha = 1 - Math.exp(-dt * k);
        cameraRef.current.x += (targetX - cameraRef.current.x) * alpha;
        cameraRef.current.y += (targetY - cameraRef.current.y) * alpha;
      }

      render(
        ctx,
        level,
        stateRef.current,
        highlightRef.current,
        objectHighlightRef.current,
        t,
        {
          x: cameraRef.current.x,
          y: cameraRef.current.y,
          w: vw,
          h: vh,
        },
      );
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [level, worldWidth, worldHeight]);

  return (
    <div className="game-view" ref={containerRef}>
      <canvas
        ref={canvasRef}
        width={viewport.w}
        height={viewport.h}
        style={{ width: viewport.w, height: viewport.h }}
      />
    </div>
  );
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
