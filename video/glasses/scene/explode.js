// Compass Glasses: exploded view for the live pitch.
// Reuses the film's model (glasses.js) and follows the threejs-exploded-view method
// (github.com/lizh54331/threejs-exploded-view): one parts list drives layout, labels, picking and the detail card;
// every part has a direction and distance; outer layers move first and furthest; positions are always
// home + offset × progress, so assembling returns every part exactly home; materials are cloned per part.

import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import * as G from './glasses.js';

export const M = G.model;
export const { scene, camera, renderer } = M;
export const W = 1920, H = 1080, FPS = 60, LOOP = 10.0, FRAMES = 600, OUT = G.OUT;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = x => Math.min(1, Math.max(0, x));
export const ease3 = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
export const p2io = u => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const ACCENT = '#5A96FF';

// Start from the film's fully built state (every part home, lines and cones off), then take over.
G.renderAt(17.2);
M.frameLines.visible = false;
camera.near = 0.05; camera.far = 400; camera.updateProjectionMatrix();

const frameByKey = {};
for (const m of M.frameSolid.children) if (m.userData.key) frameByKey[m.userData.key] = m;
const objOf = k => frameByKey[k] || M.parts[k].group;

// ───────────────────────── the parts list (single source of truth) ─────────────────────────
// items: [object key, offset when exploded (cm), mid-flight tilt]. delay: stagger (outer layers first).
export const PARTS = [
  { key: 'fwd', n: 'Forward depth sensor', tag: 'Sensing', spec: 'Chest and head height', delay: 0.10, anchor: 0,
    items: [['fwd', [-0.7, 2.7, 2.6], [0.4, -0.3, 0]]], effect: 'fwd',
    desc: 'A small multizone time-of-flight sensor on the bridge. It looks straight ahead at chest and head height, where the white cane can’t reach.',
    params: [['Type', 'Multizone ToF, e.g. ST VL53L8CX'], ['Faces', 'Straight ahead'], ['Finds', 'Walls, objects, head-height obstacles']] },
  { key: 'down', n: 'Downward depth sensor', tag: 'Sensing', spec: 'Steps and curbs', delay: 0.14, anchor: 0,
    items: [['down', [0, -2.4, 3.0], [-0.4, 0.3, 0]]], effect: 'down',
    desc: 'The same sensor, angled down at the ground ahead. Drops such as stairs down, curbs and holes always play a sound.',
    params: [['Type', 'Multizone ToF'], ['Faces', 'Down, ahead of the feet'], ['Finds', 'Steps, curbs, drops']] },
  { key: 'cam', n: 'Camera', tag: 'Sensing', spec: 'Only when you ask', delay: 0.12, anchor: 0,
    items: [['cam', [1.3, 2.7, 2.6], [0.3, 0.4, 0]]],
    desc: 'One small camera beside the sensors. It is used only when you ask the AI «τι είναι αυτό;». The depth sensors don’t film.',
    params: [['Used for', 'AI description, in Greek'], ['When', 'Only on request'], ['Needs', 'A connection (the rest works offline)']] },
  { key: 'mic', n: 'Microphone', tag: 'Sensing', spec: 'You talk to Compass', delay: 0.13, anchor: 0,
    items: [['mic', [-2.2, 1.7, 2.6], [0.3, -0.4, 0]]],
    desc: 'A tiny microphone on the bridge. You ask Compass «τι είναι αυτό;» out loud, and the AI answers in Greek.',
    params: [['Used for', 'Questions to the AI'], ['Where', 'On the bridge, opposite the camera']] },
  { key: 'spk', n: 'Open-ear speakers', tag: 'Sound', spec: '3D sound, ears open', delay: 0.20, anchor: 1,
    items: [['spkL', [-1.3, -2.7, 0], [0, 0, 0.3]], ['spkR', [1.3, -2.7, 0], [0, 0, -0.3]]], effect: 'rings',
    desc: 'One speaker in each arm, near the ear. Each hazard plays from its own direction, and the ears stay open to traffic and voices.',
    params: [['Drop', 'Falling tone, always plays'], ['Wall', 'Low hum'], ['Object', 'Pulses, faster when closer']] },
  { key: 'board', n: 'Bluetooth board', tag: 'Electronics', spec: 'Link to the iPhone', delay: 0.28, anchor: 0,
    items: [['board', [1.3, -2.7, 0], [0, 0, -0.25]]],
    desc: 'Sends the depth data to the iPhone in your pocket. The Compass app on the iPhone does all the processing: hazards, sounds and the AI.',
    params: [['Link', 'Bluetooth to the iPhone'], ['Processing', 'Compass app on the iPhone']] },
  { key: 'imu', n: 'Motion sensor', tag: 'Electronics', spec: 'Head tracking', delay: 0.34, anchor: 0,
    items: [['imu', [1.3, -3.7, 0.5], [0.5, 0, 0.5]]],
    desc: 'Tracks how the head turns, so each sound stays where the hazard really is.',
    params: [['Measures', 'Head rotation'], ['Keeps', 'Sounds fixed in the world']] },
  { key: 'bat', n: 'Batteries', tag: 'Power', spec: 'In the arms, not on the nose', delay: 0.24, anchor: 1,
    items: [['batL', [-1.3, -2.7, 0], [0, 0, 0.25]], ['batR', [1.3, -2.7, 0], [0, 0, -0.25]]],
    desc: 'One cell in each arm, so the weight is balanced and stays off the nose. The sensors sleep when you stop.',
    params: [['Where', 'Both arms'], ['Goal', 'All-day use']] },
  { key: 'arms', n: 'Arms', tag: 'Frame', spec: 'Carry the electronics', delay: 0.03, anchor: 1,
    items: [['armL', [-3.4, 1.7, 0], [0, 0, 0.12]], ['armR', [3.4, 1.7, 0], [0, 0, -0.12]]],
    desc: 'The arms carry the speakers, the Bluetooth board, the motion sensor and the batteries.',
    params: [['Holds', 'Sound, link, power'], ['Look', 'Ordinary temples']] },
  { key: 'hinges', n: 'Hinges', tag: 'Frame', spec: 'Fold like any glasses', delay: 0.06, anchor: 1,
    items: [['hingeL', [-1.7, 0.6, -0.4], [0, 0, 0]], ['hingeR', [1.7, 0.6, -0.4], [0, 0, 0]]],
    desc: 'Standard hinges. The glasses fold like any other pair.',
    params: [['Count', '2']] },
  { key: 'lenses', n: 'Lenses', tag: 'Frame', spec: 'Clear, ordinary', delay: 0.0, anchor: 1,
    items: [['lensL', [0, 0, 3.6], [0, 0.25, 0]], ['lensR', [0, 0, 3.6], [0, -0.25, 0]]],
    desc: 'Ordinary clear lenses. Nothing is shown on them: Compass works through sound.',
    params: [['Display', 'None'], ['Look', 'Ordinary glasses']] },
  { key: 'frame', n: 'Front frame', tag: 'Frame', spec: 'About 50 g in total', delay: 0.0, anchor: 2,
    items: [['rimL', [0, 0, 0]], ['rimR', [0, 0, 0]], ['bridgeTop', [0, 0, 0]], ['bridgeLow', [0, 0, 0]],
            ['endL', [0, 0, 0]], ['endR', [0, 0, 0]], ['padL', [0, 0, 0]], ['padR', [0, 0, 0]]],
    desc: 'The bridge carries both depth sensors, the camera and the microphone. The whole pair is designed to weigh about 50 g and look like ordinary glasses.',
    params: [['Target weight', 'About 50 g'], ['Bridge', '2 depth sensors + camera + mic']] },
];
export const ORDER = ['fwd', 'down', 'cam', 'mic', 'spk', 'board', 'imu', 'bat', 'arms', 'hinges', 'lenses', 'frame'];
export const DEVICE = [
  ['Status', 'Concept design, not built yet'], ['Target weight', 'About 50 g'], ['Depth', '2 small ToF sensors'],
  ['Camera', '1, only when you ask'], ['Microphone', '1, to talk to Compass'], ['Sound', 'Open-ear, both arms'], ['Processing', 'Compass app on the iPhone'],
  ['Works with', 'The white cane'], ['Today', 'Compass Lite on iPhone LiDAR'],
];
const byKey = Object.fromEntries(PARTS.map(p => [p.key, p]));
const MAX_DELAY = Math.max(...PARTS.map(p => p.delay));

