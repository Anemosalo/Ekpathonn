# Compass Glasses

**Smart glasses that let blind and visually impaired people *hear* the space around them.**

> Don't tell the user where the danger is. Let them *hear* it.

ΕΚΠΑthon 2026 · 27–29 November 2026 · ΕΚΠΑ

---

## In one minute

| | |
|---|---|
| **Problem** | Navigation aids for blind people speak instructions ("obstacle ahead, turn left"). That is slow, it keeps interrupting the user, and it doesn't say exactly *where* the hazard is. |
| **Solution** | Glasses with a depth camera find obstacles, stairs and drops in real time. Each hazard plays as **3D spatial sound** from its exact direction. There are no words and no waiting. |
| **Why glasses** | Hands stay free for the white cane. The sensor looks wherever the head looks, at eye level. Open-ear speakers in the arms leave the ears uncovered, so the user still hears traffic and footsteps. |
| **Who pays** | Individual users, **universities**, **ΚΕΑΤ** (Κέντρο Εκπαίδευσης και Αποκατάστασης Τυφλών) and other rehabilitation centres, and **companies through their ESG programmes**. |
| **Status** | Working prototype on an iPhone with LiDAR (it stands in for the glasses sensor). The audio engine, hazard detection and AI backend are in this repo. |

---

## The problem

Spoken warnings make the user listen, work out what was meant and then react. When the hazard is close, that delay matters. White canes miss things above waist height, such as open cupboard doors, signs and branches. Guide dogs are expensive and wait lists are long.

## The idea: peripheral vision through sound

Compass turns the space around the user into sound:

| Signal | Meaning |
|---|---|
| **Direction** = angle | A table 45° front-right *sounds* from 45° front-right |
| **Pitch / texture** = type | Falling tone → **drop** (stairs down, hole, curb) · low hum → **wall** · mid pulses → **object** (table, chair, door) |
| **Pulse rate** = distance | The closer the hazard, the faster the pulses, like a car's parking sensor |

**Quiet by default.** Compass stays silent until something matters: something in the walking path, something approaching, or a drop ahead. A drop always plays. Walls you walk past stay silent. Constant sound would tire the user and cover the real-world sounds they rely on.

**AI on request.** The user asks *"What's in front of me?"* and a vision model answers in a short sentence in **Greek or English**. The spatial sound says *where* something is. The AI says *what* it is.

---

## The product: Compass Glasses

```
   ┌──────────────── Compass Glasses ────────────────┐
   │  depth sensor + camera (front, eye level)       │
   │  open-ear speakers in both arms (ears stay open)│
   │  IMU: head tracking, so sounds stay fixed       │
   │  tap / voice button: "what is this?"            │
   └───────────────────────┬─────────────────────────┘
                           │ Bluetooth / Wi-Fi
                ┌──────────▼──────────┐
                │ Phone in the pocket │  on-device: depth → hazards → 3D audio
                │ (Compass app)       │  online: AI scene check and descriptions
                └──────────┬──────────┘
                           │ only when online, only small frames
                ┌──────────▼──────────┐
                │ Compass backend     │  vision AI (Gemini): verify / describe
                └─────────────────────┘
```

| Part | Today (hackathon prototype) | Glasses product |
|---|---|---|
| Depth | iPhone LiDAR (ARKit `sceneDepth`), phone on a chest mount | Small ToF depth sensor + RGB camera on the frame |
| Audio | Earbuds / AirPods in Transparency mode, HRTF 3D audio | Open-ear speakers in the glasses arms |
| Head tracking | AirPods motion (`CMHeadphoneMotionManager`) | IMU inside the glasses |
| Compute | iPhone | Paired phone (glasses stay light and cheap) |
| AI assistant | Python backend + Gemini | Same backend, hosted |

**Safety first:** Compass works alongside the white cane and does not replace it. Every core function (depth, hazards, sound) runs **offline on the device**. The AI only adds context. It can never silence stairs or a deep drop.

---

## Who we sell to

### 1. Individual users (B2C)
Blind and low-vision people, and their families.
- **Offer:** glasses + app subscription (AI assistant, updates).
- **Value:** independent movement indoors and outdoors, hands free, ears open.
- **Channel:** blindness associations, opticians, and eventually state disability reimbursement (ΕΟΠΥΥ assistive devices).

### 2. Universities
Accessible campuses, and research partners.
- **Offer:** campus licence with a pool of glasses that students and staff borrow, plus campus "maps" (known stairs, doors, entrances).
- **Value:** helps meet accessibility obligations and makes the campus easier to get around for blind students.
- **Research:** a ready platform for HCI, accessibility, audio and computer-vision research and theses. ΕΚΠΑ is our first target.

### 3. ΚΕΑΤ and rehabilitation centres
Κέντρο Εκπαίδευσης και Αποκατάστασης Τυφλών and similar orientation & mobility (O&M) trainers.
- **Offer:** trainer kit: several glasses, the **Sound Lab** training mode, and an instructor dashboard.
- **Value:** trainers teach the sound language in short sessions (people learn new sound cues quickly). Session logs show each learner's progress.
- **Why they matter:** trainers are the trusted path to users. If ΚΕΑΤ recommends Compass, users buy it.

### 4. Companies: ESG / CSR programmes
Banks, telecoms, retail chains and transport operators.
- **Offer:** sponsored devices ("Company X gives 100 glasses to ΚΕΑΤ learners"), or accessible venues where Compass works well in their stores, stations or offices.
- **Value:** measurable **"S" in ESG**. The impact report shows devices given, people trained and independent trips, and it maps to the UN SDGs (SDG 3, SDG 10, SDG 11) and to EU accessibility rules (European Accessibility Act).
- **Why it works:** the company pays, the user gets the device for free or cheaply, and the company gets a real, reportable social-impact story.

