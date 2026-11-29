# Pitch deck

| File | What |
|---|---|
| `Compass Pitch.pptx` | The deck. Edit this one. |
| `Compass Pitch preview.pdf` | A PDF of the deck for a quick look. It can fall behind the `.pptx`. |
| [`TALKING_POINTS.md`](TALKING_POINTS.md) | What we say out loud for each slide: everything that was taken off the slides to keep one message per slide. |
| [`ACCESSIBILITY.md`](ACCESSIBILITY.md) | **Read before presenting.** How to make the pitch accessible: live subtitles, a QR code to a live transcript, alt text and more. |
| [`LIVE.md`](LIVE.md) | The page the live-captions QR code opens. On the day, paste the live transcription link into it. Don't move or rename it. |
| [`TRANSCRIPT.md`](TRANSCRIPT.md) | The spoken script (linked from `LIVE.md`, no QR code of its own) in Greek and English, with what each slide shows. Keep it in step with the speaker notes. Don't move or rename it. |
| [`live/`](live/README.md) | Our live captions: `speaker.html` listens in Chrome, `index.html` shows the text on phones. `LIVE.md` links to it. How to run it on the day is in `live/README.md`. |

9 slides, all in the Compass brand: 1 title, 2 problem, 3 solution, 4 demo (a link to the demo film on YouTube, and how Compass is built today and next), 5 what exists today, 6 market and business model, 7 plan, 8 team, 9 thanks. The speaker notes hold the 3-minute spoken script for each slide, with the seconds for each, and the backup answers for jury questions. Slide 8 has the four team members' photos, roles (drafts from the git history, to be edited) and LinkedIn QR codes.

## Editing as a team

A `.pptx` can't be merged, so two people editing it at once means one of them loses their work.

1. Say in the team chat that you're editing the deck.
2. Pull, open `Compass Pitch.pptx` in PowerPoint, make your change and save.
3. Commit and push straight away, then say you're done.

On GitHub you can also download the file, edit it and upload it with **Add file → Upload files** to the same path.

## Design

The deck follows the Compass look from `video/GLASSES_BRIEF.md` and `video/STORYBOARD.md`, so the slides and the film feel like one thing. Our slide is 1440 × 810 pt.

| | Rule |
|---|---|
| **Logo** | `brand/compass-logo.svg` (mark + wordmark) and `brand/compass-mark.svg`. Redrawn from the film's end card, since there was no logo file. Large on the title and thanks slides, small in the footer of every other slide. `brand/make_logo.py` redraws it. |
| **Backgrounds** | Three, in turn from slide to slide: ink `#050607` (the film's), deep blue `#0C1A2E` (from the logo's blue) and graphite `#15191F`. Slides 1, 4, 6 and 9 are ink, 2 and 7 blue, 3, 5 and 8 graphite. The slides with the glasses renders sit on ink, because the renders were made on that colour. No event template, no sponsor logos. |
| **Hazard colours** | Only for a hazard type, always next to a word: drop `#FF3C32`, object `#FFA028`, wall `#5A96FF`. |
| **Accent** | Mint `#3EE6A8`, only to point out the one or two things that matter on a slide: the 98%, the Compass row on slide 5, the 94, the €349 price and the profit on slide 6, the tester's words on slide 7, the stage we're in now, the sensor markers. Never for a hazard. |
| **Neutrals** | White, plus surfaces and hairlines made from the slide's own background mixed with white (5%, 9%, 17%, 30%), so they sit right on all three backgrounds. |
| **Tables** | A header row with a light fill, alternate rows lightly banded, thin rules between rows, no vertical lines. Drawn ✓ and ✗ marks instead of words (the words stay in the cells, hidden, for screen readers). The Compass row is tinted with the accent. In the price column, a bar as long as the price is high (€9.999 is the full width). |
| **Text colours** | Titles and body `#FFFFFF`. Secondary text, labels and footnotes are the slide's background mixed with white (78%, 62%, 56%), so they take the background's hue instead of a flat grey. All at least 4.5:1. |
| **Font** | **Geologica**, Bold for titles and numbers, Regular for text. It is embedded in the `.pptx`. To type new text in it, install it from [Google Fonts](https://fonts.google.com/specimen/Geologica). The logo's wordmark is Inter, as in the film, drawn as outlines. |
| **Sizes** | Titles 44 pt. Key sentence 24 pt. Body 20–24 pt. Labels 16–18 pt. Footnotes 13 pt. Big numbers 44–88 pt. |
| **Layout** | Safety margins: 96 pt left and right, about 52 pt at the top and 40 pt at the bottom. Nothing goes outside them. Title and key sentence at the top, the content in between, and a footer with the small logo, the sources and the slide number. |
| **QR codes** | Slides 1 and 9: one live-captions QR code (`LIVE.md`) in the bottom-right corner, on the safety margins. Slides 2–8: a small live-captions QR code in the top-right corner. The code has its link written under it and alt text. Dark modules on a white square, so every phone camera reads it. The codes point to `main`, so they work once this branch is merged. |
| **Titles** | Every slide's title is in the real title placeholder, so screen readers and **Check Accessibility** find it. |
| **Grouping** | Group by spacing first, then a hairline. A box only where it means something (the tester's words on slide 7, the sound tiles). Spacing steps of 8, 16, 24, 32, 48 and 64 pt, with more space above a heading than below it. |
| **Banned** | Following the [Impeccable](https://github.com/pbakaus/impeccable) design rules: small labels above headings ("eyebrows"), a big number with a small label and an accent inside a card, rows of equal cards as structure, Unicode symbols standing in for drawn icons, decorative "pills", a bar down one side of a box, gradient text, particles or glow. |

Images are in `art/`: `problem-scene.svg` (slide 2) and two crops of the glasses stills from `video/glasses/stills/` (slides 1, 3 and 9). Every image has alt text.

Slide 4 links to the demo film on YouTube (unlisted): https://youtu.be/9-lQfwebTiE. The 16:9 frame shows a still from the film with a play button, and clicking the frame, the button or the link line under it opens the video in the browser. The embedded video didn't play, so the film is no longer inside the deck. Have the YouTube tab ready before the pitch, in case the venue's network is slow.

On slide 8, each column has a photo, the name, a role and a LinkedIn QR code with the LinkedIn name. The roles are drafts from what each of us committed, so edit them freely. Where we study is left out on purpose. To swap a photo, right-click it → **Change Picture**; a photo frame is 4 × 4.33 in. A QR code must be the person's own LinkedIn code: scan it with a phone after any change.

The sizes are below the 24 pt / 36 pt in `ACCESSIBILITY.md` (on a standard-size slide they work out to about 16 pt body and 29 pt titles), because the deck looked empty at those sizes. Live subtitles, alt text and the shared copy of the deck from that checklist still apply.

## Rules for the content

- The glasses are a design. Keep the "ΣΧΕΔΙΟ" tag on any slide that shows a render.
- Prices and costs for Compass are estimates. Keep the footnotes that say so.
- The pitch is 3 minutes: one message per slide.
