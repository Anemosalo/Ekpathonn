// Makes Act 2's sound bed and cues, as WAV files in public/sfx/. Run: npm run sound
// Everything is synthesized here (no samples, nothing to download or license), and the
// same every run.
//   pad.wav            a soft, warm, airy chord under the whole act (17.6 s: ACT2_DUR)
//   cue1..6.wav        one soft bell per part, a step up the scale each time
//   tick1..6.wav       a tiny blip as each numbered marker lands, same notes
//   whoosh_out/in.wav  air, rising as the glasses come apart, falling as they close
//   click.wav          the parts seating
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "public", "sfx");
const SR = 48000;
const TAU = 2 * Math.PI;

// A fixed random sequence, so the files don't change between runs.
let seed = 20261128;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296 - 0.5;
};
const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const db = (v) => Math.pow(10, v / 20);

// Two channels of `seconds`, filled by fn(t, i) -> [left, right], then set to a peak level.
const make = (seconds, peakDb, fn) => {
  const n = Math.round(seconds * SR);
  const L = new Float64Array(n);
  const R = new Float64Array(n);
  for (let i = 0; i < n; i++) [L[i], R[i]] = fn(i / SR, i);
  let peak = 1e-9;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = db(peakDb) / peak;
  return { L: L.map((v) => v * g), R: R.map((v) => v * g) };
};

const write = (name, { L, R }) => {
  const n = L.length;
  const b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(2, 22); // stereo
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(path.join(out, name), b);
  console.log(`public/sfx/${name}  ${(n / SR).toFixed(2)} s`);
};

// A band-pass (state-variable) filter whose centre can move while it runs.
const bandpass = () => {
  let low = 0;
  let band = 0;
  return (x, hz, q) => {
    const f = 2 * Math.sin((Math.PI * Math.min(hz, SR / 6)) / SR);
    low += f * band;
    const high = x - low - band / q;
    band += f * high;
    return band;
  };
};

fs.mkdirSync(out, { recursive: true });

// ---------- the pad: D major with an added ninth, each note breathing at its own pace ----------
const ACT2 = 17.6; // keep equal to ACT2_DUR in src/timeline.ts
const NOTES = [
  // [Hz, level, breath rate (Hz), breath phase]
  [146.83, 1.0, 0.07, 0.0], // D3
  [220.0, 0.8, 0.09, 1.7], // A3
  [293.66, 0.62, 0.11, 3.1], // D4
  [329.63, 0.5, 0.083, 4.4], // E4
  [369.99, 0.46, 0.13, 0.9], // F#4
  [440.0, 0.3, 0.1, 2.6], // A4
];
const LIFT = [659.26, 880.0]; // E5 and A5 open up as the glasses come back together
const air = [bandpass(), bandpass()];
write("pad.wav", make(ACT2, -14, (t) => {
    let l = 0;
    let r = 0;
    for (const [hz, level, rate, phase] of NOTES) {
      const breath = 0.68 + 0.32 * Math.sin(TAU * rate * t + phase);
      // two slightly detuned voices, one a little to each side, plus a soft octave
      const a = Math.sin(TAU * hz * 0.9985 * t + phase);
      const b = Math.sin(TAU * hz * 1.0015 * t + phase * 1.3);
      const oct = 0.1 * Math.sin(TAU * hz * 2 * t + phase * 0.7);
      l += level * breath * (0.62 * a + 0.38 * b + oct);
      r += level * breath * (0.38 * a + 0.62 * b + oct);
    }
    const lift = 0.2 * smooth((t - 13.4) / 1.2);
    for (const hz of LIFT) {
      l += lift * Math.sin(TAU * hz * 0.999 * t);
      r += lift * Math.sin(TAU * hz * 1.001 * t + 0.5);
    }
    const hiss = 0.5 + 0.3 * Math.sin(TAU * 0.05 * t);
    l += 0.05 * hiss * air[0](rnd(), 3200, 0.8);
    r += 0.05 * hiss * air[1](rnd(), 3600, 0.8);
    const env = smooth(t / 1.4) * smooth((ACT2 - t) / 1.0);
    return [l * env, r * env];
  }),
);

// ---------- one bell per part, and a tick for its marker ----------
const SCALE = [440.0, 493.88, 587.33, 659.26, 739.99, 880.0]; // A4 B4 D5 E5 F#5 A5: all in the pad's chord
SCALE.forEach((hz, i) => {
  const bell = (t) => {
    const attack = smooth(t / 0.006);
    const body = Math.sin(TAU * hz * t) * Math.exp(-t / 0.24);
    const second = 0.3 * Math.sin(TAU * hz * 2.0 * t) * Math.exp(-t / 0.12);
    const third = 0.1 * Math.sin(TAU * hz * 3.01 * t) * Math.exp(-t / 0.06);
    const under = 0.35 * Math.sin(TAU * (hz / 2) * t) * Math.exp(-t / 0.32);
    return attack * (body + second + third + under) * smooth((0.95 - t) / 0.15);
  };
  write(`cue${i + 1}.wav`, make(0.95, -9, (t) => [bell(t), bell(Math.max(0, t - 0.0004))]));
  const tick = (t) => smooth(t / 0.003) * Math.sin(TAU * hz * 2 * t) * Math.exp(-t / 0.035);
  write(`tick${i + 1}.wav`, make(0.2, -17, (t) => [tick(t), tick(t)]));
});

// ---------- air: the glasses coming apart, and closing ----------
const whoosh = (name, seconds, fromHz, toHz, peakAt) => {
  const bp = [bandpass(), bandpass()];
  write(name, make(seconds, -15, (t) => {
      const u = t / seconds;
      const hz = fromHz * Math.pow(toHz / fromHz, u);
      const env = u < peakAt ? smooth(u / peakAt) ** 2 : smooth((1 - u) / (1 - peakAt)) ** 2;
      const pan = 0.5 + 0.25 * (u - 0.5); // drifts a little left to right
      return [bp[0](rnd(), hz, 1.1) * env * (1 - pan), bp[1](rnd(), hz * 1.04, 1.1) * env * pan];
    }),
  );
};
whoosh("whoosh_out.wav", 1.5, 280, 2600, 0.6);
whoosh("whoosh_in.wav", 1.0, 2400, 380, 0.5);

// ---------- the parts seating ----------
{
  const hp = bandpass();
  let phase = 0;
  write("click.wav", make(0.3, -10, (t) => {
      phase += (TAU * (90 + 110 * Math.exp(-t / 0.02))) / SR; // a thump that drops in pitch
      const thump = Math.sin(phase) * Math.exp(-t / 0.05);
      const snap = 0.5 * hp(rnd(), 4200, 1.5) * Math.exp(-t / 0.004);
      const ring = 0.18 * Math.sin(TAU * 880 * t) * Math.exp(-t / 0.07);
      const v = smooth(t / 0.001) * (thump + snap + ring);
      return [v, v];
    }),
  );
}
