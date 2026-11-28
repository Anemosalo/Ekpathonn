import { Folder, Still } from "remotion";
import { MyComposition } from "./Composition";
import { FontComparison } from "./FontComparison";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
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
