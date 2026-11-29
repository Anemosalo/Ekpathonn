// Builds public/sfx/typing.wav: one key click per typed character,
// timed to match the typewriter text in the second freeze.
// Usage: node scripts/make-typing-sfx.mjs
// Clicks: Kenney "Interface Sounds" (CC0), via github.com/kapishdima/soundcn
import { execFileSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";

const TEXT = "Μπροστά υπάρχει απόσταση, οπότε η εφαρμογή μένει σιωπηλή.";
const FPS = 30;
const TYPING_FRAMES = 72; // must match the typing range in Composition.tsx
const RATE = 48000;

const decode = (file) => {
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", String(RATE), "-"]);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
};
const clicks = [1, 2, 3, 4, 5].map((i) => decode(`scripts/sfx-src/click_00${i}.ogg`));

const total = Math.ceil(((TYPING_FRAMES + 6) / FPS) * RATE);
const out = new Float32Array(total);
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

[...TEXT].forEach((ch, i) => {
  if (ch === " ") return;
  const t = ((i * TYPING_FRAMES) / TEXT.length / FPS + (rand() - 0.5) * 0.016) * RATE;
  const click = clicks[Math.floor(rand() * clicks.length)];
  const gain = 0.6 + rand() * 0.4;
  const start = Math.max(0, Math.round(t));
  for (let j = 0; j < click.length && start + j < total; j++) out[start + j] += click[j] * gain;
});

const raw = "public/sfx/typing.raw";
writeFileSync(raw, Buffer.from(out.buffer));
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", raw, "-af", "alimiter=limit=0.9", "public/sfx/typing.wav"]);
unlinkSync(raw);
console.log("public/sfx/typing.wav", (total / RATE).toFixed(2) + "s");
