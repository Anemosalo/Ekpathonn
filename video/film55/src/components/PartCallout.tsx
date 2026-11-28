import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT } from "../theme";

// A part's callout for the exploded view: its number (matching the marker on the
// exploded hold), its name, and one short line about what it does for the user.
// Lives inside a <Sequence>: frame 0 is when it appears.
export const PartCallout: React.FC<{
  n: number;
  name: string;
  does: string;
  durationSec: number;
  color?: string;
  side?: "left" | "right"; // right when the part's effect fills the lower left
}> = ({ n, name, does, durationSec, color = C.ink, side = "left" }) => {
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
        ...(side === "left" ? { left: 120 } : { right: 120, flexDirection: "row-reverse" as const, textAlign: "right" as const }),
        bottom: 104,
        display: "flex",
        alignItems: "flex-start",
        gap: 22,
        fontFamily: FONT,
        color: C.ink,
        opacity: inP * outP,
        translate: `0px ${(1 - inP) * 14}px`,
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          boxSizing: "border-box",
          border: `2px solid ${color}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 21,
          fontWeight: 600,
          marginTop: 4,
          flex: "none",
        }}
      >
        {n}
      </div>
      <div>
        <div style={{ fontSize: 48, fontWeight: 600, letterSpacing: "-0.025em", lineHeight: 1.05 }}>{name}</div>
        <div style={{ fontSize: 28, color: C.mute, marginTop: 10, lineHeight: 1.3, maxWidth: 900 }}>{does}</div>
      </div>
    </div>
  );
};
