// Act 2b: the bridge from the glasses into the real footage. An unbranded iPhone 12 Pro (back), same look as Act 2.
// renderAt(t) sets everything from t alone. 4.0 s, 240 frames.
//
// Frame 0 matches Act 2's last frame: a round sensor (here the LiDAR scanner) centred, ring ≈ 59% of frame height,
// still pushing in at Act 2's speed (log-distance slope −0.354 /s). Then: pull back to the camera bump and the top
// half of the back (three-quarter), hold for the caption, push into the LiDAR until its black glass fills the frame.
// Units: 1 unit = 1 cm. The phone stands upright, back facing +z.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const W = 1920, H = 1080, FPS = 60, DURATION = 4.0, FRAMES = 240;
export const OUT = 1;
const SS = 1.5;
const BG = '#050607';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = x => Math.min(1, Math.max(0, x));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const p2io = u => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const lerp = (a, b, u) => a + (b - a) * u;

export const glCanvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W * SS, H * SS, false);
renderer.setClearColor(BG, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), 0.04).texture;
const camera = new THREE.PerspectiveCamera(30, W / H, 0.01, 300);

// Same lighting as Act 2: warm key, cool rim, faint fill.
const key = new THREE.DirectionalLight('#ffdcb6', 2.6); key.position.set(-9, 15, 12); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 });
key.shadow.radius = 6; key.shadow.bias = -0.0004; scene.add(key);
const rim = new THREE.DirectionalLight('#9dbcff', 2.4); rim.position.set(11, 7, -15); scene.add(rim);
scene.add(new THREE.HemisphereLight('#1c2228', '#050607', 0.5));

// ───────── materials: graphite stainless band, matte (frosted) glass back, glossy bump ─────────
const band = new THREE.MeshStandardMaterial({ color: '#3a3d41', metalness: 0.85, roughness: 0.28, envMapIntensity: 0.9 });
const backGlass = new THREE.MeshPhysicalMaterial({ color: '#2b2e32', roughness: 0.55, metalness: 0.05, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.6 });
const bumpGlass = new THREE.MeshPhysicalMaterial({ color: '#2a2d31', roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.8 });
const ringMetal = new THREE.MeshStandardMaterial({ color: '#7a7f85', metalness: 0.9, roughness: 0.3, envMapIntensity: 1.0 });
const lensBlack = new THREE.MeshPhysicalMaterial({ color: '#010203', roughness: 0.12, clearcoat: 0.3, clearcoatRoughness: 0.1, envMapIntensity: 0.12 });
const lensCoat = new THREE.MeshPhysicalMaterial({ color: '#02030a', roughness: 0.18, clearcoat: 0.4, clearcoatRoughness: 0.12,
  iridescence: 0.8, iridescenceIOR: 1.6, iridescenceThicknessRange: [150, 380], envMapIntensity: 0.3 });
const lidarGlass = new THREE.MeshPhysicalMaterial({ color: '#020203', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05,
  iridescence: 0.35, iridescenceIOR: 1.5, iridescenceThicknessRange: [200, 300], envMapIntensity: 0.3 });
const flashMat = new THREE.MeshPhysicalMaterial({ color: '#cfc6b4', roughness: 0.35, transmission: 0, clearcoat: 1, envMapIntensity: 0.6 });
const holeMat = new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.9 });

function rr(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
const phone = new THREE.Group(); scene.add(phone);
const shadowAll = o => o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });

