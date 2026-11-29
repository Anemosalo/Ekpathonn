# Compass

**Blind and low-vision people *hear* what is in front of them and where it is.**

> Don't tell the user where the danger is. Let them *hear* it.

ΕΚΠΑthon 2026 · 27–29 November 2026 · ΕΚΠΑ · Full product spec: [SPEC.md](SPEC.md)

---

## In one minute

| | |
|---|---|
| **Problem** | The white cane finds the ground about 1 m ahead but never reaches chest or head height: 98% of blind people in a 307-person survey had hit their head. Even experienced cane users miss up to 1 in 4 drop-offs. Devices that help cost €5,000–10,000 and weigh about 1 kg. |
| **Solution** | Each hazard that matters plays as a short sound from its direction: a falling tone for a drop, a low hum for a wall or an object. Compass stays silent when nothing matters. Ask *"τι είναι αυτό;"* and an AI describes the scene in Greek. |
| **Two versions** | **Compass Lite:** the app on an iPhone Pro, using its LiDAR. Free, and our demo. **Compass Glasses (main product):** light glasses with two small depth sensors, a camera for the AI and open-ear speakers. The iPhone stays in the pocket and does the processing. |
| **Who pays** | ESG sponsors, universities, ΚΕΑΤ and employers carry most of the cost; sponsored users pay little or nothing. |
| **Status** | Compass Lite prototype on iPhone (this repo). Compass Glasses are a design, not built yet. |

Compass works **alongside the white cane**. It does not replace it.

---

## How it works

| Signal | Meaning |
|---|---|
| **Sound** = type | Falling tone → **drop** (stairs down, curb, hole), takes priority · low hum → **wall or object** (they share one sound for now; the "Tapping sound" style plays them as soft taps) |
| **Direction** = angle | The sound comes from the hazard's direction |
| **Closeness** = distance | The closer you get, the louder, brighter and faster it gets: drops repeat faster, and the hum swells faster and turns into quick taps within about 0.7 m, like a car's parking sensor |

- **Silent by default.** Only what is in your path and getting closer, what is new, and drops. One hazard sound at a time, the most urgent: a drop wins, unless an object is less than 1 m away in your path and the drop is off to the side. Spoken warnings for steps and stairs play on top. Walls you walk past stay silent.
- **On request.** A quick scan of everything around, mute, and **Ask Compass**: hold the button, ask out loud (*"Υπάρχει κάτι μπροστά μου;"*, *"Πού είναι η πόρτα;"*), let go, and the AI answers from the camera and the LiDAR. A quick tap still gives *"τι είναι αυτό;"*. The mic only listens while the button is held, so other people talking can't trigger it, and follow-up questions work for about 2 minutes. The AI says *what* is there and *where* (side and rough distance). It never says a path is safe and never gives a route. On Compass Glasses the same button sits on top of the right arm.
- **Ears open.** Open-ear audio, so the user still hears traffic and voices.
- **Offline safety.** Hazard sounds work without a connection. Only the AI needs one, and it can never silence stairs or a deep drop.

---

## The two versions

```
   ┌──────────── Compass Glasses ────────────┐        ┌──── Compass Lite ────┐
   │ 2 small depth sensors:                  │        │ iPhone Pro LiDAR     │
   │   chest & head height · down for steps  │        │ (phone on the body)  │
   │ camera, only when you ask the AI        │        └──────────┬───────────┘
   │ open-ear speakers in the arms           │                   │
   └───────────────────┬─────────────────────┘                   │
                       │ Bluetooth                               │
                ┌──────▼─────────────────────────────────────────▼──────┐
                │ Compass app on the iPhone: same code for both          │
                │ depth → hazards → what to play → 3D sound → AI on ask  │
                └──────────────────────────┬────────────────────────────┘
                                           │ only when online
                                ┌──────────▼──────────┐
                                │ Compass backend     │  vision AI
                                └─────────────────────┘
```

