# The pitch cut (Remotion)

This project builds two things:

- **`../compass_film_full.mp4`: the whole film** (composition `Full`): Acts 1 + 2, then the team's wide try-out film as Act 3 (`../compass-tryout-wide.mp4`, 1920×1080, linked as `public/act3.mp4`), full frame. The hand-over is dark to dark: Act 2 settles to the ground, and Act 3 comes up in 0.35 s with a slight settle. **When the final Act 3 is ready:** replace `../compass-tryout-wide.mp4` (or point `act3.mp4` at the new file in `scripts/link-media.mjs`), set `ACT3.dur` in `src/timeline.ts`, run `npm run media`, and render `Full`.
- **`../compass_acts12_23s.mp4`: Acts 1 and 2, exactly 25.0 s** (the name dates from the 23 s cut) (composition `Acts12`). This is the clip that gets merged with the team's new 37 s Act 3 for the 60 s film. Its last 0.3 s settles to the film's dark ground (`#050607`), so a cut or a short dissolve into Act 3 works.
- `../compass_film_55s.mp4`: the earlier 55.6 s cut (composition `Compass55`). The composition still renders, with the new Acts 1 and 2 followed by the old Act 3 and end card (54.4 s), as a stand-in until the new Act 3 arrives.

| Time | What |
|---|---|
| 0:00–0:07.4 | Act 1: the hall walk from the head-height branch to the stairs, split screen. Left: the hall render. Right: the sound pane, drawn live at 60 fps (below) |
| 0:07.4–0:23.0 | Act 2: **the Compass Glasses as an exploded view**, rendered live from the 3D scene (below), with Greek narration |
| then | Act 3 (Nikos) and the end card: see *Act 3* below |

## Act 1: the hall walk

A split screen until the hand-over.

- **Left, "what you see":** the Blender render of the left view on its own, `hall_end.mp4` (render frames 196–429, made by `../hall/render_end.sh`), with its 30 fps frames blended to 60 fps. The passage by the stairs has a plain left wall and a far end; it used to have a noise-pattern "mural" that read as a broken texture, and it opened onto the night sky.
- **Right, "what they hear":** drawn live, one exact frame per video frame, by `public/echo/echo.html` (three.js) through `src/components/EchoScene.tsx`.
  - `src/hall/track.ts` is a line-for-line port of `../hall/build_hall.py`'s camera walk and hazard tracker, the same tracks that made the beeps in `hall.mp4`. Its envelope matches the hall audio (correlation 0.98 at zero lag), so the picture lands on the sound.
  - **Rings:** while nothing is detected, a white ring spreads out across the floor from him five times a second, silent (`IDLE_RATE`). While a hazard plays, the rings take its colour and come one per beep, each reaching the hazard exactly as its beep sounds, so they speed up as he gets closer. They're brightest in the hazard's direction. In this cut the only quiet stretch is between the column and the end wall (about 3.7–5.5 s).
  - **Hazards:** a hazard shows only while it plays. Boxes get crisp edges and a soft fill; the branch gets a rim outline. Each flashes with its beeps.
  - **Grid:** a faint grid shows the sensor's 5 m, ±35° field.
- **Labels:** the divider, both titles and the legend are drawn in `src/scenes/Act1.tsx`, as `../hall/composite.py` drew them.
- **Into Act 2, "sound takes over"** (`HANDOVER` in `Act1.tsx`): on a stairs beep (render frame 400) the divider slides left until the sound pane fills the frame. The pane then pulls together into one point of light, which lands on the glasses' forward sensor as Act 2's lights come up. The beeps fade as before.
- **Sound:** `hall.mp4`'s own, unchanged. **Don't change it:** these are the sounds the app makes.

Like Act 2, it needs the internet once per render (three.js from jsDelivr).

## Act 2: the exploded view

Times are seconds from the start of Act 2 (`SHOTS` in `src/scenes/Act2.tsx`).

