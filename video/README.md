# Demo film

The ΕΚΠΑthon demo video: **1:29.7**, played during the 3-minute pitch.

| File | What |
|---|---|
| [compass_film.mp4](compass_film.mp4) | **The film.** 1080p60, a web-quality copy under 50 MB. The full-quality master (about 92 MB) is on the edit Mac: `echo-demo/film/out/compass_film.mp4` |
| [STORYBOARD.md](STORYBOARD.md) | The four acts, shot by shot |
| [GLASSES_BRIEF.md](GLASSES_BRIEF.md) | The brief for the exploded glasses animation (Act 2) |
| [LOG.md](LOG.md) | How the Claude sessions talk to each other. **Read it, then append to it.** |
| `hall/` | Act 1: the hall walk render (Blender): scripts and `compass_hall_short.mp4`, the cut used in the film. `hall/long/` holds the first, longer 27 s walk (`compass_hall.mp4`, with its own logo ending) and the scripts that made it. It isn't in the film. |
| `glasses/` | Act 2: the glasses renders, source and `NOTES.md`, plus the iPhone bridge shot |
| `act3/` | Act 3: the scripts that build the Nikos section: cuts, subtitles, hazard sounds and the live map |
| `film/` | `assemble.py` joins the four acts into `compass_film.mp4` (dissolves, the iris into Act 3, the end card, the sound mix and loudness). Run `python3 assemble.py` in `film/`; it writes to `film/out/`. Act 3 isn't in the repo as a video (the Nikos footage stays private), so pass its render with `ACT3=/path/to/act3_live_map.mp4`. Needs ffmpeg and Python 3 with numpy, opencv-python and pillow. |
| [compass-tryout.mp4](compass-tryout.mp4) | **The try-out video** (see below). 1080×1920 vertical, 42.3 s, about 59 MB |
| `compass-tryout/` | The Remotion project that builds the try-out video |

## Try-out video (`compass-tryout.mp4`)

A short vertical video of Νίκος Αποστολίδης, who has total vision loss, testing Compass on campus (with his consent). It's narrated in Greek so blind viewers can follow it too.

| Time | What |
|---|---|
| 0:00–0:06 | Intro card: who Nikos is, with narration |
| 0:06–0:27 | The walk, with Greek captions of what is said |
| 0:27–0:32 | Freeze on the car: "Παρκαρισμένο αυτοκίνητο, περίπου 3 μέτρα, κέντρο και λίγο αριστερά" |
| 0:32–0:35 | The walk continues |
| 0:35–0:39 | Freeze on open space: why Compass stays silent, typed on screen |
| 0:39–0:42 | Outro: Compass logo and the slogan «Άκου το επόμενό σου βήμα.» |

**How it's made:**
- Captions were transcribed with Whisper and corrected by hand.
- Every on-screen text is also spoken, by the ElevenLabs voice "Eleni" (Eleven v3), sped up to 1.3×. The original clips are in `compass-tryout/scripts/narration-src/`.
- Nikos's voice was boosted and evened out (about −15 LUFS).
- Fonts are Geologica, the slide font.

**To change it:** in `compass-tryout/`, run `npm install`, then `npm run dev` to edit in Remotion Studio, then `npm run render` to export. Use `npm run render`, not `npx remotion render`: it works around OneDrive locking the files in `public/`.

**Open points:**
- The "3 metres" to the car is an estimate from the footage, not a measurement.
- Someone should **listen** to the whole video on speakers. The loudness was measured, but not checked by ear.

## What's in the film

| Time | Act |
|---|---|
| 0:00–0:14 | Act 1: hall walk render, WHAT YOU SEE / WHAT THEY HEAR |
| 0:14–0:34 | Act 2: Compass Glasses exploded build (concept) |
| 0:34–0:38 | Act 2b: match cut to the iPhone's LiDAR (Compass Lite, today's prototype) |
| 0:38–1:25 | Act 3: Νίκος Αποστολίδης tests Compass Lite on campus (with his consent). The right side is a top-down live map **reconstructed from the video** |
| 1:25–1:30 | Act 4: end card |

## Next steps for the team

### 1. Make the live map in Act 3 accurate (top priority)

The right-hand map (Nikos, the phone's sensor cone, the car, wall, pillar, planters and cat) is **not** data from the app. It's rebuilt by hand from the third-person footage, so it's only roughly right and some frames show errors:

- Object positions, sizes and distances are estimated by eye. Expect errors of about ±0.5 m and ±15°.
- His walking and turning are keyframed by eye, so the map's motion only roughly follows the footage. Some moments disagree with the video, for example when the car comes into range, how far the pillar is, and the cat's path.
- What's highlighted as "sounding" follows what he *says* he hears, not the app's log.
- The sensor dots are ray-cast against the hand-made floor plan, not real LiDAR hits.

**How to fix it:**

- **Best: record real data.** Add a small session recorder to the iOS app. For every frame it writes, to a JSON file:
  - a timestamp
  - the ARKit camera pose
  - the 9 slice distances (`CompassLiveHUD.slices`)
  - the hazard being played (`CompassLiveHUD.playing`)

  Repeat the walk, with Nikos if he agrees. Line the log up with the camera using a clap or a screen flash at the start. Then drive the map in `act3/radar.py` from the log instead of `act3/scenes.py`. The map becomes the app's real output, and the "reconstructed from the video" label can go.
- **Quicker:** screen-record the app's own Radar view during the walk and put that on the right side.
- **Stopgap without a re-shoot:** go through `act3/scenes.py` clip by clip and correct each layout and pose against the footage, frame by frame.

### 2. Other open points
- A Greek speaker should check every subtitle in Act 3 against the audio.
- Someone should **listen** to the whole film on speakers. The loudness was measured (−15 to −16 LUFS), but no one has listened to it yet.
- The hazard sounds in Act 3 were added in the edit, using the app's own synth. The camera didn't record what Nikos heard in his earbud. A line in the last seconds of Act 3 says so.