| Part | Compass Lite (this repo) | Compass Glasses |
|---|---|---|
| Depth | iPhone LiDAR (ARKit `sceneDepth`) | 2 small multizone time-of-flight sensors (e.g. ST VL53L8CX) |
| Camera | iPhone camera | One small camera, used only when the user asks the AI |
| Audio | Earbuds / AirPods in Transparency mode, 3D audio | Open-ear speakers in the arms |
| Head tracking | AirPods motion | Motion sensor in the glasses |
| Processing | iPhone | The iPhone in the pocket |

Lite and Glasses share the same code. Only the source of depth changes.

**Why two small sensors and not one depth camera:** they're lighter, cheaper and use less battery, and they don't film. The trade-off is less detail, so very thin objects can be missed.

---

## Market and competitors

**Market:** 94 blind and low-vision students at ΕΚΠΑ → ~25,000 people in Greece → 43.3 million blind people worldwide.

- **Cheap camera glasses** (Ray-Ban Meta with Be My Eyes, ~€400–500) describe things only when you ask. They don't warn you or find drops.
- **Devices that do warn** (NOA vest ~€4,990, .lumen €9,999) weigh about 1 kg.
- **TAMI** (radar glasses) vibrates for upper-body obstacles; no drops, no AI.
- **iPhone apps** (Apple Magnifier, EchoScape, Lidar Eyes) don't have Greek or a sound for each type of hazard.

**Our gap:** no glasses under €1,000 warn you on their own with a sound that says what and where, including drops, plus AI in Greek.

---

## Business model *(prices are estimates)*

| Who | What | Price |
|---|---|---|
| Everyone with an iPhone Pro | Compass Lite | Free |
| Users | AI Plus subscription | ~€4.99/month (a year included with the glasses) |
| Individuals | Compass Glasses | ~€349, cheaper than Ray-Ban Meta |
| ESG sponsors | Glasses for groups of users | The user pays little or nothing |
| Universities and ΚΕΑΤ | Packs of glasses | Under the €30,000 direct-award limit. ΕΚΠΑ first |
| Employers | Glasses for blind employees | Supported by ΔΥΠΑ workplace grants |

**Why:** users can't pay much, and products that relied only on the user have shut down. So institutions and sponsors carry most of the cost.

---

## Plan

| When | What |
|---|---|
| **Now** | Compass Lite prototype on iPhone, and the sound language |
| **Months 1–6** | Tests with 20–30 blind users through ΕΚΠΑ, ΚΕΑΤ and Φάρος Τυφλών; a few hand-built glasses |
| **Months 6–12** | 50–100 glasses, CE marking (medical device, Class I), first paying institutions and sponsors |
| **Months 12–18** | Scale our glasses, or bring the app to Apple/Google glasses if they add depth sensors |

**First step:** a pilot with the ΕΚΠΑ Accessibility Unit.

---

## What's in this repository

| Path | What |
|---|---|
| [`SPEC.md`](SPEC.md) | Product spec |
| [`ios/`](ios/) | Compass Lite: the iOS app (Swift, ARKit, AVAudioEngine), Xcode project in `ios/Compass.xcodeproj` |
| [`backend/`](backend/) | Python FastAPI vision server (Gemini): scene context, hazard checks, spoken descriptions |
| [`glasses-demo/`](glasses-demo/) | Stage prototype of Compass Glasses: a webcam on glasses and a laptop. A depth AI from one camera, 9 slices, beeps from the obstacle's direction (Windows setup included) |
| [`prototype/sound-lab.html`](prototype/sound-lab.html) | **Sound Lab**: open it in a browser with earbuds to hear the sound language in 3D, take an eyes-closed test, tune the sounds and export them to Swift |
| [`docs/`](docs/) | Diagrams |
| [`video/`](video/) | The pitch demo film and the narrated try-out video with Νίκος Αποστολίδης |

### iOS app: main modules (`ios/Compass/`)