| Customer | Who pays | What they buy | Key metric for them |
|---|---|---|---|
| Individual | User / family / reimbursement | Glasses + subscription | Independence, safety |
| University | Accessibility office / research grants | Campus licence + device pool | Accessibility compliance, research output |
| ΚΕΑΤ | Centre budget / sponsors | Trainer kits | Learners trained, training time |
| Company (ESG) | CSR / ESG budget | Sponsored devices + impact report | Reportable social impact |

---

## Why we win

Several iPhone apps already use LiDAR to warn about obstacles, and NOA by biped is a vest with 3D sound. Here is what we combine that no single competitor we found does:

| Compass | Others |
|---|---|
| Each hazard **sounds from its exact direction** | Most apps only say *something is close* |
| The sound tells you the **type** (drop / wall / object) | Distance only, or spoken names |
| **Drops and stairs** are a first-class hazard | Obstacle apps mostly look for things that stick out |
| **Glasses form**: hands free, ears open, sensor at eye level | Phone held in the hand, or a chest vest |
| **Wordless by default**, AI only on request, in Greek | Constant speech, or describe-only tools |
| Sold through **institutions + ESG sponsors** | Mostly individual purchases |

---

## What's in this repository

| Path | What |
|---|---|
| [`ios/`](ios/) | The Compass iOS app (Swift, ARKit, AVAudioEngine). This is the prototype that stands in for the glasses. |
| [`backend/`](backend/) | Python FastAPI vision server (Gemini): scene context, hazard verification, spoken descriptions |
| [`prototype/sound-lab.html`](prototype/sound-lab.html) | **Sound Lab**: open it in a browser with earbuds to hear the sound language in 3D, take an eyes-closed test, tune the sounds and export them to Swift |

### iOS app: main modules (`ios/Compass/`)

| File | Role |
|---|---|
| `CompassEngine.swift` | Main loop: ARKit session → hazards → audio |
| `DepthSlicer.swift` | Splits each LiDAR depth map into vertical slices: nearest obstacle, drop or step per slice |
| `GroundAnalyzer.swift` | Slope-aware detection of steps, curbs and drops, so sloped streets don't trigger false alarms |
| `HazardMapper.swift` | Merges slices into real surfaces (one wall = one sound) |
| `AttentionFilter.swift` | "Quiet by default": walking corridor, time to contact, new or approaching objects |
| `ObstacleMemory.swift` | Remembers obstacles in 3D after they leave the field of view |
| `SpatialAudio.swift` · `VoiceSynth.swift` · `SoundConfig.swift` | HRTF 3D audio and the synthesised hazard sounds (`SoundConfig` is generated by the Sound Lab) |
| `HeadTracker.swift` | Head rotation from AirPods, so sounds stay fixed in the world |
| `ContextAdvisor.swift` · `SceneContext.swift` | Sends small frames + a LiDAR summary to the backend and caches the AI's sound policy |
| `HazardVerifier.swift` | "LiDAR proposes, the AI checks": the AI can downgrade a false step, but never stairs or deep drops |
| `CalloutPlanner.swift` · `VoiceCalloutPlayer.swift` | Short recorded voice callouts and on-demand "What am I looking at?" answers |
| `ContentView.swift` · `CameraOverlayView.swift` | UI, live camera HUD and radar view for demos |

### Backend endpoints (`backend/server.py`)

| Endpoint | What it does |
|---|---|
| `GET /health` | Status, model and whether an API key is set |
| `POST /context` | Camera frame + LiDAR hazards → sound policy (alertness, what to mute or boost) |
| `POST /verify` | Checks one LiDAR step / curb / drop candidate on the frame (real or false alarm) |
| `POST /describe` | "What am I looking at?" → 1–2 spoken sentences (Greek or English) |
| `GET /recent` | Recent requests, for debugging during the demo |

---

## Run it

### Sound Lab (any laptop, 10 seconds)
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

### iOS app
Needs a Mac with Xcode, an iPhone with LiDAR (12 Pro or newer Pro), and AirPods / earbuds.

1. Open `ios/Compass.xcodeproj` in Xcode.
2. *Signing & Capabilities*: choose your team (a free Apple ID works for your own device).
3. Plug in the iPhone, select it, and press **Run**.
4. In the app, set the backend address to your laptop's IP. Without it, the app still works offline using LiDAR only.

---

## Roadmap

| When | Milestone |
|---|---|
| **Hackathon (now)** | iPhone prototype: LiDAR → 3D sound, drop and step detection, AI verify / describe, Sound Lab |
| **+3 months** | Glasses dev kit: clip-on depth sensor + camera on standard frames, open-ear audio, paired with the phone app. Pilot with ΚΕΑΤ trainers. |
| **+6 months** | University pilot (ΕΚΠΑ campus), first ESG sponsor, instructor dashboard and impact report |
| **+12 months** | Integrated glasses, CE marking as an assistive device, reimbursement application |
| **Later** | Side sensors (earbuds with cameras) for near-360° "peripheral vision through sound" |

## Known limits (honest list)

- Depth sensing reaches about 5 m. Glass, mirrors and very dark surfaces are hard to see.
- The AI features need internet. The core safety features work without it.
- There is no clinical validation yet. Pilots with ΚΕΑΤ are the next step.
- It is an **extra layer on top of the white cane**, not a replacement for it.

---
