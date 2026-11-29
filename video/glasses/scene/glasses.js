// Compass Glasses: exploded build, Act 2 of the demo film.
// Every frame is a pure function of time: renderAt(t) sets the whole scene from t alone,
// so the headless renderer can jump to any frame and the output is identical every run.
//
// Units: 1 unit = 1 cm. The glasses face +z; the arms run back along -z.
// Hardware follows SPEC.md "Recommended tech / Compass Glasses" and video/GLASSES_BRIEF.md.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export const W = 1920, H = 1080, FPS = 60, DURATION = 20.0, FRAMES = 1200;
const SS = 1.5;                       // supersampling: render at 2880×1620, downscale to 1080p
// ?scale=2 renders 4K stills (3840×2160, MSAA only). The film always uses scale 1.
export const OUT = Math.max(1, +(new URLSearchParams(location.search).get('scale') || 1));
const RS = OUT > 1 ? OUT : SS;        // render size relative to 1080p
const COL = {
  bg: '#050607', wall: '#5A96FF', drop: '#FF3C32',
  graphite: '#2d3136', module: '#111316',
};

// ───────────────────────── easing & timing helpers ─────────────────────────
const clamp01 = x => Math.min(1, Math.max(0, x));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const expoOut = u => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * u));
const p2io = u => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const p2out = u => 1 - (1 - u) * (1 - u);
const lerp = (a, b, u) => a + (b - a) * u;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// fade in over [a,b], hold, fade out over [c,d]
const window4 = (t, a, b, c, d) => Math.min(seg(t, a, b), 1 - seg(t, c, d));

// ───────────────────────── renderer, scene, camera ─────────────────────────
export const glCanvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance',
});
renderer.setPixelRatio(1);
renderer.setSize(W * RS, H * RS, false);
renderer.setClearColor(COL.bg, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

const camera = new THREE.PerspectiveCamera(30, W / H, 0.02, 300);

// One warm key, one cool rim, a faint fill.
const key = new THREE.DirectionalLight('#ffdcb6', 2.6);
key.position.set(-9, 15, 12);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
key.shadow.radius = 6;
key.shadow.bias = -0.0004;
scene.add(key);
const rim = new THREE.DirectionalLight('#9dbcff', 2.4);
rim.position.set(11, 7, -15);
scene.add(rim);
scene.add(new THREE.HemisphereLight('#1c2228', '#050607', 0.5));

// ───────────────────────── textures (drawn at runtime, no files) ─────────────────────────
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const radialAlpha = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#999'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(c);
})();
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pcbTex = canvasTex(512, 128, (g, w, h) => {
  g.fillStyle = '#1d3a2e'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(200,152,84,0.8)'; g.lineWidth = 1.5;
  for (let i = 0; i < 46; i++) {
    let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 3; k++) { if (k % 2) y = rnd() * h; else x = rnd() * w; g.lineTo(x, y); }
    g.stroke();
  }
  g.fillStyle = 'rgba(200,160,90,0.8)';
  for (let i = 0; i < 70; i++) g.fillRect(rnd() * w, rnd() * h, 4, 4);
});
const grilleTex = canvasTex(256, 128, (g, w, h) => {
  g.fillStyle = '#16191c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#050607';
  for (let y = 10; y < h - 6; y += 12) for (let x = 10 + ((y / 12) % 2) * 6; x < w - 6; x += 12) {
    g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill();
  }
});

// ───────────────────────── materials ─────────────────────────
const solidClip = new THREE.Plane(V(-1, 0, 0), -20);   // keeps x <= s (the solid sweeps in left → right)
const lineClip = new THREE.Plane(V(1, 0, 0), 20);      // keeps x >= s (lines remain where the solid hasn't reached)

