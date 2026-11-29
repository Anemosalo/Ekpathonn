import React from "react";
import { AbsoluteFill, Easing, interpolate, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C } from "../theme";
import { ACT3 } from "../timeline";

// Act 3: the team's wide try-out film (1920 x 1080), as it is, full frame.
// Into it from Act 2: Act 2 has already settled to the film's dark ground, and Act 3 opens on
// its own dark title card, so the hand-over is dark to dark. Act 3 comes up in 0.35 s with a
// slight settle (1.5% scale), and its sound comes in over the first 0.08 s, so its first word
// (0.2 s in) is whole.
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const Act3: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const u = interpolate(frame, [0, 0.35 * fps], [0, 1], { ...clamp, easing: Easing.bezier(0.2, 0, 0, 1) });
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <AbsoluteFill style={{ opacity: u, scale: String(1.015 - 0.015 * u) }}>
        <OffthreadVideo
          src={staticFile(ACT3.src)}
          style={{ width: "100%", height: "100%" }}
          volume={(f) => interpolate(f, [0, 0.08 * fps], [0, 1], clamp)}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
