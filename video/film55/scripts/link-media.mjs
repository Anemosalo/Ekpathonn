// Links the film's source clips into public/ (they live elsewhere in video/ and
// aren't duplicated in git). Run once after cloning: npm run media
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const video = path.dirname(root);
const media = {
  "compass_film.mp4": "compass_film.mp4", // the approved 1:29.7 cut: Act 3 footage, voice and sounds
  "hall.mp4": "hall/compass_hall_short.mp4", // not in the film now: kept to check public/sfx/hall_beeps.wav against
  "hall_end.mp4": "hall/compass_hall_end_real.mp4", // Act 1's left view, on its own
  "act3.mp4": "compass-tryout-wide.mp4", // Act 3: the team's wide try-out film
  // the 3D scenes, rendered live by public/scene/film.html
  "scene/glasses.js": "glasses/scene/glasses.js",
  "scene/explode.js": "glasses/scene/explode.js",
};
fs.mkdirSync(path.join(root, "public", "scene"), { recursive: true });
for (const [name, src] of Object.entries(media)) {
  const from = path.join(video, src);
  const to = path.join(root, "public", name);
  fs.rmSync(to, { force: true });
  try {
    fs.linkSync(from, to);
  } catch {
    fs.copyFileSync(from, to);
  }
  console.log(`public/${name} <- ${src}`);
}
