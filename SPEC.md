# Compass: product spec

ΕΚΠΑthon 2026 · Innovation in Accessibility Technologies

## What it is

Compass lets blind and low-vision people **hear what is in front of them and where it is**. Each hazard that matters plays as a short sound from its direction, and Compass stays silent when nothing matters. When the user asks "τι είναι αυτό;", an AI describes the scene in Greek.

Compass is one iPhone app with two versions:

- **Compass Lite:** the app on an iPhone Pro, using its LiDAR. It is free, it's the demo, and it's how people first try Compass.
- **Compass Glasses (main product):** light glasses with sensors and speakers. The iPhone stays in the pocket and does the processing.

Compass works alongside the white cane. It does not replace it.

## The problem

- The cane finds the ground about 1 m ahead, but never reaches chest or head height. In a 307-person survey, 98% of blind people had hit their head on an obstacle.
- Even experienced cane users miss up to 1 in 4 drop-offs (steps, curbs).
- Greece has 8 orientation & mobility instructors for ~25,000 blind and low-vision people.
- Devices that help cost €5,000–10,000 and weigh about 1 kg, while the blindness allowance is €391–753 a month and ΕΟΠΥΥ pays nothing for them.

## Users

- **Main users:** blind and low-vision people who use a white cane and an iPhone.
- **First group:** the 94 blind and low-vision students at ΕΚΠΑ.
- **Payers:** universities, ΚΕΑΤ and O&M centres, employers, and companies through ESG sponsorship.

## How it works

**Two sounds**
- **Drop** (stairs down, curb, hole): a falling tone that repeats. It takes priority over other sounds.
- **Wall or object:** a low hum. Walls and objects share this sound for now; the app's "Tapping sound" style plays them as soft taps instead.

**Rules**
- The sound comes from the hazard's direction.
- The closer you get, the louder, brighter and faster it gets: drops repeat faster, and the hum swells faster and turns into quick taps within about 0.7 m.
- **Silent by default:** only what is in your path and getting closer, what is new, and drops. One hazard sound at a time, the most urgent: a drop wins, unless an object is less than 1 m away in your path and the drop is off to the side. Spoken warnings for steps and stairs play on top.
- **On request:** a quick scan of everything around, mute, and **Ask Compass**: hold a button, ask out loud ("Πού είναι η σκάλα;"), let go, and the AI answers. A quick tap gives "τι είναι αυτό;". The mic listens only while the button is held. On the glasses the button sits on top of the right arm. The AI says what is there and where (side, rough distance); it never says a path is safe and never gives a route.
- Open-ear audio, so the user still hears traffic and voices.
- Hazard sounds work offline. Only the AI needs a connection.

## Recommended tech

**Compass Glasses**
| Part | Recommendation |
|---|---|
| Depth | 2 small multizone time-of-flight sensors (e.g. ST VL53L8CX): one for chest and head height, one looking down for steps and curbs |
| Camera | One small camera, used only when the user asks the AI |
| Audio | Open-ear speakers in the arms |
| Other | Motion sensor, a Bluetooth board, and the battery in the arms so the weight isn't on the nose |
| Target | About 50 g, all-day use with the sensors sleeping when you stop |

**Software**
- The iPhone app does everything: detects hazards, decides what to play, plays 3D sound, and calls the AI.
- Lite and Glasses share the same code. Only the source of depth changes (iPhone LiDAR vs the glasses' sensors).
- The AI uses a vision model with data processed in the EU.

**Why two small sensors and not one depth camera:** they're lighter, cheaper and use less battery, and they don't film. The trade-off is less detail, so very thin objects can be missed.

## Market and competitors

- **Market:** 94 ΕΚΠΑ students → ~25,000 in Greece → 43.3 million blind people worldwide.
- **Cheap camera glasses** (Ray-Ban Meta with Be My Eyes, ~€400–500) describe things only when you ask. They don't warn you or find drops.
- **Devices that do warn** (NOA vest ~€4,990, .lumen €9,999) weigh about 1 kg.
- **TAMI** (radar glasses) vibrates for upper-body obstacles; no drops, no AI.
- **iPhone apps** (Apple Magnifier, EchoScape, Lidar Eyes) don't have Greek or a sound for each type of hazard.
- **Our gap:** no glasses under €1,000 warn you on their own with sound that says what and where, including drops, plus AI in Greek.

## Business model *(prices are estimates)*

- **Compass Lite:** free.
- **AI Plus:** about €4.99 a month (included for a year with the glasses).
- **Compass Glasses:** about €349, cheaper than Ray-Ban Meta.
- **Sponsors (ESG):** companies fund glasses for groups of users, who pay little or nothing.
- **Universities and ΚΕΑΤ:** packs of glasses, under the €30,000 direct-award limit. ΕΚΠΑ first.
- **Employers:** glasses for blind employees, supported by ΔΥΠΑ workplace grants.

**Why:** users can't pay much, and products that relied only on the user have shut down. So institutions and sponsors carry most of the cost.

## Plan

| When | What |
|---|---|
| Now | Compass Lite prototype on iPhone, and the sound language |
| Months 1–6 | Tests with 20–30 blind users through ΕΚΠΑ, ΚΕΑΤ and Φάρος Τυφλών; a few hand-built glasses |
| Months 6–12 | 50–100 glasses, CE marking (medical device, Class I), first paying institutions and sponsors |
| Months 12–18 | Scale our glasses, or bring the app to Apple/Google glasses if they add depth sensors |

**First step:** a pilot with the ΕΚΠΑ Accessibility Unit.
