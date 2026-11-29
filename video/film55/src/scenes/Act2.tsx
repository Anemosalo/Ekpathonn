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
import { CALLOUT, PartCallout } from "../components/PartCallout";
import NARRATION from "../narration.json";
import { C } from "../theme";
import { ACT2_DUR } from "../timeline";

// Act 2: the Compass Glasses as an exploded-view product video, rendered live from
// ../glasses/scene/explode.js. Whole product -> it comes apart -> numbered hold ->
// one close-up per part (the rest dimmed) -> back together.
// It opens on the point of light Act 1 leaves on the forward sensor, and ends on the
// film's dark ground, ready for a cut or a short dissolve into Act 3.
// Every sound is placed from the same times as the picture (SHOTS, PARTS, MARKS_AT below).

// Shot boundaries, in seconds from the start of Act 2. Each close-up lasts as long as its
// narration line (src/narration.json: `at` is a breath after the shot starts, `until` is
// where the shot ends; `npm run voice:take` says when a line runs past it).
// The close-ups follow the recorded voice (act2_greek_voice*.mp3, cut by `npm run voice:take`):
// each line starts 0.05 s into its shot.
export const SHOTS = {
  hero: [0, 1.0],
  explode: [1.0, 2.3],
  hold: [2.3, 2.7],
  fwd: [2.7, 6.45],
  down: [6.45, 8.55],
  cam: [8.55, 9.75],
  mic: [9.75, 10.95],
  arm: [10.95, 15.25], // speakers, then battery and electronics, in one held view
  armSwitch: 13.47, // inside the arm shot: focus moves from the speakers to the electronics
  together: [15.25, 16.3],
  end: [16.3, ACT2_DUR],
} as const;
const SETTLE = 0.3; // the last moment: everything settles to the dark ground

// The six parts: when each one's close-up starts and ends. Its cue sounds at `from`;
// its callout, leader line and narration follow a breath later.
type Part = { n: number; key: string; from: number; to: number; name: string; color: string; side?: "right" };
export const PARTS: Part[] = [
  { n: 1, key: "fwd", from: SHOTS.fwd[0], to: SHOTS.fwd[1], name: "Εμπρόσθιος αισθητήρας βάθους", color: C.wall },
  { n: 2, key: "down", from: SHOTS.down[0], to: SHOTS.down[1], name: "Αισθητήρας βάθους εδάφους", color: C.drop, side: "right" },
  { n: 3, key: "cam", from: SHOTS.cam[0], to: SHOTS.cam[1], name: "Κάμερα", color: C.ink },
  { n: 4, key: "mic", from: SHOTS.mic[0], to: SHOTS.mic[1], name: "Μικρόφωνο", color: C.ink },
  { n: 5, key: "spk", from: SHOTS.arm[0], to: SHOTS.armSwitch, name: "Ανοιχτού τύπου ακουστικό", color: C.wall },
  { n: 6, key: "bat", from: SHOTS.armSwitch, to: SHOTS.arm[1], name: "Μπαταρία και ηλεκτρονικά εξαρτήματα", color: C.ink },
];
const BREATH = 0.1; // the callout comes in this long after the part's cue
const calloutOf = (p: Part) => [p.from + BREATH, p.to - 0.1] as const;

// Exploded-hold markers: the same six parts, drawn on one after another.
const MARK_NAMES = ["Εμπρόσθιος αισθητήρας", "Αισθητήρας ανίχνευσης εδάφους", "Κάμερα", "Μικρόφωνο", "Ακουστικό", "Μπαταρία"];
export const MARKS_AT = { first: 1.7, step: 0.1, draw: 0.5, out: [2.7, 2.95] } as const;
// when each marker's numbered ring lands (its tick sounds here)
const markLands = (i: number) => MARKS_AT.first + i * MARKS_AT.step + MARKS_AT.draw * 0.75;

// Inside the right arm (the scene's own "arm internals" still).
const ARM: Cam = { tg: [7.8, -0.7, -5.6], dir: [-0.9, 0.36, 0.25], d: 16.5 };

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const inOut = Easing.bezier(0.65, 0, 0.35, 1);
const glide = Easing.bezier(0.6, 0, 0.2, 1); // camera moves: a soft start, a long settle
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
    [SHOTS.explode[0], SHOTS.explode[1], SHOTS.together[0] + 0.2, SHOTS.together[1]],
    [0, 1, 1, 0],
    clamp,
  );

