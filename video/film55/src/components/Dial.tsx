import React from "react";
import { C, FONT } from "../theme";

// Minimal direction dial: one hairline ring, a dot for him, a notch for "ahead",
// and a single arc where he says the sound is. `morph` 0 -> 1 turns it into the
// Compass mark (bold ring, blue forward wedge, white dot) for the end card.
// Drawn in a 400×400 box; the ring is 300 px across at scale 1.

export type Arc = {
  color: string;
  bearing: number; // 0 = ahead, + = right
  strength: number; // 0..1
  grow: number; // 0..1 landing
  pulse: number; // 0..1 how much it breathes with the sound
  rate: number; // breaths per second
};

export const DIAL_BOX = 400;
const R = 150;
const CX = 200;
const CY = 200;

const polar = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
};

const arcPath = (r: number, from: number, to: number) => {
  const [x0, y0] = polar(r, from);
  const [x1, y1] = polar(r, to);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};

const wedgePath = (r: number, half: number) => {
  const [x0, y0] = polar(r, -half);
  const [x1, y1] = polar(r, half);
  return `M ${CX} ${CY} L ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1} Z`;
};

export const Dial: React.FC<{
  t: number;
  arcs: Arc[];
  listen: number;
  morph: number;
  style?: React.CSSProperties;
}> = ({ t, arcs, listen, morph, style }) => {
  const dial = 1 - morph;
  const ph = (t * 0.9) % 1;
  return (
    <svg viewBox={`0 0 ${DIAL_BOX} ${DIAL_BOX}`} width={DIAL_BOX} height={DIAL_BOX} style={{ overflow: "visible", ...style }}>
      {/* the logo's forward wedge */}
      <path d={wedgePath(R - 22, 28)} fill={C.wall} opacity={morph} />

      <circle
        cx={CX}
        cy={CY}
        r={R}
        fill="none"
        stroke={C.ink}
        strokeOpacity={0.22 + 0.78 * morph}
        strokeWidth={1.5 + 7.5 * morph}
      />

      {/* "ahead" notch */}
      <g opacity={dial}>
        <line x1={CX} y1={CY - R - 8} x2={CX} y2={CY - R - 18} stroke={C.ink} strokeOpacity={0.7} strokeWidth={2} strokeLinecap="round" />
        <text x={CX} y={CY - R - 30} textAnchor="middle" fontFamily={FONT} fontSize={15} fontWeight={500} fill={C.mute}>
          ahead
        </text>
      </g>

      {arcs.map((a, i) => {
        const half = 16 * a.grow;
        if (a.strength <= 0.001 || half < 0.3) return null;
        const breath = 1 - a.pulse * 0.35 * (0.5 + 0.5 * Math.cos(2 * Math.PI * a.rate * t));
        return (
          <path
            key={i}
            d={arcPath(R, a.bearing - half, a.bearing + half)}
            fill="none"
            stroke={a.color}
            strokeWidth={7}
            strokeLinecap="round"
            opacity={a.strength * breath}
          />
        );
      })}

      {/* he hears something: one soft ring from the dot */}
      <circle cx={CX} cy={CY} r={10 + ph * 46} fill="none" stroke={C.ink} strokeWidth={1.5} opacity={listen * (1 - ph) * 0.5} />

      {/* him */}
      <circle cx={CX} cy={CY} r={6 + 3 * morph} fill={C.ink} />
    </svg>
  );
};
