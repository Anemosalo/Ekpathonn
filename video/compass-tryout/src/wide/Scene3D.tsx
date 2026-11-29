import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import React, { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import {
  FAR,
  HazardKind,
  Hit,
  NSLICE,
  Decor,
  Obj,
  Pose,
  Pt,
  RANGE,
  SPAN_DEG,
  Scene,
  SliceRead,
  objectPoly,
} from "./scenes";

export const KIND_COLOR: Record<HazardKind, string> = {
  wall: "#5B8CFF",
  object: "#FFB020",
  drop: "#FF4D5E",
};
export const SENSOR = "#4FD1C5";
export const BRAND_YELLOW = "#FFD400";

// world (x, y) metres -> three (X, Z); Y is up
export const W = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, -y);

export type CameraSpec = { position: THREE.Vector3; target: THREE.Vector3; fov: number };

export const cameraFor = (scene: Scene, pose: Pose, yawOffset: number, distScale: number): CameraSpec => {
  const { yaw, pitch, dist, look } = scene.camera;
  if (scene.camera.pov) {
    // over his shoulder: behind him along his heading, a little above head height, looking ahead
    const h = ((pose.heading + yawOffset * 0.4) * Math.PI) / 180;
    const fx = Math.sin(h);
    const fy = Math.cos(h);
    const back = dist * distScale;
    return {
      // the footage camera is behind his LEFT shoulder (he fills the right of the frame, the door is left of centre)
      // raised a little so the ground field and the building both read; aimed slightly right like the footage
      position: W(pose.x - fx * back - fy * 0.35, pose.y - fy * back + fx * 0.35, 3.3),
      target: W(pose.x + fx * 5.5 + fy * 0.5, pose.y + fy * 5.5 - fx * 0.5, 0.9),
      fov: scene.camera.fov ?? 50,
    };
  }
  const d = dist * distScale;
  const yr = ((yaw + yawOffset) * Math.PI) / 180;
  const pr = (pitch * Math.PI) / 180;
  // look point follows him a little, so the framing stays on the action
  const lx = look[0] * 0.6 + pose.x * 0.4;
  const ly = look[1] * 0.6 + pose.y * 0.4;
  const cx = lx + d * Math.cos(pr) * Math.sin(yr);
  const cy = ly + d * Math.cos(pr) * Math.cos(yr);
  return { position: W(cx, cy, d * Math.sin(pr)), target: W(lx, ly, 0.6), fov: scene.camera.fov ?? 34 };
};

export const project = (cam: CameraSpec, width: number, height: number, p: THREE.Vector3) => {
  const c = new THREE.PerspectiveCamera(cam.fov, width / height, 0.1, 200);
  c.position.copy(cam.position);
  c.lookAt(cam.target);
  c.updateMatrixWorld();
  c.updateProjectionMatrix();
  const v = p.clone().project(c);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, behind: v.z > 1 };
};

const CameraRig: React.FC<{ cam: CameraSpec }> = ({ cam }) => {
  const { camera } = useThree();
  useLayoutEffect(() => {
    const c = camera as THREE.PerspectiveCamera;
    c.fov = cam.fov;
    c.position.copy(cam.position);
    c.lookAt(cam.target);
    c.updateProjectionMatrix();
  }, [camera, cam]);
  return null;
};

// ---------- geometry helpers ----------
const shapeOf = (poly: Pt[]) => {
  const s = new THREE.Shape();
  poly.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  s.closePath();
  return s;
};

const Extruded: React.FC<{
  poly: Pt[];
  h: number;
  base?: number;
  color: string;
  edge?: string;
  emissive?: string;
  glow?: number;
  opacity?: number;
}> = ({ poly, h, base = 0, color, edge = "#8EA3BA", emissive = "#000000", glow = 0, opacity = 1 }) => {
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(shapeOf(poly), { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    g.translate(0, base, 0);
    return g;
  }, [poly, h, base]);
  const edges = useMemo(() => new THREE.EdgesGeometry(geo, 25), [geo]);
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial
          color={color}
          roughness={0.82}
          metalness={0.05}
          emissive={emissive}
          emissiveIntensity={glow * 0.28}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={glow > 0 ? emissive : edge} transparent opacity={glow > 0 ? 0.95 : 0.55} />
      </lineSegments>
    </group>
  );
};

