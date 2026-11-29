// Generates the narration with ElevenLabs (natural Greek voices).
// Setup: put ELEVENLABS_API_KEY=... in my-video/.env (git-ignored).
// Optional: ELEVENLABS_VOICE_ID=... to pick another voice from your
// ElevenLabs Voice Library (default: Sarah, a calm female voice).
// Usage: node --env-file=.env scripts/narrate-elevenlabs.mjs
import { execFileSync } from "node:child_process";
import { unlinkSync, writeFileSync } from "node:fs";

const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID ?? "EXAVITQu4vr4xnSDxMaL";
if (!KEY) throw new Error("ELEVENLABS_API_KEY is missing from .env");

const LINES = {
  intro: "Γνωρίστε τον Νίκο Αποστολίδη. Έχει ολική απώλεια όρασης και μας βοήθησε να δοκιμάσουμε το Compass στην πράξη.",
  "car-description": "Παρκαρισμένο αυτοκίνητο, περίπου τρία μέτρα μπροστά, στο κέντρο και λίγο αριστερά.",
  "open-space": "Μπροστά υπάρχει απόσταση, οπότε η εφαρμογή μένει σιωπηλή.",
  compass: "Compass.",
  slogan: "Άκου το επόμενό σου βήμα.",
};

for (const [name, text] of Object.entries(LINES)) {
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.2 },
      }),
    },
  );
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  const raw = `public/narration/${name}.raw.mp3`;
  writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
  // Trim silence at both ends so the timing in the video is exact
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-af",
    "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
    `public/narration/${name}.mp3`]);
  unlinkSync(raw);
  console.log(name, "ok");
}
