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

const ACTS = {
  act1: { take: "act1_greek_voice.mp3", lines: "narration-act1.json", rate: 1.3 }, // the team's Act 3 pace
  act2: { take: "act2_greek_voice.mp3", lines: "narration.json", rate: 1.1 },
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

const cut = ({ take: takeFile, lines: linesFile, rate }, name) => {
  const lines = JSON.parse(fs.readFileSync(path.join(root, "src", linesFile), "utf8"));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "compass-take-"));
  try {
    // One gain for every line, from the loudest point of the whole take, so the lines keep
    // their natural balance.
    const whole = path.join(tmp, "whole.wav");
    ffmpeg(["-i", path.join(root, takeFile), "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", whole]);
    const w = readPcm(whole);
    let peak = 1;
    for (let i = 0; i < w.n; i++) peak = Math.max(peak, Math.abs(w.b.readInt16LE(w.at + i * 2)));
    const gain = (PEAK * 32767) / peak;

    fs.mkdirSync(out, { recursive: true });
    const durFile = path.join(out, "durations.json");
    const durations = fs.existsSync(durFile) ? JSON.parse(fs.readFileSync(durFile, "utf8")) : {};
    for (const { id, text, take } of lines) {
      if (!take) throw new Error(`${id} has no \`take\` in src/${linesFile}`);
      const wav = path.join(tmp, `${id}.wav`);
      ffmpeg(["-ss", String(take[0]), "-to", String(take[1]), "-i", path.join(root, takeFile), "-af", `atempo=${rate}`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav]);
      const { b, at, n } = readPcm(wav);
      const fade = Math.round(FADE * 48000);
      for (let i = 0; i < n; i++) {
        const edge = Math.min(1, i / fade, (n - 1 - i) / fade);
        const v = b.readInt16LE(at + i * 2) * gain * edge;
        b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v))), at + i * 2);
      }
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
