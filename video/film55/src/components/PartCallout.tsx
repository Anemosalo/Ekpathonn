import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT } from "../theme";

// A part's callout in a close-up: its place in the run ("01 / 05", matching the number on
// the exploded hold), its name, and one short line about what it does for the user.
// It hangs under a rule that the 3D scene draws as the end of the part's leader line
// (public/scene/film.html), at y = CALLOUT.rule, from the frame's side margin inwards.
// Lives inside a <Sequence>: frame 0 is when it appears.
export const CALLOUT = { rule: 812, margin: 120 } as const;

export const PartCallout: React.FC<{
  n: number;
  of: number;
  name: string;
  does: string;
  durationSec: number;
  color?: string;
  side?: "left" | "right"; // right when the part's effect fills the lower left
}> = ({ n, of, name, does, durationSec, color = C.ink, side = "left" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const end = durationSec * fps;
  const ease = Easing.bezier(0.16, 1, 0.3, 1);
  const inP = interpolate(frame, [0.12 * fps, 0.5 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const outP = interpolate(frame, [end - 0.22 * fps, end], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const two = (v: number) => String(v).padStart(2, "0");

  return (
    <div
      style={{
        position: "absolute",
        ...(side === "left" ? { left: CALLOUT.margin } : { right: CALLOUT.margin, textAlign: "right" as const }),
        top: CALLOUT.rule + 20,
        fontFamily: FONT,
        color: C.ink,
        opacity: inP * outP,
        translate: `0px ${(1 - inP) * 10}px`,
      }}
    >
      <div style={{ fontSize: 19, fontWeight: 600, letterSpacing: "0.1em", color, fontVariantNumeric: "tabular-nums" }}>
        {two(n)} <span style={{ color: C.mute }}>/ {two(of)}</span>
      </div>
      <div style={{ fontSize: 44, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.1, marginTop: 8 }}>{name}</div>
      <div style={{ fontSize: 25, color: "#AEB6C4", marginTop: 8, lineHeight: 1.3 }}>{does}</div>
    </div>
  );
};
