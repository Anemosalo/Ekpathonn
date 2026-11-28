import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cancelRender, continueRender, delayRender, IFrame, staticFile } from "remotion";
import { HAZARDS } from "../hall/geometry";
import { at, atAngle, beeps, FPS, NF, RANGE, tracks } from "../hall/track";
import { C } from "../theme";

// Act 1's sound pane ("what they hear"), drawn live by public/echo/echo.html one exact
// frame per video frame. Everything it shows comes from the same tracks that made the
// hall render's beeps (src/hall/track.ts), so it lands on the sound:
// - a white ring spreads out across the floor from him 1.5 times a second, silent, all the time;
// - while a hazard plays, the rings take its colour instead and come one per beep, timed
//   to reach the hazard exactly when the beep sounds (so faster as he gets closer);
// - a hazard shows only while it plays, and flashes with each of its beeps.

const RING_SPEED = 5.0; // metres per second
const COLORS = { wall: C.wall, object: C.object, drop: C.drop } as const;

type EchoState = {
  cam: { pos: [number, number, number]; pitch: number; yaw: number };
  haz: [number, number, number][];
  // focus 1: brightest towards az (a hazard); 0: even all round (the idle pulse)
  rings: { c: [number, number]; r: number; a: number; yaw: number; az: number; focus: number; color: string }[];
};

type EchoWindow = Window & {
  sceneReady?: boolean;
  sceneError?: string;
  initScene?: (hazards: typeof HAZARDS, colors: typeof COLORS) => boolean;
  drawAt?: (state: EchoState) => boolean;
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// How visible a hazard is at a given play level (0..1).
const presence = (level: number) => smooth(0.02, 0.3, level) * (0.7 + 0.3 * Math.min(1, level));

// One ring: a hazard's beep (k >= 0), or the idle white pulse (k = -1).
type Ping = { k: number; start: number; reach: number; level: number; az: number };

const IDLE_RATE = 1.5; // idle rings per second: the slowest beep, so idle and beeping join up
const IDLE_STRENGTH = 0.7;
const IDLE_COLOR = "#E9EEF6";

const computePings = (): Ping[] => {
  const T = tracks();
  // Rings spread out from where he is (they travel with him, like the sound from his ears),
  // so a beep's ring sets off dist / speed before the beep and reaches the hazard on it.
  const out: Ping[] = beeps().map((b) => ({
    k: b.k,
    start: b.f - (b.dist / RING_SPEED) * FPS,
    reach: b.dist,
    level: b.level,
    az: b.azim,
  }));
  // The idle pulse runs all the time, except while a hazard is beeping: then its own rings
  // take over. An idle ring is dropped when a hazard ring sets off within half a period of it,
  // or a hazard is audible over the next 0.4 s.
  const period = FPS / IDLE_RATE;
  const audible = (fr: number) =>
    T.level.some((lv, k) => lv[fr] > 0.06 && Number.isFinite(T.dist[k][fr]));
  const hazardStarts = out.map((p) => p.start);
  for (let t = 0; t < NF; t += period) {
    if (hazardStarts.some((s) => Math.abs(s - t) < period * 0.5)) continue;
    let busy = false;
    for (let fr = Math.floor(t); fr <= Math.min(NF - 1, t + 0.4 * FPS); fr++) busy ||= audible(fr);
    if (!busy) out.push({ k: -1, start: t, reach: Infinity, level: 0, az: 0 });
  }
  return out;
};

let cachedPings: Ping[] | null = null;
const pings = () => {
  cachedPings ??= computePings();
  return cachedPings;
};

// The pane's full state at render frame f (30 fps frames of the hall render, fractional).
const echoState = (f: number): EchoState => {
  const T = tracks();
  const { px, py, pz, pitch, yaw } = T.cam;
  const haz: EchoState["haz"] = [];
  T.level.forEach((lv, k) => {
    const p = presence(at(lv, f));
    if (p > 0.002) haz.push([k, p, at(T.pulse[k], f)]);
  });
  const rings: EchoState["rings"] = [];
  const add = (start: number, reach: number, strength: number, color: string, az: number, focus: number) => {
    if (f < start) return;
    const r = ((f - start) / FPS) * RING_SPEED;
    if (r > RANGE + 0.3) return;
    const afterHit = r <= reach ? 1 : Math.max(0, 1 - (r - reach) / 1.4);
    // full strength out to the sensor's range edge (5 m), where it dies away
    const a = strength * smooth(0.1, 0.7, r) * (1 - smooth(RANGE - 0.5, RANGE + 0.25, r)) * afterHit;
    if (a < 0.003) return;
    rings.push({ c: [at(px, f), at(py, f)], r, a, yaw: atAngle(yaw, f), az, focus, color });
  };
  for (const p of pings()) {
    if (p.k < 0) add(p.start, Infinity, IDLE_STRENGTH, IDLE_COLOR, 0, 0);
    else add(p.start, p.reach, 0.45 + 0.55 * presence(p.level), COLORS[HAZARDS[p.k].cat], p.az, 1);
  }
  rings.sort((p, q) => q.a - p.a);
  return {
    cam: { pos: [at(px, f), at(py, f), at(pz, f)], pitch: at(pitch, f), yaw: atAngle(yaw, f) },
    haz,
    rings,
  };
};

export const EchoScene: React.FC<{ f: number; style?: React.CSSProperties }> = ({ f, style }) => {
  const ref = useRef<HTMLIFrameElement>(null);
  // Held until the scene has loaded AND its first frame has painted.
  const [loading] = useState(() => delayRender("Loading the sound pane", { timeoutInMilliseconds: 120000 }));
  const loadingOpen = useRef(true);
  const releaseLoading = () => {
    if (loadingOpen.current) {
      loadingOpen.current = false;
      continueRender(loading);
    }
  };
  const [ready, setReady] = useState(false);

  // Wait for three.js to load inside the iframe, then hand it the hazards once.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = () => {
      if (cancelled) return;
      const w = ref.current?.contentWindow as EchoWindow | null | undefined;
      if (w?.sceneError) {
        cancelRender(new Error(`Sound pane failed: ${w.sceneError}`));
        return;
      }
      if (w?.sceneReady) {
        if (w.initScene?.(HAZARDS, COLORS) !== true) {
          cancelRender(new Error("Sound pane could not build the hazards"));
          return;
        }
        setReady(true);
        return;
      }
      timer = setTimeout(poll, 50);
    };
    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      releaseLoading();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw synchronously with the frame change, and hold the frame until the iframe has painted.
  useLayoutEffect(() => {
    if (!ready) return undefined;
    const handle = delayRender(`Drawing the sound pane at f=${f.toFixed(3)}`);
    const w = ref.current?.contentWindow as EchoWindow;
    if (w.drawAt?.(echoState(f)) !== true) {
      cancelRender(new Error(`Sound pane could not draw at f=${f}: ${w.sceneError ?? "not ready"}`));
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      continueRender(handle);
      releaseLoading();
    };
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(finish);
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (!done) {
        done = true;
        continueRender(handle);
      }
    };
  });

  return (
    <IFrame
      ref={ref}
      title="What they hear"
      src={staticFile("echo/echo.html")}
      style={{ position: "absolute", top: 0, width: 1920, height: 1080, border: 0, ...style }}
    />
  );
};
