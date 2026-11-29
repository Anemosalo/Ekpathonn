import { Composition, Folder, Still } from "remotion";
import { MyComposition } from "./Composition";
import { FontComparison } from "./FontComparison";
import { CompassTryOutWide } from "./wide/Wide";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
      <Composition
        id="CompassTryOutWide"
        component={CompassTryOutWide}
        durationInFrames={1268}
        fps={30}
        width={1920}
        height={1080}
      />
      <Folder name="Tools">
        <Still
          id="FontComparison"
          component={FontComparison}
          width={2160}
          height={1920}
        />
      </Folder>
    </>
  );
};
