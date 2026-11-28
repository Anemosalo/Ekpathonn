import React from "react";
import {
  AbsoluteFill,
  Audio,
  interpolate,
  Sequence,
  staticFile,
  useVideoConfig,
} from "remotion";
import { FIELD_DUR } from "./field";
import { Act1 } from "./scenes/Act1";
import { Act2 } from "./scenes/Act2";
import { EndCard } from "./scenes/EndCard";
import { FieldTest } from "./scenes/FieldTest";
import { C } from "./theme";
import { ACTS12_DUR, END, LAYOUT } from "./timeline";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Acts 1 and 2 on their own: the 23.0 s clip that gets merged with the team's new Act 3.
export const ACTS12_DURATION = ACTS12_DUR;
export const Acts12: React.FC = () => {
  const L = LAYOUT;
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      {/* ACT 2 underneath: it opens on the point of light Act 1 gathers into */}
      <Sequence name="Exploded glasses" from={L.act2.from} durationInFrames={L.act2.dur}>
        <Act2 />
      </Sequence>
      <Sequence name="Hall walk" from={L.hall.from} durationInFrames={L.hall.dur}>
        <Act1 dur={L.hall.dur} />
      </Sequence>
    </AbsoluteFill>
  );
};

export const FILM_DURATION = LAYOUT.fieldFrom + FIELD_DUR + Math.round(END.dur * 60);

export const Film: React.FC = () => {
  const { fps } = useVideoConfig();
  const L = LAYOUT;
  const endFrom = L.fieldFrom + FIELD_DUR;

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      {/* ACTS 1 and 2: the hall walk, then the exploded glasses */}
      <Acts12 />

      {/* ACT 3: Nikos tests Compass Lite */}
      <Sequence name="Real test · Nikos" from={L.fieldFrom} durationInFrames={FIELD_DUR}>
        <FieldTest />
      </Sequence>

      {/* ACT 4: the dial becomes the mark */}
      <Sequence name="End card" from={endFrom} durationInFrames={Math.round(END.dur * fps)}>
        <EndCard durationSec={END.dur} />
        <Audio
          name="End pulse"
          src={staticFile("compass_film.mp4")}
          trimBefore={Math.round(END.audioIn * fps)}
          volume={(f) => interpolate(f, [0, 3, END.dur * fps - 0.5 * fps, END.dur * fps], [0, 1, 1, 0], clamp)}
        />
      </Sequence>
    </AbsoluteFill>
  );
};