// a kerb along an open polyline
const Kerb: React.FC<{ poly: Pt[]; h: number; color: string; emissive: string; glow: number }> = ({
  poly,
  h,
  color,
  emissive,
  glow,
}) => (
  <group>
    {poly.slice(0, -1).map((a, i) => {
      const b = poly[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const mid = W((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, h / 2);
      return (
        <mesh key={i} position={mid} rotation={[0, ang, 0]} castShadow receiveShadow>
          <boxGeometry args={[len + 0.16, h, 0.16]} />
          <meshStandardMaterial color={color} roughness={0.85} emissive={emissive} emissiveIntensity={glow * 0.35} />
        </mesh>
      );
    })}
  </group>
);

const centroid = (poly: Pt[]): Pt => {
  const n = poly.length;
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
};

const bbox = (poly: Pt[]) => {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

// ---------- car ----------
// side profile, u = 0 front (sloping bonnet) ... 1 rear (upright hatch). In the footage the rear is the end
// nearest his path (x1), the front points away to his left (x0).
const flip = (p: Pt[]): Pt[] => p.map(([u, h]) => [1 - u, h]);
const BODY: Pt[] = flip([
  [0.0, 0.3], [0.0, 0.92], [0.05, 1.3], [0.13, 1.4], [0.56, 1.4], [0.8, 0.96], [0.97, 0.8], [1.0, 0.56], [1.0, 0.3],
]);
const GLASS: Pt[] = flip([[0.035, 0.97], [0.07, 1.27], [0.14, 1.35], [0.54, 1.35], [0.765, 0.97]]);
const profileGeo = (pts: Pt[], L: number, depth: number, z0: number) => {
  const s = new THREE.Shape();
  pts.forEach(([u, h], i) => (i === 0 ? s.moveTo(u * L, h) : s.lineTo(u * L, h)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 });
  g.translate(0, 0, z0);
  return g;
};
const CarBody: React.FC<{ L: number; Wd: number; glow: number; color: string }> = ({ L, Wd, glow, color }) => {
  const body = useMemo(() => profileGeo(BODY, L, Wd - 0.08, 0.04), [L, Wd]);
  const glass = useMemo(() => profileGeo(GLASS, L, Wd - 0.04, 0.02), [L, Wd]);
  const edges = useMemo(() => new THREE.EdgesGeometry(body, 30), [body]);
  return (
    <group>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial color="#AEB4BA" roughness={0.38} metalness={0.55} emissive={color} emissiveIntensity={glow * 0.1} />
      </mesh>
      <mesh geometry={glass}>
        <meshStandardMaterial color="#1A2430" roughness={0.15} metalness={0.6} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={glow > 0 ? color : "#C9D3DD"} transparent opacity={glow > 0 ? 0.9 : 0.35} />
      </lineSegments>
      {/* taillights on the upright rear (x = L), wrapping the two back corners */}
      {[0.1, Wd - 0.1].map((z) => (
        <mesh key={`tl-${z}`} position={[L + 0.03, 0.86, z]}>
          <boxGeometry args={[0.07, 0.26, 0.2]} />
          <meshStandardMaterial color="#C8202A" emissive="#FF2A36" emissiveIntensity={0.55} roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[L + 0.02, 0.36, Wd / 2]}>
        <boxGeometry args={[0.08, 0.16, Wd - 0.1]} />
        <meshStandardMaterial color="#2A2F35" roughness={0.6} />
      </mesh>
      {[0.17, 0.81].flatMap((u) => [0.02, Wd - 0.02].map((z) => (
        <mesh key={`${u}-${z}`} position={[u * L, 0.28, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.28, 0.28, 0.2, 28]} />
          <meshStandardMaterial color="#121519" roughness={0.6} />
        </mesh>
      )))}
    </group>
  );
};

// ---------- objects ----------
const ObjectMesh: React.FC<{ o: Obj; st: number; glow: number }> = ({ o, st, glow }) => {
  const poly = objectPoly(o, st);
  if (!poly) return null;
  const em = KIND_COLOR[o.kind];
  const g = glow * 0.9;
  switch (o.style) {
    case "building":
      return <Extruded poly={poly} h={o.height} color="#3A4657" emissive={em} glow={g * 0.55} />;
    case "column":
      return <Extruded poly={poly} h={o.height} color="#8D99A8" emissive={em} glow={g * 0.6} />;
    case "bench":
      return <Extruded poly={poly} h={o.height} base={0} color="#5C6B7D" emissive={em} glow={g} />;
    case "bed":
      return <Extruded poly={poly} h={o.height - 0.06} color="#1E3A2A" edge="#3E6B4F" />;
    case "ledge":
      return <Kerb poly={poly} h={o.height} color="#B9B2A0" emissive={em} glow={g * 0.8} />;
    case "plant": {
      const [cx, cy] = centroid(poly);
      return (
        <group position={W(cx, cy)}>
          <mesh position={[0, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.13, 0.4, 20]} />
            <meshStandardMaterial color="#A8442F" roughness={0.7} emissive={em} emissiveIntensity={g} />
          </mesh>
          <mesh position={[0, 0.85, 0]} castShadow>
            <icosahedronGeometry args={[0.32, 1]} />
            <meshStandardMaterial color="#3F7A4C" roughness={0.9} flatShading />
          </mesh>
        </group>
      );
    }
    case "car": {
      // a small hatchback (the footage shows a Renault Twingo, about 3.4 x 1.6 x 1.4 m), long side along world x
      const b = bbox(poly);
      const L = b.x1 - b.x0;
      const Wd = b.y1 - b.y0;
      return (
        <group position={W(b.x0, b.y1, 0)}>
          <CarBody L={L} Wd={Wd} glow={g} color={em} />
        </group>
      );
    }
    case "cat":
      return <Extruded poly={poly} h={o.height} base={0.0} color="#C9A27A" emissive={em} glow={g} />;
    case "person": {
      const [cx, cy] = centroid(poly);
      return (
        <group position={W(cx, cy)}>
          <mesh position={[0, 0.72, 0]} castShadow>
            <capsuleGeometry args={[0.2, 1.0, 6, 16]} />
            <meshStandardMaterial color="#6E4A7E" roughness={0.8} emissive={em} emissiveIntensity={g} />
          </mesh>
          <mesh position={[0, o.height - 0.12, 0]} castShadow>
            <sphereGeometry args={[0.12, 20, 16]} />
            <meshStandardMaterial color="#B98F72" roughness={0.7} />
          </mesh>
        </group>
      );
    }
    default:
      return null;
  }
};

// ---------- façade details ----------
const DecorMesh: React.FC<{ d: Decor }> = ({ d }) => {
  if (d.kind === "canopy") {
    return <Extruded poly={d.poly} h={0.08} base={d.z} color="#2C3642" edge="#6F8399" opacity={0.92} />;
  }
  const w = d.x1 - d.x0;
  const h = d.z1 - d.z0;
  const cx = (d.x0 + d.x1) / 2;
  const isDoor = d.kind === "door";
  const bars = Math.round(w / (isDoor ? 0.11 : 0.13));
  return (
    <group position={W(cx, d.y - 0.012, d.z0 + h / 2)}>
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial color={isDoor ? "#2F5E47" : "#17222D"} roughness={isDoor ? 0.7 : 0.25} metalness={isDoor ? 0.1 : 0.5} />
      </mesh>
      {/* frame */}
      <Line
        pts={[
          new THREE.Vector3(-w / 2, -h / 2, 0.01),
          new THREE.Vector3(w / 2, -h / 2, 0.01),
          new THREE.Vector3(w / 2, h / 2, 0.01),
          new THREE.Vector3(-w / 2, h / 2, 0.01),
          new THREE.Vector3(-w / 2, -h / 2, 0.01),
        ]}
        color={isDoor ? "#7FB89A" : "#8EA3BA"}
        opacity={0.8}
      />
      {/* security bars, as on the real doors and windows */}
      {Array.from({ length: bars - 1 }, (_, k) => {
        const x = -w / 2 + (w * (k + 1)) / bars;
        return (
          <Line
            key={k}
            pts={[new THREE.Vector3(x, -h / 2, 0.02), new THREE.Vector3(x, h / 2, 0.02)]}
            color={isDoor ? "#9CCBB2" : "#6F8399"}
            opacity={0.55}
          />
        );
      })}
      {isDoor ? (
        <Line pts={[new THREE.Vector3(0, -h / 2, 0.02), new THREE.Vector3(0, h / 2, 0.02)]} color="#CFE6D9" opacity={0.9} />
      ) : null}
    </group>
  );
};

// ---------- Nikos ----------
const Walker: React.FC<{ pose: Pose; t: number }> = ({ pose, t }) => {
  const yaw = (-pose.heading * Math.PI) / 180; // heading + = right (clockwise from above)
  const sway = Math.sin(t * 2 * Math.PI * 0.9) * 0.18;
  const caneAng = -0.32 + sway; // left-forward sweep
  const tipX = -0.18 + 1.15 * Math.sin(caneAng);
  const tipZ = -(0.05 + 1.15 * Math.cos(caneAng));
  const hand = new THREE.Vector3(-0.2, 0.86, -0.12);
  const tip = new THREE.Vector3(tipX, 0.01, tipZ);
  const caneMid = hand.clone().add(tip).multiplyScalar(0.5);
  const caneLen = hand.distanceTo(tip);
  const caneQ = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    tip.clone().sub(hand).normalize(),
  );
  return (
    <group position={W(pose.x, pose.y)} rotation={[0, yaw, 0]}>
      {/* ground ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <ringGeometry args={[0.36, 0.42, 48]} />
        <meshBasicMaterial color={BRAND_YELLOW} transparent opacity={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.011, 0]}>
        <circleGeometry args={[0.36, 48]} />
        <meshBasicMaterial color={BRAND_YELLOW} transparent opacity={0.12} />
      </mesh>
      {/* legs */}
      {[-0.1, 0.1].map((x) => (
        <mesh key={x} position={[x, 0.42, 0]} castShadow>
          <capsuleGeometry args={[0.075, 0.7, 4, 12]} />
          <meshStandardMaterial color="#1B2230" roughness={0.8} />
        </mesh>
      ))}
      {/* torso (dark jacket) */}
      <mesh position={[0, 1.18, 0]} castShadow>
        <capsuleGeometry args={[0.23, 0.5, 6, 18]} />
        <meshStandardMaterial color="#2A3346" roughness={0.75} />
      </mesh>
      {/* head */}
      <mesh position={[0, 1.66, 0]} castShadow>
        <sphereGeometry args={[0.13, 24, 18]} />
        <meshStandardMaterial color="#C79C7E" roughness={0.65} />
      </mesh>
      <mesh position={[0, 1.7, 0.04]} castShadow>
        <sphereGeometry args={[0.145, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
        <meshStandardMaterial color="#8A8D90" roughness={0.9} />
      </mesh>
      {/* phone held at chest, facing forward */}
      <mesh position={[0.12, 1.22, -0.3]} castShadow>
        <boxGeometry args={[0.075, 0.15, 0.012]} />
        <meshStandardMaterial color="#0B0D10" roughness={0.3} metalness={0.4} />
      </mesh>
      <mesh position={[0.12, 1.22, -0.307]}>
        <circleGeometry args={[0.012, 16]} />
        <meshBasicMaterial color={SENSOR} />
      </mesh>
      {/* white cane */}
      <mesh position={caneMid} quaternion={caneQ} castShadow>
        <cylinderGeometry args={[0.011, 0.011, caneLen, 8]} />
        <meshStandardMaterial color="#F2F2F2" roughness={0.4} />
      </mesh>
      <mesh position={[tipX, 0.03, tipZ]}>
        <sphereGeometry args={[0.03, 12, 10]} />
        <meshStandardMaterial color="#D23B3B" />
      </mesh>
    </group>
  );
};

// ---------- the sensor cone ----------
const wedgeGeo = (a0: number, a1: number, r: number, r0 = 0.0) => {
  const s = new THREE.Shape();
  const N = 10;
  const pt = (a: number, rr: number): [number, number] => [rr * Math.sin((a * Math.PI) / 180), rr * Math.cos((a * Math.PI) / 180)];
  s.moveTo(...pt(a0, r0));
  for (let i = 0; i <= N; i++) s.lineTo(...pt(a0 + ((a1 - a0) * i) / N, r));
  for (let i = N; i >= 0; i--) s.lineTo(...pt(a0 + ((a1 - a0) * i) / N, r0 || 0.0001));
  s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2); // shape (x, y) -> (x, 0, -y)
  return g;
};

const arcPoints = (r: number, a0: number, a1: number, n = 64) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return new THREE.Vector3(r * Math.sin(a), 0, -r * Math.cos(a));
  });

const Line: React.FC<{ pts: THREE.Vector3[]; color: string; opacity?: number; dashed?: boolean }> = ({
  pts,
  color,
  opacity = 1,
  dashed,
}) => {
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = dashed
      ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.12, gapSize: 0.1 })
      : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const l = new THREE.Line(g, m);
    if (dashed) l.computeLineDistances();
    return l;
  }, [pts, color, opacity, dashed]);
  return <primitive object={line} />;
};