// iPhone 12 Pro: 71.5 × 146.7 × 7.4 mm, flat band, rounded corners. Back faces +z.
const PW = 7.15, PH = 14.67, PD = 0.74;
{
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rr(PW, PH, 1.05), { depth: PD - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 3, curveSegments: 48 }), band);
  body.geometry.translate(0, 0, -(PD - 0.06) / 2); phone.add(body);
  const back = new THREE.Mesh(new THREE.ExtrudeGeometry(rr(PW - 0.1, PH - 0.1, 1.0), { depth: 0.02, bevelEnabled: false, curveSegments: 48 }), backGlass);
  back.position.z = PD / 2 - 0.005; phone.add(back);
}
// Camera bump, top-left of the back: about 32 × 32 mm.
const BUMP = { x: -PW / 2 + 0.45 + 1.62, y: PH / 2 - 0.45 - 1.62, s: 3.24, z: PD / 2 + 0.015 };
const bump = new THREE.Group(); bump.position.set(BUMP.x, BUMP.y, BUMP.z); phone.add(bump);
{
  const g = new THREE.Mesh(new THREE.ExtrudeGeometry(rr(BUMP.s, BUMP.s, 0.82), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 48 }), bumpGlass);
  bump.add(g);
}
const BZ = 0.13;   // top of the bump
function lens(x, y) {
  const g = new THREE.Group(); g.position.set(x, y, BZ); bump.add(g);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.12, 96, 1, true), ringMetal); ring.rotation.x = Math.PI / 2; ring.position.z = 0.06; g.add(ring);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 16, 128), ringMetal); lip.position.z = 0.12; g.add(lip);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.53, 128), lensBlack); glass.position.z = 0.115; g.add(glass);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.3, 128), lensCoat); inner.position.z = 0.117; g.add(inner);   // flat coated element, no 'eyeball'
  for (const r of [0.2, 0.33]) { const c = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.008, 128), ringMetal); c.position.z = 0.118; c.material = ringMetal; g.add(c); }
}
// Left column: wide (top), ultra wide (bottom). Right column: flash (top), telephoto (middle), LiDAR (bottom).
lens(-0.72, 0.74); lens(-0.72, -0.74); lens(0.84, 0.0);
{
  const f = new THREE.Mesh(new THREE.CircleGeometry(0.22, 64), flashMat); f.position.set(0.88, 1.2, BZ + 0.002); bump.add(f);
  const fr = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.015, 12, 96), ringMetal); fr.position.set(0.88, 1.2, BZ + 0.004); bump.add(fr);
  const mic = new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), holeMat); mic.position.set(0.12, 1.25, BZ + 0.002); bump.add(mic);
}
// LiDAR scanner: black glass circle with a thin satin ring (the match-cut shape).
const LIDAR = { x: 0.88, y: -1.18, rGlass: 0.27, rRing: 0.305 };
const lidar = new THREE.Group(); lidar.position.set(LIDAR.x, LIDAR.y, BZ); bump.add(lidar);
{
  const ring = new THREE.Mesh(new THREE.TorusGeometry(LIDAR.rGlass + 0.018, 0.018, 24, 192), ringMetal); ring.position.z = 0.012; lidar.add(ring);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(LIDAR.rGlass, 192), lidarGlass); glass.position.z = 0.006; lidar.add(glass);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 96), lensCoat); dot.position.z = 0.0065; lidar.add(dot);   // receiver window, faint
}
shadowAll(phone);
phone.position.set(0, 0, 0);

// Ground + contact shadow, same treatment as Act 2.
const radial = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  const gr = g.createRadialGradient(256, 256, 0, 256, 256, 256); gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#999'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512); return new THREE.CanvasTexture(c); })();
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ color: '#0f1215', roughness: 1, alphaMap: radial, transparent: true, depthWrite: false, envMapIntensity: 0 }));
ground.rotation.x = -Math.PI / 2; ground.position.set(0, -PH / 2 - 0.02, 0); ground.receiveShadow = true; scene.add(ground);

scene.updateMatrixWorld(true);
export const lidarCenter = lidar.getWorldPosition(new THREE.Vector3()).add(V(0, 0, 0.006));
const bumpCenter = bump.getWorldPosition(new THREE.Vector3()).add(V(0, 0, 0.1));

