import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Caption } from "../components/Caption";
import { GlScene, type Cam, type Shot, type Views } from "../components/GlScene";
import { PartCallout } from "../components/PartCallout";
import { C } from "../theme";
import { ACT2_DUR } from "../timeline";

// Act 2: the Compass Glasses as an exploded-view product video, rendered live from
// ../glasses/scene/explode.js. Whole product -> it comes apart -> numbered hold ->
// one close-up per part (the rest dimmed) -> back together. No iPhone.

// Shot boundaries, in seconds from the start of Act 2.
export const SHOTS = {
  hero: [0, 1.4],
  explode: [1.4, 3.4],
  hold: [3.4, 4.6],
  fwd: [4.6, 6.6],
  down: [6.6, 8.6],
  cam: [8.6, 10.3],
  arm: [10.3, 14.3], // speakers, then battery and electronics: the earpiece gets the longest beat
  armSwitch: 12.65, // inside the arm shot: focus moves from the speakers to the electronics
  together: [14.3, 15.7],
  end: [15.7, ACT2_DUR],
} as const;

// Inside the right arm (the scene's own "arm internals" still).
const ARM: Cam = { tg: [7.8, -0.7, -5.6], dir: [-0.9, 0.36, 0.25], d: 16.5 };
// Exploded-hold markers: [part, number, leader dx, leader dy] in pixels.
const MARKS: NonNullable<Shot["marks"]>["items"] = [
  ["fwd", 1, -70, -60],
  ["down", 2, -80, 50],
  ["cam", 3, 70, -60],
  ["spk", 4, 80, -50],
  ["bat", 5, 80, 55],
];

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const inOut = Easing.bezier(0.65, 0, 0.35, 1);
const ease3 = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const win = (t: number, a: number, b: number, c: number, d: number) =>
  Math.min(interpolate(t, [a, b], [0, 1], clamp), interpolate(t, [c, d], [1, 0], clamp));

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const mixCam = (a: Cam, b: Cam, u: number): Cam => {
  const dir = [0, 1, 2].map((i) => lerp(a.dir[i], b.dir[i], u));
  const n = Math.hypot(dir[0], dir[1], dir[2]);
  return {
    tg: [0, 1, 2].map((i) => lerp(a.tg[i], b.tg[i], u)) as Cam["tg"],
    dir: [dir[0] / n, dir[1] / n, dir[2] / n],
    d: Math.exp(lerp(Math.log(a.d), Math.log(b.d), u)),
  };
};

// Explode amount: linear in time (each part eases inside its own staggered window).
const linAt = (t: number) =>
  interpolate(
    t,
    [SHOTS.explode[0], SHOTS.explode[1], SHOTS.together[0] + 0.3, SHOTS.together[1]],
    [0, 1, 1, 0],
    clamp,
  );

// The overview camera: orbit angle and push, following the explode amount.
const overview = (v: Views, t: number, lin: number): Cam => {
  const E = ease3(lin);
  const az =
    (interpolate(t, [0, SHOTS.hold[1]], [-8, 12], { ...clamp, easing: Easing.bezier(0.33, 0, 0.3, 1) }) +
      interpolate(t, [SHOTS.together[0], SHOTS.end[1]], [0, -8], { ...clamp, easing: inOut })) *
    (Math.PI / 180);
  const [x, y, z] = v.overview.dir;
  const dir: Cam["dir"] = [x * Math.cos(az) + z * Math.sin(az), y, -x * Math.sin(az) + z * Math.cos(az)];
  const push =
    interpolate(t, [0, SHOTS.hero[1]], [2, 0], { ...clamp, easing: Easing.bezier(0.2, 0, 0.3, 1) }) +
    interpolate(t, [SHOTS.end[0], SHOTS.end[1]], [0, -1.2], { ...clamp, easing: inOut });
  return {
    tg: [v.overview.tg[0], v.overview.tg[1] - 0.4 * E, v.overview.tg[2]],
    dir,
    d: lerp(v.overview.dAssembled, v.overview.dExploded, E) + push,
  };
};

// One camera move at a time; the camera holds still while a callout is up.
const cameraAt = (v: Views, t: number, lin: number): Cam => {
  const move = (a: Cam, b: Cam, t0: number, len: number) =>
    mixCam(a, b, interpolate(t, [t0, t0 + len], [0, 1], { ...clamp, easing: inOut }));
  if (t < SHOTS.fwd[0]) return overview(v, t, lin);
  if (t < SHOTS.down[0]) return move(overview(v, SHOTS.fwd[0], 1), v.fwd, SHOTS.fwd[0], 0.7);
  if (t < SHOTS.cam[0]) return move(v.fwd, v.down, SHOTS.down[0], 0.7);
  if (t < SHOTS.arm[0]) return move(v.down, v.cam, SHOTS.cam[0], 0.6);
  if (t < SHOTS.together[0]) return move(v.cam, ARM, SHOTS.arm[0], 0.7);
  return mixCam(ARM, overview(v, t, lin), interpolate(t, [SHOTS.together[0], SHOTS.together[0] + 0.9], [0, 1], { ...clamp, easing: inOut }));
};

const ALL = ["fwd", "down", "cam", "spk", "board", "imu", "bat", "arms", "hinges", "lenses", "frame"];
const focusMap = (lit: string[], half: string[] = []) =>
  Object.fromEntries(ALL.map((k) => [k, lit.includes(k) ? 1 : half.includes(k) ? 0.4 : 0.14]));
const NONE = Object.fromEntries(ALL.map((k) => [k, 1]));

