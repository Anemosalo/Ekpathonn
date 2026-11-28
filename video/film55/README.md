# The 55-second pitch cut (Remotion)

This project builds `../compass_film_55s.mp4`: the demo film cut from 1:29.7 to 55.6 s so the 3-minute pitch has room to talk. Nothing was re-shot.

| Time | What |
|---|---|
| 0:00–0:07.7 | Act 1: the hall walk from the head-height branch to the stairs, split screen. Left: the hall render. Right: the sound pane, drawn live at 60 fps (below). A wave washes it into Act 2 |
| 0:07.4–0:24.2 | Act 2: **the Compass Glasses as an exploded view**, rendered live from the 3D scene (below) |
| 0:24.2–0:52.0 | Act 3: Nikos. Wall → turns away → ledge → obstacle → cat → "Proof of concept" |
| 0:52.0–0:55.6 | End card: the dial becomes the Compass mark |

## Act 1: the hall walk

A split screen from start to end.

- **Left, "what you see":** the Blender render, `hall.mp4`, with its 30 fps frames blended to 60 fps. `hall.mp4` wipes its left view away for the stairs, so the last seconds come from `hall_end.mp4`: the same camera, rendered again by `../hall/render_end.sh` (render frames 348–429).
- **Right, "what they hear":** drawn live, one exact frame per video frame, by `public/echo/echo.html` (three.js) through `src/components/EchoScene.tsx`.
  - `src/hall/track.ts` is a line-for-line port of `../hall/build_hall.py`'s camera walk and hazard tracker, the same tracks that made the beeps in `hall.mp4`. Its envelope matches the hall audio (correlation 0.98 at zero lag), so the picture lands on the sound.
  - **Rings:** a white ring spreads out across the floor from him 1.5 times a second, silent, all the time. While a hazard plays, the rings take its colour and come one per beep, each reaching the hazard exactly as its beep sounds, so they speed up as he gets closer. They're brightest in the hazard's direction.
  - **Hazards:** a hazard shows only while it plays. Boxes get crisp edges and a soft fill; the branch gets a rim outline. Each flashes with its beeps.
  - **Grid:** a faint grid shows the sensor's 5 m, ±35° field.
- **Labels:** the divider, both titles and the legend are drawn in `src/scenes/Act1.tsx`, as `../hall/composite.py` drew them.
- **Into Act 2:** on a stairs beep (render frame 400), one white ring sweeps out from the divider and washes Act 1 to dark; the beeps fade with it. The glasses then light up out of the dark.
- **Sound:** `hall.mp4`'s own, unchanged.

Like Act 2, it needs the internet once per render (three.js from jsDelivr).

## Act 2: the exploded view

| # | Shot | s | On screen |
|---|---|---|---|
| 1 | Hero: the lights come up, slow push | 1.4 | Compass Glasses · concept |
| 2 | Explode: the camera dollies out as the parts separate along their axes | 2.0 | |
| 3 | Exploded hold | 1.2 | Numbers 1–5 on the parts |
| 4 | Forward depth sensor, its cone sweeping out, the rest dimmed | 2.0 | ① Sees chest and head height, where the cane can't reach |
| 5 | Downward depth sensor, its cone on the floor, the curb in red | 2.0 | ② Finds steps, curbs and drops ahead of your feet |
| 6 | Camera | 1.7 | ③ Used only when you ask the AI what something is |
| 7 | Inside the right arm, held: speakers with sound rings, then battery, board and motion sensor | 4.0 | ④ Open-ear speakers · ⑤ Battery and electronics |
| 8 | Back together | 1.4 | |
| 9 | Assembled | 1.1 | Target ~50 g · worn all day |

It's built from `../glasses/scene/explode.js` (the team's exploded-view scene). `public/scene/film.html` hosts it, and `src/components/GlScene.tsx` draws one exact frame per video frame. `src/scenes/Act2.tsx` sets every frame's explode amount, focus, sensing effects and camera. Nothing in `../glasses/` was changed.

Rendering needs the internet once per render (the scene loads three.js 0.160 from jsDelivr) and a GPU: `remotion.config.ts` sets the ANGLE renderer. A lost WebGL context fails the render instead of writing black frames.

## Act 3

- **No reconstructed map.** One hairline ring with a dot for him and a notch for "ahead". An arc appears only when he names a direction, and the hazard name only once the team confirms it on camera. The cat gets a name but no arc, because he says it's picked up, not where it is.
- Under the ring, one line: the hazard and his own words in quotes. Subtitles below: Greek, then English.
- Clip edges stay 0.15 s clear of the old film's cuts, which dip to black. The last clip holds its final frame for 0.45 s instead of running into the old film's fade-out.
- For the car, nobody names the thing, so the line reads "Correct" (what the team says), not a hazard name.

## Sources

`public/` holds hard links to the source clips. They're git-ignored; recreate them with `npm run media`.

| public/ | from video/ |
|---|---|
| `compass_film.mp4` | `compass_film.mp4`, the approved 1:29.7 film. Act 3's footage (left half), voice and hazard sounds come from it, so **don't delete or re-encode it** |
| `hall.mp4` | `hall/compass_hall_short.mp4`: Act 1's left half and its sound |
| `hall_end.mp4` | `hall/compass_hall_end_real.mp4`: Act 1's left half for its last seconds (made by `hall/render_end.sh`) |
| `scene/explode.js`, `scene/glasses.js` | `glasses/scene/` (the live 3D scene and the model it uses) |

Edit points live in `src/timeline.ts` (Act 1, the end card), `src/scenes/Act1.tsx` and `public/echo/echo.html` (the sound pane's look), `src/scenes/Act2.tsx` (shots, camera, callouts) and `src/field.ts` (Act 3: clip in/out times in `compass_film.mp4`, subtitles, dial markers and confirmations, all taken from `../act3/edl.py`).

## Commands

```bash
npm i
npm run media    # link the source clips into public/
npm run dev      # Remotion Studio preview
npx remotion render Compass55 ../compass_film_55s.mp4 --crf=19
```