// The overview camera: orbit angle and push, following the explode amount.
const overview = (v: Views, t: number, lin: number): Cam => {
  const E = ease3(lin);
  const az =
    (interpolate(t, [0, SHOTS.hold[1] + 0.6], [-8, 12], { ...clamp, easing: Easing.bezier(0.33, 0, 0.3, 1) }) +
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

// The camera never stands still: each close-up keeps creeping in while its callout is up,
// and each move sets off a moment before its shot, as the focus starts to change.
const LEAD = 0.1; // seconds a move (and the focus change) starts ahead of its shot
const MOVE = 0.95; // seconds a move takes
const creep = (view: Cam, t: number, from: number, to: number): Cam => ({
  ...view,
  d: view.d * (1 - 0.05 * interpolate(t, [from - LEAD, to + MOVE], [0, 1], clamp)),
});
const cameraAt = (v: Views, t: number, lin: number): Cam => {
  const [fwd, down, cam, mic, arm] = [SHOTS.fwd, SHOTS.down, SHOTS.cam, SHOTS.mic, SHOTS.arm];
  const at = {
    fwd: creep(v.fwd, t, fwd[0], fwd[1]),
    down: creep(v.down, t, down[0], down[1]),
    cam: creep(v.cam, t, cam[0], cam[1]),
    mic: creep(v.mic, t, mic[0], mic[1]),
    arm: creep(ARM, t, arm[0], arm[1]),
  };
  const move = (a: Cam, b: Cam, t0: number, len = MOVE) =>
    mixCam(a, b, interpolate(t, [t0 - LEAD, t0 - LEAD + len], [0, 1], { ...clamp, easing: glide }));
  if (t < down[0] - LEAD) return move(overview(v, t, lin), at.fwd, fwd[0]);
  if (t < cam[0] - LEAD) return move(at.fwd, at.down, down[0]);
  if (t < mic[0] - LEAD) return move(at.down, at.cam, cam[0]);
  if (t < arm[0] - LEAD) return move(at.cam, at.mic, mic[0]);
  if (t < SHOTS.together[0] - LEAD) return move(at.mic, at.arm, arm[0]);
  return move(at.arm, overview(v, t, lin), SHOTS.together[0], 1.0);
};

const ALL = ["fwd", "down", "cam", "mic", "spk", "board", "imu", "bat", "arms", "hinges", "lenses", "frame"];
const focusMap = (lit: string[], half: string[] = []) =>
  Object.fromEntries(ALL.map((k) => [k, lit.includes(k) ? 1 : half.includes(k) ? 0.4 : 0.14]));
const NONE = Object.fromEntries(ALL.map((k) => [k, 1]));

// Which parts are lit in each stretch; changes cross-fade over 0.5 s, with the camera.
const FOCUS: [number, Record<string, number>][] = [
  [0, NONE],
  [SHOTS.fwd[0] - LEAD, focusMap(["fwd"])],
  [SHOTS.down[0] - LEAD, focusMap(["down"])],
  [SHOTS.cam[0] - LEAD, focusMap(["cam"])],
  [SHOTS.mic[0] - LEAD, focusMap(["mic"])],
  [SHOTS.arm[0] - LEAD, focusMap(["spk"], ["bat", "board", "imu", "arms"])],
  [SHOTS.armSwitch - LEAD, focusMap(["bat", "board", "imu"], ["spk", "arms"])],
  [SHOTS.together[0] - LEAD, NONE],
];
// Focused parts (map value 1) glow softly, except in the "all lit" stretches.
const glowOf = (m: Record<string, number>, k: string) => (m === NONE ? 0 : m[k] === 1 ? 0.5 : 0);
const focusAt = (t: number) => {
  let i = 0;
  while (i < FOCUS.length - 1 && t >= FOCUS[i + 1][0]) i++;
  const [t0, cur] = FOCUS[i];
  const prev = FOCUS[Math.max(0, i - 1)][1];
  const u = interpolate(t, [t0, t0 + 0.5], [0, 1], { ...clamp, easing: inOut });
  return {
    alpha: Object.fromEntries(ALL.map((k) => [k, lerp(prev[k], cur[k], u)])),
    glow: Object.fromEntries(ALL.map((k) => [k, lerp(glowOf(prev, k), glowOf(cur, k), u)])),
  };
};

// The leader line of whichever close-up is on: from its part to the rule over its callout.
const leadAt = (t: number): Shot["lead"] => {
  for (const p of PARTS) {
    const [a, b] = calloutOf(p);
    if (t < a || t > b) continue;
    const x = p.side === "right" ? 1920 - CALLOUT.margin : CALLOUT.margin;
    return {
      key: p.key,
      to: [x, CALLOUT.rule],
      q: interpolate(t, [a, a + 0.5], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) }),
      alpha: win(t, a, a + 0.12, b - 0.22, b),
      color: p.color === C.ink ? "rgba(242,244,247,0.75)" : p.color,
    };
  }
  return undefined;
};