const SensorCone: React.FC<{ pose: Pose; slices: SliceRead[]; play: Hit | null; on: number }> = ({
  pose,
  slices,
  play,
  on,
}) => {
  const yaw = (-pose.heading * Math.PI) / 180;
  const half = SPAN_DEG / 2;
  return (
    <group position={W(pose.x, pose.y, 0.02)} rotation={[0, yaw, 0]}>
      {/* full 5 m field, faint */}
      <mesh geometry={useMemo(() => wedgeGeo(-half, half, RANGE), [half])}>
        <meshBasicMaterial color={SENSOR} transparent opacity={0.05 * on} depthWrite={false} />
      </mesh>
      {/* each slice reaches to its nearest hit */}
      {slices.map((s, i) => {
        const r = s.hit ? s.hit.dist : RANGE;
        const audible = !!s.hit && s.hit.dist <= FAR;
        const isPlay = audible && play && s.hit!.obj.id === play.obj.id;
        const col = isPlay ? KIND_COLOR[play!.obj.kind] : SENSOR;
        return (
          <mesh key={i} geometry={wedgeGeo(s.a0 + 0.35, s.a1 - 0.35, r, 0.45)} position={[0, 0.002 * i, 0]}>
            <meshBasicMaterial
              color={col}
              transparent
              opacity={(isPlay ? 0.42 : s.hit ? 0.2 : 0.1) * on}
              depthWrite={false}
            />
          </mesh>
        );
      })}
      {/* slice dividers */}
      {Array.from({ length: NSLICE + 1 }, (_, i) => {
        const a = ((-half + (SPAN_DEG * i) / NSLICE) * Math.PI) / 180;
        return (
          <Line
            key={i}
            pts={[new THREE.Vector3(0.45 * Math.sin(a), 0, -0.45 * Math.cos(a)), new THREE.Vector3(RANGE * Math.sin(a), 0, -RANGE * Math.cos(a))]}
            color={SENSOR}
            opacity={(i === 0 || i === NSLICE ? 0.7 : 0.18) * on}
          />
        );
      })}
      <Line pts={arcPoints(RANGE, -half, half)} color={SENSOR} opacity={0.7 * on} />
      <Line pts={arcPoints(FAR, -half, half)} color="#FFFFFF" opacity={0.75 * on} dashed />
    </group>
  );
};

