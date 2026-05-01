import { useEffect, useState } from "react";
import type { Mood, NPCEntity } from "../types";

type NPCDefinition = NPCEntity;

interface Props {
  npc: NPCDefinition;
  mood: Mood;
  speaking: boolean; // animate the mouth
}

// SVG-based portrait. Same structural face for all NPCs; identity comes from theme colors,
// hair shape (deterministic per NPC id), and mood-driven eye/brow/mouth positions.
export function NPCPortrait({ npc, mood, speaking }: Props) {
  // Mouth phase animates only while `speaking`.
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!speaking) {
      setPhase(0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      setPhase(((t - start) / 120) % 4);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speaking]);

  const eyes = eyesForMood(mood);
  const brows = browsForMood(mood);
  const mouth = mouthForMood(mood, phase, speaking);
  const hairShape = hairShapeFor(npc.id);

  return (
    <svg viewBox="0 0 200 240" className="portrait">
      <defs>
        <radialGradient id={`bg-${npc.id}`} cx="50%" cy="40%" r="70%">
          <stop offset="0%" stopColor={withAlpha(npc.theme.primary, 0.5)} />
          <stop offset="100%" stopColor="#1a1612" />
        </radialGradient>
      </defs>

      {/* Background */}
      <rect width="200" height="240" fill={`url(#bg-${npc.id})`} />

      {/* Shoulders / body */}
      <path
        d="M 30 240 Q 30 175 100 175 Q 170 175 170 240 Z"
        fill={npc.theme.primary}
      />
      <path
        d="M 30 240 Q 30 175 100 175 Q 170 175 170 240 Z"
        fill="rgba(0,0,0,0.15)"
        clipPath="inset(50% 0 0 0)"
      />

      {/* Neck */}
      <rect x="88" y="155" width="24" height="25" fill={shade(npc.theme.skin, -0.15)} />

      {/* Head */}
      <ellipse cx="100" cy="110" rx="55" ry="62" fill={npc.theme.skin} />
      {/* Cheek shadow */}
      <ellipse
        cx="100"
        cy="125"
        rx="55"
        ry="48"
        fill="rgba(0,0,0,0.06)"
      />

      {/* Hair */}
      {hairShape(npc.theme.accent)}

      {/* Eyes */}
      <g>{eyes}</g>

      {/* Eyebrows */}
      <g stroke={npc.theme.accent} strokeWidth="3" strokeLinecap="round" fill="none">
        {brows}
      </g>

      {/* Mouth */}
      <g>{mouth}</g>
    </svg>
  );
}

function eyesForMood(mood: Mood) {
  const baseY = 105;
  const open = (cx: number) => (
    <g key={cx}>
      <ellipse cx={cx} cy={baseY} rx="7" ry="9" fill="#fff" />
      <circle cx={cx} cy={baseY + 1} r="3.5" fill="#1a1612" />
    </g>
  );
  const narrow = (cx: number) => (
    <g key={cx}>
      <ellipse cx={cx} cy={baseY} rx="7" ry="4" fill="#fff" />
      <circle cx={cx} cy={baseY} r="2.5" fill="#1a1612" />
    </g>
  );
  const wide = (cx: number) => (
    <g key={cx}>
      <ellipse cx={cx} cy={baseY} rx="9" ry="11" fill="#fff" />
      <circle cx={cx} cy={baseY} r="3.5" fill="#1a1612" />
    </g>
  );

  switch (mood) {
    case "suspicious":
    case "annoyed":
      return [narrow(78), narrow(122)];
    case "surprised":
      return [wide(78), wide(122)];
    case "happy":
      // Smiling eyes — arcs.
      return [
        <path
          key="l"
          d="M 71 105 Q 78 100 85 105"
          stroke="#1a1612"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />,
        <path
          key="r"
          d="M 115 105 Q 122 100 129 105"
          stroke="#1a1612"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />,
      ];
    case "thinking":
      return [
        <g key="l">
          <ellipse cx="78" cy={baseY} rx="7" ry="9" fill="#fff" />
          <circle cx="80" cy={baseY + 1} r="3.5" fill="#1a1612" />
        </g>,
        <g key="r">
          <ellipse cx="122" cy={baseY} rx="7" ry="9" fill="#fff" />
          <circle cx="124" cy={baseY + 1} r="3.5" fill="#1a1612" />
        </g>,
      ];
    default:
      return [open(78), open(122)];
  }
}

