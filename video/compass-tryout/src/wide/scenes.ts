// Floor plans of the spots Nikos walks through, ported from video/act3/scenes.py (metres).
// World: +y = the way the scene is laid out, heading 0 faces +y, positive heading = turned right.
// Times in poses/tracks are SOURCE times of the original clips (IMG_1198 / IMG_1199).
// These plans are reconstructed from the footage by eye, not logged by the app.

export type Pt = [number, number];
export type HazardKind = "wall" | "object" | "drop";

export type Obj = {
  id: string;
  label: string; // Greek label shown in the scene
  kind: HazardKind; // the sound Compass would use for it
  poly: Pt[];
  closed?: boolean; // default true
  solid?: boolean; // false = not seen by the sensor (flat ground area)
  height: number; // metres, for the 3D build
  style: "building" | "column" | "car" | "plant" | "cat" | "person" | "bench" | "ledge" | "bed";
  track?: [number, number, number, number][]; // [t, x, y, rotDeg]; poly is local to the track
};

export type Scene = {
  key: string;
  title: string;
  place: string;
  clip: 1198 | 1199;
  objects: Obj[];
  pose: [number, number, number, number][]; // [t, x, y, headingDeg]
  path?: Pt[]; // where he walked before the clip starts
  said: { t0: number; t1: number; text: string; dir: string }[]; // what Nikos reports, source times
  camera: { yaw: number; pitch: number; dist: number; look: Pt; pov?: boolean; fov?: number };
  decor?: Decor[]; // visual detail only (doors, windows, canopy): not seen by the sensor model
};

// Flat details on a façade (x0..x1 along the wall at depth y, z0..z1 height), or a canopy slab
export type Decor =
  | { kind: "door" | "window"; x0: number; x1: number; y: number; z0: number; z1: number }
  | { kind: "canopy"; poly: Pt[]; z: number };

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const circle = (cx: number, cy: number, r: number, n = 18): Pt[] =>
  Array.from({ length: n }, (_, k) => [
    cx + r * Math.cos((2 * Math.PI * k) / n),
    cy + r * Math.sin((2 * Math.PI * k) / n),
  ]);

const CAT_LOCAL: Pt[] = [
  [-0.22, -0.08],
  [0.22, -0.08],
  [0.26, 0],
  [0.22, 0.08],
  [-0.22, 0.08],
];

// IMG_1199 0:06-0:16, facing the façade (green doors, barred windows), turned a little left of square.
const WALL: Scene = {
  key: "wall",
  title: "Πρόσοψη με πράσινες πόρτες",
  place: "Πρόσοψη κτιρίου",
  clip: 1199,
  objects: [
    {
      id: "facade",
      label: "Τοίχος",
      kind: "wall",
      style: "building",
      height: 3.4,
      poly: [
        [-4.5, 2.0],
        [-0.3, 2.0],
        [-0.3, 2.16],
        [1.1, 2.16],
        [1.1, 2.0],
        [4.5, 2.0],
        [4.5, 2.3],
        [-4.5, 2.3],
      ],
    },
    { id: "pot", label: "Γλάστρα", kind: "object", style: "plant", height: 0.75, poly: circle(-1.7, 1.78, 0.17) },
    {
      id: "cat",
      label: "Γάτα",
      kind: "object",
      style: "cat",
      height: 0.28,
      poly: CAT_LOCAL,
      track: [
        [14.4, -1.5, 1.0, 10],
        [15.97, -0.45, 0.62, 18],
      ],
    },
  ],
  // Footage (try-out 0.0 and 4.95-6.5 s): he stands just right of the double door's centre line, about 2 m
  // from the façade (door leaf ~550 px tall at ~3 m from the camera), turned left of square; in the first
  // 1.5 s he turns from facing the window left of the door towards the door.
  pose: [
    [4.3, 0.8, 0.0, -42],
    [6.3, 0.8, 0.0, -31],
    [8.5, 0.8, 0.03, -29],
    [10.5, 0.82, 0.05, -32],
    [12.5, 0.82, 0.06, -30],
    [15.97, 0.83, 0.1, -28],
  ],
  said: [
    { t0: 6.5, t1: 7.85, text: "«Τώρα άκουσα έναν ήχο»", dir: "" },
    { t0: 10.2, t1: 15.97, text: "«Κέντρο και δεξιά»", dir: "κέντρο-δεξιά" },
  ],
  camera: { yaw: -150, pitch: 34, dist: 8.2, look: [0.9, 1.1] },
};