const graphite = new THREE.MeshStandardMaterial({
  color: COL.graphite, roughness: 0.55, metalness: 0.12, envMapIntensity: 0.45, clippingPlanes: [solidClip],
});
const armMat = graphite.clone(); armMat.clippingPlanes = [solidClip];
const moduleMat = new THREE.MeshStandardMaterial({ color: COL.module, roughness: 0.5, metalness: 0.15, envMapIntensity: 0.5 });
const glassBlack = new THREE.MeshPhysicalMaterial({
  color: '#030405', roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3,
});
const lensCoat = new THREE.MeshPhysicalMaterial({
  color: '#020306', roughness: 0.28, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.18,
  iridescence: 0.55, iridescenceIOR: 1.5, iridescenceThicknessRange: [120, 320], envMapIntensity: 0.32,
});
const emitterMat = new THREE.MeshPhysicalMaterial({
  color: '#1a0d14', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.0,
});
const bezelMat = new THREE.MeshStandardMaterial({ color: '#5d646b', roughness: 0.38, metalness: 0.9, envMapIntensity: 0.9 });
const eyeLens = new THREE.MeshPhysicalMaterial({
  color: '#a9bdc9', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1,
  envMapIntensity: 1.0, depthWrite: false, clippingPlanes: [solidClip],
});
const padMat = new THREE.MeshPhysicalMaterial({
  color: '#3a4146', roughness: 0.35, transparent: true, opacity: 0.6, clippingPlanes: [solidClip],
});
const hingeMat = new THREE.MeshStandardMaterial({ color: '#6b7279', roughness: 0.4, metalness: 0.85, clippingPlanes: [solidClip] });
const pcbMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.55, metalness: 0.05, color: '#ffffff' });
const chipMat = new THREE.MeshStandardMaterial({ color: '#0a0b0d', roughness: 0.45, metalness: 0.2 });
const batteryMat = new THREE.MeshStandardMaterial({ color: '#8a949e', roughness: 0.5, metalness: 0.15, envMapIntensity: 0.6 });
const grilleMat = new THREE.MeshStandardMaterial({ map: grilleTex, roughness: 0.7, metalness: 0.2 });
const speakerMat = new THREE.MeshStandardMaterial({ color: '#1a1d21', roughness: 0.5, metalness: 0.2 });

const lineRes = new THREE.Vector2(W * RS, H * RS);
const frameLineMat = new LineMaterial({
  color: COL.wall, linewidth: 1.6 * RS, transparent: true, opacity: 1, depthWrite: false,
  resolution: lineRes, clippingPlanes: [lineClip],
});
frameLineMat.clipping = true;
const LINE_RED = new THREE.Color(COL.drop), LINE_BLUE = new THREE.Color(COL.wall);
const armLineMat = frameLineMat.clone();
armLineMat.clippingPlanes = [lineClip]; armLineMat.clipping = true;

// ───────────────────────── geometry helpers ─────────────────────────
function rrShape(w, h, r, Klass = THREE.Shape) {
  const s = new Klass(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function edgeLines(geo, mat, threshold = 40) {
  const lg = new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo, threshold));
  return new LineSegments2(lg, mat);
}
const frameSolid = new THREE.Group(); const frameLines = new THREE.Group();
scene.add(frameSolid, frameLines);
// A frame piece: solid mesh + its contour lines (lineGeo lets rounded boxes draw as clean outlines).
function framePiece(geo, mat, pos, rot = [0, 0, 0], { lineGeo = geo, lineMat = frameLineMat, lines = true, key = '' } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(pos); m.rotation.set(...rot); m.castShadow = true; m.receiveShadow = true;
  m.userData.key = key;          // used by the explode page; the film ignores it
  frameSolid.add(m);
  if (lines) {
    const l = edgeLines(lineGeo, lineMat);
    l.position.copy(pos); l.rotation.set(...rot); l.userData.key = key; frameLines.add(l);
  }
  return m;
}

// ───────────────────────── the bare frame ─────────────────────────
const LENS_X = 3.25;
const rimGeo = (() => {
  const s = rrShape(5.5, 4.1, 1.6); s.holes.push(rrShape(4.86, 3.46, 1.3, THREE.Path));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 40 });
  g.translate(0, 0, -0.15); return g;
})();
const lensGeo = (() => {
  const g = new THREE.ExtrudeGeometry(rrShape(4.9, 3.5, 1.32), { depth: 0.1, bevelEnabled: false, curveSegments: 40 });
  g.translate(0, 0, -0.05); return g;
})();
for (const sx of [-1, 1]) {
  const side = sx < 0 ? 'L' : 'R';
  framePiece(rimGeo, graphite, V(sx * LENS_X, 0, 0), [0, 0, 0], { key: 'rim' + side });
  const lens = new THREE.Mesh(lensGeo, eyeLens); lens.position.set(sx * LENS_X, 0, 0); lens.userData.key = 'lens' + side; frameSolid.add(lens);
  // nose pads
  const pad = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), padMat);
  pad.scale.set(0.7, 1.4, 0.5); pad.position.set(sx * 0.82, -0.55, -0.42); pad.userData.key = 'pad' + side; frameSolid.add(pad);
  // end pieces and hinges
  framePiece(new RoundedBoxGeometry(0.9, 0.9, 0.55, 4, 0.14), graphite, V(sx * 6.15, 0.55, -0.1), [0, 0, 0],
    { lineGeo: new THREE.BoxGeometry(0.9, 0.9, 0.55), key: 'end' + side });
  framePiece(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 32), hingeMat, V(sx * 6.45, 0.55, -0.48), [0, 0, 0], { key: 'hinge' + side });
}
// Bridge: a top keystone that carries the forward sensor and the camera, a lower block for the downward sensor.
framePiece(new RoundedBoxGeometry(2.5, 0.78, 0.62, 4, 0.16), graphite, V(0, 1.4, 0.02), [0, 0, 0],
  { lineGeo: new THREE.BoxGeometry(2.5, 0.78, 0.62), key: 'bridgeTop' });
