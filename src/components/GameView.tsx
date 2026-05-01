import { useEffect, useRef } from "react";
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
  const stateRef = useRef(state);
  const highlightRef = useRef(highlightedNpc);
  const objectHighlightRef = useRef(highlightedObject);
  stateRef.current = state;
  highlightRef.current = highlightedNpc;
  objectHighlightRef.current = highlightedObject;

  const width = level.tiles[0].length * TILE_SIZE;
  const height = level.tiles.length * TILE_SIZE;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const frame = (t: number) => {
      render(
        ctx,
        level,
        stateRef.current,
        highlightRef.current,
        objectHighlightRef.current,
        t,
      );
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [level]);

  return (
    <div className="game-view">
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{ width, height }}
      />
    </div>
  );
}
