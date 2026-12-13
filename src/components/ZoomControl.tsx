interface Props {
  zoom: number;
  onZoom: (z: number) => void;
  stops: number[];
  className?: string;
}

// Shared zoom pill used by the editor and the in-game camera. The current
// `zoom` can be any value (the game lerps continuously via the wheel); step
// buttons snap to the nearest entry in `stops`.
export function ZoomControl({ zoom, onZoom, stops, className }: Props) {
  const step = (dir: 1 | -1) => {
    const near = nearestStop(stops, zoom);
    const next = Math.max(0, Math.min(stops.length - 1, near + dir));
    onZoom(stops[next]);
  };
  const atMin = zoom <= stops[0] + 0.001;
  const atMax = zoom >= stops[stops.length - 1] - 0.001;
  return (
    <div
      className={`zoom-pill${className ? ` ${className}` : ""}`}
      role="group"
      aria-label="Zoom"
    >
      <button
        type="button"
        onClick={() => step(-1)}
        disabled={atMin}
        title="Zoom out"
        aria-label="Zoom out"
      >
        −
      </button>
      <button
        type="button"
        className="zoom-pill-label"
        onClick={() => onZoom(1)}
        title="Reset zoom to 100%"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        onClick={() => step(1)}
        disabled={atMax}
        title="Zoom in"
        aria-label="Zoom in"
      >
        +
      </button>
    </div>
  );
}

function nearestStop(stops: number[], zoom: number): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const d = Math.abs(stops[i] - zoom);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}
