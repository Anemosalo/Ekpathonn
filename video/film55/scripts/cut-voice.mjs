// Cuts the narration out of one recorded take (the team's ElevenLabs voice, Eleni) into
// one file per line: public/vo/<id>.wav (48 kHz mono), and their lengths into
// public/vo/durations.json. Run: npm run voice:take  (both acts; or `-- act1` / `-- act2`)
//   act2: act2_greek_voice.mp3 by src/narration.json      (the same files `npm run voice` makes)
//   act1: act1_greek_voice.mp3 by src/narration-act1.json
//
// Each line's `take` is [from, to] in seconds of the take: cut in the pauses around it,
// found from the take's loudness and checked against a Whisper transcript. `rate` speeds
// every line up, keeping its pitch (ffmpeg atempo), so the take fits its act.
// Like narrate.mjs, it checks that every line ends before its shot does.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// boost (dB): raises the voice to the level of Eleni's narration in Act 3 (about -14 LUFS),
// measured in the rendered film; a soft limiter keeps the peaks under LIMIT.
const ACTS = {
  act1: { take: "act1_greek_voice.mp3", lines: "narration-act1.json", rate: 1.3, boost: 5.9 }, // the team's Act 3 pace
  act2: { take: "act2_greek_voice.mp3", lines: "narration.json", rate: 1.1, boost: 5.8 },
};
const LIMIT = Math.pow(10, -1.5 / 20); // -1.5 dBFS

// A soft peak limiter: looks 5 ms ahead, so the gain is already down when a peak arrives, and
// recovers over about 60 ms. Only the loudest syllables are touched.
const limit = (x) => {
  const n = x.length, look = Math.round(0.005 * 48000), rel = 1 - Math.exp(-1 / (0.06 * 48000));
  const att = 1 - Math.exp(-4 / look); // reaches ~98% of the cut across the look-ahead, so no click
  const want = Float64Array.from(x, (v) => Math.min(1, LIMIT / Math.max(1e-9, Math.abs(v))));
  const out = new Float64Array(n);
  let g = 1;
  const q = []; // sliding minimum of `want` over the next `look` samples
  for (let i = 0; i < n + look; i++) {
    if (i < n) {
      while (q.length && want[q[q.length - 1]] >= want[i]) q.pop();
      q.push(i);
    }
    const j = i - look;
    if (j < 0) continue;
    while (q[0] < j) q.shift();
    const target = want[q[0]];
    g = target < g ? g + (target - g) * att : g + (target - g) * rel; // down across the look-ahead, slow up
    out[j] = Math.max(-LIMIT, Math.min(LIMIT, x[j] * g));
  }
  return out;
};
const FADE = 0.012; // seconds of fade at each cut, so no cut clicks
const PEAK = 0.7; // -3 dB, the same level narrate.mjs gives each line

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "public", "vo");
const compositor = path.join(root, "node_modules", "@remotion", `compositor-${process.platform}-${process.arch}`);
const ffmpeg = (args) =>
  execFileSync(path.join(compositor, "ffmpeg"), ["-hide_banner", "-loglevel", "error", "-y", ...args.slice(0, -1), "-map_metadata", "-1", "-fflags", "+bitexact", args.at(-1)], {
    env: { ...process.env, DYLD_LIBRARY_PATH: compositor, LD_LIBRARY_PATH: compositor },
  });

// The 16-bit PCM samples of a mono WAV: walks its chunks to the "data" chunk.
const readPcm = (file) => {
  const b = fs.readFileSync(file);
  for (let p = 12; p + 8 <= b.length; p += 8 + b.readUInt32LE(p + 4) + (b.readUInt32LE(p + 4) % 2)) {
    if (b.toString("latin1", p, p + 4) === "data") {
      const at = p + 8;
      return { b, at, n: Math.floor(Math.min(b.readUInt32LE(p + 4), b.length - at) / 2) };
    }
  }
  throw new Error(`No audio data in ${file}`);
};

const cut = ({ take: takeFile, lines: linesFile, rate, boost = 0 }, name) => {
  const lines = JSON.parse(fs.readFileSync(path.join(root, "src", linesFile), "utf8"));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "compass-take-"));
  try {
    // One gain per recording, from its loudest point, so the lines of a take keep their
    // natural balance. A line can come from its own recording (`file`, e.g. a line added later).
    const gains = new Map();
    const gainOf = (file) => {
      if (!gains.has(file)) {
        const whole = path.join(tmp, `whole-${gains.size}.wav`);
        ffmpeg(["-i", path.join(root, file), "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", whole]);
        const w = readPcm(whole);
        let peak = 1;
        for (let i = 0; i < w.n; i++) peak = Math.max(peak, Math.abs(w.b.readInt16LE(w.at + i * 2)));
        gains.set(file, (PEAK * 32767) / peak);
      }
      return gains.get(file);
    };

    fs.mkdirSync(out, { recursive: true });
    const durFile = path.join(out, "durations.json");
    const durations = fs.existsSync(durFile) ? JSON.parse(fs.readFileSync(durFile, "utf8")) : {};
    // A line may set its own `rate` (e.g. to fit a tight gap); otherwise the act's.
    for (const { id, text, take, rate: own, file = takeFile } of lines) {
      if (!take) throw new Error(`${id} has no \`take\` in src/${linesFile}`);
      const wav = path.join(tmp, `${id}.wav`);
      ffmpeg(["-ss", String(take[0]), "-to", String(take[1]), "-i", path.join(root, file), "-af", `atempo=${own ?? rate}`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav]);
      const { b, at, n } = readPcm(wav);
      const fade = Math.round(FADE * 48000);
      const g = (gainOf(file) * Math.pow(10, boost / 20)) / 32768;
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = b.readInt16LE(at + i * 2) * g * Math.min(1, i / fade, (n - 1 - i) / fade);
      const y = limit(x);
      for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(y[i] * 32767), at + i * 2);
      fs.writeFileSync(path.join(out, `${id}.wav`), b);
      durations[id] = Number((n / 48000).toFixed(3));
      console.log(`${id.padEnd(8)} ${durations[id].toFixed(2)} s  ${text}`);
    }
    fs.writeFileSync(durFile, JSON.stringify(durations, null, 2) + "\n");

    let late = 0;
    lines.forEach(({ id, at, until }, i) => {
      const room = Math.min(until, lines[i + 1]?.at ?? Infinity) - at;
      if (durations[id] > room) {
        late++;
        console.warn(`TOO LONG: ${id} is ${durations[id].toFixed(2)} s but has ${room.toFixed(2)} s.`);
      }
    });
    if (late) process.exitCode = 1;
    else console.log(`${name}: every line fits.`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

const only = process.argv[2];
if (only && !ACTS[only]) throw new Error(`Unknown act "${only}": use ${Object.keys(ACTS).join(" or ")}`);
for (const [name, act] of Object.entries(ACTS)) if (!only || only === name) cut(act, name);