// Home transforms, home centres, and per-part material clones (so a highlight only touches its own part).
const _box = new THREE.Box3();
for (const p of PARTS) {
  p.objs = p.items.map(([k, off, tilt = [0, 0, 0]]) => {
    const o = objOf(k);
    _box.setFromObject(o);
    return { o, off: V(...off), tilt, homeP: o.position.clone(), homeR: o.rotation.clone(), homeC: _box.getCenter(new THREE.Vector3()) };
  });
  const cache = new Map();
  p.mats = [];
  for (const { o } of p.objs) o.traverse(m => {
    if (!m.isMesh) return;
    m.userData.partKey = p.key;
    const swap = mat => {
      if (!cache.has(mat)) {
        const c = mat.clone();
        c.userData.baseOpacity = mat.opacity; c.userData.baseTransparent = mat.transparent; c.userData.baseDepthWrite = mat.depthWrite;
        c.transparent = true;            // so it can dim; compiled once here (OPAQUE is a compile-time define)
        c.userData.baseEmissive = c.emissive ? c.emissive.clone() : null;
        cache.set(mat, c); p.mats.push(c);
      }
      return cache.get(mat);
    };
    m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
  });
  p.meshes = []; for (const { o } of p.objs) o.traverse(m => m.isMesh && p.meshes.push(m));
  p.alpha = 1; p.glow = 0;
}
for (const m of byKey.bat.mats) if (m.color) m.color.set('#6f7882');
export const pickables = PARTS.flatMap(p => p.objs.flatMap(({ o }) => { const a = []; o.traverse(m => m.isMesh && a.push(m)); return a; }));

