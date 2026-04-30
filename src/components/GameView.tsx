import { useEffect, useRef } from "react";
import type { GameRuntimeState, LevelDefinition } from "../types";
import { TILE_SIZE } from "../engine/GameEngine";
import { render } from "../engine/Renderer";

interface Props {
  level: LevelDefinition;
  state: GameRuntimeState;
  highlightedNpc: string | null;
}

export function GameView({ level, state, highlightedNpc }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const highlightRef = useRef(highlightedNpc);
  stateRef.current = state;
  highlightRef.current = highlightedNpc;

  const width = level.tiles[0].length * TILE_SIZE;
  const height = level.tiles.length * TILE_SIZE;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const frame = (t: number) => {
      render(ctx, level, stateRef.current, highlightRef.current, t);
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