// IMG_1199 0:22-0:27, the wall runs on his right. In the footage (try-out 6.5-9.7 s, camera on his left) the
// arcade column he swerved from is still AHEAD-right of him, between him and the wall, with the red pot by it
// and the metal seats beyond it. So the column is what sounds here (the team: «Τον ακούσατε τον τοίχο;»).
const SWERVE: Scene = {
  key: "swerve",
  title: "Στοά με κολόνες",
  place: "Στοά",
  clip: 1199,
  objects: [
    { id: "wall", label: "Τοίχος", kind: "wall", style: "building", height: 3.2, poly: rect(1.55, -6.0, 1.8, 9.0) },
    { id: "column", label: "Κολόνα", kind: "wall", style: "column", height: 3.2, poly: rect(0.7, 2.5, 1.16, 2.96) },
    { id: "pot", label: "Γλάστρα", kind: "object", style: "plant", height: 0.75, poly: circle(1.33, 2.2, 0.15) },
    { id: "bench1", label: "Καθίσματα", kind: "object", style: "bench", height: 0.45, poly: rect(1.05, 3.4, 1.5, 5.6) },
    { id: "column2", label: "Κολόνα", kind: "wall", style: "column", height: 3.2, poly: rect(0.7, 7.0, 1.16, 7.46) },
  ],
  pose: [
    [22.4, 0.06, 0.05, -6],
    [24.0, 0.0, 0.55, -3],
    [25.6, -0.04, 1.05, -1],
    [27.3, -0.06, 1.6, -2],
  ],
  path: [
    [0.62, -2.6],
    [0.6, -2.0],
    [0.52, -1.5],
    [0.36, -1.05],
    [0.2, -0.6],
    [0.1, -0.25],
    [0.06, 0.05],
  ],
  said: [{ t0: 22.6, t1: 24.46, text: "«Έστριψα για να αποφύγω τον τοίχο»", dir: "" }],
  camera: { yaw: -130, pitch: 36, dist: 8.6, look: [0.5, 0.4] },
};

// IMG_1199 0:37-0:43, courtyard path; a raised planter's kerb runs in diagonally on his left.
const LEDGE: Scene = {
  key: "ledge",
  title: "Πεζόδρομος με παρτέρια",
  place: "Αυλή",
  clip: 1199,
  objects: [
    {
      id: "bed",
      label: "Παρτέρι",
      kind: "wall",
      style: "bed",
      solid: false,
      height: 0.42,
      poly: [
        [-6, -4],
        [-1.75, -4],
        [-0.85, 3.0],
        [-6, 3.0],
      ],
    },
    {
      id: "planter",
      label: "Πεζούλι",
      kind: "wall",
      style: "ledge",
      height: 0.42,
      closed: false,
      poly: [
        [-1.75, -4],
        [-0.85, 3.0],
        [-3.0, 3.0],
      ],
    },
    { id: "bed2", label: "Παρτέρι", kind: "wall", style: "bed", solid: false, height: 0.42, poly: rect(-3.6, 3.9, -0.55, 7.5) },
    {
      id: "planter2",
      label: "Πεζούλι",
      kind: "wall",
      style: "ledge",
      height: 0.42,
      closed: false,
      poly: [
        [-3.6, 3.9],
        [-0.55, 3.9],
        [-0.55, 7.5],
      ],
    },
    {
      id: "building",
      label: "Κτίριο",
      kind: "wall",
      style: "building",
      height: 6.5,
      poly: [
        [2.4, -6],
        [2.4, 0.6],
        [2.24, 0.6],
        [2.24, 2.0],
        [2.4, 2.0],
        [2.4, 4.2],
        [2.7, 4.2],
        [2.7, -6],
      ],
    },
    { id: "bench", label: "Παγκάκι", kind: "object", style: "bench", height: 0.45, poly: rect(1.75, 2.4, 2.2, 3.9) },
    {
      id: "p1",
      label: "Άτομο",
      kind: "object",
      style: "person",
      height: 1.65,
      poly: circle(0, 0, 0.23),
      track: [
        [37.7, -0.35, 5.0, 0],
        [43.3, -0.3, 5.05, 0],
      ],
    },
    {
      id: "p2",
      label: "Άτομο",
      kind: "object",
      style: "person",
      height: 1.62,
      poly: circle(0, 0, 0.23),
      track: [
        [37.7, 0.6, 5.3, 0],
        [43.3, 0.62, 5.3, 0],
      ],
    },
  ],
  pose: [
    [37.7, 0.0, -0.55, 0],
    [40.0, 0.0, -0.2, -2],
    [43.3, 0.02, 0.3, -3],
  ],
  said: [{ t0: 37.94, t1: 41.94, text: "«Ακούω έναν ελάχιστο βόμβο, κέντρο και αριστερά μου»", dir: "κέντρο-αριστερά" }],
  camera: { yaw: -150, pitch: 36, dist: 9.0, look: [-0.4, 1.6] },
};

