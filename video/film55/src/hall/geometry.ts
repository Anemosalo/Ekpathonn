// The hazards of the hall walk (Act 1), copied from ../../../hall/build_hall.py.
// Coordinates are Blender's: metres, +z up, +y the walking direction.
// Only hazards are here: the sound pane draws nothing else.

import type { HazardType } from "../theme";

export type V3 = [number, number, number];
export type Prim =
  | { kind: "box"; lo: V3; hi: V3 }
  // A (tapered) cylinder from a to b.
  | { kind: "cyl"; a: V3; b: V3; r1: number; r2: number }
  | { kind: "ellipsoid"; c: V3; r: V3 };
export type Hazard = { name: string; cat: HazardType; prims: Prim[] };

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Prim => ({
  kind: "box",
  lo: [x0, y0, z0],
  hi: [x1, y1, z1],
});

// The perforated-metal bench, local +y = backrest side, placed at (x, y) and turned by a
// multiple of 90 degrees (all the benches in the scene are), so its boxes stay axis-aligned.
const bench = (x: number, y: number, quarterTurns: number): Prim[] => {
  const parts: [number, number, number, number, number, number][] = [
    [-0.85, 0.85, -0.22, 0.22, 0.42, 0.47],
    [-0.85, 0.85, 0.2, 0.25, 0.5, 0.88],
    [-0.85, 0.85, -0.03, 0.03, 0.28, 0.34],
    [-0.73, -0.67, -0.2, 0.2, 0, 0.44],
    [0.67, 0.73, -0.2, 0.2, 0, 0.44],
  ];
  const q = ((quarterTurns % 4) + 4) % 4;
  return parts.map(([x0, x1, y0, y1, z0, z1]) => {
    // rotate the footprint by q * 90 degrees about z
    const corners: [number, number][] = [
      [x0, y0],
      [x1, y1],
    ].map(([a, b]) => {
      if (q === 1) return [-b, a];
      if (q === 2) return [-a, -b];
      if (q === 3) return [b, -a];
      return [a, b];
    }) as [number, number][];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    return box(x + Math.min(...xs), x + Math.max(...xs), y + Math.min(...ys), y + Math.max(...ys), z0, z1);
  });
};

const bollard = (x: number, y: number): Prim[] => [
  { kind: "cyl", a: [x, y, 0], b: [x, y, 0.85], r1: 0.07, r2: 0.07 },
  { kind: "ellipsoid", c: [x, y, 0.85], r: [0.07, 0.07, 0.07] },
];

const END = 29.0;

// The low branch at head height, reaching over the walkway from the second tree.
const branch = (): Prim[] => {
  const ba: V3 = [2.05, 21.1, 2.05];
  const bb: V3 = [0.1, 21.6, 1.62];
  const at = (t: number): V3 => [
    ba[0] + (bb[0] - ba[0]) * t,
    ba[1] + (bb[1] - ba[1]) * t,
    ba[2] + (bb[2] - ba[2]) * t + 0.1,
  ];
  return [
    { kind: "cyl", a: ba, b: bb, r1: 0.06, r2: 0.025 },
    ...[0.55, 0.75, 0.95].map((t): Prim => ({ kind: "ellipsoid", c: at(t), r: [0.28 * 1.3, 0.28, 0.28 * 0.6] })),
  ];
};

const tyres = (): Prim[] =>
  [
    [10.0, 9.4],
    [12.0, 9.4],
    [10.0, 12.8],
    [12.0, 12.8],
  ].map(([x, y]): Prim => ({ kind: "cyl", a: [x - 0.125, y, 0.33], b: [x + 0.125, y, 0.33], r1: 0.33, r2: 0.33 }));

const doorFrame = (): Prim[] => [
  ...[0.0, 1.95, 2.72].map((z) => box(-1.12, 0.52, END - 0.06, END + 0.02, z, z + 0.09)),
  ...[-1.08, -0.3, 0.48].map((x) => box(x - 0.05, x + 0.05, END - 0.06, END + 0.02, 0, 2.8)),
  ...Array.from({ length: 11 }, (_, i) => -0.95 + (1.3 * i) / 10).map((x) =>
    box(x - 0.012, x + 0.012, END - 0.07, END - 0.03, 0.1, 2.7),
  ),
];

