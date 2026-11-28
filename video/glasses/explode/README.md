# Compass Glasses: exploded view for the live pitch

Built with the method of [lizh54331/threejs-exploded-view](https://github.com/lizh54331/threejs-exploded-view) (MIT): one parts list drives the layout, labels, picking and detail card; each part has a direction and distance; outer layers move first and furthest; assembling always returns every part exactly home. The model is the same one as the Act 2 film (`../scene/glasses.js`), so the two always match.

## What's here

| File | Use it for |
|---|---|
| `explode_loop_10s_clean.mp4` | Background loop on a slide: assembled → apart → hold → back together. 10.000 s, 1080p60, loops seamlessly (frame 600 = frame 0) |
| `explode_loop_10s_labels.mp4` | The same loop with part labels during the hold (3.7–6.4 s) |
| `frames/assembled.png` | 4K, three-quarter view, put together |
| `frames/exploded.png` | 4K, all 11 parts apart, dashed assembly lines, no labels |
| `frames/exploded-labels.png` | 4K, the same with every part named |
| `frames/sensing.png` | 4K, exploded, with both depth sensors' fields of view and the curb edge they catch |
| `frames/arm-internals.png` | 4K, inside view of the right arm: speaker (with sound rings), battery, Bluetooth board, motion sensor |
| `../scene/explode.html` | **The live, interactive version** for the stage (below) |

## Live version (for the pitch)

```bash
node video/glasses/render/render.mjs serve
```

Then open http://localhost:8765/explode.html in Chrome and press **F** for full screen.

| Key | Does |
|---|---|
| **Space** | Take apart / put back together |
| **→ / ←** (or a clicker's Page Down / Page Up) | Step through the parts in order, with the camera moving to each one |
| **Click** a part | Select it: it lights up, the rest dims, a card explains it |
| **Esc** | Back to the overview |
| **R** | Reset (assembled, start camera) |
| **H** | Show the full panels (parts list, specs, key guide). Off by default: the stage view is clean |
| **L** | Labels on / off |
| Drag / scroll | Orbit / zoom |

Selecting the forward or downward depth sensor shows its field of view sweeping out (the downward one lights the floor and catches a curb edge in drop red). Selecting the speakers shows sound rings toward the ear.

**Offline:** Three.js and the fonts load from the internet the first time. Open the page once on the pitch laptop while online so the browser caches them, and keep the MP4s as a fallback.

## The 11 parts

| # | Part | Label |
|---|---|---|
| 01 | Forward depth sensor | Chest and head height |
| 02 | Downward depth sensor | Steps and curbs |
| 03 | Camera | Only when you ask |
| 04 | Open-ear speakers | 3D sound, ears open |
| 05 | Bluetooth board | Link to the iPhone |
| 06 | Motion sensor | Head tracking |
| 07 | Batteries | In the arms, not on the nose |
| 08 | Arms | Carry the electronics |
| 09 | Hinges | Fold like any glasses |
| 10 | Lenses | Clear, ordinary |
| 11 | Front frame | About 50 g in total |

Only the hardware SPEC.md lists. No prices, ranges or sound counts on screen. The glasses are labelled **concept** in the live view; keep that word on any slide that uses these images.

## Re-render

```bash
PAGE=explode.html node video/glasses/render/render.mjs                    # both loop MP4s (≈ 20 s on an M5)
PAGE=explode.html SCALE=2 node video/glasses/render/render.mjs states assembled,exploded,exploded-labels,sensing,arm-internals
```

Layout, labels and views are all in `../scene/explode.js` (`PARTS`, `VIEWS`, `STILLS`).

## Modelling choices

The geometry is a stylised concept model, not CAD: the parts' sizes and positions follow SPEC.md and the film, not a finished product design. Swap in a real model later and the explode layer only needs new `items` keys.