// IMG_1198 0:29-0:48, walking towards the building; a small parked car ahead-left.
const CAR = rect(-3.9, 1.8, -0.3, 3.45);
const OBST_OBJECTS: Obj[] = [
  { id: "car", label: "Αυτοκίνητο", kind: "object", style: "car", height: 1.42, poly: CAR },
  {
    id: "facade",
    label: "Κτίριο",
    kind: "wall",
    style: "building",
    height: 6.5,
    poly: [
      [-9, 7.2],
      [0.4, 7.2],
      [0.4, 7.36],
      [1.8, 7.36],
      [1.8, 7.2],
      [9, 7.2],
      [9, 7.5],
      [-9, 7.5],
    ],
  },
  { id: "col1", label: "Κολόνα", kind: "wall", style: "column", height: 3.1, poly: rect(-2.7, 6.2, -2.3, 6.6) },
  { id: "col2", label: "Κολόνα", kind: "wall", style: "column", height: 3.1, poly: rect(1.3, 6.2, 1.7, 6.6) },
  { id: "col3", label: "Κολόνα", kind: "wall", style: "column", height: 3.1, poly: rect(5.3, 6.2, 5.7, 6.6) },
];

const OBST: Scene = {
  key: "car",
  title: "Σταθμευμένο αυτοκίνητο",
  place: "Είσοδος κτιρίου",
  clip: 1198,
  objects: OBST_OBJECTS,
  pose: [
    [29.4, 0.0, -3.4, 0],
    [31.5, 0.0, -2.4, 1],
    [34.0, 0.0, -1.1, -1],
    [36.0, 0.0, -0.2, -2],
    [36.85, 0.0, -0.12, -2],
    [38.8, 0.0, -0.12, -3],
    [41.4, 0.0, -0.1, -5],
    [44.0, 0.02, -0.08, -7],
    [47.93, 0.05, -0.05, -9],
  ],
  said: [
    { t0: 35.95, t1: 37.1, text: "«Τώρα»", dir: "" },
    { t0: 40.7, t1: 42.2, text: "«Ακούω το… βββ»", dir: "" }, // he imitates the hum (film caption: "Ακούω το *βββ*")
    { t0: 43.6, t1: 47.93, text: "«Κέντρο και λίγο αριστερά μου»", dir: "κέντρο-αριστερά" },
  ],
  camera: { yaw: 140, pitch: 40, dist: 9.4, look: [-1.0, 1.4] },
};