// Dashed assembly axes: home → current position, one per moving item.
const axisMat = new LineMaterial({
  color: ACCENT, linewidth: 1.3 * M.RS, dashed: true, dashSize: 0.22, gapSize: 0.16,
  transparent: true, opacity: 0, depthWrite: false, resolution: M.lineRes,
});
const axes = [];
for (const p of PARTS) for (const it of p.objs) {
  if (it.off.lengthSq() < 1e-6) continue;
  const g = new LineGeometry(); g.setPositions([0, 0, 0, 0, 0, 1]);
  const l = new Line2(g, axisMat.clone()); l.material.resolution = M.lineRes; l.frustumCulled = false;
  scene.add(l); axes.push({ l, it, p });
}

// ───────────────────────── state → scene ─────────────────────────
// lin: 0 assembled … 1 exploded (linear; each part eases inside its own staggered window).
const partU = (p, lin) => ease3(clamp01(lin * (1 + MAX_DELAY) - p.delay));
const _c = new THREE.Vector3();
export function centerOf(p, which = p.anchor, lin = state.lin) {
  const it = p.objs[Math.min(which, p.objs.length - 1)];
  return _c.copy(it.homeC).addScaledVector(it.off, partU(p, lin)).clone();
}
export function meanCenter(p, lin) {
  const c = V(0, 0, 0);
  for (const it of p.objs) c.add(it.homeC.clone().addScaledVector(it.off, partU(p, lin)));
  return c.multiplyScalar(1 / p.objs.length);
}

export const state = { lin: 0, focus: null, fx: { fwd: 0, down: 0, rings: 0 }, time: 0, labels: 0 };
const GROUND_DROP = 1.3;

