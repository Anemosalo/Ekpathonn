import { Composition, Folder } from "remotion";
import { Acts12, ACTS12_DURATION, Film, FILM_DURATION, Full, FULL_DURATION } from "./Film";
import { Act1 } from "./scenes/Act1";
import { Act2 } from "./scenes/Act2";
import { ACT2_DUR, LAYOUT } from "./timeline";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Compass55"
        component={Film}
        durationInFrames={FILM_DURATION}
        fps={60}
        width={1920}
        height={1080}
      />
      <Composition
        id="Full"
        component={Full}
        durationInFrames={FULL_DURATION}
        fps={60}
        width={1920}
        height={1080}
      />
      <Composition
        id="Acts12"
        component={Acts12}
        durationInFrames={ACTS12_DURATION}
        fps={60}
        width={1920}
        height={1080}
      />
      <Folder name="Scenes">
        <Composition
          id="Act1"
          component={Act1}
          durationInFrames={LAYOUT.hall.dur}
          defaultProps={{ dur: LAYOUT.hall.dur }}
          fps={60}
          width={1920}
          height={1080}
        />
        <Composition
          id="Act2"
          component={Act2}
          durationInFrames={Math.round(ACT2_DUR * 60)}
          fps={60}
          width={1920}
          height={1080}
        />
      </Folder>
    </>
  );
};
