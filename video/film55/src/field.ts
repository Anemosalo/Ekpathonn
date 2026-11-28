// Act 3: Nikos tests Compass Lite. Every time below is a time in compass_film.mp4,
// where the approved Act 3 cut starts at 38.00 s. Clip edges stay at least 0.15 s
// clear of that film's segment cuts (45.45, 48.05, 53.73, 56.45, 66.12, 71.02, 76.62,
// 82.22), which dip to black over 9 frames on each side. Subtitles and timings come from
// ../act3/edl.py (mapped: film = 38.00 + segment start + source - segment in).
//
// The dial shows WHAT HE REPORTS, not a map: an arc appears only when he names a
// direction (or, for the turn, says he turned away from it), and the label appears
// once the team confirms the call on camera. The cat gets a label but no arc: he
// says it's picked up, not where it is.
import { FPS, sec } from "./timeline";
import type { HazardType } from "./theme";

export type Sub = {
  t0: number;
  t1: number;
  who: "Nikos" | "Team";
  el: string;
  en: string;
};

export type Marker = {
  type: HazardType;
  label: string; // the word confirmed on camera (wall, ledge, cat) or "Correct"
  where?: string; // his own words for the direction (shown in quotes)
  note?: string; // our plain description when he didn't name it (no quotes)
  bearing: number; // degrees, 0 = ahead, + = right
  placed: number; // he names the direction -> arc lands
  typed: number; // team names what it is -> type label shows
  move?: { to: number; t0: number; t1: number }; // he turns, the hazard swings round
  noteAt?: number; // when the note shows (default: placed)
  noArc?: boolean; // he names the thing but not its direction
};

export type Clip = {
  id: string;
  in: number;
  out: number;
  hold?: number; // seconds to hold the last frame after `out` (no sound)
  sound?: { type: HazardType; t0: number; t1: number }; // re-created hazard sound window
  heard?: number; // he says he hears something (before he places it)
  marker?: Marker;
  subs: Sub[];
};

export const CLIPS: Clip[] = [
  {
    id: "wall",
    in: 56.6,
    out: 65.95,
    sound: { type: "wall", t0: 56.45, t1: 66.17 },
    heard: 56.7,
    marker: {
      type: "wall",
      label: "Wall",
      where: "centre and right",
      bearing: 28,
      placed: 60.5,
      typed: 63.6,
    },
    subs: [
      { t0: 56.65, t1: 58.0, who: "Nikos", el: "Τώρα άκουσα έναν ήχο.", en: "I just heard a sound." },
      { t0: 58.0, t1: 60.05, who: "Team", el: "Τι ακούτε;", en: "What do you hear?" },
      { t0: 60.35, t1: 61.65, who: "Nikos", el: "Κέντρο και δεξιά.", en: "Centre and right." },
      { t0: 61.65, t1: 66.12, who: "Team", el: "Κέντρο και δεξιά, σωστά. Βρίσκεται ένας τοίχος.", en: "Centre and right, correct. There's a wall." },
    ],
  },
  {
    id: "turn",
    in: 66.27,
    out: 70.86,
    sound: { type: "wall", t0: 66.12, t1: 68.32 },
    marker: {
      type: "wall",
      label: "Wall",
      note: "now on his right",
      noteAt: 68.2,
      bearing: 28,
      placed: 66.0,
      typed: 66.0,
      move: { to: 95, t0: 66.45, t1: 68.2 },
    },
    subs: [
      { t0: 66.32, t1: 68.18, who: "Nikos", el: "Έστρεψα για να αποφύγω τον τοίχο.", en: "I turned to avoid the wall." },
      { t0: 68.18, t1: 69.54, who: "Team", el: "Τον ακούσατε τον τοίχο, άρα;", en: "So you heard the wall?" },
      { t0: 69.54, t1: 71.02, who: "Team", el: "Τέλεια, τέλεια.", en: "Perfect, perfect." },
    ],
  },
  {
    id: "ledge",
    in: 77.25,
    out: 82.05,
    sound: { type: "wall", t0: 76.62, t1: 79.82 },
    heard: 77.4,
    marker: {
      type: "wall",
      label: "Ledge",
      where: "to my left",
      bearing: -55,
      placed: 78.3,
      typed: 81.3,
    },
    subs: [
      { t0: 77.4, t1: 78.86, who: "Nikos", el: "Είναι κάπου στα αριστερά μου.", en: "It's somewhere to my left." },
      { t0: 78.86, t1: 82.22, who: "Team", el: "Ακριβώς, στα αριστερά σας υπάρχει ένα πεζούλι.", en: "Exactly, there's a ledge on your left." },
    ],
  },
  {
    id: "obstacle",
    in: 48.22,
    out: 52.56,
    sound: { type: "object", t0: 48.05, t1: 53.4 },
    marker: {
      type: "object",
      label: "Correct", // the team confirms the direction; nobody names the thing
      where: "centre, a bit to my left",
      bearing: -12,
      placed: 49.75,
      typed: 51.5,
    },
    subs: [
      { t0: 48.1, t1: 49.4, who: "Team", el: "Άμα πάτε προς…", en: "If you head towards…" },
      { t0: 49.4, t1: 50.1, who: "Nikos", el: "Κέντρο και λίγο αριστερά μου.", en: "Centre, a bit to my left." },
      { t0: 50.1, t1: 52.2, who: "Team", el: "Κέντρο και λίγο αριστερά, σωστά.", en: "Centre, a bit left. Correct." },
    ],
  },
  {
    id: "cat",
    in: 54.0,
    out: 56.3,
    sound: { type: "object", t0: 53.73, t1: 56.63 },
    marker: {
      type: "object",
      label: "Cat",
      noArc: true,
      bearing: 0,
      placed: 55.4,
      typed: 55.4,
    },
    subs: [
      { t0: 55.33, t1: 56.45, who: "Nikos", el: "Πιάνει και τη γάτα, παιδιά!", en: "It picks up the cat too, guys!" },
    ],
  },
  {
    id: "proof",
    in: 82.4,
    out: 84.35, // the old film fades to black from 84.40
    hold: 0.45,
    subs: [
      { t0: 82.56, t1: 84.9, who: "Nikos", el: "Proof of concept, φίλε. Μια χαρά είναι.", en: "Proof of concept, my friend. It's great." },
    ],
  },
];

// Frame layout of the clips inside Act 3 (Act 3 frame 0 = first clip's first frame).
export const CLIP_FRAMES = (() => {
  let from = 0;
  return CLIPS.map((c) => {
    const dur = sec(c.out - c.in + (c.hold ?? 0));
    const r = { from, dur };
    from += dur;
    return r;
  });
})();

export const FIELD_DUR = CLIP_FRAMES.reduce((a, c) => a + c.dur, 0);

// The last stretch of Act 3 where the dial flies to the centre and becomes the logo.
export const EXIT = sec(0.6);

// Which clip is on screen at an Act 3 frame, and the source time there.
export const locate = (frame: number) => {
  let i = CLIP_FRAMES.findIndex((c) => frame < c.from + c.dur);
  if (i === -1) i = CLIPS.length - 1;
  const clip = CLIPS[i];
  const t = clip.in + (frame - CLIP_FRAMES[i].from) / FPS;
  return { i, clip, t, from: CLIP_FRAMES[i].from };
};