framePiece(new RoundedBoxGeometry(1.36, 0.6, 0.56, 4, 0.16), graphite, V(0, 0.42, 0.04), [0, 0, 0],
  { lineGeo: new THREE.BoxGeometry(1.36, 0.6, 0.56), key: 'bridgeLow' });

// Arms: side profile extruded to 0.42 cm thick, with the ear bend at the back.
const ARM_X = 6.45, ARM_Z0 = -0.62;
const armGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0.48); s.lineTo(10.5, 0.3);
  s.quadraticCurveTo(13.6, 0.28, 14.3, -1.7);
  s.quadraticCurveTo(14.38, -2.08, 13.95, -1.96);
  s.quadraticCurveTo(13.2, -0.42, 10.5, -0.3);
  s.lineTo(0, -0.48); s.lineTo(0, 0.48);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 32 });
  g.translate(0, 0, -0.17);
  g.rotateY(Math.PI / 2);        // profile x → world -z, extrusion → world x
  return g;
})();
const arms = [];
for (const sx of [-1, 1]) {
  const a = framePiece(armGeo, armMat, V(sx * ARM_X, 0.5, ARM_Z0), [0, 0, 0], { lineMat: armLineMat, key: sx < 0 ? 'armL' : 'armR' });
  arms.push(a);
}

// ───────────────────────── parts that fly in ─────────────────────────
const parts = {};
function part(keyName, arrive, from, spin = [0, 0, 0]) {
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  parts[keyName] = { group: g, arrive, from, spin };
  return g;
}
const shadowed = o => o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });

// Depth sensor module: small rectangle, two round apertures (emitter, receiver). Returns the receiver centre.
function depthSensor(g) {
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.42, 0.28, 5, 0.07), moduleMat);
  g.add(body);
  const zf = 0.14;
  // emitter (left)
  const em = new THREE.Mesh(new THREE.CircleGeometry(0.058, 96), emitterMat); em.position.set(-0.22, 0, zf + 0.001); g.add(em);
  const emRing = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.008, 16, 128), bezelMat); emRing.position.set(-0.22, 0, zf + 0.002); g.add(emRing);
  // receiver (right): bezel, dark glass, coated inner lens
  const rx = new THREE.Group(); rx.position.set(0.2, 0, zf); g.add(rx);
  const bez = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.011, 24, 192), bezelMat); bez.position.z = 0.003; rx.add(bez);
  const well = new THREE.Mesh(new THREE.CylinderGeometry(0.091, 0.091, 0.03, 128, 1, true), chipMat);
  well.rotation.x = Math.PI / 2; well.position.z = -0.012; rx.add(well);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.091, 128), glassBlack); glass.position.z = -0.002; rx.add(glass);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 128, 32, 0, Math.PI * 2, 0, 0.5), lensCoat);
  dome.rotation.x = Math.PI / 2; dome.position.z = -0.106; rx.add(dome);   // a shallow cap peeking through the glass
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.026, 96), bezelMat); inner.position.z = 0.001; rx.add(inner);
  shadowed(g);
  return rx;
}