function browsForMood(mood: Mood) {
  switch (mood) {
    case "suspicious":
      return (
        <>
          <path d="M 68 88 L 88 92" />
          <path d="M 132 92 L 112 88" />
        </>
      );
    case "annoyed":
      return (
        <>
          <path d="M 68 92 L 88 87" />
          <path d="M 132 87 L 112 92" />
        </>
      );
    case "surprised":
      return (
        <>
          <path d="M 68 84 Q 78 78 88 84" />
          <path d="M 112 84 Q 122 78 132 84" />
        </>
      );
    case "happy":
      return (
        <>
          <path d="M 68 88 Q 78 84 88 88" />
          <path d="M 112 88 Q 122 84 132 88" />
        </>
      );
    case "thinking":
      return (
        <>
          <path d="M 68 90 L 88 86" />
          <path d="M 112 88 L 132 88" />
        </>
      );
    default:
      return (
        <>
          <path d="M 68 88 L 88 88" />
          <path d="M 112 88 L 132 88" />
        </>
      );
  }
}

function mouthForMood(mood: Mood, phase: number, speaking: boolean) {
  const cx = 100;
  const cy = 145;
  // Mouth amplitude when speaking — cycles 0..6 px tall.
  const open = speaking ? Math.abs(Math.sin(phase * Math.PI / 2)) * 6 : 0;

  if (speaking) {
    return (
      <ellipse
        cx={cx}
        cy={cy}
        rx="11"
        ry={Math.max(2, open)}
        fill="#3a1810"
      />
    );
  }

  switch (mood) {
    case "happy":
      return (
        <path
          d={`M ${cx - 14} ${cy - 2} Q ${cx} ${cy + 10} ${cx + 14} ${cy - 2}`}
          stroke="#3a1810"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      );
    case "annoyed":
      return (
        <path
          d={`M ${cx - 12} ${cy + 4} Q ${cx} ${cy - 2} ${cx + 12} ${cy + 4}`}
          stroke="#3a1810"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      );
    case "surprised":
      return <ellipse cx={cx} cy={cy} rx="6" ry="9" fill="#3a1810" />;
    case "thinking":
      return (
        <path
          d={`M ${cx - 8} ${cy} L ${cx + 10} ${cy - 2}`}
          stroke="#3a1810"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      );
    case "suspicious":
      return (
        <path
          d={`M ${cx - 10} ${cy} L ${cx + 10} ${cy + 1}`}
          stroke="#3a1810"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      );
    default:
      return (
        <path
          d={`M ${cx - 11} ${cy} Q ${cx} ${cy + 3} ${cx + 11} ${cy}`}
          stroke="#3a1810"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      );
  }
}

// Distinctive hair shapes per NPC so portraits feel different even with shared structure.
function hairShapeFor(npcId: string) {
  if (npcId === "yael") {
    // Long wavy hair past shoulders.
    return (color: string) => (
      <path
        d="M 45 95 Q 40 60 100 50 Q 160 60 155 95 Q 168 130 165 175 Q 145 165 140 145 Q 130 110 100 110 Q 70 110 60 145 Q 55 165 35 175 Q 32 130 45 95 Z"
        fill={color}
      />
    );
  }
  if (npcId === "nurit") {
    // Short bob.
    return (color: string) => (
      <path
        d="M 45 95 Q 42 58 100 52 Q 158 58 155 95 Q 152 115 148 122 L 148 105 Q 100 95 52 105 L 52 122 Q 48 115 45 95 Z"
        fill={color}
      />
    );
  }
  if (npcId === "tamar") {
    // Pulled back with a band — small bun visible behind head.
    return (color: string) => (
      <g>
        <path
          d="M 48 95 Q 45 60 100 54 Q 155 60 152 95 L 152 102 Q 100 92 48 102 Z"
          fill={color}
        />
        <circle cx="100" cy="65" r="14" fill={color} />
      </g>
    );
  }
  // Fallback.
  return (color: string) => (
    <path
      d="M 48 95 Q 45 58 100 52 Q 155 58 152 95 L 152 105 Q 100 95 48 105 Z"
      fill={color}
    />
  );
}

function withAlpha(hex: string, alpha: number) {
  // hex assumed #rrggbb
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function shade(hex: string, amount: number) {
  const r = Math.max(0, Math.min(255, parseInt(hex.slice(1, 3), 16) * (1 + amount)));
  const g = Math.max(0, Math.min(255, parseInt(hex.slice(3, 5), 16) * (1 + amount)));
  const b = Math.max(0, Math.min(255, parseInt(hex.slice(5, 7), 16) * (1 + amount)));
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}