| File | Role |
|---|---|
| `CompassEngine.swift` | Main loop: ARKit session → hazards → audio |
| `DepthSlicer.swift` | Splits each LiDAR depth map into vertical slices: nearest obstacle, drop or step per slice |
| `GroundAnalyzer.swift` | Slope-aware detection of steps, curbs and drops, so sloped streets don't trigger false alarms |
| `HazardMapper.swift` | Merges slices into real surfaces (one wall = one sound) |
| `AttentionFilter.swift` | Silent by default: walking path, time to contact, new or approaching objects |
| `ObstacleMemory.swift` | Remembers obstacles after they leave the field of view |
| `SpatialAudio.swift` · `VoiceSynth.swift` · `SoundConfig.swift` | 3D audio and the synthesised hazard sounds (`SoundConfig` is generated by the Sound Lab) |
| `HeadTracker.swift` | Head rotation from AirPods, so sounds stay fixed in the world |
| `ContextAdvisor.swift` · `SceneContext.swift` | Sends small frames and a LiDAR summary to the backend, and caches the AI's sound policy |
| `HazardVerifier.swift` | The AI can downgrade a false step, but never stairs or deep drops |
| `CalloutPlanner.swift` · `VoiceCalloutPlayer.swift` · `Audio/` | Short recorded step and stair callouts (Greek and English) and on-request "τι είναι αυτό;" answers |
| `TalkButton.swift` · `VoiceQuestionRecorder.swift` | Ask Compass: hold to talk, release to send (VoiceOver: double-tap, or the two-finger magic tap anywhere), and the one audio-session setup shared by sounds and mic |
| `ContentView.swift` · `CameraOverlayView.swift` | UI, live camera view and radar view for demos |

### Backend endpoints (`backend/server.py`)

| Endpoint | What it does |
|---|---|
| `GET /health` | Status, model and whether an API key is set |
| `POST /context` | Camera frame + LiDAR hazards → sound policy |
| `POST /verify` | Checks one step / curb / drop candidate on the frame |
| `POST /describe` | "τι είναι αυτό;" → 1–2 spoken sentences (Greek or English) |
| `POST /ask` | Push-to-talk: the recorded question (WAV) + one frame + LiDAR + the last turns → what it heard and a 1–2 sentence answer. `gemini-3.5-flash` (hears Greek far better than flash-lite), falling back to flash-lite on a rate limit |
| `GET /recent` | Recent requests, for debugging during the demo |

---

## Run it

### Sound Lab (any laptop)
Open `prototype/sound-lab.html` in Chrome or Safari and put on earbuds.

### Backend
Needs Python 3.11–3.13, [uv](https://docs.astral.sh/uv/) and a Gemini API key from [Google AI Studio](https://aistudio.google.com/).

```bash
cd backend
cp .env.example .env          # paste your GEMINI_API_KEY (never commit .env)
uv sync
uv run uvicorn server:app --host 0.0.0.0 --port 8787
```
Check it at `http://<your-mac-ip>:8787/health`. The phone and the laptop must be on the same Wi-Fi.

### iOS app (Compass Lite)
Needs a Mac with Xcode, an iPhone with LiDAR (12 Pro or a newer Pro), and AirPods or earbuds.

1. Open `ios/Compass.xcodeproj` in Xcode.
2. *Signing & Capabilities*: choose your team (a free Apple ID works for your own device).
3. Plug in the iPhone, select it, and press **Run**.
4. In the app, set the backend address to your laptop's IP. Without it, the app still works offline using LiDAR only.

---

## Known limits

- Depth sensing reaches a few metres. Glass, mirrors, very dark surfaces and strong sunlight make it harder.
- The AI features need internet. The core safety features work without it.
- Not yet tested with blind users. That's the first milestone.
- It is an **extra layer on top of the white cane**, not a replacement for it.

---

We used [Claude Code](https://claude.com/claude-code) for the code implementation.
