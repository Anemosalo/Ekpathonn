// The hall walk's camera and "what the phone senses", ported line for line from
// ../../../hall/build_hall.py. The hall render's beeps (in hall.mp4) were made from these
// same tracks, so the sound pane drawn from them lands on every beep.
// All arrays are per render frame: 30 fps, NF frames.

import { bounds, HAZARDS } from "./geometry";

export const FPS = 30;
export const NF = 430;
export const RANGE = 5.0;
export const HALF = (35 * Math.PI) / 180;

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const clip = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const linspace = (a: number, b: number, n: number) => range(n).map((i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1)));

// Walk keys: (frame, x, y).
const KEYS: [number, number, number][] = [
  [0, -0.1, 10.0],
  [50, -0.3, 11.8],
  [110, -0.3, 14.6],
  [165, 0.2, 17.0],
  [225, 0.25, 19.6],
  [265, -0.35, 20.9],
  [305, -0.3, 22.6],
  [355, 1.0, 25.6],
  [400, 2.7, 27.9],
  [430, 2.7, 27.9],
];

// Monotone cubic through the keys (smooth_path in the Python).
const smoothPath = (col: 1 | 2): number[] => {
  const t = KEYS.map((k) => k[0]);
  const v = KEYS.map((k) => k[col]);
  const h = range(t.length - 1).map((i) => t[i + 1] - t[i]);
  const d = range(t.length - 1).map((i) => (v[i + 1] - v[i]) / h[i]);
  const m = v.map(() => 0);
  for (let i = 1; i < v.length - 1; i++) {
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i]);
  }
  return range(NF).map((f) => {
    // np.searchsorted(t, f, side="right") - 1, capped at len(t) - 2
    let i = 0;
    while (i + 1 < t.length && t[i + 1] <= f) i++;
    i = Math.min(i, t.length - 2);
    const s = (f - t[i]) / h[i];
    return (
      (2 * s ** 3 - 3 * s ** 2 + 1) * v[i] +
      (s ** 3 - 2 * s ** 2 + s) * h[i] * m[i] +
      (-2 * s ** 3 + 3 * s ** 2) * v[i + 1] +
      (s ** 3 - s ** 2) * h[i] * m[i + 1]
    );
  });
};

const gradient = (a: number[]) =>
  a.map((_, i) => (i === 0 ? a[1] - a[0] : i === a.length - 1 ? a[i] - a[i - 1] : (a[i + 1] - a[i - 1]) / 2));

const computeCamera = () => {
  const px = smoothPath(1);
  const py = smoothPath(2);
  const gx = gradient(px);
  const gy = gradient(py);
  const speed = range(NF).map((f) => Math.hypot(gx[f], gy[f]) * FPS);
  const look = range(NF).map(() => 0);
  for (let f = 0; f < NF; f++) {
    const g = Math.min(f + 25, NF - 1);
    const dx = px[g] - px[f];
    const dy = py[g] - py[f];
    look[f] = dx * dx + dy * dy > 1e-4 ? Math.atan2(-dx, dy) : look[(f - 1 + NF) % NF];
  }
  // 0.4 x a 31-frame moving average, edges padded
  const yaw = range(NF).map((f) => {
    let s = 0;
    for (let j = f - 15; j <= f + 15; j++) s += look[clip(j, 0, NF - 1)];
    return (0.4 * s) / 31;
  });
  let walked = 0;
  const pz = range(NF).map((f) => {
    walked += speed[f] / FPS;
    return 1.55 + 0.012 * Math.sin(2 * Math.PI * walked * 1.6) * clip(speed[f], 0, 1);
  });
  const pitch = range(NF).map(
    (f) => ((81 - 22 * Math.sin(0.5 * Math.PI * clip((f - 345) / 60, 0, 1)) ** 2) * Math.PI) / 180,
  );
  return { px, py, pz, yaw, pitch };
};

export type Tracks = {
  cam: ReturnType<typeof computeCamera>;
  // per hazard, per frame
  dist: number[][];
  azim: number[][];
  level: number[][];
  pulse: number[][];
};

