import React from "react";
import { AbsoluteFill, Audio, Easing, Freeze, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { EchoScene } from "../components/EchoScene";
import { Subtitles } from "../components/Subtitles";
import NARRATION from "../narration-act1.json";
import DURATIONS from "../../public/vo/durations.json";
import { C } from "../theme";
import { HALL } from "../timeline";

// Act 1: the hall walk, split screen. "What you see" on the left is the Blender render
// (hall_end.mp4: the left view on its own, full frame; see ../../hall/render_end.sh).
// "What they hear" on the right is drawn live (EchoScene). The divider, the titles and the
// legend are drawn here as ../../hall/composite.py drew them.
// Into Act 2, sound takes over: the divider slides left until the sound pane fills the
// frame, then the pane pulls together into one point of light, which Act 2 picks up as the
// glint on the glasses' forward sensor. The sound is hall.mp4's own, untouched.

const W = 1920;
const H = 1080;
const HALF_W = W / 2;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = (a: number) => {
  const t = Math.min(1, Math.max(0, a));
  return t * t * (3 - 2 * t);
};

// hall_end.mp4: render frames from..to of the left ("real") view, 30 fps.
const LEFT = { from: 196, to: 429 };

// The hand-over to Act 2, in seconds from the start of Act 1. It sets off on the stairs
// beep at render frame 400.
export const HANDOVER = {
  slide: [400 / HALL.fps - HALL.srcIn, 0.5], // the divider slides left: [start, length]
  gather: [7.2, 0.32], // the pane pulls together into the point
  // Where the point lands: the forward sensor on screen in Act 2's first frames
  // (film.html draws the glint on the sensor itself; this only has to meet it).
  point: [759, 541],
} as const;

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
  const idx = Math.min(LEFT.to, Math.max(LEFT.from, i)) - LEFT.from;
  return (
    <div style={{ position: "absolute", left: -HALF_W / 2, top: 0, width: W, height: H, opacity }}>
      <Freeze frame={0}>
        <OffthreadVideo
          src={staticFile("hall_end.mp4")}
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

// slide: 0 split screen .. 1 the sound pane fills the frame.
const Labels: React.FC<{ p: number; slide: number }> = ({ p, slide }) => {
  const title = ease((p - 50) / 20);
  const legend = (220 / 255) * ease((p - 60) / 20) * (1 - ease(slide / 0.6));
  return (
    <>
      <Title text="Τι βλέπετε εσείς" cx={HALF_W / 2} opacity={title * (1 - ease(slide / 0.25))} />
      {/* it rides to the centre with the pane, and is gone before the pane gathers */}
      <Title text="Τι ακούνε αυτοί" cx={HALF_W * (1.5 - 0.5 * slide)} opacity={title * (1 - ease((slide - 0.75) / 0.25))} />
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

// The narration (src/narration-act1.json, cut by `npm run voice:take`): one short line per
// hazard, said where the beeps leave room. Where a line has to sit on the beeps, they dip
// while it plays (60 ms in, 200 ms back) by its `duck` (dB): measured so the beeps sit about
// 3 dB under the voice, never more than 12 dB down, so both are heard.
const VOICE = 1.0; // the lines are already at Act 3's narration level (cut-voice.mjs `boost`)
const VOICED = NARRATION.map((l) => ({ a: l.at, b: l.at + (DURATIONS as Record<string, number>)[l.id], g: Math.pow(10, l.duck / 20) }));
const duckAt = (t: number) => {
  let gain = 1;
  for (const { a, b, g } of VOICED) {
    const w = Math.min(interpolate(t, [a - 0.06, a], [0, 1], clamp), interpolate(t, [b, b + 0.2], [1, 0], clamp));
    gain = Math.min(gain, 1 - (1 - g) * w);
  }
  return gain;
};

// Subtitles for the narration: each line shows while it's spoken and a beat after, until the
// next line starts.
const SUBTITLES = VOICED.map((v, i) => ({
  at: v.a,
  until: Math.min(v.b + 0.3, VOICED[i + 1]?.a ?? Infinity),
  text: NARRATION[i].text,
}));

export const Act1: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const p = (HALL.srcIn + t) * HALL.fps; // position in render frames
  const [slideAt, slideLen] = HANDOVER.slide;
  const [gatherAt, gatherLen] = HANDOVER.gather;
  const [px, py] = HANDOVER.point;
  const slide = interpolate(t, [slideAt, slideAt + slideLen], [0, 1], { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  const gather = interpolate(t, [gatherAt, gatherAt + gatherLen], [0, 1], { ...clamp, easing: Easing.bezier(0.5, 0, 0.9, 0.4) });
  const dividerX = HALF_W * (1 - slide);
  // The point of light: stairs red as the pane gathers into it, cooling to the sensor's white.
  const glow = ease(gather / 0.6) * (1 - ease((t - gatherAt - gatherLen) / 0.2));
  const cool = ease((t - gatherAt - gatherLen * 0.7) / 0.2);
  const dot = `rgb(${255}, ${Math.round(60 + 180 * cool)}, ${Math.round(50 + 205 * cool)})`;
  // the beeps fade as they did before: from just after the stairs beep, over 0.6 s
  const fadeFrom = (slideAt + 0.1) * fps;
  const fadeTo = Math.min(dur - HALL.xfadeOut * fps, (slideAt + 0.7) * fps);

  return (
    <AbsoluteFill style={{ opacity: interpolate(frame, [0, 0.3 * fps], [0, 1], clamp) }}>
      {gather < 1 ? (
        <AbsoluteFill
          style={{
            backgroundColor: C.bg,
            transformOrigin: `${px}px ${py}px`,
            scale: String(1 - gather),
            opacity: 1 - ease((gather - 0.55) / 0.45),
          }}
        >
          <SeeSide p={p} />
          <div style={{ position: "absolute", left: dividerX, top: 0, width: W - dividerX, height: H, overflow: "hidden", background: "#000" }}>
            {/* the pane shows the centre of its own full-frame view, as in composite.py, and all of it once it fills the frame */}
            <EchoScene f={p} style={{ left: (-HALF_W / 2) * (1 - slide) }} />
          </div>
          <div
            style={{
              position: "absolute",
              left: dividerX - 1.5,
              top: 0,
              width: 3,
              height: H,
              background: "rgba(255,255,255,0.78)",
              opacity: 1 - ease((slide - 0.8) / 0.2),
            }}
          />
          <Labels p={p} slide={slide} />
        </AbsoluteFill>
      ) : null}
      {glow > 0 ? (
        <div
          style={{
            position: "absolute",
            left: px - 90,
            top: py - 90,
            width: 180,
            height: 180,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${dot} 0%, ${dot} 3%, rgba(255,255,255,0) 62%)`,
            opacity: glow,
            mixBlendMode: "screen",
            scale: String(0.35 + 0.65 * (1 - ease(gather))),
          }}
        />
      ) : null}
      {/* The beeps: hall.mp4's own, made again with the wall tone louder (../../hall/synth_beeps.py).
          They dip under each spoken line and come straight back. */}
      <Audio
        src={staticFile("sfx/hall_beeps.wav")}
        trimBefore={Math.round(HALL.srcIn * fps)}
        volume={(f) => interpolate(f, [0, 0.2 * fps, fadeFrom, fadeTo], [0, 1, 1, 0], clamp) * duckAt(f / fps)}
      />
      <Subtitles lines={SUBTITLES} />
      {NARRATION.map((line) => (
        <Sequence key={line.id} name={`Voice · ${line.id}`} from={Math.round(line.at * fps)}>
          <Audio src={staticFile(`vo/${line.id}.wav`)} volume={VOICE} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