const Glasses: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const lin = linAt(t);
  const [fwd, down, arm] = [SHOTS.fwd[0], SHOTS.down[0], SHOTS.arm[0]];
  const shot = (v: Views): Shot => {
    const { alpha, glow } = focusAt(t);
    return {
      lin,
      // the lights come up just after the point of light lands on the forward sensor
      exposure: interpolate(t, [0.1, 1.0], [0, 1.15], { ...clamp, easing: Easing.bezier(0.33, 0, 0.2, 1) }),
      bg: interpolate(t, [0, 0.7], [0, 1], { ...clamp, easing: inOut }),
      alpha,
      glow,
      fx: {
        fwd: win(t, fwd + 0.4, fwd + 0.7, SHOTS.fwd[1] - 0.25, SHOTS.fwd[1] + 0.05),
        fwdReach: ease3(interpolate(t, [fwd + 0.4, fwd + 1.4], [0, 1], clamp)),
        down: win(t, down + 0.4, down + 0.7, SHOTS.down[1] - 0.25, SHOTS.down[1] + 0.05),
        downReach: ease3(interpolate(t, [down + 0.4, down + 1.3], [0, 1], clamp)),
        rings: win(t, arm + 0.4, arm + 0.7, SHOTS.armSwitch, SHOTS.armSwitch + 0.35),
      },
      cam: cameraAt(v, t, lin),
      marks: {
        alpha: win(t, MARKS_AT.first, MARKS_AT.first + 0.1, MARKS_AT.out[0], MARKS_AT.out[1]),
        items: PARTS.map((p, i) => [
          p.key,
          p.n,
          MARK_NAMES[i],
          interpolate(t, [MARKS_AT.first + i * MARKS_AT.step, MARKS_AT.first + i * MARKS_AT.step + MARKS_AT.draw], [0, 1], clamp),
        ]),
      },
      lead: leadAt(t),
      glint: { key: "fwd", alpha: win(t, 0, 0.12, 0.4, 1.0), color: "rgb(255,240,255)", size: 58 },
    };
  };
  const settle = interpolate(t, [ACT2_DUR - SETTLE, ACT2_DUR - 0.03], [1, 0], { ...clamp, easing: inOut });
  return (
    <AbsoluteFill style={{ opacity: settle }}>
      <GlScene t={t} shot={shot} />
    </AbsoluteFill>
  );
};

// Sound levels. The narration leads; the pad sits far under it; cues sit between.
const VOL = { voice: 1.0, pad: 0.75, cue: 0.6, tick: 0.6, whoosh: 0.65, click: 0.7 } as const;

export const Act2: React.FC = () => {
  const { fps } = useVideoConfig();
  const f = (s: number) => Math.round(s * fps);
  const hero = { from: 0.3, to: 1.9 };
  const weight = { from: SHOTS.together[1] - 0.3, to: ACT2_DUR - SETTLE };

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <Glasses />

      <Sequence name="Caption · hero" from={f(hero.from)} durationInFrames={f(hero.to) - f(hero.from)}>
        <Caption text="Γυαλιά Compass" tag="concept" size={40} durationSec={hero.to - hero.from} />
      </Sequence>
      {PARTS.map((p) => {
        const [a, b] = calloutOf(p);
        return (
          <Sequence key={p.key} name={`Callout ${p.n} · ${p.name}`} from={f(a)} durationInFrames={f(b) - f(a)}>
            <PartCallout n={p.n} of={PARTS.length} name={p.name} color={p.color} side={p.side} durationSec={b - a} />
          </Sequence>
        );
      })}
      <Sequence name="Caption · weight" from={f(weight.from)} durationInFrames={f(weight.to) - f(weight.from)}>
        <Caption text="~50 γρ." detail="για να φοριούνται άνετα όλη μέρα" tag="concept" size={40} durationSec={weight.to - weight.from} />
      </Sequence>

      {/* Sound: made by `npm run sound` (scripts/make-sfx.mjs) and `npm run voice:take` (scripts/cut-voice.mjs) */}
      <Audio name="Pad" src={staticFile("sfx/pad.wav")} volume={VOL.pad} />
      <Sequence name="Whoosh · explode" from={f(SHOTS.explode[0])}>
        <Audio src={staticFile("sfx/whoosh_out.wav")} volume={VOL.whoosh} />
      </Sequence>
      {PARTS.map((p, i) => (
        <Sequence key={`tick${p.n}`} name={`Tick · marker ${p.n}`} from={f(markLands(i))}>
          <Audio src={staticFile(`sfx/tick${p.n}.wav`)} volume={VOL.tick} />
        </Sequence>
      ))}
      {PARTS.map((p) => (
        <Sequence key={`cue${p.n}`} name={`Cue · ${p.name}`} from={f(p.from)}>
          <Audio src={staticFile(`sfx/cue${p.n}.wav`)} volume={VOL.cue} />
        </Sequence>
      ))}
      <Sequence name="Whoosh · back together" from={f(SHOTS.together[0] + 0.1)}>
        <Audio src={staticFile("sfx/whoosh_in.wav")} volume={VOL.whoosh} />
      </Sequence>
      <Sequence name="Click · assembled" from={f(SHOTS.together[1] - 0.08)}>
        <Audio src={staticFile("sfx/click.wav")} volume={VOL.click} />
      </Sequence>
      {NARRATION.map((line) => (
        <Sequence key={line.id} name={`Voice · ${line.id}`} from={f(line.at)}>
          <Audio src={staticFile(`vo/${line.id}.wav`)} volume={VOL.voice} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
