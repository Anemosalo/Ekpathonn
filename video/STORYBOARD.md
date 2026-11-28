# Compass: demo film storyboard (cinematic cut)

**Length:** about 85 s (hard max 90 s). The 60 s fallback is at the bottom.
**Format:** 1920×1080 at 60 fps, plus a 4K render for the stage. Built in HyperFrames, with a Three.js scene for the glasses.

## The one idea
> Don't tell the user where the danger is. Let them **hear** it.

**What the judges should remember:** "A blind man walked with it, said where the wall was, and turned away from it."

## Spine: one visual grammar, set up in the render and paid off in real life
The render opens with a split screen: **WHAT YOU SEE | WHAT THEY HEAR**. The real demo comes back to *the same split*. On the left is Νίκος, a blind tester, walking with Compass Lite. On the right is a direction dial showing what he says he hears. The judges learn the grammar in a simulation, then see a real user prove it.

## Four acts

```
 0:00 ─ ACT 1  THE HALL (render) ─────────── 0:15
 0:15 ─ ACT 2  THE GLASSES (Three.js build) ─ 0:35
 0:35 ─ ACT 3  FOR REAL (footage) ─────────── 1:17
 1:17 ─ ACT 4  END CARD ────────────────────── 1:25
```

### ACT 1: The hall (0:00–0:13), the render WITH the head-height branch
**Source:** `echo-demo/out/compass_hall.mp4` (27 s, rendered 28 Nov 12:10, edit Mac). It has the low branch at head height, the hazard a cane never finds. **Not** `compass_hall_v2.mp4`, which is older and has no branch.

| Time | Source (s) | Picture | Sound |
|---|---|---|---|
| 0:00–0:04 | 0.0–4.0 | The lit EKPA hall, full frame. The divider slides in: **WHAT YOU SEE / WHAT THEY HEAR** | Room tone, then the first beeps |
| 0:04–0:06.5 | 6.5–9.0 | The planter edge in red, the bollard in amber | Drop tone, object pulses |
| 0:06.5–0:09.7 | 13.8–17.0 | **The branch at head height** lights up amber in the sound view. The walk steps round it | Object pulses speeding up |
| 0:09.7–0:13.2 | 21.5–25.0 | Stairs down in red. The divider slides out and the red contour lines fill the black | Fast falling drop tone |

**Edit:** short 6-frame dissolves at the three jumps. Drop the render's own logo card (25–27 s).

**Fix:** the sound view's subtitle reads "phone LiDAR: 5 m range, 3 nearest hazards". Re-run `hall/composite.py` with that line removed. The frames are already rendered, so this only re-composites.

**Hand-off:** the red stairs contour lines on black dissolve (0.3 s) into Act 2's first frame: the glasses drawn as blue contour lines on the same black. The same thin line material carries across, and the colour shifts from red to blue.

### ACT 2: The glasses (0:15–0:35), Three.js exploded build
One hero object, built in front of the viewer. Each part flies in from off-screen, clicks into place (`expo.out`, 0.6 s) and gets **one caption line** with a leader line to the part. The camera moves *along* the glasses rather than orbiting them: one slow dolly from the front of the frame, down the arm, ending face-on.

**Built on another Mac from `video/GLASSES_BRIEF.md`, following SPEC.md's hardware.** Claude reviews it on GitHub and adds the captions in the edit.

| Time | Part that snaps in | Caption |
|---|---|---|
| 0:15–0:18 | Bare frame: blue contour lines → matte graphite | **Compass Glasses** · `concept` |
| 0:18–0:21 | **Forward depth sensor**: cone at chest and head height | `Sees chest and head height, where the cane can't reach` |
| 0:21–0:25 | **Downward depth sensor**: cone to the ground | `Looks down for steps and curbs` |
| 0:25–0:27 | **Small camera** | `Camera only when you ask the AI` |
| 0:27–0:31 | **Arms**: open-ear speakers, battery, board and motion sensor | `Open-ear speakers. Battery in the arms, not on the nose.` |
| 0:31–0:35 | Fully built, then a push into the forward sensor's round aperture | `About 50 g` → cut to the iPhone lens: `Today: Compass Lite, on iPhone LiDAR` |

**Hand-off (honesty and cinema in one shot):** the camera pushes into the round sensor lens, which **match-cuts** to the round LiDAR lens on the real iPhone in the chest mount (a real close-up from camera B). The judges see where the concept stops and the working prototype starts, without a word of explanation.

**Look:** near-black ground (the echo world carries on), the glasses in matte graphite with one warm key light and one cool rim light, and a contact shadow. Colour only where it means a hazard type: red `#FF3C32` for drops, amber `#FFA028` for objects, blue `#5A96FF` for walls. Captions in Inter 44 px, white, no glow. **Banned:** particles, bloom on anything except the sensor cone, orbiting turntable spins, three-cards-in-a-row feature lists.