| # | Shot | From–to | On screen | Narration (Greek) |
|---|---|---|---|---|
| 1 | Hero: the lights come up on the point of light, slow push | 0–1.0 | Compass Glasses · concept | «Τα γυαλιά Compass.» |
| 2 | Explode: the camera dollies out as the parts separate along their axes | 1.0–2.5 | | |
| 3 | Exploded hold | 2.5–3.2 | Numbers 1–5 and part names, in two aligned columns | |
| 4 | Forward depth sensor, its cone sweeping out, the rest dimmed | 3.2–5.6 | 01 / 05 · Sees chest and head height, where the cane can't reach | «Αισθητήρας μπροστά: ύψος κεφαλιού.» |
| 5 | Downward depth sensor, its cone on the floor, the curb in red | 5.6–8.3 | 02 / 05 · Finds steps, curbs and drops ahead of your feet | «Αισθητήρας κάτω: σκαλιά, κράσπεδα.» |
| 6 | Camera | 8.3–10.3 | 03 / 05 · Used only when you ask the AI what something is | «Κάμερα: μόνο όταν ρωτήσεις.» |
| 7 | Inside the right arm, held: speakers with sound rings, then battery and electronics | 10.3–13.6 | 04 / 05 Open-ear speakers · 05 / 05 Battery and electronics | «Ηχεία: ήχος από το εμπόδιο.» «Μπαταρία στους βραχίονες.» |
| 8 | Back together | 13.6–14.6 | | «Περίπου πενήντα γραμμάρια.» |
| 9 | Assembled, then the settle to dark | 14.6–15.6 | Target ~50 g · worn all day | |

It's built from `../glasses/scene/explode.js` (the team's exploded-view scene). `public/scene/film.html` hosts it, and `src/components/GlScene.tsx` draws one exact frame per video frame. `src/scenes/Act2.tsx` sets every frame's explode amount, focus, sensing effects, camera, markers and leader lines. **Nothing in `../glasses/` was changed.** `film.html` sets these on the scene's own objects:

- **Backdrop:** a deep blue radial gradient (the scene's background), with the contact-shadow pool tinted to match.
- **Assembly axes:** the dashed line from each part back to where it came from. The scene's own axes are hidden, because for parts inside an arm they ended in mid air once the arm had moved; these start at the part's seat in its arm.
- **Markers:** on the exploded hold, each part gets a dot, a leader and a numbered ring with its name. The rings sit in two columns, so all leaders end level.
- **Leader lines:** in each close-up a line runs from the part to the rule above its callout (`CALLOUT` in `src/components/PartCallout.tsx`).
- **Camera:** each move sets off 0.1 s before its shot, with the focus change, and each close-up keeps creeping in, so no shot starts from a standstill.

Rendering needs the internet once per render (the scene loads three.js 0.160 from jsDelivr) and a GPU: `remotion.config.ts` sets the ANGLE renderer. A lost WebGL context fails the render instead of writing black frames.

### Act 2's sound

Every sound is placed from the same times as the picture, in `Act2.tsx`.

- **Bed and cues:** `npm run sound` (`scripts/make-sfx.mjs`) synthesizes them into `public/sfx/`: a soft pad (D major with an added ninth), one bell per part a step up the scale each time, a tick as each marker lands, air on the explode and on the way back, and a click as the parts seat. No samples, nothing to license.
- **Act 1 narration** (Greek, the same voice): one take, `act1_greek_voice.mp3`, cut by `npm run voice:take` into five lines (`src/narration-act1.json`), at 1.3×, the team's Act 3 pace. A line can set its own `rate`: the second «τοίχος αριστερά» runs at 1.45× to fit before the stairs line. Each line names a hazard where the beeps leave room. Where a line has to sit on the beeps, they dip by that line's `duck` (dB), measured so the beeps sit about 3 dB under the voice, never more than 12 dB down.
- **Act 1 beeps** come from `public/sfx/hall_beeps.wav`: `hall.mp4`'s own beeps made again by `../hall/synth_beeps.py`, with the wall tone 1.6× louder (130 Hz is easy to lose on small speakers).
- **Narration: the team's ElevenLabs voice.** It comes from two recorded takes: `act2_greek_voice_with_microphone.mp3` for the six part lines and `act2_greek_voice.mp3` for the opening and weight lines (a line names its recording in `file`). They are cut into eight lines by `npm run voice:take` (`scripts/cut-voice.mjs`), into `public/vo/`.
  - Each line in `src/narration.json` has `take`, its [from, to] in the mp3. The cuts are in the pauses, found from the take's loudness and checked against a Whisper transcript.
  - Each line also has `at`, its start in seconds from the start of Act 2, 0.05 s into its shot. The shots in `SHOTS` (`src/scenes/Act2.tsx`) follow the voice.
  - Every line is sped up 10% with its pitch kept (ffmpeg `atempo`), so the 16 s take fits Act 2's 15.6 s. The script says if a line runs past its shot.
  - **A new take:** replace the mp3, re-cut the `take` times in `src/narration.json`, and run `npm run voice:take`.
  - **Per line from ElevenLabs instead:** put `ELEVENLABS_API_KEY=...` and `ELEVENLABS_VOICE_ID=...` in `film55/.env` (git-ignored) and run `npm run voice` (`scripts/narrate.mjs`). Without them it falls back to macOS's Greek voice (`say -v Melina`). The files keep their names.
  - If a line comes out too long, shorten its text or move the `at` times; the shots are in `SHOTS` in `Act2.tsx`.
- **Levels:** `VOL` in `Act2.tsx`. The 23 s clip measures −15.0 LUFS, true peak −1.4 dB.

## Act 3

- **No reconstructed map.** One hairline ring with a dot for him and a notch for "ahead". An arc appears only when he names a direction, and the hazard name only once the team confirms it on camera. The cat gets a name but no arc, because he says it's picked up, not where it is.
- Under the ring, one line: the hazard and his own words in quotes. Subtitles below: Greek, then English.
- Clip edges stay 0.15 s clear of the old film's cuts, which dip to black. The last clip holds its final frame for 0.45 s instead of running into the old film's fade-out.
- For the car, nobody names the thing, so the line reads "Correct" (what the team says), not a hazard name.

## Sources

`public/` holds hard links to the source clips. They're git-ignored; recreate them with `npm run media`. `public/sfx/` and `public/vo/` hold the generated sound and are committed, so a render works straight after cloning.

| public/ | from video/ |
|---|---|
| `compass_film.mp4` | `compass_film.mp4`, the approved 1:29.7 film. Act 3's footage (left half), voice and hazard sounds come from it, so **don't delete or re-encode it** |
| `hall.mp4` | `hall/compass_hall_short.mp4`: Act 1's sound (its picture is no longer used) |
| `hall_end.mp4` | `hall/compass_hall_end_real.mp4`: Act 1's left half (made by `hall/render_end.sh`) |
| `scene/explode.js`, `scene/glasses.js` | `glasses/scene/` (the live 3D scene and the model it uses) |

Edit points live in `src/timeline.ts` (Act 1, the end card), `src/scenes/Act1.tsx` and `public/echo/echo.html` (the sound pane's look), `src/scenes/Act2.tsx` (shots, camera, callouts, sound), `src/narration.json` (the narration) and `src/field.ts` (Act 3: clip in/out times in `compass_film.mp4`, subtitles, dial markers and confirmations, all taken from `../act3/edl.py`).

## Commands

```bash
npm i
npm run media    # link the source clips into public/
npm run sound    # only after changing scripts/make-sfx.mjs
npm run voice:take   # after changing the take or its cut times (npm run voice: per-line ElevenLabs or macOS)
npm run dev      # Remotion Studio preview
npx remotion render Acts12 ../compass_acts12_23s.mp4 --crf=19     # Acts 1 + 2, 25.0 s
npx remotion render Full ../compass_film_full.mp4 --crf=19        # the whole film, with Act 3
npx remotion render Compass55 ../compass_film_55s.mp4 --crf=19    # with the old Act 3
```
