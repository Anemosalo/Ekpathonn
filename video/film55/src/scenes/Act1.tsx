import React from "react";
import { AbsoluteFill, Audio, Easing, Freeze, interpolate, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { EchoScene } from "../components/EchoScene";
import { C } from "../theme";
import { HALL } from "../timeline";

// Act 1: the hall walk, split screen to the end. "What you see" on the left is the Blender
// render: hall.mp4 up to render frame END_LEFT.from, then hall_end.mp4, the same camera
// rendered again for the last seconds (hall.mp4 wiped its left view away there; see
// ../../hall/render_end.sh). "What they hear" on the right is drawn live (EchoScene).
// The divider, the titles and the legend are drawn here as ../../hall/composite.py drew
// them. On a stairs beep, one white ring sweeps out over both halves and washes Act 1 to
// dark, and the glasses (Act 2) light up out of it. The sound is hall.mp4's own.

const W = 1920;
const H = 1080;
const HALF_W = W / 2;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = (a: number) => {
  const t = Math.min(1, Math.max(0, a));
  return t * t * (3 - 2 * t);
};

// hall_end.mp4: render frames from..to of the left ("real") view, full frame, 30 fps.
const END_LEFT = { from: 348, to: 429, switchAt: 352 };
// The closing wave: it sets off on the stairs beep at render frame 400, from the divider.
const WAVE = { at: 400, dur: 0.7, cx: HALF_W, cy: 640 };
// far enough that the mask's soft edge (320 px) has passed every corner when the wave ends
const WAVE_REACH = Math.hypot(HALF_W, WAVE.cy) + 360;

const HELVETICA = 'Helvetica, Arial, sans-serif';
const LEGEND: [keyof typeof DOT, string][] = [
  ["drop", "edge / drop: high tone"],
  ["object", "object: mid pulse"],
  ["wall", "wall: low hum"],
];
const DOT = { drop: "rgb(255,60,50)", object: "rgb(255,160,40)", wall: "rgb(90,150,255)" } as const;

// One frame of the left view, by render frame index. composite.py shows the centre of the
// view on the left half, so the full-frame render sits half a pane to the left.
const SeeFrame: React.FC<{ i: number; opacity: number }> = ({ i, opacity }) => {
  const { fps } = useVideoConfig();
  const late = i >= END_LEFT.switchAt;
  const idx = late ? Math.min(END_LEFT.to, i) - END_LEFT.from : Math.min(HALL.frames - 1, Math.max(0, i));
  return (
    <div style={{ position: "absolute", left: late ? -HALF_W / 2 : 0, top: 0, width: W, height: H, opacity }}>
      <Freeze frame={0}>
        <OffthreadVideo
          src={staticFile(late ? "hall_end.mp4" : "hall.mp4")}
          trimBefore={Math.round((idx / HALL.fps) * fps)}
          muted
          style={{ width: W, height: H }}
        />
      </Freeze>
    </div>
  );
};

// The left half: each 60 fps frame is a soft blend of the nearby render frames (a tent
// filter two render frames wide), as the film has always done for the 30 fps render.
const tapsAt = (p: number): [number, number][] => {
  const n = Math.floor(p + 1e-6);
  return p - n > 0.25
    ? [[n, 0.375], [n + 1, 0.375], [n - 1, 0.125], [n + 2, 0.125]]
    : [[n, 0.5], [n - 1, 0.25], [n + 1, 0.25]];
};

const SeeSide: React.FC<{ p: number }> = ({ p }) => {
  let acc = 0;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: HALF_W, height: H, overflow: "hidden" }}>
      {tapsAt(p).map(([i, w]) => {
        acc += w;
        return <SeeFrame key={i} i={i} opacity={w / acc} />;
      })}
    </div>
  );
};

const Title: React.FC<{ text: string; cx: number; opacity: number }> = ({ text, cx, opacity }) =>
  opacity > 0 ? (
    <div
      style={{
        position: "absolute",
        left: cx,
        top: 52,
        translate: "-50% 0",
        fontFamily: HELVETICA,
        fontSize: 34,
        lineHeight: "34px",
        color: "#fff",
        whiteSpace: "nowrap",
        opacity,
        textShadow: "2px 2px 0 rgba(0,0,0,0.7)",
      }}
    >
      {text}
    </div>
  ) : null;

