// Makes Act 2's narration: one file per line of src/narration.json, in public/vo/<id>.wav
// (48 kHz mono), plus public/vo/durations.json. Run: npm run voice
// Each line has `at` and `until`, in seconds from the start of Act 2: when it starts, and
// when its shot ends. A line has to end by then; the script says which don't (and exits 1).
//
// Two voices, same output files, so the film doesn't change when the voice does:
// - default: the Greek voice built into macOS (`say -v Melina`). A placeholder.
// - ElevenLabs: used when ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID are set, in the
//   environment or in film55/.env (git-ignored). Optional: ELEVENLABS_MODEL
//   (default eleven_multilingual_v2).
// Other settings: VOICE (the `say` voice, default Melina), VOICE_RATE (words per minute
// for `say`, default 205), ONLY=id1,id2 to redo just some lines.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "public", "vo");
const lines = JSON.parse(fs.readFileSync(path.join(root, "src", "narration.json"), "utf8"));
const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
const { ELEVENLABS_API_KEY: key, ELEVENLABS_VOICE_ID: voiceId } = process.env;
const eleven = Boolean(key && voiceId);
if (Boolean(key) !== Boolean(voiceId)) {
  throw new Error("Set both ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID, or neither.");
}

// Remotion ships its own ffmpeg; nothing else to install.
const compositor = path.join(root, "node_modules", "@remotion", `compositor-${process.platform}-${process.arch}`);
const ffmpeg = (args) =>
  execFileSync(path.join(compositor, "ffmpeg"), ["-hide_banner", "-loglevel", "error", "-y", ...args], {
    env: { ...process.env, DYLD_LIBRARY_PATH: compositor, LD_LIBRARY_PATH: compositor },
  });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "compass-vo-"));

const withSay = (text, file) => {
  if (process.platform !== "darwin") throw new Error("The placeholder voice needs macOS (`say`). Set the ElevenLabs variables instead.");
  execFileSync("say", ["-v", process.env.VOICE ?? "Melina", "-r", process.env.VOICE_RATE ?? "205", "-o", file, "--data-format=LEI16@48000", text]);
};

const withElevenLabs = async (text, file) => {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL ?? "eleven_multilingual_v2" }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`ElevenLabs answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
};

// Sets a 16-bit mono PCM WAV to a fixed peak level, so every voice sits at the same level
// in the film whatever the service returned. Gives back its length in seconds.
const PEAK = 0.7; // -3 dB
const levelWav = (file) => {
  const b = fs.readFileSync(file);
  let p = 12;
  let rate = 48000;
  while (p + 8 <= b.length) {
    const id = b.toString("latin1", p, p + 4);
    const size = b.readUInt32LE(p + 4);
    if (id === "fmt ") rate = b.readUInt32LE(p + 12);
    if (id === "data") {
      const n = Math.floor(Math.min(size, b.length - p - 8) / 2);
      let peak = 1;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(b.readInt16LE(p + 8 + i * 2)));
      const gain = (PEAK * 32767) / peak;
      for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(b.readInt16LE(p + 8 + i * 2) * gain), p + 8 + i * 2);
      fs.writeFileSync(file, b);
      return n / rate;
    }
    p += 8 + size + (size % 2);
  }
  throw new Error(`No audio data in ${file}`);
};

// Every line is made first, and only then put in place, so a failure part-way (a network
// error, a refused key) leaves the last good set of files untouched.
console.log(`Voice: ${eleven ? `ElevenLabs ${voiceId}` : `macOS say (${process.env.VOICE ?? "Melina"})`}`);
const made = [];
try {
  for (const { id, text } of lines) {
    if (only.length && !only.includes(id)) continue;
    const raw = path.join(tmp, `${id}.raw.${eleven ? "mp3" : "wav"}`);
    if (eleven) await withElevenLabs(text, raw);
    else withSay(text, raw);
    const wav = path.join(tmp, `${id}.wav`);
    ffmpeg(["-i", raw, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav]);
    made.push({ id, text, wav, seconds: Number(levelWav(wav).toFixed(3)) });
  }
  fs.mkdirSync(out, { recursive: true });
  const durFile = path.join(out, "durations.json");
  const durations = fs.existsSync(durFile) ? JSON.parse(fs.readFileSync(durFile, "utf8")) : {};
  for (const { id, text, wav, seconds } of made) {
    fs.copyFileSync(wav, path.join(out, `${id}.wav`));
    durations[id] = seconds;
    console.log(`${id.padEnd(8)} ${seconds.toFixed(2)} s  ${text}`);
  }
  fs.writeFileSync(durFile, JSON.stringify(durations, null, 2) + "\n");

  // Does every line end before its shot does (`until`), and before the next line starts?
  let late = 0;
  lines.forEach(({ id, at, until }, i) => {
    const room = Math.min(until, lines[i + 1]?.at ?? Infinity) - at;
    if (durations[id] > room) {
      late++;
      console.warn(`TOO LONG: ${id} is ${durations[id].toFixed(2)} s but has ${room.toFixed(2)} s. Shorten it, or move the times (and SHOTS in src/scenes/Act2.tsx).`);
    }
  });
  if (late) process.exitCode = 1;
  else console.log("Every line fits its shot.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
