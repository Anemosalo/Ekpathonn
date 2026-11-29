# Live captions

Our own live captions for the pitch. One teammate's laptop listens in Chrome and turns the speech into Greek text. The audience reads it on their phones, on the page the QR code opens (through `slides/LIVE.md`).

| File | What |
|---|---|
| `speaker.html` | The page the teammate opens: start/stop, language, connection status, a field to type a line by hand, and a preview of what the phones show. |
| `index.html` | The page the phones open: large text, bigger/smaller letters, dark or light, a link to the written script. Screen readers announce each new line. |
| `relay.js` | Sends the text from the speaker page to the phones through three free public MQTT brokers (HiveMQ, EMQX, Mosquitto). If one is down, the others carry it. A phone that opens the page late gets the latest text at once. |

The links, once GitHub Pages is on (see below):

- Phones: https://anemosalo.github.io/Ekpathonn/slides/live/
- Speaker: https://anemosalo.github.io/Ekpathonn/slides/live/speaker.html

## On the day

1. **Use Chrome** on the laptop that listens. Safari and Firefox can't do speech recognition, and Edge has had trouble with Greek. It needs internet: Chrome sends the audio to Google's speech service.
2. Open the speaker page and press **Ξεκίνα**. Allow the microphone the first time.
3. Open the phone page on a phone using **mobile data**, and check that what you say appears.
4. Just before the pitch, press **Νέα ομιλία** so the phones start clean, then **Ξεκίνα**.
5. Press **Σταμάτα** after the questions.

If the recognition fails, type into the field on the speaker page and press Enter: the line goes to the phones. The phone page also links to `TRANSCRIPT.md`.

## Test before the day

- **The microphone.** The laptop must hear every speaker clearly. A laptop's own microphone at the back of the room won't. Use a clip-on microphone or a headset into the laptop, or put the laptop near the speaker. Try it in the room if you can.
- **Listening and presenting on the same laptop.** If the same laptop shows the slides, test that the captions keep coming while PowerPoint is full screen. If they stop, run the speaker page on a second laptop.
- **Four speakers.** Pass the microphone, or check that it picks everyone up.

## Turn on GitHub Pages (once, by the repo owner)

Settings → Pages → Build and deployment → Source: **Deploy from a branch** → Branch: **main**, folder **/ (root)** → Save. The pages are live a minute or two after that, and after every push to `main`.

## Good to know

- Anyone who reads `relay.js` could post to the same topic. The phone page only shows text as text, so the worst case is wrong captions on the phones, never code running on them. To start fresh, change `TOPIC` in `relay.js`.
- The brokers are free public test servers with no guarantee. That's why there are three of them.
- The phone page asks the phone to keep its screen on while it's open, where the phone allows it.