// LiDAR returns: a vertical stack of points where each ray meets a surface
const LidarPoints: React.FC<{ slices: SliceRead[]; on: number; frame: number }> = ({ slices, on, frame }) => {
  const geo = useMemo(() => {
    const pos: number[] = [];
    const col: number[] = [];
    const cNear = new THREE.Color("#FFFFFF");
    const cFar = new THREE.Color(SENSOR);
    slices.forEach((s) =>
      s.rays.forEach((h, ri) => {
        if (!h) return;
        const top = Math.min(h.obj.height, 2.2);
        const n = Math.max(2, Math.round(top / 0.14));
        for (let k = 0; k < n; k++) {
          // tiny deterministic jitter so the cloud reads as measured points, not a grid
          const j = Math.sin((ri + 1) * 12.9898 + k * 78.233 + frame * 0.37) * 0.5;
          const hgt = 0.06 + (k / (n - 1)) * (top - 0.08) + j * 0.03;
          const p = W(h.x, h.y, hgt);
          pos.push(p.x, p.y, p.z);
          const c = h.dist <= FAR ? cNear : cFar;
          col.push(c.r, c.g, c.b);
        }
      }),
    );
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [slices, frame]);
  return (
    <points geometry={geo}>
      <pointsMaterial size={0.055} vertexColors transparent opacity={0.95 * on} sizeAttenuation depthWrite={false} />
    </points>
  );
};

// sound ripples at the point being sounded, breathing at the app's breath rate
const Ripples: React.FC<{ hit: Hit; t: number; rate: number; on: number }> = ({ hit, t, rate, on }) => {
  const col = KIND_COLOR[hit.obj.kind];
  return (
    <group position={W(hit.x, hit.y, 0.03)}>
      {[0, 1, 2].map((k) => {
        const ph = (t * rate + k / 3) % 1;
        const r = 0.12 + ph * 0.9;
        return (
          <mesh key={k} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[r, r + 0.035, 64]} />
            <meshBasicMaterial color={col} transparent opacity={(1 - ph) * 0.85 * on} depthWrite={false} />
          </mesh>
        );
      })}
      <mesh position={[0, 0.6, 0]}>
        <sphereGeometry args={[0.07, 20, 16]} />
        <meshBasicMaterial color={col} transparent opacity={on} />
      </mesh>
      <Line pts={[new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.6, 0)]} color={col} opacity={0.8 * on} />
    </group>
  );
};