// After the car: the car's rear now ahead-left, outside the field; the building straight ahead beyond 5 m.
// Not in scenes.py; this is the frame the "open space" freeze is taken from (tryout 22.07-23.17 s).
const OPEN: Scene = {
  key: "open",
  title: "Ανοιχτός χώρος μπροστά",
  place: "Είσοδος κτιρίου",
  clip: 1198,
  objects: OBST_OBJECTS,
  // Footage (try-out 22.1-23.17 s, camera straight behind him): he has stepped forward and to the right of
  // the car's rear and faces the building doors. The car's rear corner is ahead-left at about 45-55° and
  // 1.3-1.5 m (rear wheel ~250 px across at ~1.7 m from the camera), i.e. outside the ±30° field; the doors
  // are about 6 m ahead (double door ~170 px wide), beyond the 5 m range.
  // Checked again against try-out 22.1-22.4 s (user review): the car's back (taillight, rear wheel) is right
  // beside him on his LEFT, about level with him, the rest of the car running off to the left. So he stands
  // next to the rear corner, not behind it. Heading 12°: the door is a little left of centre (23.17 s) and the
  // car's back face stays just outside the -30° edge of the field, so nothing sounds.
  pose: [[0, 0.6, 1.5, 12]],
  path: [
    [0.05, -0.05],
    [0.25, 0.4],
    [0.45, 0.95],
  ],
  said: [{ t0: 0, t1: 999, text: "«Εκεί δεν τα ακούω καθόλου»", dir: "" }],
  // Seen like the footage: from just behind him, looking where he faces (the doors and barred windows)
  camera: { yaw: 0, pitch: 0, dist: 2.9, look: [0, 0], pov: true, fov: 44 },
  decor: [
    // the double door sits in the recess (x 0.4-1.8, y 7.36), a little left of straight ahead, as in the footage
    { kind: "door", x0: 0.5, x1: 1.7, y: 7.35, z0: 0, z1: 2.35 },
    { kind: "window", x0: 2.25, x1: 4.15, y: 7.19, z0: 0.9, z1: 2.45 },
    { kind: "window", x0: 4.6, x1: 6.5, y: 7.19, z0: 0.9, z1: 2.45 },
    { kind: "window", x0: -2.2, x1: -0.3, y: 7.19, z0: 0.9, z1: 2.45 },
    { kind: "window", x0: -5.0, x1: -3.1, y: 7.19, z0: 0.9, z1: 2.45 },
    // the canopy over the entrance, on the columns at y 6.2-6.6
    { kind: "canopy", poly: [[-6, 5.9], [8, 5.9], [8, 7.2], [-6, 7.2]], z: 3.1 },
  ],
};

export const SCENES = { WALL, SWERVE, LEDGE, OBST, OPEN };

// ---- Timeline: try-out clip time (public/compass-tryout.mp4) -> scene + source time ----
// Offsets lined up on the speech: tryout caption times vs. video/act3/edl.py source times.
type Span = { t0: number; t1: number; scene: Scene; offset: number };
export const SPANS: Span[] = [
  { t0: 0.0, t1: 1.77, scene: WALL, offset: 4.3 },
  { t0: 1.77, t1: 4.93, scene: WALL, offset: 4.3 }, // "Τώρα άκουσα" 2.20 <-> 6.50
  { t0: 4.93, t1: 6.53, scene: WALL, offset: 4.74 }, // "Κέντρο και δεξιά" 5.46 <-> 10.20
  { t0: 6.53, t1: 9.7, scene: SWERVE, offset: 15.9 }, // "Έστριψα" 6.70 <-> 22.60
  { t0: 9.7, t1: 13.73, scene: LEDGE, offset: 27.92 }, // "Τώρα ακούω" 10.02 <-> 37.94
  { t0: 13.73, t1: 16.97, scene: OBST, offset: 15.46 }, // "Τώρα θέλω" 14.04 <-> 29.50
  { t0: 16.97, t1: 18.2, scene: OBST, offset: 18.35 }, // "Τώρα" 17.60 <-> 35.95
  { t0: 18.2, t1: 19.57, scene: OBST, offset: 22.64 }, // "Ακούω" 18.06 <-> 40.70
  { t0: 19.57, t1: 20.73, scene: OBST, offset: 24.02 }, // "Κέντρο" 19.58 <-> 43.60
  { t0: 20.73, t1: 22.07, scene: OBST, offset: 25.88 }, // "Ωραία" 21.22 <-> 47.10
  { t0: 22.07, t1: 99, scene: OPEN, offset: 0 },
];

// Final composition frame (30 fps) -> try-out clip time, following Composition.tsx:
// intro 0-190, part 1 190-820 (clip 0-21 s), car freeze 820-980 (21.00 s),
// part 2 980-1045 (21.00-23.17 s), open-space freeze 1045-1170 (23.17 s), logo 1170-1268.
export type Phase = "intro" | "walk" | "carFreeze" | "openFreeze" | "outro";
export const timeline = (frame: number): { phase: Phase; clip: number } => {
  if (frame < 190) return { phase: "intro", clip: 0 };
  if (frame < 820) return { phase: "walk", clip: (frame - 190) / 30 };
  if (frame < 980) return { phase: "carFreeze", clip: 21.0 };
  if (frame < 1045) return { phase: "walk", clip: 21 + (frame - 980) / 30 };
  if (frame < 1170) return { phase: "openFreeze", clip: 23.1667 };
  return { phase: "outro", clip: 23.1667 };
};

