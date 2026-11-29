# Demo film

The ΕΚΠΑthon demo video. **For the 3-minute pitch, play the 55-second cut** (`compass_film_55s.mp4`). The full 1:29.7 film is kept as the source and as a longer version.

| File | What |
|---|---|
| [compass_film_55s.mp4](compass_film_55s.mp4) | **The pitch cut, about 55 s.** 1080p60. Built in Remotion from the clips below; Act 3 uses a "what he reports" dial instead of the reconstructed map. Source and notes: [film55/](film55/README.md) |
| [compass_acts12_23s.mp4](compass_acts12_23s.mp4) | **Acts 1 and 2 for the 60 s film, exactly 23.0 s.** 1080p60, Greek narration in Act 2 (placeholder voice). To be merged with the new 37 s Act 3. Source and notes: [film55/](film55/README.md) |
| [compass_film.mp4](compass_film.mp4) | The full film, 1:29.7. 1080p60, a web-quality copy under 50 MB. The full-quality master (about 92 MB) is on the edit Mac: `echo-demo/film/out/compass_film.mp4`. The 55 s cut takes its Act 3 footage and sound from this file, so keep it |
| [STORYBOARD.md](STORYBOARD.md) | The four acts, shot by shot |
| [GLASSES_BRIEF.md](GLASSES_BRIEF.md) | The brief for the exploded glasses animation (Act 2) |
| [LOG.md](LOG.md) | How the Claude sessions talk to each other. **Read it, then append to it.** |
| `hall/` | Act 1: the hall walk render (Blender): scripts and `compass_hall_short.mp4`, the cut used in the film. `hall/long/` holds the first, longer 27 s walk (`compass_hall.mp4`, with its own logo ending) and the scripts that made it. It isn't in the film. |
| `glasses/` | Act 2: the glasses renders, source and `NOTES.md`, plus the iPhone bridge shot |
| `act3/` | Act 3: the scripts that build the Nikos section: cuts, subtitles, hazard sounds and the live map |
| `film/` | `assemble.py` joins the four acts into `compass_film.mp4` (dissolves, the iris into Act 3, the end card, the sound mix and loudness). Run `python3 assemble.py` in `film/`; it writes to `film/out/`. Act 3 isn't in the repo as a video (the Nikos footage stays private), so pass its render with `ACT3=/path/to/act3_live_map.mp4`. Needs ffmpeg and Python 3 with numpy, opencv-python and pillow. |
| [compass-tryout.mp4](compass-tryout.mp4) | **The try-out video** (see below). 1080×1920 vertical, 42.3 s, about 59 MB |
| `compass-tryout/` | The Remotion project that builds the try-out video and its wide version |
| [compass-tryout-wide.mp4](compass-tryout-wide.mp4) | **The try-out video for the pitch screen** (see below). 1920×1080, 42.3 s, about 57 MB: the vertical film on the left, a 3D view of what Compass senses on the right |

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
- The car is about 2 m away (measured from the freeze frame: wheel size, car height and the floor-tile perspective; the app is silent beyond 2.6 m). It was 3 m in the first version.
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

## Wide try-out video (`compass-tryout-wide.mp4`)

The vertical try-out film at 1920×1080 for the pitch screen. The film sits on the left. On the right, a 3D model of each spot Nikos walks through follows the footage shot by shot, with a Greek HUD:

- the phone's sensing field (5 m, 60°, 9 slices), the LiDAR returns, and the one hazard Compass plays, with its distance, direction and loudness
- what Nikos says at that moment, and whether it agrees with the sensor

**How it's made:** the Remotion composition `CompassTryOutWide` in `compass-tryout/src/wide/`:
- `scenes.ts` holds the floor plans (ported from `act3/scenes.py`, then corrected against the footage), the clip-to-scene timing, the ray casting and the app's hazard grouping
- `Scene3D.tsx` is the three.js scene
- `Wide.tsx` is the layout and the HUD

Render it with `npx remotion render CompassTryOutWide out/compass-tryout-wide.mp4 --gl=angle --public-dir=<local copy of public/>` (see `scripts/render.mjs` for the OneDrive workaround). Check stills with `node scripts/stills.mjs CompassTryOutWide <dir> <frames…>`.

**Accuracy:**
- The 3D is **reconstructed from the video**, not logged by the app; the screen says so. Positions are good to about ±0.5 m.
- The sensor numbers (range, slices, the 2.6 m sound limit, the grouping in `HazardMapper.swift`, the loudness curve in `SoundConfig.swift`) come from the iOS code.
- Each shot was checked frame by frame against the footage by a review pass. The car distance was measured at about 2 m: the wheel size, the car's height and the floor-tile perspective give 1.9–2.1 m from the phone. That's why the car label and Eleni's line now say **2 μέτρα** (take `8.mp3`; the old 3 m clip is `scripts/narration-src/car-description-3m-old.mp3`).
- Today's `AttentionFilter` (walking corridor) would mute some hazards that Nikos clearly heard (the planter, the column), so the HUD plays the nearest hazard within 2.6 m, as the build he used evidently did.

**Open points:**
- `compass-tryout.mp4` (vertical) hasn't been re-rendered yet, so it still says 3 μέτρα. Run `npm run render` in `compass-tryout/` to update it.
- `compass-tryout-wide.mp4` was patched: only the car freeze and the open-space shot were re-rendered and spliced in. The taillights added to the 3D car show only from 0:34. A full render makes the car the same in every shot.

