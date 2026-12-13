import { useEffect, useRef, useState } from "react";
import type { SceneDefinition, SceneRuntimeState } from "../types";
import { TILE_SIZE } from "../engine/GameEngine";
import { render, type InputSource } from "../engine/Renderer";

interface Props {
  level: SceneDefinition;
  state: SceneRuntimeState;
  highlightedNpc: string | null;
  highlightedObject: string | null;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  onZoomChange: (z: number) => void;
  inputSource?: InputSource;
}

export function GameView({
  level,
  state,
  highlightedNpc,
  highlightedObject,
  zoom,
  minZoom,
  maxZoom,
  onZoomChange,
  inputSource = "keyboard",
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  const highlightRef = useRef(highlightedNpc);
  const objectHighlightRef = useRef(highlightedObject);
  const inputSourceRef = useRef(inputSource);
  const targetZoomRef = useRef(zoom);
  const cameraRef = useRef<{
    x: number;
    y: number;
    zoom: number;
    initialized: boolean;
  }>({
    x: 0,
    y: 0,
    zoom: zoom,
    initialized: false,
  });
  stateRef.current = state;
  highlightRef.current = highlightedNpc;
  objectHighlightRef.current = highlightedObject;
  inputSourceRef.current = inputSource;
  targetZoomRef.current = zoom;

  const worldWidth = level.tiles[0].length * TILE_SIZE;
  const worldHeight = level.tiles.length * TILE_SIZE;

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => {
    if (typeof window === "undefined") {
      return { w: worldWidth, h: worldHeight };
    }
    // Rough first-paint estimate; ResizeObserver corrects within one frame.
    const availW = Math.max(300, window.innerWidth - 340 - 16);
    const availH = Math.max(300, window.innerHeight - 80);
    return { w: availW, h: availH };
  });

  useEffect(() => {
    cameraRef.current = { x: 0, y: 0, zoom: targetZoomRef.current, initialized: false };
  }, [level]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const parent = el.parentElement;
    if (!parent) return;

    const measure = () => {
      const rect = parent.getBoundingClientRect();
      const pad = 12;
      const availW = Math.max(200, Math.floor(rect.width) - pad);
      const availH = Math.max(200, Math.floor(rect.height) - pad);
      setViewport((prev) => {
        if (prev.w === availW && prev.h === availH) return prev;
        return { w: availW, h: availH };
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  // Wheel-to-zoom on the canvas. Multiplicative so it feels even across the
  // range. Non-passive listener (needed to preventDefault page scroll).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0015);
      const next = clamp(targetZoomRef.current * factor, minZoom, maxZoom);
      if (Math.abs(next - targetZoomRef.current) < 0.0005) return;
      onZoomChange(next);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [minZoom, maxZoom, onZoomChange]);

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

      // Lerp zoom first — the world viewport depends on it.
      const zoomK = 14;
      if (!cameraRef.current.initialized) {
        cameraRef.current.zoom = targetZoomRef.current;
      } else {
        const alphaZ = 1 - Math.exp(-dt * zoomK);
        cameraRef.current.zoom +=
          (targetZoomRef.current - cameraRef.current.zoom) * alphaZ;
      }
      const z = cameraRef.current.zoom;

      // World-space viewport (how many world pixels we can see).
      const wvw = vw / z;
      const wvh = vh / z;

      // Target camera top-left in world pixels. Center the world on any axis
      // where the viewport covers more world than exists; otherwise follow
      // the player and clamp to world bounds.
      const targetX =
        worldWidth <= wvw
          ? -(wvw - worldWidth) / 2
          : clamp(player.x - wvw / 2, 0, worldWidth - wvw);
      const targetY =
        worldHeight <= wvh
          ? -(wvh - worldHeight) / 2
          : clamp(player.y - wvh / 2, 0, worldHeight - wvh);

      if (!cameraRef.current.initialized) {
        cameraRef.current.x = targetX;
        cameraRef.current.y = targetY;
        cameraRef.current.initialized = true;
      } else {
        const posK = 10;
        const alphaP = 1 - Math.exp(-dt * posK);
        cameraRef.current.x += (targetX - cameraRef.current.x) * alphaP;
        cameraRef.current.y += (targetY - cameraRef.current.y) * alphaP;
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
          zoom: z,
        },
        inputSourceRef.current,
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
