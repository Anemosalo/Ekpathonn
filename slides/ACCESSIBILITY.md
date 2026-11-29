# Make the pitch accessible to everyone

> **Note from Anemosalo:** I put this note here for the whole team. I'm fairly sure someone at the event said that an accessible presentation earns extra points. That isn't in the written rules we have, so please confirm it with a mentor. It's worth doing either way: accessibility is part of the biggest judging criterion (**Usefulness & Accessibility, 35%**), and our product is an accessibility product. The pitch itself should show we mean it.

The goal: **anyone in the room can follow the pitch**, including deaf and hard-of-hearing people, blind and low-vision people, and people with cognitive, learning or motor disabilities.

---

## 1. Deaf and hard-of-hearing audience: live transcription

- [ ] **Live subtitles on the screen.** In PowerPoint (Microsoft 365) go to **Slide Show → Subtitle Settings**:
  - Set the spoken language to Greek and the subtitle language to Greek or English.
  - Place the subtitles below the slide.
  - Turn on **Always Use Subtitles**.
  - Test it with the venue's microphone, and check that Greek is available on the laptop we present from.
- [ ] **A QR code for live transcription on phones.** Put a QR code on the **title slide** and keep a small copy in a corner of every slide. It should open a live transcript of what we say, which also lets people read in their own language.
  - We built our own: [`slides/live/`](live/README.md). A teammate's Chrome listens and the audience reads along on the page the QR code opens. (The Microsoft Translator app's conversation mode was the first idea, but it doesn't handle Greek reliably.)
  - Test it before the pitch. Write down which service we used and the exact steps here.
- [ ] **A QR code for the written script, as a fallback.** If the live service or the Wi-Fi fails, people can still read what we say. Put the full spoken script (Greek, plus an English version) in `slides/TRANSCRIPT.md`, linked from the live-captions page (`LIVE.md`). There is no separate QR code for it on the slides.
  - The script is the speaker notes. Today only 5 of the 9 slides have them, so fill in the rest.
- [ ] Show a **short link under every QR code** (for example a GitHub URL) for anyone who can't scan.
- [ ] **The demo video already has burned-in subtitles** (Greek, plus an English line), and the sounds are shown on screen as the live map. Keep it that way in any new cut.
- [ ] **When presenting:** face the audience, don't cover your mouth (some people lip-read), speak clearly and not too fast, and use the microphone.
- [ ] Ask the organisers whether a **Greek Sign Language (ΕΝΓ)** interpreter will be in the room. If so, stand where the interpreter stays visible next to you.

## 2. Blind and low-vision audience

- [ ] **Alt text on every picture and diagram.** Slides 2, 3 and 5 already have good descriptions.
  - **Fix slide 5:** one image's alt text is just «ναι».
  - Add alt text to the template slides (1, 4, 8, 9), or mark purely decorative images as decorative.
- [ ] **Describe every visual out loud** as you present it, for example "In this diagram, the cane reaches the floor 1 m ahead, but nothing at chest or head height."
  - For the video, the presenter says one line before it plays about what people will see and hear.
- [ ] Run **Review → Check Accessibility** in PowerPoint and fix every error and warning: missing alt text, reading order, slide titles, and tables without headers.
- [ ] **Large, high-contrast text:** at least 24 pt for body text and 36 pt for titles, with a contrast ratio of at least 4.5:1, which is WCAG AA. No text over busy photos.
- [ ] **Never use colour alone.** Our sound colours (red drop, amber object, blue wall) always need a word next to them.
- [ ] **Share an accessible copy of the deck** (`.pptx` or a tagged PDF) through the QR page, so screen-reader users can follow it on their own device.

## 3. Cognitive and learning disabilities, and everyone else

- [ ] **One message per slide** (already our rule), in plain words and short sentences.
- [ ] No fast or flashing animations. Avoid anything that flashes more than 3 times a second, because of photosensitive epilepsy.
- [ ] Put the slide's key sentence at the top, so people who lose the thread can catch up.
- [ ] Say numbers out loud and keep them few. Explain every abbreviation the first time, such as ΚΕΑΤ, O&M and ESG.

## 4. Motor disabilities

- [ ] Anything we ask the audience to do (scan a QR code, open a link) also has a **typed short link** and doesn't need to be done quickly.
- [ ] Keep the QR codes on screen long enough. Leave them up on the last slide while the jury asks questions.

## 5. Before we present (5-minute check)

- [ ] Live subtitles work on the venue's laptop and microphone, in Greek.
- [ ] The QR code opens the right page on a phone using mobile data, not just the venue Wi-Fi.
- [ ] The PowerPoint Accessibility Checker shows no errors.
- [ ] The video plays with sound, and its subtitles are readable from the back of the room.
- [ ] Mention it in the pitch in one sentence, for example: "Our presentation is accessible too: live subtitles, a QR code for the transcript, and alt text on every image."