export function apply() {
  const { lin, time } = state;
  for (const p of PARTS) {
    const u = partU(p, lin), flight = Math.sin(Math.PI * u);
    for (const it of p.objs) {
      it.o.position.copy(it.homeP).addScaledVector(it.off, u);
      it.o.rotation.set(it.homeR.x + it.tilt[0] * flight, it.homeR.y + it.tilt[1] * flight, it.homeR.z + it.tilt[2] * flight);
    }
    const pulse = p.glow > 0 ? 0.08 * Math.sin(time * 3.4) : 0;
    for (const m of p.meshes) m.castShadow = p.alpha > 0.5;   // dimmed parts don't shadow the focused one
    for (const m of p.mats) {
      m.opacity = m.userData.baseOpacity * p.alpha;
      m.depthWrite = m.userData.baseDepthWrite && p.alpha > 0.6;
      if (m.emissive) { m.emissive.set(p.glow > 0 ? '#0b2a5c' : '#000000'); m.emissiveIntensity = p.glow * (0.4 + pulse); }
    }
  }
  const E = ease3(clamp01(lin));
  const gy = M.GROUND_Y - GROUND_DROP * E;
  M.ground.position.y = gy;
  M.ground.material.opacity = 1 - 0.5 * E;      // lighter shadows once the parts are floating
  scene.updateMatrixWorld(true);

  // assembly axes
  for (const a of axes) {
    const u = partU(a.p, lin);
    const from = a.it.homeC, to = a.it.homeC.clone().addScaledVector(a.it.off, u);
    a.l.visible = u > 0.02;
    if (!a.l.visible) continue;
    a.l.geometry.setPositions([from.x, from.y, from.z, to.x, to.y, to.z]);
    a.l.computeLineDistances();
    a.l.material.opacity = 0.55 * Math.min(1, u * 1.6) * (0.25 + 0.75 * a.p.alpha);
  }

  // sensing cones (forward, downward with its footprint) and sound rings
  const fwdPos = M.fwdRx.getWorldPosition(new THREE.Vector3());
  M.fwdCone.grp.position.copy(fwdPos); M.fwdCone.grp.quaternion.copy(M.parts.fwd.group.quaternion);
  const fr = state.fx.fwd > 0 ? 0.55 + 0.45 * ((time * 0.45) % 1) : 0;
  M.fwdCone.grp.visible = state.fx.fwd > 0.01;
  setGround(M.fwdCone, gy);
  M.setCone(M.fwdCone, state.fx.fwd, state.fx.fwdReach ?? fr);
  const downPos = M.downRx.getWorldPosition(new THREE.Vector3());
  M.downCone.grp.position.copy(downPos);
  M.downCone.grp.quaternion.copy(M.parts.down.group.quaternion);   // follows the sensor, tilt included
  M.downCone.grp.updateMatrixWorld(true);
  const dr = state.fx.down > 0 ? (state.fx.downReach ?? (0.55 + 0.45 * ((time * 0.45 + 0.5) % 1))) : 0;
  M.downCone.grp.visible = state.fx.down > 0.01;
  setGround(M.downCone, gy);
  M.setCone(M.downCone, state.fx.down, dr);
  M.foot.visible = state.fx.down > 0.01;
  M.foot.position.y = gy + 0.01;
  M.footMat.uniforms.uInv.value.copy(M.downCone.grp.matrixWorld).invert();
  M.footMat.uniforms.uReachL.value = dr * M.downCone.L;
  M.footMat.uniforms.uAlpha.value = state.fx.down;
  M.footMat.uniforms.uCurbZ.value = 8.2;
  M.footMat.uniforms.uCurbA.value = state.fx.down;
  for (const r of M.rings) {
    const spk = (r.sx > 0 ? M.parts.spkR : M.parts.spkL).group;
    const base = spk.getWorldPosition(new THREE.Vector3()).add(V(-r.sx * 0.14, 0, 0));
    const ph = (time * 0.9 + r.i / 3) % 1;
    r.m.visible = state.fx.rings > 0.01;
    r.m.position.copy(base).add(V(-r.sx * ph * 1.4, 0, 0));
    r.m.material.uniforms.uR.value = 0.25 + ph * 1.9;
    r.m.material.uniforms.uA.value = state.fx.rings * (1 - ph) * 0.9;
  }
}
function setGround(c, gy) { for (const m of [c.faceMat, c.edgeMat, c.sqMat]) m.uniforms.uGround.value = gy; }