// Same order as HAZ in build_hall.py.
export const HAZARDS: Hazard[] = [
  ...[-4.5, 1.9, 6.0, 10.0].map((x): Hazard => ({ name: `hcol${x}`, cat: "wall", prims: [box(x - 0.28, x + 0.28, 4.22, 4.78, 0, 3.4)] })),
  ...[1.6, 2.5].map((y0, i): Hazard => ({
    name: `table${i}`,
    cat: "object",
    prims: [
      box(-3.6, -2.4, y0, y0 + 0.75, 0.72, 0.76),
      ...[-3.55, -2.45].flatMap((x) => [y0 + 0.05, y0 + 0.7].map((y) => box(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.72))),
    ],
  })),
  {
    name: "woodbench",
    cat: "object",
    prims: [
      box(-2.0, -1.6, 0.3, 2.1, 0.43, 0.47),
      ...[0, 1, 2, 3].map((i) => box(-2.0 + i * 0.1, -1.94 + i * 0.1, 0.3, 2.1, 0.47, 0.49)),
      ...[0.4, 1.95].map((y) => box(-1.98, -1.62, y, y + 0.05, 0, 0.43)),
    ],
  },
  ...[7.6, 11.6, 15.6, 19.6, 23.6, 27.6].map((y, i): Hazard => ({ name: `acol${i}`, cat: "wall", prims: [box(-1.4, -0.9, y - 0.25, y + 0.25, 0, 3.4)] })),
  { name: "bench_a1", cat: "object", prims: bench(-2.35, 17.6, 1) },
  { name: "bench_a2", cat: "object", prims: bench(-2.35, 21.6, 1) },
  { name: "bollard_t1", cat: "object", prims: bollard(-0.5, 7.4) },
  { name: "bollard_t2", cat: "object", prims: bollard(2.6, 7.4) },
  { name: "bollard", cat: "object", prims: bollard(0.25, 12.5) },
  { name: "planter0", cat: "drop", prims: [box(1.3, 3.0, 8.5, 16.0, 0, 0.45)] },
  { name: "planter1", cat: "drop", prims: [box(1.3, 3.0, 17.5, 24.5, 0, 0.45)] },
  { name: "branch", cat: "object", prims: branch() },
  { name: "cplanter", cat: "wall", prims: [box(6, 11, 13, 18, 0, 0.55)] },
  { name: "bench_c1", cat: "object", prims: bench(7.2, 12.2, 0) },
  { name: "bench_c2", cat: "object", prims: bench(9.7, 12.2, 0) },
  { name: "bench_c3", cat: "object", prims: bench(5.4, 15.5, -1) },
  {
    name: "van",
    cat: "wall",
    prims: [box(10.0, 12.0, 8.9, 13.6, 0.35, 2.3), box(10.05, 11.95, 8.4, 8.9, 0.35, 1.25), ...tyres()],
  },
  {
    name: "endwall",
    cat: "wall",
    prims: [
      box(-4, -1.1, END, END + 0.4, 0, 11),
      box(0.5, 1.4, END, END + 0.4, 0, 11),
      box(-1.1, 0.5, END, END + 0.4, 2.8, 11),
      ...doorFrame(),
    ],
  },
  {
    name: "stairs",
    cat: "drop",
    prims: Array.from({ length: 8 }, (_, i) => box(1.4, 4.2, END + 0.4 + 0.3 * i, END + 0.7 + 0.3 * i, -1.6, -0.17 * (i + 1))),
  },
  { name: "bin", cat: "object", prims: [box(-1.68, -1.25, END - 0.75, END - 0.3, 0, 0.82)] },
];

// Axis-aligned bounds of a hazard, as Blender's bound boxes give them.
export const bounds = (h: Hazard): { lo: V3; hi: V3 } => {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  const grow = (p: V3, r: V3) => {
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], p[i] - r[i]);
      hi[i] = Math.max(hi[i], p[i] + r[i]);
    }
  };
  for (const p of h.prims) {
    if (p.kind === "box") {
      grow(p.lo, [0, 0, 0]);
      grow(p.hi, [0, 0, 0]);
    } else if (p.kind === "ellipsoid") {
      grow(p.c, p.r);
    } else {
      // a cylinder's bounds: its end discs, padded by the radius across the axis
      const ax = [p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]];
      const len = Math.hypot(ax[0], ax[1], ax[2]);
      const pad = (r: number): V3 =>
        [0, 1, 2].map((i) => r * Math.sqrt(Math.max(0, 1 - (ax[i] / len) ** 2))) as V3;
      grow(p.a, pad(p.r1));
      grow(p.b, pad(p.r2));
    }
  }
  return { lo, hi };
};