### ACT 3: For real (0:35–1:17), Νίκος tests Compass Lite
**Footage:** two portrait 4K60 clips of Νίκος Αποστολίδης on the ΕΚΠΑ campus, with his consent. He holds the phone, uses his white cane and wears one earbud. He says aloud what he hears and from where, and the team confirms it on camera. The transcript and exact source times are kept on the edit Mac only, not in the repo.

**Layout:** the same split as Act 1.
- **Left, about 1000 px:** his portrait footage, full height. The edges hold a soft, darkened copy of the same shot.
- **Right:** **WHAT THEY HEAR**, a top-down **direction dial**.
  - A head at the centre, with a forward wedge for what the phone senses.
  - A marker appears where *he says* the sound is: blue arc for a wall, amber dot for an object, red tick for a drop.
  - Small label: `what he reports`.
- **Bottom:** his words in Greek, with the English subtitle underneath.

**Sound:**
- His voice and the room are the main track.
- The camera didn't record the app's beeps (he wore an earbud). The real Compass sound for each hazard type is laid under his words, quieter, and the credits say `hazard sounds added in the edit`.
- No music.

| Time | Beat | What he says (paraphrased here) | Dial |
|---|---|---|---|
| 0:35–0:39 | **Bridge (rendered, Act 2b):** the glasses' sensor opening match-cuts to a 3D iPhone 12 Pro LiDAR scanner (same size and place), pulls back to show the phone, then pushes into the LiDAR until black. A circle opens from the black onto Νίκος full-frame, then the divider slides in as in Act 1 | Your instruction to him starts under the iPhone shot (sound leads the picture) | `Today: Compass Lite, on iPhone LiDAR` over the iPhone · name card `Νίκος Αποστολίδης` once he is on screen |
| 0:38–0:54 | **Wall: hears it, places it, turns away from it** | "I hear a sound… centre and right." Team: "Correct, there's a wall." Then: "I turned to avoid the wall." | Blue arc at centre-right. It swings away as he turns. |
| 0:54–1:02 | **The cat** walks into his path | "I don't think it'll catch the cat… oh, it catches the cat too!" | Amber dot in the path |
| 1:02–1:12 | **Step down on his left** | "Now it says step down, somewhere to my left." Team: "Exactly, there's a ledge on your left." | Red tick on the left |
| 1:12–1:17 | **Silence** | "Now I don't hear it at all." Team: "It's gone, that's why." | Empty dial · `Silent when nothing matters` |

**No AI moment.** «Τι βλέπω;» isn't in his footage, so the slides cover it.

**Hand-off:** his last frame dims to the near-black ground. The dial's ring expands from the right pane to the centre of the frame and becomes the end-card mark.

### ACT 4: End card (1:17–1:25)
| Time | Picture | Sound |
|---|---|---|
| 1:17–1:20 | The ring settles and becomes the mark. The **Compass** wordmark wipes in beside it (lockup about 25% of the frame width, centred). | A single soft object pulse lands on the mark. |
| 1:20–1:25 | Underneath: `See with sound.` Then, smaller: `Works with the white cane · core runs offline`. Held 3 s. | The tail of the pulse fades out. |


## Sound design: the score is the product
- **Act 1:** the render's own beeps. No music.
- **Act 2:** a low bed built from Compass's own sounds: the wall hum is the drone, object pulses are the rhythm, and each part landing is one pulse. Synthesised from `SoundConfig.swift`.
- **Act 3:** his voice first, with the hazard sounds under it at a lower level. No music.
- **Mix:** -16 to -14 LUFS, true peak at or below -1 dB.
- **Mono-safe:** direction is always shown on the dial, because room speakers lose left and right.

## Assets and who makes what
| Asset | Status | Owner |
|---|---|---|
| Hall render with the branch, Act 1 (`echo-demo/out/compass_hall.mp4`, edit Mac) | ✅ have it; remove its subtitle line | EDIT session |
| Glasses animation, Act 2 (`video/glasses/glasses_20s_clean.mp4`) | ✅ accepted (v1) | GLASSES session |
| Νίκος footage, Act 3 (2 clips, edit Mac) | ✅ have it, consent given | EDIT session |
| iPhone 12 Pro bridge shot, 4 s, rendered (Act 2b) | requested | GLASSES session |
| Greek subtitles checked against the audio | **to check** | a Greek speaker on the team |
| Direction dial, captions, end card, sound, final cut | to build | EDIT session |

## Shot list
Nothing left to film. The iPhone bridge shot is rendered by the GLASSES session (Act 2b), not filmed.

## Fallback cuts
- **60 s cut:**
  - Act 1 → 10 s
  - Act 2 → 12 s (frame, two sensors, arms)
  - Act 3 → 32 s (wall + turn, cat, step down)
  - Act 4 → 6 s
- **If a moment doesn't read on screen:** swap in his other confirmations, e.g. the first obstacle "centre and a bit to my left", or "stairs down".

## Time budget (deadline Sun 13:30)
- **Today:** the glasses animation (other Mac). The dial, Act 3 edit, sound and end card (this Mac). The lens close-up.
- **Tonight:** import the glasses render, full assembly, mix, first render.
- **Sunday morning:** team review notes, Greek check, final 1080p60 + 4K render, submission copy.
