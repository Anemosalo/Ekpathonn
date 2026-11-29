import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT } from "../theme";

// One short caption line, lower left. A coloured tick instead of a leader line.
// Lives inside a <Sequence>: frame 0 is when it appears.
export const Caption: React.FC<{
  text: string;
  detail?: string;
  tag?: string;
  color?: string;
  durationSec: number;
  left?: number;
  bottom?: number;
  size?: number;
  plate?: boolean; // dark backing, for captions over bright footage
}> = ({ text, detail, tag, color = C.ink, durationSec, left = 120, bottom = 104, size = 44, plate = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const end = durationSec * fps;
  const ease = Easing.bezier(0.16, 1, 0.3, 1);
  const inP = interpolate(frame, [0, 0.35 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const outP = interpolate(frame, [end - 0.22 * fps, end], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <div
      style={{
        position: "absolute",
        left,
        bottom,
        display: "flex",
        alignItems: "center",
        gap: 20,
        fontFamily: FONT,
        color: C.ink,
        opacity: inP * outP,
        translate: `0px ${(1 - inP) * 14}px`,
        ...(plate
          ? {
              background: "rgba(5,6,7,0.78)",
              padding: "16px 24px 16px 18px",
              borderRadius: 14,
              boxShadow: `0 0 0 1px ${C.hair}`,
            }
          : {}),
      }}
    >
      <div
        style={{
          width: 6,
          height: size * 1.05,
          borderRadius: 3,
          background: color,
          scale: `1 ${inP}`,
          boxShadow: color === C.ink ? "none" : `0 0 18px ${color}`,
        }}
      />
      <div style={{ fontSize: size, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1 }}>{text}</div>
      {detail ? (
        <div style={{ fontSize: size, fontWeight: 400, letterSpacing: "-0.02em", lineHeight: 1, color: C.mute }}>
          {detail}
        </div>
      ) : null}
      {tag ? (
        <div
          style={{
            fontSize: size * 0.42,
            fontWeight: 600,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            color: C.mute,
            border: `1.5px solid ${C.faint}`,
            borderRadius: 999,
            padding: "8px 14px 7px",
          }}
        >
          {tag}
        </div>
      ) : null}
    </div>
  );
};