// Forward depth sensor: top of the bridge, facing straight ahead.
const fwd = part('fwd', 3.15, V(2.5, 5.5, 7.5), [0.5, -0.6, 0.3]);
fwd.position.set(-0.05, 1.42, 0.47);
const fwdRx = depthSensor(fwd);
// Downward depth sensor: lower bridge, tilted 35° down to the ground ahead.
const DOWN_TILT = THREE.MathUtils.degToRad(35);
const down = part('down', 6.6, V(1.8, -5.5, 6.5), [-0.5, 0.5, 0.2]);
down.position.set(0, 0.36, 0.44); down.rotation.x = DOWN_TILT;
const downRx = depthSensor(down);
// Small camera: beside the forward sensor on the bridge.
const cam = part('cam', 10.05, V(5.5, 2.5, 6.5), [0.3, 0.8, 0]);
cam.position.set(0.83, 1.42, 0.43);
{
  cam.add(new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.4, 0.24, 4, 0.06), moduleMat));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.016, 16, 96), bezelMat); ring.position.z = 0.125; cam.add(ring);
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.1, 64, 24, 0, Math.PI * 2, 0, 0.9), lensCoat);
  lens.rotation.x = Math.PI / 2; lens.position.z = 0.06; cam.add(lens);
  shadowed(cam);
}
// Microphone: a tiny MEMS module on the bridge, opposite the camera (left of the forward
// sensor), for talking to Compass. Like a real MEMS mic: a metal lid with one pinhole port.
const mic = part('mic', 10.05, V(-5.5, 2.5, 6.5), [0.3, -0.8, 0]); // lands with the camera
mic.position.set(-0.86, 1.42, 0.43);
{
  mic.add(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.2, 0.18, 4, 0.05), moduleMat));
  const lid = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.14, 0.02, 3, 0.008), bezelMat); lid.position.z = 0.09; mic.add(lid);
  const port = new THREE.Mesh(new THREE.CircleGeometry(0.016, 40), glassBlack); port.position.z = 0.1011; mic.add(port);
  shadowed(mic);
}
// Open-ear speakers: inner face of each arm, near the ear. The grille sits just proud of the arm's inner surface.
const speakers = [];
for (const sx of [1, -1]) {
  const g = part(sx > 0 ? 'spkR' : 'spkL', sx > 0 ? 12.55 : 12.65, V(-sx * 3.6, 0.7, 0.4), [0, sx * 0.6, 0]);
  g.position.set(sx * 6.32, 0.5, -10.2);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.48, 1.2, 4, 0.08), speakerMat));
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.36), grilleMat);
  gr.rotation.y = -sx * Math.PI / 2; gr.position.x = -sx * 0.125; g.add(gr);
  shadowed(g); speakers.push({ g, sx });
}
// Battery cells (one per arm, so the weight is balanced and off the nose).
for (const sx of [1, -1]) {
  const g = part(sx > 0 ? 'batR' : 'batL', 13.85, V(0, 0, -9));
  g.position.set(sx * ARM_X, 0.42, -6.4);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.5, 3.2, 4, 0.1), batteryMat));
  shadowed(g);
}
// Bluetooth board, right arm, components on the inner face.
const board = part('board', 14.2, V(0, 2.6, 0));
board.position.set(ARM_X, 0.5, -2.65);
{
  board.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 2.8), pcbMat));
  const chips = [[0, 0.02, -0.55, 0.32, 0.5], [0, -0.02, 0.35, 0.36, 0.36], [0, 0.18, 1.0, 0.12, 0.6]];
  for (const [, y, z, h, l] of chips) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, l), chipMat); c.position.set(-0.05, y, z); board.add(c);
  }
  shadowed(board);
}
// Motion sensor (IMU), a small chip on the board's inner face.
const imu = part('imu', 14.5, V(0, 2.0, 0));
imu.position.set(ARM_X - 0.065, 0.5, -1.62);
imu.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.24), chipMat)); shadowed(imu);
for (const k of ['batR', 'batL', 'board', 'imu']) parts[k].group.traverse(m => { if (m.isMesh) m.receiveShadow = false; });

// ───────────────────────── ground with contact shadow ─────────────────────────
const GROUND_Y = -3.2;
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ color: '#0f1215', roughness: 1, metalness: 0, alphaMap: radialAlpha, transparent: true, envMapIntensity: 0, depthWrite: false }),
);
ground.rotation.x = -Math.PI / 2; ground.position.set(0, GROUND_Y, -4); ground.receiveShadow = true;
scene.add(ground);

// ───────────────────────── sensing cones (the only glow in the film) ─────────────────────────
const wallColor = new THREE.Color(COL.wall);
const coneVert = /* glsl */`
  attribute float d; varying float vD; varying float vY;
  void main(){ vD = d; vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const coneFrag = /* glsl */`
  uniform vec3 uColor; uniform float uAlpha; uniform float uReach; uniform float uGround; uniform float uBase; uniform float uFront;
  varying float vD; varying float vY;
  void main(){
    if (vY < uGround) discard;
    float inside = 1.0 - smoothstep(uReach - 0.03, uReach, vD);
    float fall = pow(1.0 - vD, 1.4);
    float front = exp(-pow((vD - uReach) / 0.03, 2.0)) * step(0.002, uReach);
    float a = uAlpha * (uBase * fall * inside + uFront * front * (1.0 - 0.6 * vD));
    gl_FragColor = vec4(uColor, a);
  }`;
function makeCone(L, halfDeg) {
  const h = Math.tan(THREE.MathUtils.degToRad(halfDeg)) * L;
  const c = [[-h, -h], [h, -h], [h, h], [-h, h]];
  const pos = [], dd = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    pos.push(0, 0, 0, a[0], a[1], L, b[0], b[1], L); dd.push(0, 1, 1);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fg.setAttribute('d', new THREE.Float32BufferAttribute(dd, 1));
  const uniforms = () => ({ uColor: { value: wallColor }, uAlpha: { value: 0 }, uReach: { value: 0 }, uGround: { value: GROUND_Y }, uBase: { value: 0.07 }, uFront: { value: 0.32 } });
  const faceMat = new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: coneVert, fragmentShader: coneFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const face = new THREE.Mesh(fg, faceMat);
  // the four edges, brighter
  const lp = [], ld = [];
  for (const [x, y] of c) { lp.push(0, 0, 0, x, y, L); ld.push(0, 1); }
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  lgeo.setAttribute('d', new THREE.Float32BufferAttribute(ld, 1));
  const edgeMat = new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: coneVert, fragmentShader: coneFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  edgeMat.uniforms.uBase.value = 0.7; edgeMat.uniforms.uFront.value = 0;
  const edges = new THREE.LineSegments(lgeo, edgeMat);
  // the travelling scan square at the cone's front
  const sq = new THREE.BufferGeometry();
  sq.setAttribute('position', new THREE.Float32BufferAttribute([-h, -h, L, h, -h, L, h, h, L, -h, h, L], 3));
  sq.setAttribute('d', new THREE.Float32BufferAttribute([1, 1, 1, 1], 1));
  const sqMat = new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: coneVert, fragmentShader: /* glsl */`
    uniform vec3 uColor; uniform float uAlpha; uniform float uGround; varying float vY;
    void main(){ if (vY < uGround) discard; gl_FragColor = vec4(uColor, uAlpha); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const square = new THREE.LineLoop(sq, sqMat);
  const grp = new THREE.Group(); grp.add(face, edges, square);
  return { grp, L, h, faceMat, edgeMat, square, sqMat };
}
const fwdCone = makeCone(19, 22.5);   // VL53L8CX-class field of view, about 45° square
scene.add(fwdCone.grp);
const downCone = makeCone(16, 22.5);
scene.add(downCone.grp);