// ───────────────────────── camera ─────────────────────────
export const OVERVIEW = { tg: V(0, -0.3, -5.0), dir: V(0.62, 0.36, 0.70).normalize(), dAssembled: 34, dExploded: 41 };
export const VIEWS = {   // per part: view direction and distance, aimed at the part's exploded centre
  fwd: [[0.62, 0.30, 0.72], 11], down: [[0.78, 0.34, 0.52], 15], cam: [[0.40, 0.22, 0.89], 6.5], mic: [[-0.40, 0.22, 0.89], 5],
  spk: [[0.0, 0.66, -0.75], 21], board: [[-0.80, 0.42, 0.43], 8.5], imu: [[-0.78, 0.45, 0.43], 5],
  bat: [[0.35, 0.88, 0.32], 24], arms: [[0.55, 0.55, 0.63], 31], hinges: [[0.30, 0.35, 0.89], 23],
  lenses: [[0.45, 0.25, 0.86], 19], frame: [[0.35, 0.20, 0.92], 21],
};
export function viewFor(key) {
  const p = byKey[key], [d, dist] = VIEWS[key];
  return { tg: meanCenter(p, 1), dir: V(...d).normalize(), d: dist };
}
export function placeCamera(tg, dir, d) {
  camera.position.copy(tg).addScaledVector(dir, d);
  camera.lookAt(tg);
}