// Which parts are lit in each stretch; changes cross-fade over 0.35 s.
const FOCUS: [number, Record<string, number>][] = [
  [0, NONE],
  [SHOTS.fwd[0], focusMap(["fwd"])],
  [SHOTS.down[0], focusMap(["down"])],
  [SHOTS.cam[0], focusMap(["cam"])],
  [SHOTS.arm[0], focusMap(["spk"], ["bat", "board", "imu", "arms"])],
  [SHOTS.armSwitch, focusMap(["bat", "board", "imu"], ["spk", "arms"])],
  [SHOTS.together[0], NONE],
];
// Focused parts (map value 1) glow softly, except in the "all lit" stretches.
const glowOf = (m: Record<string, number>, k: string) => (m === NONE ? 0 : m[k] === 1 ? 0.5 : 0);
const focusAt = (t: number) => {
  let i = 0;
  while (i < FOCUS.length - 1 && t >= FOCUS[i + 1][0]) i++;
  const [t0, cur] = FOCUS[i];
  const prev = FOCUS[Math.max(0, i - 1)][1];
  const u = interpolate(t, [t0, t0 + 0.35], [0, 1], { ...clamp, easing: inOut });
  return {
    alpha: Object.fromEntries(ALL.map((k) => [k, lerp(prev[k], cur[k], u)])),
    glow: Object.fromEntries(ALL.map((k) => [k, lerp(glowOf(prev, k), glowOf(cur, k), u)])),
  };
};

const Glasses: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const lin = linAt(t);
  const shot = (v: Views): Shot => {
    const { alpha, glow } = focusAt(t);
    return {
      lin,
      exposure: interpolate(t, [0, 1.0], [0, 1], { ...clamp, easing: Easing.bezier(0.33, 0, 0.2, 1) }),
      alpha,
      glow,
      fx: {
        fwd: win(t, 5.0, 5.3, 6.35, 6.7),
        fwdReach: ease3(interpolate(t, [5.0, 6.0], [0, 1], clamp)),
        down: win(t, 7.0, 7.3, 8.35, 8.7),
        downReach: ease3(interpolate(t, [7.0, 7.9], [0, 1], clamp)),
        rings: win(t, 10.8, 11.1, 12.7, 13.1),
      },
      cam: cameraAt(v, t, lin),
      marks: { alpha: win(t, 3.5, 3.85, 4.4, 4.7), items: MARKS },
    };
  };
  const fadeOut = interpolate(t, [SHOTS.end[1] - 0.4, SHOTS.end[1]], [1, 0], { ...clamp, easing: inOut });
  return (
    <AbsoluteFill style={{ opacity: fadeOut }}>
      <GlScene t={t} shot={shot} />
    </AbsoluteFill>
  );
};

export const Act2: React.FC = () => {
  const { fps } = useVideoConfig();
  const f = (s: number) => Math.round(s * fps);
  const callout = (a: number, b: number) => ({ from: f(a), durationInFrames: f(b) - f(a), sec: b - a });
  const c1 = callout(5.3, 6.55);
  const c2 = callout(7.3, 8.55);
  const c3 = callout(9.2, 10.25);
  const c4 = callout(11.0, 12.6);
  const c5 = callout(12.8, 14.25);
  const w = callout(15.6, ACT2_DUR - 0.3);

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <Glasses />

      <Sequence name="Caption · hero" from={f(0.35)} durationInFrames={f(1.55)}>
        <Caption text="Compass Glasses" tag="concept" durationSec={1.55} />
      </Sequence>
      <Sequence name="Callout 1 · forward sensor" from={c1.from} durationInFrames={c1.durationInFrames}>
        <PartCallout n={1} name="Forward depth sensor" does="Sees chest and head height, where the cane can’t reach" color={C.wall} durationSec={c1.sec} />
      </Sequence>
      <Sequence name="Callout 2 · down sensor" from={c2.from} durationInFrames={c2.durationInFrames}>
        <PartCallout n={2} name="Downward depth sensor" does="Finds steps, curbs and drops ahead of your feet" color={C.drop} side="right" durationSec={c2.sec} />
      </Sequence>
      <Sequence name="Callout 3 · camera" from={c3.from} durationInFrames={c3.durationInFrames}>
        <PartCallout n={3} name="Camera" does="Used only when you ask the AI what something is" durationSec={c3.sec} />
      </Sequence>
      <Sequence name="Callout 4 · speakers" from={c4.from} durationInFrames={c4.durationInFrames}>
        <PartCallout n={4} name="Open-ear speakers" does="Each warning plays from the hazard’s direction. Ears stay open." color={C.wall} durationSec={c4.sec} />
      </Sequence>
      <Sequence name="Callout 5 · electronics" from={c5.from} durationInFrames={c5.durationInFrames}>
        <PartCallout n={5} name="Battery and electronics" does="Battery, Bluetooth board and motion sensor sit in the arms, off the nose" durationSec={c5.sec} />
      </Sequence>
      <Sequence name="Caption · weight" from={w.from} durationInFrames={w.durationInFrames}>
        <Caption text="Target ~50 g" detail="worn all day" tag="concept" durationSec={w.sec} />
      </Sequence>

      {/* the old film's Act 2 bed: a quiet drone made from the app's own sounds */}
      <Audio
        name="Glasses bed"
        src={staticFile("compass_film.mp4")}
        trimBefore={f(14.0)}
        durationInFrames={f(ACT2_DUR)}
        volume={(fr) => interpolate(fr, [0, f(0.6), f(ACT2_DUR - 0.45), f(ACT2_DUR)], [0, 1, 1, 0], clamp)}
      />
    </AbsoluteFill>
  );
};