// ───────── camera path ─────────
export const D0 = 1.90;                      // tuned so the LiDAR ring is ≈ 59% of frame height on frame 0
const SLOPE0 = -0.354;                       // Act 2's last-half-second push (ln-distance per second)
const REVEAL = { tg: V(-0.7, 3.3, 0.2), dir: V(0.5, 0.17, 0.85).normalize(), d: 21.5 };
const HOLD_END = { tg: V(-0.6, 3.25, 0.2), dir: V(0.46, 0.17, 0.87).normalize(), d: 20.5 };
const D_END = 0.12;
const FACE = V(0, 0, 1);
function hermite(t, t0, t1, y0, y1, m0, m1) {
  const T = t1 - t0, x = (t - t0) / T;
  return (2 * x ** 3 - 3 * x ** 2 + 1) * y0 + (x ** 3 - 2 * x ** 2 + x) * T * m0 + (-2 * x ** 3 + 3 * x ** 2) * y1 + (x ** 3 - x ** 2) * T * m1;
}
let _tg = new THREE.Vector3(), _dir = new THREE.Vector3();
export function cameraAt(t) {
  let tg, dir, ld;
  if (t <= 1.8) {
    // log-distance: start at Act 2's speed (still pushing in), ease into the pull back, land at the reveal
    ld = hermite(t, 0, 1.8, Math.log(D0), Math.log(REVEAL.d), SLOPE0, 0);
    const u = p2io(seg(t, 0.3, 1.8));
    tg = _tg.copy(lidarCenter).lerp(REVEAL.tg, u);
    dir = _dir.copy(FACE).lerp(REVEAL.dir, u).normalize();
  } else if (t <= 2.8) {
    const u = (t - 1.8) / 1.0;                                   // slow linear drift for the caption
    ld = lerp(Math.log(REVEAL.d), Math.log(HOLD_END.d), u);
    tg = _tg.copy(REVEAL.tg).lerp(HOLD_END.tg, u);
    dir = _dir.copy(REVEAL.dir).lerp(HOLD_END.dir, u).normalize();
  } else {
    // power3.in push into the LiDAR; aim and square up early so the circle stays centred
    const u = seg(t, 2.8, 3.85), e = u ** 3;
    ld = lerp(Math.log(HOLD_END.d), Math.log(D_END), e);
    const a = p2io(seg(t, 2.8, 3.55));
    tg = _tg.copy(HOLD_END.tg).lerp(lidarCenter, a);
    dir = _dir.copy(HOLD_END.dir).lerp(FACE, a).normalize();
  }
  const d = Math.exp(ld);
  camera.position.copy(tg).addScaledVector(dir, d);
  camera.lookAt(tg);
  camera.near = Math.max(0.003, Math.min(0.5, d * 0.02)); camera.far = 300;
  camera.updateProjectionMatrix();
  return d;
}

export const BLACK_FROM = 234;               // frames 234–239 are pure black
export function renderAt(t) {
  cameraAt(t);
  renderer.render(scene, camera);
}
export function composite(ctx, f) {
  const t = f / FPS;
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  if (f >= BLACK_FROM) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); return; }
  renderAt(t);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(glCanvas, 0, 0, W, H);
}

// Facts for NOTES.md: bump fully in frame, LiDAR centre/size on frame 0.
const proj = v => { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H }; };
export function report() {
  const corners = [];
  const h = BUMP.s / 2 + 0.03;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const z of [0, 0.25]) corners.push(bump.localToWorld(V(sx * h, sy * h, z)));
  let bumpIn = null;
  for (let f = 0; f < FRAMES; f++) {
    cameraAt(f / FPS);
    const ok = corners.every(c => { const p = proj(c); return p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H; });
    if (ok && bumpIn === null) bumpIn = f;
  }
  cameraAt(0);
  const c = proj(lidarCenter), e = proj(lidarCenter.clone().add(V(0, LIDAR.rRing, 0)));
  return { bumpFullyVisibleFrom: bumpIn, blackFrom: BLACK_FROM, frame0: { centre: [+c.x.toFixed(1), +c.y.toFixed(1)], ringDiameterPctOfHeight: +(2 * Math.abs(e.y - c.y) / H * 100).toFixed(1) } };
}
export function gpuInfo() { const gl = renderer.getContext(); const x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '?'; }