// Footprint of the downward cone on the ground, with a curb edge (the one hazard shown: a drop, in red).
const footMat = new THREE.ShaderMaterial({
  uniforms: {
    uInv: { value: new THREE.Matrix4() }, uTan: { value: Math.tan(THREE.MathUtils.degToRad(22.5)) },
    uReachL: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: wallColor },
    uDrop: { value: new THREE.Color(COL.drop) }, uCurbZ: { value: 7.2 }, uCurbA: { value: 0 },
  },
  vertexShader: /* glsl */`varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: /* glsl */`
    uniform mat4 uInv; uniform float uTan; uniform float uReachL; uniform float uAlpha; uniform vec3 uColor; uniform vec3 uDrop; uniform float uCurbZ; uniform float uCurbA;
    varying vec3 vW;
    void main(){
      vec3 p = (uInv * vec4(vW,1.0)).xyz;
      if (p.z <= 0.0 || p.z > uReachL) discard;
      float ex = uTan * p.z - abs(p.x), ey = uTan * p.z - abs(p.y);
      if (ex < 0.0 || ey < 0.0) discard;
      float e = min(ex, ey);
      float edge = 1.0 - smoothstep(0.0, 0.07, e);
      vec2 gcell = abs(fract(vW.xz * 1.0) - 0.5); vec2 fw = fwidth(vW.xz) * 1.2;
      float grid = max(1.0 - smoothstep(0.0, fw.x, 0.5 - gcell.x), 1.0 - smoothstep(0.0, fw.y, 0.5 - gcell.y));
      float a = uAlpha * (0.07 + 0.22 * grid + 0.7 * edge);
      vec3 col = uColor;
      float curb = 1.0 - smoothstep(0.0, 0.06, abs(vW.z - uCurbZ));
      col = mix(col, uDrop, curb * uCurbA);
      a = max(a, curb * uCurbA * uAlpha * 0.95);
      gl_FragColor = vec4(col, a);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
footMat.extensions = { derivatives: true };
const foot = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), footMat);
foot.rotation.x = -Math.PI / 2; foot.position.set(0, GROUND_Y + 0.01, 8);
scene.add(foot);