const computeTracks = (): Tracks => {
  const cam = computeCamera();
  const { px, py, yaw } = cam;
  const K = HAZARDS.length;
  const dist: number[][] = [];
  const azim: number[][] = [];
  const lat: number[][] = [];
  for (const h of HAZARDS) {
    const { lo, hi } = bounds(h);
    const xs = linspace(lo[0], hi[0], Math.max(2, Math.trunc((hi[0] - lo[0]) / 0.15) + 2));
    const ys = linspace(lo[1], hi[1], Math.max(2, Math.trunc((hi[1] - lo[1]) / 0.15) + 2));
    const dk: number[] = [];
    const ak: number[] = [];
    const lk: number[] = [];
    for (let f = 0; f < NF; f++) {
      const fx = -Math.sin(yaw[f]);
      const fy = Math.cos(yaw[f]);
      const rx = Math.cos(yaw[f]);
      const ry = Math.sin(yaw[f]);
      let best = Infinity;
      let bestAng = NaN;
      let bestLat = NaN;
      // meshgrid(xs, ys).ravel(): y outer, x inner; argmin keeps the first minimum
      for (const Y of ys) {
        for (const X of xs) {
          const dx = X - px[f];
          const dy = Y - py[f];
          const fo = dx * fx + dy * fy;
          const la = dx * rx + dy * ry;
          const ang = Math.atan2(la, fo);
          if (Number.isNaN(bestAng)) {
            bestAng = ang;
            bestLat = la;
          }
          const d = Math.hypot(dx, dy);
          if (fo > 0.05 && Math.abs(ang) < HALF && d < RANGE && d < best) {
            best = d;
            bestAng = ang;
            bestLat = la;
          }
        }
      }
      dk.push(best);
      ak.push(bestAng);
      lk.push(bestLat);
    }
    // hold the last sensed direction while a hazard fades out
    for (let f = 1; f < NF; f++) if (!Number.isFinite(dk[f])) ak[f] = ak[f - 1];
    dist.push(dk);
    azim.push(ak);
    lat.push(lk);
  }
  const close = dist.map((dk) => dk.map((d) => clip((RANGE - d) / (RANGE - 0.5), 0, 1)));
  const urg = close.map((ck, k) =>
    ck.map((c, f) => {
      const l = Math.abs(lat[k][f]);
      return c * (l < 0.5 ? 1.0 : l < 0.9 ? 0.6 : 0.0);
    }),
  );
  // only the 3 most urgent play, and nothing under 0.25
  const target = urg.map((u) => u.map(() => 0));
  for (let f = 0; f < NF; f++) {
    const order = range(K).sort((a, b) => urg[b][f] - urg[a][f]);
    for (const k of order.slice(0, 3)) target[k][f] = urg[k][f] < 0.25 ? 0 : urg[k][f];
  }
  const level = target.map((tk) => {
    const out = tk.map(() => 0);
    for (let f = 1; f < NF; f++) {
      const t = tk[f];
      const p = out[f - 1];
      out[f] = p + (t - p) * (t > p ? 0.3 : 0.12);
    }
    return out;
  });
  const pulse = close.map((ck, k) => {
    let phase = 0;
    return ck.map((c, f) => {
      phase += (2 * Math.PI * (1.5 + 6.5 * c)) / FPS;
      return dist[k][f] < 0.8 ? 1 : (0.5 + 0.5 * Math.cos(phase)) ** 4;
    });
  });
  return { cam, dist, azim, level, pulse };
};

let cached: Tracks | null = null;
export const tracks = (): Tracks => {
  cached ??= computeTracks();
  return cached;
};

// Linear interpolation between render frames (Blender keys every frame; the audio
// interpolates the level and pulse tracks the same way).
export const at = (arr: number[], f: number) => {
  const c = clip(f, 0, NF - 1);
  const i = Math.min(Math.floor(c), NF - 2);
  const u = c - i;
  return arr[i] + (arr[i + 1] - arr[i]) * u;
};

// The angle version of `at`, so a wrap from +pi to -pi doesn't swing the long way round.
export const atAngle = (arr: number[], f: number) => {
  const c = clip(f, 0, NF - 1);
  const i = Math.min(Math.floor(c), NF - 2);
  const u = c - i;
  let d = arr[i + 1] - arr[i];
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return arr[i] + d * u;
};

export type Beep = { k: number; f: number; dist: number; azim: number; level: number };

// Each audible beep: a peak of a hazard's pulse track while it's playing. A long
// continuous tone (very close) counts as one beep every 4 render frames.
const computeBeeps = (): Beep[] => {
  const { pulse, level, dist, azim } = tracks();
  const out: Beep[] = [];
  pulse.forEach((p, k) => {
    let plateauFrom = -1;
    for (let f = 1; f < NF - 1; f++) {
      const audible = level[k][f] > 0.06 && Number.isFinite(dist[k][f]);
      if (!audible) {
        plateauFrom = -1;
        continue;
      }
      if (p[f] >= 0.999) {
        if (plateauFrom < 0) plateauFrom = f;
        if ((f - plateauFrom) % 4 !== 0) continue;
      } else {
        plateauFrom = -1;
        if (!(p[f] > 0.3 && p[f] >= p[f - 1] && p[f] > p[f + 1])) continue;
      }
      out.push({ k, f, dist: dist[k][f], azim: azim[k][f], level: level[k][f] });
    }
  });
  return out.sort((a, b) => a.f - b.f);
};

let cachedBeeps: Beep[] | null = null;
export const beeps = (): Beep[] => {
  cachedBeeps ??= computeBeeps();
  return cachedBeeps;
};