const Trail: React.FC<{ pts: Pt[] }> = ({ pts }) => (
  <group>
    {pts.map(([x, y], i) => (
      <mesh key={i} position={W(x, y, 0.015)} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.045, 16]} />
        <meshBasicMaterial color={BRAND_YELLOW} transparent opacity={0.25 + (0.55 * (i + 1)) / pts.length} />
      </mesh>
    ))}
  </group>
);

const Ground: React.FC = () => {
  const grid = useMemo(() => {
    const g = new THREE.GridHelper(60, 60, "#223041", "#16202C");
    (g.material as THREE.Material).transparent = true;
    (g.material as THREE.Material).opacity = 0.9;
    return g;
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color="#0E141B" roughness={1} />
      </mesh>
      <primitive object={grid} position={[0, 0.004, 0]} />
    </group>
  );
};

export type Scene3DProps = {
  width: number;
  height: number;
  scene: Scene;
  st: number; // source time
  t: number; // composition seconds (for idle motion)
  frame: number;
  pose: Pose;
  slices: SliceRead[];
  play: Hit | null;
  cam: CameraSpec;
  sensorOn: number; // 0..1
  trail: Pt[];
};

export const Scene3D: React.FC<Scene3DProps> = ({ width, height, scene, st, t, frame, pose, slices, play, cam, sensorOn, trail }) => {
  return (
    <ThreeCanvas
      width={width}
      height={height}
      shadows
      dpr={1}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      camera={{ fov: cam.fov, near: 0.1, far: 200, position: cam.position.toArray() as [number, number, number] }}
      style={{ background: "transparent" }}
    >
      <CameraRig cam={cam} />
      <fog attach="fog" args={["#0A0F15", 14, 34]} />
      <hemisphereLight args={["#B9C9E0", "#0B0F14", 0.75]} />
      <directionalLight
        position={[-6, 12, 5]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[8, 6, -10]} intensity={0.35} color="#7FA6FF" />
      <Ground />
      <Trail pts={trail} />
      {scene.objects.map((o) => (
        <ObjectMesh key={o.id} o={o} st={st} glow={play && play.obj.id === o.id ? 0.55 + 0.25 * Math.sin(t * Math.PI * 2 * 0.8) : 0} />
      ))}
      {(scene.decor ?? []).map((d, i) => <DecorMesh key={i} d={d} />)}
      <SensorCone pose={pose} slices={slices} play={play} on={sensorOn} />
      <LidarPoints slices={slices} on={sensorOn} frame={frame} />
      {play && sensorOn > 0 ? <Ripples hit={play} t={t} rate={0.4 + 0.7 * Math.max(0, Math.min(1, 1 - (play.dist - 0.4) / 2.2))} on={sensorOn} /> : null}
      <Walker pose={pose} t={t} />
    </ThreeCanvas>
  );
};
