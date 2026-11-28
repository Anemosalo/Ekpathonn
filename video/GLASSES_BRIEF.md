# Brief: Compass Glasses exploded-build animation (Act 2 of the demo film)

The demo film is about 85 s long. This animation is **Act 2**. It comes between the hall render (Act 1) and real footage of a blind user, Nikos, using **Compass Lite** on an iPhone (Act 3). The hardware follows `SPEC.md` → "Recommended tech / Compass Glasses". Don't add parts the spec doesn't list.

## Deliverable
- **Length:** 20 s (18–22 s is fine; give the exact length).
- **Format:** 1920×1080, **60 fps**, H.264 MP4, CRF ≤ 16. **No audio**; the sound is mixed in the edit.
- Render 4K too if that's cheap.
- Push everything into **`video/glasses/`** in this repo: the MP4, the source project and a `NOTES.md` that gives the time of every beat in seconds. Keep each file under 50 MB (GitHub refuses files over 100 MB). If the 4K file is bigger, attach it to a GitHub release instead and put the link in `video/LOG.md`.
- Write a line in `video/LOG.md` whenever you push something.
- **Captions:**
  - Render one version **without captions**.
  - Put each caption's text, its time, and the screen point it labels in `NOTES.md`. The editor overlays the captions so they match Act 3.
  - A preview with captions burned in is also welcome.

## Hardware to model (from SPEC.md)
| Part | Where on the frame | What it does |
|---|---|---|
| **Forward depth sensor** (small multizone time-of-flight, e.g. ST VL53L8CX) | Bridge, facing forward | Chest and head height |
| **Downward depth sensor** (same type) | Bridge or lower rim, angled down | Steps and curbs |
| **One small camera** | Front of the frame, beside the sensors | Only used when the user asks the AI |
| **Open-ear speakers** | Both arms, near the ears | 3D sound, ears stay open |
| **Motion sensor, Bluetooth board, battery** | Inside the arms (the weight is not on the nose) | Head tracking, link to the iPhone, all-day use |
| **Overall** | Light, ordinary-looking glasses | About **50 g** |

The depth sensors are small rectangular modules, each with two round apertures (emitter and receiver). They are **not** one big depth camera.

## Entry: must match the end of Act 1
- **Frame 0:** near-black ground `#050607`. The glasses frame appears as **blue contour lines** (`#5A96FF`, thin lines like a sonar trace), picking up from the hall render's last shot (a door drawn as blue contour lines on black).
- **Within ~2 s:** the lines solidify into matte graphite.

## Beats (seconds)
| t | Part clicks into place (flies in, `expo.out`, ~0.6 s) | Camera | Caption (one line) |
|---|---|---|---|
| 0–3 | Bare frame: contour lines → solid | Wide, three-quarter front | Compass Glasses · `concept` |
| 3–6.5 | **Forward depth sensor**. A faint cone sweeps forward at **chest and head height**. | Push in to the bridge | Sees chest and head height, where the cane can't reach |
| 6.5–10 | **Downward depth sensor**. A cone sweeps down to the ground ahead. | Tilt down with the cone | Looks down for steps and curbs |
| 10–12.5 | **Small camera** | Hold on the front | Camera only when you ask the AI |
| 12.5–16 | **Arms:** open-ear speaker grilles (rings ripple out), then the battery, board and motion sensor slide inside | Slide along the right arm | Open-ear speakers. Battery in the arms, not on the nose. |
| 16–20 | Fully built, face-on, then a slow push into the **forward sensor's round receiver aperture** | Push into the aperture | About 50 g → *(cut)* |

## Exit: must allow a match cut
- The **last ~0.5 s** is that round aperture, **centred**, about **60% of the frame height** across, still pushing in.
- The film then cuts to a real iPhone LiDAR lens close-up at the same position and size, captioned **"Today: Compass Lite, on iPhone LiDAR"**. That caption is added in the edit, not in this render.

## Look
- **Ground:** near-black `#050607`. One warm key light, one cool rim light, a contact shadow.
- **Material:** matte graphite. Roughness ≥ 0.45, so highlights don't streak.
- **Colours:**
  - wall `#5A96FF`: entry lines, sound rings and sensor cones
  - drop `#FF3C32` and object `#FFA028`: only if a hazard is shown
- **Type:** Inter, 44 px at 1080p, white, no glow, tracking -0.02em.
- **Motion:**
  - arrivals `expo.out`, 0.5–0.7 s
  - camera moves `power2.inOut`
  - the next move starts when the previous one is 30–50% done
- **Banned:**
  - turntable spins
  - particles
  - bloom anywhere except the cones and rings
  - a feature list as three cards
  - a logo docked in a corner

## Facts: put nothing else on screen
- The glasses are a **design, not built yet**. They must be labelled `concept`.
- The working prototype is **Compass Lite** (iPhone Pro LiDAR).
- The hazard sounds work offline; only the AI needs a connection.
- Don't show prices, ranges, or the number of sounds that play at once. The film doesn't need them, and the app and spec don't agree yet.
