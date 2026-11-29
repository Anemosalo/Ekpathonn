// The pitch cut. Acts 1 and 2 together are exactly 23.0 s (ACTS12 below).
// The 55-second cut. All source times are in seconds of the source file.
// Frame maths happens here once, so every scene agrees on where it starts.

export const FPS = 60;
export const sec = (s: number) => Math.round(s * FPS);

// Act 1: the hall render (hall.mp4, 30 fps, with its own beeps).
// Starts on the head-height branch; ends on the red stairs on black.
export const HALL = { srcIn: 6.6, dur: 7.73, xfadeOut: 0.33, fps: 30, frames: 430 };

// Act 2 (the exploded glasses) is rendered live from the 3D scene: see scenes/Act2.tsx.
export const ACT2_DUR = 17.6;

// audioIn: the old end card's pulse peaks at 85.45, i.e. 0.45 s into this card.
export const END = { dur: 3.6, audioIn: 85.0, pulseAt: 0.45 };

const hallDur = sec(HALL.dur);
const act2From = hallDur - sec(HALL.xfadeOut);
const act2Dur = sec(ACT2_DUR);

export const LAYOUT = {
  hall: { from: 0, dur: hallDur },
  act2: { from: act2From, dur: act2Dur },
  fieldFrom: act2From + act2Dur,
};

// Acts 1 + 2 on their own: the clip that gets merged with the team's new Act 3.
export const ACTS12_DUR = act2From + act2Dur;

// Act 3: the team's wide try-out film (../compass-tryout-wide.mp4, linked into public/ as act3.mp4 by
// `npm run media`). When the final Act 3 replaces that file, set its length here and render Full.
export const ACT3 = { src: "act3.mp4", dur: 42.2667 } as const;
export const FULL_DUR = ACTS12_DUR + sec(ACT3.dur);
