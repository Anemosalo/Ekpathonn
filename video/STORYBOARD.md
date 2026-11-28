# Compass: demo film storyboard (cinematic cut)

**Length:** about 85 s (hard max 90 s). The 60 s fallback is at the bottom.
**Format:** 1920×1080 at 60 fps, plus a 4K render for the stage. Built in HyperFrames, with a Three.js scene for the glasses.

## The one idea
> Don't tell the user where the danger is. Let them **hear** it.

**What the judges should remember:** "The glasses turn every obstacle into a sound coming from where it is, and it really works."

## Spine: one visual grammar, set up in the render and paid off in real life
The render opens with a split screen: **WHAT YOU SEE | WHAT THEY HEAR**. The real demo comes back to *the same split*. On the left is a real person walking. On the right is the phone's live HUD. The judges learn the grammar in a simulation, then see it proven with real footage.

## Four acts

```
 0:00 ─ ACT 1  THE HALL (render) ─────────── 0:15
 0:15 ─ ACT 2  THE GLASSES (Three.js build) ─ 0:35
 0:35 ─ ACT 3  FOR REAL (footage) ─────────── 1:17
 1:17 ─ ACT 4  END CARD ────────────────────── 1:25
```

### ACT 1: The hall (0:00–0:15), the existing render
| Time | Picture | Sound | Text |
|---|---|---|---|
| 0:00–0:03 | `compass_hall_v2.mp4`: the lit EKPA hall, full frame. The camera walks forward. | Room tone only. | none |
| 0:03–0:12 | The divider slides in: **WHAT YOU SEE / WHAT THEY HEAR**. The bollard glows amber, the planter edge red, the walls blue. | The render's own beeps. | The legend from the render. |
| 0:12–0:15 | The divider slides out and the echo world fills the frame: the green door as blue contour lines on black. | The beeps thin out to a single low hum. | none |

**Edit:** trim the middle of v2's split walk so it fits in 15 s. Drop v2's own logo card.
**⚠ Fix before use:** the render's subtitle says "5 m range, 3 nearest hazards", but the app today plays **1 sound at a time** and starts sounding at **2.6 m** (`SoundConfig.swift:77,99`). Crop the subtitle or re-render it. A judge may ask about the number.

**Hand-off:** the blue contour lines of the door don't cut away. They **become** the first lines of the glasses wireframe, the same material on the same black. This is a match cut on the line texture.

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

### ACT 3: For real (0:35–1:17), real footage in the same split grammar
The layout calls back to Act 1. **Left, about 1400 px:** camera B, the walker in the real hall. **Right, about 500 px:** the phone's screen recording (the live HUD, portrait). The labels are the same as in the render: **WHAT YOU SEE | WHAT THEY HEAR**. The app audio is the only soundtrack.

| Time | Beat | Picture | Sound | Caption |
|---|---|---|---|---|
| 0:35–0:38 | Establish | iPhone lens close-up, then pull back to a blindfolded teammate with a cane and a chest mount, in the hall. | Footsteps. | `Teammate blindfolded · spotter off-camera` |
| 0:38–0:50 | **Quiet → object** (one take) | The walker passes along a wall: the HUD shows the wall muted. A chair is in the path: its marker glows amber. The walker steps around it. | Silence, then pulses that speed up as they get closer. | `Walls you pass stay silent` → `♪ object ahead · faster = closer` |
| 0:50–1:03 | **Stairs down** | The walker approaches the top of the stairs. The HUD shows a red drop marker. The walker stops and finds the edge with the cane. | Falling high tone, then the voice callout **«Σκάλες κάτω»**. | `♪ drop ahead` → `«Σκάλες κάτω» · stairs down` · `Drops always play` |
| 1:03–1:17 | **AI on request** | Thumb taps **«Τι βλέπω;»** (camera B close-up). The right pane grows to fill the frame (the container morphs, no cut) and shows the HUD while the answer comes back. | The Gemini answer, spoken in Greek. | English subtitle of the answer · `Sound says where. AI says what.` |