// Sound rings rippling out of each speaker grille toward the ear.
const ringMat = () => new THREE.ShaderMaterial({
  uniforms: { uR: { value: 0.3 }, uA: { value: 0 }, uColor: { value: wallColor }, uMax: { value: 2.4 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`uniform float uR; uniform float uA; uniform vec3 uColor; uniform float uMax; varying vec2 vUv;
    void main(){ float r = length(vUv - 0.5) * 2.0 * uMax; float a = uA * exp(-pow((r - uR) / 0.03, 2.0)); gl_FragColor = vec4(uColor, a); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
const rings = [];
for (const { g, sx } of speakers) {
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 4.8), ringMat());
    m.rotation.y = Math.PI / 2;
    scene.add(m);
    rings.push({ m, sx, i, base: g.position.clone().add(V(-sx * 0.14, 0, 0)) });
  }
}

// ───────────────────────── camera path ─────────────────────────
// Each key: time, look-at target, view direction (target → camera), distance. Between keys: power2.inOut,
// target lerped, direction slerped, distance interpolated in log space so zooms feel even.
const K = [
  { t: 0.0,  tg: [0, 0.35, -5.2], dir: [0.62, 0.30, 0.72], d: 36 },
  { t: 2.7,  tg: [0, 0.45, -5.0], dir: [0.60, 0.30, 0.74], d: 33.5 },
  { t: 4.3,  tg: [0, 1.35, 0.45], dir: [0.86, 0.24, 0.45], d: 10.5 },
  { t: 6.3,  tg: [0, 0.9, 5.0],   dir: [0.96, 0.20, 0.20], d: 23 },
  { t: 7.6,  tg: [0, 0.4, 0.5],   dir: [0.85, 0.30, 0.43], d: 9.5 },
  { t: 9.6,  tg: [0, -1.6, 5.0],  dir: [0.72, 0.60, 0.35], d: 19 },
  { t: 10.9, tg: [0.5, 1.2, 0.45], dir: [0.38, 0.14, 0.91], d: 8.6 },
  { t: 12.3, tg: [0.5, 1.2, 0.45], dir: [0.35, 0.13, 0.93], d: 8.0 },
  { t: 13.3, tg: [6.45, 0.4, -8.6], dir: [-0.78, 0.52, 0.36], d: 13 },
  { t: 15.6, tg: [6.45, 0.45, -4.2], dir: [-0.80, 0.50, 0.33], d: 13 },
  { t: 16.9, tg: [0, 0.6, -1.0],  dir: [0, 0.05, 1], d: 30 },
  { t: 17.5, tg: [0, 0.6, -1.0],  dir: [0, 0.05, 1], d: 29 },
];
for (const k of K) { k.tg = V(...k.tg); k.dir = V(...k.dir).normalize(); }
const PUSH_T0 = 17.5, PUSH_T1 = 19.5, PUSH_END = 20.0;
const D_19_5 = 0.74, D_END = 0.62;             // receiver bezel Ø0.214 → about 54% → 64% of frame height
const aperture = new THREE.Vector3();          // world centre of the forward receiver aperture (set at init)

const _tg = new THREE.Vector3(), _dir = new THREE.Vector3();
function cameraAt(t) {
  let tg, dir, d;
  if (t < PUSH_T0) {
    let i = 0; while (i < K.length - 2 && t >= K[i + 1].t) i++;
    const a = K[i], b = K[i + 1];
    const u = p2io(seg(t, a.t, b.t));
    tg = _tg.copy(a.tg).lerp(b.tg, u);
    dir = _dir.copy(a.dir).lerp(b.dir, u).normalize();
    d = Math.exp(lerp(Math.log(a.d), Math.log(b.d), u));
  } else {
    const last = K[K.length - 1];
    const u = p2io(seg(t, PUSH_T0, 19.1));
    tg = _tg.copy(last.tg).lerp(aperture, u);
    dir = _dir.copy(last.dir).lerp(V(0, 0, 1), u).normalize();
    // log-distance: cubic Hermite from (17.5, ln29, slope 0) to (19.5, ln0.74, slope s), then linear to the end,
    // so the push is still moving in the last half second.
    const s = (Math.log(D_END) - Math.log(D_19_5)) / (PUSH_END - PUSH_T1);
    if (t <= PUSH_T1) {
      const T = PUSH_T1 - PUSH_T0, x = (t - PUSH_T0) / T;
      const h00 = 2 * x ** 3 - 3 * x ** 2 + 1, h01 = -2 * x ** 3 + 3 * x ** 2, h11 = x ** 3 - x ** 2;
      d = Math.exp(h00 * Math.log(last.d) + h01 * Math.log(D_19_5) + h11 * T * s);
    } else {
      d = Math.exp(Math.log(D_19_5) + s * (t - PUSH_T1));
    }
  }
  camera.position.copy(tg).addScaledVector(dir, d);
  camera.lookAt(tg);
  camera.near = Math.max(0.004, Math.min(0.5, d * 0.02));
  camera.far = 300;
  camera.updateProjectionMatrix();
  return { d };
}

// ───────────────────────── captions (preview only; the edit sets the real ones) ─────────────────────────
const anchors = {
  frame: () => V(-LENS_X, 2.05, 0.15),
  fwd: () => fwdRx.getWorldPosition(new THREE.Vector3()),
  down: () => down.getWorldPosition(new THREE.Vector3()),
  cam: () => cam.getWorldPosition(new THREE.Vector3()).add(V(0, 0, 0.12)),
  spk: () => speakers[0].g.getWorldPosition(new THREE.Vector3()).add(V(-0.13, 0, 0)),
  bat: () => parts.batR.group.getWorldPosition(new THREE.Vector3()),
  rim: () => V(-LENS_X - 2.3, -0.9, 0.2),
};
export const CAPTIONS = [
  { id: 1, in: 0.5,  out: 2.9,  text: 'Compass Glasses', tag: 'concept', anchor: 'frame' },
  { id: 2, in: 4.0,  out: 6.4,  text: 'Sees chest and head height, where the cane can’t reach', anchor: 'fwd' },
  { id: 3, in: 7.2,  out: 9.9,  text: 'Looks down for steps and curbs', anchor: 'down' },
  { id: 4, in: 10.4, out: 12.3, text: 'Camera only when you ask the AI', anchor: 'cam' },
  { id: 5, in: 12.9, out: 15.9, text: 'Open-ear speakers. Battery in the arms, not on the nose.', anchor: 'spk', anchor2: 'bat', switchAt: 14.3 },
  { id: 6, in: 16.6, out: 18.0, text: 'About 50 g', anchor: 'rim' },
];
const TEXT_X = 120, TEXT_Y = 990;      // baseline of the caption line, lower-left
function project(v) {
  const p = v.clone().project(camera);
  return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, front: p.z < 1 };
}
export function captionState(t) {
  return CAPTIONS.map(c => {
    const a = c.anchor2 && t >= c.switchAt ? c.anchor2 : c.anchor;
    const vis = window4(t, c.in, c.in + 0.25, c.out - 0.25, c.out);
    return { ...c, vis, anchorName: a, pt: project(anchors[a]()) };
  }).filter(c => c.vis > 0);
}
export function drawCaptions(ctx, t) {
  for (const c of captionState(t)) {
    ctx.save();
    ctx.globalAlpha = c.vis;
    ctx.font = '500 44px Inter, "Helvetica Neue", Arial, sans-serif';
    ctx.letterSpacing = '-0.88px';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(c.text, TEXT_X, TEXT_Y);
    let w = ctx.measureText(c.text).width;
    if (c.tag) {
      ctx.font = '400 44px Inter, "Helvetica Neue", Arial, sans-serif';
      ctx.globalAlpha = c.vis * 0.6;
      ctx.fillText('  ·  ' + c.tag, TEXT_X + w, TEXT_Y);
      ctx.globalAlpha = c.vis;
    }
    // leader: from the caption's top-left up to the part, with a small dot on the part
    const lx = TEXT_X + 2, ly = TEXT_Y - 52;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(c.pt.x, c.pt.y); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(c.pt.x, c.pt.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// ───────────────────────── renderAt(t): the whole film ─────────────────────────
let lastClipMode = null;
export function renderAt(t) {
  t = Math.min(Math.max(t, 0), DURATION);

  // 0–2.3 s: blue contour lines, then a left → right sweep turns them into matte graphite
  const sweep = lerp(-7.8, 7.8, p2io(seg(t, 0.45, 2.3)));
  const s = t < 0.45 ? -20 : (t > 2.3 ? 20 : sweep);
  solidClip.constant = s;                  // keep x <= s
  lineClip.constant = -s;                  // keep x >= s
  frameLineMat.opacity = 1 - seg(t, 2.1, 2.7);
  // Act 1 ends on red stairs lines: the contour lines start in drop red and turn wall blue over the first 0.5 s
  const tint = p2io(seg(t, 0, 0.5));
  frameLineMat.color.copy(LINE_RED).lerp(LINE_BLUE, tint);
  if (t < 3) armLineMat.color.copy(frameLineMat.color); else armLineMat.color.copy(LINE_BLUE);
  ground.material.opacity = p2io(seg(t, 0.8, 2.6));   // the contact shadow arrives with the solid, not before
  frameLines.visible = frameLineMat.opacity > 0.001 || t > 12;

  // arms: x-ray while the battery, board and motion sensor slide inside
  const xray = window4(t, 13.45, 13.8, 15.2, 15.6);
  const clipMode = t < 3 ? 'clip' : 'free';
  if (clipMode !== lastClipMode) {
    armLineMat.clippingPlanes = clipMode === 'clip' ? [lineClip] : [];
    armLineMat.needsUpdate = true; lastClipMode = clipMode;
  }
  armLineMat.opacity = t < 3 ? frameLineMat.opacity : xray * 0.75;
  const wantTransparent = xray > 0.001;
  if (armMat.transparent !== wantTransparent) { armMat.transparent = wantTransparent; armMat.needsUpdate = true; }  // OPAQUE is a compile-time define
  armMat.opacity = 1 - 0.9 * xray;
  armMat.depthWrite = xray < 0.5;
  for (const a of arms) a.castShadow = xray < 0.5;
  for (const l of frameLines.children) l.visible = (l.material === armLineMat) ? armLineMat.opacity > 0.001 : frameLineMat.opacity > 0.001;

  // parts: fly in from off-screen, expo.out over 0.6 s
  for (const p of Object.values(parts)) {
    const u = (t - p.arrive) / 0.6;
    const g = p.group;
    if (!g.userData.home) g.userData.home = { pos: g.position.clone(), rot: g.rotation.clone() };
    const home = g.userData.home;
    g.visible = u >= 0;
    const e = expoOut(clamp01(u));
    g.position.copy(home.pos).addScaledVector(p.from, 1 - e);
    g.rotation.set(home.rot.x + p.spin[0] * (1 - e), home.rot.y + p.spin[1] * (1 - e), home.rot.z + p.spin[2] * (1 - e));
  }
  scene.updateMatrixWorld(true);

  // forward cone: chest and head height
  {
    const a = window4(t, 3.95, 4.25, 6.3, 7.0);
    const reach = p2out(seg(t, 4.0, 5.5));
    fwdCone.grp.visible = a > 0;
    fwdCone.grp.position.copy(fwdRx.getWorldPosition(new THREE.Vector3()));
    fwdCone.grp.rotation.set(0, 0, 0);
    setCone(fwdCone, a, reach);
  }
  // downward cone: steps and curbs, with its footprint on the ground
  {
    const a = window4(t, 7.0, 7.3, 9.7, 10.4);
    const reach = p2out(seg(t, 7.1, 8.7));
    downCone.grp.visible = a > 0;
    downCone.grp.position.copy(downRx.getWorldPosition(new THREE.Vector3()));
    downCone.grp.rotation.set(DOWN_TILT, 0, 0);
    downCone.grp.updateMatrixWorld(true);
    setCone(downCone, a, reach);
    foot.visible = a > 0;
    footMat.uniforms.uInv.value.copy(downCone.grp.matrixWorld).invert();
    footMat.uniforms.uReachL.value = reach * downCone.L;
    footMat.uniforms.uAlpha.value = a;
    footMat.uniforms.uCurbA.value = seg(t, 8.0, 8.4);
  }
  // sound rings from both speakers, toward the ear
  {
    const a = window4(t, 12.85, 13.0, 14.6, 15.1);
    for (const r of rings) {
      const ph = ((t - 12.85) * 0.9 + r.i / 3) % 1;
      const on = t >= 12.85 + r.i * 0.37 && a > 0;
      r.m.visible = on;
      r.m.position.copy(r.base).add(V(-r.sx * ph * 1.4, 0, 0));
      r.m.material.uniforms.uR.value = 0.25 + ph * 1.9;
      r.m.material.uniforms.uA.value = a * (1 - ph) * 0.9;
    }
  }

  cameraAt(t);
  renderer.render(scene, camera);
}
function setCone(c, a, reach) {
  c.faceMat.uniforms.uAlpha.value = a; c.faceMat.uniforms.uReach.value = reach;
  c.edgeMat.uniforms.uAlpha.value = a * 0.8; c.edgeMat.uniforms.uReach.value = reach;
  c.square.visible = reach > 0.01 && reach < 0.999;
  c.square.scale.set(reach, reach, reach);
  c.sqMat.uniforms.uAlpha.value = a * 0.9 * (1 - reach * 0.6);
}

// world centre of the receiver once everything is home
renderAt(19.9);
fwdRx.getWorldPosition(aperture);

// Composite one 1080p frame: the supersampled 3D render, optionally with captions.
export function composite(ctx, t, withCaptions) {
  renderAt(t);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W * OUT, H * OUT);
  ctx.drawImage(glCanvas, 0, 0, W * OUT, H * OUT);
  if (withCaptions) { ctx.save(); ctx.scale(OUT, OUT); drawCaptions(ctx, t); ctx.restore(); }
}

export function gpuInfo() {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
}

// Caption anchor points in 1080p pixels, for NOTES.md.
export function captionReport() {
  return CAPTIONS.map(c => {
    const at = tt => { renderAt(tt); const a = c.anchor2 && tt >= c.switchAt ? c.anchor2 : c.anchor; const p = project(anchors[a]()); return { t: +tt.toFixed(2), anchor: a, x: Math.round(p.x), y: Math.round(p.y) }; };
    const pts = [at(c.in), at((c.in + c.out) / 2), at(c.out - 0.01)];
    if (c.switchAt) pts.splice(1, 0, at(c.switchAt - 0.01), at(c.switchAt));
    return { id: c.id, text: c.tag ? `${c.text} · ${c.tag}` : c.text, in: c.in, out: c.out, anchors: pts };
  });
}


// Everything the explode page (explode.js) reuses. Read-only for the film.
export const model = {
  scene, camera, renderer, glCanvas, parts, frameSolid, frameLines, arms, armMat, armLineMat, frameLineMat,
  ground, fwdCone, downCone, foot, footMat, rings, setCone, fwdRx, downRx, DOWN_TILT, GROUND_Y, lineRes, RS, COL,
};