export const spanAt = (clip: number): Span =>
  SPANS.find((s) => clip >= s.t0 && clip < s.t1) ?? SPANS[SPANS.length - 1];

// ---- Geometry ----
const smooth = (u: number) => u * u * (3 - 2 * u);
export function lerpKeys<T extends number[]>(keys: T[], t: number): number[] {
  if (t <= keys[0][0]) return keys[0].slice(1);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b[0]) {
      const u = smooth((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
      return a.slice(1).map((x, k) => x + (b[k + 1] - x) * u);
    }
  }
  return keys[keys.length - 1].slice(1);
}

export const objectPoly = (o: Obj, st: number): Pt[] | null => {
  if (!o.track) return o.poly;
  if (st < o.track[0][0] || st > o.track[o.track.length - 1][0]) return null;
  const [cx, cy, rot] = lerpKeys(o.track, st);
  const c = Math.cos((rot * Math.PI) / 180);
  const s = Math.sin((rot * Math.PI) / 180);
  return o.poly.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
};

// The app's numbers (ios/Compass/DepthSlicer.swift, SoundConfig.swift)
export const RANGE = 5.0; // LiDAR depth used, metres
export const SPAN_DEG = 60; // sensing cone
export const NSLICE = 9;
export const FAR = 2.6; // beyond this a hazard is silent
export const NEAR = 0.4;
export const RAYS_PER_SLICE = 7;

const segHit = (ox: number, oy: number, dx: number, dy: number, a: Pt, b: Pt): number | null => {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a[0] - ox) * ey - (a[1] - oy) * ex) / den;
  const u = ((a[0] - ox) * dy - (a[1] - oy) * dx) / den;
  if (t > 1e-4 && u >= 0 && u <= 1) return t;
  return null;
};

export type Hit = { dist: number; obj: Obj; x: number; y: number; angle: number };
export type Pose = { x: number; y: number; heading: number };

export const poseAt = (scene: Scene, st: number): Pose => {
  const [x, y, heading] = lerpKeys(scene.pose, st);
  return { x, y, heading };
};