**Hand-off:** the last frame of the HUD pane shrinks back into the split, the footage fades to the near-black ground, and one last sound ring expands from the centre of the frame into the end card.

### ACT 4: End card (1:17–1:25)
| Time | Picture | Sound |
|---|---|---|
| 1:17–1:20 | The ring settles and becomes the mark. The **Compass** wordmark wipes in beside it (lockup about 25% of the frame width, centred). | A single soft object pulse lands on the mark. |
| 1:20–1:25 | Underneath: `See with sound.` Then, smaller: `Works with the white cane · core runs offline`. Held 3 s. | The tail of the pulse fades out. |

## Sound design: the score is the product
- **Acts 1 and 3:** no music at all. The hazard sounds are the soundtrack. The judges must hear pitch and rate clearly on room speakers.
- **Act 2:** a low bed built **from Compass's own sound language**: the wall hum as the drone, object pulses as the rhythm, and each part's click-in landing as one object pulse. Synthesised from the values in `SoundConfig.swift`, so the "music" is the app's sound palette.
- **Mix:** -16 to -14 LUFS, true peak at or below -1 dB. The Greek callout and the Gemini answer sit 3 to 6 dB above everything else.
- Built for **mono**: the room speakers lose left/right, so direction is always shown in the picture (the HUD marker, the side of the caption).

## Assets and who makes what
| Asset | Status | Owner |
|---|---|---|
| `echo-demo/out/compass_hall_v2.mp4` (on the edit Mac) (Act 1) | ✅ have it. Crop or fix the subtitle. | Claude |
| Glasses Three.js scene and captions (Act 2) | to build now, no footage needed | Claude |
| End card (Act 4) | to build now | Claude |
| Camera B: walker footage, 4 takes + iPhone lens close-up | **to shoot today** | team |
| Phone screen recordings, chair and stairs (iOS screen recording) | **to shoot today** | team |
| «Τι βλέπω;» answer (QuickTime over USB) + thumb close-up on camera B | **to shoot today** | team |
| Final edit, sync, mix and render | after the footage arrives | Claude |

## Shot list for today (in the EKPA hall)
Phone settings: **Live** mode, **Camera** view, **Greek**, voice callouts on, quiet filter on, head tracking **off**, "Widen L/R stereo" **on**, backend running, Do Not Disturb on, Auto-Lock off.

1. **Lens close-up:** a static macro shot of the iPhone's LiDAR lens in the chest mount, about 3 s. It needs to fill the frame for the match cut.
2. **Wall → chair:** one continuous take. Start alongside a wall for 3 to 4 s, then the chair in the path, then step around it.
3. **Stairs down:** approach, the callout plays, stop at the edge. The spotter stays one step away.
4. **«Τι βλέπω;»:** face something specific (a poster, a door, a person). Record the screen with QuickTime over USB, and film the thumb tap on camera B.
5. **Establishing shot:** the walker putting on the blindfold and the chest mount, 3 s.

Clap in front of both cameras at the start of every take. Do 3 takes of each and keep them short.

## Fallback cuts
- **60 s cut:** Act 1 → 10 s, Act 2 → 12 s (frame, sensor, speakers only), Act 3 → 32 s (drop the quiet beat and shorten AI to 9 s), Act 4 → 6 s.
- **If the real footage fails:** Act 3 uses `echo-demo/out/compass_room.mp4` (a real room with chair and stairs radar) plus a screen capture of «Τι βλέπω;».

## Time budget (deadline Sun 13:30)
- **Today:** shoot (about 1.5 h). In parallel, Claude builds Act 2 and Act 4 (about 3 h).
- **Tonight:** edit Act 3, mix and render.
- **Sunday morning:** your review notes, then the final render, the 4K export, and the submission copy.