const Labels: React.FC<{ p: number }> = ({ p }) => {
  const title = ease((p - 50) / 20);
  const legend = (220 / 255) * ease((p - 60) / 20);
  // hall.mp4 has "WHAT YOU SEE" baked in; the late render doesn't, so it's drawn here as
  // soon as any of the blend comes from the late render.
  const late = tapsAt(p).reduce((s, [i, w]) => s + (i >= END_LEFT.switchAt ? w : 0), 0);
  return (
    <>
      {/* full strength over the blend: the baked title underneath is the same text in the same place */}
      <Title text="WHAT YOU SEE" cx={HALF_W / 2} opacity={late > 0 ? title : 0} />
      <Title text="WHAT THEY HEAR" cx={HALF_W * 1.5} opacity={title} />
      {legend > 0 ? (
        <div
          style={{
            position: "absolute",
            left: HALF_W,
            right: 0,
            bottom: 0,
            height: 104,
            background: `rgba(0,0,0,${legend * 0.6})`,
            display: "flex",
            alignItems: "flex-start",
            gap: 44,
            paddingLeft: 40,
            paddingTop: 24,
            boxSizing: "border-box",
            whiteSpace: "nowrap",
            fontFamily: HELVETICA,
            fontSize: 24,
            lineHeight: "24px",
            color: `rgba(230,230,230,${legend})`,
          }}
        >
          {LEGEND.map(([cat, text]) => (
            <div key={cat} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
              <div style={{ width: 18, height: 18, marginTop: 6, borderRadius: 9, background: DOT[cat], opacity: legend }} />
              <div>{text}</div>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
};

export const Act1: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const x = HALL.xfadeOut * fps;
  const p = (HALL.srcIn + frame / fps) * HALL.fps; // position in render frames
  // The closing wave: 0 before it sets off, 1 once it has left the frame.
  const waveFrom = (WAVE.at / HALL.fps - HALL.srcIn) * fps;
  const u = interpolate(frame, [waveFrom, waveFrom + WAVE.dur * fps], [0, 1], { ...clamp, easing: Easing.bezier(0.25, 0.6, 0.3, 1) });
  const R = u * WAVE_REACH;
  // Behind the wave, Act 1 is gone: it washes to dark from the divider outwards.
  const mask =
    u > 0 ? `radial-gradient(circle at ${WAVE.cx}px ${WAVE.cy}px, transparent ${Math.max(0, R - 320)}px, black ${R - 10}px)` : undefined;

  return (
    <AbsoluteFill style={{ opacity: interpolate(frame, [0, 0.3 * fps], [0, 1], clamp) }}>
      <AbsoluteFill style={{ backgroundColor: C.bg, maskImage: mask, WebkitMaskImage: mask }}>
        <SeeSide p={p} />
        <div style={{ position: "absolute", left: HALF_W, top: 0, width: HALF_W, height: H, overflow: "hidden", background: "#000" }}>
          {/* the pane shows the centre of its own full-frame view, as in composite.py */}
          <EchoScene f={p} style={{ left: -HALF_W / 2 }} />
        </div>
        <div style={{ position: "absolute", left: HALF_W - 1.5, top: 0, width: 3, height: H, background: "rgba(255,255,255,0.78)" }} />
        <Labels p={p} />
      </AbsoluteFill>
      {u > 0 && u < 1 ? (
        <div
          style={{
            position: "absolute",
            left: WAVE.cx - R,
            top: WAVE.cy - R,
            width: 2 * R,
            height: 2 * R,
            borderRadius: "50%",
            border: "2px solid rgba(240,244,250,0.95)",
            boxShadow: "0 0 28px 6px rgba(200,220,255,0.5), inset 0 0 90px 10px rgba(200,220,255,0.16)",
            boxSizing: "border-box",
            opacity: 1 - ease((u - 0.8) / 0.2),
          }}
        />
      ) : null}
      <Audio
        src={staticFile("hall.mp4")}
        trimBefore={Math.round(HALL.srcIn * fps)}
        // the beeps stop with the wave
        volume={(f) => interpolate(f, [0, 0.2 * fps, waveFrom + 0.1 * fps, Math.min(dur - x, waveFrom + WAVE.dur * fps)], [0, 1, 1, 0], clamp)}
      />
    </AbsoluteFill>
  );
};
