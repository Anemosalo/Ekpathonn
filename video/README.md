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
| `hall/` | Act 1: the hall walk render (Blender) |
| `glasses/` | Act 2: the glasses renders, source and `NOTES.md`, plus the iPhone bridge shot |
| `act3/` | Act 3: the scripts that build the Nikos section: cuts, subtitles, hazard sounds and the live map |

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