// One ray, angle relative to his heading (deg, + = right)
export const castRay = (scene: Scene, st: number, pose: Pose, relDeg: number): Hit | null => {
  const a = ((pose.heading + relDeg) * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = Math.cos(a);
  let best: Hit | null = null;
  for (const o of scene.objects) {
    if (o.solid === false) continue;
    const poly = objectPoly(o, st);
    if (!poly) continue;
    const n = o.closed === false ? poly.length - 1 : poly.length;
    for (let i = 0; i < n; i++) {
      const t = segHit(pose.x, pose.y, dx, dy, poly[i], poly[(i + 1) % poly.length]);
      if (t !== null && t <= RANGE && (!best || t < best.dist)) {
        best = { dist: t, obj: o, x: pose.x + dx * t, y: pose.y + dy * t, angle: relDeg };
      }
    }
  }
  return best;
};

export type SliceRead = { center: number; a0: number; a1: number; hit: Hit | null; rays: (Hit | null)[] };

export const readSlices = (scene: Scene, st: number, pose: Pose): SliceRead[] =>
  Array.from({ length: NSLICE }, (_, s) => {
    const w = SPAN_DEG / NSLICE;
    const a0 = -SPAN_DEG / 2 + s * w;
    const rays = Array.from({ length: RAYS_PER_SLICE }, (_, r) =>
      castRay(scene, st, pose, a0 + (w * (r + 0.5)) / RAYS_PER_SLICE),
    );
    const hit = rays.reduce<Hit | null>((m, h) => (h && (!m || h.dist < m.dist) ? h : m), null);
    return { center: a0 + w / 2, a0, a1: a0 + w, hit, rays };
  });

// Hazards as HazardMapper.swift builds them: neighbouring slices whose distances differ by at most
// joinTolerance (0.35 m) form one hazard. Its sound sits at the slice-centre angle the app picks:
// a wide surface across the centre is placed straight ahead, otherwise at the mean angle of its nearest slices.
const JOIN = 0.35;
const CENTER_TOL = 0.15;
const rad = (d: number) => (d * Math.PI) / 180;

// CompassEngine (live mode) calls it with the default maxRange = SoundConfig.farDistance, so a slice whose
// nearest point is beyond 2.6 m breaks a group, exactly like an empty slice.
export const hazards = (slices: SliceRead[], pose: Pose): Hit[] => {
  const groups: SliceRead[][] = [];
  let cur: SliceRead[] = [];
  for (const s of slices) {
    if (!s.hit || s.hit.dist > FAR) {
      if (cur.length) groups.push(cur);
      cur = [];
      continue;
    }
    const last = cur[cur.length - 1];
    if (last && Math.abs(last.hit!.dist - s.hit.dist) > JOIN) {
      groups.push(cur);
      cur = [];
    }
    cur.push(s);
  }
  if (cur.length) groups.push(cur);

  return groups.map((g) => {
    const nearest = Math.min(...g.map((s) => s.hit!.dist));
    const nearestItem = g
      .filter((s) => s.hit!.dist <= nearest + 0.02)
      .reduce((m, s) => (Math.abs(s.center) < Math.abs(m.center) ? s : m));
    const minA = g[0].center;
    const maxA = g[g.length - 1].center;
    const spansCenter = (minA < 0 && maxA > 0) || g.some((s) => Math.abs(rad(s.center)) <= 0.18);
    const centerBest = g
      .filter((s) => Math.abs(rad(s.center)) <= 0.24)
      .reduce<SliceRead | null>((m, s) => (!m || s.hit!.dist < m.hit!.dist ? s : m), null);
    let angle: number;
    let dist: number;
    if (spansCenter && g.length >= 3 && centerBest && centerBest.hit!.dist <= nearest + CENTER_TOL) {
      angle = centerBest.center;
      dist = centerBest.hit!.dist;
    } else {
      const close = g.filter((s) => s.hit!.dist <= nearest + CENTER_TOL);
      angle = close.reduce((a, s) => a + s.center, 0) / close.length;
      dist = nearest;
    }
    const a = rad(pose.heading + angle);
    return {
      dist,
      angle,
      obj: nearestItem.hit!.obj,
      x: pose.x + Math.sin(a) * dist,
      y: pose.y + Math.cos(a) * dist,
    };
  });
};

// The one hazard Compass plays (SoundConfig.maxVoices = 1): the nearest hazard inside FAR.
// Simplification: today's AttentionFilter also mutes obstacles outside a ±0.38 m walking corridor (and, standing
// still, beyond 2.0 m). The try-out contradicts that (he hears the planter on his left, and the façade at ~2.3 m
// along his heading while standing), so this follows the footage: the build he used sounded the nearest hazard in the field.
export const playing = (slices: SliceRead[], pose: Pose): Hit | null =>
  hazards(slices, pose)
    .filter((h) => h.dist <= FAR)
    .reduce<Hit | null>((m, h) => (!m || h.dist < m.dist ? h : m), null);

// Does what he says match the sensor's direction?
export const agrees = (said: string, angle: number): boolean => {
  if (said.includes("δεξιά")) return angle > -1;
  if (said.includes("αριστερά")) return angle < 1;
  return Math.abs(angle) < 10;
};

// SoundConfig.params for a continuous field (wall / object)
export const voice = (dist: number) => {
  const t = Math.min(1, Math.max(0, (dist - NEAR) / (FAR - NEAR)));
  const c = 1 - t;
  const loud = 0.08 + 0.92 * Math.pow(c, 1.8);
  const cutoff = 550 * Math.pow(2200 / 550, Math.pow(c, 1.3));
  const breathHz = 0.4 + 0.7 * c;
  return { closeness: c, loud, cutoff, breathHz };
};

export const directionWord = (deg: number): string => {
  const a = Math.abs(deg);
  if (a < 3) return "κέντρο";
  if (a < 17) return deg < 0 ? "κέντρο, λίγο αριστερά" : "κέντρο, λίγο δεξιά";
  return deg < 0 ? "αριστερά" : "δεξιά";
};

export const KIND_LABEL: Record<HazardKind, string> = {
  wall: "Τοίχος",
  object: "Αντικείμενο",
  drop: "Σκαλί / κενό",
};
export const KIND_SOUND: Record<HazardKind, string> = {
  wall: "χαμηλό βουητό",
  object: "χαμηλό βουητό",
  drop: "ψηλός τόνος, παλμοί",
};