// ───────────────────────── labels (2D, drawn on any canvas) ─────────────────────────
export function drawLabels(ctx, cw, ch, { alpha = 1, only = null, focus = null, safe = [0, cw] } = {}) {
  if (alpha <= 0.001) return;
  const s = ch / 1080;
  const items = [];
  for (const p of PARTS) {
    if (only && !only.includes(p.key)) continue;
    if (partU(p, state.lin) < 0.6 && p.key !== 'frame') continue;
    const v = centerOf(p).project(camera);
    if (v.z < -1 || v.z > 1) continue;
    const x = (v.x + 1) / 2 * cw, y = (1 - v.y) / 2 * ch;
    if (x < -50 || x > cw + 50 || y < -50 || y > ch + 50) continue;
    // outward from the centre of the free area; flip inward if a panel (or the frame edge) would cover the text
    ctx.font = `500 ${22 * s}px Inter, "Helvetica Neue", Arial, sans-serif`;
    const tw = Math.max(ctx.measureText(p.n).width, ctx.measureText(p.spec).width * 0.8) + 72 * s;
    let right = x >= (safe[0] + safe[1]) / 2;
    if (right && x + tw > safe[1]) right = false;
    else if (!right && x - tw < safe[0]) right = true;
    items.push({ p, x, y, right, ty: y - 34 * s });
  }
  // anti-overlap (per side): sort by y, push down when closer than 52 px
  for (const side of [true, false]) {
    const col = items.filter(i => i.right === side).sort((a, b) => a.ty - b.ty);
    for (let i = 1; i < col.length; i++) if (col[i].ty - col[i - 1].ty < 62 * s) col[i].ty = col[i - 1].ty + 62 * s;
  }
  ctx.save();
  for (const it of items) {
    const dim = focus && focus !== it.p.key ? 0.18 : 1;
    ctx.globalAlpha = alpha * dim;
    const tx = it.x + (it.right ? 46 : -46) * s;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.moveTo(it.x, it.y); ctx.lineTo(tx, it.ty); ctx.lineTo(tx + (it.right ? 10 : -10) * s, it.ty); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(it.x, it.y, 4 * s, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = it.right ? 'left' : 'right';
    const lx = tx + (it.right ? 16 : -16) * s;
    ctx.font = `500 ${22 * s}px Inter, "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText(it.p.n, lx, it.ty + 2 * s);
    ctx.font = `400 ${15 * s}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
    ctx.fillStyle = 'rgba(200,214,228,0.8)';
    ctx.fillText(it.p.spec, lx, it.ty + 24 * s);
  }
  ctx.restore();
}

// ───────────────────────── focus (interactive and stills) ─────────────────────────
export function focusTargets(key) {
  for (const p of PARTS) { p.alphaT = key ? (p.key === key ? 1 : 0.13) : 1; p.glowT = key === p.key ? 1 : 0; }
  const fx = { fwd: key === 'fwd' ? 1 : 0, down: key === 'down' ? 1 : 0, rings: key === 'spk' ? 1 : 0 };
  return fx;
}

// ───────────────────────── 10 s seamless loop for the MP4 ─────────────────────────
// 0–1.2 assembled · 1.2–3.4 explode · 3.4–6.6 hold (labels 3.7–6.4) · 6.6–8.8 assemble · 8.8–10 hold.
// Camera: a gentle ±18° swing and a dolly that both return to the start, so frame 600 = frame 0.
const lerp = (a, b, u) => a + (b - a) * u;
export function loopState(t) {
  const lin = t < 1.2 ? 0 : t < 3.4 ? (t - 1.2) / 2.2 : t < 6.6 ? 1 : t < 8.8 ? 1 - (t - 6.6) / 2.2 : 0;
  const labels = Math.min(clamp01((t - 3.7) / 0.35), 1 - clamp01((t - 6.1) / 0.35));
  return { lin, labels };
}
export function renderLoopAt(t) {
  const { lin } = loopState(t);
  state.lin = lin; state.time = t; state.fx = { fwd: 0, down: 0, rings: 0 };
  for (const p of PARTS) { p.alpha = 1; p.glow = 0; }
  apply();
  const E = ease3(lin);
  const az = THREE.MathUtils.degToRad(18) * (1 - Math.cos(2 * Math.PI * t / LOOP)) / 2;
  const dir = OVERVIEW.dir.clone().applyAxisAngle(V(0, 1, 0), az);
  placeCamera(OVERVIEW.tg.clone().add(V(0, -0.4 * E, 0)), dir, lerp(OVERVIEW.dAssembled, OVERVIEW.dExploded, E));
  renderer.render(scene, camera);
}

// ───────────────────────── named stills for the deck ─────────────────────────
export const STILLS = {
  assembled: { lin: 0, az: 0 },
  exploded: { lin: 1, az: 9 },
  'exploded-labels': { lin: 1, az: 9, labels: true },
  sensing: { lin: 1, az: -4, fx: { fwd: 1, down: 1, rings: 0, fwdReach: 0.55, downReach: 1 }, d: 47, tgShift: [0, -0.6, 3.5],
    dim: ['fwd', 'down', 'cam'], labels: true, only: ['fwd', 'down', 'cam'] },
  'arm-internals': { lin: 1, view: { tg: [7.8, -0.7, -5.6], dir: [-0.9, 0.36, 0.25], d: 16.5 }, fx: { fwd: 0, down: 0, rings: 1 },
    dim: ['spk', 'bat', 'board', 'imu', 'arms'], labels: true, only: ['spk', 'bat', 'board', 'imu', 'arms'], time: 0.55 },
};
export function renderStill(name) {
  const s = STILLS[name];
  state.lin = s.lin; state.time = s.time ?? 0; state.fx = { fwd: 0, down: 0, rings: 0, ...(s.fx || {}) };
  for (const p of PARTS) { p.alpha = s.dim ? (s.dim.includes(p.key) ? 1 : 0.35) : 1; p.glow = 0; }
  apply();
  if (s.view) placeCamera(V(...s.view.tg), V(...s.view.dir).normalize(), s.view.d);
  else {
    const dir = OVERVIEW.dir.clone().applyAxisAngle(V(0, 1, 0), THREE.MathUtils.degToRad(s.az || 0));
    const tg = OVERVIEW.tg.clone().add(V(0, -0.4 * s.lin, 0)).add(V(...(s.tgShift || [0, 0, 0])));
    placeCamera(tg, dir, s.d ?? lerp(OVERVIEW.dAssembled, OVERVIEW.dExploded, s.lin));
  }
  renderer.render(scene, camera);
  return s;
}

// Composite a capture frame: the supersampled 3D render plus (optionally) labels.
export function composite(ctx, labelsAlpha = 0, opts = {}) {
  const cw = W * OUT, ch = H * OUT;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = M.COL.bg; ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(M.glCanvas, 0, 0, cw, ch);
  drawLabels(ctx, cw, ch, { alpha: labelsAlpha, ...opts });
}
export const gpuInfo = G.gpuInfo;
