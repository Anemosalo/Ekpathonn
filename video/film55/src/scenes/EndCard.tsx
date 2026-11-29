import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Dial, DIAL_BOX } from "../components/Dial";
import { C, FONT } from "../theme";
import { END } from "../timeline";
import { MARK } from "./FieldTest";

// Starts exactly where Act 3's dial lands: the mark, centred. It slides left as the
// wordmark wipes in. One soft pulse lands on the mark (the film's own end-card sound).
export const EndCard: React.FC<{ durationSec: number }> = ({ durationSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const ease = Easing.bezier(0.16, 1, 0.3, 1);
  const inOut = Easing.bezier(0.65, 0, 0.35, 1);

  const ringD = 126; // visible ring diameter at logo scale
  const gap = 40;
  const wordW = 452; // "Compass" at 112 px, measured in the render
  const lockupW = ringD + gap + wordW;
  const markTargetX = 960 - lockupW / 2 + ringD / 2;

  const slide = interpolate(t, [0.25, 1.0], [0, 1], { ...clamp, easing: inOut });
  const cx = MARK.cx + (markTargetX - MARK.cx) * slide;
  const cy = MARK.cy + (500 - MARK.cy) * slide;

  const wipe = interpolate(t, [0.55, 1.2], [0, 100], { ...clamp, easing: ease });
  const tag = interpolate(t, [1.05, 1.5], [0, 1], { ...clamp, easing: ease });
  const sub = interpolate(t, [1.6, 2.05], [0, 1], { ...clamp, easing: ease });
  const out = interpolate(t, [durationSec - 0.4, durationSec], [1, 0], clamp);

  const pulse = interpolate(t, [END.pulseAt, END.pulseAt + 0.9], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, opacity: out }}>
      <div
        style={{
          position: "absolute",
          left: cx - ringD / 2,
          top: cy - ringD / 2,
          width: ringD,
          height: ringD,
          borderRadius: ringD,
          boxSizing: "border-box",
          border: `2px solid ${C.wall}`,
          scale: `${1 + pulse * 1.4}`,
          opacity: (1 - pulse) * 0.7 * (pulse > 0 ? 1 : 0),
        }}
      />
      <Dial
        t={t}
        arcs={[]}
        listen={0}
        morph={1}
        style={{
          position: "absolute",
          left: cx - DIAL_BOX / 2,
          top: cy - DIAL_BOX / 2,
          scale: `${MARK.scale}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: cx + ringD / 2 + gap,
          top: cy - 64,
          fontFamily: FONT,
          clipPath: `inset(0 ${100 - wipe}% 0 0)`,
        }}
      >
        <div style={{ fontSize: 112, fontWeight: 700, letterSpacing: "-0.035em", color: C.ink, lineHeight: 1 }}>
          Compass
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: cx + ringD / 2 + gap + 4,
          top: cy + 62,
          fontFamily: FONT,
          fontSize: 38,
          fontWeight: 450,
          color: "rgba(242,244,247,0.86)",
          opacity: tag,
          translate: `0px ${(1 - tag) * 10}px`,
        }}
      >
        See with sound.
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 668,
          textAlign: "center",
          fontFamily: FONT,
          fontSize: 24,
          letterSpacing: "0.04em",
          color: C.mute,
          opacity: sub,
        }}
      >
        Works with the white cane · hazard sounds run offline
      </div>
    </AbsoluteFill>
  );
};
